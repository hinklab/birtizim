'use client'

// Menejerning kunlik gaplashish vaqti (2026-12-12): Lidlar sahifasi tepasida «Gaplashish 0:42 / 1:30».
// Maqsadga yetmagan kun uchun sabab yoziladi («Bugun bajara olmadim»): bugun — xohlagan paytda, o'tgan ish kunlari —
// sahifa ochilganda oyna o'zi chiqadi. Vaqt Moi zvonki qo'ng'iroqlaridan; Moi zvonki ishlamasa — hech narsa ko'rinmaydi.

import { useCallback, useEffect, useState } from 'react'
import { Loader2, PhoneCall, X } from 'lucide-react'
import { Modal } from '@/components/ui/modal'
import { cn } from '@/lib/utils'

type Note = { day: string; reason: string; note: string | null }
type Data = {
  active: boolean; ready: boolean; target: number; reasons: string[]; other: string
  today: { day: string; work: boolean; min: number; note: Note | null }
  pending: { day: string; min: number }[]
}

export const hm = (min: number) => `${Math.floor(min / 60)}:${String(min % 60).padStart(2, '0')}`
const W = ['yakşanba', 'duşanba', 'seşanba', 'çorşanba', 'payşanba', 'juma', 'şanba']
const dayText = (d: string, today: string) =>
  d === today ? 'Bugun' : `${d.slice(8)}.${d.slice(5, 7)}, ${W[new Date(`${d}T12:00:00Z`).getUTCDay()]}`

export function TalkTime() {
  const [data, setData] = useState<Data | null>(null)
  const [open, setOpen] = useState(false)

  const load = useCallback(async () => {
    try {
      const r = await fetch('/api/crm/talk', { cache: 'no-store' })
      if (r.ok) setData(await r.json())
    } catch { /* körinmaydi */ }
  }, [])
  useEffect(() => {
    void load()
    // Yashirin varaqda so'ralmaydi (Tizim 5); varaqqa qaytilganda focus bilan yangilanadi
    const t = window.setInterval(() => { if (document.visibilityState === 'visible') void load() }, 5 * 60_000)
    const onFocus = () => void load()
    window.addEventListener('focus', onFocus)
    return () => { window.clearInterval(t); window.removeEventListener('focus', onFocus) }
  }, [load])
  // O'tgan kunlar sababi yozilmagan bo'lsa — oyna o'zi ochiladi (kuniga bir marta)
  useEffect(() => {
    if (!data?.pending.length) return
    const key = `talk-ask-${data.today.day}`
    if (sessionStorage.getItem(key)) return
    sessionStorage.setItem(key, '1')
    setOpen(true)
  }, [data])

  if (!data?.active || !data.target) return null
  const { today, target, pending } = data
  const done = today.min >= target
  const p = Math.min(100, Math.round((today.min / target) * 100))
  const alert = pending.length > 0

  return (
    <>
      <button type="button" onClick={() => setOpen(true)}
        title={`Bugun gaplaşdim: ${hm(today.min)} · maqsad ${hm(target)}`}
        className="relative h-10 sm:h-11 px-3.5 sm:px-4 rounded-lg border border-slate-200 bg-white text-[length:calc(15*var(--px))] font-semibold text-slate-800 hover:bg-slate-50 inline-flex items-center gap-2.5">
        <PhoneCall className="w-4 h-4" aria-hidden="true" />
        <span className="tabular-nums">{hm(today.min)}<span className="font-normal text-slate-400"> / {hm(target)}</span></span>
        <span className="hidden sm:block h-1.5 w-12 rounded-full bg-slate-100 overflow-hidden" aria-hidden="true">
          <span className={cn('block h-full rounded-full', done ? 'bg-emerald-500' : 'bg-amber-500')} style={{ width: `${p}%` }} />
        </span>
        {alert && <span className="absolute -top-1 -right-1 h-3 w-3 rounded-full bg-rose-600 ring-2 ring-white" aria-label="Sabab yozilmagan kun bor" />}
      </button>
      {open && <TalkDialog data={data} onClose={() => setOpen(false)} onSaved={() => void load()} />}
    </>
  )
}

function TalkDialog({ data, onClose, onSaved }: { data: Data; onClose: () => void; onSaved: () => void }) {
  const { today, target, pending, reasons } = data
  // Yoziladigan kunlar: avval o'tgan (yozilmagan), keyin bugun (maqsadga yetmagan bo'lsa)
  const days = [...pending.map((x) => ({ ...x, note: null as Note | null })),
    ...(today.work && today.min < target ? [{ day: today.day, min: today.min, note: today.note }] : [])]
  const [i, setI] = useState(0)
  const cur = days[Math.min(i, days.length - 1)]
  const [reason, setReason] = useState(cur?.note?.reason || '')
  const [note, setNote] = useState(cur?.note?.note || '')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  useEffect(() => { setReason(cur?.note?.reason || ''); setNote(cur?.note?.note || ''); setErr(null) }, [cur?.day]) // eslint-disable-line react-hooks/exhaustive-deps

  const save = async () => {
    if (!cur) return
    setBusy(true); setErr(null)
    try {
      const r = await fetch('/api/crm/talk', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ day: cur.day, reason, note }) })
      const j = await r.json().catch(() => ({}))
      if (!r.ok) throw new Error(j.error || 'Saqlanmadi')
      onSaved()
      if (i + 1 < days.length) setI(i + 1)
      else onClose()
    } catch (e: any) { setErr(e.message) } finally { setBusy(false) }
  }

  return (
    <Modal isOpen onClose={onClose} contentClassName="max-w-lg bg-white">
      <div className="px-6 pt-5 pb-4 border-b border-slate-100 flex items-start justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold tracking-tight text-slate-900">Kunlik gaplaşiş</h2>
          <p className="mt-0.5 text-sm text-slate-500">Maqsad — kuniga {hm(target)} soat mijoz bilan gaplaşiş</p>
        </div>
        <button type="button" onClick={onClose} aria-label="Yopiş"
          className="h-10 w-10 shrink-0 rounded-lg inline-flex items-center justify-center text-slate-500 hover:text-slate-900 hover:bg-slate-100">
          <X className="w-5 h-5" aria-hidden="true" />
        </button>
      </div>
      <div className="px-6 py-5">
        <div className="flex items-baseline justify-between gap-4">
          <span className="text-sm text-slate-600">Bugun gaplaşdingiz</span>
          <span className="text-2xl font-semibold tabular-nums text-slate-900">{hm(today.min)} <span className="text-base font-normal text-slate-400">/ {hm(target)}</span></span>
        </div>
        {!cur ? (
          <p className="mt-4 text-sm text-slate-600">
            {today.min >= target ? 'Bugungi maqsad bajarildi.' : today.work ? '' : 'Bugun ish kuni emas.'}
          </p>
        ) : (
          <form className="mt-5" onSubmit={(e) => { e.preventDefault(); void save() }}>
            <fieldset>
              <legend className="text-sm font-semibold text-slate-900">
                {dayText(cur.day, today.day)}: {hm(cur.min)} — nega {hm(target)} ga yetmadi?
                {days.length > 1 && <span className="ml-2 font-normal text-slate-400">{Math.min(i, days.length - 1) + 1} / {days.length}</span>}
              </legend>
              <div className="mt-3 grid gap-2">
                {reasons.map((r) => (
                  <label key={r} className={cn('flex items-center gap-3 rounded-lg border px-3.5 py-2.5 text-sm cursor-pointer transition-colors',
                    reason === r ? 'border-slate-900 bg-slate-50 text-slate-900' : 'border-slate-200 text-slate-700 hover:border-slate-300')}>
                    <input type="radio" name="talk-reason" value={r} checked={reason === r} onChange={() => setReason(r)} className="accent-slate-900" />
                    {r}
                  </label>
                ))}
              </div>
            </fieldset>
            <label className="mt-4 block text-sm font-medium text-slate-800" htmlFor="talk-note">
              Izoh {reason === data.other ? '' : <span className="font-normal text-slate-400">(ixtiyoriy)</span>}
            </label>
            <textarea id="talk-note" value={note} onChange={(e) => setNote(e.target.value)} rows={3} maxLength={1000}
              placeholder="Masalan: 14:00 dan keyin yangi lid tuşmadi"
              className="mt-1.5 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400" />
            {err && <p role="alert" className="mt-2 text-sm text-rose-700">{err}</p>}
            <div className="mt-5 flex items-center justify-end gap-2">
              <button type="button" onClick={onClose} className="h-10 px-4 rounded-lg text-sm font-medium text-slate-600 hover:bg-slate-100">Keyinroq</button>
              <button type="submit" disabled={busy || !reason || (reason === data.other && !note.trim())}
                className="h-10 px-4 rounded-lg bg-slate-900 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-40 inline-flex items-center gap-2">
                {busy && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}Saqlaş
              </button>
            </div>
          </form>
        )}
      </div>
    </Modal>
  )
}
