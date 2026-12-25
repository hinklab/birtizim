'use client'

// Bildirishnoma oynasi: buyurtma xodimning o'z ishiga kelganda — ovoz va ekran tepasidan shoshilinchlik rangidagi oyna.
// Yuqoridan tushadi, 3 soniya turadi (sichqoncha ustida bo'lsa kutadi), keyin yonga sirpanib so'nadi.
// Bosilsa — buyurtma ochiladi. Admin hisobida ko'rsatilmaydi. Bir nechta vkladka ochiq bo'lsa — faqat bittasida chiqadi.

import { startTransition, useCallback, useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { AnimatePresence, m } from 'motion/react'
import { AlertTriangle, BellRing, Star, X } from 'lucide-react'
import { MotionProvider } from '@/components/motion/MotionProvider'
import { createClient } from '@/lib/supabase/client'
import { cn } from '@/lib/utils'
import { notificationHref } from '@/lib/notify/link'

type Note = { id: string; order_id: string | null; kind: string; track: string | null; title: string; body: string | null; urgency: string }

const HOLD_MS = 3000
const TONE: Record<string, { box: string; sub: string; icon: string }> = {
  urgent: { box: 'bg-rose-600 text-white ring-rose-700/40', sub: 'text-rose-50/90', icon: 'bg-white/15' },
  soon: { box: 'bg-amber-400 text-slate-900 ring-amber-500/40', sub: 'text-slate-800/80', icon: 'bg-slate-900/10' },
  normal: { box: 'bg-blue-600 text-white ring-blue-700/40', sub: 'text-blue-50/90', icon: 'bg-white/15' },
  // Ball qo'shildi
  success: { box: 'bg-emerald-600 text-white ring-emerald-700/40', sub: 'text-emerald-50/90', icon: 'bg-white/15' },
}

// ── Ovoz (fayl kerak emas — brauzer o'zi chaladi). Brauzer ovozni faqat sahifada biror marta bosilgandan keyin ruxsat beradi ──
let audio: AudioContext | null = null
let touched = false
// Ovoz tizimini ochish (new AudioContext) Windows'da 0,2–0,25 s sahifani qotiradi — oldin bu sahifadagi BIRINCHI bosishda
// bo'lardi (diagnostika 24.12: Orif 225 ms, Abduvali 248 ms). Chromium'da (Chrome, Yandex, Edge) sahifa bir marta bosilgan
// bo'lsa, ovozni keyin ham ochsa bo'ladi — shuning uchun birinchi bildirishnoma kelgandagina ochiladi (ko'p ochilishda
// umuman kerak bo'lmaydi). Safari/iOS bosish ichida ochishni talab qiladi — u yerda avvalgidek.
const lazyAudio = () => /Chrome\//.test(navigator.userAgent) && !/CriOS|iPhone|iPad/.test(navigator.userAgent)
function openAudio() {
  try {
    if (!audio) audio = new (window.AudioContext || (window as any).webkitAudioContext)()
    if (audio.state === 'suspended') void audio.resume()
  } catch { /* ovozsiz davom etamiz */ }
}
function unlockAudio() {
  touched = true
  if (!lazyAudio()) openAudio()
}
function chime(urgent: boolean) {
  if (!audio && touched && lazyAudio()) openAudio()
  if (!audio) return
  if (audio.state === 'running') { playChime(urgent); return }
  // Endi ochilgan bo'lsa — ishga tushishini kutib chalinadi
  if (lazyAudio()) void audio.resume().then(() => playChime(urgent)).catch(() => {})
}
function playChime(urgent: boolean) {
  if (!audio || audio.state !== 'running') return
  const notes = urgent ? [880, 1175, 1568] : [784, 1175]
  const t0 = audio.currentTime
  notes.forEach((f, i) => {
    const o = audio!.createOscillator()
    const g = audio!.createGain()
    o.type = 'sine'
    o.frequency.value = f
    const t = t0 + i * 0.16
    g.gain.setValueAtTime(0, t)
    g.gain.linearRampToValueAtTime(urgent ? 0.28 : 0.2, t + 0.02)
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.38)
    o.connect(g).connect(audio!.destination)
    o.start(t)
    o.stop(t + 0.4)
  })
}

/** Bir nechta vkladkadan faqat bittasi ko'rsatadi */
function claim(id: string) {
  try {
    const k = `pf-n-${id}`
    if (localStorage.getItem(k)) return false
    localStorage.setItem(k, String(Date.now()))
    // Eski belgilar tozalanadi (1 kundan eski)
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const key = localStorage.key(i)
      if (key?.startsWith('pf-n-') && Date.now() - Number(localStorage.getItem(key)) > 86_400_000) localStorage.removeItem(key)
    }
    return true
  } catch {
    return true
  }
}

export function NotificationToaster({ employeeId, role }: { employeeId?: string | null; role?: string | null }) {
  const [notes, setNotes] = useState<Note[]>([])
  const router = useRouter()

  useEffect(() => {
    const unlock = () => unlockAudio()
    window.addEventListener('pointerdown', unlock, { capture: true })
    window.addEventListener('keydown', unlock, { capture: true })
    return () => {
      window.removeEventListener('pointerdown', unlock, { capture: true })
      window.removeEventListener('keydown', unlock, { capture: true })
    }
  }, [])

  // Bildirishnoma faqat xodim sahifaga QARAB turganda ko'rsatiladi: vkladka ochiq va faol (brauzer orqada, boshqa
  // dastur — Telegram va h.k. — oldinda yoki PIN oynasi ochiq bo'lsa — navbatda kutadi). Qaytishi bilan chiqadi.
  // Sayt yopiq bo'lgan paytdagilari — sayt ochilganda (oxirgi 12 soat). Ekranda chiqqani "ko'rildi" deb belgilanadi.
  const pending = useRef<Map<string, Note>>(new Map())
  useEffect(() => {
    if (!employeeId || (role || '').toLowerCase() === 'admin') return
    const isWatching = () => document.visibilityState === 'visible' && document.hasFocus() && !document.querySelector('.pin-gate')

    const flush = () => {
      if (!isWatching() || !pending.current.size) return
      const all = Array.from(pending.current.values())
      pending.current.clear()
      // Boshqa vkladkada allaqachon chiqqanlari — qayta chiqmaydi
      const fresh = all.filter((n) => claim(n.id))
      if (!fresh.length) return
      chime(fresh.some((n) => n.urgency === 'urgent'))
      // Ko'p bo'lsa — oxirgi 3 tasi va "yana N ta" (ekran to'lib ketmasin)
      const shown: Note[] = fresh.length > 4
        ? [...fresh.slice(-3), { id: `summary-${Date.now()}`, order_id: null, kind: 'summary', track: null, title: `Yana ${fresh.length - 3} ta yangi iş`, body: 'Hammasi Kanban taxtasida', urgency: 'normal' }]
        : fresh
      // Fon yangilanişi (transition): telefon uyqudan qaytganda bu çizish va animatsiya sahifaning öz işini
      // tösib qöymasin — 19.12 16:15 da «oynaga qaytiş» 0,75 s qotiş edi (Ramazon telefoni)
      startTransition(() => setNotes((prev) => [...prev, ...shown].slice(-4)))
      // Qöng'iroqça (chap menyu) — yangilar soni
      window.dispatchEvent(new CustomEvent('pf-notify', { detail: { count: fresh.length } }))
      void fetch('/api/user-notifications', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ids: fresh.map((n) => n.id) }),
      }).catch(() => {})
    }
    const enqueue = (list: Note[]) => {
      for (const n of list) if (n?.id) pending.current.set(n.id, n)
      flush()
    }

    // Sayt ochilganda — ko'rilmay qolganlari
    fetch('/api/user-notifications', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => { if (Array.isArray(j?.notifications)) enqueue(j.notifications as Note[]) })
      .catch(() => {})

    const supabase = createClient()
    const ch = supabase
      .channel(`notify-${employeeId}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'user_notifications', filter: `recipient_id=eq.${employeeId}` }, (payload) => {
        const n = payload.new as Note
        enqueue([n])
        // Windows dasturi (apps/desktop) fonda bo'lsa — Windows bildirishnomasi ham
        const desktop = (window as any).birtizimDesktop
        if (desktop && (document.hidden || !document.hasFocus())) desktop.notify({ title: n.title, body: n.body, url: notificationHref(n) })
      })
      .subscribe()

    // Xodim sahifaga qaytdi (vkladka, oyna, PIN ochildi) — kutayotganlar chiqadi
    // Qaytişda darhol emas — sahifa öz yangilanişini (taxta, xabarlar) qilib olsin, keyin bildirişnomalar
    let backTimer: ReturnType<typeof setTimeout> | null = null
    const onBack = () => {
      if (backTimer) clearTimeout(backTimer)
      backTimer = setTimeout(() => { backTimer = null; flush() }, 400)
    }
    document.addEventListener('visibilitychange', onBack)
    window.addEventListener('focus', onBack)
    window.addEventListener('pf-pin-unlocked', onBack)
    return () => {
      if (backTimer) clearTimeout(backTimer)
      void supabase.removeChannel(ch)
      document.removeEventListener('visibilitychange', onBack)
      window.removeEventListener('focus', onBack)
      window.removeEventListener('pf-pin-unlocked', onBack)
    }
  }, [employeeId, role])

  // Faqat ishlab chiqishda: oynani sinash uchun (window.__pfTestNotify({ title, body, urgency }))
  useEffect(() => {
    if (process.env.NODE_ENV === 'production') return
    ;(window as any).__pfTestNotify = (n: Partial<Note>) => {
      const note = { id: String(Date.now()), order_id: null, kind: 'work', track: null, title: 'Sinov', body: null, urgency: 'normal', ...n } as Note
      chime(note.urgency === 'urgent')
      setNotes((prev) => [...prev.slice(-3), note])
    }
    return () => { delete (window as any).__pfTestNotify }
  }, [])

  const dismiss = useCallback((id: string) => setNotes((prev) => prev.filter((n) => n.id !== id)), [])
  const open = useCallback((n: Note) => {
    dismiss(n.id)
    // «Lid / mijoz yozdi» — lid kartasi emas, chat panelida shu suhbat ochiladi (panel bor sahifada). Qolgani — o'z sahifasiga
    if (n.kind === 'lead' && n.track) {
      const detail: { leadId?: string; tgId?: number; handled?: boolean } = n.track.startsWith('tg:')
        ? { tgId: Number(n.track.slice(3)) }
        : n.track.startsWith('lead:') && /yozdi/i.test(n.title) ? { leadId: n.track.slice(5) } : {}
      if (detail.leadId || detail.tgId) {
        window.dispatchEvent(new CustomEvent('crm-chat-open', { detail }))
        if (detail.handled) return
      }
    }
    const href = notificationHref(n)
    if (href) router.push(href)
  }, [dismiss, router])

  // Adminga bildirishnoma yozilmaydi (server) va obuna ham yo'q — ro'yxat bo'sh qoladi
  return (
    <MotionProvider>
      <div aria-live="polite" className="pointer-events-none fixed top-4 inset-x-0 z-[9000] flex flex-col items-center gap-2 px-4">
        <AnimatePresence initial={false}>
          {notes.map((n) => <Toast key={n.id} note={n} onOpen={() => open(n)} onClose={() => dismiss(n.id)} />)}
        </AnimatePresence>
      </div>
    </MotionProvider>
  )
}

function Toast({ note, onOpen, onClose }: { note: Note; onOpen: () => void; onClose: () => void }) {
  const tone = TONE[note.urgency] || TONE.normal
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  // Yopish funksiyasi har renderda yangi — taymer qayta boshlanmasligi uchun ref orqali (faqat bir marta, 3 soniya)
  const closeRef = useRef(onClose)
  closeRef.current = onClose
  const stop = useCallback(() => { if (timer.current) clearTimeout(timer.current) }, [])
  // Sensorli ekranda (telefon, planşet) sichqonça yöq — "ustida turib to'xtatiş" ishlamaydi: bildirişnoma
  // 3 soniyada yo'qolib ulgurardi. U yerda xodim özi bosib yopguncha turadi (tarix — chap menyudagi qöng'iroqçada)
  const touch = typeof window !== 'undefined' && window.matchMedia?.('(pointer: coarse)').matches
  const start = useCallback(() => { stop(); if (!touch) timer.current = setTimeout(() => closeRef.current(), HOLD_MS) }, [stop, touch])
  useEffect(() => { start(); return stop }, [start, stop])
  const [first, ...rest] = (note.body || '').split('\n')
  const Icon = note.urgency === 'success' ? Star : note.urgency === 'urgent' ? AlertTriangle : BellRing

  return (
    <m.div
      layout
      initial={{ opacity: 0, y: -48, scale: 0.96 }}
      animate={{ opacity: 1, y: 0, scale: 1, transition: { type: 'spring', visualDuration: 0.4, bounce: 0.25 } }}
      exit={{ opacity: 0, x: 140, transition: { duration: 0.35, ease: [0.4, 0, 1, 1] } }}
      onMouseEnter={stop}
      onMouseLeave={start}
      role="status"
      className={cn('pointer-events-auto w-full max-w-[calc(420*var(--px))] rounded-2xl shadow-xl ring-1 overflow-hidden', tone.box)}
    >
      <div className="flex items-start gap-3 p-4">
        <span className={cn('w-10 h-10 shrink-0 rounded-xl flex items-center justify-center', tone.icon)} aria-hidden="true">
          <Icon className="w-5 h-5" />
        </span>
        <button type="button" onClick={onOpen} className="min-w-0 flex-1 text-left outline-none">
          <span className="block text-sm font-semibold leading-snug">{note.title}</span>
          {first && <span className={cn('mt-0.5 block text-sm leading-snug truncate', tone.sub)}>{first}</span>}
          {rest.length > 0 && <span className={cn('mt-1 block text-sm leading-snug line-clamp-2', tone.sub)}>{rest.join(' ')}</span>}
        </button>
        <button type="button" onClick={onClose} aria-label="Yopiş" className="shrink-0 -m-1 p-1 rounded-lg opacity-70 hover:opacity-100 outline-none focus-visible:ring-2 focus-visible:ring-white/60">
          <X className="w-4 h-4" />
        </button>
      </div>
    </m.div>
  )
}
