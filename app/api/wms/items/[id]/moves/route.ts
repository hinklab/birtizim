import { NextResponse, type NextRequest } from 'next/server'
import { serviceClient } from '@/lib/storage/access'
import { bad, dbError, UUID, wmsActor } from '@/lib/wms/server'
import type { WmsMove } from '@/lib/wms/shared'

export const dynamic = 'force-dynamic'

/** GET — material harakatlari tarixi (oxirgi 300 ta, yangisi tepada) */
export async function GET(_req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const r = await wmsActor()
  if ('error' in r) return r.error
  const { id } = await ctx.params
  if (!UUID.test(id)) return bad('Material topilmadi', 404)
  const { data, error } = await serviceClient().from('wms_moves')
    .select('id, kind, qty, unit_price, reason, happened_on, employee_name, created_at, reverses, auto_key, order:orders(order_number)')
    .eq('item_id', id).order('id', { ascending: false }).limit(300)
  if (error) return dbError(error.message)
  const reversed = new Set((data || []).map((m: any) => m.reverses).filter(Boolean))
  const moves: WmsMove[] = (data || []).map((m: any) => ({
    id: m.id, kind: m.kind, qty: Number(m.qty), unit_price: m.unit_price == null ? null : Number(m.unit_price),
    reason: m.reason || '', order_number: m.order?.order_number || null, happened_on: m.happened_on,
    employee_name: m.employee_name || '', created_at: m.created_at, reverses: m.reverses, reversed: reversed.has(m.id), tag: m.auto_key || null,
  }))
  return NextResponse.json({ moves })
}
