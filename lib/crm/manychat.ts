import { signalChats } from '@/lib/crm/chatSignal'
import 'server-only'
import { serviceClient } from '@/lib/storage/access'
import { companyServices } from '@/lib/company/integrations'
import { appendMessage, type ChatMessage } from '@/lib/crm/telegramBusiness'
import { likeExact, notifyLead, shouldNotifyInbound } from '@/lib/crm/leads'

// CRM ↔ Instagram (ManyChat) — HOLAT.md 6.3, L23.
// ManyChat oqimi "Instagram Default Reply": mijoz yozadi → External Request (Full Contact Data, x-bot-secret) →
// Worker /reply → { reply } → ai_reply → Instagram'ga yuboriladi. Endi so'rov avval saytga keladi (/api/leads/manychat):
// sayt uni o'zgarishsiz Worker'ga uzatadi, mijoz xabari va bot javobini yozib boradi. Menejer CRM'dan yozgan bo'lsa —
// bot shu mijozga vaqtincha jim (leads.bot_paused_until), Worker chaqirilmaydi.

/**
 * Kompaniyaning AI boti (Sozlamalar → Tashqi ulanishlar): javob manzili (…/reply) va kaliti (x-bot-secret).
 * Ulanmagan bo'lsa — null: xabarlar yozib boriladi, avtomatik javob bo'lmaydi
 */
export async function aiBot(): Promise<{ replyUrl: string; followupUrl: string; secret: string | null } | null> {
  const s = await companyServices()
  const url = s.aiBotUrl?.replace(/\/+$/, '')
  if (!url) return null
  const base = url.replace(/\/(reply|followup)$/, '')
  return { replyUrl: `${base}/reply`, followupUrl: `${base}/followup`, secret: s.aiBotSecret }
}

/** Kompaniyaning ManyChat API kaliti; yo'q bo'lsa — null */
async function manychatKey(): Promise<string | null> {
  return (await companyServices()).manychatApiKey
}
const NO_KEY = "ManyChat API kaliti qo'yilmagan (admin: Sozlamalar → Tashqi ulanişlar)"
/** Menejer yozgandan keyin bot qancha jim turadi */
export const BOT_PAUSE_HOURS = 12

export type McContact = { id: string; ig_username: string | null; name: string | null; text: string | null }

/** ManyChat "Full Contact Data" dan kerakli maydonlar */
export function parseContact(body: any): McContact | null {
  const id = body?.id ?? body?.subscriber_id ?? body?.contact_id
  if (!id) return null
  const name = String(body.name || [body.first_name, body.last_name].filter(Boolean).join(' ') || '').trim() || null
  const ig = String(body.ig_username || '').trim().replace(/^@/, '') || null
  const text = String(body.last_input_text ?? '').trim() || null
  return { id: String(id), ig_username: ig, name, text }
}

const digits = (s: string | null | undefined) => String(s || '').replace(/\D/g, '')

/**
 * Kontaktga tegishli lid: (1) manychat_contact_id bo'yicha; (2) Instagram username bo'yicha; (3) Worker lidni
 * telefon bilan ochgan bo'lsa — mijoz yozgan xabarlarida o'sha raqam bor (oxirgi 2 kundagi, kontaktga bog'lanmagan Instagram lidlari).
 */
async function findLead(c: McContact, transcript: ChatMessage[]) {
  const db = serviceClient()
  const sel = 'id, phone, instagram, manychat_contact_id, bot_paused_until, archived_at'
  // ManyChat — zavod Instagram profili boti: faqat zavod lidlariga boğlanadi (UV lidlari alohida, 2026-12-07)
  const byId = await db.from('leads').select(sel).eq('manychat_contact_id', c.id).neq('line', 'uv').is('archived_at', null).order('created_at', { ascending: false }).limit(1).maybeSingle()
  if (byId.data) return byId.data
  if (c.ig_username) {
    const byIg = await db.from('leads').select(sel).ilike('instagram', likeExact(c.ig_username)).neq('line', 'uv').is('archived_at', null).is('result', null).order('created_at', { ascending: false }).limit(1).maybeSingle()
    if (byIg.data) return byIg.data
  }
  const since = new Date(Date.now() - 2 * 86_400_000).toISOString()
  const { data: recent } = await db.from('leads').select(sel).is('manychat_contact_id', null).neq('line', 'uv').is('archived_at', null)
    .not('phone', 'is', null).ilike('source', '%instagram%').gte('created_at', since).order('created_at', { ascending: false }).limit(30)
  const texts = transcript.filter((m) => m.from === 'client').map((m) => digits(m.text)).filter((d) => d.length >= 7)
  if (c.text) texts.push(digits(c.text))
  for (const l of (recent || []) as { phone: string }[]) {
    const p9 = digits(l.phone).slice(-9)
    if (p9.length === 9 && texts.some((d) => d.includes(p9))) return l as any
  }
  return null
}

/** Kontakt suhbatiga yozish va (topilsa) lidga ham */
export async function recordMessages(c: McContact, msgs: ChatMessage[]) {
  if (!msgs.length) return
  const db = serviceClient()
  for (const m of msgs) {
    const { error } = await db.rpc('append_mc_message', { p_contact: c.id, p_ig: c.ig_username, p_name: c.name, p_msg: m })
    if (error) { console.error('append_mc_message:', error.message); return }
  }
  await signalChats()
  const { data: contact } = await db.from('manychat_contacts').select('lead_id, messages').eq('contact_id', c.id).maybeSingle()
  const transcript = ((contact?.messages as ChatMessage[]) || [])
  const leadId = contact?.lead_id as string | null
  if (!leadId) {
    const lead = await findLead(c, transcript)
    if (!lead) return
    await attachContact(c.id, c.ig_username, String(lead.id), transcript, lead.instagram)
    return
  }
  for (const m of msgs) await appendMessage(leadId, m)
  const fromClient = msgs.filter((m) => m.from === 'client')
  if (fromClient.length) {
    // Mijoz Instagram'da yozdi — mas'ulga bildirişnoma (bot to'xtatilgan bo'lsa — menejer javob berishi kerak, tezroq)
    const { data: lead } = await db.from('leads').select('id, assigned_to, last_inbound_at, bot_paused_until, instagram, phone').eq('id', leadId).maybeSingle()
    await db.from('leads').update({ last_inbound_at: new Date().toISOString() }).eq('id', leadId)
    if (lead) {
      const paused = Boolean(lead.bot_paused_until && new Date(lead.bot_paused_until).getTime() > Date.now())
      if (shouldNotifyInbound(lead.last_inbound_at, paused)) {
        const who = lead.instagram ? `@${lead.instagram}` : c.ig_username ? `@${c.ig_username}` : lead.phone || c.name
        await notifyLead(lead.assigned_to, paused ? "Lid Instagram'da yozdi — bot jim, javob kutyapti" : "Lid Instagram'da yozdi",
          [who, fromClient[fromClient.length - 1].text].filter(Boolean).join('\n'), lead.id)
      }
    }
  }
  // Instagram username — faqat bo'sh bo'lsa (menejer qo'lda tuzatganini bosib ketmasin)
  if (c.ig_username) await db.from('leads').update({ instagram: c.ig_username }).eq('id', leadId).is('instagram', null)
}

/**
 * Kontaktni lidga bog'lash: lidga kontakt id, Instagram username va SHU PAYTGACHA bo'lgan suhbat. Lidda avval bo'lgan
 * xabarlar (Worker lid ochganda yuborganlari, Telegram yozishmasi) SAQLANADI — kontakt suhbati vaqt bo'yicha qo'shiladi;
 * matni bir xil mijoz xabari ikki marta chiqmaydi
 */
async function attachContact(contactId: string, ig: string | null, leadId: string, transcript: ChatMessage[], leadIg: string | null) {
  const db = serviceClient()
  await db.from('manychat_contacts').update({ lead_id: leadId }).eq('contact_id', contactId)
  const { data: cur } = await db.from('leads').select('messages').eq('id', leadId).maybeSingle()
  const old = ((cur?.messages as ChatMessage[]) || [])
  const seen = new Set(transcript.filter((m) => m.from === 'client').map((m) => m.text))
  const merged = [...old.filter((m) => !(m.from !== 'manager' && m.from !== 'bot' && (m.channel ?? 'instagram') === 'instagram' && seen.has(m.text))),
    ...transcript.map((m) => ({ ...m, channel: 'instagram' as const }))]
    .sort((x, y) => new Date(x.at).getTime() - new Date(y.at).getTime())
    .slice(-300)
  await db.from('leads').update({
    manychat_contact_id: contactId,
    ...(ig && !leadIg ? { instagram: ig } : {}),
    messages: merged,
  }).eq('id', leadId)
}

/**
 * Menejer qo'lda bog'laydi (egasi, 2026-11-28): suhbatni yozib borish sozlanishidan oldin tushgan lidda ManyChat kontakti
 * yo'q — menejer ManyChat'da shu mijoz suhbatini ochib, manzilini (app.manychat.com/<sahifa>/chat/<id>) yoki id'ni qo'yadi.
 * Kontakt ManyChat'da borligi va Instagram kontakti ekani tekshiriladi. Xato bo'lsa — matn
 */
export async function linkManychatManually(leadId: string, input: string): Promise<string | null> {
  const raw = String(input || '').trim()
  const id = raw.match(/\/chat\/(\d{5,})/)?.[1] || (/^\d{5,}$/.test(raw) ? raw : null)
  if (!id) return "ManyChat suhbati manzilini qo'ying (app.manychat.com/…/chat/…) yoki kontakt raqamini"
  const key = await manychatKey()
  if (!key) return NO_KEY
  let info: any = null
  try {
    const r = await fetch(`https://api.manychat.com/fb/subscriber/getInfo?subscriber_id=${id}`, {
      headers: { Authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(8_000),
    })
    info = (await r.json().catch(() => null))?.data ?? null
  } catch { /* quyida */ }
  if (!info) return "ManyChat'da bunday kontakt topilmadi — manzilni tekşiring"
  if (!info.ig_id) return "Bu kontakt Instagram'dan emas (ManyChat'da Instagram suhbatini oching)"
  const db = serviceClient()
  const { data: row } = await db.from('manychat_contacts').select('lead_id, messages').eq('contact_id', id).maybeSingle()
  if (row?.lead_id && row.lead_id !== leadId) return "Bu suhbat boşqa lidga boğlangan"
  const ig = String(info.ig_username || '').trim().replace(/^@/, '') || null
  if (!row) {
    const { error } = await db.from('manychat_contacts').insert({ contact_id: id, ig_username: ig, name: info.name || null })
    if (error) return error.message
  }
  const { data: lead } = await db.from('leads').select('instagram').eq('id', leadId).maybeSingle()
  await attachContact(id, ig, leadId, ((row?.messages as ChatMessage[]) || []), (lead?.instagram as string | null) ?? null)
  return null
}

/**
 * Lid saytga tushganda (ingest) — mos ManyChat suhbatini qidirib bog'lash. Worker mijozga javobni qaytarib, lidni
 * keyinroq (fonda) yuboradi: xabar kelgan paytda lid hali bo'lmaydi (2026-11-28, ORD yo'q lid +998 20 012 91 71).
 * Moslik: oxirgi 1 sutkadagi bog'lanmagan kontaktning mijoz xabarlarida lid telefonining oxirgi 9 raqami bor.
 */
export async function linkContactToNewLead(leadId: string, phone: string | null) {
  const p9 = digits(phone).slice(-9)
  if (p9.length !== 9) return false
  const db = serviceClient()
  const since = new Date(Date.now() - 86_400_000).toISOString()
  const { data } = await db.from('manychat_contacts').select('contact_id, ig_username, messages').is('lead_id', null)
    .gte('updated_at', since).order('updated_at', { ascending: false }).limit(50)
  for (const c of (data || []) as { contact_id: string; ig_username: string | null; messages: ChatMessage[] }[]) {
    const msgs = c.messages || []
    if (msgs.some((m) => m.from === 'client' && digits(m.text).includes(p9))) {
      const { data: lead } = await db.from('leads').select('instagram').eq('id', leadId).maybeSingle()
      await attachContact(c.contact_id, c.ig_username, leadId, msgs, (lead as { instagram: string | null } | null)?.instagram ?? null)
      return true
    }
  }
  return false
}

/** Bot shu kontaktga hozir jimmi (menejer yaqinda yozgan) */
export async function botPaused(contactId: string): Promise<boolean> {
  const { data } = await serviceClient().from('leads').select('bot_paused_until').eq('manychat_contact_id', contactId)
    .is('archived_at', null).order('created_at', { ascending: false }).limit(1).maybeSingle()
  const until = (data as { bot_paused_until: string | null } | null)?.bot_paused_until
  return Boolean(until && new Date(until).getTime() > Date.now())
}

/** CRM'dan Instagram'ga yozish (ManyChat API sendContent). Xato bo'lsa — matn */
export async function sendInstagramText(contactId: string, text: string): Promise<string | null> {
  const key = await manychatKey()
  if (!key) return NO_KEY
  try {
    const r = await fetch('https://api.manychat.com/fb/sending/sendContent', {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        subscriber_id: Number(contactId) || contactId,
        data: { version: 'v2', content: { type: 'instagram', messages: [{ type: 'text', text }] } },
      }),
    })
    const j = await r.json().catch(() => null)
    if (r.ok && j?.status === 'success') return null
    const why = j?.message || j?.details?.messages?.[0]?.message || `HTTP ${r.status}`
    // Meta: mijozning oxirgi xabaridan 24 soat ötgan bo'lsa — erkin yozib bo'lmaydi
    return /24|window|outside/i.test(String(why)) ? `Instagram yubormadi: mijozning oxirgi xabaridan 24 soat ötgan (${why})` : `Instagram yubormadi: ${why}`
  } catch (e: any) {
    return `ManyChat bilan aloqa yöq: ${e?.message || e}`
  }
}

/** Instagram biriktirmasi (ovozli xabar, rasm, video) havolasi — ManyChat uni last_input_text sifatida yuboradi */
export const IG_MEDIA_URL = /^https:\/\/lookaside\.fbsbx\.com\/ig_messaging_cdn\//i

/**
 * Instagram biriktirmasini yuklab olish (L23/L24). Worker Instagram'ning kengaytmasiz media havolasini "link" deb bilib,
 * ovozni tushunmasdi — vositachi o'zi oladi: ovozli xabar (audio/* yoki ≤600 KB video/mp4 — Instagram ovozni shunday beradi,
 * 2026-11-28 o'lchandi: 7 s — 14 KB) yoki rasm (≤10 MB). Boshqasi (katta video) — null, havola bo'lib qoladi.
 * ManyChat External Request ~10 s kutadi — yuklab olish 4 s bilan cheklangan.
 */
export async function fetchIgMedia(url: string): Promise<{ blob: Blob; type: string; voice: boolean } | null> {
  if (!IG_MEDIA_URL.test(url)) return null
  try {
    const r = await fetch(url, { signal: AbortSignal.timeout(4_000) })
    const type = (r.headers.get('content-type') || '').split(';')[0].trim().toLowerCase()
    const declared = Number(r.headers.get('content-length')) || 0
    const isAudio = type.startsWith('audio/')
    const isVoiceMp4 = type.startsWith('video/') && declared > 0 && declared <= 600 * 1024
    const isImage = type.startsWith('image/') && (!declared || declared <= 10 * 1024 * 1024)
    if (!r.ok || !(isAudio || isVoiceMp4 || isImage)) return null
    const blob = await r.blob()
    if (blob.size > (isImage ? 10 * 1024 * 1024 : isAudio ? 25 * 1024 * 1024 : 600 * 1024)) return null
    return { blob, type, voice: isAudio || isVoiceMp4 }
  } catch (e: any) {
    console.error('fetchIgMedia:', e?.message || e)
    return null
  }
}
