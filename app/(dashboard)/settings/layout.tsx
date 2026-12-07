import { redirect } from 'next/navigation'
import { getCurrentUser } from '@/lib/auth/currentUser'

/**
 * Sozlamalar — pechatnik va ishchi (bosmadan keyingi jarayon) uchun yopiq.
 * Ular chap menyuda bandni ko'rmaydi; manzilni qo'lda yozsa ham bu yerda Buyurtmalarga qaytariladi.
 * Profil (/profile) — alohida sahifa, hamma uchun ochiq.
 */
export default async function SettingsLayout({ children }: { children: React.ReactNode }) {
  const me = await getCurrentUser()
  if (!me) redirect('/login')
  if (['printer', 'worker'].includes((me.role || '').toLowerCase())) redirect('/dashboard')
  return <>{children}</>
}
