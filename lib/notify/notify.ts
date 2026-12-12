import 'server-only'
import { serviceClient } from '@/lib/storage/access'
import { allowedWorkers, SHOP_FLOOR_ROLES } from '@/lib/kpi/workers'
import { formatClientLabel } from '@/lib/orders/displayNumber'
import { getOrderUrgency } from '@/lib/utils/capacity'
import { hasFeature } from '@/lib/company/features'
import { syncCompanyFeatures } from '@/lib/company/configServer'
import {
  POSTPRESS_LABELS, PRINT_TRACK_LABELS, boardPostpress, isPostpressOp, pendingPrintTracks, postpressReady,
  type WorkflowOrder,
} from '@/lib/orders/workflow'

// Bildirishnomalar: buyurtma xodim O'ZI bajaradigan ishga kelganda — faqat o'sha xodimlarga.
//  • dizayn bosqichlari       → dizaynerlar
//  • Bosma PDF / Bosma Muqova → shu ishga biriktirilgan xodimlar (Sozlamalar → KPI), bo'lmasa bosmachilar
//  • bosmadan keyingi ish     → ish boshlasa bo'ladigan bo'lgan zahoti (oldingi ishlari tugagach) — biriktirilganlar
//  • Tayyor                   → buyurtma menejeri (bo'lmasa hamma menejerlar) — mijozga topshirish uchun
//  • Tashqi seh (qattiq muqova) → hamma menejerlar — sehdagi ish tugadi, yig'ishga berish mumkin
// Admin hisoblariga va harakatni qilgan odamning o'ziga yuborilmaydi. Xato bo'lsa — asosiy amal to'xtamaydi.

const DESIGN_STAGES = new Set(['reception', 'design', 'design_ready'])

/** Hozir kimdir bajarishi kerak bo'lgan ishlar: 'design' | 'ready' | ish nomi (pechat, laminatsiya ...) */
export function availableWork(o: WorkflowOrder | null | undefined): Set<string> {
  const out = new Set<string>()
  if (!o) return out
  const stage = o.stage || 'reception'
  if (DESIGN_STAGES.has(stage)) out.add('design')
  if (stage === 'ready') out.add('ready')
  // UV: Bosma bosqiçi = UV ustuni — faqat UV xodim işi (zavod bosmaçilari va sehiga tegmaydi)
  if (o.line === 'uv') {
    if (stage === 'print') out.add('uv')
    return out
  }
  if (stage === 'print') for (const t of pendingPrintTracks(o)) out.add(t)
  if (stage === 'print' || stage === 'cutting') {
    const done = new Set(o.postpress_done || [])
    for (const op of boardPostpress(o)) if (!done.has(op) && postpressReady(o, op)) out.add(op)
  }
  return out
}

const ORDER_SELECT = 'id, order_number, order_name, stage, line, intake_type, tracks_expected, tracks_done, postpress_expected, postpress_done, ' +
  'deadline, is_urgent, quantity, manager_id, hashtags, client:clients(client_code, company_name, first_name, last_name), order_items(name, quantity, spec)'

async function recipientsFor(work: string, order: { manager_id?: string | null }): Promise<string[]> {
  const db = serviceClient()
  if (work === 'design') {
    const { data } = await db.from('employees').select('id').eq('role', 'designer').eq('is_active', true)
    return (data || []).map((e) => e.id)
  }
  if (work === 'uv') {
    const { data } = await db.from('employees').select('id').eq('role', 'uv').eq('is_active', true)
    return (data || []).map((e) => e.id)
  }
  if (work === 'tashqi') {
    const { data } = await db.from('employees').select('id').eq('role', 'manager').eq('is_active', true)
    return (data || []).map((e) => e.id)
  }
  if (work === 'ready') {
    if (order.manager_id) {
      const { data } = await db.from('employees').select('id, role, is_active').eq('id', order.manager_id).maybeSingle()
      if (data && data.is_active !== false && ['manager', 'sales'].includes(String(data.role))) return [data.id]
    }
    const { data } = await db.from('employees').select('id').eq('role', 'manager').eq('is_active', true)
    return (data || []).map((e) => e.id)
  }
  // Ish (bosma yoki bosmadan keyingi): biriktirilganlar, bo'lmasa — bosmachilar (bosma) yoki hamma seh xodimlari
  const only = await allowedWorkers(db, work)
  let q = db.from('employees').select('id').eq('is_active', true).in('role', SHOP_FLOOR_ROLES)
  if (only) q = q.in('id', only)
  else if (work === 'pechat' || work === 'muqova') q = q.eq('role', 'printer')
  const { data } = await q
  return (data || []).map((e) => e.id)
}

function titleOf(work: string) {
  if (work === 'design') return 'Yangi dizayn işi'
  if (work === 'uv') return 'Yangi iş: UV pechat'
  if (work === 'ready') return `${hasFeature('mes_books') ? 'Kitob' : 'Buyurtma'} tayyor — mijozga topshiriş`
  if (work === 'tashqi') return 'Qattiq muqova: sehdagi iş tugadi — tashqi sehga beriş mumkin'
  const label = (PRINT_TRACK_LABELS as Record<string, string>)[work] || (isPostpressOp(work) ? POSTPRESS_LABELS[work] : work)
  return `Yangi iş: ${label}`
}

/** Dizayn bosqichidagi buyurtma tahrirlandi — hamma faol dizaynerlarga (shoshilinch rangda, o'zgarishlar ro'yxati bilan) */
export async function notifyOrderEdited(orderId: string, changes: string[], actorEmployeeId?: string | null) {
  try {
    const db = serviceClient()
    const [{ data }, ids] = await Promise.all([
      db.from('orders').select(ORDER_SELECT).eq('id', orderId).maybeSingle(),
      recipientsFor('design', {}),
    ])
    if (!data) return
    const order = data as any
    const client = formatClientLabel(order.client, order.hashtags?.[0] || '')
    const book = order.order_items?.[0]?.name || order.order_name || ''
    const head = [client, order.order_number, book].filter(Boolean).join(' · ')
    const rows = ids.filter((id) => id !== actorEmployeeId).map((recipient_id) => ({
      recipient_id, order_id: orderId, kind: 'edited', track: 'design',
      title: 'Buyurtma tahrirlandi', body: `${head}\n${changes.slice(0, 3).join('; ')}${changes.length > 3 ? ' …' : ''}`, urgency: 'urgent',
    }))
    if (rows.length) {
      const { error } = await db.from('user_notifications').insert(rows)
      if (error && !/user_notifications|schema cache/.test(error.message)) console.error('user_notifications:', error.message)
    }
  } catch (e: any) {
    console.error('notifyOrderEdited:', e?.message || e)
  }
}

/**
 * Harakatdan oldingi holat (before) bilan hozirgi holatni solishtirib, YANGI paydo bo'lgan ishlar uchun bildirishnoma yuboradi.
 * before = null — yangi buyurtma. actorEmployeeId — harakatni qilgan odam (unga yuborilmaydi).
 */
export async function notifyNewWork(
  orderId: string,
  before: WorkflowOrder | { stage: string; onlyStage: true } | null,
  actorEmployeeId?: string | null,
  extra?: { issueNote?: string }
) {
  try {
    const db = serviceClient()
    const [{ data }] = await Promise.all([db.from('orders').select(ORDER_SELECT).eq('id', orderId).maybeSingle(), syncCompanyFeatures()])
    if (!data) return
    const order = data as any
    const prev = availableWork(before && 'onlyStage' in before ? { ...order, stage: before.stage } : before)
    const fresh = Array.from(availableWork(order)).filter((w) => !prev.has(w))
    if (!fresh.length) return

    const urgency = getOrderUrgency(order)
    const level = urgency === 'urgent' ? 'urgent' : urgency === 'warning' ? 'soon' : 'normal'
    const client = formatClientLabel(order.client, order.hashtags?.[0] || '')
    const book = order.order_items?.[0]?.name || order.order_name || ''
    const body = [client, order.order_number, book].filter(Boolean).join(' · ')

    // Admin hisoblari hech qachon olmaydi
    const { data: admins } = await db.from('employees').select('id').eq('role', 'admin')
    const skip = new Set<string>([...(admins || []).map((a) => a.id), ...(actorEmployeeId ? [actorEmployeeId] : [])])

    const rows: Record<string, unknown>[] = []
    for (const work of fresh) {
      const ids = (await recipientsFor(work, order)).filter((id) => !skip.has(id))
      // Bosmadagi muammo sabab dizaynga qaytdi — dizaynerga izoh bilan
      const title = work === 'design' && extra?.issueNote ? 'Muammo — dizaynga qaytdi' : titleOf(work)
      for (const recipient_id of ids) {
        rows.push({
          recipient_id, order_id: orderId, kind: work === 'design' && extra?.issueNote ? 'issue' : 'work', track: work,
          title, body: extra?.issueNote && work === 'design' ? `${body}\n${extra.issueNote}` : body, urgency: extra?.issueNote ? 'urgent' : level,
        })
      }
    }
    if (rows.length) {
      const { error } = await db.from('user_notifications').insert(rows)
      if (error && !/user_notifications|schema cache/.test(error.message)) console.error('user_notifications:', error.message)
    }
  } catch (e: any) {
    console.error('notifyNewWork:', e?.message || e)
  }
}
