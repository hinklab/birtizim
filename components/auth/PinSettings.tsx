'use client'

// Sozlamalar → PIN kod: har xodim o'zi uchun yoqadi, o'zgartiradi yoki o'chiradi.
// Yoqilgan bo'lsa — sayt (vkladka) yopib ochilganda login o'rniga 4 xonali PIN so'raladi.

import { useEffect, useState } from 'react'
import { Check, KeyRound, Loader2 } from 'lucide-react'
import { markUnlocked, setPinHint } from '@/lib/auth/pinSession'
import { cn } from '@/lib/utils'

type Mode = 'idle' | 'enable' | 'change' | 'disable'

const INPUT = 'h-11 w-40 px-3 rounded-lg border border-slate-200 bg-white text-lg tracking-[0.5em] text-center text-slate-900 tabular-nums focus:border-blue-500 focus:ring-2 focus:ring-blue-100 outline-none'
const BTN = 'h-10 px-4 rounded-lg text-sm font-medium inline-flex items-center justify-center gap-1.5 transition-colors outline-none focus-visible:ring-2 focus-visible:ring-blue-300 focus-visible:ring-offset-2 disabled:opacity-50'
const digits = (v: string) => v.replace(/\D/g, '').slice(0, 4)

function PinInput({ label, value, onChange, autoFocus }: { label: string; value: string; onChange: (v: string) => void; autoFocus?: boolean }) {
  return (
    <label className="flex flex-col gap-1.5">
      <span className="text-sm font-medium text-slate-700">{label}</span>
      <input type="password" inputMode="numeric" autoComplete="off" maxLength={4} value={value} autoFocus={autoFocus}
        onChange={(e) => onChange(digits(e.target.value))} className={INPUT} aria-label={label} />
    </label>
  )
}

export function PinSettings() {
  const [enabled, setEnabled] = useState<boolean | null>(null)
  const [ready, setReady] = useState(true)
  const [mode, setMode] = useState<Mode>('idle')
  const [current, setCurrent] = useState('')
  const [pin, setPin] = useState('')
  const [repeat, setRepeat] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [done, setDone] = useState('')

  useEffect(() => {
    fetch('/api/pin', { cache: 'no-store' })
      .then((r) => r.json())
      .then((j) => { setEnabled(Boolean(j.enabled)); setReady(j.ready !== false) })
      .catch(() => setEnabled(false))
  }, [])

  const open = (m: Mode) => { setMode(m); setCurrent(''); setPin(''); setRepeat(''); setError(''); setDone('') }

  async function save() {
    setError('')
    if (mode !== 'disable') {
      if (pin.length !== 4) { setError('PIN kod 4 ta raqamdan iborat bölsin.'); return }
      if (pin !== repeat) { setError('PIN kodlar bir xil emas.'); return }
    }
    if ((mode === 'change' || mode === 'disable') && current.length !== 4) { setError('Joriy PIN kodni kiriting.'); return }
    setBusy(true)
    try {
      const r = await fetch('/api/pin', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: mode === 'disable' ? 'disable' : 'set', pin, current }),
      })
      const j = await r.json().catch(() => ({}))
      if (!r.ok) { setError(j.error || 'Saqlanmadi'); return }
      setEnabled(Boolean(j.enabled))
      setPinHint(Boolean(j.enabled))
      if (j.enabled) markUnlocked()
      setDone(mode === 'disable' ? "PIN kod öçirildi" : mode === 'change' ? "PIN kod özgartirildi" : "PIN kod yoqildi")
      setMode('idle')
    } catch {
      setError("Internetga ulanib bölmadi")
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="rounded-xl border border-slate-200 bg-white">
      <div className="px-6 py-5 flex flex-wrap items-start justify-between gap-4 border-b border-slate-100">
        <div className="flex items-start gap-3">
          <span className="w-9 h-9 shrink-0 rounded-lg bg-slate-100 text-slate-600 flex items-center justify-center" aria-hidden="true"><KeyRound className="w-[calc(18*var(--px))] h-[calc(18*var(--px))]" /></span>
          <div>
            <h2 className="text-base font-semibold text-slate-900">PIN kod bilan kiriş</h2>
            <p className="mt-0.5 text-sm text-slate-500 max-w-prose">
              Yoqilgan bölsa, sayt yopib oçilganda login va parol örniga 4 xonali PIN kod söraladi.
              PIN 5 marta notöğri kiritilsa — login va parol bilan qayta kiriladi.
            </p>
          </div>
        </div>
        {enabled !== null && ready && (
          <span className={cn('inline-flex items-center gap-1.5 h-7 px-2.5 rounded-full text-xs font-medium', enabled ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-500')}>
            <span className={cn('w-1.5 h-1.5 rounded-full', enabled ? 'bg-emerald-500' : 'bg-slate-400')} aria-hidden="true" />
            {enabled ? 'Yoqilgan' : 'Öçirilgan'}
          </span>
        )}
      </div>

      <div className="px-6 py-5">
        {enabled === null ? (
          <Loader2 className="w-5 h-5 text-slate-400 animate-spin" aria-label="Yuklanmoqda" />
        ) : !ready ? (
          <p className="text-sm text-amber-700">PIN kod hali ishga tushirilmagan: bazani yangilash kerak.</p>
        ) : mode === 'idle' ? (
          <div className="flex flex-wrap items-center gap-3">
            {enabled ? (
              <>
                <button type="button" onClick={() => open('change')} className={cn(BTN, 'bg-slate-900 hover:bg-slate-700 text-white')}>PIN kodni özgartiriş</button>
                <button type="button" onClick={() => open('disable')} className={cn(BTN, 'border border-slate-200 bg-white hover:bg-slate-50 text-slate-700')}>Öçiriş</button>
              </>
            ) : (
              <button type="button" onClick={() => open('enable')} className={cn(BTN, 'bg-slate-900 hover:bg-slate-700 text-white')}>PIN kodni yoqiş</button>
            )}
            {done && <span className="inline-flex items-center gap-1 text-sm text-emerald-700"><Check className="w-4 h-4" aria-hidden="true" />{done}</span>}
          </div>
        ) : (
          <form onSubmit={(e) => { e.preventDefault(); void save() }} className="flex flex-col gap-4">
            <div className="flex flex-wrap gap-4">
              {(mode === 'change' || mode === 'disable') && <PinInput label="Joriy PIN" value={current} onChange={setCurrent} autoFocus />}
              {mode !== 'disable' && <PinInput label={mode === 'change' ? 'Yangi PIN' : 'PIN kod'} value={pin} onChange={setPin} autoFocus={mode === 'enable'} />}
              {mode !== 'disable' && <PinInput label="Takrorlang" value={repeat} onChange={setRepeat} />}
            </div>
            {error && <p className="text-sm text-rose-600" role="alert">{error}</p>}
            <div className="flex gap-3">
              <button type="submit" disabled={busy} className={cn(BTN, mode === 'disable' ? 'bg-rose-600 hover:bg-rose-700 text-white' : 'bg-slate-900 hover:bg-slate-700 text-white')}>
                {busy && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
                {mode === 'disable' ? 'PIN kodni öçiriş' : 'Saqlaş'}
              </button>
              <button type="button" onClick={() => open('idle')} className={cn(BTN, 'border border-slate-200 bg-white hover:bg-slate-50 text-slate-700')}>Bekor qiliş</button>
            </div>
          </form>
        )}
      </div>
    </section>
  )
}
