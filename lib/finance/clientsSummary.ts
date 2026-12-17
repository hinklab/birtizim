import 'server-only'
import type { SupabaseClient } from '@supabase/supabase-js'
import { selectAll, selectAllIn } from '@/lib/supabase/fetchAll'
import { loadOpeningBalances } from './openingBalances'

// Mijozlar moliyasi — serverda, bitta so'rov to'plamida hisoblanadi (brauzer har mijozni alohida hisoblamaydi).
// /api/finance/clients-summary va Mijozlar bazasi sahifasi (birinchi ochilishda, serverda) shu hisobdan foydalanadi.
//  • orders    — bekor qilinmagan buyurtmalar soni;  ordersSum — ularning narxi jami
//  • debt      — to'lanmagan qoldiq (buyurtmalar qarzi + boshlang'ich qoldiq qarzi);  paid = ordersSum − buyurtmalar qarzi
//  • spent     — mijozning kassaga kirimlari jami (karta + naqd)
//  • credit    — avans: kirimlardan hech bir buyurtmaga taqsimlanmagan qismi + boshlang'ich avans (manfiy qoldiq)
//  • openingSum — boshlang'ich qoldiq qarzlari (tizimdan oldingi buyurtmalar) jami — VIP "Umumiy summa"ga qo'shiladi
//  • lastActivity — oxirgi buyurtma yoki to'lov vaqti (faol/nofaol holati uchun)

export type ClientFinanceSummary = { orders: number; ordersSum: number; debt: number; paid: number; spent: number; credit: number; lastActivity: string | null; openingSum?: number }
export type IncomeRow = { id: string; client_id: string; amount: number; category: string; date: string | null; description: string | null; created_at: string | null }

const later = (a: string | null, b: string | null) => (!a ? b : !b ? a : (a > b ? a : b))
/** Bazadagi zonasiz vaqt UTC deb o'qiladi */
const iso = (ts: string | null | undefined) => (!ts ? null : /Z$|[+-]\d\d:?\d\d$/.test(ts) ? ts : `${ts}Z`)

export const debtOf = (o: { remaining_paid: boolean | null; remaining_amount: number | null; total_amount: number | null }) =>
  o.remaining_paid ? 0 : Math.max(0, Number(o.remaining_amount ?? o.total_amount) || 0)

export async function clientsFinance(db: SupabaseClient, clientId?: string) {
  // Sahifalab: baza bitta so'rovda 1000 qatordan ortiq bermaydi — aks holda qarz va savdo jimgina kam chiqardi (Tizim 2)
  const ordersP = selectAll<any>((a, b) => {
    const q = db
      .from('orders')
      .select('id, order_number, telegram_card_no, order_name, client_id, total_amount, remaining_amount, remaining_paid, created_at')
      .not('client_id', 'is', null)
      .neq('stage', 'cancelled')
      .not('status', 'eq', 'cancelled')
    return (clientId ? q.eq('client_id', clientId) : q).order('created_at', { ascending: true }).order('id').range(a, b)
  })
  const incomesP = selectAll<IncomeRow>((a, b) => {
    const q = db
      .from('expenses')
      .select('id, client_id, amount, category, date, description, created_at')
      .not('client_id', 'is', null)
      .in('category', ['income', 'income_cash'])
    return (clientId ? q.eq('client_id', clientId) : q).order('date', { ascending: false }).order('id').range(a, b)
  })
  const [orders, incomes, openings] = await Promise.all([ordersP, incomesP, loadOpeningBalances(db, clientId)])
  if (orders.error || incomes.error) throw new Error((orders.error || incomes.error)!.message)

  const incomeRows = (incomes.data || []) as IncomeRow[]
  // Kirimlardan buyurtmalarga taqsimlangani — avansni hisoblash uchun (bo'laklar PARALLEL)
  const allocated = new Map<string, number>()
  if (incomeRows.length) {
    const { data, error } = await selectAllIn<{ expense_id: string; amount: number }>(incomeRows.map((e) => e.id), (ids, a, b) =>
      db.from('payments').select('expense_id, amount').in('expense_id', ids).order('id').range(a, b))
    if (error) throw new Error(error.message)
    for (const p of data || []) allocated.set(p.expense_id, (allocated.get(p.expense_id) || 0) + Number(p.amount || 0))
  }

  const map = new Map<string, ClientFinanceSummary>()
  const get = (id: string) => {
    let s = map.get(id)
    if (!s) { s = { orders: 0, ordersSum: 0, debt: 0, paid: 0, spent: 0, credit: 0, lastActivity: null }; map.set(id, s) }
    return s
  }
  for (const o of (orders.data || []) as any[]) {
    const s = get(o.client_id)
    const total = Math.max(0, Number(o.total_amount) || 0)
    s.orders += 1
    s.ordersSum += total
    s.debt += debtOf(o)
    s.lastActivity = later(s.lastActivity, iso(o.created_at))
  }
  for (const e of incomeRows) {
    const s = get(e.client_id)
    const amount = Math.abs(Number(e.amount) || 0)
    s.spent += amount
    s.credit += Math.max(0, amount - (allocated.get(e.id) || 0))
    s.lastActivity = later(s.lastActivity, e.date ? `${e.date}T12:00:00Z` : iso(e.created_at))
  }
  for (const s of Array.from(map.values())) s.paid = Math.max(0, s.ordersSum - s.debt)
  // Boshlang'ich qoldiq: qarzi debt'ga, avansi credit'ga qo'shiladi ("To'langan" ga ta'sir qilmaydi)
  for (const ob of openings) {
    const s = get(ob.client_id)
    s.debt += ob.remaining
    s.credit += ob.credit
    if (ob.amount > 0) s.openingSum = (s.openingSum || 0) + ob.amount
  }

  return { map, orders: (orders.data || []) as any[], incomeRows, allocated, openings }
}
