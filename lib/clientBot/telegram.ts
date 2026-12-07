import 'server-only'

// Mijozlar boti (@BFxabarchi_bot) uchun Telegram Bot API. Token: CLIENT_BOT_TOKEN.
// Xato bo'lsa — asosiy amal to'xtamaydi, faqat serverda xabar qoladi.

export function clientBotToken(): string | null {
  return process.env.CLIENT_BOT_TOKEN?.trim() || null
}

export async function botCall(method: string, payload: Record<string, unknown>): Promise<any> {
  const token = clientBotToken()
  if (!token) return null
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

/** Menejerning Telegram'i (CLIENT_BOT_MANAGER, standart — @Book_Factory) */
export function managerUsername(): string {
  return (process.env.CLIENT_BOT_MANAGER?.trim() || 'Book_Factory').replace(/^@/, '')
}
export function managerInlineKeyboard() {
  return { inline_keyboard: [[{ text: '💬 Menejerga yoziş', url: `https://t.me/${managerUsername()}` }]] }
}

export const MENU_KEYBOARD = { keyboard: [[{ text: BTN_ORDERS }, { text: BTN_MANAGER }]], resize_keyboard: true, is_persistent: true }
export const CONTACT_KEYBOARD = {
  keyboard: [[{ text: BTN_CONTACT, request_contact: true }]],
  resize_keyboard: true,
  one_time_keyboard: true,
}
