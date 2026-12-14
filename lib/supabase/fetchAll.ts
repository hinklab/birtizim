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
