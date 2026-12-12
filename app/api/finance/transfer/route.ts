import { getFinanceActor } from '@/lib/crm/team'
import { NextResponse, type NextRequest } from 'next/server'
import { UUID_RE, getFileActor, serviceClient } from '@/lib/storage/access'
import { logFinance } from '@/lib/activity/finance'
import { monthLockError } from '@/lib/finance/monthLock'

export const dynamic = 'force-dynamic'

// O'tkazma: naqd ↔ karta (2026-12-02). Kirim/chiqimga kirmaydi — faqat qoldiq va naqd kassa.
//  GET ?month=YYYY-MM          → { transfers: [{ id, date, direction, amount, note, created_at, by }] }
//  POST { id?, date, direction: 'cash_to_card'|'card_to_cash', amount, note? } → { ok, id }
//  DELETE ?id=…                → { ok }
// Moliya: admin, menejer, hisobçi. Yopilgan oyda — faqat admin.

const NEEDS_MIGRATION = { error: "Baza hali yangilanmagan (o'tkazmalar jadvali yöq) — migratsiyani qöying", needsMigration: true }
const missingTable = (msg: string) => /finance_transfers|schema cache/.test(msg)
const LABEL = { cash_to_card: 'Naqd → karta', card_to_cash: 'Karta → naqd' } as const

async function guard() {
  const actor = await getFinanceActor()
  if (!actor) return { error: NextResponse.json({ error: 'Unauthorized' }, { status: 401 }) }
  if (!['admin', 'manager', 'accountant'].includes((actor.role || '').toLowerCase())) return { error: NextResponse.json({ error: 'Moliya faqat admin, menejer va hisobçi uçun' }, { status: 403 }) }
  return { actor }
}

export async function GET(req: NextRequest) {
  const { error } = await guard()
  if (error) return error
  const month = req.nextUrl.searchParams.get('month') || ''
  let q = serviceClient().from('finance_transfers')
    .select('id, date, direction, amount, note, created_at, by:employees(full_name)')
    .order('date', { ascending: false }).order('created_at', { ascending: false }).limit(2000)
  if (/^\d{4}-\d{2}$/.test(month)) q = q.gte('date', `${month}-01`).lte('date', `${month}-31`)
  const { data, error: e } = await q
  if (e) return NextResponse.json(missingTable(e.message) ? { transfers: [], ...NEEDS_MIGRATION } : { error: e.message }, { status: missingTable(e.message) ? 200 : 500 })
  return NextResponse.json({
    transfers: ((data || []) as any[]).map((r) => ({
      id: r.id, date: r.date, direction: r.direction, amount: Number(r.amount) || 0, note: r.note, created_at: r.created_at,
      by: (Array.isArray(r.by) ? r.by[0] : r.by)?.full_name || null,
    })),
  })
}

export async function POST(req: NextRequest) {
  const { actor, error } = await guard()
  if (error) return error
  const body = await req.json().catch(() => null)
  const id = body?.id ? String(body.id) : null
  const date = typeof body?.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.date) ? body.date : null
  const direction = body?.direction === 'card_to_cash' ? 'card_to_cash' : body?.direction === 'cash_to_card' ? 'cash_to_card' : null
  const amount = Math.round(Math.abs(Number(body?.amount) || 0))
  const note = String(body?.note ?? '').trim().slice(0, 500) || null
  if (id && !UUID_RE.test(id)) return NextResponse.json({ error: 'id notöğri' }, { status: 400 })
  if (!date) return NextResponse.json({ error: 'Sanani tanlang' }, { status: 400 })
  if (!direction) return NextResponse.json({ error: 'Yönalişni tanlang' }, { status: 400 })
  if (amount <= 0) return NextResponse.json({ error: 'Noldan katta summa kiriting' }, { status: 400 })

  const db = serviceClient()
  let before: any = null
  if (id) {
    const { data, error: e } = await db.from('finance_transfers').select('*').eq('id', id).maybeSingle()
    if (e) return NextResponse.json(missingTable(e.message) ? NEEDS_MIGRATION : { error: e.message }, { status: missingTable(e.message) ? 409 : 500 })
    if (!data) return NextResponse.json({ error: 'Yozuv topilmadi' }, { status: 404 })
    before = data
  }
  const locked = await monthLockError(actor!.role, [date, before?.date])
  if (locked) return locked

  const row = { date, direction, amount, note }
  const res = id
    ? await db.from('finance_transfers').update(row).eq('id', id).select('id').single()
    : await db.from('finance_transfers').insert({ ...row, created_by: actor!.employeeId }).select('id').single()
  if (res.error) return NextResponse.json(missingTable(res.error.message) ? NEEDS_MIGRATION : { error: res.error.message }, { status: missingTable(res.error.message) ? 409 : 500 })

  await logFinance(actor!, id ? 'finance_edit' : 'finance_create', {
    type: 'transfer', amount, date, description: `${LABEL[direction]}${note ? ` — ${note}` : ''}`,
    before: before ? { amount: Number(before.amount) || 0, date: before.date, description: LABEL[before.direction as keyof typeof LABEL] } : null,
  })
  return NextResponse.json({ ok: true, id: res.data.id })
}

export async function DELETE(req: NextRequest) {
  const { actor, error } = await guard()
  if (error) return error
  const id = req.nextUrl.searchParams.get('id') || ''
  if (!UUID_RE.test(id)) return NextResponse.json({ error: 'id notöğri' }, { status: 400 })
  const db = serviceClient()
  const { data: row, error: e } = await db.from('finance_transfers').select('*').eq('id', id).maybeSingle()
  if (e) return NextResponse.json(missingTable(e.message) ? NEEDS_MIGRATION : { error: e.message }, { status: missingTable(e.message) ? 409 : 500 })
  if (!row) return NextResponse.json({ error: 'Yozuv topilmadi' }, { status: 404 })
  const locked = await monthLockError(actor!.role, [(row as any).date])
  if (locked) return locked
  const { error: dErr } = await db.from('finance_transfers').delete().eq('id', id)
  if (dErr) return NextResponse.json({ error: dErr.message }, { status: 500 })
  await logFinance(actor!, 'finance_delete', {
    type: 'transfer', amount: Number((row as any).amount) || 0, date: (row as any).date,
    description: LABEL[(row as any).direction as keyof typeof LABEL], snapshot: row as Record<string, unknown>,
  })
  return NextResponse.json({ ok: true })
}
