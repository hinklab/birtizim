'use client'

// Ichki bo'limlar (tablar) — raqam tugmalari bilan: 1 — birinchi tab, 2 — ikkinchi, ... 9.
// Har sahifaning asosiy tab qatori `data-hotkey-tabs` belgisiga ega (oyna ichidagi tablar emas).
// Matn yozilayotganda, oyna/menyu ochiq bo'lsa yoki Ctrl/Alt/Shift bilan bosilsa — ishlamaydi.
// Asosiy qatordagi raqamlar ham, raqamlar paneli (Num Lock yoqiq) ham ishlaydi.

import { useEffect } from 'react'

const NAV_KEYS = /^(Tab|ArrowUp|ArrowDown|ArrowLeft|ArrowRight|Home|End|PageUp|PageDown)$/

export function TabHotkeys() {
  useEffect(() => {
    // Fokus ramkasi rejimi (app/layout.tsx dagi skript bilan bir xil) — sahifa to'liq yangilanmagan
    // bo'lsa ham ishlasin: oxirgi harakat sichqoncha → ramka yo'q, Tab/strelka → ramka bor
    const html = document.documentElement
    const onPointer = () => html.setAttribute('data-input', 'pointer')
    const onNavKey = (e: KeyboardEvent) => { if (NAV_KEYS.test(e.key)) html.setAttribute('data-input', 'keyboard') }
    if (!html.hasAttribute('data-input')) {
      html.setAttribute('data-input', 'pointer')
      window.addEventListener('pointerdown', onPointer, true)
      window.addEventListener('keydown', onNavKey, true)
    }

    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.shiftKey || e.repeat || e.defaultPrevented) return
      const m = /^(?:Digit|Numpad)([1-9])$/.exec(e.code)
      if (!m) return
      const t = e.target instanceof HTMLElement ? e.target : null
      if (t?.closest('input, textarea, select, [contenteditable=""], [contenteditable="true"], audio, video')) return
      if (document.querySelector('[role="dialog"], [role="alertdialog"], [role="menu"]')) return
      // Ko'rinib turgan birinchi asosiy tab qatori
      const strip = Array.from(document.querySelectorAll<HTMLElement>('[data-hotkey-tabs]')).find((el) => el.offsetParent !== null)
      if (!strip) return
      const tabs = Array.from(strip.querySelectorAll<HTMLElement>('[role="tab"], a[href]')).filter(
        (el) => el.offsetParent !== null && !(el as HTMLButtonElement).disabled && el.getAttribute('aria-disabled') !== 'true'
      )
      const tab = tabs[Number(m[1]) - 1]
      if (!tab) return
      e.preventDefault()
      // Faqat bosiladi — fokus berilmaydi. Qatorda avvalgi bosishdan qolgan fokus ham olinadi:
      // aks holda eski tab atrofida ko'k ramka qolib ketadi
      const active = document.activeElement
      if (active instanceof HTMLElement && strip.contains(active)) active.blur()
      tab.click()
    }
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('pointerdown', onPointer, true)
      window.removeEventListener('keydown', onNavKey, true)
    }
  }, [])
  return null
}
