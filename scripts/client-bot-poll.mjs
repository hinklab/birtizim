// LOKAL SINOV: mijozlar botini (@BFxabarchi_bot) kompyuterdagi saytga ulaş.
// Telegram'dan xabarlarni olib (getUpdates), http://localhost:3000/api/client-bot/webhook ga uzatadi —
// webhook (internetdan ko'rinadigan manzil) kerak emas. `npm run dev` ishlab turganda:
//   node scripts/client-bot-poll.mjs
// Diqqat: bot'da webhook o'rnatilgan bo'lsa getUpdates işlamaydi — skript uni o'chirmaydi, xato beradi.
import { readFileSync } from 'node:fs'

const env = {}
try {
  for (const line of readFileSync('.env.local', 'utf8').split(/\r?\n/)) {
    const m = line.match(/^([A-Z0-9_]+)=(.*)$/)
    if (m) env[m[1]] = m[2].trim()
  }
} catch {}
const token = process.env.CLIENT_BOT_TOKEN || env.CLIENT_BOT_TOKEN
const secret = process.env.CLIENT_BOT_WEBHOOK_SECRET || env.CLIENT_BOT_WEBHOOK_SECRET
const target = process.argv[2] || 'http://localhost:3000/api/client-bot/webhook'
if (!token || !secret) {
  console.error('.env.local da CLIENT_BOT_TOKEN va CLIENT_BOT_WEBHOOK_SECRET bo\'lişi kerak')
  process.exit(1)
}

const api = (method, body) =>
  fetch(`https://api.telegram.org/bot${token}/${method}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body || {}),
  }).then((r) => r.json())

const me = await api('getMe')
console.log(`Bot: @${me.result?.username} → ${target}  (to'xtatiş: Ctrl+C)`)

let offset = 0
for (;;) {
  let res
  try {
    res = await api('getUpdates', { offset, timeout: 25, allowed_updates: ['message'] })
  } catch (e) {
    console.error('getUpdates:', e.message)
    await new Promise((r) => setTimeout(r, 3000))
    continue
  }
  if (!res.ok) {
    console.error('getUpdates:', res.description)
    process.exit(1)
  }
  for (const u of res.result) {
    offset = u.update_id + 1
    const m = u.message
    console.log(new Date().toLocaleTimeString(), m?.from?.first_name || '?', '→', m?.contact ? '[kontakt]' : m?.text)
    try {
      const r = await fetch(target, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Telegram-Bot-Api-Secret-Token': secret },
        body: JSON.stringify(u),
      })
      if (!r.ok) console.error('  sayt javobi:', r.status)
    } catch (e) {
      console.error('  saytga ulanib bo\'lmadi (npm run dev ishlayaptimi?):', e.message)
    }
  }
}
