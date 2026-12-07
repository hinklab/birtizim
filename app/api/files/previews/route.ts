import { NextResponse, type NextRequest } from 'next/server'
import { UUID_RE, getFileActor, serviceClient } from '@/lib/storage/access'

export const dynamic = 'force-dynamic'

/**
 * GET ?orderIds=a,b,c — Kanban kartalari uchun muqova kichik rasmlari.
 * → { previews: { [orderId]: fileId } }  (har buyurtma uchun eng yangisi)
 * Rasm <img src="/api/files/{fileId}?inline=1"> orqali ochiladi.
 */
export async function GET(req: NextRequest) {
  const actor = await getFileActor()
  if (!actor) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const ids = (req.nextUrl.searchParams.get('orderIds') || '')
    .split(',')
    .map((s) => s.trim())
    .filter((s) => UUID_RE.test(s))
    .slice(0, 500)
  if (!ids.length) return NextResponse.json({ previews: {} })

  const { data, error } = await serviceClient()
    .from('order_files')
    .select('id, order_id, uploaded_at')
    .in('order_id', ids)
    .eq('kind', 'preview')
    .not('file_name', 'like', '%-preview-hd.jpg')
    .not('file_name', 'like', '%-page1.jpg')
    .eq('status', 'uploaded')
    .is('deleted_at', null)
    .order('uploaded_at', { ascending: false })
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })

  const previews: Record<string, string> = {}
  for (const f of data || []) if (!previews[f.order_id as string]) previews[f.order_id as string] = f.id as string
  return NextResponse.json({ previews })
}
