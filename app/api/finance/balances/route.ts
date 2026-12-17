import { getFinanceActor } from '@/lib/crm/team'
import { selectAll } from '@/lib/supabase/fetchAll'
import { NextResponse, type NextRequest } from 'next/server'
import { getFileActor, serviceClient } from '@/lib/storage/access'
import { logActivity } from '@/lib/activity/log'
import { cashEffect, transfersBetween } from '@/lib/finance/transfers'

export const dynamic = 'force-dynamic'

// Hisob qoldig'i: karta, naqd, dollar — faqat admin (Asoschi ham admin) va hisobçi.
// Jadval finance_balances: oy BOSHIDAGI qoldiq (qo'lda). Kiritilmagan oy boshi = avvalgi oy oxiri.
// Oy oxiri = boshi + kassa kirimi − kassa chiqimi (expenses jadvali, sana bo'yicha). Dollarda harakat yozilmaydi — o'zgarmay o'tadi.
//  GET  → { months: [{ month, manual, opening, income, expense, closing }], current, today }  (eng yangisi birinchi)
//  POST { month: 'YYYY-MM', card, cash, usd, note? } → shu oy boshidagi qoldiqni yozadi (yoki yangilaydi)

const ROLES = ['admin', 'accountant']
type Sums = { card: number; cash: number }
type Bal = Sums & { usd: number }

async function guard() {
  const actor = await getFinanceActor()
  if (!actor) return { error: NextResponse.json({ error: 'Unauthorized' }, { status: 401 }) }
  if (!ROLES.includes((actor.role || '').toLowerCase())) return { error: NextResponse.json({ error: 'Faqat Asoschi, admin va hisobçi uçun' }, { status: 403 }) }
  return { actor }
}

const missing = (msg: string) => /finance_balances|schema cache|does not exist/.test(msg)
const tashkentToday = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Tashkent' })
const nextMonth = (m: string) => {
  const [y, mo] = m.split('-').map(Number)
  return mo === 12 ? `${y + 1}-01` : `${y}-${String(mo + 1).padStart(2, '0')}`
}

export async function GET() {
  const { error } = await guard()
  if (error) return error
  const db = serviceClient()
  const { data: anchors, error: aErr } = await db.from('finance_balances').select('month, card, cash, usd, note, set_at').order('month')
  if (aErr) return NextResponse.json(missing(aErr.message) ? { months: [], current: null, needsMigration: true } : { error: aErr.message }, { status: missing(aErr.message) ? 200 : 500 })
  const today = tashkentToday()
  if (!anchors?.length) return NextResponse.json({ months: [], current: null, today })

  const first = anchors[0].month as string
  const { data: rows, error: eErr } = await selectAll<any>((a, b) =>
    db.from('expenses').select('category, amount, date').gte('date', `${first}-01`).order('id').range(a, b))
  if (eErr) return NextResponse.json({ error: eErr.message }, { status: 500 })

  // O'tkazmalar (naqd ↔ karta): kirim/chiqim emas, faqat qoldiq joyini o'zgartiradi
  const moved = new Map<string, number>() // oy → naqdga (+) / naqddan (−)
  for (const t of await transfersBetween(`${first}-01`, null)) moved.set(t.date.slice(0, 7), (moved.get(t.date.slice(0, 7)) || 0) + cashEffect(t))

  const inc = new Map<string, Sums>()
  const exp = new Map<string, Sums>()
  for (const r of (rows || []) as { category: string; amount: number; date: string | null }[]) {
    if (!r.date) continue
    const m = r.date.slice(0, 7)
    const a = Math.abs(Number(r.amount) || 0)
    const cash = String(r.category).endsWith('_cash')
    const map = String(r.category).startsWith('income') ? inc : exp
    const s = map.get(m) || { card: 0, cash: 0 }
    if (cash) s.cash += a; else s.card += a
    map.set(m, s)
  }

  const byMonth = new Map(anchors.map((a) => [a.month as string, a]))
  const lastMonth = today.slice(0, 7) > (anchors[anchors.length - 1].month as string) ? today.slice(0, 7) : (anchors[anchors.length - 1].month as string)
  const months: { month: string; manual: boolean; note: string | null; opening: Bal; income: Sums; expense: Sums; transfer: number; closing: Bal }[] = []
  let prev: Bal | null = null
  for (let m = first; m <= lastMonth; m = nextMonth(m)) {
    const a = byMonth.get(m)
    const opening: Bal = a ? { card: Number(a.card), cash: Number(a.cash), usd: Number(a.usd) } : prev!
    const i = inc.get(m) || { card: 0, cash: 0 }
    const e = exp.get(m) || { card: 0, cash: 0 }
    const mv = moved.get(m) || 0
    const closing: Bal = { card: opening.card + i.card - e.card - mv, cash: opening.cash + i.cash - e.cash + mv, usd: opening.usd }
    months.push({ month: m, manual: !!a, note: (a?.note as string) ?? null, opening, income: i, expense: e, transfer: mv, closing })
    prev = closing
  }
  // Joriy holat — oxirgi oy oxiri (kelajak sanali yozuvlar ham kiradi)
  return NextResponse.json({ months: months.reverse(), current: prev, today })
}

export async function POST(req: NextRequest) {
  const { actor, error } = await guard()
  if (error) return error
  const body = await req.json().catch(() => null)
  const month = String(body?.month ?? '')
  if (!/^\d{4}-\d{2}$/.test(month)) return NextResponse.json({ error: 'Oy notöğri' }, { status: 400 })
  const card = Math.round(Number(body?.card) || 0)
  const cash = Math.round(Number(body?.cash) || 0)
  const usd = Math.round((Number(body?.usd) || 0) * 100) / 100
  const note = String(body?.note ?? '').trim().slice(0, 500) || null
  const db = serviceClient()
  const { data: before } = await db.from('finance_balances').select('*').eq('month', month).maybeSingle()
  const { error: e } = await db.from('finance_balances').upsert({ month, card, cash, usd, note, set_by: actor!.employeeId ?? null, set_at: new Date().toISOString() })
  if (e) return NextResponse.json({ error: missing(e.message) ? 'Baza hali yangilanmagan (finance_balances)' : e.message }, { status: missing(e.message) ? 409 : 400 })
  await logActivity({
    actor: actor!, action: before ? 'finance_edit' : 'finance_create',
    order: { order_number: null, client_label: null, book_name: null },
    details: { balance: { month, card, cash, usd, note }, before: before ?? null },
  })
  return NextResponse.json({ ok: true })
}
