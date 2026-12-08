import Link from 'next/link'
import { HubGrid } from '@/components/layout/HubGrid'
import { redirect } from 'next/navigation'
import { getCurrentUser } from '@/lib/auth/currentUser'
import { MODULES, modulesForRole, moduleHome } from '@/lib/modules'
import { HubLogout } from '@/components/layout/HubLogout'
import { getCompanyConfig } from '@/lib/company/configServer'
import { Building2, SlidersHorizontal } from 'lucide-react'
import { currentCompany, isPlatformAdmin } from '@/lib/company/companyServer'

// Bosh ekran: kirgandan keyin bo'limlar (MES, CRM, POS, WMS, HR, Marketing) butun ekranda kartochka bo'lib turadi.
export default async function HubPage() {
  const me = await getCurrentUser()
  if (!me) redirect('/login?e=noaccess')

  // Kompaniya sozlamasi: admin o'chirgan bo'limlar xodimga yopiq ko'rinadi (kartochkasi turadi, bosilmaydi)
  const [company, org, platformAdmin] = await Promise.all([getCompanyConfig(), currentCompany(), isPlatformAdmin()])
  const isAdmin = String(me.role || '').toLowerCase() === 'admin'
  const allowed = modulesForRole(me.role, company)
  // Bitta bo'limga ruxsati bor xodim (masalan seh xodimi) — tanlash ekransiz to'g'ri o'sha bo'limga.
  // Admin doim bosh ekranni ko'radi — "Tizimni sozlaş" shu yerda
  if (!isAdmin && allowed.length === 1) redirect(moduleHome(allowed[0].id, me.role, company) || '/dashboard')
  if (!isAdmin && allowed.length === 0) redirect('/profile')

  const meta = me.user.user_metadata || {}
  const name = me.employee?.full_name || meta.full_name || me.user.email?.split('@')[0] || ''
  // Rol bo'yicha ko'rinadigan bo'limlar; sozlamada o'chirilgani — yopiq (locked)
  const byRole = modulesForRole(me.role)
  const cards = MODULES.filter((m) => byRole.some((a) => a.id === m.id))
    .map((m) => ({ ...m, locked: !allowed.some((a) => a.id === m.id), href: moduleHome(m.id, me.role, company) || '/' }))

  return (
    <div className="hub min-h-screen flex flex-col bg-[#E4E4E2] text-[#373435]">
      <header className="flex items-center justify-between gap-4 bg-white px-5 sm:px-8 h-16 flex-shrink-0">
        <div className="flex min-w-0 items-center gap-3">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/brand/birtizim-logo.svg" alt="birtizim" className="hub-logo h-7 w-auto" />
          {/* Kompaniya nomi — birtizim'ning o'zida ko'rsatilmaydi */}
          {org && org.slug !== 'birtizim' && <span className="truncate border-l border-[#E4E4E2] pl-3 text-[15px] font-bold">{org.name}</span>}
        </div>
        <div className="flex items-center gap-1 min-w-0">
          {platformAdmin && (
            <Link href="/kompaniyalar" className="inline-flex items-center gap-2 rounded-md px-2.5 py-1.5 text-sm font-semibold text-[#373435] hover:bg-[#F5F5F4] transition-colors">
              <Building2 className="h-4 w-4" aria-hidden="true" /><span className="hidden sm:inline">Kompaniyalar</span>
            </Link>
          )}
          {isAdmin && (
            <Link href="/tizim" className="inline-flex items-center gap-2 rounded-md px-2.5 py-1.5 text-sm font-semibold text-[#373435] hover:bg-[#F5F5F4] transition-colors">
              <SlidersHorizontal className="h-4 w-4" aria-hidden="true" /><span className="hidden sm:inline">Tizimni sozlaş</span>
            </Link>
          )}
          <Link href="/profile" className="min-w-0 truncate rounded-md px-2.5 py-1.5 text-sm font-medium text-[#373435] hover:bg-[#F5F5F4] transition-colors">
            {name}
          </Link>
          <HubLogout />
        </div>
      </header>

      {/* Kartochkalar orasidagi chiziq — to'rning 1 px oralig'idan ko'rinadigan fon */}
      <main>
        <h1 className="sr-only">Bölimlar</h1>
        <HubGrid cards={cards} />
      </main>
    </div>
  )
}
