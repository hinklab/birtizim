import { NextResponse, type NextRequest } from 'next/server'
import { requestCompanyId, runAsCompany, serviceClient, systemClient } from '@/lib/storage/access'
import { companyByBotSecret, companyOfTelegramUpdate } from '@/lib/company/integrations'
import { formatUzPhone } from '@/lib/phone'
import { BTN_MANAGER, BTN_ORDERS, CONTACT_KEYBOARD, MENU_KEYBOARD, esc, managerInlineKeyboard, managerUsername, sendText } from '@/lib/clientBot/telegram'
import { CLIENT_ORDER_SELECT, findClientsByPhone } from '@/lib/clientBot/notify'
import { orderCardHtml, statusKey, type ClientOrder } from '@/lib/clientBot/status'
import { handleBusinessMessage, saveConnection } from '@/lib/crm/telegramBusiness'
import { STAFF_START_PREFIX, linkByCode, unlinkChat } from '@/lib/crm/staffTelegram'

// Kompaniya Telegram botining webhook'i (bot Sozlamalar → Tashqi ulanishlar'da ulanadi).
//  /start            → raqamni yuboriş tugmasi (yoki bog'langan bo'lsa — menyu)
//  kontakt           → faqat O'Z raqami (contact.user_id = from.id) → bazadagi mijoz(lar)ga bog'lanadi
//  📦 Buyurtmalarim  → faol buyurtmalar + oxirgi 14 kunda topşirilganlar, batafsil holati bilan
//  💬 Menejer        → menejerning Telegram havolasi
//  /stop             → bog'lanişni uziş
// Telegram har doim 200 oladi (aks holda xabarni qayta-qayta yuboradi).

export const dynamic = 'force-dynamic'
// Business xabaridagi ovoz/rasm: Telegram'dan yuklab olish + R2 + ovozni matnga aylantirish (L24) — 10 s dan oshishi mumkin
export const maxDuration = 30

const RECENT_DAYS = 14
const MAX_ORDERS = 15

export async function POST(req: NextRequest) {
  const got = req.headers.get('x-telegram-bot-api-secret-token') || ''
  // Kompaniya o'z botini Sozlamalarda ulagan bo'lsa — webhook kaliti uning boti ekanini bildiradi (hamma yangilanish o'shaniki).
  // Eski umumiy bot (CLIENT_BOT_WEBHOOK_SECRET) — yangilanish ichidan topiladi (xodim kodi, Business ulanishi, bog'langan mijoz)
  const own = await companyByBotSecret(got)
  const legacy = process.env.CLIENT_BOT_WEBHOOK_SECRET
  if (!own && !(legacy && got === legacy)) {
    return NextResponse.json({ ok: false }, { status: 401 })
  }
  const update = await req.json().catch(() => null)
  try {
    const companyId = own || (await companyOfTelegramUpdate(update, STAFF_START_PREFIX))
    await runAsCompany(companyId, async () => {
      // Telegram Business (CRM yozishmasi, L23): kompaniya akkauntining chatlari — mijozlar boti menyusiga aloqasi yo'q
      if (update?.business_connection) await saveConnection(update.business_connection)
      else if (update?.business_message) await handleBusinessMessage(update.business_message)
      else await handle(update)
    })
  } catch (e: any) {
    console.error('client-bot webhook:', e?.message || e)
  }
  return NextResponse.json({ ok: true })
}

async function handle(update: any) {
  const msg = update?.message
  if (!msg || msg.chat?.type !== 'private') return
  const chatId: number = msg.chat.id
  const text: string = (msg.text || '').trim()
  const db = serviceClient()

  // Xodim (CRM nazorati, 5-bosqiç): saytdagi "Telegram'ni ulaş" havolasi — /start emp_<kod>. Mijozlar menyusiga aloqasi yöq
  if (text.startsWith(`/start ${STAFF_START_PREFIX}`)) {
    await sendText(chatId, await linkByCode(text.slice(`/start ${STAFF_START_PREFIX}`.length).trim(), chatId, msg.from || {}), { remove_keyboard: true })
    return
  }

  if (msg.contact) return linkContact(chatId, msg)

  if (text === BTN_MANAGER || text === '/menejer') {
    const m = await managerUsername()
    await sendText(chatId, m ? `Savollar bo'yiça menejerimizga yozing: @${esc(m)}` : 'Savollar bo\'yiça menejerimiz tez orada bog\'lanadi.', await managerInlineKeyboard())
    return
  }

  const { data: links } = await db.from('client_bot_links').select('client_id').eq('chat_id', chatId)
  const clientIds = (links || []).map((l) => l.client_id)

  if (text === '/stop') {
    await db.from('client_bot_links').delete().eq('chat_id', chatId)
    await unlinkChat(chatId)
    await sendText(chatId, 'Bog\'laniş uzildi. Endi xabar kelmaydi.\nQayta ulaniş uçun /start bosing.', { remove_keyboard: true })
    return
  }

  if (!clientIds.length) {
    await sendText(
      chatId,
      `👋 Assalomu alaykum! <b>${esc(await companyName())}</b> botiga xuş kelibsiz.\n\n` +
        'Buyurtmangiz qaysi jarayonda ekanini ko\'riş uçun pastdagi <b>«📱 Raqamni yuboriş»</b> tugmasini bosing. ' +
        'Buyurtma bergan telefon raqamingiz bo\'yiça buyurtmalaringizni topamiz.',
      CONTACT_KEYBOARD
    )
    return
  }

  if (text === BTN_ORDERS || text === '/buyurtmalar' || text === '/orders') return sendOrders(chatId, clientIds)

  // /start yoki boşqa matn — menyu
  await sendText(chatId, 'Buyurtmalaringiz holatini ko\'riş uçun <b>«📦 Buyurtmalarim»</b> tugmasini bosing.\nHolat o\'zgarganda o\'zimiz xabar beramiz.', MENU_KEYBOARD)
}

/** Joriy kompaniya nomi (salomlashuv uchun) */
async function companyName(): Promise<string> {
  const id = requestCompanyId()
  if (!id) return 'Kompaniya'
  const { data } = await systemClient().from('companies').select('name').eq('id', id).maybeSingle()
  return (data as { name?: string } | null)?.name?.trim() || 'Kompaniya'
}

async function linkContact(chatId: number, msg: any) {
  const contact = msg.contact
  // Faqat o'z raqami: boşqa odamning kontaktini yuborib, uning buyurtmalarini ko'rib bo'lmaydi
  if (!contact?.user_id || contact.user_id !== msg.from?.id) {
    await sendText(chatId, 'Iltimos, <b>o\'z raqamingizni</b> pastdagi tugma orqali yuboring.', CONTACT_KEYBOARD)
    return
  }
  const matches = await findClientsByPhone(contact.phone_number || '')
  if (!matches.length) {
    const m = await managerUsername()
    await sendText(
      chatId,
      `Afsuski, ${esc(formatUzPhone(contact.phone_number || '') || contact.phone_number)} raqami bizning mijozlar ro'yxatida topilmadi.\n\n` +
        `Buyurtma boşqa raqamdan berilgan bo'lsa — menejerimizga yozing${m ? `: @${esc(m)}` : ''}. ` +
        'U raqamingizni qo\'şib qo\'yadi, keyin /start bosing.',
      await managerInlineKeyboard()
    )
    return
  }
  const db = serviceClient()
  const from = msg.from || {}
  const { error } = await db.from('client_bot_links').upsert(
    matches.map((c) => ({
      chat_id: chatId,
      client_id: c.id,
      tg_user_id: from.id ?? null,
      tg_username: from.username ?? null,
      tg_name: [from.first_name, from.last_name].filter(Boolean).join(' ') || null,
      phone: contact.phone_number,
    }))
  )
  if (error) {
    console.error('client_bot_links:', error.message)
    await sendText(chatId, 'Xatolik yuz berdi, birozdan so\'ng qayta urinib ko\'ring.')
    return
  }
  await sendText(
    chatId,
    `✅ Tayyor, <b>${esc(matches[0].label)}</b>! Raqamingiz ulandi.\n\nEndi buyurtmangizning har bir bosqiçi haqida xabar olasiz.`,
    MENU_KEYBOARD
  )
  await sendOrders(chatId, matches.map((m) => m.id))
}

async function sendOrders(chatId: number, clientIds: string[]) {
  const db = serviceClient()
  const since = new Date(Date.now() - RECENT_DAYS * 86400_000).toISOString()
  const { data, error } = await db
    .from('orders')
    .select(CLIENT_ORDER_SELECT)
    .in('client_id', clientIds)
    .neq('stage', 'cancelled')
    .or(`stage.neq.delivered,updated_at.gte.${since}`)
    .order('created_at', { ascending: false })
    .limit(MAX_ORDERS)
  if (error) {
    console.error('client-bot orders:', error.message)
    await sendText(chatId, 'Xatolik yuz berdi, birozdan so\'ng qayta urinib ko\'ring.', MENU_KEYBOARD)
    return
  }
  const orders = (data || []) as unknown as ClientOrder[]
  if (!orders.length) {
    await sendText(chatId, 'Hozirça faol buyurtmangiz yo\'q.', MENU_KEYBOARD)
    return
  }
  // Har bir buyurtma — alohida xabar (Telegram 4096 belgi çegarasi va o'qişga qulay)
  for (const o of orders.reverse()) await sendText(chatId, orderCardHtml(o, esc), MENU_KEYBOARD)

  // Ko'rsatilgan holat — keyingi bildiriş shundan farq qilsagina yuboriladi
  await db.from('client_bot_order_state').upsert(
    orders.filter((o) => o.stage !== 'delivered').map((o) => ({ order_id: o.id, status_key: statusKey(o), updated_at: new Date().toISOString() }))
  )
}
