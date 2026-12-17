import 'server-only'
import { serviceClient } from '@/lib/storage/access'
import { formatClientLabel } from '@/lib/orders/displayNumber'
import { logActivity, type ActivityAction } from '@/lib/activity/log'

// Moliya amallari Tarixga (activity_log) — kim, qaçon, qancha, kimdan/kimga. O'chirilganda yozuvning
// TO'LIQ nusxasi (va buyurtmalarga taqsimoti) details.snapshot'da qoladi — xato o'chirilgan bo'lsa tiklash mumkin.
// (2026-11-25: #Muzaffar0086 ning 2 110 000 so'mlik kirimi iz qoldirmay yo'qolgan edi.)

export type MoneyFacts = {
  /** Kirim yoki chiqim */
  type: 'income' | 'expense' | 'debt' | 'transfer'
  amount: number
  method?: 'cash' | 'card' | null
  date?: string | null
  description?: string | null
  clientId?: string | null
  /** Chiqim kategoriyasi (lib/finance/expenseCategories.ts kaliti) */
  expenseCategory?: string | null
  /** Tahrirlashda: oldingi qiymatlar */
  before?: { amount?: number; date?: string | null; description?: string | null; method?: string | null } | null
  /** O'chirishda: yozuvning to'liq nusxasi va taqsimoti */
  snapshot?: Record<string, unknown> | null
  allocations?: { order_id?: string; opening_id?: string; amount: number }[] | null
}

type Actor = { employeeId?: string | null; userId?: string | null; role?: string | null }

/** expenses qatoridan: kirim/chiqim, naqd/karta */
export function factsFromExpense(row: { category?: string | null; amount?: number | string | null; date?: string | null; description?: string | null; client_id?: string | null; expense_category?: string | null }) {
  const cat = String(row.category || '')
  return {
    type: cat.startsWith('income') ? 'income' : 'expense',
    amount: Math.abs(Number(row.amount) || 0),
    method: cat.endsWith('_cash') ? 'cash' : 'card',
    date: row.date ?? null,
    description: row.description ?? null,
    clientId: row.client_id ?? null,
    ...(row.expense_category ? { expenseCategory: row.expense_category } : {}),
  } as MoneyFacts
}

export async function logFinance(actor: Actor, action: Extract<ActivityAction, `finance_${string}` | `debt_${string}`>, m: MoneyFacts, requestId?: string | null) {
  let clientLabel: string | null = null
  if (m.clientId) {
    const { data } = await serviceClient().from('clients')
      .select('client_code, company_name, first_name, last_name').eq('id', m.clientId).maybeSingle()
    if (data) clientLabel = formatClientLabel(data as any, '—')
  }
  await logActivity({
    actor,
    action,
    order: { order_number: null, client_label: clientLabel, book_name: null },
    details: { money: m, ...(requestId ? { requestId } : {}) },
  })
}
