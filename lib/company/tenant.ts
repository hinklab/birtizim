// Kompaniya (tenant) — brauzer, middleware (Edge) va server uchun umumiy doimiylar. Node modullarisiz.
//
// Qaysi kompaniya: middleware tekshirilgan foydalanuvchidan (app_metadata.company_id) aniqlaydi va so'rovga
// COMPANY_HEADER sarlavhasini qo'yadi. Brauzer yuborgan shu nomli sarlavha HAR DOIM o'chiriladi — uni soxtalashtirib
// bo'lmaydi. Server bazaga shu kompaniya tokeni bilan kiradi (lib/storage/access.ts → serviceClient).

export const COMPANY_HEADER = 'x-tz-company'

/** Birinchi kompaniya — birtizim (supabase/migrations/20261229_companies.sql) */
export const BIRTIZIM_COMPANY_ID = '00000000-0000-4000-8000-000000000001'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/**
 * Foydalanuvchining kompaniyasi. Belgisi yo'q eski hisoblar — birtizim (hozircha yagona kompaniya;
 * yangi hisoblar yaratilganda belgi qo'yiladi — app/api/employees/route.ts)
 */
export function companyOfUser(user: { app_metadata?: Record<string, unknown> | null } | null | undefined): string {
  const v = user?.app_metadata?.company_id
  return typeof v === 'string' && UUID.test(v) ? v : BIRTIZIM_COMPANY_ID
}
