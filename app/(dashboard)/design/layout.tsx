import { redirect } from 'next/navigation'
import { getCurrentUser } from '@/lib/auth/currentUser'

/** Dizayn bo'limi — menejer, sotuvchi, admin va dizayner (2026-12-02); UV xodim — faqat UV buyurtmalar (2026-12-07) */
export default async function DesignLayout({ children }: { children: React.ReactNode }) {
  const me = await getCurrentUser()
  if (!me) redirect('/login')
  if (!['admin', 'manager', 'sales', 'designer', 'uv'].includes((me.role || '').toLowerCase())) redirect('/dashboard')
  return <>{children}</>
}
