import 'server-only'
import { randomUUID } from 'node:crypto'
import { UUID_RE, serviceClient, type FileActor } from '@/lib/storage/access'
import { buildOrderFileKey, copyObject } from '@/lib/storage/r2'
import { REQ_KEY_RE } from '@/lib/design/chat'

/**
 * Dizayn so'rovi → buyurtma (2026-12-02). Buyurtma yaratilgach chaqiriladi (api/orders/create):
 *  • so'rov "Buyurtma bo'lgan" (converted) va buyurtmaga bog'lanadi;
 *  • chat xabarlari buyurtmaning dizayn chatiga ko'chadi (request_id ham qoladi — tarix uchun);
 *  • so'rov chatiga yuklangan fayllar buyurtma fayllariga nusxalanadi: tasdiqlangan variantning Corel (.cdr) fayli —
 *    "Muqova" (kind 'cover', bosmaga o'tish sharti), qolganlari — 'chat'.
 * Xato bo'lsa buyurtma yaratilishi to'xtamaydi (faqat serverda xabar).
 */
export async function convertDesignRequest(requestId: unknown, orderId: string, itemId: string | null, actor: FileActor) {
  const id = String(requestId ?? '')
  if (!UUID_RE.test(id)) return
  try {
    const db = serviceClient()
    const { data: r } = await db.from('design_requests').select('id, status, order_id').eq('id', id).maybeSingle()
    if (!r || (r as any).order_id || (r as any).status === 'converted') return
    const now = new Date().toISOString()
    await db.from('design_requests').update({ order_id: orderId, status: 'converted', closed_at: now, updated_at: now }).eq('id', id)
    await db.from('design_messages').update({ order_id: orderId }).eq('request_id', id)

    const { data: msgs } = await db.from('design_messages').select('id, media, version, review').eq('request_id', id).not('media', 'is', null)
    for (const m of (msgs || []) as { id: string; media: any; version: number | null; review: string | null }[]) {
      const key = String(m.media?.key || '')
      if (!REQ_KEY_RE.test(key)) continue
      const name = String(m.media?.name || key.split('/').pop())
      const kind = m.version && m.review === 'approved' && /\.cdr$/i.test(name) ? 'cover' : 'chat'
      const fileId = randomUUID()
      const dest = buildOrderFileKey(orderId, kind, fileId, name)
      try {
        await copyObject(key, dest)
        const { error } = await db.from('order_files').insert({
          id: fileId, order_id: orderId, ...(itemId ? { order_item_id: itemId } : {}), kind, r2_key: dest, file_name: name,
          content_type: m.media?.type || 'application/octet-stream', size_bytes: Number(m.media?.size) || 0,
          status: 'uploaded', uploaded_at: now, uploaded_by: actor.userId, uploaded_by_email: actor.email,
        })
        if (error) throw new Error(error.message)
        // Xabar endi buyurtma fayliga ishora qiladi (dizayn kartasida ham ko'rinadi)
        await db.from('design_messages').update({ file_id: fileId }).eq('id', m.id)
      } catch (e: any) {
        console.error('convertDesignRequest file:', name, e?.message || e)
      }
    }
  } catch (e: any) {
    console.error('convertDesignRequest:', e?.message || e)
  }
}
