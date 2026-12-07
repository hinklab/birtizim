'use client'

// Filtr va tablarni eslab qolish (2026-11-26): boşqa sahifaga ötib qaytganda yoki sahifa yangilanganda
// tanlangan filtr saqlanadi. Brauzer xotirasiga (localStorage) faqat qiymat O'ZGARGANDA yoziladi va sahifa
// oçilganda BIR MARTA öqiladi — har renderda emas, şuning uçun qotişga sabab bölmaydi.
// Server bilan bir xil çizilişi uçun birinçi çizilişda standart qiymat, keyin saqlangani qöyiladi.
//
//   const [tab, setTab] = usePersistentState('clients.tab', 'all')

import { useCallback, useEffect, useRef, useState } from 'react'

const PREFIX = 'pf-f:'

export function usePersistentState<T>(key: string, initial: T, validate?: (v: unknown) => v is T) {
  const [value, setValue] = useState<T>(initial)
  const loaded = useRef(false)

  useEffect(() => {
    try {
      const raw = localStorage.getItem(PREFIX + key)
      if (raw != null) {
        const v = JSON.parse(raw) as unknown
        if (!validate || validate(v)) setValue(v as T)
      }
    } catch { /* buzilgan qiymat — standart qoladi */ }
    loaded.current = true
  }, [key]) // eslint-disable-line react-hooks/exhaustive-deps

  const set = useCallback((next: T | ((prev: T) => T)) => {
    setValue((prev) => {
      const v = typeof next === 'function' ? (next as (p: T) => T)(prev) : next
      try { localStorage.setItem(PREFIX + key, JSON.stringify(v)) } catch { /* xotira to'la — e'tiborsiz */ }
      return v
    })
  }, [key])

  return [value, set] as const
}
