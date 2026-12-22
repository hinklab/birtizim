import { NextResponse } from 'next/server'
import { serviceClient } from '@/lib/storage/access'
import { selectAllIn } from '@/lib/supabase/fetchAll'
import { formatClientLabel } from '@/lib/orders/displayNumber'
import { dbError, wmsActor } from '@/lib/wms/server'
import type { WmsReadyRow } from '@/lib/wms/shared'

export const dynamic = 'force-dynamic'

/** GET — tayyor mahsulot: «Tayyor» bosqichidagi, hali mijozga topshirilmagan buyurtmalar (eng uzoq kutayotgani tepada) */
export async function GET() {
  const r = await wmsActor()
  if ('error' in r) return r.error
  const db = serviceClient()
  const { data, error } = await db.from('orders')
    .select('id, order_number, order_name, quantity, hashtags, deadline, updated_at, remaining_amount, remaining_paid, client:clients(client_code, company_name, first_name, last_name), order_items(name)')
    .eq('stage', 'ready').neq('status', 'archived').neq('status', 'cancelled').order('updated_at', { ascending: true }).limit(1000)
  if (error) return dbError(error.message)
  const list = (data || []) as any[]
  // Qachon tayyor bo'lgani — bosqich tarixidagi oxirgi «ready» yozuvi; bo'lmasa — oxirgi o'zgarish vaqti
  const hist = list.length
    ? await selectAllIn<any>(list.map((o) => o.id), (chunk, a, b) => db.from('order_stage_history').select('order_id, changed_at').eq('stage', 'ready').in('order_id', chunk).order('changed_at').range(a, b))
    : { data: [] as any[], error: null }
  const since = new Map<string, string>()
  for (const h of (hist.data || []) as any[]) since.set(h.order_id, h.changed_at)
  const rows: WmsReadyRow[] = list.map((o) => ({
    id: o.id, order_number: o.order_number || '—', title: o.order_items?.[0]?.name || o.order_name || '',
    client: formatClientLabel(o.client, o.hashtags?.[0] || '') || '', quantity: Number(o.quantity) || 0,
    ready_at: since.get(o.id) || o.updated_at, deadline: o.deadline || null,
    unpaid: o.remaining_paid ? 0 : Math.max(0, Number(o.remaining_amount) || 0),
  })).sort((a, b) => a.ready_at.localeCompare(b.ready_at))
  return NextResponse.json({ rows })
}
