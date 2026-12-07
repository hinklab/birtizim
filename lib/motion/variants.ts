import type { Transition, Variants } from 'motion/react'

// Variant obyektlari modul darajasida — har renderda yangi obyekt yaratilmaydi (animatsiya qayta boshlanmaydi)

export const spring: Transition = { type: 'spring', stiffness: 420, damping: 34 }

/** Ro'yxat: bolalarini ketma-ket ochadi */
export const listParent: Variants = {
  hidden: {},
  show: { transition: { staggerChildren: 0.035, delayChildren: 0.04 } },
}

/** Ro'yxat qatori: biroz pastdan, shaffoflikdan */
export const listItem: Variants = {
  hidden: { opacity: 0, y: 8 },
  show: { opacity: 1, y: 0, transition: spring },
  exit: { opacity: 0, transition: { duration: 0.12 } },
}

/**
 * Uzun ro'yxat (mijozlar, 300 ga yaqin) qatori: kechikish faqat birinchi ~14 qatorga,
 * qolganlari darhol — ekran tashqarisidagi qatorlar kuttirmaydi. `custom` — qator indeksi.
 */
export const longListItem: Variants = {
  hidden: { opacity: 0, y: 6 },
  show: (i: number) => ({ opacity: 1, y: 0, transition: { ...spring, delay: Math.min(i, 14) * 0.025 } }),
}

/** Sahifa bo'limlari: ketma-ket paydo bo'ladi */
export const sectionParent: Variants = {
  hidden: {},
  show: { transition: { staggerChildren: 0.07 } },
}
export const sectionItem: Variants = {
  hidden: { opacity: 0, y: 12 },
  show: { opacity: 1, y: 0, transition: { type: 'spring', stiffness: 300, damping: 30 } },
}

/** Ochiladigan panel (tasdiq, yangi parol) */
export const panel: Variants = {
  hidden: { opacity: 0, y: -6 },
  show: { opacity: 1, y: 0, transition: spring },
  exit: { opacity: 0, y: -4, transition: { duration: 0.12 } },
}
