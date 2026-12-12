'use client'

// Bosh ekran kartochkalari. Kartochka bosilganda u butun ekranga yoyiladi (ModuleTransitionHost — root layout'da,
// sahifa almaşganda ham turadi) va bölim sahifasi maʼlumoti bilan tayyor bölgunça körinib turadi.
// Lidlar uçun sörov kartochka bosilgan zahoti ketadi — animatsiya öynayotgan paytda yuklanadi.

import { useCallback, useRef } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { Lock } from 'lucide-react'
import { MODULE_ICONS } from '@/components/layout/moduleIcons'
import { preloadData, startModuleTransition } from '@/lib/moduleTransition'
import type { AppModule } from '@/lib/modules'

interface Card extends AppModule { href: string; /** Kompaniya sozlamasida öçirilgan bölim — körinadi, lekin oçilmaydi */ locked?: boolean }

/** Bölim sahifasi oçilganda birinçi bölib söraydigan maʼlumot — oldindan yuboriladi */
const PRELOAD: Record<string, string> = { '/leads': '/api/leads' }

/** guest — kirmagan odam uçun: kartochka oddiy havola (login sahifasiga), yoyiliş animatsiyasisiz */
export function HubGrid({ cards, guest = false }: { cards: Card[]; guest?: boolean }) {
  const router = useRouter()
  const lastClick = useRef(0)

  const open = useCallback((e: React.MouseEvent<HTMLAnchorElement>, card: Card) => {
    // Yangi vkladkada oçiş (Ctrl/Cmd/örta tugma) — brauzerning özi
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return
    e.preventDefault()
    // Ikki marta tez bosiş — bitta ötiş
    if (Date.now() - lastClick.current < 1200) return
    lastClick.current = Date.now()
    const r = e.currentTarget.getBoundingClientRect()
    startModuleTransition({
      id: card.id, short: card.short, name: card.name, href: card.href,
      from: { x: r.left, y: r.top, sx: r.width / window.innerWidth, sy: r.height / window.innerHeight },
    })
    if (PRELOAD[card.href]) preloadData(PRELOAD[card.href])
    router.push(card.href)
  }, [router])

  return (
    <ul className="hub-grid grid gap-px pt-px grid-cols-2 lg:grid-cols-3 max-sm:flex-1">
      {cards.map((c) => {
        const CardIcon = MODULE_ICONS[c.id]
        if (c.locked) {
          return (
            <li key={c.id} className="flex">
              <div aria-disabled="true" aria-label={`${c.name} — yopiq`}
                className="hub-locked flex flex-1 cursor-not-allowed select-none flex-col justify-between gap-6 sm:gap-10 bg-[#F5F5F4] p-4 text-[#C2C0BE] sm:p-8 lg:p-10">
                <span className="flex items-start justify-between gap-4">
                  <span className="hub-short block font-semibold leading-none tracking-[-0.04em]">{c.short}</span>
                  <Lock className="mt-1 h-5 w-5 sm:h-7 sm:w-7" strokeWidth={1.75} aria-hidden="true" />
                </span>
                <span className="block">
                  <span className="block text-lg sm:text-2xl font-bold tracking-tight">{c.name}</span>
                  <span className="mt-1 sm:mt-1.5 block text-xs sm:text-sm">Yopiq</span>
                </span>
              </div>
            </li>
          )
        }
        return (
          <li key={c.id} className="flex">
            <Link
              href={c.href}
              onClick={guest ? undefined : (e) => open(e, c)}
              // Kursor kelganda yoki barmoq tegganda sahifa oldindan yuklana boşlaydi
              onMouseEnter={guest ? undefined : () => router.prefetch(c.href)}
              onTouchStart={guest ? undefined : () => router.prefetch(c.href)}
              className="hub-card group flex flex-1 flex-col justify-between gap-6 sm:gap-10 bg-white p-4 sm:p-8 lg:p-10 transition-colors duration-200 hover:bg-[#373435] hover:text-white focus-visible:bg-[#373435] focus-visible:text-white outline-none"
            >
              <span className="flex items-start justify-between gap-4">
                <span className="hub-short block font-semibold leading-none tracking-[-0.04em]">{c.short}</span>
                {CardIcon && <CardIcon className="mt-1 h-5 w-5 sm:h-7 sm:w-7 text-[#8A8887] transition-colors group-hover:text-white/70 group-focus-visible:text-white/70" strokeWidth={1.75} aria-hidden="true" />}
              </span>
              <span className="block">
                <span className="block text-lg sm:text-2xl font-bold tracking-tight">{c.name}</span>
                <span className="mt-1 sm:mt-1.5 block text-xs sm:text-sm text-[#8A8887] transition-colors group-hover:text-white/65 group-focus-visible:text-white/65">
                  {c.empty ? 'Hali tayyor emas' : c.about}
                </span>
              </span>
            </Link>
          </li>
        )
      })}
    </ul>
  )
}
