import { NextResponse, type NextRequest } from 'next/server'
import { UUID_RE, getFileActor, serviceClient } from '@/lib/storage/access'
import { logActivity } from '@/lib/activity/log'
import { completeMultipart, headObject } from '@/lib/storage/r2'

export const dynamic = 'force-dynamic'

/**
 * POST { fileId, parts?: [{ partNumber, etag }] }
 * Multipart bo'lsa yakunlaydi, so'ng R2 da obyekt borligi va hajmini tekshirib, 'uploaded' qiladi.
 */
export async function POST(req: NextRequest) {
  const actor = await getFileActor()
  if (!actor) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const body = await req.json().catch(() => null)
  const fileId = String(body?.fileId ?? '')
  if (!UUID_RE.test(fileId)) return NextResponse.json({ error: "fileId notöğri" }, { status: 400 })

  const db = serviceClient()

  // Tezkor yo'l (oddiy PUT, parts yo'q): tekshiruv va yangilash BITTA so'rovda.
  // Brauzer imzolangan havola orqali shu kalitga muvaffaqiyatli yuklagan — R2'ga qayta HEAD shart emas.
  if (!Array.isArray(body?.parts)) {
    const { data: done } = await db
      .from('order_files')
      .update({ status: 'uploaded', uploaded_at: new Date().toISOString() })
      .eq('id', fileId)
      .eq('uploaded_by', actor.userId)
      .eq('status', 'pending')
      .is('multipart_upload_id', null)
      .is('deleted_at', null)
      .select('id, order_id, kind, file_name, size_bytes')
    if (done && done.length) {
      const f = done[0] as { order_id: string | null; kind: string; file_name: string; size_bytes: number | null }
      if (f.order_id && f.kind !== 'preview') {
        await logActivity({ actor, action: 'file_upload', orderId: f.order_id, details: { file: f.file_name, kind: f.kind, size: Number(f.size_bytes) || null } })
      }
      return NextResponse.json({ ok: true, fileId })
    }
    // aks holda — quyidagi to'liq yo'l aniq xato xabarini beradi
  }

  const { data: file } = await db
    .from('order_files')
    .select('id, order_id, kind, file_name, r2_key, size_bytes, status, multipart_upload_id, uploaded_by')
    .eq('id', fileId)
    .is('deleted_at', null)
    .maybeSingle()

  if (!file) return NextResponse.json({ error: 'Fayl topilmadi' }, { status: 404 })
  if (file.uploaded_by !== actor.userId) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  if (file.status === 'uploaded') return NextResponse.json({ ok: true, fileId })

  try {
    if (file.multipart_upload_id) {
      const parts = Array.isArray(body?.parts) ? body.parts : []
      const clean = parts
        .map((p: any) => ({ partNumber: Number(p?.partNumber), etag: String(p?.etag ?? '') }))
        .filter((p: any) => Number.isInteger(p.partNumber) && p.partNumber > 0 && p.etag)
      if (clean.length === 0) return NextResponse.json({ error: 'parts kerak' }, { status: 400 })
      await completeMultipart(file.r2_key, file.multipart_upload_id, clean)
    }

    // To'liq yo'l (bo'laklab yuklash yoki tezkor yo'l ishlamagan holat) — R2'da hajmini tekshiramiz
    const head = await headObject(file.r2_key)
    if (!head) return NextResponse.json({ error: 'Fayl R2 da topilmadi — yuklaş tugamagan' }, { status: 409 })
    if (head.size !== Number(file.size_bytes)) {
      return NextResponse.json(
        { error: `Hajm mos emas: kutilgan ${file.size_bytes}, R2 da ${head.size}` },
        { status: 409 }
      )
    }
  } catch (e: any) {
    return NextResponse.json({ error: `R2 xatosi: ${e?.message ?? e}` }, { status: 502 })
  }

  const { error } = await db
    .from('order_files')
    .update({ status: 'uploaded', uploaded_at: new Date().toISOString(), multipart_upload_id: null })
    .eq('id', fileId)
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })

  // Tarix: kim qaysi faylni yukladi (avtomatik kichik rasmlar — yozilmaydi)
  if (file.order_id && file.kind !== 'preview') {
    await logActivity({ actor, action: 'file_upload', orderId: file.order_id, details: { file: file.file_name, kind: file.kind, size: Number(file.size_bytes) || null } })
  }

  return NextResponse.json({ ok: true, fileId })
}
