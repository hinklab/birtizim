import { NextResponse, type NextRequest } from 'next/server'
import { getFileActor, requestCompanyId, serviceClient, systemClient } from '@/lib/storage/access'
import {
  INTEGRATION_KINDS, companyServices, forgetIntegrationConfig, newIntegrationKey,
  type IntegrationConfig, type IntegrationKind,
} from '@/lib/company/integrations'
import { botCallWith } from '@/lib/clientBot/telegram'

export const dynamic = 'force-dynamic'

// Kompaniyaning tashqi ulanishlari — faqat admin:
//  kiruvchi kalitlar (lid ko'prigi, UV lid ko'prigi, ManyChat) — tizim yaratadi, bir marta to'liq ko'rsatiladi;
//  xizmatlar (Telegram bot, menejer, ManyChat API, AI bot) — admin qo'yadi. Maxfiylari qaytib faqat oxirgi 4 belgi bo'lib chiqadi.

const isAdmin = (role: unknown) => String(role || '').toLowerCase() === 'admin'
const tail = (v?: string | null) => (v ? `…${v.slice(-4)}` : null)

/** Admin qo'yadigan oddiy maydonlar va tekshiruvi (bo'sh qiymat — o'chirish) */
const FIELDS = {
  tg_manager: { secret: false, check: (v: string) => /^@?[A-Za-z][A-Za-z0-9_]{3,31}$/.test(v) || "Telegram username: harf, raqam, _ (5–32 belgi)", norm: (v: string) => v.replace(/^@/, '') },
  manychat_api_key: { secret: true, check: (v: string) => /^\S{10,300}$/.test(v) || 'ManyChat API kaliti notöğri', norm: (v: string) => v },
  manychat_page: { secret: false, check: (v: string) => /^fb\d{5,}$/.test(v) || "Sahifa id'si: fb va raqamlar (ManyChat manzilida körinadi)", norm: (v: string) => v },
  ai_bot_url: { secret: false, check: (v: string) => /^https:\/\/[^\s]+$/.test(v) || 'Manzil https:// bilan boşlanişi kerak', norm: (v: string) => v.replace(/\/+$/, '') },
  ai_bot_secret: { secret: true, check: (v: string) => /^\S{8,300}$/.test(v) || 'Kalit kamida 8 belgi', norm: (v: string) => v },
  elevenlabs_api_key: { secret: true, check: (v: string) => /^\S{20,300}$/.test(v) || 'ElevenLabs API kaliti notöğri', norm: (v: string) => v },
  meta_page_id: { secret: false, check: (v: string) => /^\d{5,25}$/.test(v) || "Sahifa id'si — faqat raqamlar (Facebook sahifa → About → Page ID)", norm: (v: string) => v },
  meta_page_token: { secret: true, check: (v: string) => /^[A-Za-z0-9_-]{40,1000}$/.test(v) || 'Sahifa tokeni notöğri (EAA… bilan boşlanadigan uzun kalit)', norm: (v: string) => v },
  moizvonki_domain: { secret: false, check: (v: string) => /^(https?:\/\/)?[a-z0-9-]{2,63}(\.moizvonki\.ru)?\/?$/i.test(v) || 'Kabinet manzili: <nom>.moizvonki.ru', norm: (v: string) => v.replace(/^https?:\/\//i, '').replace(/\.moizvonki\.ru\/?$/i, '').replace(/\/$/, '').toLowerCase() },
  moizvonki_user: { secret: false, check: (v: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v) || 'Moi zvonki kabinetiga kiriladigan email', norm: (v: string) => v.toLowerCase() },
  moizvonki_api_key: { secret: true, check: (v: string) => /^\S{8,300}$/.test(v) || 'API kaliti notöğri', norm: (v: string) => v },
  meta_app_secret: { secret: true, check: (v: string) => /^[a-f0-9]{32}$/i.test(v) || 'Ilova siri — 32 belgi (App settings → Basic → App secret)', norm: (v: string) => v.toLowerCase() },
} as const
type Field = keyof typeof FIELDS
const isField = (f: unknown): f is Field => typeof f === 'string' && f in FIELDS

async function load(): Promise<IntegrationConfig> {
  const { data } = await serviceClient().from('crm_settings').select('value').eq('key', 'integrations').maybeSingle()
  return ((data as { value?: IntegrationConfig } | null)?.value) || {}
}

async function save(c: IntegrationConfig, by: string | null) {
  const { error } = await serviceClient().from('crm_settings').upsert({ key: 'integrations', value: c, updated_at: new Date().toISOString(), updated_by: by })
  const id = requestCompanyId()
  if (id) forgetIntegrationConfig(id)
  return error?.message || null
}

/** Brauzerga: kalitlar yashirin, oddiy maydonlar to'liq; inherited — o'z sozlamasi yo'q, eski Vercel o'zgaruvchisi ishlayapti */
async function view(c: IntegrationConfig) {
  const s = await companyServices(requestCompanyId())
  return {
    keys: Object.fromEntries(INTEGRATION_KINDS.map((t) => [t, tail(c[t])])),
    services: {
      tg_bot: c.tg_bot_token ? { username: c.tg_bot_username || null } : null,
      tg_manager: c.tg_manager || null,
      manychat_api_key: tail(c.manychat_api_key),
      manychat_page: c.manychat_page || null,
      ai_bot_url: c.ai_bot_url || null,
      ai_bot_secret: tail(c.ai_bot_secret),
      elevenlabs_api_key: tail(c.elevenlabs_api_key),
      meta_page_id: c.meta_page_id || null,
      meta_page_token: tail(c.meta_page_token),
      meta_app_secret: tail(c.meta_app_secret),
      moizvonki_domain: c.moizvonki_domain || null,
      moizvonki_user: c.moizvonki_user || null,
      moizvonki_api_key: tail(c.moizvonki_api_key),
    },
    inherited: {
      tg_bot: !c.tg_bot_token && Boolean(s.botToken),
      tg_manager: !c.tg_manager && Boolean(s.manager),
      manychat_api_key: !c.manychat_api_key && Boolean(s.manychatApiKey),
      manychat_page: !c.manychat_page && Boolean(s.manychatPage),
      ai_bot_url: !c.ai_bot_url && Boolean(s.aiBotUrl),
      ai_bot_secret: !c.ai_bot_secret && Boolean(s.aiBotSecret),
      elevenlabs_api_key: !c.elevenlabs_api_key && Boolean(s.elevenlabsKey),
      meta_page_id: false, meta_page_token: false, meta_app_secret: false,
      moizvonki_domain: false, moizvonki_user: false, moizvonki_api_key: false,
    },
  }
}

export async function GET() {
  const actor = await getFileActor()
  if (!actor || !isAdmin(actor.role)) return NextResponse.json({ error: 'Faqat admin' }, { status: 403 })
  return NextResponse.json(await view(await load()))
}

/**
 * POST:
 *  { kind, action: 'create' | 'remove' }   — kiruvchi kalit (create: { key } to'liq, faqat shu safar)
 *  { action: 'set', field, value }          — xizmat maydoni (bo'sh — o'chirish)
 *  { action: 'bot_connect', token }         — Telegram botni tekshirib, webhook'ni shu saytga ulaydi
 *  { action: 'bot_disconnect' }             — webhook'ni uzadi, tokenni o'chiradi
 */
export async function POST(req: NextRequest) {
  const actor = await getFileActor()
  if (!actor || !isAdmin(actor.role)) return NextResponse.json({ error: 'Faqat admin' }, { status: 403 })
  const body = await req.json().catch(() => null)
  const action = String(body?.action || '')
  const c = await load()
  const bad = (error: string, status = 400) => NextResponse.json({ error }, { status })
  let key: string | null = null

  if (action === 'create' || action === 'remove') {
    const kind = String(body?.kind || '') as IntegrationKind
    if (!INTEGRATION_KINDS.includes(kind)) return bad('Ulaniş turi notöğri')
    if (action === 'remove') delete c[kind]
    else { key = newIntegrationKey(); c[kind] = key }
  } else if (action === 'set') {
    const field = body?.field
    if (!isField(field)) return bad('Maydon notöğri')
    const value = String(body?.value ?? '').trim()
    if (!value) delete c[field]
    else {
      const ok = FIELDS[field].check(value)
      if (ok !== true) return bad(ok)
      c[field] = FIELDS[field].norm(value)
    }
  } else if (action === 'bot_connect') {
    const token = String(body?.token || '').trim()
    if (!/^\d{5,}:[A-Za-z0-9_-]{30,}$/.test(token)) return bad("Token notöğri. U @BotFather'da «123456:ABC…» körinişida beriladi")
    const me = await botCallWith(token, 'getMe', {})
    if (!me?.ok) return bad("Telegram bu tokenni qabul qilmadi. @BotFather'dan qayta nusxalang")
    // Bitta bot — bitta kompaniya: boşqa kompaniya ulagan bot qabul qilinmaydi
    const botId = token.split(':')[0]
    const { data: others } = await systemClient().from('crm_settings').select('company_id, value').eq('key', 'integrations')
    const mine = requestCompanyId()
    if ((others || []).some((r: { company_id: string; value: IntegrationConfig | null }) => r.company_id !== mine && r.value?.tg_bot_token?.split(':')[0] === botId)) {
      return bad('Bu bot boşqa kompaniyaga ulangan')
    }
    const origin = req.nextUrl.origin
    if (!origin.startsWith('https://')) return bad('Bot faqat https manzilli saytda ulanadi (jonli sayt)')
    const secret = newIntegrationKey()
    const hook = await botCallWith(token, 'setWebhook', {
      url: `${origin}/api/client-bot/webhook`, secret_token: secret,
      allowed_updates: ['message', 'business_connection', 'business_message'],
    })
    if (!hook?.ok) return bad(`Telegram webhook'ni qabul qilmadi: ${hook?.description || 'aloqa yöq'}`, 502)
    await botCallWith(token, 'setMyCommands', {
      commands: [
        { command: 'start', description: 'Başlaş' },
        { command: 'buyurtmalar', description: 'Buyurtmalarim' },
        { command: 'menejer', description: 'Menejerga yoziş' },
        { command: 'stop', description: 'Xabarlarni töxtatiş' },
      ],
    })
    c.tg_bot_token = token
    c.tg_bot_username = String(me.result?.username || '') || undefined
    c.tg_webhook_secret = secret
  } else if (action === 'bot_disconnect') {
    if (c.tg_bot_token) await botCallWith(c.tg_bot_token, 'deleteWebhook', {})
    delete c.tg_bot_token; delete c.tg_bot_username; delete c.tg_webhook_secret
  } else {
    return bad('Amal notöğri')
  }

  const error = await save(c, actor.employeeId ?? null)
  if (error) return bad(error, 500)
  return NextResponse.json({ ...(await view(c)), key })
}
