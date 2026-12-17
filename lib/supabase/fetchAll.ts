// Supabase (PostgREST) bitta so'rovda ko'pi bilan 1000 qator qaytaradi — `.limit(5000)` ham shu chegarada jimgina kesiladi.
// Jamlar noto'g'ri chiqmasligi uchun (2026-12-02: noyabr reytingi 1346 yozuvdan 1000 tasini sanagan edi) qatorlar
// sahifalab o'qiladi.
//
//   const rows = await fetchAllRows((from, to) => db.from('work_logs').select('…').order('id').range(from, to))
//
// MUHIM: so'rovda barqaror tartib bo'lishi shart (`.order('id')` yoki oxirida id bilan) — aks holda sahifalar
// orasida qator takrorlanishi yoki tushib qolishi mumkin.

const PAGE = 1000
/** Bir vaqtda so'raladigan sahifalar soni. 2026-12-14: sahifalar ketma-ket o'qilardi — dekabrda 1 751 ta ish yozuvi
 *  bor, reyting har safar bazaga ikki marta navbatma-navbat borardi. Endi sahifalar juft-juft bir vaqtda olinadi:
 *  2 000 qatorgaça — bitta aylaniş. 1 000 dan kam bölsa bitta ortiqça (boş) so'rov ketadi — u arzon. */
const PARALLEL = 2

export async function fetchAllRows<T = any>(
  page: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>,
  /** Xavfsizlik chegarasi (cheksiz aylanmaslik uchun) */
  maxRows = 50_000,
): Promise<T[]> {
  const out: T[] = []
  for (let from = 0; from < maxRows; from += PAGE * PARALLEL) {
    const starts = Array.from({ length: PARALLEL }, (_, i) => from + i * PAGE).filter((a) => a < maxRows)
    const pages = await Promise.all(starts.map((a) => page(a, a + PAGE - 1)))
    let done = false
    for (const { data, error } of pages) {
      if (error) throw new Error(error.message)
      const rows = data || []
      // To'liq bölmagan sahifadan keyingilar boş böladi (tartib barqaror) — ular qöşilmaydi
      if (!done) out.push(...rows)
      if (rows.length < PAGE) done = true
    }
    if (done) break
  }
  return out
}

type PageResult<T> = { data: T[] | null; error: { message: string } | null }
type PageFn<T> = (from: number, to: number) => PromiseLike<PageResult<T>>

/**
 * Hamma qatorlar, oddiy so'rov shaklida: { data, error } (xato tashlanmaydi — mavjud `if (error)` tekshiruvlari ishlayveradi).
 * Birinchi sahifa yolg'iz so'raladi: 1000 tadan kam bo'lsa ortiqcha so'rov ketmaydi. To'lsa — qolgani juft-juft.
 * Yarim ro'yxat hech qachon qaytmaydi: sahifalardan biri xato bersa yoki chegaradan oshsa — error.
 *
 *   const { data, error } = await selectAll((a, b) => db.from('orders').select('…').order('id').range(a, b))
 */
export async function selectAll<T = any>(page: PageFn<T>, maxRows = 200_000): Promise<PageResult<T>> {
  const first = await page(0, PAGE - 1)
  if (first.error) return { data: null, error: first.error }
  const out = [...(first.data || [])]
  if (out.length < PAGE) return { data: out, error: null }
  for (let from = PAGE; from < maxRows; from += PAGE * PARALLEL) {
    const pages = await Promise.all(Array.from({ length: PARALLEL }, (_, i) => page(from + i * PAGE, from + (i + 1) * PAGE - 1)))
    for (const { data, error } of pages) {
      if (error) return { data: null, error }
      const rows = data || []
      out.push(...rows)
      if (rows.length < PAGE) return { data: out, error: null }
    }
  }
  return { data: null, error: { message: `Yozuvlar juda köp (${maxRows} dan oşdi)` } }
}

/** `.in('ustun', ids)` uçun: id'lar bo'laklanadi (manzil uzunligi cheklangan), har bo'lak to'liq o'qiladi */
export async function selectAllIn<T = any>(ids: string[], page: (chunk: string[], from: number, to: number) => PromiseLike<PageResult<T>>, size = 150): Promise<PageResult<T>> {
  const chunks: string[][] = []
  for (let i = 0; i < ids.length; i += size) chunks.push(ids.slice(i, i + size))
  const parts = await Promise.all(chunks.map((c) => selectAll<T>((a, b) => page(c, a, b))))
  const bad = parts.find((p) => p.error)
  if (bad) return { data: null, error: bad.error }
  return { data: parts.flatMap((p) => p.data || []), error: null }
}
