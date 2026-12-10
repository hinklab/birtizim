import 'server-only'
import { serviceClient } from '@/lib/storage/access'
import { normalizeCrmWork, setCrmWork, type CrmWork } from '@/lib/crm/obligations'

/** Kompaniyaning CRM ish vaqti (crm_settings kalit 'crm_work'). Sozlanmagan bo'lsa — standart Du–Sh 09:00–19:00 */
export async function getCrmWork(): Promise<CrmWork> {
  const { data } = await serviceClient().from('crm_settings').select('value').eq('key', 'crm_work').maybeSingle()
  const w = normalizeCrmWork((data as { value?: unknown } | null)?.value)
  setCrmWork(w)
  return w
}
