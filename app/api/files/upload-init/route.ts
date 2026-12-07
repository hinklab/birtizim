import { NextResponse, type NextRequest } from 'next/server'
import { randomUUID } from 'node:crypto'
import { FILE_KINDS, UUID_RE, getFileActor, serviceClient, type FileKind } from '@/lib/storage/access'
import {
  MAX_FILE_SIZE,
  MULTIPART_THRESHOLD,
  PART_SIZE,
  abortMultipart,
  buildOrderFileKey,
  createMultipart,
  presignParts,
  presignPut,
} from '@/lib/storage/r2'

export const dynamic = 'force-dynamic'

/**
 * POST { orderId, kind, fileName, contentType, size }
 * → { fileId, mode: 'single', url }
 * → { fileId, mode: 'multipart', partSize, parts: [{ partNumber, url }] }
 * Brauzer faylni shu URL(lar)ga PUT qiladi, so'ng /api/files/upload-complete ni chaqiradi.
 */
export async function POST(req: NextRequest) {
  const actor = await getFileActor()
  if (!actor) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  let body: any
  try {
    body = await req.json()
  } catch {
    return NextResponse.json({ error: "Notöğri JSON" }, { status: 400 })
  }

  const orderId = String(body?.orderId ?? '')
  const kind = String(body?.kind ?? '') as FileKind
  const fileName = String(body?.fileName ?? '').trim()
  const contentType = String(body?.contentType || 'application/octet-stream').slice(0, 200)
  const size = Number(body?.size)

  if (!UUID_RE.test(orderId)) return NextResponse.json({ error: "orderId notöğri" }, { status: 400 })
  if (!FILE_KINDS.includes(kind)) return NextResponse.json({ error: "kind notöğri" }, { status: 400 })
  if (!fileName) return NextResponse.json({ error: 'fileName kerak' }, { status: 400 })
  if (!Number.isFinite(size) || size <= 0) return NextResponse.json({ error: "size notöğri" }, { status: 400 })
  if (size > MAX_FILE_SIZE) {
    return NextResponse.json({ error: 'Fayl juda katta (maksimum 10 GB)' }, { status: 413 })
  }
  // Ixtiyoriy: fayl qaysi kitobga tegishli (bir buyurtmada bir nechta kitob bo'lishi mumkin)
  const orderItemId = body?.orderItemId ? String(body.orderItemId) : null
  if (orderItemId && !UUID_RE.test(orderItemId)) return NextResponse.json({ error: "orderItemId notöğri" }, { status: 400 })

  const fileId = randomUUID()
  const key = buildOrderFileKey(orderId, kind, fileId, fileName)
  const multipart = size > MULTIPART_THRESHOLD

  // Tezlik uchun parallel: kitob shu buyurtmaga tegishlimi + (katta fayl bo'lsa) R2 multipart ochish.
  // Buyurtma borligini alohida so'ramaymiz — order_files.order_id bog'lanishi (FK) insertda tekshiradi.
  const [itemRes, mpRes] = await Promise.allSettled([
    orderItemId
      ? serviceClient().from('order_items').select('id').eq('id', orderItemId).eq('order_id', orderId).maybeSingle()
      : Promise.resolve({ data: true }),
    multipart ? createMultipart(key, contentType) : Promise.resolve(null),
  ])
  const uploadId = mpRes.status === 'fulfilled' ? mpRes.value : null
  const itemOk = itemRes.status === 'fulfilled' && Boolean((itemRes.value as { data: unknown }).data)
  if (!itemOk || mpRes.status === 'rejected') {
    if (uploadId) await abortMultipart(key, uploadId).catch(() => {})
    if (!itemOk) return NextResponse.json({ error: 'Kitob bu buyurtmaga tegişli emas' }, { status: 400 })
    const reason = (mpRes as PromiseRejectedResult).reason
    return NextResponse.json({ error: `R2 xatosi: ${reason?.message ?? reason}` }, { status: 502 })
  }

  const { error: insertErr } = await serviceClient().from('order_files').insert({
    id: fileId,
    order_id: orderId,
    ...(orderItemId ? { order_item_id: orderItemId } : {}),
    kind,
    r2_key: key,
    file_name: fileName.slice(0, 255),
    content_type: contentType,
    size_bytes: size,
    status: 'pending',
    multipart_upload_id: uploadId,
    uploaded_by: actor.userId,
    uploaded_by_email: actor.email,
  })
  if (insertErr) {
    if (uploadId) await abortMultipart(key, uploadId).catch(() => {})
    // 23503 — buyurtma (yoki kitob) mavjud emas
    if (insertErr.code === '23503') return NextResponse.json({ error: 'Buyurtma topilmadi' }, { status: 404 })
    return NextResponse.json({ error: insertErr.message }, { status: 500 })
  }

  if (!multipart) {
    return NextResponse.json({ fileId, mode: 'single', url: presignPut(key) })
  }

  const partCount = Math.ceil(size / PART_SIZE)
  return NextResponse.json({
    fileId,
    mode: 'multipart',
    partSize: PART_SIZE,
    parts: presignParts(key, uploadId!, partCount),
  })
}
