import { redirect } from 'next/navigation'
import { getFileActor } from '@/lib/storage/access'
import { supervisorAccess } from '@/lib/crm/team'
import { CallsPage } from '@/components/crm/CallsPage'

export const dynamic = 'force-dynamic'

// CRM → Qo'ng'iroqlar: Moi zvonki'dan ko'chirilgan hamma qo'ng'iroq va yozuvlar (admin va call center rahbari)
export default async function Page() {
  if (!(await supervisorAccess(await getFileActor()))) redirect('/leads')
  return <CallsPage />
}
