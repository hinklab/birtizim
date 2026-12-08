import 'server-only'
import { serviceClient } from '@/lib/storage/access'
import { uzPhoneDigits } from '@/lib/phone'
import { clientBotToken, esc, sendText, MENU_KEYBOARD } from './telegram'
import { stepMessagesHtml, statusKey, type ClientOrder } from './status'

// Buyurtma holati o'zgarganda — shu mijozga bog'langan Telegram chatlarga xabar.
// Har bir bosqich o'zgarishida va har bir iş (bosma, laminatsiya, tikiş ...) bajarilganda — ALOHIDA qisqa xabar.
// To'liq jarayon ro'yxati faqat "📦 Buyurtmalarim" tugmasida ko'rinadi.
// Holat kaliti oxirgi yuborilgan bilan bir xil bo'lsa — yuborilmaydi. Arxivga o'tkaziş (topşiriş) xabar yubormaydi.

export const CLIENT_ORDER_SELECT =
  'id, client_id, order_number, order_name, stage, intake_type, tracks_expected, tracks_done, postpress_expected, postpress_done, ' +
  'quantity, deadline, created_at, order_items(name, quantity)'

export async function notifyClient(orderId: string): Promise<void> {
  if (!(await clientBotToken())) return
  try {
    const db = serviceClient()
    const { data } = await db.from('orders').select(CLIENT_ORDER_SELECT).eq('id', orderId).maybeSingle()
    const order = data as (ClientOrder & { client_id: string | null }) | null
    if (!order?.client_id) return
    if (order.stage === 'delivered') return

    const key = statusKey(order)
    const { data: prev, error: prevErr } = await db.from('client_bot_order_state').select('status_key').eq('order_id', orderId).maybeSingle()
    if (prevErr) {
      // Jadval hali yaratilmagan bo'lsa — jim
      if (!/client_bot_order_state|schema cache/.test(prevErr.message)) console.error('client_bot_order_state:', prevErr.message)
      return
    }
    if (prev?.status_key === key) return

    const { data: links } = await db.from('client_bot_links').select('chat_id').eq('client_id', order.client_id)
    const chats = Array.from(new Set((links || []).map((l) => l.chat_id)))

    // Bekor qilingan (masalan brak sabab qayta bosiladigan) buyurtma haqida mijozga yozilmaydi — faqat kalit yangilanadi
    if (chats.length && order.stage !== 'cancelled') {
      // Har bir hodisa (iş bajarildi / yangi bosqiç) — alohida qisqa xabar, ketma-ket
      const messages = stepMessagesHtml(order, prev?.status_key ?? null, esc)
      for (const text of messages) {
        await Promise.all(chats.map((chatId) => sendText(chatId, text, MENU_KEYBOARD)))
      }
    }

    await db.from('client_bot_order_state').upsert({ order_id: orderId, status_key: key, updated_at: new Date().toISOString() })
  } catch (e: any) {
    console.error('notifyClient:', e?.message || e)
  }
}

/** Telefon raqami (9 ta mahalliy raqam) bo'yicha mijozlar: asosiy yoki qo'şimça raqam */
export async function findClientsByPhone(phone: string): Promise<{ id: string; label: string }[]> {
  const want = uzPhoneDigits(phone)
  if (want.length !== 9) return []
  const db = serviceClient()
  const out: { id: string; label: string }[] = []
  for (let from = 0; ; from += 1000) {
    const { data, error } = await db
      .from('clients')
      .select('id, phone_primary, phone_secondary, first_name, last_name, company_name')
      .range(from, from + 999)
    if (error) { console.error('findClientsByPhone:', error.message); break }
    for (const c of data || []) {
      if (uzPhoneDigits(c.phone_primary || '') === want || uzPhoneDigits(c.phone_secondary || '') === want) {
        const name = c.company_name?.trim() || `${c.first_name || ''} ${c.last_name || ''}`.trim() || 'Mijoz'
        out.push({ id: c.id, label: name })
      }
    }
    if (!data || data.length < 1000) break
  }
  return out
}
