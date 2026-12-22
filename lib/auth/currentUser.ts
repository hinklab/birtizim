import { cache } from 'react'
import { createClient } from '@/lib/supabase/server'
import { peekJwt } from '@/lib/storage/access'
import { isDemo, DEMO_USER } from '@/lib/dev/demo'
import { isOperatorPosition, isSupervisorId, OPERATOR_ROLE, SUPERVISOR_ROLE } from '@/lib/crm/team'
import { isWarehousePosition, WAREHOUSE_ROLE } from '@/lib/wms/role'

/**
 * Joriy foydalanuvchi va uning xodim yozuvi — BITTA so'rov davomida bir marta olinadi (React cache).
 * Layout ham, sahifa ham chaqiradi; tarmoqqa faqat bir marta boriladi.
 *
 * Tezlik (HOLAT.md T2): token tekshiruvi (getUser — Supabase Auth) va xodim yozuvi PARALLEL so'raladi.
 * Xodim cookie'dagi sessiyadagi id bo'yicha taxminan olinadi; tekshirilgan foydalanuvçi boşqa çiqsa — qayta olinadi.
 * Rol baribir faqat getUser tasdiqlagan foydalanuvçining xodim yozuvidan olinadi.
 */
export const getCurrentUser = cache(async () => {
  // DEV ONLY: bazasiz ko'rish rejimi (lib/dev/demo.ts)
  if (isDemo()) return DEMO_USER
  const supabase = await createClient()
  const employeeOf = (uid: string) =>
    supabase
      .from('employees')
      .select('*, position:employee_positions(name)')
      .eq('auth_user_id', uid)
      .maybeSingle()

  // Cookie'dagi sessiya — tarmoqsiz; tokendagi id faqat taxmin (tekshirilmagan). session.user o'qilmaydi —
  // kutubxona har murojaatda "insecure" ogohlantirishini yozadi
  const {
    data: { session },
  } = await supabase.auth.getSession()
  const guessId = session?.access_token ? peekJwt(session.access_token).sub : undefined

  const [
    {
      data: { user },
    },
    guess,
  ] = await Promise.all([
    supabase.auth.getUser(),
    guessId ? employeeOf(guessId) : Promise.resolve({ data: null }),
  ])
  if (!user) return null

  let employee = guess.data as any
  if (!employee || employee.auth_user_id !== user.id) employee = (await employeeOf(user.id)).data
  // Xodim yozuvi yöq yoki bloklangan — kiriş yöq. Rol faqat bazadagi xodim yozuvidan olinadi:
  // user_metadata'ni foydalanuvçi özi özgartira oladi, shuning uçun unga ham, "admin" standartiga ham tayanilmaydi.
  if (!employee || employee.is_active === false) return null
  const role: string = String(employee.role || '').toLowerCase()
  // Lavozim nomi (masalan "Direktor") — ruxsati admin bo'lsa ham, ayrim bo'limlar (Moliya) lavozimga qarab yopiladi
  const positionName: string = ((employee as any)?.position?.name || '').trim()
  const isDirector = positionName.toLowerCase() === 'direktor'
  // Call center rahbari (crm_settings 'crm_team'): bazadagi roli 'manager' qoladi, menyu va bo'limlar esa alohida
  // profil bo'yicha (navRole = 'cc_supervisor' — faqat CRM: Rahbar paneli, Lidlar, Mijozlar, Vazifalar)
  const supervisor = role === 'manager' ? await isSupervisorId(employee.id).catch(() => false) : false
  // Call center operatori (lavozimi «Call center», bazada 'manager') — menyu faqat CRM, Darsliklar va Reyting (2026-12-15)
  const operator = !supervisor && role === 'manager' && isOperatorPosition(positionName)
  // Omborchi (lavozimi «Ombor…» bilan boshlanadi; admin bundan mustasno) — menyuda faqat Ombor va Darsliklar (lib/wms/role.ts)
  const warehouse = !supervisor && !operator && role !== 'admin' && isWarehousePosition(positionName)
  return { user, employee, role, positionName, isDirector, supervisor, navRole: supervisor ? SUPERVISOR_ROLE : operator ? OPERATOR_ROLE : warehouse ? WAREHOUSE_ROLE : role }
})
