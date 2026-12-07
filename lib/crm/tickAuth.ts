import 'server-only'
import { timingSafeEqual } from 'node:crypto'
import { serviceClient } from '@/lib/storage/access'

/**
 * pg_cron çaqiruvlari kaliti (/api/crm/tick, /api/crm/ig-followup): (1) Vercel'dagi CRM_TICK_SECRET yoki
 * (2) Supabase Vault'dagi `crm_tick_secret` — uni bazaning özi yaratadi (migratsiya 20261214), hech kim körmaydi va qölda
 * kiritmaydi; pg_cron o'sha qiymatni yuboradi. Tekşiruv — `crm_tick_secret_matches()` (faqat service_role)
 */
export async function cronAuthorized(authorization: string | null): Promise<boolean> {
  const got = (authorization || '').replace(/^Bearer\s+/i, '').trim()
  if (got.length < 20) return false
  const secret = process.env.CRM_TICK_SECRET?.trim()
  if (secret) {
    const a = Buffer.from(got), b = Buffer.from(secret)
    if (a.length === b.length && timingSafeEqual(a, b)) return true
  }
  const { data, error } = await serviceClient().rpc('crm_tick_secret_matches', { p: got })
  if (error) console.error('crm tick secret:', error.message)
  return data === true
}
