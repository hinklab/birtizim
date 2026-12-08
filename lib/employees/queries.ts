import 'server-only'
import { serviceClient, systemClient } from '@/lib/storage/access'
import type { EmployeeRow, Position } from '@/lib/employees/shared'

/**
 * Xodimlar ro'yxati (braklar yig'indisi bilan) va lavozimlar — bitta joyda.
 * Sahifa serverda (HTML bilan birga) va API (/api/employees) ham shuni ishlatadi.
 */
export async function loadEmployeesData(opts: { activeOnly?: boolean } = {}) {
  const db = serviceClient()
  let q = db
    .from('employees')
    .select('id, full_name, phone, login, email, role, is_active, created_at, auth_user_id, position:employee_positions(id, name, access_role)')
    .order('full_name')
  if (opts.activeOnly) q = q.eq('is_active', true)
  const [{ data: emps, error }, { data: defects }, { data: positions }, avatars] = await Promise.all([
    q,
    db.from('order_defects').select('employee_id, quantity, created_at'),
    db.from('employee_positions').select('id, name, access_role').order('created_at'),
    loadAvatars(),
  ])
  if (error) throw new Error(error.message)

  const sums = new Map<string, { count: number; books: number; last: string | null }>()
  for (const d of defects || []) {
    const s = sums.get(d.employee_id) || { count: 0, books: 0, last: null }
    s.count += 1
    s.books += d.quantity || 0
    if (!s.last || d.created_at > s.last) s.last = d.created_at
    sums.set(d.employee_id, s)
  }
  const employees: EmployeeRow[] = (emps || []).map((e: any) => ({
    id: e.id,
    full_name: e.full_name,
    phone: e.phone,
    login: e.login || (e.email ? String(e.email).replace(/@[^@]+$/, '') : null),
    role: e.role,
    is_active: e.is_active,
    has_login: Boolean(e.auth_user_id),
    avatar_url: (e.auth_user_id && avatars.get(e.auth_user_id)) || null,
    position: e.position,
    defects: sums.get(e.id) || { count: 0, books: 0, last: null },
  }))
  return { employees, positions: (positions || []) as Position[] }
}

/** Profil rasmlari faqat Supabase Auth'da (user_metadata.avatar_url) saqlanadi: auth_user_id → URL */
async function loadAvatars(): Promise<Map<string, string>> {
  const map = new Map<string, string>()
  try {
    const { data } = await systemClient().auth.admin.listUsers({ page: 1, perPage: 1000 })
    for (const u of data?.users || []) {
      const url = (u.user_metadata as any)?.avatar_url
      if (url) map.set(u.id, String(url))
    }
  } catch { /* rasm bo'lmasa — bosh harflar ko'rinadi */ }
  return map
}

/** Bitta xodim: ma'lumotlari, braklari va kirish holati (bloklanganmi) */
export async function loadEmployeeDetail(id: string) {
  const db = serviceClient()
  const [{ data: emp }, { data: defects, error: dErr }] = await Promise.all([
    db.from('employees')
      .select('id, full_name, phone, login, email, role, is_active, created_at, hire_date, auth_user_id, position:employee_positions(id, name, access_role)')
      .eq('id', id)
      .maybeSingle(),
    db.from('order_defects')
      .select('id, order_id, quantity, order_number, book_title, note, marked_by_email, created_at')
      .eq('employee_id', id)
      .order('created_at', { ascending: false })
      .limit(500),
  ])
  if (!emp) return null
  if (dErr) throw new Error(dErr.message)

  let blocked = false
  let avatar_url: string | null = null
  if (emp.auth_user_id) {
    const { data } = await systemClient().auth.admin.getUserById(emp.auth_user_id)
    const until = data?.user?.banned_until
    blocked = Boolean(until && new Date(until).getTime() > Date.now())
    avatar_url = ((data?.user?.user_metadata as any)?.avatar_url as string) || null
  }
  const { auth_user_id, ...rest } = emp as any
  return {
    employee: {
      ...rest,
      login: rest.login || (rest.email ? String(rest.email).replace(/@[^@]+$/, '') : null),
      has_login: Boolean(auth_user_id),
      blocked,
      avatar_url,
    },
    defects: defects || [],
  }
}
