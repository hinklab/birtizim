import { NextResponse, type NextRequest } from 'next/server'
import { randomUUID } from 'node:crypto'
import { UUID_RE, getFileActor, orderExists, serviceClient } from '@/lib/storage/access'
import { logActivity } from '@/lib/activity/log'

const FINISHED_STAGES = ['ready', 'delivered', 'cancelled']
import { buildOrderFileKey, copyObject } from '@/lib/storage/r2'

export const dynamic = 'force-dynamic'

/**
 * POST { sourceFileId, orderId, orderItemId?, withCover? }
 * withCover — manba buyurtmaning amaldagi muqova fayllari ham nusxalanadi (dizaynersiz to'g'ridan-to'g'ri bosma uchun)
 * Mijoz arxividagi faylni yangi buyurtmaga R2 ichida nusxalaydi (qayta yuklamasdan).
 * Alohida nusxa — eski buyurtma yoki uning fayli o'chirilsa ham yangisi saqlanib qoladi.
 * Faqat shu mijozning o'z fayllari nusxalanadi.
 *
 * move (2026-12-21, egasi) — dizaynersiz to'g'ridan-to'g'ri bosma: fayl NUSXALANMAYDI, eski buyurtmadan yangisiga
 * KO'CHADI (bazadagi yozuv yangi buyurtmaga o'tadi, R2 dagi fayl o'sha-o'sha — ikkinchi nusxa paydo bo'lmaydi).
 * Har kitob fayli bitta bo'lib, eng so'nggi buyurtmada turadi; arxivdan tanlashda bitta kitob ikki marta chiqmaydi.
 * Faqat eski buyurtma tugagan bo'lsa (Tayyor / topshirilgan / bekor) — ishlayotgan buyurtmadan fayl olinmaydi
 * (unda nusxalanadi). Dizaynerga ketadigan buyurtmada nusxalash avvalgidek.
 * → { fileId, moved? }
 */
export async function POST(req: NextRequest) {
  const actor = await getFileActor()
  if (!actor) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const body = await req.json().catch(() => null)
  const sourceFileId = String(body?.sourceFileId ?? '')
  const orderId = String(body?.orderId ?? '')
  const orderItemId = body?.orderItemId ? String(body.orderItemId) : null
  if (!UUID_RE.test(sourceFileId) || !UUID_RE.test(orderId) || (orderItemId && !UUID_RE.test(orderItemId))) {
    return NextResponse.json({ error: 'Parametrlar notöğri' }, { status: 400 })
  }
  if (!(await orderExists(orderId))) return NextResponse.json({ error: 'Buyurtma topilmadi' }, { status: 404 })

  const db = serviceClient()
  const { data: src } = await db
    .from('order_files')
    .select('id, order_id, kind, r2_key, file_name, content_type, size_bytes, status, deleted_at')
    .eq('id', sourceFileId)
    .maybeSingle()
  if (!src || src.status !== 'uploaded' || src.deleted_at) {
    return NextResponse.json({ error: 'Arxivdagi fayl topilmadi' }, { status: 404 })
  }

  // Manba fayl va yangi buyurtma bitta mijozga tegishli bo'lishi shart
  const { data: pair } = await db.from('orders').select('id, client_id').in('id', [src.order_id, orderId])
  const srcClient = pair?.find((o) => o.id === src.order_id)?.client_id
  const dstClient = pair?.find((o) => o.id === orderId)?.client_id
  if (!srcClient || srcClient !== dstClient) {
    return NextResponse.json({ error: 'Fayl boşqa mijozga tegişli' }, { status: 403 })
  }
  if (orderItemId) {
    const { data: item } = await db.from('order_items').select('id').eq('id', orderItemId).eq('order_id', orderId).maybeSingle()
    if (!item) return NextResponse.json({ error: 'Kitob bu buyurtmaga tegişli emas' }, { status: 400 })
  }

  // Ko'chirish (dizaynersiz bosma): yozuvlar yangi buyurtmaga o'tadi, R2 ga tegilmaydi
  if (body?.move === true) {
    const { data: srcOrder } = await db.from('orders').select('stage').eq('id', src.order_id).maybeSingle()
    if (srcOrder && FINISHED_STAGES.includes(String(srcOrder.stage || ''))) {
      const { data: rows } = await db.from('order_files')
        .select('id, kind, file_name')
        .eq('order_id', src.order_id).eq('status', 'uploaded').is('deleted_at', null)
        .in('kind', ['pdf', 'preview', 'cover', 'approval', 'design'])
      const list = (rows || []) as { id: string; kind: string; file_name: string }[]
      const baseOf = (n: string) => n.replace(/\.[^.]+$/, '')
      // Ichki PDF (tanlangani) va muqova fayllari (withCover: cover/approval hammasi, design'dan faqat .cdr)
      const main = list.filter((f) => f.id === src.id || (body?.withCover === true && (f.kind === 'cover' || f.kind === 'approval' || (f.kind === 'design' && /\.cdr$/i.test(f.file_name)))))
      // Ularning kichik rasmlari: "<nom>-page1.jpg", "<nom>-preview.jpg", "<nom>-preview-hd.jpg"
      const previewNames = new Set(main.flatMap((f) => {
        const b = baseOf(f.file_name)
        return f.kind === 'pdf' ? [`${b}-page1.jpg`] : [`${b}-preview.jpg`, `${b}-preview-hd.jpg`]
      }))
      const previews = list.filter((f) => f.kind === 'preview' && previewNames.has(f.file_name))
      const ids = [...main, ...previews].map((f) => f.id)
      const { error: mvErr } = await db.from('order_files')
        .update({ order_id: orderId, order_item_id: orderItemId })
        .in('id', ids)
      if (mvErr) return NextResponse.json({ error: `Fayl köçmadi: ${mvErr.message}` }, { status: 502 })
      const covers = main.filter((f) => f.id !== src.id).length
      await logActivity({ actor, action: 'file_move', orderId, details: { file: src.file_name, kind: src.kind, fromOrderId: src.order_id, covers, files: ids.length } })
      return NextResponse.json({ fileId: src.id, covers, moved: true })
    }
  }

  type Src = { kind: string; r2_key: string; file_name: string; content_type: string | null; size_bytes: number | null }
  const now = new Date().toISOString()
  async function copyOne(f: Src): Promise<string> {
    const id = randomUUID()
    const key = buildOrderFileKey(orderId, f.kind as any, id, f.file_name)
    await copyObject(f.r2_key, key)
    const { error } = await db.from('order_files').insert({
      id,
      order_id: orderId,
      ...(orderItemId ? { order_item_id: orderItemId } : {}),
      kind: f.kind,
      r2_key: key,
      file_name: f.file_name,
      content_type: f.content_type,
      size_bytes: f.size_bytes,
      status: 'uploaded',
      uploaded_by: actor!.userId,
      uploaded_by_email: actor!.email,
      uploaded_at: now,
    })
    if (error) throw new Error(error.message)
    return id
  }

  let fileId: string
  try {
    fileId = await copyOne(src as Src)
  } catch (e: any) {
    return NextResponse.json({ error: `Nusxalanmadi: ${e?.message ?? e}` }, { status: 502 })
  }

  /**
   * Fayl bilan birga uning kichik rasmlari ham ko'çadi (2026-11-26): muqova → "<nom>-preview.jpg" / "-preview-hd.jpg",
   * ichki PDF → "<nom>-page1.jpg". Oldin faqat faylning özi ko'çardi — arxivdan to'ğridan-to'ğri bosmaga
   * o'tgan buyurtmaning Muqova kartasida rasm çiqmasdi (.cdr dan rasmni faqat yuklaşda brauzer yasaydi)
   */
  async function copyPreviews(f: Src) {
    const base = f.file_name.replace(/\.[^.]+$/, '')
    const names = f.kind === 'pdf' ? [`${base}-page1.jpg`] : [`${base}-preview.jpg`, `${base}-preview-hd.jpg`]
    const { data: pv } = await db.from('order_files')
      .select('kind, r2_key, file_name, content_type, size_bytes, uploaded_at')
      .eq('order_id', src!.order_id).eq('kind', 'preview').eq('status', 'uploaded').is('deleted_at', null)
      .in('file_name', names).order('uploaded_at', { ascending: false })
    const seen = new Set<string>()
    for (const p of pv || []) {
      if (seen.has(p.file_name)) continue // har nomdan eng yangisi
      seen.add(p.file_name)
      try { await copyOne(p as Src) } catch { /* rasm ixtiyoriy — fayl baribir ko'çdi */ }
    }
  }
  await copyPreviews(src as Src)

  let covers = 0
  if (body?.withCover === true) {
    const { data: coverFiles } = await db.from('order_files')
      .select('kind, r2_key, file_name, content_type, size_bytes')
      .eq('order_id', src.order_id).eq('status', 'uploaded').is('deleted_at', null)
      .in('kind', ['cover', 'approval', 'design'])
    // Muqova: cover/approval hammasi; "design" ichidan faqat Corel (.cdr) — logo/rasm/ovozli izohlar emas
    const list = (coverFiles || []).filter((f) => f.kind !== 'design' || /\.cdr$/i.test(f.file_name))
    try {
      for (const f of list) { await copyOne(f as Src); covers++; await copyPreviews(f as Src) }
    } catch (e: any) {
      return NextResponse.json({ error: `Muqova nusxalanmadi: ${e?.message ?? e}`, fileId }, { status: 502 })
    }
  }
  // Tarix: arxivdagi buyurtmadan fayl (va muqova) nusxalandi
  await logActivity({ actor, action: 'file_copy', orderId, details: { file: src.file_name, kind: src.kind, fromOrderId: src.order_id, covers } })
  return NextResponse.json({ fileId, covers })
}
