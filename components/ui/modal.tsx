'use client'

import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { cn } from '@/lib/utils'

interface ModalProps {
  isOpen: boolean
  onClose: () => void
  children: React.ReactNode
  className?: string
  contentClassName?: string
}

let activeModalCount = 0
let originalOverflow = ''
let originalPaddingRight = ''

function lockBodyScroll() {
  if (typeof document === 'undefined') return
  if (activeModalCount === 0) {
    // Sahifani <html> aylantiradi va uning aylantirish chizig'i joyi doim band (globals.css: overflow-y: scroll +
    // scrollbar-gutter: stable). Oldin bu yerda <body> ga chiziq eni qadar padding-right qo'yilardi — chiziq esa
    // yo'qolmasdi, shuning uchun sahifa shuncha torayib, kengayadigan Kanban ustunlari oyna ochilganda chapga
    // "o'ynardi" (2026-11-28: 1920 px da o'ngdagi ustunlar 2–5 px). Endi faqat <html> qulflanadi — eni o'zgarmaydi.
    originalOverflow = document.documentElement.style.overflow
    originalPaddingRight = document.body.style.paddingRight
    document.documentElement.style.overflow = 'hidden'
  }
  activeModalCount++
}

function unlockBodyScroll() {
  if (typeof document === 'undefined') return
  activeModalCount--
  if (activeModalCount <= 0) {
    activeModalCount = 0
    document.documentElement.style.overflow = originalOverflow
    document.body.style.paddingRight = originalPaddingRight
  }
}

// Ochiq oynalar to'plami: Esc faqat eng ustdagi oynani yopadi (oldin ikki oyna birdan yopilardi — HOLAT.md I4)
const openStack: number[] = []
let modalSeq = 0

export function Modal({ isOpen, onClose, children, className, contentClassName }: ModalProps) {
  const [mounted, setMounted] = useState(false)
  const onCloseRef = useRef(onClose)
  onCloseRef.current = onClose
  // Fonda bosilgan sichqoncha fonda qo'yib yuborilsagina yopiladi: maydon ichida matnni belgilab, sichqonchani
  // tashqarida qo'yib yuborish oynani yopib, yozilganni yo'qotmasin
  const downOnBackdrop = useRef(false)

  useEffect(() => {
    setMounted(true)
  }, [])

  useEffect(() => {
    if (!isOpen) return

    lockBodyScroll()
    const id = ++modalSeq
    openStack.push(id)

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return
      // Ichidagi ochiq ro'yxat/oyna Esc'ni o'zi ishlatgan bo'lsa (preventDefault) yoki bu oyna eng ustda bo'lmasa — yopilmaydi
      if (openStack[openStack.length - 1] !== id) return
      e.preventDefault()
      onCloseRef.current()
    }
    window.addEventListener('keydown', handleKeyDown)

    return () => {
      unlockBodyScroll()
      const i = openStack.lastIndexOf(id)
      if (i >= 0) openStack.splice(i, 1)
      window.removeEventListener('keydown', handleKeyDown)
    }
  }, [isOpen])

  // Klaviatura: ochilganda fokus oyna ichiga o'tadi, Tab oyna ichida aylanadi, yopilganda avvalgi joyga qaytadi
  const contentRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!isOpen || !mounted) return
    const previouslyFocused = document.activeElement as HTMLElement | null
    const node = contentRef.current
    const focusables = () =>
      node
        ? Array.from(
            node.querySelectorAll<HTMLElement>(
              'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
            )
          ).filter((el) => el.offsetParent !== null)
        : []
    const first = focusables()[0]
    ;(first ?? node)?.focus({ preventScroll: true })

    const trap = (e: KeyboardEvent) => {
      if (e.key !== 'Tab' || !node) return
      const items = focusables()
      if (items.length === 0) return
      const firstEl = items[0]
      const lastEl = items[items.length - 1]
      if (e.shiftKey && document.activeElement === firstEl) {
        e.preventDefault()
        lastEl.focus()
      } else if (!e.shiftKey && document.activeElement === lastEl) {
        e.preventDefault()
        firstEl.focus()
      }
    }
    document.addEventListener('keydown', trap)
    return () => {
      document.removeEventListener('keydown', trap)
      previouslyFocused?.focus?.({ preventScroll: true })
    }
  }, [isOpen, mounted])

  if (!isOpen || !mounted) return null

  return createPortal(
    <div
      className={cn(
        'fixed inset-0 z-[100] flex items-center justify-center p-4',
        // Xiralashtirish yo'q: butun ekranni (ostidagi katta taxta bilan) xiralashtirish har ochilishda qotiradi
        'bg-black/60 transition-opacity duration-200',
        className
      )}
      onMouseDown={(e) => {
        downOnBackdrop.current = e.target === e.currentTarget
      }}
      onClick={(e) => {
        const fromBackdrop = downOnBackdrop.current
        downOnBackdrop.current = false
        if (fromBackdrop && e.target === e.currentTarget) onClose()
      }}
      style={{
        position: 'fixed',
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        width: '100%',
        height: '100%',
        margin: 0,
      }}
    >
      <div
        ref={contentRef}
        role="dialog"
        aria-modal="true"
        tabIndex={-1}
        className={cn(
          // dvh — iPhone'da manzil qatori/klaviatura çiqqanda ham oyna ekranga sig'adi (vh Safari'da undan katta)
          'w-full max-h-[90dvh] overflow-y-auto rounded-xl shadow-2xl focus:outline-none',
          'animate-in fade-in zoom-in-95 duration-200',
          contentClassName
        )}
        onClick={(e) => e.stopPropagation()}
      >
        {children}
      </div>
    </div>,
    document.body
  )
}
