import { redirect } from 'next/navigation'
import { getCurrentUser } from '@/lib/auth/currentUser'
import { getCompanyConfig } from '@/lib/company/configServer'
import { SetupWizard } from '@/components/company/SetupWizard'
import { isPlatformAdmin } from '@/lib/company/companyServer'

export const dynamic = 'force-dynamic'

// "Tizimni sozlaş": kompaniyaga qaysi bo'limlar, menyu bandlari va qo'shimchalar kerakligini admin belgilaydi.
export default async function SetupPage() {
  const me = await getCurrentUser()
  if (!me) redirect('/login?e=noaccess')
  // Bo'limlarni yoqish/o'chirish — faqat birtizim bosh admini (kompaniya admini o'zi yoqa olmaydi, 2026-12-10)
  if (String(me.role || '').toLowerCase() !== 'admin' || !(await isPlatformAdmin())) redirect('/')
  return <SetupWizard initial={await getCompanyConfig()} />
}
