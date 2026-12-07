import Link from 'next/link'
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
        <img src="/brand/birtizim-logo.svg" alt="birtizim" className="h-7 w-auto" />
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
        <ul className="hub-grid grid gap-px pt-px grid-cols-1 sm:grid-cols-2 lg:grid-cols-3">
          {cards.map((m) => {
            const href = moduleHome(m.id, me.role) || '/'
            return (
              <li key={m.id} className="flex">
                <Link
                  href={href}
                  className="hub-card group flex flex-1 flex-col justify-between gap-10 bg-white p-6 sm:p-8 lg:p-10 transition-colors duration-200 hover:bg-[#373435] hover:text-white focus-visible:bg-[#373435] focus-visible:text-white outline-none"
                >
                  <span className="hub-short block font-semibold leading-none tracking-[-0.04em]">{m.short}</span>
                  <span className="block">
                    <span className="block text-xl font-semibold tracking-tight">{m.name}</span>
                    <span className="mt-1.5 block text-sm text-[#8A8887] group-hover:text-white/65 group-focus-visible:text-white/65 transition-colors">
                      {m.empty ? 'Hali tayyor emas' : m.about}
                    </span>
                  </span>
                </Link>
              </li>
            )
          })}
        </ul>
      </main>
    </div>
  )
}
