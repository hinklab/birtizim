// Server tayyorlab bergan boshlang'ich ma'lumot eskirganmi (HOLAT.md N2).
// Menyu bo'limlari fonda oldindan yuklanadi (sidebar.tsx, N1) va Next.js routeri ularni 5 daqiqagacha
// keshda saqlaydi — sahifa darhol ochiladi, lekin ichidagi ma'lumot bir necha daqiqa eski bo'lishi mumkin.
// Shunday bo'lsa sahifa avval keshdagini ko'rsatadi va fonda jimgina yangisini so'raydi.

/** Shundan eski server ma'lumoti fonda yangilanadi */
export const FRESH_MS = 15_000

/**
 * true — `generatedAt` (server vaqti, ms) dan beri FRESH_MS dan ko'p o'tgan.
 * Vaqt yo'q bo'lsa — false (eski sahifalar avvalgidek ishlaydi).
 * Kompyuter soati serverdan oldinda bo'lsa ortiqcha bitta so'rov ketadi xolos — xato emas.
 */
export function isStaleData(generatedAt: number | null | undefined, maxAgeMs = FRESH_MS): boolean {
  if (!generatedAt) return false
  return Date.now() - generatedAt > maxAgeMs
}
