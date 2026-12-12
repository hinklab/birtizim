import { redirect } from 'next/navigation'
import { getCurrentUser } from '@/lib/auth/currentUser'
import { SalesAnalytics } from '@/components/crm/SalesAnalytics'

export const dynamic = 'force-dynamic'

// CRM → Analitika (faqat admin): savdo paneli — lib/crm/salesAnalytics.ts
export default async function AnalyticsPage() {
  const me = await getCurrentUser()
  // Admin va call center rahbari (rahbar — faqat ko'radi, rejani o'zgartirmaydi)
  if ((me?.role || '').toLowerCase() !== 'admin' && !(me as any)?.supervisor) redirect('/leads')
  return <SalesAnalytics />
}
