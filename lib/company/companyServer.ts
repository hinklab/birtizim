import 'server-only'
import { cache } from 'react'
import { createClient } from '@/lib/supabase/server'
import { requestCompanyId, serviceClient } from '@/lib/storage/access'

export interface CompanyRow { id: string; slug: string; name: string; status: string }

/** Joriy so'rov kompaniyasi (nomi, kirish kodi). So'rov davomida bir marta o'qiladi */
export const currentCompany = cache(async (): Promise<CompanyRow | null> => {
  const id = requestCompanyId()
  if (!id) return null
  const { data } = await serviceClient().from('companies').select('id, slug, name, status').eq('id', id).maybeSingle()
  return (data as CompanyRow | null) ?? null
})

/**
 * Bosh admin (platforma egasi) — "Kompaniyalar" sahifasi va yangi tizim yaratish faqat unga.
 * Belgi Supabase Auth'dagi app_metadata.platform_admin da (foydalanuvchi o'zi o'zgartira olmaydi); tekshirilgan foydalanuvchidan o'qiladi
 */
export const isPlatformAdmin = cache(async (): Promise<boolean> => {
  const { data: { user } } = await createClient().auth.getUser()
  return user?.app_metadata?.platform_admin === true
})
