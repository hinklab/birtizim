import { NextResponse, type NextRequest } from 'next/server'
import { systemClient } from '@/lib/storage/access'
import { isPlatformAdmin } from '@/lib/company/companyServer'
import { BIRTIZIM_COMPANY_ID, COMPANY_SLUG_RE, companyLoginEmail } from '@/lib/company/tenant'
import { normalizeCompanyConfig } from '@/lib/company/config'
import { LOGIN_RE } from '@/lib/employees/server'

export const dynamic = 'force-dynamic'

// Bosh admin: kompaniyalar ro'yxati va yangi tizim yaratish. Kompaniyalar ustidan ishlaydi — tizim klienti bilan,
// shuning uchun har yozuvga company_id ANIQ qo'yiladi (standart qiymatga tayanilmaydi).

const bad = (error: string, status = 400) => NextResponse.json({ error }, { status })

/** GET → { companies: [{ id, slug, name, status, created_at, employees }] } */
export async function GET() {
  if (!(await isPlatformAdmin())) return bad('Faqat bosh admin', 403)
  const db = systemClient()
  const [{ data: companies, error }, { data: emps }] = await Promise.all([
    db.from('companies').select('id, slug, name, status, created_at').order('created_at'),
    db.from('employees').select('company_id').eq('is_active', true),
  ])
  if (error) return bad(error.message, 500)
  const count = new Map<string, number>()
  for (const e of (emps || []) as { company_id: string }[]) count.set(e.company_id, (count.get(e.company_id) || 0) + 1)
  return NextResponse.json({ companies: (companies || []).map((c) => ({ ...c, employees: count.get(c.id) || 0 })) })
}

/** Namuna kompaniyadan (birtizim) nusxalanadigan ma'lumotnomalar: lavozimlar, sabablar, KPI stavkalari, sozlamalar */
const SKIP = new Set(['id', 'company_id', 'created_at', 'updated_at', 'updated_by'])
async function cloneRows(table: string, to: string, keepId = false, keep: (r: Record<string, unknown>) => boolean = () => true) {
  const db = systemClient()
  const { data, error } = await db.from(table).select('*').eq('company_id', BIRTIZIM_COMPANY_ID)
  if (error) throw new Error(`${table}: ${error.message}`)
  const rows = ((data || []) as Record<string, unknown>[]).filter(keep).map((r) => {
    const out: Record<string, unknown> = { company_id: to }
    for (const [k, v] of Object.entries(r)) if (!SKIP.has(k) || (keepId && k === 'id')) out[k] = v
    return out
  })
  if (!rows.length) return
  const { error: insErr } = await db.from(table).insert(rows)
  if (insErr) throw new Error(`${table}: ${insErr.message}`)
}

// Yarim yaratilgan kompaniyani tozalash (xato bo'lsa)
const CREATED_TABLES = ['employees', 'crm_settings', 'agency_settings', 'kpi_rates', 'lead_reasons', 'employee_positions', 'order_counters']

/**
 * POST { name, slug, admin: { fullName, login, password }, config: { modulesOff, navOff, features } }
 * Kompaniya, uning sozlamasi, ma'lumotnomalari va admin hisobi yaratiladi. → { company: { id, slug }, login }
 */
export async function POST(req: NextRequest) {
  if (!(await isPlatformAdmin())) return bad('Faqat bosh admin', 403)
  const body = await req.json().catch(() => null)
  if (!body || typeof body !== 'object') return bad('JSON kerak')

  const name = String(body.name ?? '').trim().slice(0, 100)
  const slug = String(body.slug ?? '').trim().toLowerCase()
  const fullName = String(body.admin?.fullName ?? '').trim().slice(0, 100)
  const login = String(body.admin?.login ?? '').trim().toLowerCase()
  const password = String(body.admin?.password ?? '')
  if (name.length < 2) return bad('Kompaniya nomini yozing')
  if (!COMPANY_SLUG_RE.test(slug)) return bad("Kirish kodi: kiçik lotin harflari, raqam va '-', harf bilan boşlanadi (masalan: oltinbosma)")
  if (fullName.length < 2) return bad("Adminning ism-familiyasini yozing")
  if (!LOGIN_RE.test(login)) return bad("Admin logini: 3–32 belgi, kiçik lotin harflari, raqam, nuqta, '-' yoki '_'")
  if (password.length < 8) return bad("Parol kamida 8 belgi bölsin")
  const config = normalizeCompanyConfig(body.config)

  const db = systemClient()
  const { data: taken } = await db.from('companies').select('id').eq('slug', slug).maybeSingle()
  if (taken) return bad('Bu kirish kodi band — boşqasini tanlang', 409)

  const { data: company, error: cErr } = await db.from('companies').insert({ slug, name }).select('id, slug').single()
  if (cErr || !company) return bad(cErr?.message || 'Kompaniya yaratilmadi', 500)
  const companyId = (company as { id: string }).id
  let authUserId: string | null = null

  try {
    const { error: ocErr } = await db.from('order_counters').insert({ company_id: companyId, next_number: 1 })
    if (ocErr) throw new Error(`order_counters: ${ocErr.message}`)
    // Bosmaxona bo'lmagan kompaniyaga (kitob qo'shimchasi yo'q) "Peçatnik" lavozimi kerak emas.
    // KPI stavkalari va printer sonlari baribir nusxalanadi: qo'shimcha keyin yoqilsa ishlasin (sozlamada ko'rinmaydi)
    const books = config.features.includes('mes_books')
    await cloneRows('employee_positions', companyId, false, (r) => books || r.access_role !== 'printer')
    await cloneRows('lead_reasons', companyId)
    await cloneRows('kpi_rates', companyId)
    await cloneRows('agency_settings', companyId, true)
    const { error: sErr } = await db.from('crm_settings').insert({ company_id: companyId, key: 'company', value: config })
    if (sErr) throw new Error(`crm_settings: ${sErr.message}`)

    const { data: pos } = await db.from('employee_positions').select('id').eq('company_id', companyId).eq('access_role', 'admin').limit(1).maybeSingle()
    const email = companyLoginEmail(slug, login)
    const { data: authData, error: aErr } = await db.auth.admin.createUser({
      email, password, email_confirm: true,
      user_metadata: { full_name: fullName, role: 'admin' },
      app_metadata: { company_id: companyId },
    })
    if (aErr || !authData?.user) throw new Error(aErr?.message || 'Admin hisobi yaratilmadi')
    authUserId = authData.user.id
    const { error: eErr } = await db.from('employees').insert({
      company_id: companyId, full_name: fullName, email, login, role: 'admin',
      position_id: (pos as { id: string } | null)?.id ?? null, is_active: true, auth_user_id: authUserId,
      hire_date: new Date().toISOString().slice(0, 10),
    })
    if (eErr) throw new Error(`employees: ${eErr.message}`)
  } catch (e: any) {
    // Yarim yaratilgan kompaniya qolmasin
    if (authUserId) await db.auth.admin.deleteUser(authUserId).catch(() => {})
    for (const t of CREATED_TABLES) await db.from(t).delete().eq('company_id', companyId)
    await db.from('companies').delete().eq('id', companyId)
    return bad(e?.message || 'Kompaniya yaratilmadi', 500)
  }

  return NextResponse.json({ company: { id: companyId, slug }, login })
}
