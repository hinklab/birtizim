// «Yozişmalar özgardi» signali (2026-12-14): Telegram yoki Instagram xabari kelganda / yuborilganda server oçiq
// brauzerlarga boş signal yuboradi (Supabase Realtime broadcast) — ular röyxat va suhbatni darhol yangilaydi.
// Avval Telegram suhbatlari har 15–30 soniyada so'ralardi (tg_business_chats va manychat_contacts brauzerga yopiq,
// Realtime'da körinmaydi). Signal bazaga yozilmaydi, jadval ruxsatlarini özgartirmaydi va içida ma'lumot yöq.
// Faqat serverda import qiling. Brauzer tomoni — lib/crm/chatLive.ts.

import { requestCompanyId } from '@/lib/storage/access'

/** Kanal nomi — har kompaniyaga alohida (boşqa kompaniyaning signali kelmaydi) */
export const chatTopic = (companyId: string) => `crm-chats:${companyId}`

export async function signalChats(): Promise<void> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY
  const companyId = requestCompanyId()
  if (!url || !key || !companyId) return
  try {
    await fetch(`${url}/realtime/v1/api/broadcast`, {
      method: 'POST',
      headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ messages: [{ topic: chatTopic(companyId), event: 'changed', payload: {} }] }),
      signal: AbortSignal.timeout(3000),
    })
  } catch { /* signal yetib bormasa — brauzerlar zaxira so'rov bilan özi yangilaydi */ }
}
