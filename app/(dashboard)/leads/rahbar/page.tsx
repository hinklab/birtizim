import { redirect } from 'next/navigation'
import { getFileActor } from '@/lib/storage/access'
import { supervisorAccess } from '@/lib/crm/team'
import { SupervisorPanel } from '@/components/crm/SupervisorPanel'

export const dynamic = 'force-dynamic'

// CRM → Rahbar paneli: admin va call center rahbari (crm_settings 'crm_team') — lib/crm/team.ts
export default async function SupervisorPage() {
  if (!(await supervisorAccess(await getFileActor()))) redirect('/leads')
  return <SupervisorPanel />
}
