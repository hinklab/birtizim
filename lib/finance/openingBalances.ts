import 'server-only'
import type { SupabaseClient } from '@supabase/supabase-js'
import { selectAll, selectAllIn } from '@/lib/supabase/fetchAll'

// Mijozlarning boshlang'ich qoldig'i (jadval: client_opening_balances, migratsiya 20261219).
//  amount > 0 — oldingi oylardan qolgan qarz; amount < 0 — mijozning bizdagi puli (avans).
//  paid — shu qoldiqqa taqsimlangan kirimlar (payments.opening_balance_id); remaining = amount − paid (qarz uchun).
// Migratsiya hali qo'llanmagan bo'lsa — bo'sh ro'yxat qaytadi (sahifalar avvalgidek ishlaydi).

export type OpeningBalance = {
  id: string
  client_id: string
  amount: number
  as_of: string
  note: string
  paid: number
  /** qarz bo'lsa — to'lanmagan qismi (≥0); avans bo'lsa — 0 */
  remaining: number
  /** avans bo'lsa — mijozning bizdagi puli (≥0) */
  credit: number
}

export const OPENING_LABEL = 'Qoldiq'

const missingTable = (msg: string) => /client_opening_balances|opening_balance_id|schema cache|does not exist/.test(msg)

export async function loadOpeningBalances(db: SupabaseClient, clientId?: string): Promise<OpeningBalance[]> {
  const { data, error } = await selectAll<any>((a, b) => {
    const q = db.from('client_opening_balances').select('id, client_id, amount, as_of, note')
    return (clientId ? q.eq('client_id', clientId) : q).order('as_of', { ascending: true }).order('id').range(a, b)
  })
  if (error) {
    if (missingTable(error.message)) return []
    throw new Error(error.message)
  }
  const rows = (data || []) as { id: string; client_id: string; amount: number; as_of: string; note: string }[]
  const paid = new Map<string, number>()
  if (rows.length) {
    const { data: pays, error: pErr } = await selectAllIn<any>(rows.map((r) => r.id), (ids, a, b) =>
      db.from('payments').select('opening_balance_id, amount').in('opening_balance_id', ids).order('id').range(a, b))
    if (pErr) throw new Error(pErr.message)
    for (const p of (pays || []) as { opening_balance_id: string; amount: number }[]) {
      paid.set(p.opening_balance_id, (paid.get(p.opening_balance_id) || 0) + Number(p.amount || 0))
    }
  }
  return rows.map((r) => {
    const amount = Number(r.amount) || 0
    const p = paid.get(r.id) || 0
    return {
      id: r.id,
      client_id: r.client_id,
      amount,
      as_of: r.as_of,
      note: r.note,
      paid: p,
      remaining: amount > 0 ? Math.max(0, amount - p) : 0,
      credit: amount < 0 ? -amount : 0,
    }
  })
}
