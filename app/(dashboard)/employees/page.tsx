import { getCurrentUser } from '@/lib/auth/currentUser'
import { loadEmployeesData } from '@/lib/employees/queries'
import { EmployeesClient } from '@/components/employees/EmployeesClient'

export const dynamic = 'force-dynamic'

/**
 * Xodimlar — ro'yxat va lavozimlar serverda, HTML bilan birga tayyorlanadi
 * (oldin: bo'sh sahifa ochilib, keyin brauzer alohida so'rardi — ~1–2 s aylanuvchi belgi).
 */
export default async function EmployeesPage() {
  const me = await getCurrentUser()
  const role = me?.role || ''
  if (!['admin', 'manager', 'sales'].includes(role)) {
    return <p className="p-6 text-slate-600">Bu bölim faqat admin, menejer va sotuvçi uçun.</p>
  }
  const { employees, positions } = await loadEmployeesData()
  return <EmployeesClient initialEmployees={employees} initialPositions={positions} canManage={role === 'admin'} generatedAt={Date.now()} />
}
