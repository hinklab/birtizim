'use client'

// «Qotişni nima boşladi» belgisi (2026-12-25). Diagnostika uzun kadrda QAYSI kod işlaganini körsatadi (React chizdi),
// lekin NIMA sababdan chizganini körsatmasdi — doskadagi 0,2–0,5 s lik qotişlar şu sabab topilmay qoldi.
// Sahifa har chizilganda qaysi holati özgarganini (nomi bilan) şu yerga yozadi; hisobot (lib/perf/report.ts) uzun
// kadr vaqtiga tushgan belgilarni yozuvga qöşadi: «… · nima: doska[orders, previewUrls]».
// Yuk: har chizilişda o'n-o'n beş ta solishtiriş; serverga faqat qotiş bölganda ketadi.

import { useRef } from 'react'

type Mark = { t: number; s: string }
const marks: Mark[] = []

export function perfMark(s: string) {
  if (typeof performance === 'undefined') return
  marks.push({ t: performance.now(), s })
  if (marks.length > 60) marks.shift()
}

/** [from, to] oralig'idagi belgilar, takrorlari soni bilan: «doska[orders] ×3, doska[designChat]» */
export function perfMarksBetween(from: number, to: number): string {
  const count = new Map<string, number>()
  for (const m of marks) if (m.t >= from && m.t <= to) count.set(m.s, (count.get(m.s) || 0) + 1)
  return Array.from(count, ([s, n]) => (n > 1 ? `${s} ×${n}` : s)).join(', ').slice(0, 110)
}

/**
 * Komponent chizilganda qaysi qiymatlari oldingi chizilişdan farq qilganini belgilaydi.
 * Birinchi chiziliş — «<nom>[ochildi]»; hech biri o'zgarmagan bo'lsa (ota komponent yoki kontekst sabab) — «<nom>[-]»
 */
export function useWhyRender(name: string, vals: Record<string, unknown>) {
  const prev = useRef<Record<string, unknown> | null>(null)
  const p = prev.current
  if (!p) perfMark(`${name}[oçildi]`)
  else {
    const changed: string[] = []
    for (const k in vals) if (!Object.is(vals[k], p[k])) changed.push(k)
    perfMark(`${name}[${changed.length ? changed.join(',') : '-'}]`)
  }
  prev.current = vals
}
