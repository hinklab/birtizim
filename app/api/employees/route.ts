import { NextResponse, type NextRequest } from 'next/server'
import { requestCompanyId, serviceClient, systemClient, UUID_RE } from '@/lib/storage/access'
import { BIRTIZIM_COMPANY_ID, companyLoginEmail } from '@/lib/company/tenant'
import { currentCompany } from '@/lib/company/companyServer'
import { LOGIN_RE, canManageEmployees, canMarkDefects, currentActor, loginToEmail, randomPassword } from '@/lib/employees/server'
import { loadEmployeesData } from '@/lib/employees/queries'

export const dynamic = 'force-dynamic'

/**
 * GET — xodimlar ro'yxati (lavozimi va braklar soni bilan). Admin, menejer, sotuvchi.
 * ?active=1 — faqat faol xodimlar (brak belgilash oynasi uchun).
 */
export async function GET(req: NextRequest) {
  const actor = await currentActor()
  if (!actor) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (!canMarkDefects(actor)) return NextResponse.json({ error: "Ruxsat yöq" }, { status: 403 })

  try {
    const active = req.nextUrl.searchParams.get('active') === '1'
    const { employees: all, positions } = await loadEmployeesData({ activeOnly: active })
    // Brak belgilaş oynasi (?active=1) — hisobçi ishlab çiqarişda qatnaşmaydi, ro'yxatga tuşmaydi
    const employees = active ? all.filter((e) => e.role !== 'accountant') : all
    return NextResponse.json({ employees, positions, canManage: canManageEmployees(actor) })
  } catch (e: any) {
    return NextResponse.json({ error: e?.message || 'Server xatosi' }, { status: 500 })
  }
}

/**
 * POST { fullName, phone?, login, positionId } — yangi xodim (faqat admin).
 * Kirish uchun Supabase Auth foydalanuvchisi yaratiladi, parol tasodifiy — javobda BIR MARTA qaytadi.
 */
export async function POST(req: NextRequest) {
  const actor = await currentActor()
  if (!actor) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (!canManageEmployees(actor)) return NextResponse.json({ error: 'Faqat admin xodim qöşa oladi' }, { status: 403 })

  let body: any
  try { body = await req.json() } catch { return NextResponse.json({ error: 'Notöğri JSON' }, { status: 400 }) }
  const fullName = String(body?.fullName ?? '').trim().slice(0, 100)
  const phone = String(body?.phone ?? '').trim().slice(0, 20) || null
  const login = String(body?.login ?? '').trim().toLowerCase()
  const positionId = String(body?.positionId ?? '')

  if (fullName.length < 2) return NextResponse.json({ error: 'Xodimning ism-familiyasini kiriting' }, { status: 400 })
  if (!LOGIN_RE.test(login)) {
    return NextResponse.json({ error: "Login 3–32 belgi: kiçik lotin harflari, raqam, nuqta, '-' yoki '_' (masalan: ali.valiyev)" }, { status: 400 })
  }
  if (!UUID_RE.test(positionId)) return NextResponse.json({ error: 'Lavozimni tanlang' }, { status: 400 })

  const db = serviceClient()
  const { data: position } = await db.from('employee_positions').select('id, name, access_role').eq('id', positionId).maybeSingle()
  if (!position) return NextResponse.json({ error: 'Lavozim topilmadi' }, { status: 400 })

  const { data: taken } = await db.from('employees').select('id').ilike('login', login).maybeSingle()
  if (taken) return NextResponse.json({ error: 'Bu login band — boşqasini tanlang' }, { status: 409 })

  // Login — kompaniya ichida noyob; kirish emaili kompaniya kodi bilan (lib/company/tenant.ts)
  const company = await currentCompany()
  const email = company ? companyLoginEmail(company.slug, login) : loginToEmail(login)
  const password = randomPassword()
  // Hisob — Supabase Auth'da (tizim klienti); kompaniya belgisi tokenida bo'ladi (kirishda shu kompaniya ochiladi)
  const { data: authData, error: authErr } = await systemClient().auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { full_name: fullName, role: position.access_role },
    app_metadata: { company_id: requestCompanyId() || BIRTIZIM_COMPANY_ID },
  })
  if (authErr || !authData?.user) {
    const msg = /already|registered|exists/i.test(authErr?.message || '') ? 'Bu login band — boşqasini tanlang' : authErr?.message || 'Foydalanuvçi yaratilmadi'
    return NextResponse.json({ error: msg }, { status: 400 })
  }

  const { data: emp, error: empErr } = await db
    .from('employees')
    .insert({
      full_name: fullName,
      phone,
      email,
      login,
      role: position.access_role,
      position_id: position.id,
      is_active: true,
      auth_user_id: authData.user.id,
      hire_date: new Date().toISOString().slice(0, 10),
    })
    .select('id')
    .single()
  if (empErr || !emp) {
    await systemClient().auth.admin.deleteUser(authData.user.id).catch(() => {}) // yarim yaratilgan foydalanuvchi qolmasin
    return NextResponse.json({ error: empErr?.message || 'Xodim saqlanmadi' }, { status: 500 })
  }

  return NextResponse.json({ ok: true, id: emp.id, login, password })
}
