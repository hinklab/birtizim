import { NextResponse, type NextRequest } from 'next/server'
import { timed } from '@/lib/perf/serverTiming'
import { getFileActor, serviceClient } from '@/lib/storage/access'
import { normalizeBoardLayout } from '@/lib/mes/boardLayout'

export const dynamic = 'force-dynamic'

// Ishlab chiqarish taxtasining ko'rinishi (bo'limlar, ustunlar tartibi, nomlari, yashirilganlar) — lib/mes/boardLayout.ts.
// Bazada: crm_settings, kalit 'mes_board' (jadval — umumiy kalit-qiymat ombori). Yo'q bo'lsa — standart ko'rinish.

const isAdmin = (role: unknown) => String(role || '').toLowerCase() === 'admin'

/** GET → { layout } — taxtani ko'radigan har bir xodim uchun (null — standart) */
async function handleGET() {
  const actor = await getFileActor()
  if (!actor) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const { data, error } = await serviceClient().from('crm_settings').select('value').eq('key', 'mes_board').maybeSingle()
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ layout: normalizeBoardLayout((data as { value?: unknown } | null)?.value) })
}

/** POST { layout } — saqlaydi; { reset: true } — standartga qaytaradi. Faqat admin */
async function handlePOST(req: NextRequest) {
  const actor = await getFileActor()
  if (!actor || !isAdmin(actor.role)) return NextResponse.json({ error: 'Taxtani faqat admin özgartiradi' }, { status: 403 })
  const body = await req.json().catch(() => null)
  const db = serviceClient()
  if (body?.reset === true) {
    const { error } = await db.from('crm_settings').delete().eq('key', 'mes_board')
    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
    return NextResponse.json({ layout: null })
  }
  const layout = normalizeBoardLayout(body?.layout)
  if (!layout) return NextResponse.json({ error: 'Taxta körinişi notöğri' }, { status: 400 })
  const { error } = await db.from('crm_settings').upsert({ key: 'mes_board', value: layout, updated_at: new Date().toISOString() })
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ layout })
}

// Javobga server vaqti (lib/perf/serverTiming.ts): app, actor, db, dbn
export const GET = timed(handleGET)
export const POST = timed(handlePOST)
