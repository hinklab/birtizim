// Kompaniya Telegram akkauntidan lid/mijoz chatlarining OXIRGI xabarlarini CRM'ga yuklash (bir martalik, egasi 2026-11-28).
// Bot eski xabarlarni o'qiy olmaydi — shuning uchun Telegram ilovasi kabi (MTProto, GramJS) akkauntning o'zi nomidan kiriladi.
// Faqat O'QIYDI: hech kimga yozmaydi, hech narsani o'chirmaydi. Oxirida sessiya yopiladi (akkauntdan chiqadi) — qurilma qolmaydi.
//
// Tayyorlash (bir marta): my.telegram.org → API development tools → ilova yaratish → "App api_id" va "App api_hash" ni
//   .env.local ga qo'shing:  TG_API_ID=...   TG_API_HASH=...
//
// Ishga tushirish (printflow papkasidan, terminalda — telefon raqami va Telegram kodini SIZ kiritasiz):
//   node --no-warnings scripts/tg-history/fetch.mjs              ← hisobot, so'ng terminalda "ha" desangiz — o'sha kirishda yozadi
//   node --no-warnings scripts/tg-history/fetch.mjs --apply      ← so'ramasdan yozadi
// Parol terminalda ko'rinmasligi uchun: .env.local ga vaqtincha TG_PASSWORD=... (ish tugagach o'chiring)
//   --limit=50  har chatdan nechta oxirgi xabar (standart 50)
//
// Qaysi chatlar: akkauntning shaxsiy chatlaridan FAQAT lid yoki mijozniki — Telegram id saytdagi chatlarda bo'lsa,
// username lid/mijoz Telegram'i bilan bir xil bo'lsa yoki telefon (oxirgi 9 raqam) lid/mijoz telefoni bilan bir xil bo'lsa.
// Boshqa chatlar o'qilmaydi. Raqam bo'yicha qidiruv ishlatilmaydi (akkauntda bu cheklangan) — faqat mavjud chatlar.

import fs from 'node:fs'
import path from 'node:path'
import readline from 'node:readline/promises'
import { TelegramClient, Api } from 'telegram'
import { StringSession } from 'telegram/sessions/index.js'
import { createClient } from '@supabase/supabase-js'
import { saveChatToCrm, uploadMedia } from '../lib/crmTelegramWrite.mjs'

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..', '..')
for (const line of fs.readFileSync(path.join(ROOT, '.env.local'), 'utf8').split(/\r?\n/)) {
  const i = line.indexOf('=')
  if (i > 0 && !line.startsWith('#')) process.env[line.slice(0, i).trim()] ??= line.slice(i + 1).trim().replace(/^"|"$/g, '')
}
const APPLY = process.argv.includes('--apply')
const VOICE_ONLY = process.argv.includes('--voice-only')
const LIMIT = Math.min(500, Math.max(1, Number(process.argv.find((a) => a.startsWith('--limit='))?.split('=')[1]) || 50))
// Faqat shu raqamli mijozlar: --clients=1-50,201-  (mijoz ID'sidagi raqam: "#Mukhammadjon0120" → 120). Lidlar har doim olinadi
const RANGES = (process.argv.find((a) => a.startsWith('--clients='))?.split('=')[1] || '').split(',').filter(Boolean).map((r) => {
  const [a, b] = r.split('-')
  return [Number(a) || 0, b === '' ? Infinity : Number(b ?? a)]
})
const clientNo = (code) => { const g = String(code || '').match(/\d+/g); return g ? Number(g[g.length - 1]) : NaN }
const clientWanted = (c) => !RANGES.length || RANGES.some(([a, b]) => clientNo(c.client_code) >= a && clientNo(c.client_code) <= b)
const apiId = Number(process.env.TG_API_ID)
const apiHash = process.env.TG_API_HASH
if (!apiId || !apiHash) { console.error(".env.local da TG_API_ID va TG_API_HASH yo'q (my.telegram.org → API development tools)"); process.exit(1) }

const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } })
const last9 = (v) => String(v || '').replace(/\D/g, '').slice(-9)
const handle = (v) => String(v || '').trim().replace(/^https?:\/\/t\.me\//i, '').replace(/^@/, '').toLowerCase() || null

// ── Saytdan: kimlar lid/mijoz
const [{ data: tgRows }, { data: leads }, { data: clients }, { data: conns }] = await Promise.all([
  db.from('tg_business_chats').select('chat_id, username, name, bc_id, lead_id, messages'),
  db.from('leads').select('id, phone, telegram, telegram_chat_id, telegram_bc_id, messages, created_at').is('archived_at', null),
  db.from('clients').select('id, client_code, phone_primary, telegram_username'),
  db.from('tg_business_connections').select('id, user_id, is_enabled').eq('is_enabled', true),
])
const tgById = new Map((tgRows || []).map((r) => [String(r.chat_id), r]))
const byLast = (list, f) => { const m = new Map(); for (const x of list || []) { const k = f(x); if (k) m.set(k, x) } return m }
const leadsSorted = (leads || []).slice().sort((a, b) => a.created_at.localeCompare(b.created_at))
const leadByPhone = byLast(leadsSorted, (l) => (last9(l.phone).length === 9 ? last9(l.phone) : null))
const leadByTg = byLast(leadsSorted, (l) => handle(l.telegram))
const leadByChat = byLast(leadsSorted, (l) => (l.telegram_chat_id ? String(l.telegram_chat_id) : null))
const clientByPhone = byLast(clients, (c) => (last9(c.phone_primary).length === 9 ? last9(c.phone_primary) : null))
const clientByTg = byLast(clients, (c) => handle(c.telegram_username))

// ── Kirish: raqam, kod (va ikki bosqichli parol bo'lsa) — terminalda foydalanuvchi kiritadi; sessiya faqat xotirada
const rl = readline.createInterface({ input: process.stdin, output: process.stdout })
const ask = (q) => rl.question(q)
/** Parol — ekranda ko'rinmaydi (yozilgan belgilar terminalga chiqmaydi) */
async function askHidden(q) {
  // readline'ni to'xtatib, klaviaturani "xom" rejimda o'qiymiz — terminal belgini o'zi ko'rsatmaydi, biz faqat * chiqaramiz
  // (avvalgi usul Windows terminalida parolni ochiq ko'rsatib yubordi, 2026-11-28)
  rl.pause()
  process.stdout.write(q)
  const stdin = process.stdin
  const wasRaw = stdin.isRaw
  if (stdin.isTTY) stdin.setRawMode(true)
  stdin.resume()
  return await new Promise((resolve) => {
    let value = ''
    const onData = (buf) => {
      for (const ch of buf.toString('utf8')) {
        if (ch === '\r' || ch === '\n') {
          stdin.off('data', onData)
          if (stdin.isTTY) stdin.setRawMode(wasRaw)
          process.stdout.write('\n')
          rl.resume()
          return resolve(value)
        }
        if (ch === '\u0003') { process.stdout.write('\n'); process.exit(130) } // Ctrl+C
        if (ch === '\u007f' || ch === '\b') { if (value) { value = value.slice(0, -1); process.stdout.write('\b \b') } continue }
        value += ch
        process.stdout.write('*')
      }
    }
    stdin.on('data', onData)
  })
}
const client = new TelegramClient(new StringSession(''), apiId, apiHash, { connectionRetries: 3, deviceModel: 'BookFactory CRM (bir martalik)', appVersion: '1.0' })
client.setLogLevel('error')
let exitCode = 0
try {
  await client.start({
    phoneNumber: () => ask('Kompaniya akkaunti telefon raqami (+998...): '),
    phoneCode: () => ask('Telegram yuborgan kod: '),
    // Parol: .env.local dagi TG_PASSWORD (terminalda umuman ko'rinmaydi) yoki oddiy so'rov. "Yashirin kiritish" ilova
    // terminalida belgilarni buzib, Telegram to'g'ri parolni rad etdi (2026-11-28) — shuning uchun ishlatilmaydi
    password: () => process.env.TG_PASSWORD || ask("Ikki bosqichli parol (ekranda ko'rinadi — .env.local dagi TG_PASSWORD afzal): "),
    onError: (e) => console.error('Kirish xatosi:', e.message),
  })
  const me = await client.getMe()
  const conn = (conns || []).find((c) => String(c.user_id) === String(me.id)) || (conns || [])[0] || null
  console.log(`\nKirildi: ${[me.firstName, me.lastName].filter(Boolean).join(' ')}. Chatlar ko'rib chiqilmoqda (faqat o'qish, har chatdan oxirgi ${LIMIT} ta xabar)…\n`)

  // ── 1-bosqich: lid/mijoz chatlarini topish va xabarlarni o'qish (media hali yuklanmaydi) — hisobot
  const found = []
  let total = 0
  for await (const dialog of client.iterDialogs({})) {
    const u = dialog.entity
    if (!dialog.isUser || !u || u.bot || u.self) continue
    total++
    const id = String(u.id)
    const known = tgById.get(id)
    const lead = (known?.lead_id && leadsSorted.find((l) => l.id === known.lead_id)) || leadByChat.get(id)
      || (u.username && leadByTg.get(handle(u.username))) || (u.phone && leadByPhone.get(last9(u.phone))) || null
    const cl = (u.username && clientByTg.get(handle(u.username))) || (u.phone && clientByPhone.get(last9(u.phone))) || null
    // Faqat lid yoki mijoz (egasi: "aynan lid bo'lib tushgan chatlar") — saytda bor, lekin lid/mijoz bo'lmagan chat
    // (xodim, texnik yordam, do'kon) o'tkazib yuboriladi
    if (!lead && !cl) continue
    if (!lead && !clientWanted(cl)) continue

    const name = [u.firstName, u.lastName].filter(Boolean).join(' ') || null
    const items = []
    for (const m of await client.getMessages(u, { limit: LIMIT })) {
      if (!(m instanceof Api.Message)) continue
      const at = new Date(m.date * 1000).toISOString()
      let text = String(m.message || '').trim()
      const doc = m.document
      const attr = (cls) => doc?.attributes?.find((a) => a instanceof cls)
      const audio = attr(Api.DocumentAttributeAudio)
      const video = attr(Api.DocumentAttributeVideo)
      const sticker = attr(Api.DocumentAttributeSticker)
      const fname = attr(Api.DocumentAttributeFilename)?.fileName || null
      let kindOpts = null
      if (audio?.voice) { kindOpts = { voice: true, mime: doc.mimeType || 'audio/ogg', ext: 'ogg', duration: audio.duration }; text = text || '🎤 Ovozli xabar' }
      else if (video?.roundMessage) { kindOpts = { note: true, mime: 'video/mp4', ext: 'mp4', duration: video.duration }; text = text || '[Video xabar]' }
      else if (m.photo) { kindOpts = { mime: 'image/jpeg', ext: 'jpg' }; text = text ? `[Rasm] ${text}` : '[Rasm]' }
      else if (doc && !sticker) {
        kindOpts = { mime: doc.mimeType, ext: (fname?.split('.').pop() || doc.mimeType?.split('/')[1] || 'bin').toLowerCase().slice(0, 6), name: fname, duration: audio?.duration || video?.duration }
        text = text || `[Fayl${fname ? `: ${fname}` : ''}]`
      } else if (sticker) text = `[Stiker${sticker.alt ? ` ${sticker.alt}` : ''}]`
      if (kindOpts && Number(doc?.size || 0) > 20 * 1024 * 1024) kindOpts = null // 20 MB dan katta — faqat belgi
      // --voice-only: faqat ovozli xabar yuklanadi; rasm, video, fayl — matnda belgi ("[Rasm]", "[Fayl: …]") bo'lib qoladi
      if (VOICE_ONLY && kindOpts && !kindOpts.voice) kindOpts = null
      if (!text && !kindOpts) continue
      items.push({ raw: m, kindOpts, msg: { text: text.slice(0, 4000), at, from: m.out ? 'manager' : 'client', channel: 'telegram', ext: `tg:${id}:${m.id}` } })
    }
    if (!items.length) continue
    const who = lead ? `lid ${lead.phone || lead.id.slice(0, 8)}` : `mijoz ${cl.client_code || cl.id.slice(0, 8)}`
    const fresh = items.filter((x) => !(known?.messages || []).some((k) => k.ext === x.msg.ext)).length
    const username = u.username || known?.username || handle(cl?.telegram_username) || lead?.telegram || null
    console.log(`✔ ${name || '—'}${u.username ? ` @${u.username}` : ''} → ${who}: ${items.length} xabar, yangi ${fresh}, media ${items.filter((x) => x.kindOpts).length}${!lead && !username ? "  ⚠ username yo'q — mijoz oynasida ko'rinmaydi" : ''}`)
    found.push({ id, known, lead, name, username, items })
  }
  const mediaTotal = found.reduce((n, c) => n + c.items.filter((x) => x.kindOpts).length, 0)
  const msgTotal = found.reduce((n, c) => n + c.items.length, 0)
  console.log(`\nShaxsiy chatlar: ${total} · lid/mijozniki: ${found.length} · xabarlar: ${msgTotal} · media: ${mediaTotal}`)

  // ── 2-bosqich: tasdiqlansa — media R2 ga, xabarlar bazaga. Shu kirishning o'zida (qayta kod/parol kerak emas)
  const go = APPLY || /^(ha|xa|yes|y)$/i.test((await ask('\nShularni saytga yozaymi? Yozish uchun "ha", bekor qilish uchun Enter: ')).trim())
  if (!go) {
    console.log('Bekor qilindi — bazaga hech narsa yozilmadi.')
  } else {
    let uploaded = 0, done = 0, skippedDone = 0
    // Bir vaqtda 4 ta chat (bittalab — chatiga ~1 daqiqa, 239 chat ~4 soat edi). Saytda allaqachon bor xabar (oldingi
    // to'xtab qolgan yuklashdan) — media qayta yuklanmaydi, chat butunlay yozilgan bo'lsa — o'tkazib yuboriladi
    const writeChat = async (c) => {
      const have = new Set((c.known?.messages || []).map((m) => m.ext).filter(Boolean))
      if (c.items.every((x) => have.has(x.msg.ext))) { done++; skippedDone++; return }
      const msgs = []
      for (const x of c.items) {
        let media = null
        if (x.kindOpts && !have.has(x.msg.ext)) {
          const buf = await client.downloadMedia(x.raw, {}).catch(() => null)
          if (buf?.length) { media = await uploadMedia(buf, { ...x.kindOpts, month: x.msg.at.slice(0, 7) }); if (media) uploaded++ }
        }
        msgs.push({ ...x.msg, ...(media ? { media } : {}) })
      }
      const err = await saveChatToCrm(db, {
        chatId: Number(c.id), username: c.username, name: c.name, known: c.known, lead: c.lead,
        bcId: c.known?.bc_id || c.lead?.telegram_bc_id || conn?.id || null, msgs: msgs.reverse(),
      })
      done++
      console.log(`${err ? '✖' : '✔'} ${done}/${found.length} ${c.name || c.id}${err ? ` — ${err}` : ''}`)
    }
    const queue = found.slice()
    await Promise.all(Array.from({ length: 4 }, async () => {
      while (queue.length) {
        const c = queue.shift()
        try { await writeChat(c) } catch (e) { done++; console.log(`✖ ${done}/${found.length} ${c.name || c.id} — ${e?.message || e}`) }
      }
    }))
    console.log(`\nTayyor: ${done} ta chat (${skippedDone} tasi avval yozilgan edi), R2 ga ${uploaded} fayl yuklandi.`)
  }
} catch (e) {
  console.error('Xato:', e?.message || e)
  exitCode = 1
} finally {
  rl.close()
  // Sessiyani yopish — akkauntda "BookFactory CRM" qurilmasi qolmaydi
  try { if (await client.isUserAuthorized()) await client.invoke(new Api.auth.LogOut()) } catch { /* allaqachon chiqilgan */ }
  await client.disconnect().catch(() => {})
  console.log('Sessiya yopildi.')
  process.exit(exitCode)
}
