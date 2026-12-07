import 'server-only'
import type { SupabaseClient } from '@supabase/supabase-js'
import { monthRange, monthSummary, type KpiSummaryRow } from '@/lib/kpi/summary'
import { trackLabel } from '@/lib/kpi/award'
import { SHOP_FLOOR_ROLES } from '@/lib/kpi/workers'
import { fetchAllRows } from '@/lib/supabase/fetchAll'

// Reyting — seh xodimlari oy bo'yicha sof ball tartibida. Sahifa (serverda, birinchi ochilishda) va
// /api/kpi/rating (oy almashtirilganda) bir xil hisobdan foydalanadi.

export type RatingRow = KpiSummaryRow & { role: string }

/** Joriy oy — Toshkent vaqti bo'yicha (YYYY-MM) */
export const currentMonthTashkent = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Tashkent' }).slice(0, 7)

export async function ratingRows(db: SupabaseClient, month: string): Promise<RatingRow[]> {
  // Xodimlar ro'yxati va oy ballari PARALLEL olinadi (oldin ketma-ket edi — har biri bazaga alohida aylanish)
  const [empRes, summary] = await Promise.all([
    db.from('employees').select('id, full_name, role, is_active'),
    monthSummary(db, month, new Map()),
  ])
  if (empRes.error) throw new Error(empRes.error.message)
  const emps = empRes.data || []
  const names = new Map(emps.map((e) => [e.id as string, (e.full_name as string) || '—']))
  const roles = new Map(emps.map((e) => [e.id as string, String(e.role || '').toLowerCase()]))
  // Bloklangan xodim — işdan ketgan: reytingda körsatilmaydi (ballari bazada qoladi, Xodimlar → Bloklanganlar'da körinadi)
  const blocked = new Set(emps.filter((e) => e.is_active === false).map((e) => e.id as string))

  const byId = new Map(summary.map((r) => [r.employee_id, { ...r, name: names.get(r.employee_id) || '—' }]))
  // Ro'yxatda hamma faol seh xodimlari (bosmachi, ishchi) — shu oy hali ball olmaganlar ham
  for (const e of emps) {
    if (e.is_active && SHOP_FLOOR_ROLES.includes(String(e.role || '').toLowerCase()) && !byId.has(e.id)) {
      byId.set(e.id, { employee_id: e.id, name: e.full_name, confirmed: 0, jobs: 0, pending: 0, defect_minus: 0, defects: 0, net: 0 })
    }
  }
  return Array.from(byId.values())
    // Ball olgan admin/menejer (sinov paytida "Bajarildi" bosgan) — reytingga kirmaydi
    .filter((r) => SHOP_FLOOR_ROLES.includes(roles.get(r.employee_id) || '') && !blocked.has(r.employee_id))
    .map((r) => ({ ...r, role: roles.get(r.employee_id) || '' }))
    .sort((a, b) => b.net - a.net || b.pending - a.pending || a.name.localeCompare(b.name))
}

/** Xodimning shu oydagi ballari — qaysi ish uchun qancha (Reytingda qator ochilganda ko'rinadi) */
export type RatingDetail = {
  id: string
  at: string
  orderNumber: string
  orderName: string
  track: string
  label: string
  quantity: number | null
  pages: number | null
  format: string | null
  share: number
  points: number
}

/**
 * Shu davrdagi ish yozuvlari — buyurtma nomi bilan BITTA so'rovda (orders bog'lanishi orqali).
 * Oldin ikki ketma-ket so'rov edi (ishlar → buyurtma nomlari), har xodim uchun alohida — ochilish ~1,2 s edi.
 * employeeId berilmasa — hamma xodimlarniki (Reyting sahifasi ochilganda oldindan olinadi).
 */
async function detailLogs(db: SupabaseClient, month: string, employeeId?: string) {
  const { from, to } = monthRange(month)
  // Sahifalab (1000 tadan): oyda 1000 dan ortiq yozuv bo'ladi, `.limit(5000)` baribir 1000 da kesilardi
  return fetchAllRows<any>((a, b) => {
    let q = db
      .from('work_logs')
      .select('id, employee_id, order_id, order_number, track, quantity, pages, format, share, points, confirmed_at, order:orders(order_number, order_name)')
      .is('voided_at', null)
      .gte('confirmed_at', from.toISOString())
      .lt('confirmed_at', to.toISOString())
      .order('confirmed_at', { ascending: false })
      .order('id')
    if (employeeId) q = q.eq('employee_id', employeeId)
    return q.range(a, b)
  })
}

export async function ratingDetails(db: SupabaseClient, month: string, employeeId: string): Promise<RatingDetail[]> {
  return (await detailLogs(db, month, employeeId)).map(toDetail)
}

/** Hamma xodimlarning shu davrdagi ishlari: { xodim id → ishlar (yangisi tepada) } */
export async function ratingDetailsAll(db: SupabaseClient, month: string): Promise<Record<string, RatingDetail[]>> {
  const out: Record<string, RatingDetail[]> = {}
  for (const l of await detailLogs(db, month)) {
    const id = String(l.employee_id || '')
    if (!id) continue
    ;(out[id] ||= []).push(toDetail(l))
  }
  return out
}

function toDetail(l: any): RatingDetail {
    const o = l.order ? { number: String(l.order.order_number || ''), name: String(l.order.order_name || '') } : undefined
    return {
      id: l.id as string,
      at: l.confirmed_at as string,
      orderNumber: o?.number || String(l.order_number || ''),
      orderName: o?.name || '',
      track: String(l.track || ''),
      label: trackLabel(String(l.track || '')),
      quantity: l.quantity == null ? null : Number(l.quantity),
      pages: l.pages == null ? null : Number(l.pages),
      format: (l.format as string) || null,
      share: Number(l.share) || 1,
      points: Math.round((Number(l.points) || 0) * 100) / 100,
    }
}
