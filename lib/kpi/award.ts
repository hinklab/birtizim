import 'server-only'
import { serviceClient } from '@/lib/storage/access'
import { POSTPRESS_LABELS, PRINT_TRACK_LABELS } from '@/lib/orders/workflow'

// Ball qoidalari:
//  • "Bajarildi" bosilishi bilan ball darhol beriladi (kutish yo'q) — xodimga yashil bildirishnoma: necha ball, nima uchun;
//  • buyurtma "Tayyor"ga yetganda — unda ishlagan har bir xodimga +1 ball (bir marta);
//  • brak — ball qaytarib olinadi (jarima yo'q). Brak qaysi qismda bo'lsa, boshqa qism xodimlarining bali saqlanadi:
//      ichki qism braki → muqova ishlari (Bosma Muqova, Laminatsiya, Begovka) bali qoladi;
//      muqova braki    → ichki qism ishlari (Bosma PDF, 1-qirqiş, Tikiş) bali qoladi;
//      butun kitob     → hammasi qaytariladi.

// Standart qiymat: KPI jadvalida 'bonus' qatori bo'lmasa. 2026-12-14 dan admin Sozlamalar → KPI'da o'zgartiradi (kpi_rates, track='bonus').
export const READY_BONUS = 1 // 2026-12-02: 0,2 → 0,3; 2026-12-03: 0,3 → 1 (egasi, 30.11 dan qayta hisoblangan)
export const BONUS_TRACK = 'bonus'
/**
 * Yetkazib berish (egasi, 2026-12-21): "Tayyor" → "Arxivga yuboriş" bosilganda kim chiqarib yuborgani (Yandex, BTS)
 * yoki mijozga yetkazgani tanlanadi — o'sha xodim(lar)ga ball (Sozlamalar → KPI: "Yetkazib beriş").
 * Mijoz o'zi olib ketgan bo'lsa — admin/menejer "Mijoz özi olib ketdi" ni tanlaydi, ball yozilmaydi.
 */
export const DELIVERY_TRACK = 'yetkazish'
const INNER_TRACKS = new Set(['pechat', 'rezka1', 'tikish'])
const COVER_TRACKS = new Set(['muqova', 'laminatsiya', 'begovka'])
export type DefectPart = 'inner' | 'cover' | 'whole'

export const trackLabel = (t: string) =>
  t === BONUS_TRACK ? 'Tayyor bonusi' : t === DELIVERY_TRACK ? 'Yetkazib beriş' : (PRINT_TRACK_LABELS as Record<string, string>)[t] || (POSTPRESS_LABELS as Record<string, string>)[t] || t
const fmt = (n: number) => (Math.round(n * 100) / 100).toLocaleString('ru-RU').replace('.', ',')

type PointsNote = { employee_id: string; points: number; reason: string; orderId: string; orderNumber: string | null; minus?: boolean }

/** Ball qo'shildi / qaytarib olindi — xodimga bildirishnoma (yashil yoki qizil) */
export async function notifyPoints(list: PointsNote[]) {
  const rows = list.filter((n) => n.points > 0).map((n) => ({
    recipient_id: n.employee_id,
    order_id: n.orderId,
    kind: n.minus ? 'points_minus' : 'points',
    track: null,
    title: `${n.minus ? '−' : '+'}${fmt(n.points)} ball`,
    body: [n.orderNumber, n.reason].filter(Boolean).join(' · '),
    urgency: n.minus ? 'urgent' : 'success',
  }))
  if (!rows.length) return
  const { error } = await serviceClient().from('user_notifications').insert(rows)
  if (error && !/user_notifications|schema cache/.test(error.message)) console.error('notifyPoints:', error.message)
}

/** Buyurtma "Tayyor"ga yetdi — unda ishlagan har bir xodimga +1 ball (takrorlanmaydi) */
export async function awardReadyBonus(orderId: string) {
  try {
    const db = serviceClient()
    const { data: logs } = await db.from('work_logs').select('employee_id, track, order_number')
      .eq('order_id', orderId).is('voided_at', null)
    const list = (logs || []) as { employee_id: string; track: string; order_number: string | null }[]
    if (list.some((l) => l.track === BONUS_TRACK)) return
    const workers = Array.from(new Set(list.filter((l) => l.track !== BONUS_TRACK).map((l) => l.employee_id)))
    if (!workers.length) return
    const orderNumber = list[0]?.order_number ?? null
    // Bonus balli — Tayyor bo'lgan paytdagi KPI jadvalidan (keyin o'zgartirilsa, berilgan bonuslar o'zgarmaydi)
    const { data: rate } = await db.from('kpi_rates').select('setup_points').eq('track', BONUS_TRACK).maybeSingle()
    const bonus = rate && Number.isFinite(Number(rate.setup_points)) ? Number(rate.setup_points) : READY_BONUS
    if (!(bonus > 0)) return
    const now = new Date().toISOString()
    const { error } = await db.from('work_logs').insert(workers.map((employee_id) => ({
      order_id: orderId, order_number: orderNumber, stage: 'cutting', track: BONUS_TRACK, employee_id,
      share: 1, points: bonus, confirmed_at: now,
    })))
    if (error) { console.error('awardReadyBonus:', error.message); return }
    await notifyPoints(workers.map((employee_id) => ({ employee_id, points: bonus, reason: 'buyurtma Tayyor — bonus', orderId, orderNumber })))
  } catch (e: any) {
    console.error('awardReadyBonus:', e?.message || e)
  }
}

/**
 * Brak: shu buyurtma uchun berilgan ballar qaytarib olinadi (boshqa qism xodimlariniki qoladi).
 * Natija: qaytarilgan jami ball va bekor qilingan yozuvlar (brak xato bo'lsa — aynan shular tiklanadi)
 */
export async function revokeForDefect(orderId: string, part: DefectPart): Promise<{ points: number; ids: string[] }> {
  try {
    const db = serviceClient()
    const { data: logs } = await db.from('work_logs').select('id, employee_id, track, points, order_number')
      .eq('order_id', orderId).is('voided_at', null)
    const list = (logs || []) as { id: string; employee_id: string; track: string; points: number | null; order_number: string | null }[]
    const keep = (t: string) => (part === 'inner' ? COVER_TRACKS.has(t) : part === 'cover' ? INNER_TRACKS.has(t) : false)
    const gone = list.filter((l) => !keep(l.track))
    if (!gone.length) return { points: 0, ids: [] }
    await db.from('work_logs').update({ voided_at: new Date().toISOString() }).in('id', gone.map((l) => l.id))
    const byEmp = new Map<string, number>()
    for (const l of gone) byEmp.set(l.employee_id, (byEmp.get(l.employee_id) || 0) + (Number(l.points) || 0))
    const partLabel = part === 'inner' ? 'ichki qism' : part === 'cover' ? 'muqova' : 'butun kitob'
    await notifyPoints(Array.from(byEmp.entries()).map(([employee_id, points]) => ({
      employee_id, points, reason: `brak (${partLabel}) — ball qaytarib olindi`, orderId, orderNumber: list[0]?.order_number ?? null, minus: true,
    })))
    return { points: Array.from(byEmp.values()).reduce((s, x) => s + x, 0), ids: gone.map((l) => l.id) }
  } catch (e: any) {
    console.error('revokeForDefect:', e?.message || e)
    return { points: 0, ids: [] }
  }
}

/**
 * Buyurtma arxivga o'tdi — yetkazib bergan xodim(lar)ga ball (teng bo'linadi). Ball bazadagi kpi_points() bilan
 * (trigger: points null bo'lsa hisoblaydi). Bir buyurtmaga bir marta — eski (bekor qilinmagan) yozuv bo'lsa, qo'shilmaydi.
 */
export async function awardDelivery(orderId: string, workers: string[], markedBy: string | null) {
  try {
    if (!workers.length) return
    const db = serviceClient()
    const { count } = await db.from('work_logs').select('id', { count: 'exact', head: true })
      .eq('order_id', orderId).eq('track', DELIVERY_TRACK).is('voided_at', null)
    if (count) return
    const { data: ord } = await db.from('orders').select('order_number').eq('id', orderId).maybeSingle()
    const orderNumber = (ord as { order_number?: string | null } | null)?.order_number ?? null
    const share = Math.round((1 / workers.length) * 10000) / 10000
    const now = new Date().toISOString()
    const { data: logged, error } = await db.from('work_logs').insert(workers.map((employee_id) => ({
      order_id: orderId, order_number: orderNumber, stage: 'cutting', track: DELIVERY_TRACK, employee_id,
      share, confirmed_at: now, marked_by: markedBy,
    }))).select('employee_id, points')
    if (error) { console.error('awardDelivery:', error.message); return }
    await notifyPoints(((logged || []) as { employee_id: string; points: number | null }[]).map((l) => ({
      employee_id: l.employee_id, points: Number(l.points) || 0, reason: 'Yetkazib beriş', orderId, orderNumber,
    })))
  } catch (e: any) {
    console.error('awardDelivery:', e?.message || e)
  }
}

/** Arxivga o'tish qaytarildi (Qaytariş yoki arxivdan taxtaga) — yetkazish ballari bekor */
export async function voidDelivery(orderId: string) {
  const { error } = await serviceClient().from('work_logs').update({ voided_at: new Date().toISOString() })
    .eq('order_id', orderId).eq('track', DELIVERY_TRACK).is('voided_at', null)
  if (error) console.error('voidDelivery:', error.message)
}
