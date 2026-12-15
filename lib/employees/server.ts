import 'server-only'
import { randomInt } from 'crypto'
import { getFileActor, type FileActor } from '@/lib/storage/access'
import { isOperatorId, OPERATOR_ROLE } from '@/lib/crm/team'

/** Kirish logini → Supabase Auth email (login sahifasi ham xuddi shunday aylantiradi) */
// Xodim logini ("ali") shu domen bilan to'ldiriladi: ali@<domen>. Kompaniya o'z domenini NEXT_PUBLIC_LOGIN_DOMAIN bilan beradi
export const LOGIN_DOMAIN = process.env.NEXT_PUBLIC_LOGIN_DOMAIN || 'birtizim.com'
export const loginToEmail = (login: string) => `${login.trim().toLowerCase()}@${LOGIN_DOMAIN}`
export const LOGIN_RE = /^[a-z0-9][a-z0-9._-]{2,31}$/

export const ACCESS_ROLES = ['admin', 'manager', 'sales', 'designer', 'printer', 'worker', 'accountant', 'uv'] as const
export type AccessRole = (typeof ACCESS_ROLES)[number]

/** Tasodifiy parol: o'xshash belgilarsiz (0/O, 1/l/I), 12 belgi — xodimga aytib berish oson */
export function randomPassword(len = 12) {
  const abc = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKMNPQRSTUVWXYZ23456789'
  let s = ''
  for (let i = 0; i < len; i++) s += abc[randomInt(abc.length)]
  return s
}

const roleOf = (a: FileActor) => String(a.role || '').toLowerCase()
/** Xodim yaratish, parolni tiklash, bloklash, lavozim qo'shish — faqat admin */
export const canManageEmployees = (a: FileActor) => roleOf(a) === 'admin'
/** Xodimlar ro'yxatini ko'rish va brak belgilash: admin, menejer, sotuvchi */
export const canMarkDefects = (a: FileActor) => ['admin', 'manager', 'sales'].includes(roleOf(a))
/** Xodimga yozilgan brakni o'chirish (xato belgilangan bo'lsa): faqat admin va menejer */
export const canDeleteDefects = (a: FileActor) => ['admin', 'manager'].includes(roleOf(a))

/** So'rov egasi (tizimga kirgan faol xodim) yoki null */
// Call center operatori bazada 'manager', lekin xodimlar ro'yxati va brak belgilash unga kerak emas — rol 'cc_operator' bo'lib qaytadi
export async function currentActor() {
  const a = await getFileActor()
  if (!a || String(a.role || '').toLowerCase() !== 'manager') return a
  return (await isOperatorId(a.employeeId)) ? { ...a, role: OPERATOR_ROLE } : a
}
