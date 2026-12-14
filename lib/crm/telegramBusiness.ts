import { signalChats } from '@/lib/crm/chatSignal'
import 'server-only'
import { serviceClient } from '@/lib/storage/access'
import { botCall, clientBotToken } from '@/lib/clientBot/telegram'
import { saveChatMedia, transcribeBlob, type ChatMedia } from '@/lib/crm/media'
import { presignGet } from '@/lib/storage/r2'
import { notifyClientChat } from '@/lib/crm/tgChats'
import { likeExact, notifyLead, shouldNotifyInbound } from '@/lib/crm/leads'

// CRM ↔ Telegram Business (HOLAT.md 6.3, L23). Kompaniya akkaunti (Telegram Premium) Sozlamalar → Telegram Business →
// Chatbotlar'da @BFxabarchi_bot ni ulaydi. Shundan keyin Telegram shu botning webhook'iga yuboradi:
//   business_connection — ulanish (kim, yozishga ruxsat bormi)
//   business_message    — akkauntning shaxsiy chatlaridagi xabar: mijozniki (kiruvchi) yoki akkaunt egasiniki (telefondan yozgan)
// Lid ochilmaydi: chat tg_business_chats da, lidda shu Telegram username bo'lsa — lid suhbatiga ham; akkaunt egasining xabari —
// "bizniki" (o'ngda). Saytdan yozish — sendBusinessText (bot akkaunt nomidan yuboradi).

export type ChatMessage = {
  text: string
  at: string
  from: 'client' | 'manager' | 'bot'
  channel: 'telegram' | 'instagram'
  /** Takrorlanmasin: "tg:<chat>:<message_id>" */
  ext?: string
  /** Saytdan yozgan xodim ismi */
  by?: string | null
  /** Ovozli xabar, rasm, video, fayl — R2 da (L24) */
  media?: ChatMedia
}

type Conn = { id: string; user_id: number; can_reply: boolean; is_enabled: boolean }

/** Ulanish: Telegram yuborgan business_connection'ni saqlash */
export async function saveConnection(bc: any) {
  if (!bc?.id || !bc?.user?.id) return
  const { error } = await serviceClient().from('tg_business_connections').upsert({
    id: String(bc.id),
    user_id: bc.user.id,
    user_chat_id: bc.user_chat_id ?? null,
    username: bc.user.username ?? null,
    // Bot API 9+: rights.can_reply; eskisi: can_reply
    can_reply: Boolean(bc.rights?.can_reply ?? bc.can_reply),
    is_enabled: bc.is_enabled !== false,
    updated_at: new Date().toISOString(),
  })
  if (error) console.error('tg business connection:', error.message)
}

/** Ulanish ma'lumoti — bazadan, yo'q bo'lsa Telegram'dan so'rab saqlanadi (ulanish webhook'dan oldin bo'lgan bo'lsa) */
async function getConnection(id: string): Promise<Conn | null> {
  const db = serviceClient()
  const { data } = await db.from('tg_business_connections').select('id, user_id, can_reply, is_enabled').eq('id', id).maybeSingle()
  if (data) return data as Conn
  const res = await botCall('getBusinessConnection', { business_connection_id: id })
  if (!res?.ok) return null
  await saveConnection(res.result)
  const bc = res.result
  return { id, user_id: bc.user.id, can_reply: Boolean(bc.rights?.can_reply ?? bc.can_reply), is_enabled: bc.is_enabled !== false }
}

/** Telegram faylini yuklab olish (Bot API: getFile → file/bot<token>/<path>; 20 MB gacha) */
async function downloadTelegramFile(fileId: string): Promise<{ blob: Blob; type: string } | null> {
  const token = await clientBotToken()
  if (!token) return null
  const res = await botCall('getFile', { file_id: fileId })
  const path = res?.result?.file_path
  if (!path) return null
  try {
    const r = await fetch(`https://api.telegram.org/file/bot${token}/${path}`, { signal: AbortSignal.timeout(8_000) })
    if (!r.ok) return null
    return { blob: await r.blob(), type: (r.headers.get('content-type') || '').split(';')[0] }
  } catch (e: any) {
    console.error('downloadTelegramFile:', e?.message || e)
    return null
  }
}

/** Matn bo'lmagan xabar — qisqa belgi (rasm, fayl, ovozli...) */
function messageText(m: any): string {
  const t = String(m.text || m.caption || '').trim()
  const kind = m.photo ? '[Rasm]' : m.document ? `[Fayl${m.document.file_name ? `: ${m.document.file_name}` : ''}]` : m.voice ? '[Ovozli xabar]'
    : m.video ? '[Video]' : m.video_note ? '[Video xabar]' : m.audio ? '[Audio]' : m.sticker ? `[Stiker${m.sticker.emoji ? ` ${m.sticker.emoji}` : ''}]`
    : m.contact ? `[Kontakt: ${m.contact.phone_number || ''}]` : m.location ? '[Joylashuv]' : ''
  return [kind, t].filter(Boolean).join(' ').slice(0, 4000) || '[Xabar]'
}

/** Suhbatga xabar qo'shish (atomik, takrorsiz — append_lead_message, migratsiya 20261209) */
export async function appendMessage(leadId: string, msg: ChatMessage) {
  const { error } = await serviceClient().rpc('append_lead_message', { p_lead: leadId, p_msg: msg })
  if (error) console.error('append_lead_message:', error.message)
  return !error
}

/**
 * Telegram Business xabari. Lid OCHILMAYDI (egasi 2026-11-28: lidlar faqat Instagram'dan; Telegram — shu lidning Telegram'dagi
 * chatini ko'rish va javob yozish uchun). Har chat `tg_business_chats` da saqlanadi; lidda shu Telegram username bo'lsa
 * (yoki chat avval bog'langan bo'lsa) — xabar lid suhbatiga ham tushadi.
 */
export async function handleBusinessMessage(m: any) {
  if (!m?.business_connection_id || m.chat?.type !== 'private') return
  const conn = await getConnection(String(m.business_connection_id))
  if (!conn) return
  const db = serviceClient()
  const chatId: number = m.chat.id
  const username: string | null = m.chat.username || null
  const name = [m.chat.first_name, m.chat.last_name].filter(Boolean).join(' ') || null
  // Akkaunt egasi (kompaniya) yozgan — "bizniki"; saytdan bot orqali yuborilgani ham shu yerga qaytishi mumkin — ext bilan takrorlanmaydi
  const outgoing = m.from?.id === conn.user_id || Boolean(m.sender_business_bot)
  const at = new Date((Number(m.date) || Date.now() / 1000) * 1000).toISOString()
  const msg: ChatMessage = { text: messageText(m), at, from: outgoing ? 'manager' : 'client', channel: 'telegram', ext: `tg:${chatId}:${m.message_id}` }
  // Biriktirma (ovoz, rasm, video, fayl) — Telegram'dan yuklab R2 ga; ovozli xabar matnga ham aylantiriladi (L24)
  const file = m.voice || m.audio || m.video_note || m.video || m.document || (Array.isArray(m.photo) ? m.photo[m.photo.length - 1] : null)
  if (file?.file_id && (Number(file.file_size) || 0) <= 20 * 1024 * 1024) {
    const got = await downloadTelegramFile(String(file.file_id))
    if (got) {
      // Telegram fayl serveri turini bermaydi (application/octet-stream) — turi xabar turidan olinadi.
      // Dumaloq video-xabar (video_note) — video, ovoz emas (2026-11-28: audio bo'lib tushardi)
      const isVoice = Boolean(m.voice || m.audio)
      const fallback = m.voice ? 'audio/ogg' : m.video_note ? 'video/mp4' : m.photo ? 'image/jpeg' : m.audio ? 'audio/mpeg' : m.video ? 'video/mp4' : 'application/octet-stream'
      const type = file.mime_type || (got.type && got.type !== 'application/octet-stream' ? got.type : fallback)
      msg.media = await saveChatMedia('telegram', got.blob, type, {
        name: file.file_name ?? null, voice: isVoice, duration: file.duration ?? null, note: Boolean(m.video_note),
      }) ?? undefined
      if (m.voice || m.video_note) {
        const said = await transcribeBlob(got.blob, m.voice ? 'voice.ogg' : 'note.mp4')
        msg.text = said ? `🎤 ${said}` : m.voice ? '🎤 Ovozli xabar' : '[Video xabar]'
      }
    }
  }

  const { error } = await db.rpc('append_tg_message', { p_chat: chatId, p_username: username, p_name: name, p_bc: conn.id, p_msg: msg })
  if (error) console.error('append_tg_message:', error.message)
  else await signalChats() // kutiladi: serverless funksiya javobdan keyin töxtab qolişi mumkin

  // Lid: avval bog'langan chat, so'ng lidning Telegram username'i bo'yicha
  // Kompaniya Telegram akkaunti — zavod lidlari (UV lidlari alohida, 2026-12-07)
  let { data: lead } = await db.from('leads').select('id, telegram_chat_id, assigned_to, last_inbound_at')
    .eq('telegram_chat_id', chatId).neq('line', 'uv').is('archived_at', null).order('created_at', { ascending: false }).limit(1).maybeSingle()
  if (!lead && username) {
    const r = await db.from('leads').select('id, telegram_chat_id, assigned_to, last_inbound_at')
      .ilike('telegram', likeExact(username)).neq('line', 'uv').is('archived_at', null).is('result', null).order('created_at', { ascending: false }).limit(1).maybeSingle()
    lead = r.data
    // Yangi bog'landi — shu paytgacha bo'lgan butun chat lidga ko'chadi
    if (lead) { await linkTelegramChat(lead.id, username); return }
  }
  if (!lead) {
    // Lidsiz suhbat (eski mijoz): mas'ul menejerga bildirişnoma — chat panelida «Mijozlar» bo'limida ochiladi
    if (!outgoing) await notifyClientChat(chatId, msg.text).catch((e) => console.error('notifyClientChat:', e?.message || e))
    return
  }

  await appendMessage(lead.id, msg)
  await db.from('leads').update({ telegram_bc_id: conn.id, ...(outgoing ? {} : { last_inbound_at: at }) }).eq('id', lead.id)
  // Mijoz yozdi — mas'ulga (yo'q bo'lsa — hamma menejerga) bildirişnoma; Telegram'da bot yo'q, javobni menejer beradi
  if (!outgoing && shouldNotifyInbound(lead.last_inbound_at, true)) {
    await notifyLead(lead.assigned_to, "Lid Telegram'da yozdi", [username ? `@${username}` : name, msg.text].filter(Boolean).join('\n'), lead.id)
  }
}

/**
 * Lidga Telegram chatini bog'lash (lidga Telegram username kiritilganda yoki o'sha username'dan xabar kelganda):
 * chat id, ulanish va shu paytgacha bo'lgan barcha xabarlar lidga ko'chadi (takrorsiz). Chat topilmasa — hech narsa.
 */
export async function linkTelegramChat(leadId: string, username: string | null) {
  const u = String(username || '').trim().replace(/^@/, '')
  if (!u) return false
  const db = serviceClient()
  const { data: chat } = await db.from('tg_business_chats').select('chat_id, bc_id, messages')
    .ilike('username', likeExact(u)).order('updated_at', { ascending: false }).limit(1).maybeSingle()
  if (!chat) return false
  await db.from('tg_business_chats').update({ lead_id: leadId }).eq('chat_id', chat.chat_id)
  await db.from('leads').update({ telegram_chat_id: chat.chat_id, telegram_bc_id: chat.bc_id }).eq('id', leadId)
  for (const msg of ((chat.messages as ChatMessage[]) || [])) await appendMessage(leadId, msg)
  return true
}

/**
 * Saytdan Telegram'ga yozish: bot kompaniya akkaunti nomidan yuboradi (chat id + ulanish bo'yicha — lid ham, mijoz
 * bazasidagi mijoz oynasi ham shu orqali). Yuborilgan xabar Telegram chati yozuviga ham qo'shiladi.
 */
export async function sendBusinessToChat(chatId: number | null, bcId: string | null, text: string, by: string | null): Promise<{ error: string | null; msg?: ChatMessage }> {
  if (!chatId || !bcId) return { error: "Bu mijoz bilan Telegram'da hali yozişilmagan — mijoz kompaniya akkauntiga birinçi yozişi kerak" }
  const conn = await getConnection(bcId)
  if (!conn || !conn.is_enabled) return { error: "Telegram Business ulanişi öçirilgan. Akkauntda Telegram Business → Chatbotlar'ni tekşiring" }
  if (!conn.can_reply) return { error: "Botga javob yoziş ruxsati berilmagan (Telegram Business → Chatbotlar → ruxsatlar)" }
  const res = await botCall('sendMessage', { business_connection_id: conn.id, chat_id: chatId, text })
  if (!res?.ok) return { error: `Telegram yubormadi: ${res?.description || 'tarmoq xatosi'}` }
  const r = res.result
  const msg: ChatMessage = {
    text, at: new Date((Number(r?.date) || Date.now() / 1000) * 1000).toISOString(), from: 'manager', channel: 'telegram',
    ext: `tg:${chatId}:${r?.message_id}`, by,
  }
  const { error } = await serviceClient().rpc('append_tg_message', { p_chat: chatId, p_username: null, p_name: null, p_bc: conn.id, p_msg: msg })
  if (error) console.error('append_tg_message:', error.message)
  else await signalChats() // kutiladi: serverless funksiya javobdan keyin töxtab qolişi mumkin
  return { error: null, msg }
}

/** Saytdan yuboriladigan fayl kaliti (brauzer R2 ga o'zi yuklaydi — /api/crm/chats/upload) */
export const OUT_MEDIA_KEY_RE = /^crm\/media\/telegram\/\d{4}-\d{2}\/[0-9a-f-]{36}\.[a-z0-9]{1,6}$/
export const OUT_MEDIA_MAX = 20 * 1024 * 1024

/**
 * Saytdan Telegram'ga fayl yoki rasm (2026-12-12, chat 3-bosqich): fayl R2 da turadi, Telegram uni vaqtinchalik imzolangan
 * havoladan o'zi yuklab oladi (URL orqali: rasm 5 MB gacha, boshqa fayl 20 MB gacha). Xabar chat yozuviga media bilan qo'shiladi.
 */
export async function sendBusinessMediaToChat(
  chatId: number | null, bcId: string | null, media: ChatMedia, caption: string, by: string | null,
): Promise<{ error: string | null; msg?: ChatMessage }> {
  if (!chatId || !bcId) return { error: "Bu mijoz bilan Telegram'da hali yozişilmagan — mijoz kompaniya akkauntiga birinçi yozişi kerak" }
  if (!OUT_MEDIA_KEY_RE.test(media.key)) return { error: 'Fayl kaliti notöğri' }
  if ((media.size || 0) > OUT_MEDIA_MAX) return { error: 'Fayl 20 MB dan katta — Telegram orqali yuborib bölmaydi' }
  const conn = await getConnection(bcId)
  if (!conn || !conn.is_enabled) return { error: "Telegram Business ulanişi öçirilgan. Akkauntda Telegram Business → Chatbotlar'ni tekşiring" }
  if (!conn.can_reply) return { error: "Botga javob yoziş ruxsati berilmagan (Telegram Business → Chatbotlar → ruxsatlar)" }
  const name = media.name || media.key.split('/').pop()!
  const url = presignGet(media.key, name, false)
  const photo = media.kind === 'image' && /^image\/(jpeg|png|webp)$/.test(media.type) && (media.size || 0) <= 5 * 1024 * 1024
  const video = media.kind === 'video' && media.type === 'video/mp4'
  const base = { business_connection_id: conn.id, chat_id: chatId, ...(caption ? { caption: caption.slice(0, 1024) } : {}) }
  const res = photo ? await botCall('sendPhoto', { ...base, photo: url })
    : video ? await botCall('sendVideo', { ...base, video: url })
    : await botCall('sendDocument', { ...base, document: url })
  if (!res?.ok) return { error: `Telegram yubormadi: ${res?.description || 'tarmoq xatosi'}` }
  const r = res.result
  const tag = photo ? '[Rasm]' : video ? '[Video]' : `[Fayl: ${name}]`
  const msg: ChatMessage = {
    text: [tag, caption].filter(Boolean).join(' '), at: new Date((Number(r?.date) || Date.now() / 1000) * 1000).toISOString(),
    from: 'manager', channel: 'telegram', ext: `tg:${chatId}:${r?.message_id}`, by, media,
  }
  const { error } = await serviceClient().rpc('append_tg_message', { p_chat: chatId, p_username: null, p_name: null, p_bc: conn.id, p_msg: msg })
  if (error) console.error('append_tg_message:', error.message)
  else await signalChats() // kutiladi: serverless funksiya javobdan keyin töxtab qolişi mumkin
  return { error: null, msg }
}

/** Liddan yozish: yuboradi va lid suhbatiga qo'shadi. Xato bo'lsa — matn (Telegram nima degani) */
export async function sendBusinessText(lead: { id: string; telegram_chat_id: number | null; telegram_bc_id: string | null }, text: string, by: string | null): Promise<string | null> {
  const { error, msg } = await sendBusinessToChat(lead.telegram_chat_id, lead.telegram_bc_id, text, by)
  if (error || !msg) return error || 'Yuborilmadi'
  await appendMessage(lead.id, msg)
  return null
}
