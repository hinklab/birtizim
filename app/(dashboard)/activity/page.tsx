import { getCurrentUser } from '@/lib/auth/currentUser'
import { ActivityClient } from '@/components/activity/ActivityClient'
import { serviceClient } from '@/lib/storage/access'
import { queryActivity, tashkentDaysAgo } from '@/lib/activity/query'

export const dynamic = 'force-dynamic'

/**
 * Tarix — kim, qachon, qaysi buyurtmada nima qildi. Faqat admin (Asoschi ham admin).
 * Odatiy oraliq (oxirgi 7 kun) shu yerda, serverda tayyorlanadi: sahifa ochilgach brauzer alohida so'rov yubormaydi.
 */
export default async function ActivityPage() {
  const me = await getCurrentUser()
  const role = (me?.role || '').toLowerCase()
  // 2026-12-01: hisobçiga Tarix kerak emas (egasi) — faqat admin
  if (role !== 'admin') {
    return <p className="p-6 text-slate-600">Tarix faqat admin uçun.</p>
  }
  const financeOnly = false
  const from = tashkentDaysAgo(6)
  const to = tashkentDaysAgo(0)
  const res = await queryActivity(serviceClient(), new URLSearchParams({ from, to, withStaff: '1', ...(financeOnly ? { kind: 'finance' } : {}) })).catch(() => null)
  const initial = res && res.ok ? { from, to, rows: res.rows, more: res.more, staff: res.staff || [], generatedAt: Date.now() } : undefined
  return <ActivityClient initial={initial} financeOnly={financeOnly} />
}
