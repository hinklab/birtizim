import 'server-only'
import { serviceClient, type FileActor } from '@/lib/storage/access'

// Dizayn chati (C variant, 2026-12-02) — server yordamchilari. Jadvallar: design_messages, design_reads, design_request_reads.
// Chat buyurtmaga (order_id) yoki buyurtmasiz dizayn so'roviga (request_id, design_requests) tegishli.
// Kim foydalanadi: menejer, sotuvchi, admin (TZ beradi, tasdiqlaydi) va dizayner (savol, variant yuboradi).

export const DESIGN_CHAT_ROLES = ['admin', 'manager', 'sales', 'designer'] as const
/** Variantni tasdiqlash / tuzatishga qaytarish — dizayner emas, buyurtma egalari */
export const REVIEW_ROLES = ['admin', 'manager', 'sales'] as const

export const roleOf = (a: Pick<FileActor, 'role'> | null | undefined) => String(a?.role || '').toLowerCase()
export const canUseDesignChat = (a: FileActor | null): a is FileActor => !!a && (DESIGN_CHAT_ROLES as readonly string[]).includes(roleOf(a))
export const canReview = (a: FileActor | null) => !!a && (REVIEW_ROLES as readonly string[]).includes(roleOf(a))

export const MISSING = (msg: string) => /design_messages|design_reads|design_requests|design_request_reads|request_id|schema cache/.test(msg)
export const NEEDS_MIGRATION = { error: 'Baza hali yangilanmagan (dizayn jadvallari yöq) — migratsiyani qöying', needsMigration: true }

/** Media (CRM yoki chat) — ChatMedia bilan bir xil shakl */
export type DesignMedia = { kind: 'audio' | 'image' | 'video' | 'file'; key: string; type: string; name?: string | null; size?: number; duration?: number | null; note?: boolean }

/** CRM media kaliti (mijoz chatidan yuborilganda) */
export const CRM_KEY_RE = /^crm\/media\/(telegram|instagram)\/\d{4}-\d{2}\/[0-9a-f-]{36}\.[a-z0-9]{1,6}$/
/** Dizayn so'rovi chatiga yuklangan fayl (buyurtma hali yo'q — order_files emas) */
export const REQ_KEY_RE = /^design\/req\/[0-9a-f-]{36}\/\d{4}-\d{2}\/[0-9a-f-]{36}\.[a-z0-9]{1,8}$/
export const MEDIA_KEY_OK = (k: string) => CRM_KEY_RE.test(k) || REQ_KEY_RE.test(k)

export function mediaKindOf(type: string, name = ''): DesignMedia['kind'] {
  const ct = type.toLowerCase()
  if (ct.startsWith('audio/')) return 'audio'
  if (ct.startsWith('image/') && !/\.(cdr|ai|psd)$/i.test(name)) return 'image'
  if (ct.startsWith('video/')) return 'video'
  return 'file'
}

/** forReq — so'rov chatiga yuklangan fayl kaliti ham qabul qilinadi (shu so'rovniki bo'lsa) */
export function cleanMedia(m: any, forReq?: string | null): DesignMedia | null {
  if (!m || typeof m !== 'object') return null
  const key = String(m.key || '')
  const ok = CRM_KEY_RE.test(key) || (forReq && REQ_KEY_RE.test(key) && key.startsWith(`design/req/${forReq}/`))
  if (!ok) return null
  const kind = ['audio', 'image', 'video', 'file'].includes(m.kind) ? m.kind : 'file'
  return {
    kind, key, type: String(m.type || 'application/octet-stream').slice(0, 100),
    name: m.name ? String(m.name).slice(0, 200) : null,
    size: Number.isFinite(Number(m.size)) ? Number(m.size) : undefined,
    duration: Number.isFinite(Number(m.duration)) ? Number(m.duration) : null,
    ...(m.note ? { note: true } : {}),
  }
}

export type ChatTarget = { orderId: string; requestId?: null } | { requestId: string; orderId?: null }

/**
 * Yangi xabar — kimga bildirishnoma. Dizayner yozsa: buyurtma menejeri / so'rovni ochgan menejer.
 * Boshqalar yozsa: shu chatdagi dizaynerlar (so'rovda — biriktirilgan dizayner), bo'lmasa hamma faol dizaynerlar.
 */
export async function notifyDesignChat(t: ChatTarget, actor: FileActor, preview: string) {
  try {
    const db = serviceClient()
    const col = t.orderId ? 'order_id' : 'request_id'
    const id = (t.orderId || t.requestId) as string
    let owner: string | null = null
    let label = ''
    let assigned: string | null = null
    if (t.orderId) {
      const { data } = await db.from('orders').select('order_number, manager_id').eq('id', id).maybeSingle()
      owner = (data as any)?.manager_id ?? null
      label = (data as any)?.order_number || ''
    } else {
      const { data } = await db.from('design_requests').select('number, title, created_by, designer_id').eq('id', id).maybeSingle()
      owner = (data as any)?.created_by ?? null
      assigned = (data as any)?.designer_id ?? null
      label = data ? `DZ-${(data as any).number} ${(data as any).title}` : ''
    }
    let recipients: string[] = []
    if (roleOf(actor) === 'designer') {
      if (owner) recipients = [owner]
    } else {
      if (assigned) recipients = [assigned]
      if (!recipients.length) {
        const { data: inChat } = await db.from('design_messages').select('author_id').eq(col, id).eq('author_role', 'designer')
        recipients = Array.from(new Set(((inChat || []) as { author_id: string | null }[]).map((r) => r.author_id).filter(Boolean) as string[]))
      }
      if (!recipients.length) {
        const { data: designers } = await db.from('employees').select('id').eq('role', 'designer').eq('is_active', true)
        recipients = ((designers || []) as { id: string }[]).map((d) => d.id)
      }
    }
    recipients = recipients.filter((r) => r && r !== actor.employeeId)
    if (!recipients.length) return
    await db.from('user_notifications').insert(recipients.map((recipient_id) => ({
      recipient_id,
      order_id: t.orderId || null,
      kind: t.orderId ? 'design_chat' : 'design_request',
      track: t.orderId ? 'design' : `dreq:${id}`,
      title: `${label ? `${label}: ` : ''}dizayn chatida yangi xabar`, body: preview.slice(0, 200), urgency: 'normal',
    })))
  } catch (e: any) {
    console.error('notifyDesignChat:', e?.message || e)
  }
}

/** O'qildi belgisi (shu chatda hozirgacha bo'lgan hamma xabar) */
export async function markDesignRead(t: ChatTarget, employeeId: string | null) {
  if (!employeeId) return
  const now = new Date().toISOString()
  if (t.orderId) await serviceClient().from('design_reads').upsert({ order_id: t.orderId, employee_id: employeeId, read_at: now }, { onConflict: 'order_id,employee_id' })
  else await serviceClient().from('design_request_reads').upsert({ request_id: t.requestId, employee_id: employeeId, read_at: now }, { onConflict: 'request_id,employee_id' })
}
