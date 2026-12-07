// Bo'limga kirish o'tishi — brauzer uchun kichik yordamchilar (components/layout/ModuleTransitionHost.tsx).
//
// Tartib: bosh ekranda kartochka bosiladi → startModuleTransition() qatlamni ochadi va sahifa almashadi →
// qatlam sahifalar USTIDA turadi (root layout'da) → yangi sahifa ma'lumoti tayyor bo'lgach moduleReady() chaqiradi →
// qatlam ko'tariladi. Shunda foydalanuvchi bo'sh skeletni emas, tayyor sahifani ko'radi.

export interface ModuleTransitionDetail {
  id: string
  short: string
  name: string
  href: string
  /** Kartochkaning ekrandagi o'rni (yoyilish shu yerdan boshlanadi) */
  from: { x: number; y: number; sx: number; sy: number }
}

export const MODULE_OPEN_EVENT = 'pf-module-open'
export const MODULE_READY_EVENT = 'pf-module-ready'

/** Ma'lumoti tayyor bo'lganini o'zi bildiradigan sahifalar: qatlam ularni kutadi (boshqalarida — sahifa almashishi yetarli) */
export const SIGNALS_READY = ['/leads']

export function startModuleTransition(detail: ModuleTransitionDetail) {
  window.dispatchEvent(new CustomEvent(MODULE_OPEN_EVENT, { detail }))
}

/** Sahifa asosiy ma'lumotini ko'rsatishga tayyor (xato bo'lsa ham chaqiriladi — qatlam osilib qolmasin) */
export function moduleReady() {
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(MODULE_READY_EVENT))
}

// ── Oldindan yuklash: kartochka bosilgan zahoti so'rov ketadi, sahifa uni tayyor holda oladi ──
const PRELOAD_TTL_MS = 15_000
const preloads = new Map<string, { at: number; res: Promise<Response> }>()

export function preloadData(url: string) {
  preloads.set(url, { at: Date.now(), res: fetch(url, { cache: 'no-store' }) })
}

/** Oldindan yuborilgan so'rov (bir marta olinadi; eskirgan bo'lsa — yo'q) */
export function takePreload(url: string): Promise<Response> | undefined {
  const hit = preloads.get(url)
  preloads.delete(url)
  return hit && Date.now() - hit.at < PRELOAD_TTL_MS ? hit.res : undefined
}
