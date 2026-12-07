// Xodimlar — brauzer va server uchun umumiy turlar va yozuvlar

export type EmployeeRow = {
  id: string
  full_name: string
  phone: string | null
  login: string | null
  role: string
  is_active: boolean | null
  has_login: boolean
  /** Profil rasmi (Supabase Auth user_metadata.avatar_url) */
  avatar_url?: string | null
  position: { id: string; name: string; access_role: string } | null
  defects: { count: number; books: number; last?: string | null }
}

export type DefectRow = {
  id: string; order_id: string | null; quantity: number; order_number: string | null
  book_title: string | null; note: string | null; marked_by_email: string | null; created_at: string
}
export type EmployeeDetail = {
  id: string; full_name: string; phone: string | null; login: string | null; email: string | null; role: string
  is_active: boolean | null; created_at: string; hire_date: string | null; has_login: boolean; blocked: boolean; avatar_url?: string | null
  position: { id: string; name: string; access_role: string } | null
}

export type Position = { id: string; name: string; access_role: string }

/** Tizimdagi ruxsat darajalari (lavozim shulardan biriga bog'lanadi) */
export const ROLE_LABELS: Record<string, string> = {
  admin: 'Admin', manager: 'Menejer', sales: 'Sotuvçi', designer: 'Dizayner', printer: 'Peçatnik', worker: 'Işlab çiqariş işçisi', accountant: 'Hisobçi', uv: 'UV pechat',
}
export const ROLE_HINTS: Record<string, string> = {
  admin: 'Hamma narsa: xodimlar, moliya, sozlamalar',
  manager: 'Buyurtmalar, mijozlar, Kanban, brak belgilaş',
  sales: 'Buyurtmalar va mijozlar',
  designer: 'Dizayn kartalari va muqova fayllari',
  accountant: 'Moliya (barça jamlar bilan) va mijozlar',
  printer: 'Bosma navbati va fayllar',
  worker: 'Faqat öz profili va braklari',
  uv: 'Faqat UV: öz Kanbani, UV dizaynlar va UV CRM',
}

export function initialsOf(name: string) {
  const w = name.replace(/[()]/g, '').trim().split(/\s+/).filter(Boolean)
  return ((w[0]?.[0] || '?') + (w[1]?.[0] || '')).toUpperCase()
}

export function fmtDateTime(iso: string | null | undefined) {
  if (!iso) return '—'
  const d = new Date(iso)
  const p = (n: number) => String(n).padStart(2, '0')
  return `${p(d.getDate())}.${p(d.getMonth() + 1)}.${d.getFullYear()} ${p(d.getHours())}:${p(d.getMinutes())}`
}
