import { redirect } from 'next/navigation'
import { getCurrentUser } from '@/lib/auth/currentUser'
import { getCompanyConfig } from '@/lib/company/configServer'
import { SetupWizard } from '@/components/company/SetupWizard'

export const dynamic = 'force-dynamic'

// "Tizimni sozlaş": kompaniyaga qaysi bo'limlar, menyu bandlari va qo'shimchalar kerakligini admin belgilaydi.
export default async function SetupPage() {
  const me = await getCurrentUser()
  if (!me) redirect('/login?e=noaccess')
  if (String(me.role || '').toLowerCase() !== 'admin') redirect('/')
  return <SetupWizard initial={await getCompanyConfig()} />
}
