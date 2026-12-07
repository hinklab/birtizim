'use client'

// Bosh ekran kartochkalari. Kartochka bosilganda u butun ekranga yoyiladi va bölim nomi sahifa yuklanguncha
// körinib turadi — bosiş bilan natija orasida böş kutiş qolmaydi (oldin 2–4 soniya hech narsa özgarmasdi).
// Harakat faqat transform va opacity (GPU): yoyiliş — kartochka örnidan ekran ölçamiga scale.

import { useCallback, useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { m } from 'motion/react'
import type { LucideIcon } from 'lucide-react'
import { BarChart3, Factory, Megaphone, PhoneCall, UserCog, Warehouse, Wallet } from 'lucide-react'
import { MotionProvider } from '@/components/motion/MotionProvider'
import type { AppModule, ModuleId } from '@/lib/modules'

const ICONS: Record<ModuleId, LucideIcon> = { mes: Factory, crm: PhoneCall, pos: Wallet, wms: Warehouse, hr: UserCog, marketing: Megaphone }

interface Card extends AppModule { href: string }
interface Opening { card: Card; from: { x: number; y: number; sx: number; sy: number } }

// Modul darajasida — har renderda yangi obyekt yaratilmaydi
const EXPAND = { type: 'spring', stiffness: 260, damping: 32, mass: 0.9 } as const
const FADE_IN = { duration: 0.25, delay: 0.12 } as const
const BAR = { duration: 1.1, repeat: Infinity, ease: 'easeInOut' } as const

export function HubGrid({ cards }: { cards: Card[] }) {
  const router = useRouter()
  const [opening, setOpening] = useState<Opening | null>(null)
  const busy = useRef(false)

  // Orqaga qaytilganda (brauzer keşidan) yoyilgan qatlam qolib ketmasin
  useEffect(() => {
    const reset = () => { busy.current = false; setOpening(null) }
    window.addEventListener('pageshow', reset)
    return () => window.removeEventListener('pageshow', reset)
  }, [])

  const open = useCallback((e: React.MouseEvent<HTMLAnchorElement>, card: Card) => {
    // Yangi vkladkada oçiş (Ctrl/Cmd/örta tugma) — brauzerning özi
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return
    e.preventDefault()
    if (busy.current) return
    busy.current = true
    const r = e.currentTarget.getBoundingClientRect()
    setOpening({ card, from: { x: r.left, y: r.top, sx: r.width / window.innerWidth, sy: r.height / window.innerHeight } })
    router.push(card.href)
  }, [router])

  const Icon = opening ? ICONS[opening.card.id] : BarChart3

  return (
    <MotionProvider>
      <ul className="hub-grid grid gap-px pt-px grid-cols-1 sm:grid-cols-2 lg:grid-cols-3">
        {cards.map((c) => {
          const CardIcon = ICONS[c.id]
          return (
            <li key={c.id} className="flex">
              <Link
                href={c.href}
                onClick={(e) => open(e, c)}
                // Kursor kelganda yoki barmoq tegganda sahifa oldindan yuklana boşlaydi
                onMouseEnter={() => router.prefetch(c.href)}
                onTouchStart={() => router.prefetch(c.href)}
                className="hub-card group flex flex-1 flex-col justify-between gap-10 bg-white p-6 sm:p-8 lg:p-10 transition-colors duration-200 hover:bg-[#373435] hover:text-white focus-visible:bg-[#373435] focus-visible:text-white outline-none"
              >
                <span className="flex items-start justify-between gap-4">
                  <span className="hub-short block font-semibold leading-none tracking-[-0.04em]">{c.short}</span>
                  <CardIcon className="mt-1 h-7 w-7 text-[#8A8887] transition-colors group-hover:text-white/70 group-focus-visible:text-white/70" strokeWidth={1.75} aria-hidden="true" />
                </span>
                <span className="block">
                  <span className="block text-2xl font-bold tracking-tight">{c.name}</span>
                  <span className="mt-1.5 block text-sm text-[#8A8887] transition-colors group-hover:text-white/65 group-focus-visible:text-white/65">
                    {c.empty ? 'Hali tayyor emas' : c.about}
                  </span>
                </span>
              </Link>
            </li>
          )
        })}
      </ul>

      {opening && (
        <div className="fixed inset-0 z-50" role="status" aria-live="polite" aria-label={`${opening.card.name} oçilmoqda`}>
          {/* Kartochka örnidan butun ekranga yoyiladigan fon */}
          <m.div
            className="absolute inset-0 origin-top-left bg-[#373435]"
            initial={{ x: opening.from.x, y: opening.from.y, scaleX: opening.from.sx, scaleY: opening.from.sy }}
            animate={{ x: 0, y: 0, scaleX: 1, scaleY: 1 }}
            transition={EXPAND}
          />
          <m.div
            className="absolute inset-0 flex flex-col justify-between p-6 sm:p-10 lg:p-14 text-white"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={FADE_IN}
          >
            <span className="flex items-start justify-between gap-6">
              <span className="block font-semibold leading-none tracking-[-0.04em]" style={{ fontSize: 'clamp(4.5rem, 16vw, 13rem)' }}>{opening.card.short}</span>
              <Icon className="mt-2 h-10 w-10 text-white/60" strokeWidth={1.5} aria-hidden="true" />
            </span>
            <span className="block max-w-xl">
              <span className="block text-3xl font-bold tracking-tight">{opening.card.name}</span>
              <span className="mt-4 block h-0.5 w-full overflow-hidden rounded-full bg-white/15">
                <m.span className="block h-full w-1/3 rounded-full bg-white" initial={{ x: '-100%' }} animate={{ x: '300%' }} transition={BAR} />
              </span>
            </span>
          </m.div>
        </div>
      )}
    </MotionProvider>
  )
}
