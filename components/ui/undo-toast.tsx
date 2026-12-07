'use client'

// "Qaytariş" bildirişnomasi — xato bosilgan amalni (kartani köçiriş, "Bajarildi") 10 soniya içida bekor qiliş.
//
//   showUndoToast({ message: 'ORD-041 → Tayyor', onUndo: async () => { ...; return null /* yoki xato matni */ } })
//   showToast('Mijoz öçirildi')   // oddiy qisqa xabar (tugmasiz, 4 s) — bloklovçi oyna örniga
//
// <UndoToastHost /> app/layout.tsx da bir marta joylangan. Bir vaqtda 3 tagaça bildirişnoma ustma-ust turadi,
// har birining öz vaqti bor: ikki kartada ketma-ket "Bajarildi" bosilsa ham birinçisini qaytarsa böladi (HOLAT.md I6).

import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Loader2, RotateCcw, X } from 'lucide-react'

type UndoRequest = {
  id: number
  message: string
  actionLabel: string
  durationMs: number
  /** null/void — qaytarildi; matn — xato (bildirişnomada körsatiladi). Yöq bölsa — oddiy xabar, tugmasiz */
  onUndo?: () => Promise<string | null | void>
}

const MAX_VISIBLE = 3
let seq = 0
let push: ((r: UndoRequest) => void) | null = null

export function showUndoToast(o: { message: string; onUndo: NonNullable<UndoRequest['onUndo']>; actionLabel?: string; durationMs?: number }) {
  push?.({ id: ++seq, message: o.message, onUndo: o.onUndo, actionLabel: o.actionLabel || 'Qaytariş', durationMs: o.durationMs ?? 10_000 })
}

/** Qisqa xabar (masalan "Saqlandi") — sahifani bloklamaydi, o'zi yopiladi */
export function showToast(message: string, durationMs = 4000) {
  push?.({ id: ++seq, message, actionLabel: '', durationMs })
}

export function UndoToastHost() {
  const [list, setList] = useState<UndoRequest[]>([])
  const [mounted, setMounted] = useState(false)

  useEffect(() => {
    setMounted(true)
    push = (r) => setList((prev) => [...prev, r].slice(-MAX_VISIBLE))
    return () => { push = null }
  }, [])

  if (!mounted || !list.length) return null
  const remove = (id: number) => setList((prev) => prev.filter((x) => x.id !== id))

  return createPortal(
    <div className="pointer-events-none fixed bottom-5 inset-x-0 z-[9500] flex flex-col items-center gap-2 px-4">
      {list.map((r) => <ToastItem key={r.id} req={r} onClose={() => remove(r.id)} />)}
    </div>,
    document.body
  )
}

function ToastItem({ req, onClose }: { req: UndoRequest; onClose: () => void }) {
  const [state, setState] = useState<'idle' | 'busy' | 'done' | 'error'>('idle')
  const [error, setError] = useState('')
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const hovered = useRef(false)
  const onCloseRef = useRef(onClose)
  onCloseRef.current = onClose

  // Muddat tugagaç yopiladi; sichqonça ustida tursa — kutadi
  useEffect(() => {
    if (state === 'busy') return
    const ms = state === 'idle' ? req.durationMs : 2500
    const close = () => { if (hovered.current && state === 'idle') { timer.current = setTimeout(close, 800); return } onCloseRef.current() }
    timer.current = setTimeout(close, ms)
    return () => { if (timer.current) clearTimeout(timer.current) }
  }, [req, state])

  const undo = async () => {
    if (state !== 'idle' || !req.onUndo) return
    setState('busy')
    try {
      const err = await req.onUndo()
      if (err) { setError(err); setState('error') } else setState('done')
    } catch (e: any) {
      setError(e?.message || 'Qaytarib bölmadi'); setState('error')
    }
  }

  return (
    <div
      role="status"
      aria-live="polite"
      onMouseEnter={() => { hovered.current = true }}
      onMouseLeave={() => { hovered.current = false }}
      className="pointer-events-auto relative overflow-hidden flex items-center gap-3 max-w-[min(32rem,100%)] rounded-xl bg-[#0f172a] text-white shadow-2xl shadow-slate-900/30 ring-1 ring-white/10 pl-4 pr-2 py-2.5 animate-in fade-in slide-in-from-bottom-2 duration-200"
    >
      <span className="min-w-0 text-sm">
        {state === 'done' ? 'Qaytarildi' : state === 'error' ? <span className="text-rose-300">{error}</span> : req.message}
      </span>
      {req.onUndo && (state === 'idle' || state === 'busy') ? (
        <button
          type="button"
          onClick={undo}
          disabled={state === 'busy'}
          className="shrink-0 inline-flex items-center gap-1.5 h-9 px-3 rounded-lg text-sm font-semibold text-amber-300 hover:bg-white/10 disabled:opacity-70"
        >
          {state === 'busy' ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" /> : <RotateCcw className="w-4 h-4" aria-hidden="true" />}
          {req.actionLabel}
        </button>
      ) : null}
      <button type="button" onClick={onClose} aria-label="Yopiş" className="shrink-0 p-2 rounded-lg text-white/60 hover:text-white hover:bg-white/10">
        <X className="w-4 h-4" aria-hidden="true" />
      </button>
      {state === 'idle' && req.onUndo && (
        <span
          aria-hidden="true"
          className="undo-toast-bar absolute left-0 bottom-0 h-0.5 bg-amber-300/80 origin-left"
          style={{ animationDuration: `${req.durationMs}ms` }}
        />
      )}
    </div>
  )
}
