// Chat ro'yxati qoidalari — brauzer (components/crm/Inbox.tsx) va server (/api/crm/chats) uchun BITTA joyda,
// tugmadagi son va ro'yxat hech qachon farq qilmasin (2026-12-12, chat rejasi 1-bosqich).
//
//   Suhbat        — kamida bitta xabari bor lid. Sayt arizasi matni (first_message) xabar emas: mijoz yozmagan.
//   Javob kutyapti — oxirgi xabar mijozdan, lid hali ochiq (bekor/yutilgan emas) va menejer undan keyin
//                    «javob shart emas» deb belgilamagan.

export type ChatMsgLite = { text?: string; at?: string; from?: 'client' | 'bot' | 'manager' | string; channel?: 'telegram' | 'instagram' | string }
export type ChatLeadLite = { stage?: string | null; result?: string | null; messages?: unknown; created_at?: string | null; last_inbound_at?: string | null }

export const chatMessages = (l: ChatLeadLite): ChatMsgLite[] => (Array.isArray(l.messages) ? (l.messages as ChatMsgLite[]) : [])
export const lastChatMsg = (l: ChatLeadLite): ChatMsgLite | null => { const m = chatMessages(l); return m.length ? m[m.length - 1] : null }
export const isChat = (l: ChatLeadLite) => chatMessages(l).length > 0
const CLOSED = new Set(['lost', 'won'])
/** `readAt` — «javob shart emas» belgilangan vaqt: undan keyin mijoz yozmagan bo'lsa, suhbat kutmayapti */
export const chatWaits = (l: ChatLeadLite, readAt?: string | null) => {
  const m = lastChatMsg(l)
  if (!m || (m.from ?? 'client') !== 'client' || l.result || CLOSED.has(String(l.stage || ''))) return false
  return !(readAt && String(m.at || '') <= readAt)
}
export const chatLastAt = (l: ChatLeadLite) => lastChatMsg(l)?.at || l.last_inbound_at || l.created_at || ''
/** Suhbat kanali: oxirgi xabar kanali (yozilmagan bo'lsa — Instagram, ChatPanel bilan bir xil) */
export const chatChannel = (l: ChatLeadLite): 'telegram' | 'instagram' => (lastChatMsg(l)?.channel === 'telegram' ? 'telegram' : 'instagram')
