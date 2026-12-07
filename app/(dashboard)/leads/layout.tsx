import { redirect } from 'next/navigation'
import { getCurrentUser } from '@/lib/auth/currentUser'

/** CRM lidlari — menejerlar, asoschi va Admin paneli (admin roli). Boshqalar Kanbanga qaytariladi */
export default async function LeadsLayout({ children }: { children: React.ReactNode }) {
  const me = await getCurrentUser()
  if (!me) redirect('/login')
  if (!['admin', 'manager', 'uv'].includes((me.role || '').toLowerCase())) redirect('/dashboard')
  return <>{children}</>
}
