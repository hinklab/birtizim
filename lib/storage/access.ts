import { createHmac } from 'node:crypto'
import { AsyncLocalStorage } from 'node:async_hooks'
import { headers, type UnsafeUnwrappedHeaders } from 'next/headers'
import { createClient as createAdminClient, type SupabaseClient } from '@supabase/supabase-js'
import { createClient } from '@/lib/supabase/server'
import { COMPANY_HEADER } from '@/lib/company/tenant'
import { markStep } from '@/lib/perf/serverTiming'

// 'chat' — dizayn chatidagi ilova (2026-12-02): muqova/bosma hisob-kitoblariga kirmaydi
export const FILE_KINDS = ['pdf', 'cover', 'approval', 'photo', 'design', 'other', 'preview', 'chat'] as const
export type FileKind = (typeof FILE_KINDS)[number]

export type FileActor = {
  userId: string
  /** employees.id (agar xodim yozuvi bo'lsa) */
  employeeId: string | null
  email: string | null
  role: string | null
  /** admin/manager — fayllarni o'chira oladi */
  canDelete: boolean
}

let adminClient: SupabaseClient | null = null

/**
 * Tizim klienti (service_role): RLS ni va kompaniyalar ajratilishini CHETLAB O'TADI.
 * Faqat: Supabase Auth boshqaruvi (xodim hisobi, parol), foydalanuvchisiz tizim vazifalari (cron, webhook)
 * va kirgan foydalanuvchining o'z xodim yozuvini topish. Boshqa hamma joyda — serviceClient().
 */
export function systemClient() {
  if (adminClient) return adminClient
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!key) throw new Error('SUPABASE_SERVICE_ROLE_KEY sozlanmagan')
  adminClient = createAdminClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, key, {
    auth: { autoRefreshToken: false, persistSession: false },
    global: { fetch: noStoreFetch },
  })
  return adminClient
}

// Tizim vazifasi (cron) bir kompaniya nomidan ishlayotganda — o'sha kompaniya (runAsCompany)
const companyScope = new AsyncLocalStorage<string>()

/** fn ichidagi serviceClient() — shu kompaniya ma'lumoti bilan (foydalanuvchisiz vazifalar: cron) */
export function runAsCompany<T>(companyId: string, fn: () => Promise<T>): Promise<T> {
  return companyScope.run(companyId, fn)
}

/** So'rov qaysi kompaniyadan — runAsCompany yoki middleware tekshirilgan foydalanuvchidan qo'ygan sarlavha (yo'q — null) */
export function requestCompanyId(): string | null {
  const scoped = companyScope.getStore()
  if (scoped) return scoped
  try {
    // Next 15: headers() — Promise, lekin bu funksiya sinxron va yuzlab joyda (serviceClient) ishlatiladi.
    // Next 15 sinxron o'qishni vaqtincha qo'llaydi (UnsafeUnwrappedHeaders); Next 16 dan oldin async qilinadi (Tizim 9)
    const v = (headers() as unknown as UnsafeUnwrappedHeaders).get(COMPANY_HEADER)
    return v && UUID_RE.test(v) ? v : null
  } catch {
    return null
  }
}

// ── Kompaniya klienti: bazaga tenant_server roli bilan, tokenida company_id. Baza (RLS) faqat shu kompaniya
//    qatorlarini beradi va yangi qatorga company_id ni o'zi qo'yadi (supabase/migrations/20261230_company_isolation.sql).
//    Token loyihaning HS256 kaliti (SUPABASE_JWT_SECRET) bilan imzolanadi; kalit sozlanmagan bo'lsa — eski yo'l (systemClient).
const TENANT_TTL_S = 3600
const tenantClients = new Map<string, { client: SupabaseClient; until: number }>()
const b64url = (v: string | Buffer) => Buffer.from(v).toString('base64url')

function tenantToken(companyId: string, secret: string, now: number): string {
  const head = b64url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }))
  const body = b64url(JSON.stringify({ iss: 'supabase', role: 'tenant_server', company_id: companyId, iat: now, exp: now + TENANT_TTL_S }))
  const sig = createHmac('sha256', secret).update(`${head}.${body}`).digest('base64url')
  return `${head}.${body}.${sig}`
}

function tenantClient(companyId: string, secret: string): SupabaseClient {
  const now = Math.floor(Date.now() / 1000)
  const hit = tenantClients.get(companyId)
  // Token tugashiga 5 daqiqa qolganda yangisi
  if (hit && hit.until - 300 > now) return hit.client
  const client = createAdminClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    auth: { autoRefreshToken: false, persistSession: false },
    global: { fetch: noStoreFetch, headers: { Authorization: `Bearer ${tenantToken(companyId, secret, now)}` } },
  })
  tenantClients.set(companyId, { client, until: now + TENANT_TTL_S })
  return client
}

/**
 * Server klienti: shu so'rov kompaniyasining ma'lumoti bilan ishlaydi (boshqa kompaniyanikini ko'rmaydi).
 * Foydalanuvchisiz so'rov (cron, webhook) yoki kalit sozlanmagan bo'lsa — tizim klienti (birtizim ma'lumoti bilan).
 */
export function serviceClient() {
  const secret = process.env.SUPABASE_JWT_SECRET
  const company = secret ? requestCompanyId() : null
  return company ? tenantClient(company, secret!) : systemClient()
}

/**
 * Bazaga so'rovlar Next.js ma'lumot keshiga HECH QACHON tushmaydi. Next serverda fetch'ni keshlaydi va
 * sahifa eski ma'lumot bilan tayyorlanib qolardi: Mijozlar sahifasi bir ochilishda 2 ta, boshqasida 5 ta
 * donalik mijoz ko'rsatardi, Reytingda kechagi ballar chiqardi.
 */
export const noStoreFetch: typeof fetch = (input, init) => {
  // Server vaqti o'lchovi: bazaga so'rovlarning umumiy vaqti va soni (lib/perf/serverTiming.ts — db, dbn)
  const s = Date.now()
  return fetch(input, { ...init, cache: 'no-store' }).finally(() => { markStep('db', Date.now() - s); markStep('dbn', 1) })
}

// Tekshirilgan token → xodim. Har bir API so'rovida Supabase Auth'ga borish (~0.4 s) o'rniga
// bir marta tekshirilgan token natijasi qisqa muddat xotirada saqlanadi.
const ACTOR_TTL_MS = 60_000
const actorCache = new Map<string, { actor: FileActor; until: number }>()

/** JWT ichidan sub va exp ni o'qiydi (IMZO TEKSHIRILMAYDI — faqat tezlashtirish uchun, natija keyin tekshiriladi) */
export function peekJwt(token: string): { sub?: string; exp?: number } {
  try {
    const part = token.split('.')[1]
    return JSON.parse(Buffer.from(part.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8'))
  } catch {
    return {}
  }
}

/**
 * So'rov egasini aniqlaydi: tizimga kirgan va faol xodim (employees.auth_user_id)
 * yoki app_metadata.role = 'admin' bo'lishi kerak. Aks holda null.
 *
 * Tezlik: token Supabase Auth orqali tekshiriladi (getUser) va xodim yozuvi PARALLEL olinadi;
 * natija shu token uchun 60 soniya (yoki token muddati tugaguncha) xotirada saqlanadi.
 */
export async function getFileActor(): Promise<FileActor | null> {
  const supabase = await createClient()
  // Cookie'dagi sessiya (tarmoqsiz o'qiladi; muddati o'tgan bo'lsa kutubxona yangilaydi)
  const {
    data: { session },
  } = await supabase.auth.getSession()
  const token = session?.access_token
  if (!token) return null

  const now = Date.now()
  const hit = actorCache.get(token)
  if (hit && hit.until > now) return hit.actor

  const peek = peekJwt(token)
  // O'z xodim yozuvi — auth id bo'yicha (kompaniya shundan keyin aniqlanadi)
  const empQuery = (uid: string) =>
    systemClient().from('employees').select('id, role, is_active, auth_user_id').eq('auth_user_id', uid).maybeSingle()

  const authStart = Date.now()
  // Token imzosi serverning özida tekshiriladi (getClaims): loyiha kalitlari ES256, oçiq kalit (JWKS) bir marta olinib
  // xotirada turadi. Oldin har safar Supabase Auth'ga borilardi (getUser) — 0,5 s, Supabase sekinlaşganda 1,4–2,6 s
  // (19.12 diagnostika: actor). Muddati ötgan yoki soxta token — rad etiladi. Kalit topilmasa kutubxona özi getUser'ga qaytadi
  const [claimsRes, empGuess] = await Promise.all([
    supabase.auth.getClaims(token).catch(() => ({ data: null })),
    peek.sub ? empQuery(peek.sub) : Promise.resolve({ data: null }),
  ])
  markStep('actor', Date.now() - authStart)
  const claims = (claimsRes?.data?.claims ?? null) as { sub?: string; email?: string; app_metadata?: Record<string, unknown> } | null
  if (!claims?.sub) return null
  const user = { id: claims.sub, email: claims.email ?? null, app_metadata: claims.app_metadata ?? {} }

  // Taxminiy sub tekshirilgan foydalanuvchiga mos kelmasa — qayta olamiz
  let emp = empGuess.data as { id: string; role: string | null; is_active: boolean | null; auth_user_id: string } | null
  if (emp?.auth_user_id !== user.id) emp = (await empQuery(user.id)).data as typeof emp

  const isAppAdmin = user.app_metadata?.role === 'admin'
  if (!isAppAdmin && (!emp || emp.is_active === false)) return null

  const role = (emp?.role as string | undefined) ?? (isAppAdmin ? 'admin' : null)
  const actor: FileActor = {
    userId: user.id,
    employeeId: (emp?.id as string | undefined) ?? null,
    email: user.email ?? null,
    role,
    canDelete: isAppAdmin || role === 'admin' || role === 'manager',
  }

  if (actorCache.size > 500) {
    actorCache.forEach((v, k) => { if (v.until <= now) actorCache.delete(k) })
    if (actorCache.size > 500) actorCache.clear()
  }
  const expMs = peek.exp ? peek.exp * 1000 : now + ACTOR_TTL_MS
  actorCache.set(token, { actor, until: Math.min(now + ACTOR_TTL_MS, expMs) })
  return actor
}

export async function orderExists(orderId: string) {
  const { data } = await serviceClient().from('orders').select('id').eq('id', orderId).maybeSingle()
  return Boolean(data)
}

export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
