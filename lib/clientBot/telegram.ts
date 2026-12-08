import 'server-only'
import { companyServices } from '@/lib/company/integrations'

// Kompaniyaning Telegram boti (mijozlar boti, Telegram Business, xodimlarga xabar) uchun Bot API.
// Token — kompaniya Sozlamalar → Tashqi ulanishlar'da ulagan bot (standart kompaniyada bo'lmasa — eski CLIENT_BOT_TOKEN).
// Xato bo'lsa — asosiy amal to'xtamaydi, faqat serverda xabar qoladi.

/** Joriy (yoki berilgan) kompaniyaning bot tokeni; ulanmagan bo'lsa — null */
export async function clientBotToken(companyId?: string | null): Promise<string | null> {
  return (await companyServices(companyId)).botToken
}

/** Bot API'ni berilgan token bilan chaqirish (bot ulash paytida — token hali saqlanmagan) */
export async function botCallWith(token: string, method: string, payload: Record<string, unknown>): Promise<any> {
  try {
    const res = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    })
    const data = await res.json().catch(() => null)
    if (!data?.ok) console.error(`clientBot ${method}:`, data?.description || res.status)
    return data
  } catch (e: any) {
    console.error(`clientBot ${method}:`, e?.message || e)
    return null
  }
}

export async function botCall(method: string, payload: Record<string, unknown>): Promise<any> {
  const token = await clientBotToken()
  if (!token) return null
  return botCallWith(token, method, payload)
}

export function sendText(chatId: number | string, text: string, replyMarkup?: unknown) {
  return botCall('sendMessage', {
    chat_id: chatId,
    text,
    parse_mode: 'HTML',
    disable_web_page_preview: true,
    ...(replyMarkup ? { reply_markup: replyMarkup } : {}),
  })
}

/** HTML parse_mode uchun matnni xavfsiz qilish */
export function esc(s: unknown): string {
  return String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

export const BTN_ORDERS = '📦 Buyurtmalarim'
export const BTN_CONTACT = '📱 Raqamni yuboriş'
export const BTN_MANAGER = '💬 Menejer'

/** Kompaniya menejerining Telegram'i (Sozlamalar → Tashqi ulanishlar); qo'yilmagan bo'lsa — null */
export async function managerUsername(): Promise<string | null> {
  return (await companyServices()).manager
}
export async function managerInlineKeyboard() {
  const m = await managerUsername()
  return m ? { inline_keyboard: [[{ text: '💬 Menejerga yoziş', url: `https://t.me/${m}` }]] } : undefined
}

export const MENU_KEYBOARD = { keyboard: [[{ text: BTN_ORDERS }, { text: BTN_MANAGER }]], resize_keyboard: true, is_persistent: true }
export const CONTACT_KEYBOARD = {
  keyboard: [[{ text: BTN_CONTACT, request_contact: true }]],
  resize_keyboard: true,
  one_time_keyboard: true,
}
