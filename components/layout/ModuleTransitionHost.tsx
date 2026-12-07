'use client'

// Bölimga kiriş ötişi. Root layout'da turadi — sahifa almaşganda yöqolmaydi.
// Qatlam üç şart bajarilgunça turadi:
//   1) animatsiya öz vaqtini öynab böldi (har kirişda bir xil, sahifa keşda tayyor bölsa ham);
//   2) manzil yangi bölimga ötdi;
//   3) sahifa maʼlumoti tayyor (faqat buni özi bildiradigan sahifalarda — lib/moduleTransition.ts SIGNALS_READY).
// Keyin yuqoriga kötariladi va ostida tayyor sahifa körinadi. Harakat faqat transform va opacity.

import { useEffect, useRef, useState } from 'react'
import { usePathname } from 'next/navigation'
import { AnimatePresence, m } from 'motion/react'
import { MotionProvider } from '@/components/motion/MotionProvider'
import { MODULE_ICONS } from '@/components/layout/moduleIcons'
import { MODULE_OPEN_EVENT, MODULE_READY_EVENT, SIGNALS_READY, type ModuleTransitionDetail } from '@/lib/moduleTransition'

/** Animatsiya eng kamida şunça turadi — yoyiliş va bölim nomi köriniş uçun yetarli */
const MIN_MS = 850
/** Manzil almaşgaç maʼlumotni eng köpi bilan şunça kutadi (sahifa signal bermasa ham oçiladi) */
const READY_WAIT_MS = 6000
/** Sahifa umuman oçilmasa (tarmoq uzilgan) — qatlam abadiy turmasin */
const HARD_LIMIT_MS = 15000

const EXPAND = { type: 'spring', stiffness: 260, damping: 32, mass: 0.9 } as const
const FADE_IN = { duration: 0.25, delay: 0.12 } as const
const BAR = { duration: 1.1, repeat: Infinity, ease: 'easeInOut' } as const
const LIFT = { duration: 0.42, ease: [0.76, 0, 0.24, 1] } as const

export function ModuleTransitionHost() {
  const pathname = usePathname()
  const [open, setOpen] = useState<ModuleTransitionDetail | null>(null)
  const state = useRef({ minDone: false, ready: false, arrivedAt: 0 })
  const timers = useRef<ReturnType<typeof setTimeout>[]>([])
  const pathRef = useRef(pathname)
  pathRef.current = pathname

  // Şartlarni tekşirib, hammasi bajarilgan bölsa — yopadi
  const tryClose = useRef(() => {})
  tryClose.current = () => {
    if (!open) return
    const s = state.current
    const arrived = pathRef.current === open.href || pathRef.current.startsWith(open.href + '/')
    if (!s.minDone || !arrived) return
    const waitsData = SIGNALS_READY.includes(open.href)
    if (waitsData && !s.ready && Date.now() - s.arrivedAt < READY_WAIT_MS) return
    setOpen(null)
  }

  useEffect(() => {
    const clear = () => { timers.current.forEach(clearTimeout); timers.current = [] }
    const onOpen = (e: Event) => {
      clear()
      state.current = { minDone: false, ready: false, arrivedAt: 0 }
      setOpen((e as CustomEvent<ModuleTransitionDetail>).detail)
      timers.current.push(setTimeout(() => { state.current.minDone = true; tryClose.current() }, MIN_MS))
      timers.current.push(setTimeout(() => setOpen(null), HARD_LIMIT_MS))
    }
    const onReady = () => { state.current.ready = true; tryClose.current() }
    // Brauzer "orqaga" bilan keşdagi sahifani qaytarsa — qatlam qolib ketmasin
    const onShow = (e: PageTransitionEvent) => { if (e.persisted) { clear(); setOpen(null) } }
    window.addEventListener(MODULE_OPEN_EVENT, onOpen)
    window.addEventListener(MODULE_READY_EVENT, onReady)
    window.addEventListener('pageshow', onShow)
    return () => {
      clear()
      window.removeEventListener(MODULE_OPEN_EVENT, onOpen)
      window.removeEventListener(MODULE_READY_EVENT, onReady)
      window.removeEventListener('pageshow', onShow)
    }
  }, [])

  // Manzil almaşdi: kelgan vaqt belgilanadi; maʼlumot kutilsa — eng köpi bilan READY_WAIT_MS
  useEffect(() => {
    if (!open) return
    const arrived = pathname === open.href || pathname.startsWith(open.href + '/')
    if (!arrived) return
    if (!state.current.arrivedAt) {
      state.current.arrivedAt = Date.now()
      timers.current.push(setTimeout(() => tryClose.current(), READY_WAIT_MS + 50))
    }
    tryClose.current()
  }, [pathname, open])

  const Icon = open ? MODULE_ICONS[open.id] : null

  return (
    <MotionProvider>
      <AnimatePresence>
        {open && (
          <m.div key="module-transition" className="fixed inset-0 z-[100]" role="status" aria-live="polite" aria-label={`${open.name} oçilmoqda`}
            exit={{ y: '-100%' }} transition={LIFT}>
            {/* Kartochka örnidan butun ekranga yoyiladigan fon */}
            <m.div
              className="absolute inset-0 origin-top-left bg-[#373435]"
              initial={{ x: open.from.x, y: open.from.y, scaleX: open.from.sx, scaleY: open.from.sy }}
              animate={{ x: 0, y: 0, scaleX: 1, scaleY: 1 }}
              transition={EXPAND}
            />
            <m.div className="absolute inset-0 flex flex-col justify-between p-6 sm:p-10 lg:p-14 text-white"
              initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={FADE_IN}>
              <span className="flex items-start justify-between gap-6">
                <span className="block font-semibold leading-none tracking-[-0.04em]" style={{ fontSize: 'clamp(4.5rem, 16vw, 13rem)' }}>{open.short}</span>
                {Icon && <Icon className="mt-2 h-10 w-10 text-white/60" strokeWidth={1.5} aria-hidden="true" />}
              </span>
              <span className="block max-w-xl">
                <span className="block text-3xl font-bold tracking-tight">{open.name}</span>
                <span className="mt-4 block h-0.5 w-full overflow-hidden rounded-full bg-white/15">
                  <m.span className="block h-full w-1/3 rounded-full bg-white" initial={{ x: '-100%' }} animate={{ x: '300%' }} transition={BAR} />
                </span>
              </span>
            </m.div>
          </m.div>
        )}
      </AnimatePresence>
    </MotionProvider>
  )
}
