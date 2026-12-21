import Link from 'next/link'
import { HubGrid } from '@/components/layout/HubGrid'
import { redirect } from 'next/navigation'
import { getCurrentUser } from '@/lib/auth/currentUser'
import { MODULES, modulesForRole, moduleHome } from '@/lib/modules'
import { HubLogout } from '@/components/layout/HubLogout'
import { getCompanyConfig } from '@/lib/company/configServer'
import { Building2, LogIn, SlidersHorizontal, Settings } from 'lucide-react'
import { currentCompany, isPlatformAdmin } from '@/lib/company/companyServer'
import { createClient } from '@/lib/supabase/server'

// Kirmagan odamning bosh ekrani: hamma bölim kartochkasi, har biri login sahifasiga (qaysi bölimga kirişi bilan)
function GuestHub() {
  const cards = MODULES.map((m) => ({ ...m, href: `/login?bolim=${m.id}` }))
  return (
    <div className="hub min-h-screen min-h-[100dvh] flex flex-col bg-[#E4E4E2] text-[#373435]">
      <header className="flex items-center justify-between gap-4 bg-white px-4 sm:px-8 h-16 flex-shrink-0">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/brand/birtizim-logo.svg" alt="1tizim" className="hub-logo h-6 sm:h-7 w-auto" />
        <Link href="/login" className="inline-flex h-9 items-center gap-2 rounded-md bg-[#373435] px-4 text-sm font-semibold text-white hover:bg-[#4a4748] transition-colors outline-none focus-visible:ring-2 focus-visible:ring-slate-400 focus-visible:ring-offset-2">
          <LogIn className="h-4 w-4" aria-hidden="true" />Kiriş
        </Link>
      </header>
      <main className="flex flex-1 flex-col">
        <h1 className="sr-only">Bölimlar</h1>
        <HubGrid cards={cards} guest />
      </main>
    </div>
  )
}

// Bosh ekran: kirgandan keyin bo'limlar (MES, CRM, POS, WMS, HR, Marketing) butun ekranda kartochka bo'lib turadi.
export default async function HubPage({ searchParams: spP }: { searchParams: Promise<{ bolim?: string }> }) {
  const searchParams = await spP // Next 15: Promise (Tizim 9)
  const me = await getCurrentUser()
  if (!me) {
    // Kirmagan odam — bölimlar kartochkasi va "Kiriş"; sessiya bor-u, xodim yozuvi yöq — eski tartib (izoh bilan login)
    const { data: { user } } = await (await createClient()).auth.getUser()
    if (user) redirect('/login?e=noaccess')
    return <GuestHub />
  }

  // Kompaniya sozlamasi: admin o'chirgan bo'limlar xodimga yopiq ko'rinadi (kartochkasi turadi, bosilmaydi)
  const [company, org, platformAdmin] = await Promise.all([getCompanyConfig(), currentCompany(), isPlatformAdmin()])
  const isAdmin = String(me.role || '').toLowerCase() === 'admin'
  // Menyu roli: call center rahbari uchun alohida profil (faqat CRM) — lib/auth/currentUser.ts
  const navRole = (me as any).navRole || me.role
  const allowed = modulesForRole(navRole, company)
  // Loginga bölim kartochkasidan kelgan (?bolim=crm) — öşa bölimga; ruxsati yöq bölsa bosh ekran qoladi
  const wanted = allowed.find((m) => m.id === searchParams?.bolim)
  if (wanted) redirect(moduleHome(wanted.id, navRole, company) || '/')
  // Bitta bo'limga ruxsati bor xodim (masalan seh xodimi) — tanlash ekransiz to'g'ri o'sha bo'limga.
  // Admin doim bosh ekranni ko'radi — "Sozlamalar" (bosh adminga "Tizimni sozlaş" ham) shu yerda
  if (!isAdmin && allowed.length === 1) redirect(moduleHome(allowed[0].id, navRole, company) || '/dashboard')
  if (!isAdmin && allowed.length === 0) redirect('/profile')

  const meta = me.user.user_metadata || {}
  const name = me.employee?.full_name || meta.full_name || me.user.email?.split('@')[0] || ''
  const avatarUrl: string = meta.avatar_url || ''
  const initials = name.split(/\s+/).filter(Boolean).slice(0, 2).map((w: string) => w[0]?.toUpperCase()).join('') || '?'
  // Rol bo'yicha ko'rinadigan bo'limlar; sozlamada o'chirilgani — yopiq (locked)
  const byRole = modulesForRole(navRole)
  const cards = MODULES.filter((m) => byRole.some((a) => a.id === m.id))
    .map((m) => ({ ...m, locked: !allowed.some((a) => a.id === m.id), href: moduleHome(m.id, navRole, company) || '/' }))

  return (
    <div className="hub min-h-screen min-h-[100dvh] flex flex-col bg-[#E4E4E2] text-[#373435]">
      <header className="flex items-center justify-between gap-2 sm:gap-4 bg-white px-4 sm:px-8 h-16 flex-shrink-0">
        <div className="flex min-w-0 items-center gap-2.5 sm:gap-3">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/brand/birtizim-logo.svg" alt="1tizim" className="hub-logo h-6 sm:h-7 w-auto flex-shrink-0" />
          {/* Kompaniya nomi — birtizim'ning o'zida ko'rsatilmaydi. Telefonda ikki qatorga tuşa oladi (kesilmasin) */}
          {org && org.slug !== 'birtizim' && <span className="min-w-0 border-l border-[#E4E4E2] pl-2.5 sm:pl-3 text-[length:calc(15*var(--px))] font-bold leading-tight line-clamp-2 sm:truncate">{org.name}</span>}
        </div>
        <div className="flex items-center gap-0.5 sm:gap-1 flex-shrink-0">
          {platformAdmin && (
            <Link href="/kompaniyalar" className="inline-flex items-center gap-2 rounded-md px-2.5 py-1.5 text-sm font-semibold text-[#373435] hover:bg-[#F5F5F4] transition-colors">
              <Building2 className="h-4 w-4" aria-hidden="true" /><span className="hidden sm:inline">Kompaniyalar</span>
            </Link>
          )}
          {/* Bo'limlarni yoqish — faqat birtizim bosh admini; kompaniya admini — umumiy sozlamalar (2026-12-10) */}
          {isAdmin && platformAdmin && (
            <Link href="/tizim" className="inline-flex items-center gap-2 rounded-md px-2.5 py-1.5 text-sm font-semibold text-[#373435] hover:bg-[#F5F5F4] transition-colors">
              <SlidersHorizontal className="h-4 w-4" aria-hidden="true" /><span className="hidden sm:inline">Tizimni sozlaş</span>
            </Link>
          )}
          {isAdmin && (
            <Link href="/settings?bolim=all" className="inline-flex items-center gap-2 rounded-md px-2.5 py-1.5 text-sm font-semibold text-[#373435] hover:bg-[#F5F5F4] transition-colors">
              <Settings className="h-4 w-4" aria-hidden="true" /><span className="hidden sm:inline">Sozlamalar</span>
            </Link>
          )}
          {/* Profil: telefonda faqat avatar (ism joy olib, kompaniya nomini kesib qöyardi), kompyuterda — avatar va ism */}
          <Link href="/profile" title={name} aria-label={`Profil: ${name}`} className="inline-flex max-w-[14rem] items-center gap-2 rounded-full p-1 sm:pr-3 text-sm font-medium text-[#373435] hover:bg-[#F5F5F4] transition-colors">
            {avatarUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={avatarUrl} alt="" className="h-8 w-8 flex-shrink-0 rounded-full object-cover" />
            ) : (
              <span aria-hidden="true" className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-full bg-[#373435] text-xs font-semibold text-white">{initials}</span>
            )}
            <span className="hidden sm:block truncate">{name}</span>
          </Link>
          <HubLogout />
        </div>
      </header>

      {/* Kartochkalar orasidagi chiziq — to'rning 1 px oralig'idan ko'rinadigan fon */}
      <main className="flex flex-1 flex-col">
        <h1 className="sr-only">Bölimlar</h1>
        <HubGrid cards={cards} />
      </main>
    </div>
  )
}
