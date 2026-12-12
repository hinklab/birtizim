import 'server-only'
import { randomBytes, timingSafeEqual } from 'node:crypto'
import { requestCompanyId, systemClient } from '@/lib/storage/access'
import { BIRTIZIM_COMPANY_ID } from '@/lib/company/tenant'

// Tashqi ulanishlar (foydalanuvchisiz so'rovlar: lid ko'prigi, ManyChat, Telegram bot, cron) — qaysi kompaniyaniki.
//
// Har kompaniyaning o'z ulanishlari: crm_settings, kalit 'integrations' (faqat server o'qiydi — xodimlarga yopiq):
//   kiruvchi kalitlar (tizim yaratadi): ingest, ingest_uv, manychat;
//   kompaniya xizmatlari (admin qo'yadi): Telegram bot, menejer, ManyChat API, AI bot — IntegrationConfig.
// Kelgan kalit qaysi kompaniyanikiga mos kelsa — so'rov o'sha kompaniya nomidan ishlaydi (runAsCompany).
// Eski kalitlar (Vercel o'zgaruvchilari: LEADS_INGEST_SECRET, CLIENT_BOT_TOKEN ...) — INTEGRATIONS_COMPANY kompaniyasiniki
// (kod; bo'lmasa birtizim) va faqat o'sha kompaniyada o'z sozlamasi bo'lmasa ishlatiladi.

/** moizvonki_hook — Moi zvonki qo'ng'iroq xabarlari manzilidagi kalit (tizim yaratadi, Sozlamalarda «Saytga ulash») */
export const INTEGRATION_KINDS = ['ingest', 'ingest_uv', 'manychat', 'meta_verify', 'moizvonki_hook'] as const
export type IntegrationKind = (typeof INTEGRATION_KINDS)[number]
export type IntegrationKeys = Partial<Record<IntegrationKind, string>>

/** Kompaniya xizmatlari (admin Sozlamalarda qo'yadi). Maxfiylari brauzerga faqat oxirgi 4 belgi bo'lib chiqadi */
export type IntegrationConfig = IntegrationKeys & {
  /** Telegram bot (mijozlar boti, Telegram Business, xodimlarga xabar) */
  tg_bot_token?: string
  tg_bot_username?: string
  /** Telegram webhook'ga qo'shib yuboradigan kalit — so'rov qaysi kompaniya botidan kelganini bildiradi */
  tg_webhook_secret?: string
  /** "Menejer" tugmasi ochadigan Telegram (username, @siz) */
  tg_manager?: string
  /** ManyChat API kaliti — CRM'dan Instagram'ga yozish */
  manychat_api_key?: string
  /** ManyChat sahifa id'si (masalan fb1234567890) — suhbat havolalari */
  manychat_page?: string
  /** AI bot: Instagram'ga avtomatik javob (ManyChat → sayt → AI bot /reply) va eslatma (/followup) */
  ai_bot_url?: string
  ai_bot_secret?: string
  /** ElevenLabs API kaliti — mijozning ovozli xabarini matnga aylantirish (Instagram, Telegram Business) */
  elevenlabs_api_key?: string
  /** Meta reklama formasi (Lead Ads, 2026-12-10): Facebook sahifa id'si, sahifa tokeni (lidni olish), ilova siri (imzo).
   *  Kiruvchi `meta_verify` — webhook ulanayotganda Meta yuboradigan Verify token */
  meta_page_id?: string
  meta_page_token?: string
  meta_app_secret?: string
  /** "Moi zvonki" (qo'ng'iroq yozuvlari, 2026-12-12): kabinet manzili (<nom>.moizvonki.ru), admin email'i va API kaliti */
  moizvonki_domain?: string
  moizvonki_user?: string
  moizvonki_api_key?: string
  /** Moi zvonki xodimi (email) → saytdagi xodim id'si (Sozlamalar → Moi zvonki → «Kim gaplashadi») */
  moizvonki_users?: Record<string, string>
  /** Umumiy raqamlar: raqam kaliti (oxirgi 9 raqam) → 'row:<jamoa qatori>' yoki xodim id (lib/telephony/lines.ts) */
  moizvonki_lines?: Record<string, string>
}

/** Kompaniyaning hozir ishlaydigan xizmatlari (o'z sozlamasi, bo'lmasa — standart kompaniyada eski Vercel o'zgaruvchilari) */
export type Services = {
  companyId: string
  botToken: string | null
  botUsername: string | null
  manager: string | null
  manychatApiKey: string | null
  manychatPage: string | null
  aiBotUrl: string | null
  aiBotSecret: string | null
  elevenlabsKey: string | null
}

const CACHE_MS = 30_000
const cfgCache = new Map<string, { at: number; v: IntegrationConfig }>()

/** Kompaniyaning ulanishlar yozuvi (30 s keshlanadi). companyId berilmasa — joriy so'rov kompaniyasi */
export async function integrationConfig(companyId?: string | null): Promise<IntegrationConfig> {
  const id = companyId || requestCompanyId() || (await defaultIntegrationCompany())
  const hit = cfgCache.get(id)
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.v
  const { data, error } = await systemClient().from('crm_settings').select('value').eq('company_id', id).eq('key', 'integrations').maybeSingle()
  if (error) console.error('integrations:', error.message)
  const v = ((data as { value?: IntegrationConfig } | null)?.value) || {}
  cfgCache.set(id, { at: Date.now(), v })
  return v
}

export function forgetIntegrationConfig(companyId: string) {
  cfgCache.delete(companyId)
}

const env = (name: string) => process.env[name]?.trim() || null

/** Joriy (yoki berilgan) kompaniyaning ishlaydigan xizmatlari */
export async function companyServices(companyId?: string | null): Promise<Services> {
  const id = companyId || requestCompanyId() || (await defaultIntegrationCompany())
  const c = await integrationConfig(id)
  // Eski Vercel o'zgaruvchilari — faqat standart kompaniyaga va faqat o'z sozlamasi bo'lmagan xizmatga
  const legacy = id === (await defaultIntegrationCompany())
  const pick = (own: string | undefined, envName: string) => own?.trim() || (legacy ? env(envName) : null)
  const botToken = pick(c.tg_bot_token, 'CLIENT_BOT_TOKEN')
  return {
    companyId: id,
    botToken,
    botUsername: c.tg_bot_token ? c.tg_bot_username || null : (legacy ? env('CLIENT_BOT_USERNAME')?.replace(/^@/, '') || null : null),
    manager: (pick(c.tg_manager, 'CLIENT_BOT_MANAGER') || '').replace(/^@/, '') || null,
    manychatApiKey: pick(c.manychat_api_key, 'MANYCHAT_API_KEY'),
    manychatPage: pick(c.manychat_page, 'NEXT_PUBLIC_MANYCHAT_PAGE'),
    aiBotUrl: pick(c.ai_bot_url, 'MANYCHAT_WORKER_URL'),
    aiBotSecret: pick(c.ai_bot_secret, 'MANYCHAT_BOT_SECRET'),
    elevenlabsKey: pick(c.elevenlabs_api_key, 'ELEVENLABS_API_KEY'),
  }
}

/** Telegram webhook kaliti qaysi kompaniya botiniki (mos kelmasa — null) */
export async function companyByBotSecret(got: string): Promise<string | null> {
  if (!got) return null
  const { data, error } = await systemClient().from('crm_settings').select('company_id, value').eq('key', 'integrations')
  if (error) { console.error('integrations:', error.message); return null }
  for (const row of (data || []) as { company_id: string; value: IntegrationConfig | null }[]) {
    if (same(got, row.value?.tg_webhook_secret)) return row.company_id
  }
  return null
}

const ENV_SECRET: Record<IntegrationKind, string | undefined> = {
  ingest: process.env.LEADS_INGEST_SECRET,
  ingest_uv: process.env.LEADS_INGEST_SECRET_UV,
  manychat: process.env.MANYCHAT_BOT_SECRET,
  meta_verify: undefined,
  moizvonki_hook: undefined,
}

function same(got: string, secret: string | undefined | null) {
  const s = (secret || '').trim()
  if (!s || !got) return false
  const a = Buffer.from(got), b = Buffer.from(s)
  return a.length === b.length && timingSafeEqual(a, b)
}

export const newIntegrationKey = () => randomBytes(24).toString('base64url')

/** Kod bo'yicha kompaniya (topilmasa — null) */
export async function companyIdBySlug(slug: string | undefined | null): Promise<string | null> {
  const s = (slug || '').trim().toLowerCase()
  if (!s) return null
  const { data } = await systemClient().from('companies').select('id').eq('slug', s).maybeSingle()
  return (data as { id: string } | null)?.id ?? null
}

/** Eski (Vercel o'zgaruvchisidagi) kalitlar va Telegram bot qaysi kompaniyaniki: INTEGRATIONS_COMPANY yoki birtizim */
let defaultCache: { at: number; id: string } | null = null
export async function defaultIntegrationCompany(): Promise<string> {
  if (!process.env.INTEGRATIONS_COMPANY?.trim()) return BIRTIZIM_COMPANY_ID
  if (defaultCache && Date.now() - defaultCache.at < 5 * 60_000) return defaultCache.id
  const id = (await companyIdBySlug(process.env.INTEGRATIONS_COMPANY)) || BIRTIZIM_COMPANY_ID
  defaultCache = { at: Date.now(), id }
  return id
}

/** Kelgan kalit qaysi kompaniyaniki (mos kelmasa — null) */
export async function companyBySecret(kind: IntegrationKind, got: string): Promise<string | null> {
  if (!got) return null
  if (same(got, ENV_SECRET[kind])) return defaultIntegrationCompany()
  const { data, error } = await systemClient().from('crm_settings').select('company_id, value').eq('key', 'integrations')
  if (error) { console.error('integrations:', error.message); return null }
  for (const row of (data || []) as { company_id: string; value: IntegrationKeys | null }[]) {
    if (same(got, row.value?.[kind])) return row.company_id
  }
  return null
}

/**
 * Telegram bot yangilanishi qaysi kompaniyaniki: xodim ulash kodi → xodimning kompaniyasi; Telegram Business ulanishi →
 * saqlangan ulanish yoki ulagan odamning Telegram'i bog'langan xodim; mijozlar boti → bog'langan mijoz. Topilmasa — standart.
 */
export async function companyOfTelegramUpdate(update: any, staffPrefix: string): Promise<string> {
  const db = systemClient()
  const one = async (table: string, col: string, val: unknown) => {
    if (val === undefined || val === null || val === '') return null
    const { data } = await db.from(table).select('company_id').eq(col, val).limit(1).maybeSingle()
    return (data as { company_id: string } | null)?.company_id ?? null
  }
  const bc = update?.business_connection
  const bm = update?.business_message
  if (bc) return (await one('tg_business_connections', 'id', bc.id)) || (await one('employee_telegram', 'chat_id', bc.user?.id)) || defaultIntegrationCompany()
  if (bm) return (await one('tg_business_connections', 'id', bm.business_connection_id)) || defaultIntegrationCompany()
  const msg = update?.message
  const text = String(msg?.text || '').trim()
  if (text.startsWith(`/start ${staffPrefix}`)) {
    const code = text.slice(`/start ${staffPrefix}`.length).trim()
    return (await one('employee_telegram', 'link_code', code)) || defaultIntegrationCompany()
  }
  return (await one('client_bot_links', 'chat_id', msg?.chat?.id)) || (await one('employee_telegram', 'chat_id', msg?.chat?.id)) || defaultIntegrationCompany()
}
