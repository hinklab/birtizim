import { NextResponse, type NextRequest } from 'next/server'
import { serviceClient } from '@/lib/storage/access'
import { selectAll, selectAllIn } from '@/lib/supabase/fetchAll'
import { dbError, loadItems, wmsActor } from '@/lib/wms/server'
import { loadPurchases } from '@/lib/wms/purchases'
import { buildReport, type RMove } from '@/lib/wms/reportCalc'

export const dynamic = 'force-dynamic'

const COLS = 'id, item_id, kind, qty, unit_price, happened_on, order_id, auto_key, reverses'
const toMove = (m: any, reversed: Set<number>): RMove => ({
  id: Number(m.id), item_id: m.item_id, kind: m.kind, qty: Number(m.qty), unit_price: m.unit_price == null ? null : Number(m.unit_price),
  happened_on: m.happened_on, order_id: m.order_id, tag: m.auto_key || null, reverses: m.reverses, reversed: reversed.has(Number(m.id)),
})

/**
 * GET ?month=YYYY-MM — ombor hisoboti: oy sarfi (material va toifa bo'yicha), buyurtma tannarxi, hisobdan chiqarilgani,
 * yetkazib beruvchilar, narx o'zgarishi va «necha kunga yetadi». Hisob-kitob — lib/wms/reportCalc.ts.
 */
export async function GET(req: NextRequest) {
  const r = await wmsActor()
  if ('error' in r) return r.error
  const today = new Date(Date.now() + 5 * 3600_000).toISOString().slice(0, 10) // Toshkent
  const q = req.nextUrl.searchParams.get('month') || ''
  const month = /^\d{4}-\d{2}$/.test(q) && q <= today.slice(0, 7) ? q : today.slice(0, 7)
  // Kerakli oraliq: oy boshi yoki 30 kun oldin (qaysi erta bo'lsa) — «necha kunga yetadi» oxirgi 30 kun sarfidan
  const d30 = new Date(Date.parse(`${today}T00:00:00Z`) - 29 * 86_400_000).toISOString().slice(0, 10)
  const from = `${month}-01` < d30 ? `${month}-01` : d30
  const db = serviceClient()

  const [items, recent, priced, revs, purchases] = await Promise.all([
    loadItems(),
    selectAll<any>((a, b) => db.from('wms_moves').select(COLS).gte('happened_on', from).order('id').range(a, b)),
    // Narx tarixi: narxi yozilgan kirimlar (eskilari ham — oxirgi ikki narxni solishtirish uchun)
    selectAll<any>((a, b) => db.from('wms_moves').select(COLS).eq('kind', 'in').not('unit_price', 'is', null).lt('happened_on', from).order('id').range(a, b)),
    selectAll<any>((a, b) => db.from('wms_moves').select('reverses').not('reverses', 'is', null).order('id').range(a, b)),
    loadPurchases(2000),
  ])
  if ('error' in items) return dbError(items.error)
  const err = recent.error || priced.error || revs.error
  if (err) return dbError(err.message)
  if ('error' in purchases) return dbError(purchases.error)
  const reversed = new Set(((revs.data || []) as any[]).map((x) => Number(x.reverses)))
  const moves = [...(priced.data || []), ...(recent.data || [])].map((m) => toMove(m, reversed))

  const orderIds = Array.from(new Set(moves.filter((m) => m.order_id && m.happened_on.slice(0, 7) === month).map((m) => m.order_id as string)))
  const orders = orderIds.length
    ? await selectAllIn<any>(orderIds, (chunk, a, b) => db.from('orders').select('id, order_number, order_name, total_amount, order_items(name)').in('id', chunk).order('id').range(a, b))
    : { data: [] as any[], error: null }
  if (orders.error) return dbError(orders.error.message)

  const report = buildReport({
    month, today,
    items: items.items.map((i) => ({ id: i.id, name: i.name, category: i.category, unit: i.unit, qty: i.qty, avg_price: i.avg_price, archived: i.archived })),
    moves,
    orders: ((orders.data || []) as any[]).map((o) => ({ id: o.id, order_number: o.order_number || '—', title: o.order_items?.[0]?.name || o.order_name || '', total_amount: Number(o.total_amount) || 0 })),
    purchases: purchases.purchases.map((p) => ({ supplier: p.supplier, happened_on: p.happened_on, total: p.total, paid: p.paid, debt: p.debt, cancelled: p.cancelled })),
  })
  return NextResponse.json({ report })
}
