import { cookies } from 'next/headers'
import { DashboardShell } from '@/components/layout/dashboard-shell'
import { redirect } from 'next/navigation'
import { getCurrentUser } from '@/lib/auth/currentUser'
import { requestCompanyId, serviceClient } from '@/lib/storage/access'
import { getCompanyConfig } from '@/lib/company/configServer'
import { companyServices } from '@/lib/company/integrations'

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode
}) {
  // Sahifa ham shu funksiyani chaqiradi — so'rov davomida bir marta bajariladi (React cache)
  const me = await getCurrentUser()
  if (!me) {
    // Middleware login qilmaganlarni oldinroq to'xtatadi — bu yerga faqat xodim yozuvi yöq/bloklangan akkaunt keladi
    redirect('/login?e=noaccess')
  }
  const { user, employee, positionName } = me
  // Menyu roli (call center rahbari — 'cc_supervisor'); server tekshiruvlari bazadagi rol bilan qoladi
  const role = (me as any).navRole || me.role
  // Kompaniya sozlamasi: yoqilgan bo'limlar, menyu bandlari va qo'shimchalar
  const companyPromise = getCompanyConfig()
  // ManyChat sahifasi (suhbat havolalari) — kompaniyaning Tashqi ulanishlaridan; maxfiy kalitlar brauzerga chiqmaydi
  const manychatPromise = companyServices().then((s) => s.manychatPage).catch(() => null)

  const cookieStore = await cookies()
  const sidebarOpenCookie = cookieStore.get('sidebar_open')
  const initialOpen = sidebarOpenCookie !== undefined ? sidebarOpenCookie.value === 'true' : true

  const metadata = user.user_metadata || {}
  const fullName = employee?.full_name || metadata.full_name || ''
  const phone = employee?.phone || metadata.phone || ''
  const avatarUrl = metadata.avatar_url || ''
  // 'none' — xodim orqa fon rasmini öçirgan (Profil → Orqa fon); rasm özi saqlanib turadi
  const backgroundUrl = metadata.background_off ? 'none' : ((metadata.background_url as string | null) || '')
  const employeeId = employee?.id || metadata.employee_id || undefined
  // PIN qulfi yoqilganmi — sahifa bilan birga keladi (oldin har ochilishda brauzer /api/pin ni alohida so'rardi, ~0.4 s).
  // Xato bo'lsa null — PinGate eski yo'l bilan o'zi so'raydi
  let pinEnabled: boolean | null = null
  if (employee?.id) {
    const { data, error } = await serviceClient().from('employee_pins').select('employee_id').eq('employee_id', employee.id).maybeSingle()
    if (!error) pinEnabled = Boolean(data)
  } else {
    pinEnabled = false
  }
  const printPrinters = Array.isArray(metadata.print_printers)
    ? (metadata.print_printers as unknown[]).filter((p): p is string => p === 'riso' || p === 'epson')
    : undefined

  const sidebarUser = {
    id: user.id,
    name: fullName || user.email?.split('@')[0] || 'Foydalanuvçi',
    fullName: fullName || user.email?.split('@')[0] || 'Foydalanuvçi',
    email: user.email || '',
    phone: phone || '',
    role,
    avatarUrl: avatarUrl || '',
    backgroundUrl,
    employeeId: employeeId,
    position: positionName || undefined,
    pinEnabled,
    companyId: requestCompanyId(),
    printPrinters: printPrinters?.length ? printPrinters : ['riso', 'epson'], // /api/user/prefs bilan bir xil standart
  }

  return (
    <DashboardShell user={sidebarUser} company={await companyPromise} manychatPage={await manychatPromise} initialOpen={initialOpen}>
      {children}
    </DashboardShell>
  )
}
