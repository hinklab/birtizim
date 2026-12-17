import 'server-only'
import { serviceClient, type FileActor } from '@/lib/storage/access'
import { selectAll } from '@/lib/supabase/fetchAll'
import { LEAD_STAGES, type LeadStage } from '@/lib/crm/stages'
import { insertStaffNotifications } from '@/lib/crm/staffTelegram'

// CRM (Call center lidlar) — server yordamchilari. Reja: REJA-call-center-crm.md (2026-11-26).

export { LEAD_STAGES, type LeadStage }

/** Lid bo'limiga kirish: menejerlar, asoşçi va Admin paneli (admin roli); UV xodim — faqat UV lidlar (2026-12-07) */
export const canUseLeads = (a: FileActor | null) => !!a && ['admin', 'manager', 'uv'].includes(String(a.role || '').toLowerCase())

// ── Lid liniyasi (2026-12-07): 'uv' — UV Instagram profilidan kelgan lidlar; faqat UV xodim va admin köradi.
//    Asosiy CRM (menejerlar) bilan aralaşmaydi. Qolgan hamma lidlar — 'main' (2026-12-10 gacha 'factory' edi).
export type LeadLine = 'main' | 'uv'
export const isUvActor = (a: FileActor | null) => String(a?.role || '').toLowerCase() === 'uv'
/** Qaysi liniya lidlari bilan işlaydi: UV xodim — doim 'uv'; admin — tanloviga qarab; qolganlar — 'main' */
export function leadLineFor(a: FileActor | null, requested?: unknown): LeadLine {
  if (isUvActor(a)) return 'uv'
  if (seesAllLeads(a) && requested === 'uv') return 'uv'
  return 'main'
}
/** Şu liniyadagi lidga tegişi mumkinmi */
export function canAccessLeadLine(a: FileActor | null, line: unknown): boolean {
  if (seesAllLeads(a)) return true
  return isUvActor(a) ? line === 'uv' : line !== 'uv'
}
/** Hamma lidlarni körish va boşqaga biriktiriş — asoşçi va Admin paneli (admin roli) */
export const seesAllLeads = (a: FileActor | null) => String(a?.role || '').toLowerCase() === 'admin'

/** Telefon → +998XXXXXXXXX (O'zbekiston raqami bo'lmasa — + bilan raqamlar). Raqam bo'lmasa null */
export function normalizePhone(v: unknown): string | null {
  const d = String(v ?? '').replace(/\D/g, '')
  if (d.length === 9) return `+998${d}`
  if (d.length === 12 && d.startsWith('998')) return `+${d}`
  if (d.length >= 10 && d.length <= 15) return `+${d}`
  return null
}

/** Telegram / Instagram username → "@"siz, havolasiz, kichik harf emas (asl ko'rinish saqlanadi) */
export function normalizeHandle(v: unknown): string | null {
  let s = String(v ?? '').trim()
  if (!s) return null
  s = s.replace(/^https?:\/\/(www\.)?(t\.me|telegram\.me|instagram\.com)\//i, '').replace(/^@/, '').replace(/[/?#].*$/, '')
  return /^[A-Za-z0-9_.]{3,64}$/.test(s) ? s : null
}

/**
 * `ilike` uçun aniq moslik (katta-kiçik harf farqsiz): `_`, `%`, `*` — PostgreSQL/PostgREST'da "istalgan belgi".
 * Username'larda `_` köp: "ali_kitob" "alixkitob"ga ham mos kelardi — boşqa mijozning lidi/chati boğlanib qolişi mumkin edi.
 * 2026-11-30 prod bazada tekshirildi: `.ilike()` va `.or()` içida ham işlaydi.
 */
export const likeExact = (s: string) => s.replace(/[\\%_*]/g, (m) => `\\${m}`)

/**
 * Bitta "Kontakt" maydonidan telefon yoki Telegram username ajratiladi
 * ("+998977102244", "977102244", "@ali_kitob", "t.me/ali_kitob").
 */
export function splitContact(raw: unknown): { phone: string | null; telegram: string | null } {
  const s = String(raw ?? '').trim()
  if (!s) return { phone: null, telegram: null }
  const phone = /[a-z]/i.test(s.replace(/^\+/, '')) ? null : normalizePhone(s)
  if (phone) return { phone, telegram: null }
  return { phone: null, telegram: normalizeHandle(s) }
}

/** Tarix yozuvi (aloqa tarixi). Xato bo'lsa — asosiy amal to'xtamaydi */
export async function leadEvent(e: {
  leadId: string
  actorId?: string | null
  type: 'created' | 'repeat' | 'call' | 'note' | 'stage' | 'assign' | 'order_link' | 'won' | 'reminder' | 'violation' | 'penalty_cancel'
  fromStage?: string | null
  toStage?: string | null
  note?: string | null
  details?: Record<string, unknown>
}) {
  const { error } = await serviceClient().from('lead_events').insert({
    lead_id: e.leadId, actor_id: e.actorId ?? null, type: e.type,
    from_stage: e.fromStage ?? null, to_stage: e.toStage ?? null, note: e.note ?? null, details: e.details ?? {},
  })
  if (error) console.error('lead_events:', error.message)
}

/**
 * Navbatma-navbat (round-robin): faol menejerlardan oxirgi lidni eng oldin olgani keyingisini oladi.
 * Bitta menejer bo'lsa — hammasi unga; menejer bo'lmasa — biriktirilmaydi (admin ko'radi).
 */
export async function nextAssignee(line: LeadLine = 'main'): Promise<string | null> {
  const db = serviceClient()
  // UV lidlari — UV xodim(lar)ga; asosiy lidlar — menejerlarga
  const { data: mgrs } = await db.from('employees').select('id').eq('role', line === 'uv' ? 'uv' : 'manager').eq('is_active', true)
  // Bugun ishda bo'lmaganlar (ta'til, kasal — Sozlamalar → CRM nazorati) navbatdan çiqariladi (nazorat, 3-bosqiç)
  const today = new Date(Date.now() + 5 * 3600_000).toISOString().slice(0, 10)
  const { data: offRows } = await db.from('employee_days_off').select('employee_id').lte('from_date', today).gte('to_date', today)
  const off = new Set(((offRows || []) as { employee_id: string }[]).map((r) => r.employee_id))
  // Call center rahbari (crm_settings 'crm_team') lid olmaydi — u nazorat qiladi (2026-12-12)
  const { data: teamRow } = await db.from('crm_settings').select('value').eq('key', 'crm_team').maybeSingle()
  const sups = new Set<string>(Array.isArray((teamRow as any)?.value?.supervisors) ? (teamRow as any).value.supervisors.map(String) : [])
  const ids = ((mgrs || []) as { id: string }[]).map((m) => m.id).filter((id) => !off.has(id) && !sups.has(id))
  if (ids.length <= 1) return ids[0] ?? null
  const { data: last } = await db.from('leads').select('assigned_to, created_at').in('assigned_to', ids)
    .order('created_at', { ascending: false }).limit(50)
  const lastAt = new Map<string, number>()
  for (const l of (last || []) as { assigned_to: string; created_at: string }[]) {
    if (!lastAt.has(l.assigned_to)) lastAt.set(l.assigned_to, new Date(l.created_at).getTime())
  }
  // Umuman lid olmagan — birinchi; qolganlari — eng uzoq vaqt oldin olgani
  return ids.slice().sort((a, b) => (lastAt.get(a) ?? 0) - (lastAt.get(b) ?? 0))[0]
}

/** Shu kontaktli avvalgi lid (takroriy murojaat): telefon, Telegram yoki Instagram bo'yicha */
export async function findExistingLead(c: { phone: string | null; telegram: string | null; instagram: string | null; line?: LeadLine }) {
  const ors: string[] = []
  if (c.phone) ors.push(`phone.eq.${c.phone}`)
  if (c.telegram) ors.push(`telegram.ilike.${likeExact(c.telegram)}`)
  if (c.instagram) ors.push(`instagram.ilike.${likeExact(c.instagram)}`)
  if (!ors.length) return null
  // Faqat öz liniyasida: UV profiliga yozgan mijoz asosiy lidga qöşilib ketmasin (va aksinça)
  const q = serviceClient().from('leads').select('*').or(ors.join(','))
  const { data } = await (c.line === 'uv' ? q.eq('line', 'uv') : q.neq('line', 'uv'))
    .is('result', null).order('created_at', { ascending: false }).limit(1).maybeSingle()
  return data as Record<string, any> | null
}

/**
 * Lid joriy bosqiçga qaçon tuşgan — `stage_since` (nazorat: majburiyat muddati şundan sanaladi, lib/crm/obligations.ts).
 * `updated_at` yaramaydi — har izoh/xabarda özgaradi. Manba: oxirgi bosqiç hodisasi (tuşdi, qayta yozdi, köçirildi, buyurtmaga boğlandi).
 * Faqat kerakli lidlar uçun: "Yangi", "Kötarmadi" (uriniş vaqti yöq bo'lsa), "Jarayon" (buyurtmasiz)
 */
const STAGE_EVENT_TYPES = ['created', 'repeat', 'stage', 'order_link']
export async function withStageSince<T extends Record<string, any>>(list: T[]): Promise<(T & { stage_since?: string })[]> {
  const need = list.filter((l) => !l.archived_at && (l.stage === 'new' || (l.stage === 'no_answer' && !l.last_attempt_at) || (l.stage === 'in_progress' && !l.order_id) || l.substage))
  if (!need.length) return list
  const db = serviceClient()
  const since = new Map<string, string>()
  const ids = need.map((l) => l.id as string)
  const chunks: string[][] = []
  for (let i = 0; i < ids.length; i += 100) chunks.push(ids.slice(i, i + 100))
  await Promise.all(chunks.map(async (chunk) => {
    const { data } = await selectAll<any>((a, b) => db.from('lead_events').select('lead_id, created_at').in('lead_id', chunk).in('type', STAGE_EVENT_TYPES)
      .order('created_at', { ascending: false }).order('id').range(a, b))
    for (const e of (data || []) as { lead_id: string; created_at: string }[]) if (!since.has(e.lead_id)) since.set(e.lead_id, e.created_at)
  }))
  return list.map((l) => (since.has(l.id) ? { ...l, stage_since: since.get(l.id) } : l))
}

/**
 * Lidning vazifalari (nazorat: "Jarayon"dagi lidda keyingi qadam bo'lishi kerak — lib/crm/obligations.ts):
 * `open_task_due` — eng yaqin ochiq vazifa muddati; `task_done_at` — oxirgi bajarilgan vazifa vaqti.
 * Faqat "Jarayon"dagi faol lidlar uchun so'raladi.
 */
export async function withTaskInfo<T extends Record<string, any>>(list: T[]): Promise<(T & { open_task_due?: string | null; task_done_at?: string | null })[]> {
  const ids = list.filter((l) => !l.archived_at && l.stage === 'in_progress').map((l) => l.id as string)
  if (!ids.length) return list
  const db = serviceClient()
  const open = new Map<string, string>(), done = new Map<string, string>()
  const chunks: string[][] = []
  for (let i = 0; i < ids.length; i += 100) chunks.push(ids.slice(i, i + 100))
  await Promise.all(chunks.map(async (chunk) => {
    const { data, error } = await selectAll<any>((a, b) => db.from('crm_tasks').select('lead_id, due_at, done_at').in('lead_id', chunk).order('id').range(a, b))
    if (error) { console.error('crm_tasks:', error.message); return }
    for (const t of (data || []) as { lead_id: string; due_at: string; done_at: string | null }[]) {
      if (t.done_at) { if (!done.has(t.lead_id) || t.done_at > done.get(t.lead_id)!) done.set(t.lead_id, t.done_at) }
      else if (!open.has(t.lead_id) || t.due_at < open.get(t.lead_id)!) open.set(t.lead_id, t.due_at)
    }
  }))
  return list.map((l) => (ids.includes(l.id) ? { ...l, open_task_due: open.get(l.id) ?? null, task_done_at: done.get(l.id) ?? null } : l))
}

/** Bazadagi mijoz: telefon (asosiy yoki qo'shimcha) yoki Telegram bo'yicha */
export async function matchClient(c: { phone: string | null; telegram: string | null }) {
  const db = serviceClient()
  if (c.phone) {
    const last9 = c.phone.replace(/\D/g, '').slice(-9)
    const { data } = await db.from('clients').select('id').or(`phone_primary.ilike.%${last9.slice(0, 2)}%${last9.slice(2, 5)}%${last9.slice(5, 7)}%${last9.slice(7)},phone_secondary.ilike.%${last9.slice(0, 2)}%${last9.slice(2, 5)}%${last9.slice(5, 7)}%${last9.slice(7)}`).limit(1).maybeSingle()
    if (data) return (data as { id: string }).id
  }
  if (c.telegram) {
    const { data } = await db.from('clients').select('id').ilike('telegram_username', likeExact(c.telegram)).limit(1).maybeSingle()
    if (data) return (data as { id: string }).id
  }
  return null
}

/** Mas'ul menejerga bildirishnoma: yangi yoki qayta yozgan lid (admin hisoblariga yozilmaydi) */
export async function notifyLead(recipientId: string | null, title: string, body: string, leadId?: string | null) {
  const db = serviceClient()
  // Mas'ul yo'q (menejer biriktirilmagan) — xabar yo'qolmasin: barcha faol menejer va adminlarga (egasi, 2026-11-28)
  let to = recipientId ? [recipientId] : []
  if (!to.length) {
    const { data } = await db.from('employees').select('id').in('role', ['manager', 'admin']).eq('is_active', true)
    to = ((data || []) as { id: string }[]).map((e) => e.id)
  }
  if (!to.length) return
  // Lid id — `track` da ("lead:<id>"): user_notifications'da lid ustuni yo'q, bildirişnoma bosilganda aynan şu lid oçiladi (L11)
  // Saytda va (ulangan bo'lsa) Telegram'da — 5-bosqiç
  await insertStaffNotifications(to.map((rid) => ({
    recipient_id: rid, order_id: null, kind: 'lead', track: leadId ? `lead:${leadId}` : 'lead',
    title: recipientId ? title : `${title} — mas'ul yöq`, body, urgency: 'urgent',
  })))
}

/**
 * Mijoz yozdi — mas'ulga bildirişnoma kerakmi. Har xabarga emas (ketma-ket yozsa ekran tölib ketmasin):
 * menejer javob berishi kerak bo'lgan suhbatda (Telegram; Instagram'da bot to'xtatilgan) — oldingi kiruvchidan 2 daqiqa
 * ötgan bo'lsa; bot javob berayotgan Instagram suhbatida — 30 daqiqa
 */
export function shouldNotifyInbound(lastInboundAt: string | null | undefined, managerTalks: boolean) {
  const gap = lastInboundAt ? Date.now() - new Date(lastInboundAt).getTime() : Infinity
  return gap > (managerTalks ? 2 : 30) * 60_000
}
