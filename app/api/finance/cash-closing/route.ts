import { getFinanceActor } from '@/lib/crm/team'
import { selectAll } from '@/lib/supabase/fetchAll'
import { NextResponse, type NextRequest } from 'next/server'
import { getFileActor, serviceClient } from '@/lib/storage/access'
import { logActivity } from '@/lib/activity/log'
import { cashEffect, transfersBetween } from '@/lib/finance/transfers'

export const dynamic = 'force-dynamic'

// Kunni yopish — kun oxiridagi naqd kassa sanog'i (2026-12-01). Faqat admin va hisobçi (jamlar ko'rinadi).
//  GET ?month=YYYY-MM      → { closings: [{ date, counted, expected, diff, note, by, closedAt }], now: { lastDate, lastCounted, flow, expected } }
//      now — oxirgi sanoqdan bugungacha: naqd oqim (kirim − chiqim) va kutilayotgan qoldiq
//  POST { date, counted, note? } → { ok, expected, diff }
//      expected = oldingi sanoq + (oldingi sanoq sanasidan keyin, shu kungacha) naqd kirim − naqd chiqim; birinchi sanoqda null
//      Faqat eng oxirgi yopilgan kunni qayta yopish mumkin (oldingilarini o'zgartirsa keyingilarining hisobi buziladi)

const DATE = /^\d{4}-\d{2}-\d{2}$/
const NEEDS_MIGRATION = { error: 'Baza hali yangilanmagan (kassa sanoği jadvali yöq) — migratsiyani qöying', needsMigration: true }
const missingTable = (msg: string) => /cash_day_closings|schema cache/.test(msg)
const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Tashkent' })

async function guard() {
  const actor = await getFinanceActor()
  if (!actor) return { error: NextResponse.json({ error: 'Unauthorized' }, { status: 401 }) }
  if (!['admin', 'accountant'].includes((actor.role || '').toLowerCase())) return { error: NextResponse.json({ error: 'Kunni yopiş faqat admin va hisobçi uçun' }, { status: 403 }) }
  return { actor }
}

/** (after, upTo] oralig'idagi naqd oqim: naqd kirim (+) va naqd chiqim (−). after = null — boshidan */
async function cashFlow(after: string | null, upTo: string) {
  const { data, error } = await selectAll<any>((a, b) => {
    const q = serviceClient().from('expenses').select('amount').in('category', ['income_cash', 'expense_cash']).lte('date', upTo)
    return (after ? q.gt('date', after) : q).order('id').range(a, b)
  })
  if (error) throw new Error(error.message)
  // O'tkazmalar: karta → naqd kassaga qo'shiladi, naqd → karta ayriladi (after dan keyin, upTo gacha)
  const tr = (await transfersBetween(null, upTo)).filter((t) => !after || t.date > after)
  return (data || []).reduce((s, r: any) => s + (Number(r.amount) || 0), 0) + tr.reduce((s, t) => s + cashEffect(t), 0)
}

/** Shu sanadan oldingi eng oxirgi sanoq */
async function previousClosing(before: string) {
  const { data, error } = await serviceClient().from('cash_day_closings').select('date, counted').lt('date', before).order('date', { ascending: false }).limit(1).maybeSingle()
  if (error) throw new Error(error.message)
  return data as { date: string; counted: number } | null
}

export async function GET(req: NextRequest) {
  const { error } = await guard()
  if (error) return error
  const month = req.nextUrl.searchParams.get('month') || today().slice(0, 7)
  if (!/^\d{4}-\d{2}$/.test(month)) return NextResponse.json({ error: 'Oy notöğri' }, { status: 400 })
  const db = serviceClient()
  try {
    const [{ data, error: e }, last] = await Promise.all([
      db.from('cash_day_closings').select('date, counted, expected, diff, note, closed_at, by:employees(full_name)')
        .gte('date', `${month}-01`).lte('date', `${month}-31`).order('date', { ascending: false }),
      previousClosing('9999-12-31'),
    ])
    if (e) throw new Error(e.message)
    const t = today()
    const flow = last ? await cashFlow(last.date, t) : null
    return NextResponse.json({
      closings: (data || []).map((r: any) => ({
        date: r.date, counted: Number(r.counted), expected: r.expected == null ? null : Number(r.expected),
        diff: r.diff == null ? null : Number(r.diff), note: r.note, closedAt: r.closed_at,
        by: (Array.isArray(r.by) ? r.by[0] : r.by)?.full_name || null,
      })),
      now: { today: t, lastDate: last?.date ?? null, lastCounted: last ? Number(last.counted) : null, flow, expected: last ? Number(last.counted) + (flow || 0) : null },
    })
  } catch (err: any) {
    const msg = String(err?.message || err)
    return NextResponse.json(missingTable(msg) ? { closings: [], now: null, ...NEEDS_MIGRATION } : { error: msg }, { status: missingTable(msg) ? 200 : 500 })
  }
}

export async function POST(req: NextRequest) {
  const { actor, error } = await guard()
  if (error) return error
  const body = await req.json().catch(() => null)
  const date = String(body?.date ?? '')
  const counted = Math.round(Number(body?.counted))
  const note = String(body?.note ?? '').trim().slice(0, 500) || null
  if (!DATE.test(date)) return NextResponse.json({ error: 'Sanani tanlang' }, { status: 400 })
  if (date > today()) return NextResponse.json({ error: 'Kelajakdagi kunni yopib bölmaydi' }, { status: 400 })
  if (!Number.isFinite(counted) || counted < 0) return NextResponse.json({ error: 'Kassadagi naqd summani kiriting' }, { status: 400 })

  const db = serviceClient()
  try {
    const { data: later, error: le } = await db.from('cash_day_closings').select('date').gt('date', date).limit(1)
    if (le) throw new Error(le.message)
    if (later?.length) return NextResponse.json({ error: `${later[0].date} kuni allaqaçon yopilgan — undan oldingi kunni özgartirib bölmaydi` }, { status: 409 })

    const prev = await previousClosing(date)
    const expected = prev ? Number(prev.counted) + (await cashFlow(prev.date, date)) : null
    const diff = expected == null ? null : counted - expected
    const { error: e } = await db.from('cash_day_closings').upsert(
      { date, counted, expected, diff, note, closed_by: actor!.employeeId, closed_at: new Date().toISOString() },
      { onConflict: 'company_id,date' },
    )
    if (e) throw new Error(e.message)

    const som = (n: number) => `${n.toLocaleString('ru-RU').replace(/,/g, ' ')} söm`
    const detail = expected == null
      ? `${date}: kassada ${som(counted)} (birinçi sanoq — boşlanğiç qoldiq)`
      : `${date}: kassada ${som(counted)}, kutilgan ${som(expected)}${diff ? `, farq ${diff > 0 ? '+' : '−'}${som(Math.abs(diff))}` : ', farq yöq'}`
    await logActivity({ actor: actor!, action: 'cash_close', order: null, details: { note: note ? `${detail} — ${note}` : detail, counted, expected, diff } })
    return NextResponse.json({ ok: true, expected, diff })
  } catch (err: any) {
    const msg = String(err?.message || err)
    return NextResponse.json(missingTable(msg) ? NEEDS_MIGRATION : { error: msg }, { status: missingTable(msg) ? 409 : 500 })
  }
}
