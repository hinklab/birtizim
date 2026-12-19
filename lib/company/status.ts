// Kompaniya to'xtatilganmi (companies.status = 'paused') — middleware (Edge) har so'rovda tekshiradi (2026-12-10).
// Bazaga har safar bormaslik uchun 30 soniya eslab qolinadi: to'xtatish/qayta yoqish ko'pi bilan shuncha kechikib kuchga kiradi.
// Node modullarisiz (Edge). Bazaga — Supabase REST, tizim kaliti bilan (faqat serverda; brauzerga chiqmaydi).
//
// Tezlik (Tizim 10, 2026-12-19): eslab qolingan qiymat eskirgan bo'lsa, o'qish so'rovi (GET) uni kutmaydi — eski qiymat
// darhol ishlatiladi, yangisi orqa fonda olinadi. Diagnostikada bu tekshiruv so'rovlarga 0,3–2,2 s qo'shardi (Edge → baza).
// Yozish so'rovlari (POST va boshqalar) va birinchi so'rov (qiymat hali yo'q) — avvalgidek kutadi.

import { BIRTIZIM_COMPANY_ID } from '@/lib/company/tenant'

const TTL_MS = 30_000
/** Bundan eski qiymatga ishonilmaydi — o'qish so'rovi ham kutadi */
const STALE_MAX_MS = 6 * 3600_000
const cache = new Map<string, { paused: boolean; at: number }>()
const inflight = new Map<string, Promise<boolean | null>>()

export function forgetCompanyStatus(companyId: string) {
  cache.delete(companyId)
}

/** Bazadan o'qiydi va eslab qoladi; bo'lmasa — null. Bir vaqtda bitta so'rov (qolganlari shuni kutadi) */
function refresh(companyId: string): Promise<boolean | null> {
  const running = inflight.get(companyId)
  if (running) return running
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !key) return Promise.resolve(null)
  const p = (async () => {
    try {
      const r = await fetch(`${url}/rest/v1/companies?id=eq.${encodeURIComponent(companyId)}&select=status`, {
        headers: { apikey: key, Authorization: `Bearer ${key}` }, cache: 'no-store',
      })
      if (!r.ok) return null
      const rows = (await r.json()) as { status?: string }[]
      const paused = rows[0]?.status === 'paused'
      cache.set(companyId, { paused, at: Date.now() })
      return paused
    } catch {
      return null
    } finally {
      inflight.delete(companyId)
    }
  })()
  inflight.set(companyId, p)
  return p
}

type Opts = {
  /** Yozish so'rovi: eskirgan qiymat ishlatilmaydi — yangisi kutiladi */
  strict?: boolean
  /** Orqa fondagi ishni javobdan keyin ham tugatish (middleware: event.waitUntil). Berilmasa — har doim kutadi */
  defer?: (p: Promise<unknown>) => void
}

/** true — kompaniya to'xtatilgan. birtizim hech qachon. Bazaga ulanib bo'lmasa — oxirgi ma'lum qiymat, u ham yo'q bo'lsa false (ish to'xtab qolmasin) */
export async function companyPaused(companyId: string, opts: Opts = {}): Promise<boolean> {
  if (companyId === BIRTIZIM_COMPANY_ID) return false
  const hit = cache.get(companyId)
  const age = hit ? Date.now() - hit.at : Infinity
  if (hit && age < TTL_MS) return hit.paused
  if (hit && !opts.strict && opts.defer && age < STALE_MAX_MS) {
    opts.defer(refresh(companyId))
    return hit.paused
  }
  return (await refresh(companyId)) ?? hit?.paused ?? false
}
