import { redirect } from 'next/navigation'
import { getCurrentUser } from '@/lib/auth/currentUser'

/**
 * Mijozlar bazasi — admin (Asoschi ham), menejer va sotuvchi.
 * Dizayner, pechatnik va bosmadan keyingi jarayon xodimlari ko'rmaydi; manzilni qo'lda yozsa ham bu yerda qaytariladi.
 */
export default async function ClientsLayout({ children }: { children: React.ReactNode }) {
  const me = await getCurrentUser()
  if (!me) redirect('/login')
  if (!['admin', 'manager', 'sales', 'accountant'].includes((me.role || '').toLowerCase())) redirect('/dashboard')
  return <>{children}</>
}
