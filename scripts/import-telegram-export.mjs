// Telegram arxivini CRM'ga yuklash (egasi, 2026-11-28): kompaniya akkauntining Telegram Desktop eksporti (JSON) dan
// FAQAT lid yoki mijoz bo'lgan odamlarning chatlari olinadi; qolgan chatlar tashlab yuboriladi.
//
// Qanday ishlatiladi (printflow papkasidan):
//   node --no-warnings scripts/import-telegram-export.mjs "C:\Users\...\Telegram Desktop\DataExport_2026-11-28"          ← faqat hisobot
//   node --no-warnings scripts/import-telegram-export.mjs "C:\Users\...\Telegram Desktop\DataExport_2026-11-28" --apply  ← bazaga yozadi
//
// Eksport: Telegram Desktop → Sozlamalar → Kengaytirilgan → "Telegram ma'lumotlarini eksport qilish":
//   ✔ Kontaktlar ro'yxati, ✔ Shaxsiy chatlar, ✔ Ovozli xabarlar, ✔ Video xabarlar, ✔ Rasmlar (ixtiyoriy), format — JSON.
// Bitta chatni eksport qilish ham bo'ladi (chat menyusi → "Chat tarixini eksport qilish", JSON).
//
// Chat kimniki ekani qanday aniqlanadi:
//   1) chat id saytdagi Telegram chatlari (tg_business_chats) da bor — mijoz ulanishdan keyin ham yozgan;
//   2) chat nomi = kontaktlar ro'yxatidagi ism → kontakt telefoni (oxirgi 9 raqam) = lid yoki mijoz telefoni.
// Xabarlar takrorlanmaydi: har xabar "tg:<chat>:<message_id>" belgisi bilan (Business ulanishi ham shu belgini qo'yadi).
// Ovoz, video-xabar, rasm, fayl — R2 ga (crm/media/telegram/...), chatda pleyer/rasm bo'lib ko'rinadi.

import fs from 'node:fs'
import path from 'node:path'
import { randomUUID } from 'node:crypto'
import { createClient } from '@supabase/supabase-js'

// ── .env.local → process.env (R2 yordamchisi kalitlarni shu yerdan o'qiydi)
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..')
for (const line of fs.readFileSync(path.join(ROOT, '.env.local'), 'utf8').split(/\r?\n/)) {
  const i = line.indexOf('=')
  if (i > 0 && !line.startsWith('#')) process.env[line.slice(0, i).trim()] ??= line.slice(i + 1).trim().replace(/^"|"$/g, '')
}
const { presignPut } = await import(new URL('../lib/storage/r2.ts', import.meta.url).href)

const args = process.argv.slice(2)
const APPLY = args.includes('--apply')
const dir = args.find((a) => !a.startsWith('--'))
if (!dir) { console.error('Eksport papkasini ko\'rsating (ichida result.json bo\'lgan)'); process.exit(1) }
const resultPath = fs.existsSync(path.join(dir, 'result.json')) ? path.join(dir, 'result.json') : dir
const data = JSON.parse(fs.readFileSync(resultPath, 'utf8'))
const base = path.dirname(resultPath)

const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } })
const last9 = (v) => String(v || '').replace(/\D/g, '').slice(-9)
const norm = (v) => String(v || '').trim().toLowerCase().replace(/\s+/g, ' ')

// ── Eksportdan: chatlar va kontaktlar (to'liq eksport yoki bitta chat eksporti)
const chats = (data.chats?.list || (data.messages ? [data] : [])).filter((c) => c.type === 'personal_chat')
const ownerId = data.personal_information?.user_id ?? null
const contactsByName = new Map()
for (const c of data.contacts?.list || []) {
  const k = norm([c.first_name, c.last_name].filter(Boolean).join(' '))
  if (!k || !c.phone_number) continue
  contactsByName.set(k, contactsByName.has(k) ? null : c.phone_number) // bir xil ism ikki kontaktda — noaniq
}

// ── Bazadan: Telegram chatlari, lidlar, mijozlar, ulanish
const [{ data: tgRows }, { data: leads }, { data: clients }, { data: conns }] = await Promise.all([
  db.from('tg_business_chats').select('chat_id, username, name, bc_id, lead_id, messages'),
  db.from('leads').select('id, phone, telegram, telegram_chat_id, telegram_bc_id, messages, created_at').is('archived_at', null),
  db.from('clients').select('id, client_code, phone_primary, telegram_username'),
  db.from('tg_business_connections').select('id, user_id, is_enabled').eq('is_enabled', true),
])
const conn = (conns || []).find((c) => !ownerId || Number(c.user_id) === Number(ownerId)) || (conns || [])[0] || null
const tgById = new Map((tgRows || []).map((r) => [Number(r.chat_id), r]))
const leadByPhone = new Map()
for (const l of (leads || []).slice().sort((a, b) => a.created_at.localeCompare(b.created_at))) if (last9(l.phone).length === 9) leadByPhone.set(last9(l.phone), l)
const clientByPhone = new Map()
for (const c of clients || []) if (last9(c.phone_primary).length === 9) clientByPhone.set(last9(c.phone_primary), c)

// ── Xabarni sayt formatiga
const textOf = (t) => (Array.isArray(t) ? t.map((p) => (typeof p === 'string' ? p : p?.text || '')).join('') : String(t || '')).trim()
const EXT_TYPE = { ogg: 'audio/ogg', oga: 'audio/ogg', mp3: 'audio/mpeg', m4a: 'audio/mp4', mp4: 'video/mp4', mov: 'video/quicktime', webm: 'video/webm', jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', pdf: 'application/pdf' }
let uploaded = 0
async function saveMedia(rel, opts) {
  if (!rel || rel.startsWith('(File not included')) return null
  const abs = path.join(base, rel)
  if (!fs.existsSync(abs)) return null
  const size = fs.statSync(abs).size
  if (size > 20 * 1024 * 1024) return null
  const ext = path.extname(abs).slice(1).toLowerCase() || 'bin'
  const type = opts.mime || EXT_TYPE[ext] || 'application/octet-stream'
  const kind = opts.voice ? 'audio' : type.startsWith('image/') ? 'image' : type.startsWith('video/') ? 'video' : type.startsWith('audio/') ? 'audio' : 'file'
  const key = `crm/media/telegram/${opts.month}/${randomUUID()}.${ext}`
  if (APPLY) {
    const r = await fetch(presignPut(key), { method: 'PUT', body: fs.readFileSync(abs), headers: { 'content-type': type } })
    if (!r.ok) { console.error('  R2 xato', r.status, rel); return null }
    uploaded++
  }
  return { kind, key, type, name: opts.name ?? null, size, duration: opts.duration ?? null, ...(opts.note ? { note: true } : {}) }
}
async function convert(chatId, m) {
  if (m.type !== 'message') return null
  const at = new Date(Number(m.date_unixtime) * 1000 || Date.parse(m.date)).toISOString()
  const outgoing = ownerId ? m.from_id === `user${ownerId}` : m.from_id !== `user${chatId}`
  let text = textOf(m.text)
  let media = null
  const month = at.slice(0, 7)
  if (m.media_type === 'voice_message') { media = await saveMedia(m.file, { month, voice: true, mime: m.mime_type, duration: m.duration_seconds }); text = text || '🎤 Ovozli xabar' }
  else if (m.media_type === 'video_message') { media = await saveMedia(m.file, { month, note: true, mime: m.mime_type || 'video/mp4', duration: m.duration_seconds }); text = text || '[Video xabar]' }
  else if (m.photo) { media = await saveMedia(m.photo, { month }); text = text ? `[Rasm] ${text}` : '[Rasm]' }
  else if (m.file) { media = await saveMedia(m.file, { month, mime: m.mime_type, name: m.file_name, duration: m.duration_seconds }); text = text || `[Fayl${m.file_name ? `: ${m.file_name}` : ''}]` }
  else if (m.media_type === 'sticker') text = `[Stiker${m.sticker_emoji ? ` ${m.sticker_emoji}` : ''}]`
  if (!text && !media) return null
  return { text: text.slice(0, 4000), at, from: outgoing ? 'manager' : 'client', channel: 'telegram', ext: `tg:${chatId}:${m.id}`, ...(media ? { media } : {}) }
}
const merge = (old, add) => {
  const seen = new Set((old || []).map((m) => m.ext || `${m.at}|${m.text}`))
  return [...(old || []), ...add.filter((m) => !seen.has(m.ext))].sort((a, b) => a.at.localeCompare(b.at))
}

// ── Har chat: kimniki? → faqat lid yoki mijoz bo'lsa
let matched = 0, skipped = 0
const unmatchedNamed = []
for (const chat of chats) {
  const chatId = Number(chat.id)
  const known = tgById.get(chatId)
  const phone = contactsByName.get(norm(chat.name)) || null
  const lead = (known?.lead_id && (leads || []).find((l) => l.id === known.lead_id))
    || (leads || []).find((l) => Number(l.telegram_chat_id) === chatId)
    || (phone ? leadByPhone.get(last9(phone)) : null) || null
  const client = phone ? clientByPhone.get(last9(phone)) || null : null
  if (!known && !lead && !client) { skipped++; if (phone) unmatchedNamed.push(chat.name); continue }
  // Mijoz bor, lekin lid ham, Telegram username ham yo'q — mijoz oynasi bu chatni topa olmaydi (username yo'q)
  const username = known?.username || client?.telegram_username?.replace(/^@/, '') || lead?.telegram || null
  const msgs = []
  for (const m of chat.messages || []) { const x = await convert(chatId, m); if (x) msgs.push(x) }
  if (!msgs.length) { skipped++; continue }
  matched++
  const who = lead ? `lid ${lead.phone || lead.id.slice(0, 8)}` : client ? `mijoz ${client.client_code || client.id.slice(0, 8)}` : 'saytdagi Telegram chati'
  const fresh = msgs.filter((m) => !(known?.messages || []).some((k) => k.ext === m.ext)).length
  console.log(`✔ ${chat.name} → ${who}${known ? ' (saytda bor)' : ''}: ${msgs.length} xabar, yangi ${fresh}, media ${msgs.filter((m) => m.media).length}${!lead && !username ? '  ⚠ username yo\'q — mijoz oynasida ko\'rinmaydi' : ''}`)
  if (!APPLY) continue

  const all = merge(known?.messages, msgs)
  const bc = known?.bc_id || lead?.telegram_bc_id || conn?.id || null
  const { error: e1 } = await db.from('tg_business_chats').upsert({
    chat_id: chatId, username, name: known?.name || chat.name, bc_id: bc, lead_id: known?.lead_id || lead?.id || null,
    messages: all, updated_at: new Date().toISOString(),
  })
  if (e1) { console.error('  tg_business_chats:', e1.message); continue }
  if (lead) {
    const { error: e2 } = await db.from('leads').update({
      messages: merge(lead.messages, msgs).slice(-300),
      telegram_chat_id: lead.telegram_chat_id || chatId, telegram_bc_id: lead.telegram_bc_id || bc,
      ...(username && !lead.telegram ? { telegram: username } : {}),
    }).eq('id', lead.id)
    if (e2) console.error('  leads:', e2.message)
  }
}

console.log(`\nShaxsiy chatlar: ${chats.length} · lid/mijozga mos: ${matched} · tashlab yuborildi: ${skipped}`)
if (unmatchedNamed.length) console.log(`Kontaktda bor, lekin lid/mijoz emas: ${unmatchedNamed.length} ta`)
console.log(APPLY ? `Bazaga yozildi. R2 ga yuklandi: ${uploaded} fayl.` : 'Bu faqat hisobot. Yozish uchun oxiriga --apply qo\'shing.')
