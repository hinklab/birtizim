// Telegram botni saytdan butunlay uzish: webhook'ni o'chiradi (Telegram endi saytga xabar yubormaydi).
// Deploy kuni, yangi kod saytga chiqqandan KEYIN bir marta ishga tushiring:
//   node scripts/delete-telegram-webhook.mjs
// .env.local dagi TELEGRAM_BOT_TOKEN ishlatiladi. Bot o'zi va guruhdagi eski xabarlar o'chmaydi.
import { readFileSync } from 'node:fs'

let token = process.env.TELEGRAM_BOT_TOKEN
if (!token) {
  try {
    const m = readFileSync('.env.local', 'utf8').match(/^TELEGRAM_BOT_TOKEN=(.+)$/m)
    if (m) token = m[1].trim()
  } catch {}
}
if (!token) {
  console.error('TELEGRAM_BOT_TOKEN topilmadi (.env.local yoki muhit o\'zgaruvchisi)')
  process.exit(1)
}

const api = (method, query = '') => fetch(`https://api.telegram.org/bot${token}/${method}${query}`).then((r) => r.json())

const before = await api('getWebhookInfo')
console.log('Oldin:', before.result?.url ? `webhook = ${before.result.url}` : 'webhook yo\'q')

const res = await api('deleteWebhook', '?drop_pending_updates=true')
console.log('deleteWebhook:', res.ok ? 'OK' : res.description)

const after = await api('getWebhookInfo')
console.log('Keyin:', after.result?.url ? `webhook = ${after.result.url}` : 'webhook yo\'q — bot saytdan uzildi')
