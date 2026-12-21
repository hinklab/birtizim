'use client'

// Sayt uslubidagi audio/video pleyer. Brauzerning standart boshqaruvlari o'rniga o'zimizniki:
// ijro/pauza, vaqt chizig'i (bosib yoki sudrab o'tish), vaqt, tezlik (1x/1.5x/2x), ovoz, to'liq ekran (video).
// Klaviatura: Probel — ijro/pauza, ← → — 5 soniya, M — ovozsiz.

import { useCallback, useEffect, useRef, useState } from 'react'
import { Loader2, Maximize, Pause, Play, Volume2, VolumeX } from 'lucide-react'
import { cn } from '@/lib/utils'

export type MediaKind = 'audio' | 'video'

const AUDIO_EXT = /\.(ogg|oga|opus|mp3|m4a|wav|aac|amr|wma|flac|weba)$/i
const VIDEO_EXT = /\.(mp4|mov|webm|avi|mkv|3gp|m4v)$/i

/** Fayl audio yoki video ekanini nomi/turidan aniqlaydi; bo'lmasa null */
export function mediaKindOf(name: string, contentType?: string | null): MediaKind | null {
  const ct = (contentType || '').toLowerCase()
  if (ct.startsWith('audio/')) return 'audio'
  if (ct.startsWith('video/')) return 'video'
  if (AUDIO_EXT.test(name)) return 'audio'
  if (VIDEO_EXT.test(name)) return 'video'
  return null
}

function fmt(t: number) {
  if (!Number.isFinite(t) || t < 0) return '0:00'
  const s = Math.floor(t % 60)
  const m = Math.floor(t / 60) % 60
  const h = Math.floor(t / 3600)
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}` : `${m}:${String(s).padStart(2, '0')}`
}

const SPEEDS = [1, 1.5, 2]

export function MediaPlayer({
  src, kind, title, autoPlay = false, className,
}: {
  src: string
  kind: MediaKind
  title?: string
  autoPlay?: boolean
  className?: string
}) {
  const ref = useRef<HTMLAudioElement & HTMLVideoElement>(null)
  const wrapRef = useRef<HTMLDivElement>(null)
  const barRef = useRef<HTMLDivElement>(null)
  const [playing, setPlaying] = useState(false)
  const [time, setTime] = useState(0)
  const [duration, setDuration] = useState(0)
  const [buffered, setBuffered] = useState(0)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [muted, setMuted] = useState(false)
  const [speed, setSpeed] = useState(1)
  const [seeking, setSeeking] = useState(false)
  const retried = useRef(false)

  const el = () => ref.current

  const toggle = useCallback(() => {
    const m = el()
    if (!m) return
    if (m.paused) m.play().catch(() => {})
    else m.pause()
  }, [])

  const seekTo = useCallback((t: number) => {
    const m = el()
    if (!m || !Number.isFinite(m.duration)) return
    m.currentTime = Math.max(0, Math.min(m.duration, t))
    setTime(m.currentTime)
  }, [])

  // Vaqt chizig'ini sudrash
  const posFromEvent = (clientX: number) => {
    const bar = barRef.current
    if (!bar || !duration) return 0
    const r = bar.getBoundingClientRect()
    return Math.max(0, Math.min(1, (clientX - r.left) / r.width)) * duration
  }
  useEffect(() => {
    if (!seeking) return
    const move = (e: PointerEvent) => seekTo(posFromEvent(e.clientX))
    const up = () => setSeeking(false)
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
    return () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seeking, duration])

  // Boshqa pleyer ijro etilsa, bunisi to'xtaydi (bir vaqtda bitta ovoz)
  useEffect(() => {
    const onOther = (e: Event) => { if ((e as CustomEvent).detail !== ref.current) ref.current?.pause() }
    window.addEventListener('media-player-play', onOther)
    return () => window.removeEventListener('media-player-play', onOther)
  }, [])

  function onKey(e: React.KeyboardEvent) {
    const m = el()
    if (!m) return
    if (e.key === ' ' || e.key === 'k') { e.preventDefault(); toggle() }
    else if (e.key === 'ArrowRight') { e.preventDefault(); seekTo(m.currentTime + 5) }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); seekTo(m.currentTime - 5) }
    else if (e.key === 'm') { e.preventDefault(); m.muted = !m.muted; setMuted(m.muted) }
  }

  const mediaProps = {
    ref,
    src,
    preload: 'metadata' as const,
    autoPlay,
    playsInline: true,
    onLoadedMetadata: () => { const m = el(); if (m) { setDuration(m.duration); setLoading(false) } },
    onDurationChange: () => { const m = el(); if (m && Number.isFinite(m.duration)) setDuration(m.duration) },
    onTimeUpdate: () => { const m = el(); if (m && !seeking) setTime(m.currentTime) },
    onProgress: () => {
      const m = el()
      if (m && m.buffered.length && Number.isFinite(m.duration)) setBuffered(m.buffered.end(m.buffered.length - 1) / m.duration)
    },
    onPlay: () => { setPlaying(true); window.dispatchEvent(new CustomEvent('media-player-play', { detail: ref.current })) },
    onPause: () => setPlaying(false),
    onEnded: () => setPlaying(false),
    onWaiting: () => setLoading(true),
    onCanPlay: () => setLoading(false),
    onError: () => {
      // Imzolangan havola muddati o'tgan bo'lishi mumkin — bir marta qayta urinamiz
      const m = el()
      if (m && !retried.current && src.startsWith('/api/')) {
        retried.current = true
        const at = m.currentTime
        m.src = `${src}${src.includes('?') ? '&' : '?'}r=${Date.now()}`
        m.currentTime = at
        return
      }
      setLoading(false)
      setError("Faylni ijro etib bölmadi — brauzer bu formatni qöllamasligi mumkin. Yuklab olib oçing.")
    },
  }

  const pct = duration ? (time / duration) * 100 : 0
  const controls = (
    <div className={cn('flex items-center gap-2.5', kind === 'video' && 'px-3 py-2')}>
      <button
        type="button"
        onClick={toggle}
        disabled={Boolean(error)}
        aria-label={playing ? 'Pauza' : 'Ijro etiş'}
        className={cn(
          'w-9 h-9 shrink-0 rounded-full flex items-center justify-center transition-colors disabled:opacity-40',
          kind === 'video' ? 'bg-white/90 text-slate-900 hover:bg-white' : 'bg-blue-600 text-white hover:bg-blue-700'
        )}
      >
        {loading && playing ? <Loader2 className="w-4 h-4 animate-spin" /> : playing ? <Pause className="w-4 h-4" fill="currentColor" /> : <Play className="w-4 h-4 ml-0.5" fill="currentColor" />}
      </button>

      <div className="flex-1 min-w-0">
        <div
          ref={barRef}
          role="slider"
          tabIndex={-1}
          aria-label="Vaqt çiziği"
          aria-valuemin={0}
          aria-valuemax={Math.round(duration)}
          aria-valuenow={Math.round(time)}
          aria-valuetext={`${fmt(time)} / ${fmt(duration)}`}
          onPointerDown={(e) => { setSeeking(true); seekTo(posFromEvent(e.clientX)) }}
          className="group relative h-4 flex items-center cursor-pointer touch-none"
        >
          <div className={cn('relative h-1.5 w-full rounded-full overflow-hidden', kind === 'video' ? 'bg-white/25' : 'bg-slate-200')}>
            <div className={cn('absolute inset-y-0 left-0', kind === 'video' ? 'bg-white/40' : 'bg-slate-300')} style={{ width: `${buffered * 100}%` }} />
            <div className={cn('absolute inset-y-0 left-0', kind === 'video' ? 'bg-white' : 'bg-blue-600')} style={{ width: `${pct}%` }} />
          </div>
          <div
            className={cn('absolute w-3.5 h-3.5 -ml-[calc(7*var(--px))] rounded-full shadow transition-transform scale-0 group-hover:scale-100',
              seeking && 'scale-100', kind === 'video' ? 'bg-white' : 'bg-blue-600 ring-2 ring-white')}
            style={{ left: `${pct}%` }}
          />
        </div>
        {kind === 'audio' && title && (
          <p className="text-2xs text-slate-500 truncate leading-tight">{title}</p>
        )}
      </div>

      <span className={cn('text-xs tabular-nums shrink-0', kind === 'video' ? 'text-white' : 'text-slate-600')}>
        {fmt(time)} / {fmt(duration)}
      </span>

      <button
        type="button"
        onClick={() => {
          const next = SPEEDS[(SPEEDS.indexOf(speed) + 1) % SPEEDS.length]
          setSpeed(next)
          if (el()) el()!.playbackRate = next
        }}
        aria-label={`Tezlik: ${speed}x`}
        className={cn('h-7 min-w-[calc(38*var(--px))] px-1.5 rounded-md text-xs font-semibold tabular-nums shrink-0',
          kind === 'video' ? 'text-white hover:bg-white/15' : 'text-slate-600 hover:bg-slate-100')}
      >
        {speed}x
      </button>

      <button
        type="button"
        onClick={() => { const m = el(); if (m) { m.muted = !m.muted; setMuted(m.muted) } }}
        aria-label={muted ? 'Ovozni yoqiş' : 'Ovozsiz'}
        className={cn('p-1.5 rounded-md shrink-0', kind === 'video' ? 'text-white hover:bg-white/15' : 'text-slate-500 hover:bg-slate-100')}
      >
        {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
      </button>

      {kind === 'video' && (
        <button
          type="button"
          onClick={() => { const w = wrapRef.current; if (!w) return; document.fullscreenElement ? document.exitFullscreen() : w.requestFullscreen?.() }}
          aria-label="To'liq ekran"
          className="p-1.5 rounded-md text-white hover:bg-white/15 shrink-0"
        >
          <Maximize className="w-4 h-4" />
        </button>
      )}
    </div>
  )

  if (kind === 'audio') {
    return (
      <div
        tabIndex={0}
        onKeyDown={onKey}
        aria-label={title ? `Audio: ${title}` : 'Audio pleyer'}
        className={cn('rounded-xl border border-slate-200 bg-white px-3 py-2', className)}
      >
        <audio {...mediaProps} className="hidden" />
        {controls}
        {error && <p className="mt-1 text-xs text-red-600">{error}</p>}
      </div>
    )
  }

  return (
    <div
      ref={wrapRef}
      tabIndex={0}
      onKeyDown={onKey}
      aria-label={title ? `Video: ${title}` : 'Video pleyer'}
      className={cn('group/v relative rounded-xl overflow-hidden bg-slate-900', className)}
    >
      <video {...mediaProps} onClick={toggle} className="block w-full max-h-[60vh] bg-black cursor-pointer" />
      {/* O'rtadagi katta tugma — pauzada */}
      {!playing && !error && (
        <button
          type="button"
          onClick={toggle}
          aria-hidden="true"
          tabIndex={-1}
          className="absolute inset-0 m-auto w-14 h-14 rounded-full bg-black/55 text-white flex items-center justify-center hover:bg-black/70"
        >
          {loading && autoPlay ? <Loader2 className="w-6 h-6 animate-spin" /> : <Play className="w-6 h-6 ml-1" fill="currentColor" />}
        </button>
      )}
      <div className={cn(
        'absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 to-transparent pt-6 transition-opacity',
        playing ? 'opacity-0 group-hover/v:opacity-100 group-focus-within/v:opacity-100' : 'opacity-100'
      )}>
        {controls}
      </div>
      {error && <p className="absolute top-2 left-2 right-2 rounded-lg bg-red-600/90 px-3 py-2 text-xs text-white">{error}</p>}
    </div>
  )
}
