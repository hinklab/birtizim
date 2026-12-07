// Raqam, pul va sana — butun saytda BIR XIL va brauzerga bog'liq emas (2026-11-26).
// Intl/toLocaleString brauzer tiliga qarab "2 136 000" yoki "2,136,000" chiqarardi, server bilan farq qilib
// gidratatsiya xatosi ham berardi. Endi: guruhlar orasida bo'linmas bo'sh joy, manfiy — "−".

/** 2136000 → "2 136 000"; -5 → "−5"; kasr — 1 xona (vergul bilan) */
export function formatNumber(n: number | string | null | undefined, fractionDigits = 0): string {
  const v = Number(n) || 0
  const abs = Math.abs(v)
  const fixed = fractionDigits > 0 ? abs.toFixed(fractionDigits) : String(Math.round(abs))
  const [int, frac] = fixed.split('.')
  const grouped = int.replace(/\B(?=(\d{3})+(?!\d))/g, ' ')
  const body = frac && Number(frac) !== 0 ? `${grouped},${frac.replace(/0+$/, '')}` : grouped
  return (v < 0 && (Math.round(abs) !== 0 || fractionDigits > 0) ? '−' : '') + body
}

/** 2136000 → "2 136 000 söm" */
export function formatCurrency(amount: number | string | null | undefined): string {
  return `${formatNumber(amount)} söm`
}

export function formatPhone(phone: string): string {
  const cleaned = phone.replace(/\D/g, '')
  if (cleaned.startsWith('998') && cleaned.length === 12) {
    return `+998 ${cleaned.slice(3,5)} ${cleaned.slice(5,8)} ${cleaned.slice(8,10)} ${cleaned.slice(10,12)}` 
  }
  return phone
}

const pad = (n: number) => String(n).padStart(2, '0')
/** Sana qismlari Toshkent vaqti bilan. "YYYY-MM-DD" (vaqtsiz) — o'zgarishsiz (vaqt zonasi siljitmasin) */
function dayParts(date: string | Date): { y: number; m: number; d: number } | null {
  if (typeof date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(date)) {
    const [y, m, d] = date.split('-').map(Number)
    return { y, m, d }
  }
  const t = new Date(typeof date === 'string' && !/Z$|[+-]\d\d:?\d\d$/.test(date) && date.includes('T') ? `${date}Z` : date).getTime()
  if (!Number.isFinite(t)) return null
  const k = new Date(t + 5 * 3600_000) // Toshkent: UTC+5
  return { y: k.getUTCFullYear(), m: k.getUTCMonth() + 1, d: k.getUTCDate() }
}
/** "26.11.2026" */
export function formatDate(date: string | Date | null | undefined): string {
  const p = date ? dayParts(date) : null
  return p ? `${pad(p.d)}.${pad(p.m)}.${p.y}` : '—'
}
/** "28.11, 11:21" — kun, oy va soat (Toshkent vaqti; brauzer tiliga bog'liq emas) */
export function formatDayTime(date: string | Date | null | undefined): string {
  if (!date) return '—'
  const t = new Date(typeof date === 'string' && !/Z$|[+-]\d\d:?\d\d$/.test(date) && date.includes('T') ? `${date}Z` : date).getTime()
  if (!Number.isFinite(t)) return '—'
  const k = new Date(t + 5 * 3600_000)
  return `${pad(k.getUTCDate())}.${pad(k.getUTCMonth() + 1)}, ${pad(k.getUTCHours())}:${pad(k.getUTCMinutes())}`
}
const MONTHS_SHORT =['yan', 'fev', 'mar', 'apr', 'may', 'iyun', 'iyul', 'avg', 'sen', 'okt', 'noy', 'dek']
/** "26-noy" (shu yil), "26-noy 2025" (boşqa yil) — jadval va kartalar uçun qisqa, noaniq bo'lmagan sana */
export function formatDayShort(date: string | Date | null | undefined): string {
  const p = date ? dayParts(date) : null
  if (!p) return '—'
  const nowY = new Date(Date.now() + 5 * 3600_000).getUTCFullYear()
  return `${p.d}-${MONTHS_SHORT[p.m - 1]}${p.y !== nowY ? ` ${p.y}` : ''}`
}

export const ORDER_STATUS_LABELS: Record<string, { uz: string; ru: string; color: string }> = {
  new:        { uz: "Yangi",         ru: "Новый",          color: "bg-blue-600 text-white" },
  design:     { uz: "Dizayn",        ru: "Дизайн",         color: "bg-purple-600 text-white" },
  approval:   { uz: "Tasdiqlaş",    ru: "Согласование",   color: "bg-amber-500 text-white" },
  printing:   { uz: "Bosma",         ru: "Печать",         color: "bg-orange-600 text-white" },
  finishing:  { uz: "Yakunlaş",     ru: "Отделка",        color: "bg-indigo-600 text-white" },
  ready:      { uz: "Tayyor",        ru: "Готово",         color: "bg-green-600 text-white" },
  delivering: { uz: "Yetkazilmoqda", ru: "Доставляется",   color: "bg-teal-600 text-white" },
  archived:   { uz: "Arxiv",         ru: "Архив",          color: "bg-gray-500 text-white" },
  cancelled:  { uz: "Bekor",         ru: "Отменено",       color: "bg-red-600 text-white" },
}
