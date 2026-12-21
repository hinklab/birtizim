import { NextResponse, type NextRequest } from 'next/server'
import { UUID_RE, getFileActor, serviceClient } from '@/lib/storage/access'

export const dynamic = 'force-dynamic'

/**
 * GET ?clientId=…&kind=pdf — mijozning oldingi buyurtmalariga saytda (R2) yuklangan fayllari.
 * "Fayllari tayyor" buyurtmada ichki blok faylini shu arxivdan tanlash uchun.
 * → { files: [{ id, fileName, sizeBytes, uploadedAt, orderNumber, orderName, coverReady }] }
 *   coverReady — shu fayl olingan buyurtmada muqova Corel (.cdr) fayli bor: dizaynersiz to'g'ridan-to'g'ri bosmaga o'tsa bo'ladi
 *   coverFiles, coverPreviewId (2026-12-02) — o'sha buyurtmaning muqova fayllari nomi (dizaynersiz bosmaga o'tsa aynan shular
 *   nusxalanadi — /api/files/copy withCover) va muqova rasmi: menejer qaysi muqova bilan ketishini ko'rib tanlasin
 *   prev (2026-12-21) — o'sha kitob oldin qanday bosilgan: bet soni, format, ichki va muqova qog'ozi, laminatsiya
 *   (matte/glyans), 1 dona narxi va nusxa soni. Qayta pechatda menejer ko'rib, shunga qarab to'ldiradi
 */
export async function GET(req: NextRequest) {
  const actor = await getFileActor()
  if (!actor) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const clientId = req.nextUrl.searchParams.get('clientId') || ''
  const kind = req.nextUrl.searchParams.get('kind') || 'pdf'
  if (!UUID_RE.test(clientId)) return NextResponse.json({ error: 'clientId notöğri' }, { status: 400 })

  const db = serviceClient()
  const { data: orders, error: oErr } = await db
    .from('orders')
    .select('id, order_number, order_name')
    .eq('client_id', clientId)
    .limit(1000)
  if (oErr) return NextResponse.json({ error: oErr.message }, { status: 500 })
  if (!orders?.length) return NextResponse.json({ files: [] })

  const byId = new Map(orders.map((o) => [o.id as string, o]))
  const { data: files, error } = await db
    .from('order_files')
    .select('id, order_id, order_item_id, file_name, size_bytes, uploaded_at, created_at')
    .in('order_id', orders.map((o) => o.id))
    .eq('kind', kind)
    .eq('status', 'uploaded')
    .is('deleted_at', null)
    .order('created_at', { ascending: false })
    .limit(300)
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })

  // Muqovasi tayyor buyurtmalar (Corel .cdr bor) — bosmaga o'tish sharti bilan bir xil
  const srcOrderIds = Array.from(new Set((files || []).map((f) => f.order_id as string)))
  const { data: cdr } = srcOrderIds.length
    ? await db.from('order_files').select('order_id').in('order_id', srcOrderIds)
        .eq('status', 'uploaded').is('deleted_at', null).neq('kind', 'chat').ilike('file_name', '%.cdr')
    : { data: [] as { order_id: string }[] }
  const withCover = new Set((cdr || []).map((r) => r.order_id as string))

  // Muqova fayllari va rasmi — /api/files/copy (withCover) bilan bir xil tanlov: cover/approval hammasi, design'dan faqat .cdr
  const { data: coverRows } = srcOrderIds.length
    ? await db.from('order_files').select('id, order_id, kind, file_name, uploaded_at').in('order_id', srcOrderIds)
        .in('kind', ['cover', 'approval', 'design', 'preview']).eq('status', 'uploaded').is('deleted_at', null)
        .order('uploaded_at', { ascending: false })
    : { data: [] as any[] }
  const covers = new Map<string, { names: string[]; previewId: string | null }>()
  const base = (n: string) => n.replace(/\.[^.]+$/, '').toLowerCase()
  for (const oid of srcOrderIds) {
    const rows = ((coverRows || []) as { id: string; order_id: string; kind: string; file_name: string }[]).filter((r) => r.order_id === oid)
    const files = rows.filter((r) => r.kind === 'cover' || r.kind === 'approval' || (r.kind === 'design' && /\.cdr$/i.test(r.file_name)))
    const previews = rows.filter((r) => r.kind === 'preview' && /-preview\.jpg$/i.test(r.file_name))
    // Rasm: muqova faylidan yasalgan (Corel birinchi), bo'lmasa — buyurtmaning eng yangi muqova rasmi
    const ordered = [...files].sort((a, b) => Number(/\.cdr$/i.test(b.file_name)) - Number(/\.cdr$/i.test(a.file_name)))
    const match = ordered.map((f) => previews.find((p) => p.file_name.toLowerCase() === `${base(f.file_name)}-preview.jpg`)).find(Boolean)
    covers.set(oid, { names: ordered.map((f) => f.file_name), previewId: (match || previews[0])?.id ?? null })
  }

  // Kitobning oldingi ma'lumotlari: fayl qaysi kitobga yuklangan bo'lsa o'sha (order_item_id), bo'lmasa buyurtmaning birinchi kitobi
  const { data: itemRows } = srcOrderIds.length
    ? await db.from('order_items').select('id, order_id, quantity, unit_price, spec, created_at').in('order_id', srcOrderIds)
        .order('created_at', { ascending: true })
    : { data: [] as any[] }
  type ItemRow = { id: string; order_id: string; quantity: number | null; unit_price: number | null; spec: Record<string, unknown> | null }
  const items = (itemRows || []) as ItemRow[]
  const prevOf = (orderId: string, itemId: string | null) => {
    const it = (itemId && items.find((i) => i.id === itemId)) || items.find((i) => i.order_id === orderId)
    if (!it) return null
    const sp = (it.spec || {}) as Record<string, unknown>
    const str = (k: string) => (typeof sp[k] === 'string' && sp[k] ? String(sp[k]) : null)
    return {
      pages: Number(sp.pages) > 0 ? Number(sp.pages) : null,
      format: str('format'),
      paper: str('paper'),
      coverType: str('coverType'),
      coverPaper: str('coverPaper'),
      lamination: str('lamination'),
      unitPrice: Number(it.unit_price) > 0 ? Number(it.unit_price) : null,
      copies: Number(it.quantity) > 0 ? Number(it.quantity) : null,
    }
  }

  return NextResponse.json({
    files: (files || []).map((f) => {
      const o = byId.get(f.order_id as string)
      return {
        id: f.id,
        fileName: f.file_name,
        sizeBytes: f.size_bytes,
        uploadedAt: f.uploaded_at || f.created_at,
        orderNumber: o?.order_number ?? '',
        orderName: o?.order_name ?? '',
        coverReady: withCover.has(f.order_id as string),
        coverFiles: covers.get(f.order_id as string)?.names ?? [],
        coverPreviewId: covers.get(f.order_id as string)?.previewId ?? null,
        prev: prevOf(f.order_id as string, (f.order_item_id as string | null) ?? null),
      }
    }),
  })
}
