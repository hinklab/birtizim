import { NextResponse, type NextRequest } from 'next/server'
import { UUID_RE, getFileActor, serviceClient } from '@/lib/storage/access'
import { SIMPLE_BOARD_CUSTOM, normalizeBoardLayout, placementValue } from '@/lib/mes/boardLayout'
import { syncCompanyFeatures } from '@/lib/company/configServer'
import { hasFeature } from '@/lib/company/features'

export const dynamic = 'force-dynamic'

/**
 * Buyurtmani taxtadagi erkin ustunga qo'yish yoki undan olish (lib/mes/boardLayout.ts).
 * POST { orderId, column: "<ustun kaliti>" | null }
 * Bosqich o'zgarmaydi: yozuv "<ustun>@<hozirgi bosqich>" — bosqich o'zgargach o'z-o'zidan kuchini yo'qotadi.
 */
export async function POST(req: NextRequest) {
  const actor = await getFileActor()
  if (!actor) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  // Hisobçi taxtada işlamaydi
  if (String(actor.role || '').toLowerCase() === 'accountant') return NextResponse.json({ error: 'Ruxsat yöq' }, { status: 403 })
  const body = await req.json().catch(() => null)
  const orderId = String(body?.orderId || '')
  if (!UUID_RE.test(orderId)) return NextResponse.json({ error: 'Buyurtma notöğri' }, { status: 400 })
  const column = body?.column ? String(body.column) : null
  const db = serviceClient()

  if (column) {
    const { data: cfg } = await db.from('crm_settings').select('value').eq('key', 'mes_board').maybeSingle()
    const layout = normalizeBoardLayout((cfg as { value?: unknown } | null)?.value)
    // Saqlangan ko'rinish yo'q — standart taxta: kitob qo'shimchasi o'chiq kompaniyada oddiy taxtaning ustunlari
    await syncCompanyFeatures()
    const known = layout ? layout.custom.some((c) => c.id === column)
      : !hasFeature('mes_books') && SIMPLE_BOARD_CUSTOM.some((c) => c.id === column)
    if (!known) return NextResponse.json({ error: 'Bunday ustun yöq — sahifani yangilang' }, { status: 409 })
  }
  const { data: order, error: readErr } = await db.from('orders').select('id, stage').eq('id', orderId).maybeSingle()
  if (readErr) return NextResponse.json({ error: readErr.message }, { status: 500 })
  if (!order) return NextResponse.json({ error: 'Buyurtma topilmadi' }, { status: 404 })

  const value = column ? placementValue(column, (order as { stage: string | null }).stage) : null
  const { error } = await db.from('orders').update({ board_column: value }).eq('id', orderId)
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ ok: true, board_column: value })
}
