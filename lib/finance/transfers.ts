import 'server-only'
import { serviceClient } from '@/lib/storage/access'
import { selectAll } from '@/lib/supabase/fetchAll'

// O'tkazmalar (naqd ↔ karta) — qoldiq va naqd kassa hisoblari uchun. Jadval: finance_transfers.
// Jadval hali yaratilmagan bo'lsa — o'tkazma yo'q deb hisoblanadi (asosiy hisob to'xtamasin).

export type TransferDir = 'cash_to_card' | 'card_to_cash'
export type TransferRow = { id: string; date: string; direction: TransferDir; amount: number; note: string | null; created_at: string }

/** Sana oralig'idagi o'tkazmalar (from, to — ikkalasi ham kiradi; null — chegarasiz) */
export async function transfersBetween(from: string | null, to: string | null): Promise<TransferRow[]> {
  const { data, error } = await selectAll<any>((a, b) => {
    let q = serviceClient().from('finance_transfers').select('id, date, direction, amount, note, created_at')
    if (from) q = q.gte('date', from)
    if (to) q = q.lte('date', to)
    return q.order('date').order('id').range(a, b)
  })
  if (error) return []
  return ((data || []) as any[]).map((r) => ({ ...r, amount: Number(r.amount) || 0 }))
}

/** Naqd kassaga ta'siri: karta → naqd (+), naqd → karta (−). Kartaga — teskarisi */
export const cashEffect = (t: Pick<TransferRow, 'direction' | 'amount'>) => (t.direction === 'card_to_cash' ? t.amount : -t.amount)
