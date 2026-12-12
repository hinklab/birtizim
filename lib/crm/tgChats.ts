import 'server-only'
import { requestCompanyId, serviceClient, type FileActor } from '@/lib/storage/access'
import { insertStaffNotifications } from '@/lib/crm/staffTelegram'
import { loadChatReads, type ChatReads } from '@/lib/crm/chatReads'

// Chat paneli, 2-bosqich (2026-12-12): lidga bog'lanmagan Telegram suhbatlari — eski mijozlar va boshqalar.
//
// Kompaniyaning Telegram akkauntidagi har suhbat `tg_business_chats` da. Ochiq (arxivlanmagan) lidga bog'langanlari
// chatning «Lidlar» bo'limida turadi; qolganlari shu yerda ikki turga bo'linadi:
//   'client' — bazadagi mijozga mos keldi: kontakt nomi mijoz ID'si bilan boshlanadi ("#NosirjonEMU0285 …") yoki
//              Telegram username mijoz kartasidagi bilan bir xil. Kimniki: mijozning mas'ul menejeri, yozilmagan
//              bo'lsa — oxirgi buyurtmasini yozgan menejer. Menejer faqat o'zinikini ko'radi.
//   'other'  — hech kimga mos kelmadi (yangi odam, shaxsiy yozishma) — faqat admin va call center rahbariga.
// «Javob kutyapti» — oxirgi xabar mijozdan va u so'nggi 7 kunda yozilgan (o'qildi belgisi hali yo'q — 3-bosqich).

export type TgLast = { text: string; at: string; from: 'client' | 'manager' | 'bot' }
export type TgChatItem = {
  chat_id: number
  kind: 'client' | 'other'
  title: string
  handle: string | null
  tg_name: string | null
  client: { id: string; code: string | null; name: string } | null
  owner: { id: string; name: string } | null
  last: TgLast | null
  waiting: boolean
  updated_at: string
}

export const TG_WAIT_DAYS = 7
const handleOf = (v: unknown) => String(v || '').trim().replace(/^https?:\/\/t\.me\//i, '').replace(/^@/, '').toLowerCase() || null
const firstToken = (v: unknown) => String(v || '').trim().split(/\s+/)[0].toLowerCase()

type ClientRow = { id: string; client_code: string | null; first_name: string | null; last_name: string | null; company_name: string | null; telegram_username: string | null; assigned_manager_id: string | null }
type Dir = { byHandle: Map<string, ClientRow>; byCode: Map<string, ClientRow>; lastManager: Map<string, string>; names: Map<string, string>; until: number }
// Mijozlar va «kim oxirgi buyurtma yozgan» — sekin o'zgaradi: kompaniya bo'yicha 5 daqiqa xotirada (panel har 30 soniyada so'raydi)
const dirCache = new Map<string, Dir>()

async function directory(): Promise<Dir> {
  const key = requestCompanyId() || '-'
  const hit = dirCache.get(key)
  if (hit && hit.until > Date.now()) return hit
  const db = serviceClient()
  const [{ data: clients, error }, { data: orders }, { data: emps }] = await Promise.all([
    db.from('clients').select('id, client_code, first_name, last_name, company_name, telegram_username, assigned_manager_id').limit(10000),
    db.from('orders').select('client_id, manager_id').not('client_id', 'is', null).not('manager_id', 'is', null).order('created_at', { ascending: false }).limit(10000),
    db.from('employees').select('id, full_name').limit(1000),
  ])
  if (error) throw new Error(`clients: ${error.message}`)
  const byHandle = new Map<string, ClientRow>(), byCode = new Map<string, ClientRow>()
  for (const c of (clients || []) as ClientRow[]) {
    const h = handleOf(c.telegram_username)
    if (h && !byHandle.has(h)) byHandle.set(h, c)
    const code = String(c.client_code || '').trim().toLowerCase()
    if (code.startsWith('#')) byCode.set(code, c)
  }
  const lastManager = new Map<string, string>()
  for (const o of (orders || []) as { client_id: string; manager_id: string }[]) if (!lastManager.has(o.client_id)) lastManager.set(o.client_id, o.manager_id)
  const dir: Dir = { byHandle, byCode, lastManager, names: new Map(((emps || []) as { id: string; full_name: string }[]).map((e) => [e.id, e.full_name])), until: Date.now() + 5 * 60_000 }
  dirCache.set(key, dir)
  return dir
}
/** Mijoz kartasi o'zgarganda (bog'lash) — keyingi so'rov yangi ma'lumot bilan */
export function resetTgDirectory() { dirCache.delete(requestCompanyId() || '-') }

const clientName = (c: ClientRow) => (c.company_name || [c.first_name, c.last_name].filter(Boolean).join(' ') || c.client_code || 'Mijoz').trim()

type ChatRow = { chat_id: number | string; username: string | null; name: string | null; updated_at: string; last?: any }

function toItem(t: ChatRow, d: Dir, now: number, reads?: ChatReads | null): TgChatItem {
  const handle = handleOf(t.username)
  const c = d.byCode.get(firstToken(t.name)) || (handle ? d.byHandle.get(handle) : undefined) || null
  const ownerId = c ? c.assigned_manager_id || d.lastManager.get(c.id) || null : null
  const l = t.last && typeof t.last === 'object' ? t.last : null
  // Ro'yxat yengil bo'lsin: oxirgi xabarning boshi yetarli (to'liq matn suhbat ochilganda keladi)
  const last: TgLast | null = l ? { text: String(l.text || '').slice(0, 160), at: String(l.at || t.updated_at), from: l.from === 'manager' || l.from === 'bot' ? l.from : 'client' } : null
  return {
    chat_id: Number(t.chat_id), kind: c ? 'client' : 'other',
    title: c ? clientName(c) : (t.name || (handle ? `@${handle}` : 'Telegram suhbati')),
    handle, tg_name: t.name, client: c ? { id: c.id, code: c.client_code, name: clientName(c) } : null,
    owner: ownerId ? { id: ownerId, name: d.names.get(ownerId) || 'Xodim' } : null,
    last,
    // «Javob shart emas» belgilangan va undan keyin mijoz yozmagan bo'lsa — kutmayapti
    waiting: Boolean(last && last.from === 'client' && now - Date.parse(last.at) < TG_WAIT_DAYS * 86_400_000
      && !((reads?.get(`tg:${Number(t.chat_id)}`) || '') >= last.at)),
    updated_at: t.updated_at,
  }
}

/** Ochiq lidga bog'langan chatlar (ular «Lidlar» bo'limida) */
async function openLeadChatIds(): Promise<Set<string>> {
  const { data } = await serviceClient().from('leads').select('telegram_chat_id').not('telegram_chat_id', 'is', null).is('archived_at', null).limit(5000)
  return new Set(((data || []) as { telegram_chat_id: number }[]).map((r) => String(r.telegram_chat_id)))
}

/** Kompaniyaning lidsiz Telegram suhbatlari (yengil: faqat oxirgi xabar), eng yangisi tepada */
export async function listTgChats(): Promise<TgChatItem[]> {
  const db = serviceClient()
  const [d, skip, reads, { data, error }] = await Promise.all([
    directory(), openLeadChatIds(), loadChatReads(),
    db.from('tg_business_chats').select('chat_id, username, name, updated_at, last:messages->-1').order('updated_at', { ascending: false }).limit(3000),
  ])
  if (error) throw new Error(`tg_business_chats: ${error.message}`)
  const now = Date.now()
  return ((data || []) as unknown as ChatRow[]).filter((t) => !skip.has(String(t.chat_id))).map((t) => toItem(t, d, now, reads))
}

/** Kim nimani ko'radi: admin va rahbar — hammasini; menejer — faqat o'z mijozlarini */
export function visibleTgChats(items: TgChatItem[], actor: FileActor, all: boolean): TgChatItem[] {
  return all ? items : items.filter((i) => i.kind === 'client' && i.owner?.id === actor.employeeId)
}

export type TgChatFull = TgChatItem & { bc_id: string | null; messages: unknown[]; lead_id: string | null }

/** Bitta suhbat (xabarlari bilan) — ruxsat tekshiruvi bilan; ko'rishga haqqi yo'q bo'lsa null */
export async function openTgChat(chatId: number, actor: FileActor, all: boolean): Promise<TgChatFull | null> {
  if (!Number.isFinite(chatId)) return null
  const [d, reads, { data }] = await Promise.all([
    directory(), loadChatReads(),
    serviceClient().from('tg_business_chats').select('chat_id, username, name, updated_at, bc_id, lead_id, messages').eq('chat_id', chatId).maybeSingle(),
  ])
  if (!data) return null
  const row = data as any
  const msgs = Array.isArray(row.messages) ? row.messages : []
  const item = toItem({ ...row, last: msgs[msgs.length - 1] }, d, Date.now(), reads)
  if (!all && !(item.kind === 'client' && item.owner?.id === actor.employeeId)) return null
  return { ...item, bc_id: row.bc_id ?? null, messages: msgs, lead_id: row.lead_id ?? null }
}

/**
 * Lidsiz suhbatda mijoz yozdi — mas'ul menejerga bildirişnoma (saytda va, ulangan bo'lsa, Telegram'da).
 * Faqat bazadagi mijozga mos va mas'uli bor suhbat uchun; ketma-ket xabarlarda har 2 daqiqada bir marta.
 */
export async function notifyClientChat(chatId: number, text: string) {
  const [d, { data }] = await Promise.all([
    directory(),
    serviceClient().from('tg_business_chats').select('chat_id, username, name, updated_at, prev:messages->-2').eq('chat_id', chatId).maybeSingle(),
  ])
  if (!data) return
  const row = data as any
  const item = toItem({ ...row, last: null }, d, Date.now())
  if (item.kind !== 'client' || !item.owner) return
  const prev = row.prev && typeof row.prev === 'object' ? row.prev : null
  if (prev && (prev.from ?? 'client') === 'client' && Date.now() - Date.parse(String(prev.at || 0)) < 2 * 60_000) return
  await insertStaffNotifications([{
    recipient_id: item.owner.id, order_id: null, kind: 'lead', track: `tg:${chatId}`, urgency: 'urgent',
    title: "Mijoz Telegram'da yozdi", body: [item.title, text].filter(Boolean).join('\n').slice(0, 500),
  }])
}
