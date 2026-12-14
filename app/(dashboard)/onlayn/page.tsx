import { redirect } from 'next/navigation'
import { getFileActor } from '@/lib/storage/access'
import { supervisorAccess } from '@/lib/crm/team'
import { OnlineReport } from '@/components/presence/OnlineReport'

export const dynamic = 'force-dynamic'

// HR → Onlayn vaqt: admin (Asoschi ham admin) — hamma xodim; call center rahbari — faqat operatorlari (egasi, 14.12)
export default async function Page() {
  if (!(await supervisorAccess(await getFileActor()))) redirect('/')
  return <OnlineReport />
}
