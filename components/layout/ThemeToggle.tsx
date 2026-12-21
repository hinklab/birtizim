'use client'

// Yorug' / qorong'i rejim. Tanlov brauzerda saqlanadi (pf_theme); sahifa ochilganda
// app/layout.tsx'dagi kichik skript sinfni chizishdan OLDIN qo'yadi — oq "miltillash" bo'lmaydi.
//
// Almashish (View Transitions API — brauzer eski va yangi ko'rinishning suratini oladi, animatsiya kompozitorda):
//  • yorug' → qorong'i: qorong'i rang bosilgan ikonkaning markazidan doira bo'lib butun ekranga yoyiladi;
//  • qorong'i → yorug': qorong'i doira teskari — ekrandan ikonkaga qaytib yig'iladi.
// Tez-tez bosish mumkin: har bosishda oldingi animatsiya darhol tugatiladi va yangisi boshlanadi.
// Qo'llamaydigan brauzer, "Harakatni kamaytirish" yoki ko'rinmayotgan sahifada — bir zumda almashadi.

import { useEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { Moon, Sun } from 'lucide-react'
import { cn } from '@/lib/utils'

export const THEME_KEY = 'pf_theme'

/** Yoyilish: tez boshlanib, ohista to'xtaydi. Yig'ilish: ohista boshlanib, ikonkaga yumshoq kiradi */
const REVEAL_MS = 720
const EXPAND_EASE = 'cubic-bezier(0.22, 1, 0.36, 1)'
const COLLAPSE_EASE = 'cubic-bezier(0.55, 0, 0.35, 1)'

export function applyTheme(theme: 'light' | 'dark') {
  const root = document.documentElement
  root.classList.toggle('dark', theme === 'dark')
  root.style.colorScheme = theme
}

type ViewTransition = { ready: Promise<void>; finished: Promise<void>; updateCallbackDone: Promise<void>; skipTransition?: () => void }
type ViewTransitionDoc = Document & { startViewTransition?: (cb: () => void) => ViewTransition }

/** Hozir ketayotgan o'tish va so'ralgan mavzu: tez bosilganda keyingi mavzu shundan hisoblanadi (DOM hali yangilanmagan bo'lishi mumkin) */
let activeVT: ViewTransition | null = null
let targetTheme: 'light' | 'dark' | null = null

/** Chap menyu pastida, profil ustida: ochiq menyuda — yozuv va almashtirgich, yig'ilganda — faqat ikonka */
export function ThemeToggle({ expanded = true }: { expanded?: boolean }) {
  const [dark, setDark] = useState(false)
  const iconRef = useRef<SVGSVGElement>(null)

  useEffect(() => {
    setDark(document.documentElement.classList.contains('dark'))
  }, [])

  function toggle() {
    const root = document.documentElement
    const current = targetTheme ?? (root.classList.contains('dark') ? 'dark' : 'light')
    const next = current === 'dark' ? 'light' : 'dark'
    targetTheme = next

    let swapped = false
    const swap = () => {
      if (swapped) return
      swapped = true
      // Ranglar bir zumda almashsin — elementlarning o'z o'tish animatsiyalari shu lahzada o'chiriladi
      root.classList.add('theme-switching')
      applyTheme(next)
      try { localStorage.setItem(THEME_KEY, next) } catch {}
      // Almashtirgich holati ham yangi suratga tushsin
      flushSync(() => setDark(next === 'dark'))
    }

    const doc = document as ViewTransitionDoc
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const icon = iconRef.current?.getBoundingClientRect()
    // Oldingi animatsiya hali ketayotgan bo'lsa — darhol tugaydi (uning almashtirishi baribir bajariladi)
    if (activeVT) { try { activeVT.skipTransition?.() } catch {} }

    if (!doc.startViewTransition || reduce || !icon || document.hidden) {
      swap()
      targetTheme = null
      window.setTimeout(() => root.classList.remove('theme-switching'), 80)
      return
    }

    // Doira markazi — aynan bosilgan ikonkaning markazi; radiusi — eng uzoq burchakkacha
    const x = icon.left + icon.width / 2
    const y = icon.top + icon.height / 2
    const r = Math.hypot(Math.max(x, window.innerWidth - x), Math.max(y, window.innerHeight - y))
    const toDark = next === 'dark'

    root.classList.add('theme-reveal')
    // Yig'ilishda eski (qorong'i) surat ustda turadi va doira bo'lib kichrayadi
    root.classList.toggle('theme-reveal-out', !toDark)

    const vt = doc.startViewTransition(swap)
    activeVT = vt
    const finish = () => {
      if (activeVT !== vt) return // yangiroq bosish o'z holatini boshqaradi
      activeVT = null
      targetTheme = null
      root.classList.remove('theme-switching', 'theme-reveal', 'theme-reveal-out')
    }
    // Himoya: brauzer o'tishni boshlay olmasa (sahifa chizilmayapti, oyna yig'ilgan…) — animatsiyasiz almashadi
    const guard = window.setTimeout(() => {
      if (swapped) return
      try { vt.skipTransition?.() } catch {}
      swap()
      finish()
    }, 1200)
    vt.updateCallbackDone.then(() => window.clearTimeout(guard)).catch(() => {})

    vt.ready.then(() => {
      const small = `circle(0px at ${x}px ${y}px)`
      const full = `circle(${r}px at ${x}px ${y}px)`
      root.animate(
        { clipPath: toDark ? [small, full] : [full, small] },
        {
          duration: REVEAL_MS,
          easing: toDark ? EXPAND_EASE : COLLAPSE_EASE,
          fill: 'forwards',
          pseudoElement: toDark ? '::view-transition-new(root)' : '::view-transition-old(root)',
        }
      )
    }).catch(() => {})
    vt.finished.finally(finish)
  }

  const Icon = dark ? Moon : Sun
  return (
    <button
      type="button"
      role="switch"
      aria-checked={dark}
      onClick={toggle}
      title={dark ? "Yorug' rejimga öting" : "Qorongi rejimga öting"}
      className={cn(
        'w-full flex items-center rounded-xl text-white/75 hover:bg-white/10 hover:text-white transition-colors select-none',
        expanded ? 'gap-3 px-3 py-2.5' : 'justify-center p-2.5'
      )}
    >
      <Icon ref={iconRef} className={cn('w-[calc(18*var(--px))] h-[calc(18*var(--px))] shrink-0', dark ? 'text-white/80' : 'text-amber-300')} aria-hidden="true" />
      {expanded && (
        <>
          <span className="flex-1 text-left text-sm font-medium">Qorongi rejim</span>
          {/* Almashtirgich — menyu rangida (ko'k yo'q): yoqilganda och yo'lak, to'q tugmacha */}
          <span aria-hidden="true" className={cn('relative w-9 h-5 rounded-full transition-colors', dark ? 'bg-[#eceae8]' : 'bg-white/20')}>
            <span className={cn('absolute top-0.5 left-0.5 w-4 h-4 rounded-full transition-transform', dark ? 'translate-x-4 bg-[#373435]' : 'bg-white')} />
          </span>
        </>
      )}
      {!expanded && <span className="sr-only">Qorongi rejim</span>}
    </button>
  )
}
