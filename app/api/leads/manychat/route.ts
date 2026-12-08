import { companyBySecret } from '@/lib/company/integrations'
import { runAsCompany } from '@/lib/storage/access'
import { NextResponse, type NextRequest } from 'next/server'
import { afterResponse } from '@/lib/server/afterResponse'
import { IG_MEDIA_URL, aiBot, botPaused, fetchIgMedia, parseContact, recordMessages } from '@/lib/crm/manychat'
import { saveChatMedia, transcribeBlob } from '@/lib/crm/media'
import type { ChatMessage } from '@/lib/crm/telegramBusiness'

export const dynamic = 'force-dynamic'
// Worker (AI javob) bir necha soniya ishlaydi — ManyChat External Request ~10 s kutadi
export const maxDuration = 25

/**
 * POST /api/leads/manychat — ManyChat "Instagram Default Reply" oqimining External Request'i (L23).
 * Oldin oqim to'g'ridan-to'g'ri Worker'ga (/reply) borardi. Endi:
 *   1) so'rov (Full Contact Data, `x-bot-secret`) — Worker'ga O'ZGARIŞSIZ uzatiladi, javobi ({ reply, ... }) ManyChat'ga qaytadi;
 *   2) menejer CRM'dan yozgan bo'lsa (leads.bot_paused_until) — Worker chaqirilmaydi, { reply: "" } (bot jim);
 *   3) javobdan keyin (fonda) mijoz xabari va bot javobi CRM suhbatiga yoziladi.
 * Kalit: `x-bot-secret` = kompaniyaning ManyChat kaliti (Sozlamalar → Tashqi ulanishlar) yoki eski MANYCHAT_BOT_SECRET.
 * AI bot manzili va kaliti — kompaniya sozlamasidan (aiBot); ulanmagan bo'lsa bot javob bermaydi, xabarlar yoziladi.
 * Bu yerda biror narsa sinsa ham bot ishlashda davom etishi kerak: yozish xatolari javobga ta'sir qilmaydi.
 */
/** Kalit qaysi kompaniyaniki (kompaniyaning ManyChat kaliti yoki eski MANYCHAT_BOT_SECRET); mos kelmasa — null */
function companyOf(req: NextRequest) {
  return companyBySecret('manychat', (req.headers.get('x-bot-secret') || '').trim())
}

export async function POST(req: NextRequest) {
  const companyId = await companyOf(req)
  if (!companyId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  return runAsCompany(companyId, () => relay(req))
}

async function relay(req: NextRequest) {
  let raw = await req.text()
  let body: any = null
  try { body = JSON.parse(raw) } catch { /* Worker o'zi hal qiladi */ }
  const contact = parseContact(body)
  const now = new Date().toISOString()
  // Instagram biriktirmasi: ovozli xabar — matnga aylantirib Worker'ga MATN sifatida beriladi (Worker audio havolani
  // tanimaydi); ovoz va rasm fonda R2 ga saqlanadi va CRM suhbatida pleyer/rasm bo'lib ko'rinadi (L24)
  let voice = false
  const igMedia = contact?.text ? await fetchIgMedia(contact.text) : null
  if (contact && igMedia?.voice) {
    const said = await transcribeBlob(igMedia.blob, `voice.${igMedia.type.split('/')[1] || 'mp4'}`, 6_000)
    if (said) {
      voice = true
      contact.text = said
      body.last_input_text = `(Mijoz ovozli xabar yubordi, uning matni:) ${said}`
      raw = JSON.stringify(body)
    }
  }
  // Matnga aylanmagan biriktirma (video, fayl, ochilmagan ovoz) — Worker'ga xom havola emas, aniq belgi.
  // Worker suhbat tarixini o'zi saqlaydi: xom havola tarixda "fayl" bo'lib qolib, bot keyingi HAR javobga
  // "fayl böyiça menejerlar javob beradi" deb qo'shardi (2026-11-30 sinovda tasdiqlandi)
  // Rasm — havola o'zgarmaydi: Worker uni o'zi yuklab, Claude'ga rasm sifatida ko'rsatadi (describeMedia).
  // Belgilar Worker'ning o'z belgilari uslubida ([Mijoz ...]) — system-prompt ularni taniydi
  if (contact && !voice && body && IG_MEDIA_URL.test(contact.text || '') && !(igMedia && !igMedia.voice)) {
    body.last_input_text = igMedia?.voice
      ? "[Mijoz ovozli xabar yoki video yubordi, lekin uni eshitib bo'lmadi. Muloyim qilib asosiy savolini qisqa yozib yuborishini so'rang.]"
      : "[Mijoz video, rasm yoki ulashilgan post yubordi. Siz uni ko'ra olmaysiz.]"
    raw = JSON.stringify(body)
  }
  const clientMsg: ChatMessage | null = contact?.text
    ? {
        text: voice ? `🎤 ${contact.text}` : igMedia?.voice ? '🎤 Ovozli xabar' : IG_MEDIA_URL.test(contact.text) ? (igMedia ? '' : '[Rasm yoki fayl]') : contact.text,
        at: now, from: 'client', channel: 'instagram',
      }
    : null
  /** Media (bor bo'lsa) R2 ga — so'ng suhbatga yozish; hammasi javobdan keyin, fonda */
  const record = (msgs: ChatMessage[]) => async () => {
    if (igMedia && clientMsg) clientMsg.media = await saveChatMedia('instagram', igMedia.blob, igMedia.type, { voice: igMedia.voice }) ?? undefined
    if (contact) await recordMessages(contact, msgs)
  }

  // Menejer suhbatni olgan — bot jim. ai_reply bo'şatiladi (eski javob qayta yuborilmasin)
  if (contact && await botPaused(contact.id).catch(() => false)) {
    await afterResponse('manychat-paused', record(clientMsg ? [clientMsg] : []))
    return NextResponse.json({ reply: '' })
  }

  // Kompaniyada AI bot ulanmagan — avtomatik javob yo'q, xabar baribir CRM'ga yoziladi
  const bot = await aiBot()
  if (!bot) {
    await afterResponse('manychat-nobot', record(clientMsg ? [clientMsg] : []))
    return NextResponse.json({ reply: '' })
  }

  // AI botga o'zgarişsiz (kaliti — kompaniya sozlamasidagi; qo'yilmagan bo'lsa — ManyChat yuborgani)
  let res: Response
  try {
    res = await fetch(bot.replyUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-bot-secret': bot.secret || req.headers.get('x-bot-secret') || '' },
      body: raw,
      signal: AbortSignal.timeout(voice ? 12_000 : 14_000),
    })
  } catch (e: any) {
    console.error('manychat proxy → worker:', e?.message || e)
    if (contact) await afterResponse('manychat-fail', record(clientMsg ? [clientMsg] : []))
    return NextResponse.json({ error: 'Worker javob bermadi' }, { status: 502 })
  }
  const out = await res.text()

  if (contact) {
    let reply: string | null = null
    try { reply = String(JSON.parse(out)?.reply ?? '').trim() || null } catch { /* javob JSON emas */ }
    const msgs: ChatMessage[] = []
    if (clientMsg) msgs.push(clientMsg)
    if (res.ok && reply) msgs.push({ text: reply, at: new Date().toISOString(), from: 'bot', channel: 'instagram' })
    await afterResponse('manychat-record', record(msgs))
  }
  return new NextResponse(out, { status: res.status, headers: { 'Content-Type': res.headers.get('content-type') || 'application/json' } })
}
