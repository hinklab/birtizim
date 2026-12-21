'use client'

// PIN qulfi: login sessiyasi tirik bo'lsa ham, sayt (vkladka) yopib ochilganda 4 xonali PIN so'raladi.
// PIN har xodimning o'zi Sozlamalarda yoqadi. 5 marta xato — sessiya yopiladi, login va parol bilan kiriladi.

import { useCallback, useEffect, useRef, useState } from 'react'
import { m, useAnimate } from 'motion/react'
import { Delete, Loader2, Lock } from 'lucide-react'
import { MotionProvider } from '@/components/motion/MotionProvider'
import { clearUnlocked, consumeLoginPass, isUnlocked, markUnlocked, pinHint, setPinHint } from '@/lib/auth/pinSession'
import { cn } from '@/lib/utils'

const LEN = 4
type State = 'checking' | 'locked' | 'open'

export function PinGate({ name, avatarUrl, enabled }: {
  name?: string; avatarUrl?: string
  /** Serverdan (sahifa bilan birga): yoqilganmi. null/undefined — noma'lum, /api/pin so'raladi */
  enabled?: boolean | null
}) {
  // Server HTML bilan bir xil boshlanadi ('open'); yoqilganligi ma'lum bo'lsa sahifa oldindan yashirilgan
  // (app/layout.tsx dagi skript html'ga 'pin-locked' qo'yadi) — ma'lumot bir lahza ham ko'rinmaydi
  const [state, setState] = useState<State>('open')
  useEffect(() => {
    if (state === 'open') {
      document.documentElement.classList.remove('pin-locked')
      // Bildirishnomalar PIN ochilguncha kutadi — endi chiqishi mumkin
      window.dispatchEvent(new Event('pf-pin-unlocked'))
    }
  }, [state])


  useEffect(() => {
    if (isUnlocked()) { setState('open'); return }
    // PIN yoqilgani ma'lum (shu brauzerda) — raqamlar paneli DARHOL chiqadi, server javobini kutmaydi (HOLAT.md T15).
    // Oldin javob kelguncha (1–3 s) bo'sh ekranda aylanuvchi belgi turardi. Server "PIN o'chirilgan" desa — panel yopiladi;
    // tekshiruv baribir PIN yuborilganda serverda (POST verify)
    if (pinHint()) setState('locked')
    let off = false
    ;(async () => {
      // Hozirgina login va parol bilan kirildi — bu safar PIN so'ralmaydi
      if (consumeLoginPass()) { markUnlocked(); if (!off) setState('open'); return }
      // Server sahifa bilan birga aytgan bo'lsa — alohida so'rov shart emas
      if (enabled === true || enabled === false) {
        setPinHint(enabled)
        if (enabled) setState('locked')
        else { markUnlocked(); setState('open') }
        return
      }
      try {
        const r = await fetch('/api/pin', { cache: 'no-store' })
        const j = await r.json().catch(() => ({}))
        if (off) return
        if (r.ok && j.enabled) { setPinHint(true); setState('locked') }
        else { if (r.ok) setPinHint(false); markUnlocked(); setState('open') }
      } catch {
        // Tarmoq yo'q — qopqoq turadi (PIN yoqilgan bo'lsa); qayta yuklanganda yana tekshiriladi
        if (!off && pinHint()) setState('locked')
        else if (!off) setState('open')
      }
    })()
    return () => { off = true }
    // Faqat birinchi ochilishda (yoki to'liq yangilashda) — bo'limlar orasida qayta tekshirilmaydi
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  if (state === 'open') return null
  return (
    <MotionProvider>
      <PinScreen name={name} avatarUrl={avatarUrl} checking={state === 'checking'} onUnlock={() => { markUnlocked(); setState('open') }} />
    </MotionProvider>
  )
}

function PinScreen({ name, avatarUrl, checking, onUnlock }: { name?: string; avatarUrl?: string; checking: boolean; onUnlock: () => void }) {
  const [pin, setPin] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [scope, animate] = useAnimate()
  const busyRef = useRef(false)

  const signOut = useCallback(async () => {
    clearUnlocked()
    try { await fetch('/api/auth/logout', { method: 'POST' }) } catch { /* baribir */ }
    window.location.href = '/login'
  }, [])

  const submit = useCallback(async (value: string) => {
    if (busyRef.current) return
    busyRef.current = true
    setBusy(true)
    setError('')
    try {
      const r = await fetch('/api/pin', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'verify', pin: value }) })
      const j = await r.json().catch(() => ({}))
      if (r.ok && j.ok) { onUnlock(); return }
      if (j.locked) { setError("PIN 5 marta notöğri kiritildi. Login va parol bilan qayta kiring."); setTimeout(signOut, 1600); return }
      setError(j.left ? `PIN notöğri. Yana ${j.left} ta urinish qoldi.` : j.error || 'PIN notöğri.')
      setPin('')
      if (scope.current) animate(scope.current, { x: [0, -10, 10, -6, 6, 0] }, { duration: 0.35 })
    } catch {
      setError("Internetga ulanib bölmadi. Qayta urinib köring.")
      setPin('')
    } finally {
      busyRef.current = false
      setBusy(false)
    }
  }, [animate, onUnlock, scope, signOut])

  const press = useCallback((d: string) => {
    if (busyRef.current || checking) return
    setError('')
    setPin((p) => {
      if (p.length >= LEN) return p
      const next = p + d
      if (next.length === LEN) void submit(next)
      return next
    })
  }, [checking, submit])
  const back = useCallback(() => { if (!busyRef.current) setPin((p) => p.slice(0, -1)) }, [])

  // Klaviaturadan ham: raqamlar, Backspace
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (/^\d$/.test(e.key)) { e.preventDefault(); e.stopPropagation(); press(e.key) }
      else if (e.key === 'Backspace') { e.preventDefault(); e.stopPropagation(); back() }
    }
    // Saytning tezkor tugmalari (1–9, harflar) qopqoq ostida ishlamasin — capture bosqichida ushlanadi
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [press, back])

  const initials = (name || '?').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase()
  const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9']

  return (
    <div role="dialog" aria-modal="true" aria-label="PIN kod bilan kiriş" className="pin-gate fixed inset-0 z-[9999] flex items-center justify-center bg-slate-100 px-4">
      {checking ? (
        <Loader2 className="w-6 h-6 text-slate-400 animate-spin" aria-label="Tekshirilmoqda" />
      ) : (
        <m.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ type: 'spring', visualDuration: 0.3, bounce: 0.1 }} className="w-full max-w-[calc(320*var(--px))] flex flex-col items-center text-center">
          {avatarUrl
            ? <img src={avatarUrl} alt="" className="w-16 h-16 rounded-full object-cover ring-4 ring-white shadow-sm" />
            : <span className="w-16 h-16 rounded-full bg-slate-900 text-white text-lg font-semibold flex items-center justify-center ring-4 ring-white" aria-hidden="true">{initials}</span>}
          <p className="mt-4 text-lg font-semibold text-slate-900">{name || '1tizim'}</p>
          <p className="mt-1 text-sm text-slate-500 inline-flex items-center gap-1.5"><Lock className="w-3.5 h-3.5" aria-hidden="true" />PIN kodni kiriting</p>

          <div ref={scope} className="mt-7 flex gap-4" aria-live="polite" aria-label={`${pin.length} ta raqam kiritildi`}>
            {Array.from({ length: LEN }, (_, i) => (
              <span key={i} className={cn('w-3.5 h-3.5 rounded-full transition-colors duration-150', i < pin.length ? 'bg-slate-900' : 'bg-slate-300')} />
            ))}
          </div>
          <p className={cn('mt-4 min-h-[calc(20*var(--px))] text-sm', error ? 'text-rose-600' : 'text-transparent')} role="alert">{error || '.'}</p>

          <div className="mt-3 grid grid-cols-3 gap-3">
            {keys.map((k) => <Key key={k} onClick={() => press(k)} disabled={busy}>{k}</Key>)}
            <span aria-hidden="true" />
            <Key onClick={() => press('0')} disabled={busy}>0</Key>
            <button type="button" onClick={back} disabled={busy || !pin} aria-label="Öçiriş"
              className="w-[calc(72*var(--px))] h-[calc(72*var(--px))] rounded-full flex items-center justify-center text-slate-500 hover:bg-slate-200/70 disabled:opacity-30 outline-none focus-visible:ring-2 focus-visible:ring-blue-300 transition-colors">
              {busy ? <Loader2 className="w-5 h-5 animate-spin" /> : <Delete className="w-6 h-6" />}
            </button>
          </div>

          <button type="button" onClick={signOut} className="mt-8 text-sm text-slate-500 hover:text-slate-900 underline-offset-4 hover:underline outline-none focus-visible:ring-2 focus-visible:ring-blue-300 rounded">
            PIN esdan çiqdimi? Login va parol bilan kiriş
          </button>
        </m.div>
      )}
    </div>
  )
}

function Key({ children, onClick, disabled }: { children: React.ReactNode; onClick: () => void; disabled?: boolean }) {
  return (
    <button type="button" onClick={onClick} disabled={disabled}
      className="w-[calc(72*var(--px))] h-[calc(72*var(--px))] rounded-full bg-white text-2xl font-medium text-slate-900 tabular-nums shadow-[0_1px_2px_rgba(15,23,42,0.06)] ring-1 ring-slate-200 hover:bg-slate-50 active:scale-95 active:bg-slate-100 disabled:opacity-50 outline-none focus-visible:ring-2 focus-visible:ring-blue-400 transition-[transform,background-color]">
      {children}
    </button>
  )
}
