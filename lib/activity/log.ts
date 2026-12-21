import 'server-only'
import { serviceClient } from '@/lib/storage/access'
import { formatClientLabel } from '@/lib/orders/displayNumber'

// Harakatlar tarixi (activity_log). Har bir amal: kim (profil), qachon (soniyasigacha), qaysi mijozning qaysi
// buyurtmasida, qaysi ishda nima qildi. Ism, mijoz va kitob nomi shu paytdagi holatda saqlanadi.
// Yozib bo'lmasa (masalan, jadval hali yaratilmagan) — asosiy amal to'xtamaydi, faqat serverda xabar qoladi.

export type ActivityAction =
  | 'order_create' | 'order_edit' | 'spec_edit' | 'order_delete'
  | 'stage_move' | 'design_ready' | 'cancel' | 'archive'
  | 'track_start' | 'track_done' | 'track_reopen' | 'issue' | 'issue_clear'
  | 'defect'
  | 'edit_seen'
  | 'file_upload' | 'file_replace' | 'file_copy' | 'file_move' | 'file_delete' | 'file_upload_failed'
  | 'finance_create' | 'finance_edit' | 'finance_delete' | 'finance_lock' | 'finance_unlock' | 'cash_close'
  | 'debt_create' | 'debt_pay' | 'debt_delete'

type Actor = { employeeId?: string | null; userId?: string | null; role?: string | null } | null | undefined
type OrderSnap = { order_number: string | null; client_label: string | null; book_name: string | null }

export type ActivityInput = {
  actor: Actor
  action: ActivityAction
  orderId?: string | null
  track?: string | null
  fromStage?: string | null
  toStage?: string | null
  details?: Record<string, unknown>
  /** O'chirishdan oldin olingan nusxa (buyurtma o'chirilsa ham tarixda nomi qoladi) */
  order?: OrderSnap | null
}

let warned = false

/** Buyurtma nusxasi: raqami, mijozi, kitob nomi */
export async function orderSnapshot(orderId: string): Promise<OrderSnap | null> {
  const { data } = await serviceClient()
    .from('orders')
    .select('order_number, order_name, hashtags, client:clients(client_code, company_name, first_name, last_name), order_items(name)')
    .eq('id', orderId)
    .maybeSingle()
  if (!data) return null
  const d = data as any
  return {
    order_number: d.order_number ?? null,
    client_label: formatClientLabel(d.client, d.hashtags?.[0] || '—'),
    book_name: d.order_items?.[0]?.name || d.order_name || null,
  }
}

export async function logActivity(input: ActivityInput): Promise<void> {
  try {
    const db = serviceClient()
    const empQuery = input.actor?.employeeId
      ? db.from('employees').select('id, full_name, role').eq('id', input.actor.employeeId).maybeSingle()
      : input.actor?.userId
        ? db.from('employees').select('id, full_name, role').eq('auth_user_id', input.actor.userId).maybeSingle()
        : Promise.resolve({ data: null })
    const [emp, snap] = await Promise.all([
      empQuery,
      input.order !== undefined ? Promise.resolve(input.order) : input.orderId ? orderSnapshot(input.orderId) : Promise.resolve(null),
    ])
    const e = (emp as { data: { id: string; full_name: string | null; role: string | null } | null }).data
    const { error } = await db.from('activity_log').insert({
      actor_id: e?.id ?? input.actor?.employeeId ?? null,
      actor_name: e?.full_name ?? null,
      actor_role: (e?.role ?? input.actor?.role ?? null)?.toLowerCase() ?? null,
      action: input.action,
      order_id: input.action === 'order_delete' ? null : input.orderId ?? null,
      order_number: snap?.order_number ?? null,
      client_label: snap?.client_label ?? null,
      book_name: snap?.book_name ?? null,
      track: input.track ?? null,
      from_stage: input.fromStage ?? null,
      to_stage: input.toStage ?? null,
      details: input.details ?? {},
    })
    if (error && !warned) { warned = true; console.error('activity_log:', error.message) }
  } catch (e: any) {
    if (!warned) { warned = true; console.error('activity_log:', e?.message || e) }
  }
}
