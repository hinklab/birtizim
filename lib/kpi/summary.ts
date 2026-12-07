import 'server-only'
import type { SupabaseClient } from '@supabase/supabase-js'
import { fetchAllRows } from '@/lib/supabase/fetchAll'

// Oy bo'yicha xodimlar natijasi — KPI paneli va Reyting bir xil hisobdan foydalanadi.
// Ball "Bajarildi" bilan darhol beriladi; Tayyor — +1 bonus; brakda qaytarib olinadi. Sof ball = shu oyda berilgan ball.

export type KpiSummaryRow = {
  employee_id: string
  name: string
  confirmed: number
  jobs: number
  pending: number
  defect_minus: number
  defects: number
  net: number
}

const num = (v: unknown) => Math.round((Number(v) || 0) * 100) / 100

/** Davr kaliti: oy 'YYYY-MM' yoki hafta 'YYYY-MM-DD' (haftaning dushanbasi) */
export const PERIOD_RE = /^\d{4}-\d{2}(-\d{2})?$/

/** period — 'YYYY-MM' (oy) yoki 'YYYY-MM-DD' (shu kundan 7 kun — hafta). Chegaralar Toshkent vaqti bilan */
export function monthRange(period: string) {
  if (/^\d{4}-\d{2}-\d{2}$/.test(period)) {
    const from = new Date(`${period}T00:00:00+05:00`)
    return { from, to: new Date(from.getTime() + 7 * 86_400_000) }
  }
  // Keyingi oyning 1-kuni ham Toshkent vaqti bilan yasaladi. setMonth() server vaqt zonasida (UTC) ishlaydi va
  // chegarani bir kunga surib yuborardi: noyabrga 1-dekabr qo'şilar, 31-dekabr esa hech qaysi oyga kirmasdi.
  const [y, m] = period.split('-').map(Number)
  const ny = m === 12 ? y + 1 : y
  const nm = m === 12 ? 1 : m + 1
  const from = new Date(`${period}-01T00:00:00+05:00`)
  const to = new Date(`${ny}-${String(nm).padStart(2, '0')}-01T00:00:00+05:00`)
  return { from, to }
}

export async function monthSummary(db: SupabaseClient, month: string, names: Map<string, string>): Promise<KpiSummaryRow[]> {
  const { from, to } = monthRange(month)
  // Sahifalab: oyda 1000 dan ortiq ish yozuvi bo'ladi — bitta so'rov 1000 da kesilib, ballar kam chiqardi
  const [confirmed, defects] = await Promise.all([
    fetchAllRows<{ employee_id: string; points: number | null; order_id: string | null; track: string }>((a, b) =>
      db.from('work_logs').select('employee_id, points, order_id, track')
        .is('voided_at', null).gte('confirmed_at', from.toISOString()).lt('confirmed_at', to.toISOString())
        .order('id').range(a, b)),
    fetchAllRows<{ employee_id: string | null; order_id: string | null; quantity: number | null }>((a, b) =>
      db.from('order_defects').select('employee_id, order_id, quantity')
        .gte('created_at', from.toISOString()).lt('created_at', to.toISOString())
        .order('id').range(a, b)),
  ])

  type Row = Omit<KpiSummaryRow, 'net'>
  const rows = new Map<string, Row>()
  const row = (id: string) => {
    let r = rows.get(id)
    if (!r) { r = { employee_id: id, name: names.get(id) || '—', confirmed: 0, jobs: 0, pending: 0, defect_minus: 0, defects: 0 }; rows.set(id, r) }
    return r
  }
  for (const w of confirmed) { const r = row(w.employee_id); r.confirmed += Number(w.points) || 0; if (w.track !== 'bonus') r.jobs += 1 }

  // Brak — faqat soni xodimga yoziladi (jarima yo'q). Ball brak belgilanganda qaytarib olinadi (lib/kpi/award.ts)
  for (const d of defects.filter((d) => d.order_id && d.employee_id)) {
    row(d.employee_id as string).defects += Number(d.quantity) || 0
  }

  return Array.from(rows.values())
    .map((r) => ({ ...r, confirmed: num(r.confirmed), pending: num(r.pending), defect_minus: num(r.defect_minus), net: num(Math.max(0, r.confirmed - r.defect_minus)) }))
    .sort((a, b) => b.net - a.net || b.pending - a.pending)
}
