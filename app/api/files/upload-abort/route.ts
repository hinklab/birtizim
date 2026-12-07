import { NextResponse, type NextRequest } from 'next/server'
import { UUID_RE, getFileActor, serviceClient } from '@/lib/storage/access'
import { abortMultipart, deleteObject } from '@/lib/storage/r2'
import { logActivity } from '@/lib/activity/log'

export const dynamic = 'force-dynamic'

/**
 * POST { fileId?, reason?, ...tafsilot } — tugallanmagan yuklashni bekor qiladi va yozuvni o'chiradi.
 * reason berilsa (brauzer yuklay olmadi) — sababi Tarixga "Fayl yuklanmadi" bo'lib yoziladi (2026-11-30):
 * oldin xato matni faqat foydalanuvchi ekranida qolardi, yozuv o'chib ketardi — sababni topib bo'lmasdi.
 * fileId bo'lmasligi mumkin: fayl diskdan o'qilmasa, yuklash umuman boshlanmaydi (faqat Tarixga yoziladi).
 */
export async function POST(req: NextRequest) {
  const actor = await getFileActor()
  if (!actor) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const body = await req.json().catch(() => null)
  const fileId = body?.fileId ? String(body.fileId) : ''
  if (fileId && !UUID_RE.test(fileId)) return NextResponse.json({ error: "fileId notöğri" }, { status: 400 })
  const reason = body?.reason ? String(body.reason).slice(0, 400) : ''

  const db = serviceClient()
  let orderId = UUID_RE.test(String(body?.orderId ?? '')) ? String(body.orderId) : null

  if (fileId) {
    const { data: file } = await db
      .from('order_files')
      .select('id, order_id, r2_key, status, multipart_upload_id, uploaded_by')
      .eq('id', fileId)
      .maybeSingle()

    if (file) {
      if (file.uploaded_by !== actor.userId) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
      if (file.status === 'uploaded') {
        return NextResponse.json({ error: "Fayl allaqaçon yuklangan, DELETE /api/files/[id] dan foydalaning" }, { status: 409 })
      }
      orderId = file.order_id as string
      try {
        if (file.multipart_upload_id) await abortMultipart(file.r2_key, file.multipart_upload_id)
        else await deleteObject(file.r2_key)
      } catch {
        // R2 da hali hech narsa bo'lmasligi mumkin — e'tiborsiz qoldiramiz
      }
      await db.from('order_files').delete().eq('id', fileId)
    }
  }

  if (reason) {
    const num = (v: unknown) => (Number.isFinite(Number(v)) ? Number(v) : null)
    const size = num(body?.size)
    const loaded = num(body?.loaded)
    const stage = String(body?.stage ?? '').slice(0, 20)
    const facts = {
      file: String(body?.fileName ?? '').slice(0, 255) || null,
      kind: String(body?.kind ?? '').slice(0, 20) || null,
      size,
      stage,
      mode: String(body?.mode ?? '').slice(0, 20) || null,
      part: num(body?.part),
      parts: num(body?.parts),
      attempts: num(body?.attempts),
      loaded_pct: size && loaded != null ? Math.round((loaded / size) * 100) : null,
      seconds: num(body?.seconds),
      online: typeof body?.online === 'boolean' ? body.online : null,
      ua: String(body?.ua ?? '').slice(0, 160) || null,
    }
    // Vercel loglari uchun ham (Hobby — 1 soat saqlanadi; Tarix — doimiy)
    console.warn('[upload-failed]', JSON.stringify({ actor: actor.email, orderId, reason, ...facts }))
    // Foydalanuvchi o'zi bekor qilgani — xato emas, Tarixni to'ldirmaymiz
    if (stage !== 'cancelled') {
      const where = [
        facts.part ? `${facts.part}/${facts.parts}-bölak` : null,
        facts.attempts ? `${facts.attempts} urinish` : null,
        facts.loaded_pct != null ? `${facts.loaded_pct}% yuklangan` : null,
        facts.seconds != null ? `${facts.seconds} s` : null,
        size ? `${Math.round(size / 1048576 * 10) / 10} MB` : null,
        facts.online === false ? 'internet yöq' : null,
      ].filter(Boolean).join(' · ')
      await logActivity({
        actor,
        action: 'file_upload_failed',
        orderId,
        details: { ...facts, note: where ? `${reason} (${where})` : reason },
      })
    }
  }

  return NextResponse.json({ ok: true })
}
