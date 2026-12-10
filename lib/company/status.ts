// Kompaniya to'xtatilganmi (companies.status = 'paused') — middleware (Edge) har so'rovda tekshiradi (2026-12-10).
// Bazaga har safar bormaslik uchun 30 soniya eslab qolinadi: to'xtatish/qayta yoqish ko'pi bilan shuncha kechikib kuchga kiradi.
// Node modullarisiz (Edge). Bazaga — Supabase REST, tizim kaliti bilan (faqat serverda; brauzerga chiqmaydi).

import { BIRTIZIM_COMPANY_ID } from '@/lib/company/tenant'

const TTL_MS = 30_000
const cache = new Map<string, { paused: boolean; at: number }>()

export function forgetCompanyStatus(companyId: string) {
  cache.delete(companyId)
}

/** true — kompaniya to'xtatilgan. birtizim hech qachon. Bazaga ulanib bo'lmasa — false (ish to'xtab qolmasin) */
export async function companyPaused(companyId: string): Promise<boolean> {
  if (companyId === BIRTIZIM_COMPANY_ID) return false
  const hit = cache.get(companyId)
  if (hit && Date.now() - hit.at < TTL_MS) return hit.paused
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !key) return false
  try {
    const r = await fetch(`${url}/rest/v1/companies?id=eq.${encodeURIComponent(companyId)}&select=status`, {
      headers: { apikey: key, Authorization: `Bearer ${key}` }, cache: 'no-store',
    })
    if (!r.ok) return hit?.paused ?? false
    const rows = (await r.json()) as { status?: string }[]
    const paused = rows[0]?.status === 'paused'
    cache.set(companyId, { paused, at: Date.now() })
    return paused
  } catch {
    return hit?.paused ?? false
  }
}
