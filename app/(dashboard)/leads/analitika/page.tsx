import { redirect } from 'next/navigation'
import { getCurrentUser } from '@/lib/auth/currentUser'
import { SalesAnalytics } from '@/components/crm/SalesAnalytics'

export const dynamic = 'force-dynamic'

// CRM → Analitika (faqat admin): savdo paneli — lib/crm/salesAnalytics.ts
export default async function AnalyticsPage() {
  const me = await getCurrentUser()
  if ((me?.role || '').toLowerCase() !== 'admin') redirect('/leads')
  return <SalesAnalytics />
}
