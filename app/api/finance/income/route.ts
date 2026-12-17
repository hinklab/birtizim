import { getFinanceActor } from '@/lib/crm/team'
import { selectAll, selectAllIn } from '@/lib/supabase/fetchAll'
import { cleanRequestId, doneByRequest } from '@/lib/activity/requestOnce'
import { NextResponse, type NextRequest } from 'next/server'
import { UUID_RE, getFileActor, serviceClient } from '@/lib/storage/access'
import { factsFromExpense, logFinance } from '@/lib/activity/finance'
import { monthLockError } from '@/lib/finance/monthLock'
import { OPENING_LABEL, loadOpeningBalances } from '@/lib/finance/openingBalances'

export const dynamic = 'force-dynamic'

// Kirim (to'lov) — mijozga va uning buyurtmalariga bog'lanadi. Moliya: admin (Asoschi ham) va menejer.

async function adminOnly() {
  const actor = await getFinanceActor()
  if (!actor) return { error: NextResponse.json({ error: 'Unauthorized' }, { status: 401 }) }
  if (!['admin', 'manager', 'accountant'].includes((actor.role || '').toLowerCase())) return { error: NextResponse.json({ error: 'Moliya faqat admin, menejer va hisobçi uçun' }, { status: 403 }) }
  return { actor }
}

const missingMigration = (msg: string) => /client_id|expense_id|finance_save_income|schema cache/.test(msg)

/**
 * GET ?clientId=…[&expenseId=…] — mijozning to'lanmagan buyurtmalari (eng eskisi birinchi).
 * expenseId berilsa (tahrirlash) — shu kirimdan taqsimlangan summalar ham qaytadi va
 * "mavjud qarz"ga qo'shib ko'rsatiladi (kirimni qayta taqsimlash mumkin bo'lsin).
 * → { orders: [{ id, kind, label, name, createdAt, total, debt, allocated }], credit }
 *   kind: 'order' — buyurtma; 'opening' — boshlang'ich qoldiq (oldingi oylardan qolgan qarz, ro'yxat boshida)
 *   credit — mijozning hali hech bir buyurtmaga taqsimlanmagan (avans) puli, shu kirimdan tashqari
 */
export async function GET(req: NextRequest) {
  const { error } = await adminOnly()
  if (error) return error
  const clientId = req.nextUrl.searchParams.get('clientId') || ''
  const expenseId = req.nextUrl.searchParams.get('expenseId') || ''
  if (!UUID_RE.test(clientId)) return NextResponse.json({ error: 'clientId notöğri' }, { status: 400 })
  if (expenseId && !UUID_RE.test(expenseId)) return NextResponse.json({ error: 'expenseId notöğri' }, { status: 400 })

  const db = serviceClient()
  const { data: orders, error: oErr } = await selectAll<any>((a, b) => db
    .from('orders')
    .select('id, order_number, telegram_card_no, order_name, created_at, total_amount, stage, status')
    .eq('client_id', clientId)
    .gt('total_amount', 0)
    .neq('stage', 'cancelled')
    .order('created_at', { ascending: true })
    .order('order_number', { ascending: true })
    .range(a, b))
  if (oErr) return NextResponse.json({ error: oErr.message }, { status: 500 })

  const ids = (orders || []).map((o) => o.id as string)
  const [pays, incomes, openings, minePays] = await Promise.all([
    selectAllIn<any>(ids, (c, a, b) => db.from('payments').select('order_id, amount, expense_id').in('order_id', c).order('id').range(a, b)),
    selectAll<any>((a, b) => db.from('expenses').select('id, amount').eq('client_id', clientId).order('id').range(a, b)),
    loadOpeningBalances(db, clientId).catch(() => []),
    expenseId ? db.from('payments').select('opening_balance_id, amount').eq('expense_id', expenseId).not('opening_balance_id', 'is', null) : Promise.resolve({ data: [], error: null } as any),
  ])
  const payErr = pays.error || incomes.error
  if (payErr) {
    const miss = missingMigration(payErr.message)
    return NextResponse.json({ error: miss ? 'Baza hali yangilanmagan (tölovlarni bogʻlaş qöşilmagan)' : payErr.message, needsMigration: miss }, { status: miss ? 409 : 500 })
  }

  const paid = new Map<string, number>()
  const mine = new Map<string, number>()
  for (const p of (pays.data || []) as { order_id: string; amount: number; expense_id: string | null }[]) {
    paid.set(p.order_id, (paid.get(p.order_id) || 0) + Number(p.amount || 0))
    if (expenseId && p.expense_id === expenseId) mine.set(p.order_id, (mine.get(p.order_id) || 0) + Number(p.amount || 0))
  }

  const list = (orders || [])
    .map((o) => {
      const total = Number(o.total_amount) || 0
      const allocated = mine.get(o.id as string) || 0
      // bu kirimning o'z ulushi "mavjud qarz"ga qaytariladi
      const debt = Math.max(0, total - (paid.get(o.id as string) || 0) + allocated)
      return {
        id: o.id as string,
        kind: 'order' as const,
        label: String(o.telegram_card_no || o.order_number || ''),
        name: String(o.order_name || ''),
        createdAt: o.created_at as string,
        total,
        debt,
        allocated,
      }
    })
    .filter((o) => o.debt > 0)

  // Boshlang'ich qoldiq qarzi (tahrirda — shu kirimning o'z ulushi qaytariladi)
  const mineOpening = new Map<string, number>()
  for (const p of ((minePays as any).data || []) as { opening_balance_id: string; amount: number }[]) {
    mineOpening.set(p.opening_balance_id, (mineOpening.get(p.opening_balance_id) || 0) + Number(p.amount || 0))
  }
  const openingList = openings
    .filter((ob) => ob.amount > 0)
    .map((ob) => {
      const allocated = mineOpening.get(ob.id) || 0
      return { id: ob.id, kind: 'opening' as const, label: OPENING_LABEL, name: ob.note, createdAt: ob.as_of, total: ob.amount, debt: ob.remaining + allocated, allocated }
    })
    .filter((o) => o.debt > 0)

  // Avans: mijoz kirimlari − ularning buyurtmalarga taqsimlangani (tahrirlanayotgan kirim hisobga olinmaydi)
  const incomeIds = ((incomes.data || []) as { id: string; amount: number }[]).filter((e) => e.id !== expenseId)
  let credit = 0
  if (incomeIds.length) {
    const { data: used, error: usedErr } = await selectAllIn<any>(incomeIds.map((e) => e.id), (c, a, b) =>
      db.from('payments').select('amount, expense_id').in('expense_id', c).order('id').range(a, b))
    if (usedErr) return NextResponse.json({ error: usedErr.message }, { status: 500 })
    const usedSum = (used || []).reduce((s, p) => s + Number(p.amount || 0), 0)
    credit = Math.max(0, incomeIds.reduce((s, e) => s + Math.abs(Number(e.amount) || 0), 0) - usedSum)
  }
  credit += openings.reduce((s, ob) => s + ob.credit, 0)
  return NextResponse.json({ orders: [...openingList, ...list], credit })
}

/**
 * POST { id?, clientId?, amount, method: 'cash'|'card', split?: { card, cash }, date, description, allocations: [{ orderId, amount }] }
 * split — aralash to'lov: karta va naqd qismlari alohida kirim bo'lib yoziladi (yig'indisi = amount)
 * Kirimni saqlaydi (yangi yoki tahrir) va buyurtmalarga taqsimlaydi — bazada bitta tranzaksiyada.
 * Buyurtma qarzi (remaining_amount / remaining_paid) trigger orqali o'zi yangilanadi.
 */
export async function POST(req: NextRequest) {
  const { actor, error } = await adminOnly()
  if (error) return error
  const body = await req.json().catch(() => null)
  if (!body) return NextResponse.json({ error: 'Notöğri JSON' }, { status: 400 })

  const id = body.id ? String(body.id) : null
  const clientId = body.clientId ? String(body.clientId) : null
  const amount = Math.round(Number(body.amount) || 0)
  const method = body.method === 'cash' ? 'cash' : 'card'
  const date = typeof body.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.date) ? body.date : null
  const description = String(body.description ?? '').trim().slice(0, 500)
  if ((id && !UUID_RE.test(id)) || (clientId && !UUID_RE.test(clientId))) return NextResponse.json({ error: 'Parametrlar notöğri' }, { status: 400 })
  if (amount <= 0) return NextResponse.json({ error: 'Noldan katta summa kiriting' }, { status: 400 })
  if (!date) return NextResponse.json({ error: 'Sanani tanlang' }, { status: 400 })
  if (!description) return NextResponse.json({ error: 'Mijoz yoki izohni kiriting' }, { status: 400 })

  // Taqsimot qatori: buyurtmaga { orderId } yoki boshlang'ich qoldiqqa { openingId }
  type Alloc = { order_id?: string; opening_id?: string; amount: number }
  const allocations: Alloc[] = (Array.isArray(body.allocations) ? body.allocations : [])
    .map((a: any): Alloc => {
      const amount = Math.round(Number(a?.amount) || 0)
      return a?.openingId ? { opening_id: String(a.openingId), amount } : { order_id: String(a?.orderId ?? ''), amount }
    })
    .filter((a: Alloc) => UUID_RE.test(a.opening_id ?? a.order_id ?? '') && a.amount > 0)
  if (allocations.length && !clientId) return NextResponse.json({ error: 'Buyurtmaga taqsimlaş uçun mijozni tanlang' }, { status: 400 })
  if (allocations.reduce((s: number, a: { amount: number }) => s + a.amount, 0) > amount) {
    return NextResponse.json({ error: 'Taqsimlangan summa kirimdan köp' }, { status: 400 })
  }

  // Javob yo'lda yo'qolib, xodim qayta bosgan bo'lsa — kirim ikkinchi marta yozilmaydi (Tizim 4)
  const requestId = id ? null : cleanRequestId(body.requestId)
  if ((await doneByRequest(requestId, 'finance_create')).length) return NextResponse.json({ ok: true, duplicate: true })

  // Yopilgan oy (faqat admin özgartiradi): yangi sana va tahrirda eski sana
  const oldDate = id ? ((await serviceClient().from('expenses').select('date').eq('id', id).maybeSingle()).data as any)?.date ?? null : null
  const locked = await monthLockError(actor!.role, [date, oldDate])
  if (locked) return locked

  // Aralash to'lov (karta + naqd) — kassa hisobi uchun ikkita kirim yozuvi bo'lib saqlanadi.
  // Buyurtmalarga taqsimot avval karta qismidan, qolgani naqd qismidan. Faqat yangi kirimda.
  if (body.split) {
    const card = Math.round(Number(body.split?.card) || 0)
    const cash = Math.round(Number(body.split?.cash) || 0)
    if (id) return NextResponse.json({ error: 'Aralash tölov faqat yangi kirimda' }, { status: 400 })
    if (card <= 0 || cash <= 0) return NextResponse.json({ error: 'Karta va naqd summalarini kiriting' }, { status: 400 })
    if (card + cash !== amount) return NextResponse.json({ error: 'Karta va naqd yiğindisi jami summaga teng emas' }, { status: 400 })
    let cardLeft = card
    const cardAlloc: Alloc[] = []
    const cashAlloc: Alloc[] = []
    for (const a of allocations) {
      const c = Math.min(a.amount, cardLeft)
      if (c > 0) cardAlloc.push({ ...a, amount: c })
      cardLeft -= c
      if (a.amount - c > 0) cashAlloc.push({ ...a, amount: a.amount - c })
    }
    const db = serviceClient()
    const save = (part: number, m: 'card' | 'cash', alloc: typeof cardAlloc) => db.rpc('finance_save_income', {
      p_id: null, p_client_id: clientId, p_amount: part, p_method: m, p_date: date,
      p_description: description, p_allocations: alloc, p_added_by: actor!.employeeId,
    })
    const first = await save(card, 'card', cardAlloc)
    if (first.error) return NextResponse.json({ error: first.error.message }, { status: 400 })
    const second = await save(cash, 'cash', cashAlloc)
    if (second.error) {
      // Yarim saqlanib qolmasin: karta qismi (va uning taqsimoti — cascade) qaytarib o'chiriladi
      const { data: undone, error: undoErr } = await db.from('expenses').delete().eq('id', first.data).select('id')
      if (undoErr || !undone?.length) {
        // Qaytarib bo'lmadi: karta qismi yozilib qolgan — xodim qayta kiritib ikkilantirmasin, aniq aytiladi
        await logFinance(actor!, 'finance_create', { type: 'income', amount: card, method: 'card', date, description, clientId, allocations: cardAlloc })
        return NextResponse.json({ error: `Faqat karta qismi saqlandi (${card.toLocaleString('ru-RU')} söm). Naqd qismini alohida kirim qilib qöşing. Sabab: ${second.error.message}` }, { status: 400 })
      }
      return NextResponse.json({ error: second.error.message }, { status: 400 })
    }
    // Tarix: aralash tölov — ikki qism alohida
    await logFinance(actor!, 'finance_create', { type: 'income', amount: card, method: 'card', date, description, clientId, allocations: cardAlloc }, requestId)
    await logFinance(actor!, 'finance_create', { type: 'income', amount: cash, method: 'cash', date, description, clientId, allocations: cashAlloc }, requestId)
    return NextResponse.json({ ok: true, ids: [first.data, second.data] })
  }

  // Tahrirlaşda — oldingi holat (Tarix uçun)
  const before = id ? (await serviceClient().from('expenses').select('*').eq('id', id).maybeSingle()).data : null
  // Şu kompaniyada bunday kirim yöq (öçirilgan yoki boşqa kompaniyaniki) — bazadagi funksiyaga yuborilmaydi (Tizim 3)
  if (id && !before) return NextResponse.json({ error: 'Kirim topilmadi. Sahifani yangilang.' }, { status: 404 })
  const { data, error: rpcErr } = await serviceClient().rpc('finance_save_income', {
    p_id: id,
    p_client_id: clientId,
    p_amount: amount,
    p_method: method,
    p_date: date,
    p_description: description,
    p_allocations: allocations,
    p_added_by: actor!.employeeId,
  })
  if (rpcErr) {
    const miss = missingMigration(rpcErr.message) && !/qarzdan|boşqa mijoz|topilmadi|Qoldiq/.test(rpcErr.message)
    return NextResponse.json({ error: miss ? 'Baza hali yangilanmagan (tölovlarni bogʻlaş qöşilmagan)' : rpcErr.message, needsMigration: miss }, { status: miss ? 409 : 400 })
  }
  const b = before ? factsFromExpense(before) : null
  await logFinance(actor!, id ? 'finance_edit' : 'finance_create', {
    type: 'income', amount, method, date, description, clientId, allocations,
    before: b ? { amount: b.amount, date: b.date, description: b.description, method: b.method } : null,
  }, requestId)
  return NextResponse.json({ ok: true, id: data })
}
