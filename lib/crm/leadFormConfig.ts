import { serviceClient } from '@/lib/storage/access'
import { normalizeLeadForm, type LeadFormConfig } from '@/lib/crm/fields'

/** Kompaniyaning lid maydonlari va manbalari. Sozlanmagan bo'lsa — standart. */
export async function getLeadForm(): Promise<LeadFormConfig> {
  const { data } = await serviceClient().from('crm_settings').select('value').eq('key', 'lead_form').maybeSingle()
  return normalizeLeadForm(data?.value)
}
