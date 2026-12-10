// Kompaniya sozlamasi: qaysi bo'limlar, har bo'lim menyusida qaysi bandlar va qaysi qo'shimchalar yoqilgan.
// Admin "Tizimni sozlaş" ekranida (/tizim) belgilaydi. Brauzer va server uchun umumiy (server-only emas).
//
// O'CHIRILGANLAR saqlanadi (yoqilganlar emas): keyin tizimga yangi bo'lim yoki band qo'shilsa, u kompaniyada
// o'z-o'zidan ko'rinadi — admin keraksizini o'chiradi.

import { ENV_FEATURES, isFeatureKey, type CompanyFeature } from '@/lib/company/features'

export const MODULE_IDS = ['mes', 'crm', 'pos', 'wms', 'hr', 'marketing'] as const
type ModuleKey = (typeof MODULE_IDS)[number]

export interface CompanyConfig {
  /** O'chirilgan bo'limlar */
  modulesOff: ModuleKey[]
  /** O'chirilgan menyu bandlari: "<bo'lim>:<manzil>", masalan "mes:/rating", "crm:/settings" */
  navOff: string[]
  /** Yoqilgan qo'shimchalar (lib/company/features.ts) */
  features: CompanyFeature[]
  /** Asosiy yo'nalish nomi — ikkinchi yo'nalish (UV) yoqilganda almashtirgichda chiqadi, masalan «Zavod» */
  mainLineName: string
}

export const DEFAULT_MAIN_LINE_NAME = 'Asosiy'
export const DEFAULT_COMPANY_CONFIG: CompanyConfig = { modulesOff: [], navOff: [], features: ENV_FEATURES, mainLineName: DEFAULT_MAIN_LINE_NAME }

/** Yo'nalish nomi: bo'shliqlar yig'iladi, 24 belgigacha; bo'sh bo'lsa — standart */
export const normalizeLineName = (v: unknown) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, 24) || DEFAULT_MAIN_LINE_NAME

/** Menyu bandining kaliti. Umumiy band (Sozlamalar) har bo'limda alohida yoqiladi */
export const navKey = (moduleId: string, href: string) => `${moduleId}:${href}`

const NAV_KEY_RE = /^[a-z]+:\/[a-z0-9\-/]*$/

/** Bazadan kelgan qiymatni tekshirib to'ldiradi: noto'g'ri qismi tashlanadi, yo'q qismi — standart */
export function normalizeCompanyConfig(raw: unknown): CompanyConfig {
  const v = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  const list = (x: unknown) => (Array.isArray(x) ? Array.from(new Set(x.map(String))) : [])
  const modulesOff = list(v.modulesOff).filter((m): m is ModuleKey => (MODULE_IDS as readonly string[]).includes(m))
  return {
    // Hamma bo'lim o'chiq bo'lib qolmasin — bunday qiymat e'tiborga olinmaydi
    modulesOff: modulesOff.length >= MODULE_IDS.length ? [] : modulesOff,
    navOff: list(v.navOff).filter((k) => NAV_KEY_RE.test(k)).slice(0, 200),
    features: Array.isArray(v.features) ? list(v.features).filter(isFeatureKey) : DEFAULT_COMPANY_CONFIG.features,
    mainLineName: normalizeLineName(v.mainLineName),
  }
}

export const isModuleOn = (cfg: CompanyConfig, moduleId: string) => !(cfg.modulesOff as string[]).includes(moduleId)
export const isNavOn = (cfg: CompanyConfig, moduleId: string, href: string) => !cfg.navOff.includes(navKey(moduleId, href))
