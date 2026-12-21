'use client'

// Dizayn chati paneli — keng ekranda (1536 px+) o'ng chetga yopishgan, ochilib-yopilishi silliq (2026-12-02).
//  • Panel o'chirilmaydi, faqat x bilan o'ngga suriladi (transform — GPU, sahifa qayta chizilmaydi); chat jonli qoladi
//  • Yig'ilganda o'ng chetda tor "Dizayn chati" tasmasi chiqadi (AnimatePresence bilan)
//  • Tor ekranda panel oddiy blok (pastda), animatsiyasiz
//  • Tizimda "harakatni kamaytirish" yoqilgan bo'lsa — MotionProvider (reducedMotion="user") animatsiyasiz qiladi

import { useEffect, useState } from 'react'
import { AnimatePresence, m } from 'motion/react'
import { MessageSquare } from 'lucide-react'
import { MotionProvider } from '@/components/motion/MotionProvider'

const WIDE = '(min-width: 1536px)'
const PANEL_SPRING = { type: 'spring', stiffness: 380, damping: 38, mass: 0.9 } as const

function useWide() {
  const [wide, setWide] = useState(false)
  useEffect(() => {
    const mq = window.matchMedia(WIDE)
    const on = () => setWide(mq.matches)
    on()
    mq.addEventListener('change', on)
    return () => mq.removeEventListener('change', on)
  }, [])
  return wide
}

export function ChatDock({ open, onOpen, children }: {
  open: boolean
  onOpen: () => void
  children: React.ReactNode
}) {
  const wide = useWide()
  const hidden = wide && !open
  return (
    <MotionProvider>
      {/* O'rovchi — oddiy div (m.div): oq yumaloq kartalarga global CSS position:relative beradi, fixed shu yerda turadi.
          2xl:!mt-0 — ota konteynerning space-y oralig'i fixed panelni pastga surmasin */}
      <m.div
        className="2xl:fixed 2xl:inset-y-0 2xl:right-0 2xl:z-30 2xl:!mt-0 2xl:w-[calc(460*var(--px))] 2xl:shadow-[-8px_0_24px_-12px_rgba(15,23,42,0.18)]"
        initial={false}
        animate={{ x: hidden ? '100%' : 0 }}
        transition={PANEL_SPRING}
        style={{ pointerEvents: hidden ? 'none' : undefined }}
        aria-hidden={hidden || undefined}
      >
        {children}
      </m.div>
      <AnimatePresence>
        {hidden && (
          <m.button
            key="chat-strip"
            type="button"
            onClick={onOpen}
            title="Dizayn chatini oçiş"
            initial={{ opacity: 0, x: 24 }}
            animate={{ opacity: 1, x: 0, transition: { ...PANEL_SPRING, delay: 0.08 } }}
            exit={{ opacity: 0, x: 24, transition: { duration: 0.12 } }}
            className="hidden 2xl:flex fixed inset-y-0 right-0 z-30 !mt-0 w-12 flex-col items-center gap-3 pt-5 bg-white border-l border-slate-200 text-slate-600 hover:text-slate-900 hover:bg-slate-50 shadow-[-8px_0_24px_-12px_rgba(15,23,42,0.18)]"
          >
            <MessageSquare className="w-5 h-5" aria-hidden="true" />
            <span className="text-xs font-semibold [writing-mode:vertical-rl] rotate-180">Dizayn chati</span>
          </m.button>
        )}
      </AnimatePresence>
    </MotionProvider>
  )
}
