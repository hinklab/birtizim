'use client'

// Motion — bitta umumiy sozlama:
//  • LazyMotion + `m` (to'liq `motion` emas) — kichik bundle; `strict` — tasodifiy `motion.*` importini taqiqlaydi
//  • domMax (layout / layoutId) DINAMIK yuklanadi — sahifa ochilishini sekinlatmaydi
//  • MotionConfig reducedMotion="user" — tizimda "harakatni kamaytirish" yoqilgan bo'lsa animatsiyasiz

import { LazyMotion, MotionConfig } from 'motion/react'

const loadFeatures = () => import('motion/react').then((mod) => mod.domMax)

export function MotionProvider({ children }: { children: React.ReactNode }) {
  return (
    <LazyMotion features={loadFeatures} strict>
      <MotionConfig reducedMotion="user" transition={{ type: 'spring', stiffness: 420, damping: 34 }}>
        {children}
      </MotionConfig>
    </LazyMotion>
  )
}
