import { serviceClient } from '@/lib/storage/access'
import { normalizeStageConfig, type StageConfig } from '@/lib/crm/stages'

/** Kompaniyaning CRM bosqich sozlamasi (nomlar va ustunlar tartibi). Sozlanmagan bo'lsa — standart. */
export async function getStageConfig(): Promise<StageConfig> {
  const { data } = await serviceClient().from('crm_settings').select('value').eq('key', 'stages').maybeSingle()
  return normalizeStageConfig(data?.value)
}
