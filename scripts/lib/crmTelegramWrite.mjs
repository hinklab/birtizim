// Telegram tarixini CRM bazasiga yozish — import-telegram-export.mjs va tg-history/fetch.mjs uchun umumiy.
// Xabarlar `tg:<chat>:<message_id>` belgisi bo'yicha takrorlanmaydi (Business ulanishi ham shu belgini qo'yadi).

import { randomUUID } from 'node:crypto'

let presignPut = null
/** Media → R2 (crm/media/telegram/<YYYY-MM>/<uuid>.<ext>). .env.local process.env ga oldin yuklangan bo'lishi kerak */
export async function uploadMedia(buf, { mime, ext, month, voice, note, name, duration }) {
  presignPut ??= (await import(new URL('../../lib/storage/r2.ts', import.meta.url).href)).presignPut
  const type = String(mime || 'application/octet-stream').split(';')[0].toLowerCase()
  const kind = voice ? 'audio' : type.startsWith('image/') ? 'image' : type.startsWith('video/') ? 'video' : type.startsWith('audio/') ? 'audio' : 'file'
  const key = `crm/media/telegram/${month}/${randomUUID()}.${ext || 'bin'}`
  const r = await fetch(presignPut(key), { method: 'PUT', body: buf, headers: { 'content-type': type } })
  if (!r.ok) { console.error('  R2 xato', r.status); return null }
  return { kind, key, type, name: name ?? null, size: buf.length, duration: duration ?? null, ...(note ? { note: true } : {}) }
}

const merge = (old, add) => {
  const seen = new Set((old || []).map((m) => m.ext || `${m.at}|${m.text}`))
  return [...(old || []), ...add.filter((m) => !seen.has(m.ext))].sort((a, b) => a.at.localeCompare(b.at))
}

/** Chatni saytga yozish: Telegram chatlari jadvali + (bo'lsa) lid suhbati. Xato bo'lsa — matn */
export async function saveChatToCrm(db, { chatId, username, name, known, lead, bcId, msgs }) {
  const { error: e1 } = await db.from('tg_business_chats').upsert({
    chat_id: chatId, username, name: known?.name || name, bc_id: bcId, lead_id: known?.lead_id || lead?.id || null,
    messages: merge(known?.messages, msgs), updated_at: new Date().toISOString(),
  })
  if (e1) return `tg_business_chats: ${e1.message}`
  if (lead) {
    const { error: e2 } = await db.from('leads').update({
      messages: merge(lead.messages, msgs).slice(-300),
      telegram_chat_id: lead.telegram_chat_id || chatId, telegram_bc_id: lead.telegram_bc_id || bcId,
      ...(username && !lead.telegram ? { telegram: username } : {}),
    }).eq('id', lead.id)
    if (e2) return `leads: ${e2.message}`
  }
  return null
}
