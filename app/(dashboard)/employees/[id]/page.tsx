import Link from 'next/link'
import { getCurrentUser } from '@/lib/auth/currentUser'
import { loadEmployeeDetail } from '@/lib/employees/queries'
import { UUID_RE } from '@/lib/storage/access'
import { EmployeeDetailClient } from '@/components/employees/EmployeeDetailClient'

export const dynamic = 'force-dynamic'

/** Xodim sahifasi — ma'lumot serverda, HTML bilan birga (brauzerda kutish yo'q) */
export default async function EmployeePage({ params: paramsP }: { params: Promise<{ id: string }> }) {
  const params = await paramsP // Next 15: params — Promise (Tizim 9)
  const me = await getCurrentUser()
  const role = me?.role || ''
  // /employees/me — o'zining sahifasi (o'z braklari). Boshqa xodimlarnikini faqat admin/menejer/sotuvchi ko'radi
  const id = params.id === 'me' ? me?.employee?.id || '' : params.id
  const isSelf = Boolean(id) && me?.employee?.id === id
  if (!isSelf && !['admin', 'manager', 'sales'].includes(role)) {
    return <p className="p-6 text-slate-600">Siz faqat öz braklaringizni köra olasiz.</p>
  }
  const detail = UUID_RE.test(id) ? await loadEmployeeDetail(id) : null
  if (!detail) {
    return (
      <div className="p-6 space-y-2">
        <p className="text-slate-700">Xodim topilmadi — öçirilgan bölişi mumkin.</p>
        <Link href="/employees" className="text-blue-700 hover:underline">Xodimlar röyxatiga qaytiş</Link>
      </div>
    )
  }
  return (
    <EmployeeDetailClient initialEmployee={detail.employee} defects={detail.defects}
      canManage={role === 'admin' && !isSelf} canDeleteDefects={['admin', 'manager'].includes(role)} />
  )
}
