'use client'

// CRM suhbatidagi ovozli xabar — Telegram uslubida (L24): dumaloq ijro tugmasi, ovozning haqiqiy to'lqini (ustunchalar),
// eshitilgan qismi ko'k; to'lqinni bosib istalgan joyga o'tish; ostida vaqt, yonida tezlik (1x → 1.5x → 2x).
// To'lqin faylning o'zidan chiziladi (Web Audio decodeAudioData). Brauzer formatni o'qiy olmasa (masalan eski Safari
// OGG/Opus'ni) — tekis ustunchalar, ijro baribir ishlaydi.

import { useEffect, useRef, useState } from 'react'
import { Loader2, Pause, Play } from 'lucide-react'
import { cn } from '@/lib/utils'

const BARS = 44
const SPEEDS = [1, 1.5, 2] as const
/** Bir fayl to'lqini qayta hisoblanmasin (chat qayta chizilganda) */
const peaksCache = new Map<string, number[]>()
/** To'lqin brauzerda ham saqlanadi (qayta oçilganda fayl yana yuklanmasin). Kalit — fayl manzili, imzosiz */
const LS_KEY = 'voice.peaks.v1'
const fileKey = (src: string) => src.split('?')[0]
function storedPeaks(src: string): number[] | null {
  try { return (JSON.parse(localStorage.getItem(LS_KEY) || '{}') as Record<string, number[]>)[fileKey(src)] ?? null } catch { return null }
}
function storePeaks(src: string, peaks: number[]) {
  try {
    const all = JSON.parse(localStorage.getItem(LS_KEY) || '{}') as Record<string, number[]>
    all[fileKey(src)] = peaks.map((v) => Math.round(v * 100) / 100)
    const keys = Object.keys(all)
    for (const k of keys.slice(0, Math.max(0, keys.length - 300))) delete all[k] // eng eskilari çiqib ketadi
    localStorage.setItem(LS_KEY, JSON.stringify(all))
  } catch { /* joy tugagan yoki yopiq rejim */ }
}

async function loadPeaks(src: string): Promise<number[] | null> {
  const hit = peaksCache.get(src)
  if (hit) return hit
  try {
    // no-store: <audio> şu faylni CORS'siz yuklab brauzer keşiga qöygan bölsa, keşdagi javob fetch'ga berilmaydi
    // (CORS sarlavhasi yöq) va to'lqin çiqmay qolardi — ba'zi qöng'iroqlarda tekis çiziq sababi şu edi (2026-12-14)
    const buf = await fetch(src, { cache: 'no-store' }).then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(r.status)))
    const Ctx = window.AudioContext || (window as any).webkitAudioContext
    const ctx: AudioContext = new Ctx()
    const audio = await ctx.decodeAudioData(buf)
    ctx.close().catch(() => {})
    const data = audio.getChannelData(0)
    const step = Math.max(1, Math.floor(data.length / BARS))
    const raw: number[] = []
    for (let b = 0; b < BARS; b++) {
      let sum = 0
      const from = b * step
      const to = Math.min(data.length, from + step)
      for (let i = from; i < to; i++) sum += data[i] * data[i]
      raw.push(Math.sqrt(sum / Math.max(1, to - from)))
    }
    const max = Math.max(...raw, 1e-6)
    const peaks = raw.map((v) => Math.max(0.12, Math.min(1, v / max)))
    peaksCache.set(src, peaks)
    storePeaks(src, peaks)
    return peaks
  } catch {
    return null
  }
}

/** To'lqinlar navbati: bir vaqtda bitta fayl yuklanadi (röyxatda 100 ta yozuv bölsa ham sahifa oğirlaşmaydi) */
let queue: Promise<unknown> = Promise.resolve()
function queuePeaks(src: string): Promise<number[] | null> {
  const job = queue.then(() => loadPeaks(src))
  queue = job.catch(() => null)
  return job
}

const fmt = (t: number) => {
  if (!Number.isFinite(t) || t < 0) t = 0
  const s = Math.floor(t)
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

/** Hozir ijro etilayotgan ovozli xabar — bir vaqtda faqat bittasi: boshqasi bosilsa, avvalgisi to'xtaydi (2026-12-02) */
let nowPlaying: HTMLAudioElement | null = null

/**
 * `tone`: 'tg' — chatdagi Telegram uslubi (ko'k); 'ink' — sayt rangi (qo'ng'iroq yozuvlari, 2026-12-12).
 * `className` — o'lcham (standart 300 px).
 */
export function VoiceNote({ src, duration, ours = false, tone: look = 'tg', className, lazy = false, peaks: given, onPeaks }: {
  src: string; duration?: number | null; ours?: boolean; tone?: 'tg' | 'ink'; className?: string
  /** Röyxatda (Qöng'iroqlar, lid tarixi): to'lqin faqat qator ekranda körinsa va navbat bilan hisoblanadi, ovoz fayli
   *  ▶ bosilgunça pleyerga yuklanmaydi — 100 ta qator 100 ta faylni birdan tortmasin (2026-12-14) */
  lazy?: boolean
  /** Bazada saqlangan tayyor to'lqin (bölsa fayl umuman yuklanmaydi) va yangi hisoblangan to'lqinni saqlaş */
  peaks?: number[] | null
  onPeaks?: (peaks: number[]) => void
}) {
  const audioRef = useRef<HTMLAudioElement>(null)
  const boxRef = useRef<HTMLDivElement>(null)
  const ready = Array.isArray(given) && given.length === BARS ? given : null
  const [peaks, setPeaks] = useState<number[] | null>(() => ready ?? peaksCache.get(src) ?? null)
  const [wanted, setWanted] = useState(!lazy)
  const onPeaksRef = useRef(onPeaks)
  onPeaksRef.current = onPeaks
  // Röyxatda: qator ekranga kirganda to'lqin navbatga qöyiladi
  useEffect(() => {
    if (!lazy || wanted || peaks) return
    const el = boxRef.current
    if (!el || typeof IntersectionObserver === 'undefined') { setWanted(true); return }
    const io = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) { setWanted(true); io.disconnect() } }, { rootMargin: '200px' })
    io.observe(el)
    return () => io.disconnect()
  }, [lazy, wanted, peaks])
  const [playing, setPlaying] = useState(false)
  const [loading, setLoading] = useState(false)
  const [time, setTime] = useState(0)
  const [total, setTotal] = useState<number>(duration || 0)
  const [speed, setSpeed] = useState<(typeof SPEEDS)[number]>(1)

  useEffect(() => {
    let alive = true
    if (!peaks) {
      const saved = storedPeaks(src)
      if (saved) { peaksCache.set(src, saved); setPeaks(saved); onPeaksRef.current?.(saved) }
      else if (wanted) (lazy ? queuePeaks(src) : loadPeaks(src)).then((p) => {
        if (p) onPeaksRef.current?.(p)
        if (alive) setPeaks(p ?? Array(BARS).fill(0.3))
      })
    }
    return () => { alive = false }
  }, [src, peaks, wanted, lazy])

  const toggle = async () => {
    const a = audioRef.current
    if (!a) return
    setWanted(true)
    if (!a.paused) { a.pause(); return }
    setLoading(true)
    try { await a.play() } catch { /* foydalanuvchi to'xtatdi yoki format o'qilmadi */ } finally { setLoading(false) }
  }
  const seek = (e: React.MouseEvent<HTMLDivElement>) => {
    const a = audioRef.current
    if (!a || !total) return
    const r = e.currentTarget.getBoundingClientRect()
    a.currentTime = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)) * total
    setTime(a.currentTime)
  }
  const cycleSpeed = () => {
    const next = SPEEDS[(SPEEDS.indexOf(speed) + 1) % SPEEDS.length]
    setSpeed(next)
    if (audioRef.current) audioRef.current.playbackRate = next
  }

  const progress = total ? time / total : 0
  const bars = peaks ?? Array(BARS).fill(0.3)
  const tone = ours
    ? { btn: 'bg-white text-slate-900', on: 'bg-white', off: 'bg-white/30', meta: 'text-white/70', speed: 'text-white/80 hover:bg-white/10' }
    : look === 'ink'
    ? { btn: 'bg-[#373435] text-white', on: 'bg-[#373435]', off: 'bg-slate-300', meta: 'text-slate-500', speed: 'text-slate-600 hover:bg-slate-100' }
    : { btn: 'bg-sky-500 text-white', on: 'bg-sky-500', off: 'bg-slate-300', meta: 'text-slate-500', speed: 'text-slate-600 hover:bg-slate-100' }

  return (
    <div ref={boxRef} className={cn('flex items-center gap-3 w-[calc(300*var(--px))] max-w-full py-0.5', className)}>
      <audio ref={audioRef} src={src} preload={lazy ? 'none' : 'metadata'}
        onLoadedMetadata={(e) => { const d = e.currentTarget.duration; if (Number.isFinite(d) && d > 0) setTotal(d) }}
        onTimeUpdate={(e) => setTime(e.currentTarget.currentTime)}
        onPlay={(e) => {
          const a = e.currentTarget
          if (nowPlaying && nowPlaying !== a && !nowPlaying.paused) nowPlaying.pause()
          nowPlaying = a
          setPlaying(true)
        }}
        onPause={(e) => { if (nowPlaying === e.currentTarget) nowPlaying = null; setPlaying(false) }}
        onEnded={(e) => { if (nowPlaying === e.currentTarget) nowPlaying = null; setPlaying(false); e.currentTarget.currentTime = 0; setTime(0) }} />
      <button type="button" onClick={toggle} aria-label={playing ? 'Pauza' : 'Eşitiş'}
        className={cn(look === 'ink' ? 'w-9 h-9' : 'w-11 h-11', 'shrink-0 rounded-full inline-flex items-center justify-center transition-transform active:scale-95', tone.btn)}>
        {loading ? <Loader2 className="w-5 h-5 animate-spin" /> : playing ? <Pause className="w-5 h-5 fill-current" /> : <Play className="w-5 h-5 ml-0.5 fill-current" />}
      </button>
      <div className="flex-1 min-w-0">
        <div role="slider" aria-label="Ovozli xabar" aria-valuemin={0} aria-valuemax={Math.round(total)} aria-valuenow={Math.round(time)}
          tabIndex={0} onClick={seek}
          onKeyDown={(e) => {
            const a = audioRef.current
            if (!a) return
            if (e.key === 'ArrowRight') a.currentTime = Math.min(total, a.currentTime + 2)
            if (e.key === 'ArrowLeft') a.currentTime = Math.max(0, a.currentTime - 2)
          }}
          className="h-7 flex items-center gap-[2px] cursor-pointer">
          {bars.map((p, i) => (
            <span key={i} className={cn('flex-1 rounded-full transition-colors', (i + 0.5) / bars.length <= progress ? tone.on : tone.off)}
              style={{ height: `${Math.round(p * 100)}%`, minHeight: 3 }} />
          ))}
        </div>
        <div className={cn('mt-0.5 flex items-center justify-between text-2xs tabular-nums', tone.meta)}>
          <span>{playing || time > 0 ? fmt(time) : fmt(total)}</span>
          <button type="button" onClick={cycleSpeed} aria-label="Eşitiş tezligi"
            className={cn('px-1.5 rounded-md font-semibold', tone.speed)}>{speed}x</button>
        </div>
      </div>
    </div>
  )
}
