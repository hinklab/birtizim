import { serviceClient } from '@/lib/storage/access'
import { selectAll } from '@/lib/supabase/fetchAll'
import NewBookOrderPage, { type NewOrderInitial } from './NewOrderForm'

export const dynamic = 'force-dynamic'
export const fetchCache = 'force-no-store'
export const revalidate = 0

/**
 * Yangi buyurtma. Forma (NewOrderForm.tsx) brauzerda işlaydi; uning boşlanğiç ma'lumoti — mijozlar röyxati, menejer,
 * keyingi buyurtma raqami va narxlar — şu yerda, serverda PARALLEL tayyorlanadi (2026-12-14, tezlik 3-bosqiç).
 * Avval forma oçilgaç brauzerdan bazaga 4 ta sörov ketardi (mijozlar röyxati ~1 s). Xato bölsa — brauzer özi so'raydi.
 */
export default async function Page() {
  let initial: NewOrderInitial | undefined
  try {
    const db = serviceClient()
    const [clients, emp, ctr, rates] = await Promise.all([
      selectAll<any>((a, b) => db.from('clients').select('id, client_code, first_name, last_name, company_name, phone_primary, type, telegram_username, customer_segment').order('company_name', { ascending: true }).order('id').range(a, b)),
      db.from('employees').select('id').in('role', ['admin', 'manager', 'sales']).limit(1).maybeSingle(),
      db.from('order_counters').select('next_number').limit(1).maybeSingle(),
      db.from('price_settings').select('format, price_per_page, binding_fee').eq('product', 'kitob').eq('tariff', 'optimal'),
    ])
    if (!clients.error) {
      initial = {
        clients: clients.data || [],
        managerId: (emp.data as { id: string } | null)?.id ?? null,
        nextNumber: (ctr.data as { next_number: number } | null)?.next_number ?? null,
        rates: rates.error ? null : (rates.data as NewOrderInitial['rates']),
        generatedAt: Date.now(),
      }
    }
  } catch {
    initial = undefined
  }
  return <NewBookOrderPage initial={initial} />
}
