import { NextResponse, type NextRequest } from 'next/server'
import { serviceClient } from '@/lib/storage/access'
import { bad, dbError, UUID, wmsActor } from '@/lib/wms/server'
import { loadNeeds } from '@/lib/wms/needs'
import { parseNum } from '@/lib/wms/shared'

export const dynamic = 'force-dynamic'

/** GET — faol buyurtmalarga kerakli material: kerak, chiqarilgan, band qoldig'i */
export async function GET() {
  const r = await wmsActor()
  if ('error' in r) return r.error
  const res = await loadNeeds()
  if ('error' in res) return dbError(res.error)
  return NextResponse.json({ rows: res.rows })
}

/**
 * POST { order_number, lines: [{ item_id, qty }], note } — buyurtmaga material band qilish (qo'lda).
 * Shu buyurtmada shu material allaqachon band bo'lsa — miqdori yangilanadi.
 */
export async function POST(req: NextRequest) {
  const r = await wmsActor()
  if ('error' in r) return r.error
  const body = await req.json().catch(() => null)
  const orderNumber = String(body?.order_number ?? '').trim().slice(0, 40)
  if (!orderNumber) return bad('Buyurtma raqamini kiriting')
  const note = String(body?.note ?? '').trim().slice(0, 300)
  const raw: any[] = Array.isArray(body?.lines) ? body.lines.slice(0, 100) : []
  const lines: { item_id: string; qty: number }[] = []
  for (const l of raw) {
    const item_id = String(l?.item_id || '')
    if (!UUID.test(item_id)) return bad('Material tanlanmagan')
    if (lines.some((x) => x.item_id === item_id)) return bad('Bitta material ikki marta kiritilgan')
    const qty = parseNum(l?.qty)
    if (qty == null || qty <= 0) return bad('Miqdor notöğri')
    lines.push({ item_id, qty })
  }
  if (!lines.length) return bad('Kamida bitta material kiriting')
  const db = serviceClient()
  const { data: order } = await db.from('orders').select('id, stage, status').ilike('order_number', orderNumber).limit(1).maybeSingle()
  if (!order) return bad(`«${orderNumber}» raqamli buyurtma topilmadi`)
  const o = order as { id: string; stage: string | null; status: string | null }
  if (['cancelled', 'delivered'].includes(o.stage || '') || ['archived', 'cancelled'].includes(o.status || '')) return bad('Bu buyurtma yopilgan — unga material band qilinmaydi')
  const { data: items } = await db.from('wms_items').select('id').in('id', lines.map((l) => l.item_id)).is('archived_at', null)
  if ((items || []).length !== lines.length) return bad('Material topilmadi yoki arxivda', 404)
  const { error } = await db.from('wms_order_needs').upsert(
    lines.map((l) => ({ order_id: o.id, item_id: l.item_id, qty: l.qty, note, employee_id: r.actor.employeeId, employee_name: r.actor.name })),
    { onConflict: 'order_id,item_id' },
  )
  if (error) return dbError(error.message)
  return NextResponse.json({ ok: true })
}
