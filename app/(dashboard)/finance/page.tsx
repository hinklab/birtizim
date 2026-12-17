import { redirect } from 'next/navigation'
import { selectAll } from '@/lib/supabase/fetchAll'
import { getCurrentUser } from '@/lib/auth/currentUser'
import { serviceClient } from '@/lib/storage/access'
import { loadOpeningBalances } from '@/lib/finance/openingBalances'
import FinanceClient, { type FinanceInitial } from './FinanceClient'

export const dynamic = 'force-dynamic'
// Bazaga so'rovlar keshlanmaydi (Mijozlar sahifasidagi kabi)
export const fetchCache = 'force-no-store'
export const revalidate = 0

const OPENING_ROLES = ['admin', 'manager', 'accountant'] // /api/finance/opening-balances bilan bir xil

/**
 * Moliya. Rol serverda aniqlanadi (layout.tsx kirishni tekshiradi):
 * umumiy tushum va savdo ko'rsatkichlari (kunlik/oylik jami, Kunlik savdo, kalendar) — faqat admin (Asoschi ham admin) va hisobçi.
 *
 * Ma'lumot (kirim-çiqim, buyurtmalar, mijozlar, boşlanğiç qoldiqlar) şu yerda, serverda PARALLEL tayyorlanadi:
 * sahifa oçilgaç brauzer bazaga 4 ta alohida sörov yubormaydi (2026-12-14, tezlik 3-bosqiç). Xato bölsa — brauzer özi so'raydi.
 */
export default async function FinancePage() {
  const me = await getCurrentUser()
  // Call center rahbari moliyaga kirmaydi (bazadagi roli menejer bo'lsa ham)
  if ((me as any)?.supervisor) redirect('/leads/rahbar')
  // Call center operatori ham moliyaga kirmaydi (2026-12-15)
  if ((me as any)?.navRole === 'cc_operator') redirect('/leads')
  const role = (me?.role || '').toLowerCase()

  let initial: FinanceInitial | undefined
  try {
    const db = serviceClient()
    const openingsP = OPENING_ROLES.includes(role)
      ? loadOpeningBalances(db).then(async (balances) => {
          const ids = Array.from(new Set(balances.map((b) => b.client_id)))
          const byId = new Map<string, unknown>()
          if (ids.length) {
            const { data } = await db.from('clients').select('id, client_code, first_name, last_name, company_name, phone_primary').in('id', ids)
            for (const c of data || []) byId.set(c.id as string, c)
          }
          return balances.map((b) => ({ ...b, client: byId.get(b.client_id) ?? null }))
        }).catch(() => [] as any[])
      : Promise.resolve([] as any[])
    const [clients, orders, expenses, openings] = await Promise.all([
      selectAll<any>((a, b) => db.from('clients').select('id, client_code, first_name, last_name, company_name, notes').order('created_at', { ascending: false }).order('id').range(a, b)),
      selectAll<any>((a, b) => db.from('orders')
        .select('id, order_number, telegram_card_no, order_name, quantity, total_amount, remaining_amount, remaining_paid, created_at, client_id, stage, status, order_items(quantity, unit_price), client:clients(id, client_code, first_name, last_name, company_name, phone_primary)')
        .not('status', 'eq', 'cancelled').neq('stage', 'cancelled').order('created_at', { ascending: false }).order('id').range(a, b)),
      selectAll<any>((a, b) => db.from('expenses').select('*').order('created_at', { ascending: false }).order('id').range(a, b)),
      openingsP,
    ])
    if (!clients.error && !orders.error && !expenses.error) {
      initial = { clients: clients.data || [], orders: orders.data || [], expenses: expenses.data || [], openings, generatedAt: Date.now() }
    }
  } catch {
    initial = undefined // brauzer o'zi so'raydi
  }
  return <FinanceClient canSeeTotals={['admin', 'accountant'].includes(role)} role={role} initial={initial} />
}
