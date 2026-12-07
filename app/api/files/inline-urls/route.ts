import { NextResponse, type NextRequest } from 'next/server'
import { UUID_RE, getFileActor, serviceClient } from '@/lib/storage/access'
import { presignInlineStable } from '@/lib/storage/r2'

export const dynamic = 'force-dynamic'

/** Kanban kichik rasmlari havolasi shuncha soat bir xil — brauzer rasmni keshidan oladi */
const WINDOW_HOURS = 6
const MAX_IDS = 400

/**
 * POST /api/files/inline-urls { ids: string[] } → { urls: { [fileId]: url }, freshFor }
 *
 * Kanban muqova / 1-bet kichik rasmlari (kind 'preview') uchun R2 havolalari — BITTA so'rovda (HOLAT.md T10).
 * Oldin har rasm alohida /api/files/:id?inline=1 → middleware + xodim tekshiruvi + baza + 302 edi.
 * Faqat 'preview' turidagi fayllar: asl PDF/Corel fayllari bu yo'l bilan uzoq muddatli havola olmaydi.
 */
export async function POST(req: NextRequest) {
  const actor = await getFileActor()
  if (!actor) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const body = await req.json().catch(() => null)
  const ids = Array.from(new Set(((body?.ids || []) as unknown[]).filter((x): x is string => typeof x === 'string' && UUID_RE.test(x)))).slice(0, MAX_IDS)
  if (!ids.length) return NextResponse.json({ urls: {}, freshFor: 0 })

  const { data, error } = await serviceClient()
    .from('order_files')
    .select('id, r2_key, file_name')
    .in('id', ids)
    .eq('kind', 'preview')
    .eq('status', 'uploaded')
    .is('deleted_at', null)
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })

  const urls: Record<string, string> = {}
  let freshFor = 0
  try {
    for (const f of data || []) {
      const r = presignInlineStable(f.r2_key, f.file_name, WINDOW_HOURS)
      urls[f.id] = r.url
      freshFor = r.freshFor
    }
  } catch (e: any) {
    return NextResponse.json({ error: `R2 xatosi: ${e?.message ?? e}` }, { status: 502 })
  }
  return NextResponse.json({ urls, freshFor }, { headers: { 'Cache-Control': 'no-store' } })
}
