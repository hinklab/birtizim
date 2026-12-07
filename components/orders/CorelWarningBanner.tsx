'use client'

// Corel (.cdr) fayli yo'q buyurtma bosmaga (yoki keyingi bosqichga) sudralganda ekran tepasidagi ogohlantirish.
// Motion: LazyMotion + domAnimation + `m` (to'liq `motion` paketi emas — kichik bundle), faqat GPU xossalari
// (y, x, scale, opacity). Tizimda "harakatni kamaytirish" yoqilgan bo'lsa — animatsiyasiz (MotionConfig).

import { AnimatePresence, LazyMotion, MotionConfig, domAnimation, m, type Variants } from 'motion/react'
import { AlertTriangle } from 'lucide-react'
import { cn } from '@/lib/utils'

export type CorelWarnTone = {
  heading: string
  /** Shu bo'lim uchun o'z izohi: nega o'tmaydi va nima qilish kerak */
  text: string
  box: string; icon: string; title: string; body: string; accent: string; halo: string
}

// Variant obyektlari komponentdan tashqarida — har renderda yangi obyekt yaralmaydi
const bannerVariants: Variants = {
  hidden: { y: -140, opacity: 0, scale: 0.96 },
  shown: { y: 0, opacity: 1, scale: 1, transition: { type: 'spring', stiffness: 420, damping: 24, mass: 0.9 } },
  gone: { y: -140, opacity: 0, scale: 0.98, transition: { duration: 0.22, ease: [0.4, 0, 1, 1] } },
}
// Tushgandan so'ng bir marta "silkinish" — ko'z darhol tushadi (har yangi urinishda qaytadan)
const nudgeVariants: Variants = {
  rest: { x: 0 },
  nudge: { x: [0, -12, 10, -7, 4, 0], transition: { duration: 0.5, delay: 0.18, ease: 'easeInOut' } },
}
// Ikonka atrofidagi to'lqin — doimiy, yengil
const haloTransition = { duration: 1.4, repeat: Infinity, ease: 'easeOut' } as const

export function CorelWarningBanner({ warn, tone }: {
  warn: { label: string; nonce: number } | null
  tone: CorelWarnTone
}) {
  return (
    <LazyMotion features={domAnimation} strict>
      <MotionConfig reducedMotion="user">
        <AnimatePresence>
          {warn && (
            <m.div
              key="corel-warn"
              role="alert"
              aria-live="assertive"
              variants={bannerVariants}
              initial="hidden"
              animate="shown"
              exit="gone"
              className="fixed top-3 left-0 right-0 z-[100] mx-auto w-[min(920px,calc(100vw-32px))] pointer-events-none"
            >
              <m.div key={warn.nonce} variants={nudgeVariants} initial="rest" animate="nudge">
                <div className={cn('relative flex items-center gap-4 overflow-hidden rounded-2xl border pl-5 pr-6 py-3.5 shadow-xl', tone.box)}>
                  {/* Chap chetdagi rangli chiziq */}
                  <span aria-hidden="true" className={cn('absolute inset-y-0 left-0 w-1.5', tone.accent)} />
                  <span className="relative flex h-10 w-10 shrink-0 items-center justify-center" aria-hidden="true">
                    <m.span
                      className={cn('absolute inset-0 rounded-full', tone.halo)}
                      initial={{ scale: 0.8, opacity: 0.55 }}
                      animate={{ scale: 1.9, opacity: 0 }}
                      transition={haloTransition}
                    />
                    <span className={cn('relative flex h-10 w-10 items-center justify-center rounded-full bg-white/80', tone.icon)}>
                      <AlertTriangle className="h-5 w-5" />
                    </span>
                  </span>
                  <div className="min-w-0 text-sm leading-snug">
                    <p className={cn('text-sm font-bold', tone.title)}>{tone.heading} — Corel (.cdr) fayl yöq</p>
                    <p className={cn('mt-0.5', tone.body)}>
                      {warn.label && <b className="font-semibold">{warn.label}: </b>}
                      {tone.text}
                    </p>
                  </div>
                </div>
              </m.div>
            </m.div>
          )}
        </AnimatePresence>
      </MotionConfig>
    </LazyMotion>
  )
}
