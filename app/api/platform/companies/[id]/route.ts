import { NextResponse, type NextRequest } from 'next/server'
import { runAsCompany, systemClient } from '@/lib/storage/access'
import { getCompanyConfig, saveCompanyConfig } from '@/lib/company/configServer'
import { MODULE_IDS } from '@/lib/company/config'
import { isPlatformAdmin } from '@/lib/company/companyServer'
import { BIRTIZIM_COMPANY_ID } from '@/lib/company/tenant'
import { forgetCompanyStatus } from '@/lib/company/status'

export const dynamic = 'force-dynamic'

// Bosh admin: bitta kompaniyani boshqarish (2026-12-10) — nomi, to'xtatish/qayta yoqish, adminlari (parol, bloklash).
// Kirish kodi (slug) o'zgarmaydi: xodimlarning kirish manzili (login@<kod>.1tzm.com) shunga bog'liq.

const bad = (error: string, status = 400) => NextResponse.json({ error }, { status })
const UUID_RE = /^[0-9a-f-]{36}$/i

type Admin = { id: string; full_name: string | null; login: string | null; is_active: boolean; auth_user_id: string | null }

async function loadAdmins(companyId: string) {
  const db = systemClient()
  const { data, error } = await db.from('employees').select('id, full_name, login, is_active, auth_user_id')
    .eq('company_id', companyId).eq('role', 'admin').order('created_at')
  if (error) throw new Error(error.message)
  return Promise.all(((data || []) as Admin[]).map(async (a) => {
    let blocked = false
    if (a.auth_user_id) {
      const { data: au } = await db.auth.admin.getUserById(a.auth_user_id)
      const until = (au?.user as { banned_until?: string | null } | undefined)?.banned_until
      blocked = Boolean(until && new Date(until).getTime() > Date.now())
    }
    return { id: a.id, fullName: a.full_name, login: a.login, active: a.is_active, hasAccount: Boolean(a.auth_user_id), blocked }
  }))
}

/** GET → { company: { id, slug, name, status }, admins: [{ id, fullName, login, active, hasAccount, blocked }] } */
export async function GET(_req: NextRequest, { params: paramsP }: { params: Promise<{ id: string }> }) {
  const params = await paramsP // Next 15: params — Promise (Tizim 9)
  if (!(await isPlatformAdmin())) return bad('Faqat bosh admin', 403)
  if (!UUID_RE.test(params.id)) return bad('Kompaniya notöğri')
  const { data: company } = await systemClient().from('companies').select('id, slug, name, status').eq('id', params.id).maybeSingle()
  if (!company) return bad('Kompaniya topilmadi', 404)
  try {
    const [admins, config] = await Promise.all([loadAdmins(params.id), runAsCompany(params.id, () => getCompanyConfig())])
    return NextResponse.json({ company, admins, config })
  } catch (e: any) {
    return bad(e?.message || 'Adminlar yuklanmadi', 500)
  }
}

/**
 * POST { action, ... }:
 *   'rename'   { name }                       — kompaniya nomi
 *   'status'   { status: 'active'|'paused' }  — to'xtatish / qayta yoqish (birtizim to'xtatilmaydi)
 *   'password' { employeeId, password }       — admin paroli (bosh admin o'zi yozadi, kamida 8 belgi)
 *   'block'    { employeeId, blocked: bool }  — admin hisobini bloklash / ochish
 *   'config'   { config: { modulesOff, navOff, features, mainLineName } } — bo'limlar, menyu, qo'shimchalar (faqat bosh admin)
 */
export async function POST(req: NextRequest, { params: paramsP }: { params: Promise<{ id: string }> }) {
  const params = await paramsP // Next 15: params — Promise (Tizim 9)
  if (!(await isPlatformAdmin())) return bad('Faqat bosh admin', 403)
  if (!UUID_RE.test(params.id)) return bad('Kompaniya notöğri')
  const body = await req.json().catch(() => null)
  if (!body || typeof body !== 'object') return bad('JSON kerak')
  const db = systemClient()
  const { data: company } = await db.from('companies').select('id, slug').eq('id', params.id).maybeSingle()
  if (!company) return bad('Kompaniya topilmadi', 404)
  const action = String(body.action || '')

  if (action === 'config') {
    const cfg = body.config
    if (!cfg || typeof cfg !== 'object') return bad('Sozlama kerak')
    if (Array.isArray(cfg.modulesOff) && cfg.modulesOff.length >= MODULE_IDS.length) return bad('Kamida bitta bölim yoqiq qolişi kerak')
    const res = await runAsCompany(params.id, () => saveCompanyConfig(cfg))
    if (res.error) return bad(res.error, 500)
    console.log('platform: config', params.id, JSON.stringify(res.config))
    return NextResponse.json({ ok: true, config: res.config })
  }

  if (action === 'rename') {
    const name = String(body.name ?? '').replace(/\s+/g, ' ').trim().slice(0, 100)
    if (name.length < 2) return bad('Kompaniya nomini yozing')
    const { error } = await db.from('companies').update({ name }).eq('id', params.id)
    if (error) return bad(error.message, 500)
    return NextResponse.json({ ok: true, name })
  }

  if (action === 'status') {
    const status = body.status === 'paused' ? 'paused' : body.status === 'active' ? 'active' : null
    if (!status) return bad('Holat notöğri')
    if (status === 'paused' && params.id === BIRTIZIM_COMPANY_ID) return bad("1tizim'ni töxtatib bölmaydi")
    const { error } = await db.from('companies').update({ status }).eq('id', params.id)
    if (error) return bad(error.message, 500)
    forgetCompanyStatus(params.id)
    return NextResponse.json({ ok: true, status })
  }

  if (action === 'password' || action === 'block') {
    const employeeId = String(body.employeeId || '')
    if (!UUID_RE.test(employeeId)) return bad('Admin notöğri')
    // Faqat shu kompaniyaning admini
    const { data: emp } = await db.from('employees').select('id, auth_user_id')
      .eq('id', employeeId).eq('company_id', params.id).eq('role', 'admin').maybeSingle()
    const authId = (emp as { auth_user_id: string | null } | null)?.auth_user_id
    if (!emp) return bad('Admin topilmadi', 404)
    if (!authId) return bad("Bu adminning kiriş hisobi yöq", 409)
    if (action === 'password') {
      const password = String(body.password ?? '')
      if (password.length < 8 || password.length > 72) return bad('Parol 8–72 belgi bölsin')
      const { error } = await db.auth.admin.updateUserById(authId, { password })
      if (error) return bad(error.message, 500)
      return NextResponse.json({ ok: true })
    }
    const blocked = Boolean(body.blocked)
    const { error } = await db.auth.admin.updateUserById(authId, { ban_duration: blocked ? '876000h' : 'none' })
    if (error) return bad(error.message, 500)
    return NextResponse.json({ ok: true, blocked })
  }

  return bad('Amal notöğri')
}
