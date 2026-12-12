import 'server-only'
import { serviceClient } from '@/lib/storage/access'
import { BONUS_TRACK } from '@/lib/kpi/award'
import { specFactor } from '@/lib/kpi/points'

// Buyurtma tahrirlanganda (bet soni, nusxa) — shu buyurtmadagi ish yozuvlari ham yangilanadi (2026-12-02).
// Oldin "Bajarildi" paytidagi bet/nusxa yozuvda qotib qolardi: ORD-036/037 da bet soni keyin 540 ga to'g'rilangan,
// ball esa 1080 bet bo'yicha (Bosma PDF 62,7 o'rniga 34,35) qolgan edi.
// Ball faqat avval berilgan bo'lsa qayta hisoblanadi (0 — ataylab berilmagan, masalan tashqi muqova — 0 qoladi).
// Egasi qarori: 30.11 dan oldingi (noyabr) yozuvlarga tegilmaydi.

const FROZEN_BEFORE = '2026-11-29T19:00:00Z' // 30.11.2026 00:00 Toshkent

export async function syncWorkLogsWithOrder(orderId: string, pages: number | null, quantity: number | null) {
  try {
    const db = serviceClient()
    const { data: logs } = await db.from('work_logs')
      .select('id, track, rate_key, share, points, pages, quantity')
      .eq('order_id', orderId).is('voided_at', null).neq('track', BONUS_TRACK).gte('confirmed_at', FROZEN_BEFORE)
    const list = ((logs || []) as { id: string; track: string; rate_key: string | null; share: number; points: number | null; pages: number | null; quantity: number | null }[])
      .filter((l) => (pages != null && Number(l.pages) !== pages) || (quantity != null && Number(l.quantity) !== quantity))
    // Qattiq muqova B5/A4 koeffitsienti uchun buyurtma spetsifikatsiyasi (birinchi kitob, "Bajarildi"dagi kabi)
    let spec: { coverType?: string | null; format?: string | null } | null = null
    if (list.length) {
      const { data: items } = await db.from('order_items').select('spec').eq('order_id', orderId).limit(1)
      spec = ((items || [])[0]?.spec || null) as typeof spec
    }
    for (const l of list) {
      const p = pages ?? l.pages
      const q = quantity ?? l.quantity
      let points = Number(l.points) || 0
      if (points > 0) {
        // Bazadagi bir xil funksiya (kpi_points) — ball "Bajarildi"dagi bilan aynan bir xil hisoblanadi
        const { data, error } = await db.rpc('kpi_points', { p_track: l.rate_key || l.track, p_qty: q, p_pages: p })
        if (!error) points = Math.round(Number(data) * specFactor(l.rate_key || l.track, spec) * (Number(l.share) || 1) * 100) / 100
      }
      await db.from('work_logs').update({ pages: p, quantity: q, points }).eq('id', l.id)
    }
  } catch (e: any) {
    console.error('syncWorkLogsWithOrder:', e?.message || e)
  }
}
