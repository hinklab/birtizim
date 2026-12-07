import 'server-only'
import type { SupabaseClient } from '@supabase/supabase-js'
import { rateKeyOf } from '@/lib/kpi/points'

/** "Kim ishladi?" ro'yxatida chiqadiganlar: ishga biriktirilgan xodimlar yoki (bo'sh bo'lsa) hamma seh xodimlari */
export const SHOP_FLOOR_ROLES = ['printer', 'worker']

/**
 * Shu ishga biriktirilgan xodimlar (kpi_rates.workers). null — cheklov yo'q (hamma seh xodimlari).
 * Migratsiya hali ishga tushmagan bo'lsa ham null (xato bermaydi).
 */
export async function allowedWorkers(db: SupabaseClient, track: string): Promise<string[] | null> {
  const { data, error } = await db.from('kpi_rates').select('workers').eq('track', rateKeyOf(track)).maybeSingle()
  if (error || !data) return null
  const list = (data as { workers?: string[] | null }).workers
  return Array.isArray(list) && list.length ? list : null
}
