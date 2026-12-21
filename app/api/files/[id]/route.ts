import { NextResponse, type NextRequest } from 'next/server'
import { UUID_RE, getFileActor, serviceClient } from '@/lib/storage/access'
import { logActivity } from '@/lib/activity/log'
import { presignGet, presignInlineStable } from '@/lib/storage/r2'

export const dynamic = 'force-dynamic'

/**
 * GET /api/files/:id            → R2 dagi faylga 302 (5 daqiqalik imzolangan havola, yuklab olish)
 * GET /api/files/:id?inline=1   → brauzerda ochish (PDF/rasm ko'rish)
 * GET /api/files/:id?json=1     → { url, size } (fetch orqali olish uchun; size — baytlarda)
 */
export async function GET(req: NextRequest, { params: paramsP }: { params: Promise<{ id: string }> }) {
  const params = await paramsP // Next 15: params — Promise (Tizim 9)
  const actor = await getFileActor()
  if (!actor) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (!UUID_RE.test(params.id)) return NextResponse.json({ error: "id notöğri" }, { status: 400 })

  const { data: file } = await serviceClient()
    .from('order_files')
    .select('r2_key, file_name, size_bytes')
    .eq('id', params.id)
    .eq('status', 'uploaded')
    .is('deleted_at', null)
    .maybeSingle()
  if (!file) return NextResponse.json({ error: 'Fayl topilmadi' }, { status: 404 })

  const inline = req.nextUrl.searchParams.get('inline') === '1'
  const asJson = req.nextUrl.searchParams.get('json') === '1'
  let url: string
  let freshFor = 0
  try {
    if (inline && !asJson) {
      // Körsatiş (Kanban muqova rasmlari va h.k.): havola soat davomida bir xil — yönaltiriş ham, rasmning özi ham
      // brauzer keşida qoladi. Avval har 4–5 daqiqada har rasm uçun server + yangi imzo + qayta yuklab oliş bölardi.
      ;({ url, freshFor } = presignInlineStable(file.r2_key, file.file_name))
    } else {
      url = presignGet(file.r2_key, file.file_name, inline)
    }
  } catch (e: any) {
    return NextResponse.json({ error: `R2 xatosi: ${e?.message ?? e}` }, { status: 502 })
  }

  // size — PDF ko'ruvchi faylni bo'laklab (Range) o'qishi uchun: R2 Content-Range sarlavhasini ko'rsatmaydi
  if (asJson) return NextResponse.json({ url, size: Number(file.size_bytes) || 0 })
  // Fayl id'si har yuklaşda yangi, şuning uçun eski rasm körinib qolmaydi. Yuklab oliş — keşlanmaydi.
  return NextResponse.redirect(url, {
    status: 302,
    headers: { 'Cache-Control': inline && freshFor > 30 ? `private, max-age=${freshFor}` : 'no-store' },
  })
}

/** Dizayner o'chira oladigan fayllar: buyurtmaning istalgan fayli (muqova, PDF, dizayn, namuna, rasm...).
 *  Faqat avtomatik yasalgan kichik rasmlar (preview) emas — ular asl fayl bilan birga o'zi o'chadi */
function designerMayDelete(kind: string) {
  return kind !== 'preview'
}

/**
 * DELETE /api/files/:id — admin/menejer har qanday faylni, dizayner ham (kichik rasmlardan tashqari).
 * Bazada deleted_at belgilanadi (fayl darhol hamma joydan yo'qoladi), so'ng R2 dan o'chiriladi.
 * Muqova o'chirilsa — undan yasalgan kichik rasmlar ("<nom>-preview(-hd).jpg") ham o'chadi.
 */
export async function DELETE(_req: NextRequest, { params: paramsP }: { params: Promise<{ id: string }> }) {
  const params = await paramsP // Next 15: params — Promise (Tizim 9)
  const actor = await getFileActor()
  if (!actor) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (!UUID_RE.test(params.id)) return NextResponse.json({ error: "id notöğri" }, { status: 400 })

  const db = serviceClient()
  const { data: file } = await db
    .from('order_files')
    .select('id, order_id, kind, file_name, r2_key')
    .eq('id', params.id)
    .is('deleted_at', null)
    .maybeSingle()
  if (!file) return NextResponse.json({ error: 'Fayl topilmadi' }, { status: 404 })

  const isDesigner = String(actor.role || '').toLowerCase() === 'designer'
  if (!actor.canDelete && !(isDesigner && designerMayDelete(file.kind))) {
    return NextResponse.json({ error: "Bu faylni öçirişga ruxsat yöq" }, { status: 403 })
  }

  let targets: { id: string; r2_key: string }[] = [file]
  if (file.kind !== 'preview') {
    const base = file.file_name.replace(/\.[^.]+$/, '')
    const { data: prevs } = await db
      .from('order_files')
      .select('id, r2_key')
      .eq('order_id', file.order_id)
      .eq('kind', 'preview')
      // Muqova — kichik va tiniq rasm; ichki blok PDF — 1-bet rasmi
      .in('file_name', file.kind === 'pdf' ? [`${base}-page1.jpg`] : [`${base}-preview.jpg`, `${base}-preview-hd.jpg`])
      .is('deleted_at', null)
    targets = targets.concat(prevs || [])
  }

  const { error } = await db
    .from('order_files')
    .update({ deleted_at: new Date().toISOString() })
    .in('id', targets.map((t) => t.id))
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })

  // R2 obyekti öçirilmaydi — fayl faqat bazada "öçirilgan" deb belgilanadi (kerak bo'lsa tiklaş mumkin).
  // Fayllar abadiy saqlanadi (2026-11-23 qarori)
  // Tarix: kim qaysi faylni o'chirdi
  if (file.order_id && file.kind !== 'preview') {
    await logActivity({ actor, action: 'file_delete', orderId: file.order_id, details: { file: file.file_name, kind: file.kind } })
  }
  return NextResponse.json({ ok: true, deleted: targets.map((t) => t.id) })
}
