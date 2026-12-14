'use client'

// Avtomatik "yengil rejim": kompyuter sekin ekanini o'lchaydi va xiralashtirishni o'chiradi.
//  1) Videokarta ishlatilmayapti (drayver yo'q — dasturiy chizish) → darhol yengil.
//  2) Aylantirish/sudrash paytida kadrlar sekin (3 marta ketma-ket, o'rtacha < 30 kadr/s) → yengil.
// Foydalanuvchi o'zi "Shisha" yoki "Yengil"ni tanlagan bo'lsa — o'lchanmaydi (Profil → Bu kompyuter).
// Oxirgi o'lchovlar window.__pfPerf da saqlanadi (Profil sahifasidagi panel ko'rsatadi).

import { useEffect } from 'react'
// 2026-11-27: yengil rejim standart (lib/perf/mode.ts) — avtomatik almashtirish yo'q, faqat o'lchov (Profil paneli uchun).
import { applyPerf, gpuName } from '@/lib/perf/mode'
import { startPerfReport } from '@/lib/perf/report'

type PerfStats = { gpu: string; fps: number[]; longTasks: number; longTaskMs: number }
declare global { interface Window { __pfPerf?: PerfStats } }

export function PerfMonitor() {
  useEffect(() => {
    applyPerf()
    // Qotiş va sekin so'rovlar serverga yoziladi (admin hisoboti: Profil → Bu kompyuter → Qotişlar hisoboti)
    const stopReport = startPerfReport()
    const stats: PerfStats = window.__pfPerf || { gpu: '', fps: [], longTasks: 0, longTaskMs: 0 }
    window.__pfPerf = stats

    // Uzoq davom etgan JS vazifalari (protsessor band) — sekinlik videokartadanmi yoki protsessordanmi, farqlash uchun
    let po: PerformanceObserver | null = null
    try {
      po = new PerformanceObserver((list) => {
        for (const e of list.getEntries()) { stats.longTasks++; stats.longTaskMs += e.duration }
      })
      po.observe({ type: 'longtask', buffered: true })
    } catch { /* brauzer qo'llamaydi */ }

    const idle = (window as any).requestIdleCallback || ((cb: () => void) => setTimeout(cb, 1500))
    idle(() => {
      stats.gpu = gpuName()
    })

    // Aylantirish/sudrash paytida kadr tezligi (1 soniya o'lchanadi)
    let measuring = false
    const measure = () => {
      if (measuring || document.hidden) return
      measuring = true
      const deltas: number[] = []
      let last = performance.now()
      const start = last
      const tick = (t: number) => {
        deltas.push(t - last)
        last = t
        if (t - start < 1000) requestAnimationFrame(tick)
        else {
          measuring = false
          const fps = Math.round(1000 / (deltas.reduce((s, d) => s + d, 0) / Math.max(1, deltas.length)))
          stats.fps = [...stats.fps.slice(-9), fps]
        }
      }
      requestAnimationFrame(tick)
    }
    const opts = { passive: true, capture: true } as const
    window.addEventListener('wheel', measure, opts)
    window.addEventListener('scroll', measure, opts)
    const onDrag = (e: PointerEvent) => { if (e.buttons) measure() }
    window.addEventListener('pointermove', onDrag, opts)
    return () => {
      po?.disconnect()
      stopReport()
      window.removeEventListener('wheel', measure, opts)
      window.removeEventListener('scroll', measure, opts)
      window.removeEventListener('pointermove', onDrag, opts)
    }
  }, [])
  return null
}
