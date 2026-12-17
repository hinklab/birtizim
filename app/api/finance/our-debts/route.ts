import { getFinanceActor } from '@/lib/crm/team'
import { selectAll } from '@/lib/supabase/fetchAll'
import { NextResponse, type NextRequest } from 'next/server'
import { UUID_RE, getFileActor, serviceClient } from '@/lib/storage/access'
import { logFinance } from '@/lib/activity/finance'
import { monthLockError } from '@/lib/finance/monthLock'

export const dynamic = 'force-dynamic'

// Qarzlarimiz — korxonaning boshqalarga qarzi. Moliya: admin va menejer.
//  GET                                  → { debts: [{ id, creditor, amount, date, dueDate, note, paid, remaining, payments: [...] }] }
//  POST { action: 'create', creditor, amount, date, dueDate?, note? }
//  POST { action: 'pay', debtId, amount, method: 'cash'|'card', date }  → kassada chiqim yoziladi va qarz kamayadi
//  DELETE ?id=…                          → qarz o'chiriladi (kassadagi chiqimlar qoladi — pul haqiqatda to'langan)

async function guard() {
  const actor = await getFinanceActor()
  if (!actor) return { error: NextResponse.json({ error: 'Unauthorized' }, { status: 401 }) }
  if (!['admin', 'manager', 'accountant'].includes((actor.role || '').toLowerCase())) return { error: NextResponse.json({ error: 'Moliya faqat admin, menejer va hisobçi uçun' }, { status: 403 }) }
  return { actor }
}
const isDate = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v)
const missing = (msg: string) => /our_debt|schema cache|does not exist/.test(msg)

export async function GET() {
  const { error } = await guard()
  if (error) return error
  const db = serviceClient()
  const [debts, pays] = await Promise.all([
    selectAll<any>((a, b) => db.from('our_debts').select('id, creditor, amount, date, due_date, note, created_at').order('date', { ascending: false }).order('id').range(a, b)),
    selectAll<any>((a, b) => db.from('our_debt_payments').select('id, debt_id, amount, date, method, created_at').order('date', { ascending: false }).order('id').range(a, b)),
  ])
  const err = debts.error || pays.error
  if (err) {
    const m = missing(err.message)
    return NextResponse.json({ error: m ? 'Baza hali yangilanmagan (Qarzlarimiz jadvali yöq)' : err.message, needsMigration: m }, { status: m ? 409 : 500 })
  }
  const byDebt = new Map<string, { id: string; amount: number; date: string; method: string }[]>()
  for (const p of (pays.data || []) as any[]) {
    const list = byDebt.get(p.debt_id) || []
    list.push({ id: p.id, amount: Number(p.amount) || 0, date: p.date, method: p.method })
    byDebt.set(p.debt_id, list)
  }
  const list = ((debts.data || []) as any[]).map((d) => {
    const payments = byDebt.get(d.id) || []
    const paid = payments.reduce((s, p) => s + p.amount, 0)
    const amount = Number(d.amount) || 0
    return { id: d.id, creditor: d.creditor, amount, date: d.date, dueDate: d.due_date, note: d.note, paid, remaining: Math.max(0, amount - paid), payments }
  })
  return NextResponse.json({ debts: list })
}

export async function POST(req: NextRequest) {
  const { actor, error } = await guard()
  if (error) return error
  const body = await req.json().catch(() => null)
  if (!body) return NextResponse.json({ error: 'Notöğri JSON' }, { status: 400 })
  const db = serviceClient()

  if (body.action === 'create') {
    const creditor = String(body.creditor ?? '').trim().slice(0, 200)
    const amount = Math.round(Number(body.amount) || 0)
    const note = String(body.note ?? '').trim().slice(0, 500) || null
    if (!creditor) return NextResponse.json({ error: 'Kimga qarzligini yozing' }, { status: 400 })
    if (amount <= 0) return NextResponse.json({ error: 'Noldan katta summa kiriting' }, { status: 400 })
    if (!isDate(body.date)) return NextResponse.json({ error: 'Sanani tanlang' }, { status: 400 })
    if (body.dueDate && !isDate(body.dueDate)) return NextResponse.json({ error: 'Qaytariş muddati notöğri' }, { status: 400 })
    const { data, error: e } = await db.from('our_debts')
      .insert({ creditor, amount, date: body.date, due_date: body.dueDate || null, note, created_by: actor!.employeeId })
      .select('id').single()
    if (e) return NextResponse.json({ error: missing(e.message) ? 'Baza hali yangilanmagan (Qarzlarimiz jadvali yöq)' : e.message }, { status: missing(e.message) ? 409 : 400 })
    await logFinance(actor!, 'debt_create', { type: 'debt', amount, date: body.date, description: `${creditor}${note ? ` — ${note}` : ''}` })
    return NextResponse.json({ ok: true, id: data.id })
  }

  if (body.action === 'pay') {
    const debtId = String(body.debtId ?? '')
    const amount = Math.round(Number(body.amount) || 0)
    const method = body.method === 'card' ? 'card' : 'cash'
    if (!UUID_RE.test(debtId)) return NextResponse.json({ error: 'Qarz topilmadi' }, { status: 400 })
    if (amount <= 0) return NextResponse.json({ error: 'Noldan katta summa kiriting' }, { status: 400 })
    if (!isDate(body.date)) return NextResponse.json({ error: 'Sanani tanlang' }, { status: 400 })
    const [{ data: debt }, { data: prev }] = await Promise.all([
      db.from('our_debts').select('id, creditor, amount').eq('id', debtId).maybeSingle(),
      db.from('our_debt_payments').select('amount').eq('debt_id', debtId),
    ])
    if (!debt) return NextResponse.json({ error: 'Qarz topilmadi' }, { status: 404 })
    const locked = await monthLockError(actor!.role, [body.date])
    if (locked) return locked
    const remaining = Math.max(0, (Number(debt.amount) || 0) - (prev || []).reduce((s, p: any) => s + (Number(p.amount) || 0), 0))
    if (amount > remaining) return NextResponse.json({ error: `Qolgan qarz ${remaining.toLocaleString('uz-UZ')} söm — undan köp tölab bölmaydi` }, { status: 400 })
    // Kassada chiqim: pul haqiqatda chiqdi
    // Kategoriya — "Qarz tölovi" (ustun hali bo'lmasa — kategoriyasiz yoziladi)
    const expRow = { category: method === 'cash' ? 'expense_cash' : 'expense', amount: -amount, description: `Qarz tölovi: ${debt.creditor}`, date: body.date, added_by: actor!.employeeId }
    let { data: exp, error: expErr } = await db.from('expenses').insert({ ...expRow, expense_category: 'debt' }).select('id').single()
    if (expErr && /expense_category/.test(expErr.message)) ({ data: exp, error: expErr } = await db.from('expenses').insert(expRow).select('id').single())
    if (!exp) return NextResponse.json({ error: expErr?.message || 'Saqlab bölmadi' }, { status: 400 })
    if (expErr) return NextResponse.json({ error: expErr.message }, { status: 400 })
    const { error: payErr } = await db.from('our_debt_payments')
      .insert({ debt_id: debtId, amount, date: body.date, method, expense_id: exp.id, created_by: actor!.employeeId })
    if (payErr) {
      await db.from('expenses').delete().eq('id', exp.id) // yarim yozilib qolmasin
      return NextResponse.json({ error: payErr.message }, { status: 400 })
    }
    await logFinance(actor!, 'debt_pay', { type: 'expense', amount, method, date: body.date, description: `Qarz tölovi: ${debt.creditor}`, expenseCategory: 'debt' })
    return NextResponse.json({ ok: true })
  }

  return NextResponse.json({ error: 'Notöğri amal' }, { status: 400 })
}

export async function DELETE(req: NextRequest) {
  const { actor, error } = await guard()
  if (error) return error
  const id = req.nextUrl.searchParams.get('id') || ''
  if (!UUID_RE.test(id)) return NextResponse.json({ error: 'id notöğri' }, { status: 400 })
  const db = serviceClient()
  const { data: row } = await db.from('our_debts').select('*').eq('id', id).maybeSingle()
  const { error: e } = await db.from('our_debts').delete().eq('id', id)
  if (e) return NextResponse.json({ error: e.message }, { status: 400 })
  if (row) {
    await logFinance(actor!, 'debt_delete', {
      type: 'debt', amount: Number((row as any).amount) || 0, date: (row as any).date ?? null,
      description: String((row as any).creditor || ''), snapshot: row as Record<string, unknown>,
    })
  }
  return NextResponse.json({ ok: true })
}
