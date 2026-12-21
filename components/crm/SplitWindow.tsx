'use client'

// Ekranni teng ikkiga bo'luvchi oyna (CRM lid oynasi, mijozlar bazasidagi mijoz oynasi): chap yarmi — karta,
// o'ng yarmi — suhbat. Ikkalasi o'z chetidan bir xil siljib chiqadi (motion, sakrashsiz), yopilishda o'z chetiga ketadi.
// Tor ekranda (<1024 px) — oddiy oyna, suhbat kartaning ostida.

import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { m } from 'motion/react'
import { Modal } from '@/components/ui/modal'
import { MotionProvider } from '@/components/motion/MotionProvider'
import { cn } from '@/lib/utils'

/** Sekinlashib to'xtaydigan egri (ease-out-quint) — sakrashsiz; yopilish — tez, tezlanib ketadi */
const EASE_OUT = [0.22, 1, 0.36, 1] as const
export const ENTER_T = { type: 'tween', duration: 0.28, ease: EASE_OUT } as const
export const EXIT_T = { type: 'tween', duration: 0.16, ease: [0.4, 0, 1, 1] } as const
/** Yopilish harakati davomiyligi (ms) — shundan keyin oyna yopiladi */
export const SPLIT_EXIT_MS = 180
/** Karta va suhbat sarlavhalari bir xil balandlikda — pastki chiziq bir to'g'rida */
export const SPLIT_HEAD_H = 'h-[calc(76*var(--px))]'
/** Pastki qism: karta tugmalari va suhbatning yozish maydoni — ustidagi chiziq bir to'g'rida */
export const SPLIT_FOOT_H = 'h-[calc(92*var(--px))]'
export const SPLIT_FOOT_MIN_H = 'min-h-[calc(92*var(--px))]'

/** Keng ekran (≥1024 px) — suhbat o'ng yarmida */
export function useWide() {
  const [wide, setWide] = useState(() => typeof window !== 'undefined' && window.matchMedia('(min-width: 1024px)').matches)
  useEffect(() => {
    const mq = window.matchMedia('(min-width: 1024px)')
    const on = () => setWide(mq.matches)
    on()
    mq.addEventListener('change', on)
    return () => mq.removeEventListener('change', on)
  }, [])
  return wide
}

/** Yopilish: avval harakat, so'ng onClose. Harakatni kamaytirish yoqilgan bo'lsa yoki tor ekranda — darhol */
export function useSplitClose(onClose: () => void) {
  const wide = useWide()
  const [closing, setClosing] = useState(false)
  const close = () => {
    if (closing) return
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    if (!wide || reduce) { onClose(); return }
    setClosing(true)
    window.setTimeout(onClose, SPLIT_EXIT_MS)
  }
  return { closing, close }
}

/**
 * `left` — karta (oq panel ichida, to'liq balandlik), `right` — suhbat (<aside>). `narrowWidth` — tor ekrandagi karta kengligi.
 */
export function SplitWindow({ left, right, onClose, closing = false, narrowWidth = 'max-w-3xl' }: {
  left: React.ReactNode; right: React.ReactNode; onClose: () => void; closing?: boolean; narrowWidth?: string
}) {
  const wide = useWide()
  const panel = 'bg-white w-full flex flex-col overflow-hidden'
  if (!wide) {
    return (
      <Modal isOpen onClose={onClose} contentClassName="w-full max-w-[calc(1180*var(--px))] max-h-[92dvh] flex flex-col gap-3 overflow-y-auto">
        <div className={cn(panel, 'rounded-2xl shadow-2xl max-h-[90dvh] min-w-0 shrink-0', narrowWidth)}>{left}</div>
        {right}
      </Modal>
    )
  }
  // Suhbat body'ga portal: Modal ichida bo'lsa uning transform'i `fixed` ni buzadi.
  // Modal'ning o'z kattalashish animatsiyasi o'chirilgan (ikki harakat ustma-ust tushib "sakrash" berardi)
  return (
    <MotionProvider>
      <Modal isOpen onClose={onClose} contentClassName="fixed inset-y-0 left-0 w-1/2 max-w-none max-h-none h-full rounded-none shadow-none bg-transparent overflow-visible !animate-none">
        <m.div className={cn(panel, 'h-full')}
          initial={{ x: '-100%' }}
          animate={{ x: closing ? '-100%' : '0%' }}
          transition={closing ? EXIT_T : ENTER_T}>
          {left}
        </m.div>
      </Modal>
      {createPortal(
        <MotionProvider>
          <m.div className="fixed inset-y-0 right-0 z-[101] w-1/2 flex border-l border-slate-200 [&>aside]:h-full [&>aside]:w-full [&>aside]:max-h-none [&>aside]:min-h-0 [&>aside]:rounded-none [&>aside]:shadow-none [&>aside]:animate-none"
            initial={{ x: '100%' }}
            animate={{ x: closing ? '100%' : '0%' }}
            transition={closing ? EXIT_T : ENTER_T}>
            {right}
          </m.div>
        </MotionProvider>,
        document.body,
      )}
    </MotionProvider>
  )
}
