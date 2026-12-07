// Supabase (PostgREST) bitta so'rovda ko'pi bilan 1000 qator qaytaradi — `.limit(5000)` ham shu chegarada jimgina kesiladi.
// Jamlar noto'g'ri chiqmasligi uchun (2026-12-02: noyabr reytingi 1346 yozuvdan 1000 tasini sanagan edi) qatorlar
// sahifalab o'qiladi.
//
//   const rows = await fetchAllRows((from, to) => db.from('work_logs').select('…').order('id').range(from, to))
//
// MUHIM: so'rovda barqaror tartib bo'lishi shart (`.order('id')` yoki oxirida id bilan) — aks holda sahifalar
// orasida qator takrorlanishi yoki tushib qolishi mumkin.

const PAGE = 1000

export async function fetchAllRows<T = any>(
  page: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>,
  /** Xavfsizlik chegarasi (cheksiz aylanmaslik uchun) */
  maxRows = 50_000,
): Promise<T[]> {
  const out: T[] = []
  for (let from = 0; from < maxRows; from += PAGE) {
    const { data, error } = await page(from, from + PAGE - 1)
    if (error) throw new Error(error.message)
    const rows = data || []
    out.push(...rows)
    if (rows.length < PAGE) break
  }
  return out
}
