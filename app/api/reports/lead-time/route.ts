import { NextResponse, type NextRequest } from 'next/server'
import { getFileActor, serviceClient } from '@/lib/storage/access'
import { formatClientLabel } from '@/lib/orders/displayNumber'
import { DEFAULT_LEAD_CALENDAR, leadStats, type LeadHistoryInput, type LeadOrderInput, type LeadTrackEvent } from '@/lib/orders/leadStats'

export const dynamic = 'force-dynamic'

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/
const PAGE = 1000
const DAY = 86_400_000
const TZ_MS = 5 * 3600_000

/** PostgREST bir so'rovda ko'pi bilan 1000 qator beradi — sahifalab to'liq o'qiladi */
async function readAll<T>(page: (from: number, to: number) => PromiseLike<{ data: unknown[] | null; error: { message: string } | null }>): Promise<T[]> {
  const out: T[] = []
  for (let from = 0; from < 50_000; from += PAGE) {
    const { data, error } = await page(from, from + PAGE - 1)
    if (error) throw new Error(error.message)
    out.push(...((data || []) as T[]))
    if (!data || data.length < PAGE) break
  }
  return out
}

/**
 * GET ?from=YYYY-MM-DD&to=YYYY-MM-DD[&end=18|19] — "Muddatlar" hisoboti (HOLAT.md 6.2, M5). Admin va menejer.
 * Oraliq — buyurtma YARATILGAN sana bo'yicha (Toshkent), ikkala chegara ham kiradi. Standart: oxirgi 30 kun.
 * `end` — ish kuni tugash soati (18 yoki 19). Faqat o'qiydi; hisob — lib/orders/leadStats.ts.
 */
export async function GET(req: NextRequest) {
  const actor = await getFileActor()
  if (!actor) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (!['admin', 'manager'].includes(String(actor.role || '').toLowerCase())) {
    return NextResponse.json({ error: 'Bu hisobot faqat admin va menejer uçun' }, { status: 403 })
  }

  const sp = req.nextUrl.searchParams
  const today = new Date(Date.now() + TZ_MS).toISOString().slice(0, 10)
  const to = DATE_RE.test(sp.get('to') || '') ? (sp.get('to') as string) : today
  let from = DATE_RE.test(sp.get('from') || '') ? (sp.get('from') as string) : new Date(Date.parse(`${to}T00:00:00Z`) - 29 * DAY).toISOString().slice(0, 10)
  if (from > to) from = to
  const endHour = sp.get('end') === '19' ? 19 : 18

  // Toshkent kuni chegaralari → UTC. orders.created_at vaqt zonasiz (UTC qiymat) — "Z" siz solishtiriladi.
  const startMs = Date.parse(`${from}T00:00:00+05:00`)
  const endMs = Date.parse(`${to}T00:00:00+05:00`) + DAY
  const startIso = new Date(startMs).toISOString()
  const naive = (ms: number) => new Date(ms).toISOString().slice(0, 23)

  try {
    const db = serviceClient()
    type OrderRow = Omit<LeadOrderInput, 'client_label'> & { client: Parameters<typeof formatClientLabel>[0] }
    const [orderRows, historyRows, trackEvents] = await Promise.all([
      readAll<OrderRow>((a, b) => db.from('orders')
        .select('id, order_number, order_name, created_at, deadline, deadline_time, stage, status, client:clients(client_code, company_name, first_name, last_name)')
        .gte('created_at', naive(startMs)).lt('created_at', naive(endMs)).order('created_at').range(a, b)),
      // Shu oraliqda yaratilgan buyurtmaning tarixi oraliq boshidan oldin bo'lmaydi
      readAll<LeadHistoryInput>((a, b) => db.from('order_stage_history')
        .select('order_id, stage, changed_at').gte('changed_at', startIso).order('changed_at').range(a, b)),
      readAll<LeadTrackEvent>((a, b) => db.from('activity_log')
        .select('order_id, action, track, created_at').in('action', ['track_start', 'track_done']).eq('track', 'pechat')
        .gte('created_at', startIso).order('created_at').range(a, b)),
    ])
    const ids = new Set(orderRows.map((o) => o.id))
    const orders: LeadOrderInput[] = orderRows.map(({ client, ...o }) => ({ ...o, client_label: formatClientLabel(client) }))
    const report = leadStats(orders, historyRows.filter((h) => ids.has(h.order_id)), {
      calendar: { ...DEFAULT_LEAD_CALENDAR, endHour },
      trackEvents: trackEvents.filter((e) => e.order_id && ids.has(e.order_id)),
    })
    return NextResponse.json({ from, to, ...report })
  } catch (e: any) {
    return NextResponse.json({ error: e?.message || 'Xato' }, { status: 500 })
  }
}
