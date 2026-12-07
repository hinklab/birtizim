import { redirect } from 'next/navigation'
import { getCurrentUser } from '@/lib/auth/currentUser'

/**
 * Moliya — admin (Asoschi ham) va menejer. Boshqalar chap menyuda bandni ko'rmaydi; manzilni qo'lda yozsa ham bu yerda qaytariladi.
 */
export default async function FinanceLayout({ children }: { children: React.ReactNode }) {
  const me = await getCurrentUser()
  if (!me) redirect('/login')
  if (!['admin', 'manager', 'accountant'].includes((me.role || '').toLowerCase())) redirect('/dashboard')
  return <>{children}</>
}
