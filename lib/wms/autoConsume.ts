import 'server-only'
import { randomUUID } from 'node:crypto'
import { serviceClient } from '@/lib/storage/access'
import { hasFeature } from '@/lib/company/features'
import { notifyLowStock } from '@/lib/wms/lowStock'
import { autoKey, bookNeeds, BOOK_TRACK_LABEL, type BookTrack } from '@/lib/wms/bookNeeds'

// Kitob hisoblagichi — avtomatik sarf (Ombor 3-bosqich). Bosma PDF / Bosma Muqova «Bajarildi» bo'lganda shu buyurtmaning
// qog'ozi ombordan chiqadi; ish qayta ochilsa (yoki «Muammo bor») — teskari yozuv bilan qaytadi.
// QOIDA: ombor hisobi hech qachon sex ishini to'xtatmaydi — material yetmasa qoldiq minusga tushadi (Omborda qizil
// belgi), xato bo'lsa faqat serverda xabar qoladi. Material bog'lanmagan (spec_key yo'q) bo'lsa — hech narsa yozilmaydi.

type Actor = { employeeId?: string | null }
export const isBookTrack = (t: string): t is BookTrack => t === 'pechat' || t === 'muqova'

async function actorName(actor: Actor): Promise<string> {
  if (!actor.employeeId) return ''
  const { data } = await serviceClient().from('employees').select('full_name').eq('id', actor.employeeId).maybeSingle()
  return String((data as { full_name?: string } | null)?.full_name || '')
}

/** Shu buyurtma va ish bo'yicha hali bekor qilinmagan avto sarf yozuvlari */
async function liveAutoMoves(orderId: string, track: BookTrack) {
  const db = serviceClient()
  const { data, error } = await db.from('wms_moves').select('id, item_id, qty').eq('order_id', orderId).eq('auto_key', autoKey(track)).eq('kind', 'out')
  if (error) throw new Error(error.message)
  const rows = (data || []) as { id: number; item_id: string; qty: number }[]
  if (!rows.length) return []
  const { data: rev } = await db.from('wms_moves').select('reverses').in('reverses', rows.map((r) => r.id))
  const gone = new Set(((rev || []) as { reverses: number }[]).map((r) => Number(r.reverses)))
  return rows.filter((r) => !gone.has(Number(r.id)))
}

export async function consumeBookTrack(orderId: string, track: string, actor: Actor): Promise<void> {
  try {
    if (!isBookTrack(track) || !hasFeature('mes_books')) return
    const db = serviceClient()
    const { data: order } = await db.from('orders').select('id, order_number, quantity, order_items(spec, quantity)').eq('id', orderId).maybeSingle()
    if (!order) return
    const needs = bookNeeds((order as any).order_items, (order as any).quantity).filter((x) => x.track === track)
    if (!needs.length) return
    const { data: items } = await db.from('wms_items').select('id, spec_key, name, unit, min_qty').in('spec_key', needs.map((x) => x.spec_key)).is('archived_at', null)
    const found = (items || []) as { id: string; spec_key: string; name: string; unit: string; min_qty: number }[]
    const byKey = new Map(found.map((i) => [i.spec_key, i.id]))
    if (!byKey.size) return
    // Ikki marta yozilmasin (qayta bosilgan «Bajarildi», takror so'rov)
    if ((await liveAutoMoves(orderId, track)).length) return
    const name = await actorName(actor)
    const doc_id = randomUUID()
    const rows = needs.filter((x) => byKey.has(x.spec_key)).map((x) => ({
      item_id: byKey.get(x.spec_key)!, kind: 'out', qty: -x.qty, order_id: orderId, auto_key: autoKey(track), doc_id,
      reason: `Avto sarf: ${BOOK_TRACK_LABEL[track]} — ${(order as any).order_number || ''}`.trim(),
      employee_id: actor.employeeId ?? null, employee_name: name,
    }))
    if (!rows.length) return
    // Sarfdan oldingi qoldiq — «kam qoldi» chegarasidan o'tganini bilish uchun
    const { data: stock } = await db.from('wms_stock').select('item_id, qty').in('item_id', rows.map((x) => x.item_id))
    const before = new Map(((stock || []) as { item_id: string; qty: number }[]).map((x) => [x.item_id, Number(x.qty) || 0]))
    const { error } = await db.from('wms_moves').insert(rows)
    if (error) { console.error('wms auto consume:', error.message); return }
    await notifyLowStock(rows.map((x) => {
      const it = found.find((i) => i.id === x.item_id)!
      const b = before.get(x.item_id) || 0
      return { id: it.id, name: it.name, unit: it.unit, min_qty: Number(it.min_qty) || 0, before: b, after: b + x.qty }
    }), actor.employeeId)
  } catch (e: any) {
    console.error('wms auto consume:', e?.message || e)
  }
}

export async function restoreBookTrack(orderId: string, track: string, actor: Actor): Promise<void> {
  try {
    if (!isBookTrack(track) || !hasFeature('mes_books')) return
    const live = await liveAutoMoves(orderId, track)
    if (!live.length) return
    const name = await actorName(actor)
    const { error } = await serviceClient().from('wms_moves').insert(live.map((m) => ({
      item_id: m.item_id, kind: 'adjust', qty: -Number(m.qty), reverses: m.id,
      reason: `Iş qayta oçildi: ${BOOK_TRACK_LABEL[track]}`, employee_id: actor.employeeId ?? null, employee_name: name,
    })))
    if (error && error.code !== '23505') console.error('wms auto restore:', error.message)
  } catch (e: any) {
    console.error('wms auto restore:', e?.message || e)
  }
}
