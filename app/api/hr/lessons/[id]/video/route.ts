import { NextResponse, type NextRequest } from 'next/server'
import { serviceClient, UUID_RE } from '@/lib/storage/access'
import {
  MULTIPART_THRESHOLD, PART_SIZE, abortMultipart, completeMultipart, createMultipart, headObject, presignParts, presignPut, safeFileName,
} from '@/lib/storage/r2'
import { forbidden, lessonActor, lessonAudience, lessonVideoKey } from '@/lib/hr/lessons'
import { insertStaffNotifications } from '@/lib/crm/staffTelegram'

export const dynamic = 'force-dynamic'

const MAX_VIDEO = 4 * 1024 * 1024 * 1024 // 4 GB
const VIDEO_RE = /^video\//

/**
 * Darslik videosini R2 ga yuklash (faqat admin). Fayl baytlari serverdan o'tmaydi — brauzer to'g'ridan-to'g'ri R2 ga yuklaydi.
 *  { action: 'init', fileName, size, contentType }        → { key, mode: 'single', url } | { key, mode: 'multipart', uploadId, partSize, parts }
 *  { action: 'complete', key, uploadId?, parts?, duration_s? } → darslikka biriktiriladi; birinchi video bo'lsa — xodimlarga bildirishnoma
 *  { action: 'abort', key, uploadId }                       → tugallanmagan bo'laklar tozalanadi (yuklangan fayl emas)
 * Eski video R2 da qoladi (birtizim fayl o'chirmaydi).
 */
export async function POST(req: NextRequest, { params: paramsP }: { params: Promise<{ id: string }> }) {
  const params = await paramsP // Next 15: params — Promise (Tizim 9)
  if (!UUID_RE.test(params.id)) return NextResponse.json({ error: 'Topilmadi' }, { status: 404 })
  const r = await lessonActor()
  if ('error' in r) return r.error
  if (!r.actor.isAdmin) return forbidden('Videoni faqat admin yuklaydi')
  const b = await req.json().catch(() => ({}))
  const db = serviceClient()
  const { data: lesson } = await db.from('hr_lessons').select('id, title, positions, video_key').eq('id', params.id).maybeSingle()
  if (!lesson) return NextResponse.json({ error: 'Darslik topilmadi' }, { status: 404 })
  const prefix = `lessons/`
  const ownKey = (k: unknown): k is string => typeof k === 'string' && k.startsWith(prefix) && k.includes(`/${params.id}/`)

  if (b.action === 'init') {
    const size = Number(b.size)
    const contentType = String(b.contentType || 'video/mp4')
    if (!Number.isFinite(size) || size <= 0) return NextResponse.json({ error: 'Fayl hajmi notöğri' }, { status: 400 })
    if (size > MAX_VIDEO) return NextResponse.json({ error: 'Video 4 GB dan katta' }, { status: 400 })
    if (!VIDEO_RE.test(contentType)) return NextResponse.json({ error: 'Faqat video fayl (MP4 tavsiya)' }, { status: 400 })
    const key = lessonVideoKey(params.id, safeFileName(String(b.fileName || 'video.mp4')))
    if (size <= MULTIPART_THRESHOLD) return NextResponse.json({ key, mode: 'single', url: presignPut(key) })
    const uploadId = await createMultipart(key, contentType)
    return NextResponse.json({ key, mode: 'multipart', uploadId, partSize: PART_SIZE, parts: presignParts(key, uploadId, Math.ceil(size / PART_SIZE)) })
  }

  if (b.action === 'abort') {
    if (ownKey(b.key) && typeof b.uploadId === 'string') await abortMultipart(b.key, b.uploadId).catch(() => {})
    return NextResponse.json({ ok: true })
  }

  if (b.action === 'complete') {
    if (!ownKey(b.key)) return NextResponse.json({ error: 'Kalit notöğri' }, { status: 400 })
    if (typeof b.uploadId === 'string' && Array.isArray(b.parts)) {
      const parts = b.parts
        .filter((p: any) => Number.isInteger(p?.partNumber) && typeof p?.etag === 'string')
        .map((p: any) => ({ partNumber: p.partNumber, etag: p.etag }))
      await completeMultipart(b.key, b.uploadId, parts)
    }
    const head = await headObject(b.key)
    if (!head || head.size === 0) return NextResponse.json({ error: 'Video R2 da topilmadi — qayta yuklang' }, { status: 409 })
    const patch: Record<string, unknown> = {
      video_key: b.key, video_size: head.size, video_type: head.contentType || 'video/mp4', updated_at: new Date().toISOString(),
    }
    if (Number.isFinite(b.duration_s) && b.duration_s > 0) patch.duration_s = Math.round(b.duration_s)
    const { error } = await db.from('hr_lessons').update(patch).eq('id', params.id)
    if (error) return NextResponse.json({ error: error.message }, { status: 500 })

    // Birinchi video — darslik xodimlarga ochildi: bildirishnoma (admin va yuklagan odamning o'ziga emas)
    if (!(lesson as any).video_key) {
      const aud = (await lessonAudience((lesson as any).positions)).filter((e) => e.role !== 'admin' && e.id !== r.actor.employeeId)
      await insertStaffNotifications(aud.map((e) => ({
        recipient_id: e.id, order_id: null, kind: 'lesson', track: `lesson:${params.id}`,
        title: `Yangi darslik: ${(lesson as any).title}`, body: "HR → Darsliklar bölimida körib chiqing", urgency: 'normal',
      }))).catch((e) => console.error('lesson notify:', e?.message || e))
    }
    return NextResponse.json({ ok: true, size: head.size })
  }

  return NextResponse.json({ error: 'Nomaʼlum amal' }, { status: 400 })
}
