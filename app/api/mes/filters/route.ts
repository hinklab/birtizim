import { NextResponse, type NextRequest } from 'next/server'
import { getFileActor, serviceClient } from '@/lib/storage/access'
import { BOARD_FILTER_IDS, normalizeEnabledFilters } from '@/lib/mes/boardFilters'

export const dynamic = 'force-dynamic'

// Taxtada ko'rinadigan filtrlar (lib/mes/boardFilters.ts). Bazada: crm_settings, kalit 'mes_filters'. Yo'q bo'lsa — hammasi.

const isAdmin = (role: unknown) => String(role || '').toLowerCase() === 'admin'

/** GET → { enabled } — taxtani ko'radigan har bir xodim uchun */
export async function GET() {
  const actor = await getFileActor()
  if (!actor) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const { data, error } = await serviceClient().from('crm_settings').select('value').eq('key', 'mes_filters').maybeSingle()
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ enabled: normalizeEnabledFilters((data as { value?: unknown } | null)?.value) })
}

/** POST { enabled: [...] } — faqat admin */
export async function POST(req: NextRequest) {
  const actor = await getFileActor()
  if (!actor || !isAdmin(actor.role)) return NextResponse.json({ error: 'Filtrlarni faqat admin sozlaydi' }, { status: 403 })
  const body = await req.json().catch(() => null)
  if (!Array.isArray(body?.enabled)) return NextResponse.json({ error: 'Röyxat kerak' }, { status: 400 })
  const enabled = BOARD_FILTER_IDS.filter((id) => body.enabled.includes(id))
  const { error } = await serviceClient().from('crm_settings').upsert({ key: 'mes_filters', value: { enabled }, updated_at: new Date().toISOString() })
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ enabled })
}
