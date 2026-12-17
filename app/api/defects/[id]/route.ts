import { NextResponse, type NextRequest } from 'next/server'
import { serviceClient, UUID_RE } from '@/lib/storage/access'
import { canDeleteDefects, currentActor } from '@/lib/employees/server'
import { logActivity } from '@/lib/activity/log'

export const dynamic = 'force-dynamic'

/**
 * DELETE — xodimga yozilgan bitta brak yozuvini o'chirish (xato belgilangan bo'lsa).
 * Faqat admin va menejer.
 *
 * Buyurtmaning oxirgi brak yozuvi o'chirilsa — brak butunlay xato deb hisoblanadi va brak paytida qaytarib olingan
 * ballar TIKLANADI (B8, 2026-11-26). Buyurtmaning o'zi bekor qilingan holda qoladi — kerak bo'lsa Arxivdan
 * "Taxtaga qaytariş" bilan qaytariladi.
 */
export async function DELETE(_req: NextRequest, { params: paramsP }: { params: Promise<{ id: string }> }) {
  const params = await paramsP // Next 15: params — Promise (Tizim 9)
  const actor = await currentActor()
  if (!actor) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (!canDeleteDefects(actor)) return NextResponse.json({ error: 'Brakni faqat admin yoki menejer öçira oladi' }, { status: 403 })
  if (!UUID_RE.test(params.id)) return NextResponse.json({ error: 'Brak topilmadi' }, { status: 404 })

  const db = serviceClient()
  const { data, error } = await db.from('order_defects').delete().eq('id', params.id).select('id, order_id, employee_id, quantity')
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  if (!data?.length) return NextResponse.json({ error: 'Brak topilmadi (allaqaçon öçirilgan bölişi mumkin)' }, { status: 404 })
  const removed = data[0] as { id: string; order_id: string | null; employee_id: string | null; quantity: number | null }

  let restoredLogs = 0
  if (removed.order_id) {
    const { count } = await db.from('order_defects').select('id', { count: 'exact', head: true }).eq('order_id', removed.order_id)
    if (!count) {
      // Brak paytida bekor qilingan ball yozuvlari: yangi brakda — aniq ro'yxat; eskilarida — brak vaqtida bekor qilinganlar
      const { data: ev } = await db.from('activity_log').select('created_at, details').eq('order_id', removed.order_id)
        .eq('action', 'defect').order('created_at', { ascending: false }).limit(1).maybeSingle()
      const ids = ((ev?.details as { revokedLogIds?: string[] } | null)?.revokedLogIds || []).filter((x) => UUID_RE.test(x))
      if (ids.length || ev?.created_at) {
        let q = db.from('work_logs').update({ voided_at: null }).eq('order_id', removed.order_id).not('voided_at', 'is', null)
        if (ids.length) q = q.in('id', ids)
        else {
          const at = new Date(ev!.created_at).getTime()
          q = q.gte('voided_at', new Date(at - 60_000).toISOString()).lte('voided_at', new Date(at + 60_000).toISOString())
        }
        const { data: back } = await q.select('id')
        restoredLogs = back?.length || 0
      }
    }
  }

  await logActivity({
    actor, action: 'defect', orderId: removed.order_id,
    details: {
      note: restoredLogs
        ? `Brak yozuvi öçirildi — buyurtmada boşqa brak qolmadi, ${restoredLogs} ta ball yozuvi tiklandi`
        : 'Brak yozuvi öçirildi',
      workers: removed.employee_id ? [{ id: removed.employee_id, count: removed.quantity ?? null }] : [],
    },
  })
  return NextResponse.json({ ok: true, restoredLogs })
}
