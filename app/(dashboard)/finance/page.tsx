import { getCurrentUser } from '@/lib/auth/currentUser'
import FinanceClient from './FinanceClient'

/**
 * Moliya. Rol serverda aniqlanadi (layout.tsx kirishni tekshiradi):
 * umumiy tushum va savdo ko'rsatkichlari (kunlik/oylik jami, Kunlik savdo, kalendar) — faqat admin (Asoschi ham admin) va hisobçi.
 */
export default async function FinancePage() {
  const me = await getCurrentUser()
  const role = (me?.role || '').toLowerCase()
  return <FinanceClient canSeeTotals={['admin', 'accountant'].includes(role)} role={role} />
}
