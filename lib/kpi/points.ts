// KPI ball hisobi — bazadagi kpi_points() funksiyasi bilan bir xil (brauzerda ham, serverda ham ishlatiladi).
import { isHardCover } from '@/lib/orders/bookSpec'

// Ball = Tayyorlash + 1 nusxa balli × nusxa soni. 1 nusxa balli: qat'iy, har 16 betga (betga proporsional, yaxlitlanmaydi) yoki qalinlik pog'onasi bo'yicha.

export type KpiTier = { upto: number | null; rate: number }
export type KpiRate = {
  track: string
  label?: string
  setup_points: number
  per_copy: number
  mode: 'flat' | 'per16' | 'per100' | 'per100thin' | 'tiers'
  tiers: KpiTier[] | null
}

/**
 * Yupqa buyum koeffitsienti (qirqiş, 2026-12-03, egasi): ichki pul, varaqa kabi yupqa narsani köp nusxada qirqiş
 * kitob hajmiga qaraganda ancha oğir. ≤4 bet — ×20 (egasi, 2026-12-03: ×10 kam); ≥100 bet — ×1 (kitob odatdagidek); oraliği — silliq
 * (logarifmik): 8 bet ≈ ×10,5, 16 bet ≈ ×5,5, 32 bet ≈ ×2,9, 50 bet ≈ ×1,9. Bazadagi kpi_thin_factor() bilan bir xil.
 */
export const THIN_MAX_FACTOR = 20
export const THIN_FULL_PAGES = 4
export const THIN_NONE_PAGES = 100
export function thinFactor(pages: number): number {
  const p = Math.max(Number(pages) || THIN_NONE_PAGES, 1)
  if (p <= THIN_FULL_PAGES) return THIN_MAX_FACTOR
  if (p >= THIN_NONE_PAGES) return 1
  return Math.pow(THIN_MAX_FACTOR, 1 - Math.log(p / THIN_FULL_PAGES) / Math.log(THIN_NONE_PAGES / THIN_FULL_PAGES))
}

/** Ish nomi → stavka qatori (Begovka — faqat ruchnoy stavka) */
export const RATE_KEY: Record<string, string> = { begovka: 'begovka_ruchnoy' }
export const rateKeyOf = (track: string) => RATE_KEY[track] || track

export function kpiPoints(r: KpiRate, qty: number | null | undefined, pages: number | null | undefined): number {
  const p = Number(pages) || 0
  let per = Number(r.per_copy) || 0
  // Betlar yaxlitlanmaydi — ball betga proporsional (bazadagi kpi_points bilan bir xil, 2026-12-02): 4 bet = 0,25, 16 bet = 1
  if (r.mode === 'per16') per = per * (Math.max(p || 16, 1) / 16)
  // Har 100 betga (qirqish, qadoqlash): nusxa × bet / 100 — 1000 ta yupqa varaq 1000 ta kitob hisoblanmaydi (2026-12-02)
  if (r.mode === 'per100') per = per * (Math.max(p || 100, 1) / 100)
  // Qirqiş va qadoqlaş: har 100 betga + yupqa buyum koeffitsienti (betlar kam, nusxa köp — ×20 gaça)
  if (r.mode === 'per100thin') per = per * (Math.max(p || 100, 1) / 100) * thinFactor(p || 100)
  if (r.mode === 'tiers') {
    const sorted = [...(r.tiers || [])].sort((a, b) => (a.upto ?? Infinity) - (b.upto ?? Infinity))
    per = sorted.find((t) => t.upto === null || p <= t.upto)?.rate ?? per
  }
  return Math.round(((Number(r.setup_points) || 0) + Math.max(Number(qty) || 1, 1) * per) * 100) / 100
}

/**
 * Qattiq muqova koeffitsienti (egasi, 2026-12-12): qattiq muqovali B5 va A4 kitobda Bosma PDF balli ×1,5.
 * Ball = kpi_points × koeffitsient × ulush. Boşqa işlar va formatlar — ×1.
 */
export const HARD_COVER_FACTOR: { tracks: Record<string, number>; formats: string[] } = { tracks: { pechat: 1.5 }, formats: ['B5', 'A4'] }
/**
 * Epson 5390 koeffitsienti (egasi, 2026-12-21): 53/90 da bosish Riso'dan oğirroq — Bosma PDF balli ×1,5 (2 ball → 3).
 * 21.12.2026 (dushanba, yangi hafta) dan boshlab; qattiq muqova koeffitsienti bilan kopaytiriladi.
 */
export const PRINTER_FACTOR: Record<string, Record<string, number>> = { epson_5390: { pechat: 1.5 } }
export function specFactor(track: string, spec: { coverType?: string | null; format?: string | null; printer?: string | null } | null | undefined): number {
  if (!spec) return 1
  const printer = PRINTER_FACTOR[String(spec.printer || '')]?.[track] ?? 1
  const hard = isHardCover(spec as Parameters<typeof isHardCover>[0]) && HARD_COVER_FACTOR.formats.includes(String(spec.format || ''))
    ? HARD_COVER_FACTOR.tracks[track] ?? 1 : 1
  return printer * hard
}

/** Bitta ish uchun ball (stavka yo'q bo'lsa — null) */
export function trackPoints(rates: Map<string, KpiRate>, track: string, qty: number | null | undefined, pages: number | null | undefined): number | null {
  const r = rates.get(rateKeyOf(track))
  return r ? kpiPoints(r, qty, pages) : null
}

/**
 * "35,5" — 1 xona kasr, vergul bilan. toLocaleString emas: server (Node) va brauzer 'uz-UZ'ni turlicha yozadi
 * ("35,5" / "35.5"), serverda chizilgan sahifa brauzerda mos kelmay qolardi.
 */
export const formatPoints = (n: number) => {
  const r = Math.round((Number(n) || 0) * 10) / 10
  const [int, frac] = Math.abs(r).toFixed(1).split('.')
  // Minglar ajratuvchisi — tor bölinmaydigan bo'şliq (U+202F): "1 081,4" hech qayerda ikki qatorga bölinmaydi
  const grouped = int.replace(/\B(?=(\d{3})+(?!\d))/g, ' ')
  return `${r < 0 ? '−' : ''}${grouped}${frac !== '0' ? `,${frac}` : ''}`
}
