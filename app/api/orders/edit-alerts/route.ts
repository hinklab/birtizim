import { NextResponse } from 'next/server'
import { getFileActor, serviceClient } from '@/lib/storage/access'
import { unseenEdits } from '@/lib/orders/editAlerts'

export const dynamic = 'force-dynamic'

/** GET — Kanban uchun: dizayn bosqichidagi qaysi buyurtmalar tahrirlangan va dizayner hali ko'rmagan (orderId ro'yxati) */
export async function GET() {
  const actor = await getFileActor()
  if (!actor) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (!['admin', 'manager', 'sales', 'designer'].includes(String(actor.role || '').toLowerCase())) return NextResponse.json({ orderIds: [] })
  const { data } = await serviceClient().from('orders').select('id').in('stage', ['design', 'design_ready'])
  const map = await unseenEdits((data || []).map((o) => o.id))
  return NextResponse.json({ orderIds: Array.from(map.keys()) })
}
