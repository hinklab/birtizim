import 'server-only'
import { integrationConfig } from '@/lib/company/integrations'

// "Moi zvonki" (moizvonki.ru) API — 2026-12-12. Hujjat: https://www.moizvonki.ru/guide/api/
// Har so'rov: POST https://<domen>.moizvonki.ru/api/v1, JSON { user_name, api_key, action, ...parametrlar }.
// Kalit kompaniya sozlamasida (Sozlamalar → Tashqi ulanishlar), brauzerga chiqmaydi.

export type MzCreds = { domain: string; user: string; apiKey: string }

/** Moi zvonki'dagi qo'ng'iroq (calls.list va call.finish webhook'ida bir xil maydonlar) */
export interface MzCall {
  db_call_id: number
  direction: number // 0 — kiruvchi, 1 — chiquvchi
  client_number?: string
  client_name?: string
  start_time: number // UTC, soniya
  answer_time?: number
  end_time?: number
  duration?: number
  answered?: number
  recording?: string
  user_account?: string
  user_id?: number
  src_number?: string
}

export async function moizvonkiCreds(companyId?: string | null): Promise<MzCreds | null> {
  const c = await integrationConfig(companyId)
  if (!c.moizvonki_domain || !c.moizvonki_user || !c.moizvonki_api_key) return null
  return { domain: c.moizvonki_domain, user: c.moizvonki_user, apiKey: c.moizvonki_api_key }
}

export class MzError extends Error {
  constructor(message: string, public status: number) { super(message) }
}

export async function mzCall<T = any>(cr: MzCreds, action: string, params: Record<string, unknown> = {}): Promise<T> {
  const res = await fetch(`https://${cr.domain}.moizvonki.ru/api/v1`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ user_name: cr.user, api_key: cr.apiKey, action, ...params }),
    cache: 'no-store',
    signal: AbortSignal.timeout(20_000),
  }).catch((e) => { throw new MzError(`Moi zvonki'ga ulanib bölmadi: ${e?.message || e}`, 502) })
  const text = await res.text()
  let json: any = null
  try { json = text ? JSON.parse(text) : null } catch { /* matn javob */ }
  if (!res.ok) {
    const msg = (json && (json.error || json.message)) || text.slice(0, 200) || `HTTP ${res.status}`
    throw new MzError(`Moi zvonki: ${msg}`, res.status)
  }
  return json as T
}

/** calls.list: from_date (UTC soniya) dan boshlab, sahifalab (100 tadan). supervised=1 — hamma xodimlar qo'ng'iroqlari */
export async function mzListCalls(cr: MzCreds, fromDate: number, opts: { toDate?: number; maxPages?: number } = {}): Promise<MzCall[]> {
  const out: MzCall[] = []
  let offset: number | undefined
  for (let page = 0; page < (opts.maxPages ?? 20); page++) {
    const r = await mzCall<{ results?: MzCall[]; results_next_offset?: number }>(cr, 'calls.list', {
      from_date: fromDate, ...(opts.toDate ? { to_date: opts.toDate } : {}), supervised: 1, max_results: 100,
      ...(offset ? { from_offset: offset } : {}),
    })
    const rows = r?.results || []
    out.push(...rows)
    if (!r?.results_next_offset || rows.length < 100) break
    offset = r.results_next_offset
  }
  return out
}
