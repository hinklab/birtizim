import { presignInlineStable } from '@/lib/storage/r2'
import { NextResponse, type NextRequest } from 'next/server'
import { FILE_KINDS, UUID_RE, getFileActor, serviceClient } from '@/lib/storage/access'

export const dynamic = 'force-dynamic'

/** GET ?orderId=...&kind=... — buyurtmaning yuklangan fayllari ro'yxati. */
export async function GET(req: NextRequest) {
  const actor = await getFileActor()
  if (!actor) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const orderId = req.nextUrl.searchParams.get('orderId') ?? ''
  const kind = req.nextUrl.searchParams.get('kind')
  if (!UUID_RE.test(orderId)) return NextResponse.json({ error: "orderId notöğri" }, { status: 400 })
  if (kind && !FILE_KINDS.includes(kind as any)) {
    return NextResponse.json({ error: "kind notöğri" }, { status: 400 })
  }

  let query = serviceClient()
    .from('order_files')
    .select('id, order_id, order_item_id, kind, file_name, content_type, size_bytes, uploaded_by_email, uploaded_at, r2_key')
    .eq('order_id', orderId)
    .eq('status', 'uploaded')
    .is('deleted_at', null)
    .order('uploaded_at', { ascending: false })
  // Kanban uchun kichik rasmlar (preview) oddiy fayllar ro'yxatida ko'rinmaydi
  query = kind ? query.eq('kind', kind) : query.not('kind', 'in', '(preview,chat)') // chat — dizayn chatida ko'rinadi

  const { data, error } = await query
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  // Kichik rasmlar (preview) — to'g'ridan R2 havolasi (6 soat bir xil, brauzer keshlaydi). Oldin har rasm alohida
  // /api/files/:id → xodim tekshiruvi + baza + 302 edi (dizayn kartasida ~0,5–1 s, 2026-12-02)
  const files = (data ?? []).map(({ r2_key, ...f }: any) => {
    if (f.kind !== 'preview' || !r2_key) return f
    try { return { ...f, inline_url: presignInlineStable(r2_key, f.file_name, 6).url } } catch { return f }
  })
  return NextResponse.json({ files })
}
