'use client'

// Profil → Bu kompyuter: ko'rinish rejimi (Yengil / Shisha) va kompyuter haqida ma'lumot.
// Standart — Yengil (lib/perf/mode.ts). Raqamlar sayt qotsa sababini ko'rsatadi: videokarta (kadr tezligi past)
// yoki protsessor (uzoq vazifalar ko'p).

import { useEffect, useState } from 'react'
import { Monitor } from 'lucide-react'
import { getPerfPref, gpuName, setPerfPref, shouldBeLite, softwareGpu, type PerfPref } from '@/lib/perf/mode'
import { cn } from '@/lib/utils'

const OPTIONS: { value: PerfPref; label: string; hint: string }[] = [
  { value: 'lite', label: 'Yengil', hint: 'Oddiy oq panellar — har qanday kompyuterda tez işlaydi (standart)' },
  { value: 'glass', label: 'Shisha', hint: 'Xiralaştirilgan shaffof panellar — kuçli kompyuter uçun, sekinroq' },
]

type Info = { gpu: string; cores: number | null; memory: number | null; screen: string; fps: number[]; longTasks: number; longTaskMs: number; lite: boolean }

function readInfo(): Info {
  const n = navigator as Navigator & { deviceMemory?: number }
  const s = window.__pfPerf
  return {
    gpu: s?.gpu || gpuName(),
    cores: n.hardwareConcurrency || null,
    memory: n.deviceMemory || null,
    screen: `${window.screen.width}×${window.screen.height}${window.devicePixelRatio !== 1 ? ` (×${window.devicePixelRatio})` : ''}`,
    fps: s?.fps || [],
    longTasks: s?.longTasks || 0,
    longTaskMs: Math.round(s?.longTaskMs || 0),
    lite: shouldBeLite(),
  }
}

export function PerformancePanel() {
  const [pref, setPref] = useState<PerfPref>('lite')
  const [info, setInfo] = useState<Info | null>(null)

  useEffect(() => {
    setPref(getPerfPref())
    setInfo(readInfo())
    const t = setInterval(() => setInfo(readInfo()), 2000)
    return () => clearInterval(t)
  }, [])

  const choose = (v: PerfPref) => {
    setPref(v)
    setPerfPref(v)
    setInfo(readInfo())
  }

  const avgFps = info?.fps.length ? Math.round(info.fps.reduce((s, x) => s + x, 0) / info.fps.length) : null
  const gpuWarn = info && softwareGpu(info.gpu) ? ' — videokarta işlatilmayapti (drayver yöq)' : ''

  const rows: [string, string][] = info ? [
    ['Hozirgi körinish', info.lite ? 'Yengil' : 'Shisha'],
    ['Videokarta', info.gpu + gpuWarn],
    ['Protsessor', info.cores ? `${info.cores} ta yadro` : 'nomaʼlum'],
    ['Xotira', info.memory ? `${info.memory} GB dan kam emas` : 'nomaʼlum'],
    ['Ekran', info.screen],
    ['Aylantiriş tezligi', avgFps ? `${avgFps} kadr/s (oxirgi ${info.fps.length} ta ölçov)` : 'doskani aylantirib köring — ölçanadi'],
    ['Protsessor bandligi', info.longTasks ? `${info.longTasks} ta uzoq vazifa, jami ${(info.longTaskMs / 1000).toFixed(1)} s` : 'yöq'],
  ] : []

  return (
    <section className="rounded-xl border border-slate-200 bg-white">
      <div className="px-6 py-5 flex items-start gap-3 border-b border-slate-100">
        <span className="w-9 h-9 shrink-0 rounded-lg bg-slate-100 text-slate-600 flex items-center justify-center" aria-hidden="true"><Monitor className="w-[calc(18*var(--px))] h-[calc(18*var(--px))]" /></span>
        <div>
          <h2 className="text-base font-semibold text-slate-900">Bu kompyuter</h2>
          <p className="mt-0.5 text-sm text-slate-500 max-w-prose">Körinish rejimi. Tanlov faqat şu kompyuterga tegişli.</p>
        </div>
      </div>
      <div className="px-6 py-5 space-y-5">
        <div role="radiogroup" aria-label="Körinish rejimi" className="grid gap-2 sm:grid-cols-2">
          {OPTIONS.map((o) => (
            <button key={o.value} type="button" role="radio" aria-checked={pref === o.value} onClick={() => choose(o.value)}
              className={cn('text-left rounded-lg border px-4 py-3 transition-colors outline-none focus-visible:ring-2 focus-visible:ring-blue-300',
                pref === o.value ? 'border-slate-900 bg-slate-50' : 'border-slate-200 hover:bg-slate-50')}>
              <span className="block text-sm font-semibold text-slate-900">{o.label}</span>
              <span className="mt-0.5 block text-xs text-slate-500">{o.hint}</span>
            </button>
          ))}
        </div>
        {/* Texnik ma'lumot — kerak bo'lganda ochiladi (Profil sahifasi bir ekranga sig'ishi uchun, 2026-12-02) */}
        {info && (
          <details className="group">
            <summary className="cursor-pointer select-none text-sm text-slate-500 hover:text-slate-900 list-none flex items-center gap-1.5">
              <span className="inline-block transition-transform group-open:rotate-90" aria-hidden="true">›</span>
              Kompyuter maʼlumotlari
            </summary>
            <dl className="mt-3 grid grid-cols-[150px_1fr] gap-x-4 gap-y-1.5 text-sm">
              {rows.map(([k, v]) => (
                <div key={k} className="contents">
                  <dt className="text-slate-500">{k}</dt>
                  <dd className="text-slate-900 break-words">{v}</dd>
                </div>
              ))}
            </dl>
          </details>
        )}
      </div>
    </section>
  )
}
