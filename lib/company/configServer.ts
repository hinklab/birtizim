import 'server-only'
import { cache } from 'react'
import { serviceClient } from '@/lib/storage/access'
import { DEFAULT_COMPANY_CONFIG, normalizeCompanyConfig, type CompanyConfig } from '@/lib/company/config'
import { setCompanyFeatures } from '@/lib/company/features'
import { setCrmWork } from '@/lib/crm/obligations'

// Kompaniya sozlamasi bazada: crm_settings jadvali, kalit 'company' (jadval nomi tarixiy — umumiy kalit-qiymat ombori).

/** Joriy kompaniya sozlamasi. Sahifa chizilayotganda bir so'rov davomida bir marta o'qiladi */
export const getCompanyConfig = cache(async (): Promise<CompanyConfig> => {
  const { data, error } = await serviceClient().from('crm_settings').select('value').eq('key', 'company').maybeSingle()
  if (error) {
    console.error('company config:', error.message)
    return DEFAULT_COMPANY_CONFIG
  }
  const cfg = normalizeCompanyConfig((data as { value?: unknown } | null)?.value)
  setCompanyFeatures(cfg.features)
  return cfg
})

export async function saveCompanyConfig(raw: unknown): Promise<{ config?: CompanyConfig; error?: string }> {
  const config = normalizeCompanyConfig(raw)
  const { error } = await serviceClient().from('crm_settings').upsert({ key: 'company', value: config, updated_at: new Date().toISOString() })
  if (error) return { error: error.message }
  setCompanyFeatures(config.features)
  return { config }
}

/**
 * Server hisob-kitobidan oldin (nazorat, eslatmalar, hisobot): qo'shimchalar ro'yxatini joriy sozlamaga tenglashtiradi —
 * hasFeature() shundan keyin to'g'ri javob beradi. Har so'rovda bazadan o'qiladi (sozlama o'zgargan bo'lishi mumkin).
 */
export async function syncCompanyFeatures() {
  // CRM ish vaqti ham (lib/crm/obligations.ts) — muddatlar, eslatmalar va hisobotlar shunga qarab hisoblanadi
  const { data, error } = await serviceClient().from('crm_settings').select('key, value').in('key', ['company', 'crm_work'])
  if (error) return
  const rows = (data || []) as { key: string; value: unknown }[]
  setCompanyFeatures(normalizeCompanyConfig(rows.find((r) => r.key === 'company')?.value).features)
  setCrmWork(rows.find((r) => r.key === 'crm_work')?.value)
}
