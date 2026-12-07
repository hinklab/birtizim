import 'server-only'
import { serviceClient } from '@/lib/storage/access'
import { BOT_PAUSE_HOURS, sendInstagramText } from '@/lib/crm/manychat'
import { likeExact } from '@/lib/crm/leads'
import { appendMessage, sendBusinessToChat, type ChatMessage } from '@/lib/crm/telegramBusiness'

// Mijozlar bazasidagi mijoz oynasi — o'ng yarmida mijoz bilan yozişma (egasi, 2026-11-28; CRM lid oynasi uslubida).
// Manbalar: mijozga bog'langan lidlar (client_id yoki telefon raqami bir xil) — ularning suhbati, Telegram chati va
// ManyChat (Instagram) kontakti; Telegram chati mijozning Telegram username'i bo'yicha ham (lidi bo'lmasa ham).
// Lidsiz Instagram suhbati bo'lmaydi: Instagram mijozi faqat lid orqali tanildi.

export type ClientChat = {
  messages: ChatMessage[]
  telegram: { chat_id: number; bc_id: string | null; username: string | null; name: string | null } | null
  instagram: { contact_id: string; username: string | null; name: string | null; lead_id: string | null; bot_paused_until: string | null } | null
  /** Telegram username bor, lekin mijoz kompaniya akkauntiga hali yozmagan */
  telegram_handle: string | null
  /** Suhbati shu yerga kirgan lidlar — brauzer faqat ularning o'zgarishiga obuna bo'ladi */
  lead_ids: string[]
}

const handleOf = (v: unknown) => String(v || '').trim().replace(/^https?:\/\/t\.me\//i, '').replace(/^@/, '') || null

export async function loadClientChat(clientId: string): Promise<ClientChat | null> {
  const db = serviceClient()
  const { data: client } = await db.from('clients').select('id, phone_primary, telegram_username').eq('id', clientId).maybeSingle()
  if (!client) return null
  const last9 = String(client.phone_primary || '').replace(/\D/g, '').slice(-9)
  const ors = [`client_id.eq.${clientId}`]
  if (last9.length === 9) ors.push(`phone.like.%${last9}`)
  // Tezlik (2026-11-30): so'rovlar 3 bosqichda, har bosqich ichida PARALLEL (oldin 5 tagacha ketma-ket edi).
  //  1) mijoz  →  2) lidlar ∥ mijoz username'i bo'yicha Telegram chati  →  3) lid chatlari ∥ ManyChat ∥ lid username'i bo'yicha chat
  const sel = 'chat_id, bc_id, username, name, messages'
  const tgByHandle = async (h: string) =>
    ((await db.from('tg_business_chats').select(sel).ilike('username', likeExact(h)).order('updated_at', { ascending: false }).limit(1)).data || []) as any[]
  const clientHandle = handleOf(client.telegram_username)
  const [{ data: leadRows }, tgFromClientHandle] = await Promise.all([
    db.from('leads')
      .select('id, messages, telegram, telegram_chat_id, telegram_bc_id, instagram, manychat_contact_id, bot_paused_until, created_at')
      .or(ors.join(',')).order('created_at', { ascending: false }).limit(20),
    clientHandle ? tgByHandle(clientHandle) : Promise.resolve([] as any[]),
  ])
  const leads = (leadRows || []) as any[]

  // Telegram chati: lidga bog'langani, bo'lmasa mijoz (yoki lid) username'i bo'yicha
  const leadHandle = handleOf(leads.find((l) => l.telegram)?.telegram)
  const tgHandle = clientHandle || leadHandle
  const chatIds = Array.from(new Set(leads.map((l) => l.telegram_chat_id).filter(Boolean)))
  // Instagram: eng yangi ManyChat'ga bog'langan lid
  const igLead = leads.find((l) => l.manychat_contact_id) || null
  const [tgFromLeads, mcRes, tgFromLeadHandle] = await Promise.all([
    chatIds.length ? db.from('tg_business_chats').select(sel).in('chat_id', chatIds).then((r) => (r.data || []) as any[]) : Promise.resolve([] as any[]),
    igLead ? db.from('manychat_contacts').select('contact_id, ig_username, name, messages').eq('contact_id', String(igLead.manychat_contact_id)).maybeSingle() : Promise.resolve({ data: null }),
    !clientHandle && leadHandle ? tgByHandle(leadHandle) : Promise.resolve([] as any[]),
  ])
  const tgChats = tgFromLeads.length ? tgFromLeads : clientHandle ? tgFromClientHandle : tgFromLeadHandle
  const tg = tgChats[0] || null
  const mc = (mcRes as { data: any }).data

  // Barcha xabarlar bitta ro'yxatga, takrorsiz (ext yoki kanal+kim+vaqt+matn), vaqt bo'yicha
  const seen = new Set<string>()
  const messages: ChatMessage[] = []
  const add = (list: unknown, fallback: 'instagram' | 'telegram' = 'instagram') => {
    for (const raw of (Array.isArray(list) ? list : []) as ChatMessage[]) {
      const m = { ...raw, channel: raw.channel || fallback } as ChatMessage
      const key = m.ext || `${m.channel}|${m.from || 'client'}|${m.at}|${m.text}`
      if (seen.has(key)) continue
      seen.add(key)
      messages.push(m)
    }
  }
  for (const l of leads) add(l.messages)
  for (const c of tgChats) add(c.messages, 'telegram')
  if (mc) add(mc.messages, 'instagram')
  messages.sort((a, b) => a.at.localeCompare(b.at))

  return {
    messages,
    telegram: tg ? { chat_id: Number(tg.chat_id), bc_id: tg.bc_id ?? null, username: tg.username ?? tgHandle, name: tg.name ?? null } : null,
    instagram: igLead
      ? { contact_id: String(igLead.manychat_contact_id), username: igLead.instagram || mc?.ig_username || null, name: mc?.name ?? null, lead_id: igLead.id, bot_paused_until: igLead.bot_paused_until ?? null }
      : null,
    telegram_handle: tgHandle,
    lead_ids: leads.map((l) => String(l.id)),
  }
}

/** Mijoz oynasidan yozish. Xato bo'lsa — matn */
export async function sendClientMessage(clientId: string, channel: string, text: string, by: string | null): Promise<string | null> {
  const chat = await loadClientChat(clientId)
  if (!chat) return 'Mijoz topilmadi'
  const db = serviceClient()
  const now = new Date().toISOString()
  if (channel === 'telegram') {
    if (!chat.telegram) return "Bu mijoz bilan Telegram'da hali yozişilmagan — mijoz kompaniya akkauntiga birinçi yozişi kerak"
    const { error, msg } = await sendBusinessToChat(chat.telegram.chat_id, chat.telegram.bc_id, text, by)
    if (error || !msg) return error || 'Yuborilmadi'
    // Shu chatga bog'langan lid bo'lsa — uning suhbatiga ham
    const { data: lead } = await db.from('leads').select('id').eq('telegram_chat_id', chat.telegram.chat_id).is('archived_at', null)
      .order('created_at', { ascending: false }).limit(1).maybeSingle()
    if (lead) await appendMessage(lead.id, msg)
    return null
  }
  if (channel === 'instagram') {
    if (!chat.instagram) return "Bu mijoz bilan Instagram suhbati yo'q"
    const err = await sendInstagramText(chat.instagram.contact_id, text)
    if (err) return err
    const msg: ChatMessage = { text, at: now, from: 'manager', channel: 'instagram', by }
    await db.rpc('append_mc_message', { p_contact: chat.instagram.contact_id, p_ig: null, p_name: null, p_msg: msg })
    if (chat.instagram.lead_id) {
      await appendMessage(chat.instagram.lead_id, msg)
      // Menejer yozdi — bot shu mijozga 12 soat jim (lid oynasidagidek)
      await db.from('leads').update({ bot_paused_until: new Date(Date.now() + BOT_PAUSE_HOURS * 3600_000).toISOString(), updated_at: now })
        .eq('id', chat.instagram.lead_id)
    }
    return null
  }
  return 'Kanal notöğri'
}
