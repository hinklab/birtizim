'use client'

// Xodimlar ro'yxati — minimal (Swiss) uslub: monoxrom, bitta urg'u (brak — qizil), soyasiz,
// faqat kerakli ma'lumot. Ma'lumot serverda tayyorlanib keladi; yangi xodim qo'shilgach fonda yangilanadi.

import { useCallback, useEffect, useMemo, useState } from 'react'
import { isStaleData } from '@/lib/perf/freshness'
import Link from 'next/link'
import { AlertTriangle, AtSign, CheckCircle2, ChevronRight, Lock, Phone, Plus, Search, Users } from 'lucide-react'
import { cn } from '@/lib/utils'
import { AnimatePresence, m } from 'motion/react'
import { MotionProvider } from '@/components/motion/MotionProvider'
import { LoadError } from '@/components/ui/load-error'
import { listItem, listParent } from '@/lib/motion/variants'
import { NewEmployeeModal } from '@/components/employees/NewEmployeeModal'
import { ROLE_STYLE } from '@/components/employees/RolePicker'
import { ROLE_LABELS, fmtDateTime, initialsOf, type EmployeeRow, type Position } from '@/lib/employees/shared'

const positionName = (e: { position: { name: string } | null; role: string }) => e.position?.name || ROLE_LABELS[e.role] || e.role
/** "Bloklanganlar" tabining kaliti (lavozim nomi bilan to'qnashmasligi uchun maxsus) */
const BLOCKED = '__blocked__'

/** Avatar — profil rasmi bo'lsa rasm, bo'lmasa (yoki yuklanmasa) bosh harflar */
export function Avatar({ name, size = 'md', muted, src }: { name: string; size?: 'md' | 'lg'; muted?: boolean; src?: string | null }) {
  const [broken, setBroken] = useState(false)
  if (src && !broken) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img src={src} alt="" aria-hidden="true" loading="lazy" onError={() => setBroken(true)}
        className={cn('shrink-0 rounded-full object-cover bg-slate-100', size === 'lg' ? 'w-14 h-14' : 'w-9 h-9', muted && 'opacity-40 grayscale')} />
    )
  }
  return (
    <span aria-hidden="true" className={cn('shrink-0 rounded-full flex items-center justify-center font-semibold',
      size === 'lg' ? 'w-14 h-14 text-lg' : 'w-9 h-9 text-[length:calc(13*var(--px))]',
      muted ? 'bg-slate-100 text-slate-300' : 'bg-slate-100 text-slate-600')}>
      {initialsOf(name)}
    </span>
  )
}

/** Lavozim (ruxsat darajasi) rangi — kichik nuqta: darajalar bir qarashda farqlanadi */
export function RoleDot({ role }: { role: string }) {
  return <span aria-hidden="true" className={cn('w-2 h-2 shrink-0 rounded-full', (ROLE_STYLE[role] || ROLE_STYLE.worker).dot)} />
}

/** Ruxsat darajasi ikonkasi — o'z rangidagi kichik kvadrat ichida */
export function RoleIcon({ role, size = 'sm' }: { role: string; size?: 'sm' | 'md' }) {
  const s = ROLE_STYLE[role] || ROLE_STYLE.worker
  const Icon = s.icon
  return (
    <span aria-hidden="true" className={cn('shrink-0 rounded-md flex items-center justify-center', s.iconBox, size === 'md' ? 'w-7 h-7' : 'w-6 h-6')}>
      <Icon className={size === 'md' ? 'w-4 h-4' : 'w-3.5 h-3.5'} />
    </span>
  )
}

export function EmployeesClient({ initialEmployees, initialPositions, canManage, generatedAt }: {
  initialEmployees: EmployeeRow[]
  initialPositions: Position[]
  /** Server ma'lumotni tayyorlagan vaqt — eski bo'lsa fonda yangilanadi (HOLAT.md N2) */
  generatedAt?: number
  canManage: boolean
}) {
  const [rows, setRows] = useState(initialEmployees)
  const [positions, setPositions] = useState(initialPositions)
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<string>('all')
  const [adding, setAdding] = useState(false)
  // Klaviatura: "+" — yangi xodim (matn yozilayotganda, oyna/menyu ochiq bo'lsa yoki Ctrl/Alt bilan — ishlamaydi)
  useEffect(() => {
    if (!canManage) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== '+' || e.ctrlKey || e.metaKey || e.altKey || e.repeat || e.defaultPrevented) return
      const t = e.target instanceof HTMLElement ? e.target : null
      if (t?.closest('input, textarea, select, [contenteditable=""], [contenteditable="true"]')) return
      if (document.querySelector('[role="dialog"], [role="alertdialog"], [role="menu"]')) return
      e.preventDefault()
      setAdding(true)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [canManage])

  // Yangilash xatosi ko'rsatiladi (oldin jim edi — qo'shilgan/o'zgargan xodim ko'rinmay qolardi; HOLAT.md I2)
  const [loadErr, setLoadErr] = useState(false)
  const reload = useCallback(() => {
    fetch('/api/employees', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => {
        if (!j) { setLoadErr(true); return }
        setRows(j.employees || []); setPositions(j.positions || []); setLoadErr(false)
      })
      .catch(() => setLoadErr(true))
  }, [])
  // Fonda oldindan yuklangan (eski) ro'yxat — darhol ko'rinadi, keyin jimgina yangilanadi
  useEffect(() => { if (isStaleData(generatedAt)) reload() }, []) // eslint-disable-line react-hooks/exhaustive-deps

  // Bloklangan xodimlar alohida "Bloklanganlar" tabida — "Hammasi" va lavozim tablariga kirmaydi
  // "Admin Paneli" (tizim akkaunti: admin, lavozimsiz) xodimlar ro'yxatida ko'rinmaydi — akkaunt o'zi ishlayveradi (2026-12-01)
  // Asoşçi (admin lavozimi) ham röyxatda yöq: u xodim emas, öz profiliga alohida kiradi (egasi, 2026-12-07)
  const staffRows = useMemo(() => rows.filter((e) => (e.position?.access_role || e.role) !== 'admin'), [rows])
  const activeRows = useMemo(() => staffRows.filter((e) => e.is_active !== false), [staffRows])
  const blockedRows = useMemo(() => staffRows.filter((e) => e.is_active === false), [staffRows])
  // Faqat faol xodimi bor lavozimlar (ko'pi oldinda)
  const tabs = useMemo(() => {
    const m = new Map<string, number>()
    for (const e of activeRows) m.set(positionName(e), (m.get(positionName(e)) || 0) + 1)
    return Array.from(m.entries()).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
  }, [activeRows])
  // Tanlangan tab bo'shab qolsa (oxirgi xodim bloklandi yoki blokdan chiqdi) — "Hammasi"ga qaytiladi
  useEffect(() => {
    if (filter === 'all') return
    if (filter === BLOCKED ? blockedRows.length === 0 : !tabs.some(([name]) => name === filter)) setFilter('all')
  }, [filter, tabs, blockedRows.length])
  // Tab yonidagi rang nuqtasi uchun: lavozim nomi → ruxsat darajasi
  const roleByPosition = useMemo(() => {
    const m = new Map<string, string>()
    for (const e of rows) m.set(positionName(e), e.position?.access_role || e.role)
    return m
  }, [rows])

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase()
    const base = filter === BLOCKED ? blockedRows : activeRows
    return base.filter((e) =>
      (filter === 'all' || filter === BLOCKED || positionName(e) === filter) &&
      (!q || e.full_name.toLowerCase().includes(q) || (e.login || '').includes(q) || positionName(e).toLowerCase().includes(q) || (e.phone || '').includes(q)))
  }, [activeRows, blockedRows, query, filter])

  const totalBooks = rows.reduce((s, e) => s + e.defects.books, 0)

  return (
    <MotionProvider>
    <div className="px-4 sm:px-6 py-5">
      <header className="flex items-end justify-between gap-4 max-sm:flex-wrap max-sm:gap-y-3">
        <div className="flex items-center gap-3.5">
          <span className="max-lg:hidden w-11 h-11 rounded-xl bg-slate-900 text-white flex items-center justify-center" aria-hidden="true">
            <Users className="w-5 h-5" />
          </span>
          <div>
            <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Xodimlar</h1>
            <p className="mt-0.5 text-sm text-slate-500">
              {activeRows.length} ta xodim
              {blockedRows.length > 0 ? `, ${blockedRows.length} ta bloklangan` : ''}
              {totalBooks > 0 ? `, ${totalBooks} ta brak kitob` : ''}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-5 max-sm:w-full max-sm:gap-3">
        {/* Qidiriş — tepada, sarlavha qatorida: lavozim tablari köpayganda ikkinçi qatorga tuşib qolardi (2026-12-07) */}
        {rows.length > 0 && (
          <label className="relative max-sm:flex-1">
            <span className="sr-only">Xodimni qidiriş</span>
            <Search className="absolute left-0 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" aria-hidden="true" />
            <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Qidiriş"
              className="search-underline h-8 w-44 max-sm:w-full pl-6 pr-1 bg-transparent text-sm text-slate-900" />
          </label>
        )}
        {canManage && (
          <button type="button" onClick={() => setAdding(true)} aria-keyshortcuts="+"
            className="h-10 px-4 rounded-lg bg-slate-900 hover:bg-slate-700 text-white text-sm font-medium inline-flex items-center gap-1.5 transition-colors focus-visible:ring-2 focus-visible:ring-blue-300 focus-visible:ring-offset-2 outline-none">
            <Plus className="w-4 h-4" aria-hidden="true" /> Yangi xodim
          </button>
        )}
        </div>
      </header>

      {rows.length > 0 && (
        <div className="mt-3 flex flex-wrap items-end justify-between gap-x-6 gap-y-3 border-b border-slate-200">
          {/* Lavozim bo'yicha — matnli tablar */}
          <div role="tablist" aria-label="Lavozim böyiça" data-hotkey-tabs="" className="flex flex-wrap gap-x-6 -mb-px">
            {[
              ['all', activeRows.length] as [string, number],
              ...tabs,
              // Bloklanganlar — oxirida, faqat bloklangan xodim bo'lsa
              ...(blockedRows.length > 0 ? [[BLOCKED, blockedRows.length] as [string, number]] : []),
            ].map(([name, count]) => {
              const on = filter === name
              return (
                <button key={name} type="button" role="tab" aria-selected={on} onClick={() => setFilter(name)}
                  className={cn('relative h-10 inline-flex items-center gap-2 text-sm transition-colors outline-none focus-visible:text-slate-900',
                    on ? 'text-slate-900 font-medium' : 'text-slate-500 hover:text-slate-800')}>
                  {name === BLOCKED
                    ? <Lock className="w-3.5 h-3.5" aria-hidden="true" />
                    : name !== 'all' && <RoleDot role={roleByPosition.get(name) || 'worker'} />}
                  {name === 'all' ? 'Hammasi' : name === BLOCKED ? 'Bloklanganlar' : name}
                  <span className="ml-1.5 text-slate-400 tabular-nums">{count}</span>
                  {/* Tanlangan tab chizig'i — tablar orasida sirpanib o'tadi */}
                  {on && <m.span layoutId="employees-tab-underline" className="absolute inset-x-0 -bottom-px h-0.5 bg-slate-900 rounded-full" />}
                </button>
              )
            })}
          </div>
        </div>
      )}

      {loadErr && <LoadError className="mt-4" message="Xodimlar röyxati yangilanmadi" stale={rows.length > 0} onRetry={reload} />}
      {rows.length === 0 ? (
        <div className="mt-16 text-center">
          <Users className="w-9 h-9 mx-auto mb-3 text-slate-300" aria-hidden="true" />
          <p className="text-slate-900 font-medium">Hali xodim yöq</p>
          <p className="mt-1 text-sm text-slate-500">Xodim öz logini bilan tizimga kiradi, braklar unga yoziladi.</p>
          {canManage && (
            <button type="button" onClick={() => setAdding(true)}
              className="mt-5 h-10 px-4 rounded-lg bg-slate-900 hover:bg-slate-700 text-white text-sm font-medium">
              Birinçi xodimni qöşiş
            </button>
          )}
        </div>
      ) : (
        // Oq yuza + ingichka ramka: ro'yxat sahifa fonidan aniq ajralib turadi
        <div className="mt-3 rounded-xl border border-slate-200 bg-white overflow-hidden">
          <div className="hidden sm:flex items-center gap-4 px-5 h-10 bg-slate-50/80 border-b border-slate-200 text-xs font-medium text-slate-500">
            <span className="flex-1 pl-[calc(52*var(--px))]">Xodim</span>
            <span className="w-52">Lavozim</span>
            <span className="w-48">Telefon</span>
            <span className="w-24 text-right">Brak</span>
            <span className="w-4" aria-hidden="true" />
          </div>
          {/* Qatorlar ketma-ket paydo bo'ladi; filtrlashda chiqayotgani so'nadi, qolganlari joyiga suriladi */}
          <m.ul className="divide-y divide-slate-100" variants={listParent} initial="hidden" animate="show">
            {shown.length === 0 && <li className="px-5 py-10 text-sm text-slate-500">Topilmadi.</li>}
            <AnimatePresence mode="popLayout">
            {shown.map((e) => {
              const blocked = e.is_active === false
              const role = e.position?.access_role || e.role
              return (
                <m.li key={e.id} layout="position" variants={listItem} exit="exit" className="group bg-white">
                  <Link href={`/employees/${e.id}`}
                    className="flex items-center gap-4 px-5 py-3.5 hover:bg-slate-50 focus-visible:bg-slate-50 outline-none transition-colors">
                    <Avatar name={e.full_name} src={e.avatar_url} muted={blocked} />
                    <span className="min-w-0 flex-1">
                      <span className={cn('flex items-center gap-1.5 text-sm font-medium truncate', blocked ? 'text-slate-400' : 'text-slate-900')}>
                        {e.full_name}
                        {blocked && <Lock className="w-3.5 h-3.5 shrink-0" aria-label="Bloklangan" />}
                      </span>
                      {/* Kichik ekranda lavozim ism ostida */}
                      <span className="sm:hidden mt-0.5 flex items-center gap-1.5 text-sm text-slate-500"><RoleDot role={role} />{positionName(e)}</span>
                      {e.login && <span className="hidden sm:flex items-center gap-1 text-xs text-slate-400 truncate"><AtSign className="w-3 h-3" aria-hidden="true" />{e.login}</span>}
                    </span>
                    <span className="hidden sm:flex w-52 items-center gap-2.5 text-sm text-slate-700 truncate"><RoleIcon role={role} />{positionName(e)}</span>
                    <span className="hidden sm:flex w-48 items-center gap-2 text-sm text-slate-500 tabular-nums truncate">
                      {e.phone ? <><Phone className="w-3.5 h-3.5 text-slate-400 shrink-0" aria-hidden="true" />{e.phone}</> : <span className="text-slate-300">—</span>}
                    </span>
                    <span className="w-24 flex justify-end text-sm tabular-nums"
                      title={e.defects.last ? `Oxirgi brak: ${fmtDateTime(e.defects.last)}` : undefined}>
                      {e.defects.books > 0
                        ? <span className="inline-flex items-center gap-1 h-6 px-2 rounded-md bg-rose-50 font-semibold text-rose-600">
                            <AlertTriangle className="w-3.5 h-3.5" aria-hidden="true" />{e.defects.books}
                          </span>
                        : <span className="inline-flex items-center gap-1 text-emerald-600/70" aria-label="Brak yöq"><CheckCircle2 className="w-4 h-4" aria-hidden="true" /></span>}
                    </span>
                    <ChevronRight className="hidden sm:block w-4 h-4 text-slate-300 shrink-0 transition-transform duration-200 group-hover:translate-x-0.5 group-hover:text-slate-500" aria-hidden="true" />
                  </Link>
                </m.li>
              )
            })}
            </AnimatePresence>
          </m.ul>
        </div>
      )}

      {adding && (
        <NewEmployeeModal positions={positions} onPositionAdded={(p) => setPositions((ps) => [...ps, p])}
          onClose={() => setAdding(false)} onCreated={reload} />
      )}
    </div>
    </MotionProvider>
  )
}
