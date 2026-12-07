/**
 * Kanbanda har "Bajarildi", sudraş, "Bosilmoqda" — `orders` jadvalida yangilaniş va realtime hodisa.
 * Mijozlar va Moliya sahifalariga ulardan faqat pulga oid özgarişlar kerak (summa, qarz, tölanganlik, mijoz,
 * bekor qiliniş). Bu filtr qolganlarini tashlab yuboradi — sahifa butun jadvalni behuda qayta yuklamaydi.
 *
 *   const money = createOrderMoneyFilter()
 *   money.seed(rows)                              // yuklangan buyurtmalar — taqqoslaş uçun boşlang'iç holat
 *   .on('postgres_changes', {...table:'orders'}, (p) => { if (money.changed(p)) reload() })
 */
type MoneyRow = {
  id?: string
  client_id?: string | null
  total_amount?: number | string | null
  remaining_amount?: number | string | null
  remaining_paid?: boolean | null
  stage?: string | null
  status?: string | null
  order_name?: string | null
  quantity?: number | null
}

/** Taqqoslaş kaliti: shu maydonlardan biri özgarsa — pul körsatkiçlari özgaradi */
export const ORDER_MONEY_COLUMNS = 'id, client_id, total_amount, remaining_amount, remaining_paid, stage, status, order_name, quantity'

const keyOf = (r: MoneyRow) => [
  r.client_id ?? '',
  Number(r.total_amount ?? 0),
  Number(r.remaining_amount ?? 0),
  r.remaining_paid ? 1 : 0,
  r.stage === 'cancelled' || r.status === 'cancelled' ? 'x' : '',
  r.order_name ?? '',
  r.quantity ?? '',
].join('|')

export function createOrderMoneyFilter() {
  const seen = new Map<string, string>()
  return {
    seed(rows: MoneyRow[] | null | undefined) {
      for (const r of rows || []) if (r.id) seen.set(r.id, keyOf(r))
    },
    /** true — hodisa pul körsatkiçlariga ta'sir qiladi (yangi/öçirilgan buyurtma yoki pulga oid maydon özgargan) */
    changed(payload: { eventType?: string; new?: MoneyRow | null; old?: MoneyRow | null }): boolean {
      if (payload.eventType === 'DELETE') {
        if (payload.old?.id) seen.delete(payload.old.id)
        return true
      }
      const row = payload.new
      if (!row?.id) return true
      const k = keyOf(row)
      const prev = seen.get(row.id)
      seen.set(row.id, k)
      if (payload.eventType === 'INSERT') return true
      // Avval körilmagan buyurtma — ehtiyot uçun yangilanadi
      return prev !== k
    },
  }
}
