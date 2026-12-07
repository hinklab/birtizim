import 'server-only'
import { serviceClient } from '@/lib/storage/access'

// Dizayn bosqichidagi buyurtma tahrirlangan, dizayner hali "Ko'rdim" demagan — ogohlantirish.
// Ma'lumot activity_log dan: 'order_edit' (dizayn bosqichida, o'zgarish bor) va 'edit_seen' (dizayner ko'rdi).

export type EditAlert = { at: string; by: string | null; changes: string[] }
const DESIGN = new Set(['design', 'design_ready'])

/** Buyurtmalar bo'yicha ko'rilmagan tahrirlar: orderId → ro'yxat (eskisidan yangisiga) */
export async function unseenEdits(orderIds: string[]): Promise<Map<string, EditAlert[]>> {
  const out = new Map<string, EditAlert[]>()
  if (!orderIds.length) return out
  const { data, error } = await serviceClient()
    .from('activity_log')
    .select('order_id, action, created_at, actor_name, details')
    .in('order_id', orderIds)
    .in('action', ['order_edit', 'edit_seen'])
    .order('created_at', { ascending: true })
  if (error) return out
  for (const r of (data || []) as { order_id: string; action: string; created_at: string; actor_name: string | null; details: any }[]) {
    if (r.action === 'edit_seen') { out.delete(r.order_id); continue }
    const changes = Array.isArray(r.details?.changes) ? (r.details.changes as string[]) : []
    if (!changes.length || !DESIGN.has(String(r.details?.stage || ''))) continue
    const list = out.get(r.order_id) || []
    list.push({ at: r.created_at, by: r.actor_name, changes })
    out.set(r.order_id, list)
  }
  return out
}
