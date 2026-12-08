import Link from 'next/link'
import { HubGrid } from '@/components/layout/HubGrid'
import { redirect } from 'next/navigation'
import { getCurrentUser } from '@/lib/auth/currentUser'
import { MODULES, modulesForRole, moduleHome } from '@/lib/modules'
import { HubLogout } from '@/components/layout/HubLogout'

// Bosh ekran: kirgandan keyin bo'limlar (MES, CRM, POS, WMS, HR, Marketing) butun ekranda kartochka bo'lib turadi.
export default async function HubPage() {
  const me = await getCurrentUser()
  if (!me) redirect('/login?e=noaccess')

  const allowed = modulesForRole(me.role)
  // Bitta bo'limga ruxsati bor xodim (masalan seh xodimi) — tanlash ekransiz to'g'ri o'sha bo'limga
  if (allowed.length === 1) redirect(moduleHome(allowed[0].id, me.role) || '/dashboard')
  if (allowed.length === 0) redirect('/profile')

  const meta = me.user.user_metadata || {}
  const name = me.employee?.full_name || meta.full_name || me.user.email?.split('@')[0] || ''
  const cards = MODULES.filter((m) => allowed.some((a) => a.id === m.id))

  return (
    <div className="hub min-h-screen flex flex-col bg-[#E4E4E2] text-[#373435]">
      <header className="flex items-center justify-between gap-4 bg-white px-5 sm:px-8 h-16 flex-shrink-0">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/brand/birtizim-logo.svg" alt="birtizim" className="hub-logo h-7 w-auto" />
        <div className="flex items-center gap-1 min-w-0">
          <Link href="/profile" className="min-w-0 truncate rounded-md px-2.5 py-1.5 text-sm font-medium text-[#373435] hover:bg-[#F5F5F4] transition-colors">
            {name}
          </Link>
          <HubLogout />
        </div>
      </header>

      {/* Kartochkalar orasidagi chiziq — to'rning 1 px oralig'idan ko'rinadigan fon */}
      <main>
        <h1 className="sr-only">Bölimlar</h1>
        <HubGrid cards={cards.map((m) => ({ ...m, href: moduleHome(m.id, me.role) || '/' }))} />
      </main>
    </div>
  )
}
