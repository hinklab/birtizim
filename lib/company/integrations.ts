import 'server-only'
import { randomBytes, timingSafeEqual } from 'node:crypto'
import { systemClient } from '@/lib/storage/access'
import { BIRTIZIM_COMPANY_ID } from '@/lib/company/tenant'

// Tashqi ulanishlar (foydalanuvchisiz so'rovlar: lid ko'prigi, ManyChat, Telegram bot, cron) — qaysi kompaniyaniki.
//
// Har kompaniyaning o'z kalitlari: crm_settings, kalit 'integrations' → { ingest, ingest_uv, manychat } (admin Sozlamalarda
// yaratadi — app/api/company/integrations). Kelgan kalit qaysi kompaniyanikiga mos kelsa — so'rov o'sha kompaniya nomidan
// ishlaydi (runAsCompany). Eski kalitlar (Vercel o'zgaruvchilari: LEADS_INGEST_SECRET ...) — INTEGRATIONS_COMPANY
// kompaniyasiniki (kod; bo'lmasa birtizim).

export const INTEGRATION_KINDS = ['ingest', 'ingest_uv', 'manychat'] as const
export type IntegrationKind = (typeof INTEGRATION_KINDS)[number]
export type IntegrationKeys = Partial<Record<IntegrationKind, string>>

const ENV_SECRET: Record<IntegrationKind, string | undefined> = {
  ingest: process.env.LEADS_INGEST_SECRET,
  ingest_uv: process.env.LEADS_INGEST_SECRET_UV,
  manychat: process.env.MANYCHAT_BOT_SECRET,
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
export async function defaultIntegrationCompany(): Promise<string> {
  return (await companyIdBySlug(process.env.INTEGRATIONS_COMPANY)) || BIRTIZIM_COMPANY_ID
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
