// DEPLOY: mijozlar botini (@BFxabarchi_bot) saytga ulaş — Telegram xabarlarni shu manzilga yuboradi.
// Yangi kod saytga chiqqandan va Vercel'ga CLIENT_BOT_TOKEN, CLIENT_BOT_WEBHOOK_SECRET qo'şilgandan KEYIN:
//   node scripts/client-bot-set-webhook.mjs https://www.bookfactory.uz
// .env.local dagi token va maxfiy kalit ishlatiladi (Vercel'dagi bilan BIR XIL bo'lişi kerak).
// business_* — CRM Telegram Business yozishmasi (HOLAT.md L23): kompaniya akkauntiga ulangan botning xabarlari.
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
const site = (process.argv[2] || '').replace(/\/+$/, '')
if (!token || !secret || !/^https:\/\//.test(site)) {
  console.error('Işlatiş: node scripts/client-bot-set-webhook.mjs https://www.bookfactory.uz  (.env.local da CLIENT_BOT_TOKEN va CLIENT_BOT_WEBHOOK_SECRET)')
  process.exit(1)
}

const api = (method, body) =>
  fetch(`https://api.telegram.org/bot${token}/${method}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body || {}),
  }).then((r) => r.json())

const url = `${site}/api/client-bot/webhook`
const res = await api('setWebhook', { url, secret_token: secret, allowed_updates: ['message', 'business_connection', 'business_message'], drop_pending_updates: true })
console.log('setWebhook:', res.ok ? `OK → ${url}` : res.description)

await api('setMyCommands', {
  commands: [
    { command: 'start', description: 'Boşlaş / raqamni ulaş' },
    { command: 'buyurtmalar', description: 'Buyurtmalarim holati' },
    { command: 'menejer', description: "Menejer bilan bog'laniş" },
    { command: 'stop', description: 'Xabarlarni o\'çiriş (bog\'lanişni uziş)' },
  ],
})
const info = await api('getWebhookInfo')
console.log('Webhook:', info.result?.url || 'yo\'q', info.result?.last_error_message ? `| oxirgi xato: ${info.result.last_error_message}` : '')
