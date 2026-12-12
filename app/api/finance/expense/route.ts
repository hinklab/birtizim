import { getFinanceActor } from '@/lib/crm/team'
import { NextResponse, type NextRequest } from 'next/server'
import { UUID_RE, getFileActor, serviceClient } from '@/lib/storage/access'
import { factsFromExpense, logFinance } from '@/lib/activity/finance'
import { isExpenseCategory } from '@/lib/finance/expenseCategories'
import { monthLockError } from '@/lib/finance/monthLock'

export const dynamic = 'force-dynamic'

/** Baza hali yangilanmagan (20261212_expense_categories.sql qo'yilmagan) */
const missingCategoryColumn = (msg: string) => /expense_category/.test(msg)
const NEEDS_MIGRATION = { error: 'Baza hali yangilanmagan (xarajat kategoriyasi ustuni yöq) — migratsiyani qöying', needsMigration: true }

// Kassa yozuvlari (kirim/çiqim) — saqlaş va öçiriş. Oldin brauzer bazaga to'g'ridan-to'g'ri yozardi va hech qanday iz
// qolmasdi; endi har amal Tarixga yoziladi, öçirilgan yozuvning töliq nusxasi saqlanadi. Moliya: admin va menejer.
//  POST   { id?, type: 'income'|'expense', method: 'cash'|'card', amount, date, description, expenseCategory? }  → { ok, id }
//         expenseCategory — chiqimda majburiy (lib/finance/expenseCategories.ts kalitlari)
//  DELETE ?id=…                                                                          → { ok }

async function guard() {
  const actor = await getFinanceActor()
  if (!actor) return { error: NextResponse.json({ error: 'Unauthorized' }, { status: 401 }) }
  if (!['admin', 'manager', 'accountant'].includes((actor.role || '').toLowerCase())) return { error: NextResponse.json({ error: 'Moliya faqat admin, menejer va hisobçi uçun' }, { status: 403 }) }
  return { actor }
}

export async function POST(req: NextRequest) {
  const { actor, error } = await guard()
  if (error) return error
  const body = await req.json().catch(() => null)
  if (!body) return NextResponse.json({ error: 'Notöğri JSON' }, { status: 400 })

  const id = body.id ? String(body.id) : null
  const type = body.type === 'income' ? 'income' : 'expense'
  const method = body.method === 'cash' ? 'cash' : 'card'
  const amount = Math.round(Math.abs(Number(body.amount) || 0))
  const date = typeof body.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.date) ? body.date : null
  const description = String(body.description ?? '').trim().slice(0, 500)
  if (id && !UUID_RE.test(id)) return NextResponse.json({ error: 'id notöğri' }, { status: 400 })
  if (amount <= 0) return NextResponse.json({ error: 'Noldan katta summa kiriting' }, { status: 400 })
  if (!date) return NextResponse.json({ error: 'Sanani tanlang' }, { status: 400 })
  // Chiqim kategoriyasi (topshiriq 2): chiqimda majburiy; kirimda bo'lmaydi
  const expenseCategory = type === 'expense' ? (isExpenseCategory(body.expenseCategory) ? body.expenseCategory : null) : null
  if (type === 'expense' && !expenseCategory) return NextResponse.json({ error: 'Xarajat kategoriyasini tanlang' }, { status: 400 })

  const payload = {
    category: type === 'income' ? (method === 'cash' ? 'income_cash' : 'income') : (method === 'cash' ? 'expense_cash' : 'expense'),
    amount: type === 'income' ? amount : -amount,
    description,
    date,
    // faqat chiqimda yoziladi (kirim tahririda ustunga tegilmaydi)
    ...(type === 'expense' ? { expense_category: expenseCategory } : {}),
  }
  const db = serviceClient()

  if (id) {
    const { data: before } = await db.from('expenses').select('*').eq('id', id).maybeSingle()
    if (!before) return NextResponse.json({ error: 'Yozuv topilmadi' }, { status: 404 })
    // Yopilgan oy: eski va yangi sana ikkalasi ham tekshiriladi (yozuvni yopilgan oyga ham, undan ham ko'chirib bo'lmaydi)
    const locked = await monthLockError(actor!.role, [date, (before as any).date])
    if (locked) return locked
    const { error: e } = await db.from('expenses').update(payload).eq('id', id)
    if (e) return NextResponse.json(missingCategoryColumn(e.message) ? NEEDS_MIGRATION : { error: e.message }, { status: missingCategoryColumn(e.message) ? 409 : 400 })
    const b = factsFromExpense(before)
    await logFinance(actor!, 'finance_edit', {
      ...factsFromExpense({ ...before, ...payload }),
      before: { amount: b.amount, date: b.date, description: b.description, method: b.method },
    })
    return NextResponse.json({ ok: true, id })
  }

  const locked = await monthLockError(actor!.role, [date])
  if (locked) return locked
  const { data, error: e } = await db.from('expenses')
    .insert({ ...payload, added_by: actor!.employeeId, created_at: new Date().toISOString() })
    .select('id').single()
  if (e) return NextResponse.json(missingCategoryColumn(e.message) ? NEEDS_MIGRATION : { error: e.message }, { status: missingCategoryColumn(e.message) ? 409 : 400 })
  await logFinance(actor!, 'finance_create', factsFromExpense(payload))
  return NextResponse.json({ ok: true, id: data.id })
}

export async function DELETE(req: NextRequest) {
  const { actor, error } = await guard()
  if (error) return error
  const id = req.nextUrl.searchParams.get('id') || ''
  if (!UUID_RE.test(id)) return NextResponse.json({ error: 'id notöğri' }, { status: 400 })
  const db = serviceClient()
  // Öçirişdan oldin töliq nusxa: yozuv va uning buyurtmalarga taqsimoti (payments — öçirilganda o'zi ketadi)
  const [{ data: row }, { data: allocs }] = await Promise.all([
    db.from('expenses').select('*').eq('id', id).maybeSingle(),
    db.from('payments').select('order_id, amount').eq('expense_id', id),
  ])
  if (!row) return NextResponse.json({ error: 'Yozuv topilmadi' }, { status: 404 })
  const locked = await monthLockError(actor!.role, [(row as any).date])
  if (locked) return locked
  const { error: e } = await db.from('expenses').delete().eq('id', id)
  if (e) return NextResponse.json({ error: e.message }, { status: 400 })
  await logFinance(actor!, 'finance_delete', {
    ...factsFromExpense(row),
    snapshot: row as Record<string, unknown>,
    allocations: ((allocs || []) as { order_id: string; amount: number }[]).map((a) => ({ order_id: a.order_id, amount: Number(a.amount) || 0 })),
  })
  return NextResponse.json({ ok: true })
}
