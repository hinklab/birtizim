import 'server-only'
import { randomBytes } from 'node:crypto'
import { serviceClient } from '@/lib/storage/access'
import { esc, sendText } from '@/lib/clientBot/telegram'
import { companyServices } from '@/lib/company/integrations'

// CRM nazorati, 5-bosqiç (docs/REJA-CRM-nazorat.md): xodimlarga kompaniyaning Telegram boti orqali xabar.
// Saytdagi bildirişnoma (user_notifications) bilan bir vaqtda — CRM bildirişnomalari (kind 'lead': yangi lid, mijoz yozdi,
// eslatma, kechikiş, jarima) Telegram'i ulangan xodimga ham boradi. Ulaş — bir martalik kod (employee_telegram).

// Xabardagi havolalar şu manzilga olib boradi — har o'rnatma o'z manzilini NEXT_PUBLIC_SITE_URL bilan beradi
const SITE = (process.env.NEXT_PUBLIC_SITE_URL || 'https://www.1tzm.com').replace(/\/$/, '')
const CODE_MINUTES = 30
export const STAFF_START_PREFIX = 'emp_'

type NotificationRow = { recipient_id: string; title: string; body?: string | null; track?: string | null; kind?: string; [k: string]: unknown }

/**
 * Saytdagi bildirişnoma + Telegram (ulangan xodimlarga). Telegram xatosi saytdagisiga ta'sir qilmaydi.
 * Telegram'ga faqat CRM (kind 'lead') bildirişnomalari boradi
 */
export async function insertStaffNotifications(rows: NotificationRow[]) {
  if (!rows.length) return
  const { error } = await serviceClient().from('user_notifications').insert(rows)
  if (error) console.error('user_notifications:', error.message)
  await pushTelegram(rows.filter((r) => (r.kind ?? 'lead') === 'lead')).catch((e) => console.error('staff telegram:', e?.message || e))
}

/** Telegram'ga yuboriş: sarlavha qalin, matn, "Lidni oçiş" tugmasi (track = lead:<id>) */
export async function pushTelegram(rows: NotificationRow[]) {
  if (!rows.length) return
  const ids = Array.from(new Set(rows.map((r) => r.recipient_id)))
  const { data, error } = await serviceClient().from('employee_telegram').select('employee_id, chat_id').in('employee_id', ids).not('chat_id', 'is', null)
  if (error || !data?.length) return
  const chat = new Map((data as { employee_id: string; chat_id: number }[]).map((r) => [r.employee_id, r.chat_id]))
  await Promise.allSettled(rows.filter((r) => chat.has(r.recipient_id)).map((r) => {
    const leadId = typeof r.track === 'string' && r.track.startsWith('lead:') ? r.track.slice(5) : null
    const url = leadId ? `${SITE}/leads?lead=${leadId}` : `${SITE}/leads`
    const text = `<b>${esc(r.title)}</b>${r.body ? `\n${esc(r.body)}` : ''}`
    return sendText(chat.get(r.recipient_id)!, text.slice(0, 4000), { inline_keyboard: [[{ text: leadId ? 'Lidni oçiş' : 'CRM', url }]] })
  }))
}

/** Saytda "Telegram'ni ulash": bir martalik kod va bot havolasi */
export async function createLinkCode(employeeId: string): Promise<{ url: string; code: string } | { error: string }> {
  const bot = (await companyServices()).botUsername
  if (!bot) return { error: "Kompaniyaning Telegram boti ulanmagan (admin: Sozlamalar → Tashqi ulanişlar)" }
  const code = randomBytes(12).toString('hex')
  const { error } = await serviceClient().from('employee_telegram').upsert({
    employee_id: employeeId, link_code: code, code_expires: new Date(Date.now() + CODE_MINUTES * 60_000).toISOString(), updated_at: new Date().toISOString(),
  })
  if (error) return { error: error.message }
  return { url: `https://t.me/${bot}?start=${STAFF_START_PREFIX}${code}`, code }
}

/** Bot: /start emp_<kod> — xodim Telegram'ini ulaş. Natija — foydalanuvçiga javob matni */
export async function linkByCode(code: string, chatId: number, from: { username?: string; first_name?: string; last_name?: string }): Promise<string> {
  const db = serviceClient()
  if (!/^[0-9a-f]{24}$/.test(code)) return "Havola notöğri. Saytda «Telegram'ni ulaş» tugmasini qayta bosing."
  const { data: row } = await db.from('employee_telegram').select('employee_id, code_expires').eq('link_code', code).maybeSingle()
  if (!row) return "Havola eskirgan yoki allaqaçon işlatilgan. Saytda «Telegram'ni ulaş» tugmasini qayta bosing."
  if (!row.code_expires || new Date(row.code_expires).getTime() < Date.now()) return "Havola muddati tugagan (30 daqiqa). Saytda qayta bosing."
  // Bitta Telegram — bitta xodim: shu chat boşqa xodimga ulangan bo'lsa — uziladi
  await db.from('employee_telegram').update({ chat_id: null, linked_at: null }).eq('chat_id', chatId).neq('employee_id', row.employee_id)
  const { error } = await db.from('employee_telegram').update({
    chat_id: chatId, tg_username: from.username ?? null, tg_name: [from.first_name, from.last_name].filter(Boolean).join(' ') || null,
    linked_at: new Date().toISOString(), link_code: null, code_expires: null, updated_at: new Date().toISOString(),
  }).eq('employee_id', row.employee_id)
  if (error) return 'Xatolik, birozdan söng qayta urinib köring.'
  const { data: emp } = await db.from('employees').select('full_name').eq('id', row.employee_id).maybeSingle()
  return `✅ ${esc((emp as { full_name?: string } | null)?.full_name || 'Xodim')}, Telegram ulandi.\n\nEndi CRM xabarlari (yangi lid, eslatma, kechikiş, jarima) şu yerga ham keladi. Uziş — saytda «Mening natijam» sahifasida.`
}

/** Bot: /stop — xodim ulanişini uziş (bor bo'lsa) */
export async function unlinkChat(chatId: number) {
  await serviceClient().from('employee_telegram').update({ chat_id: null, linked_at: null, updated_at: new Date().toISOString() }).eq('chat_id', chatId)
}
