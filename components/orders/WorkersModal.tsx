'use client'

// "Kim ishladi?" — bosma va bosmadan keyingi jarayonda "Bajarildi" bosilganda ishtirokchilar tanlanadi.
// Ro'yxat — shu ishga biriktirilgan xodimlar (Sozlamalar → KPI), bo'lmasa hamma seh xodimlari.
// countTotal berilsa — har bir tanlangan xodim nechta nusxa chiqarganini yozadi va ish shu sonlar bo'yicha
// bo'linadi (jami buyurtmadagi nusxalar soniga teng bo'lishi kerak). Laminatsiyada — teng bo'linadi.

import { useEffect, useState } from 'react'
import { Check, CheckCircle2, Loader2, Search, Users, X } from 'lucide-react'
import { Modal } from '@/components/ui/modal'
import { cn } from '@/lib/utils'

type Worker = { id: string; full_name: string; position: string | null; role: string }

const memoKey = (track: string) => `pf_workers_${track}`
type WorkersResponse = { workers: Worker[]; me: string | null }
/** Ish → xodimlar ro'yxati (vkladka ochiq turguncha). Ro'yxat kam o'zgaradi — oyna kutmasdan ochiladi */
const workersCache = new Map<string, WorkersResponse>()

/** Oyna sarlavhasi va izohi — har bir ishning o'z savoli */
const ACTION: Record<string, { title: string; hint: string }> = {
  pechat:      { title: 'Kim bosib çiqardi?',          hint: 'Içki blokni kim bosib çiqargan bölsa, belgilang' },
  muqova:      { title: 'Kim muqovani bosib çiqardi?', hint: 'Muqovani kim bosib çiqargan bölsa, belgilang' },
  rezka1:      { title: 'Kim kesdi?',                  hint: 'Kim kesgan bölsa, belgilang' },
  tikish:      { title: 'Kim tikdi?',                  hint: 'Kim tikkan bölsa, belgilang' },
  laminatsiya: { title: 'Kim laminatsiya qildi?',      hint: 'Kim laminatsiya qilgan bölsa, belgilang' },
  begovka:     { title: 'Kim begovka qildi?',          hint: 'Kim begovka qilgan bölsa, belgilang' },
  termokley:   { title: 'Kim termokley qildi?',        hint: 'Kim termokley qilgan bölsa, belgilang' },
  prujina:     { title: 'Kim prujina qildi?',          hint: 'Kim prujina qilgan bölsa, belgilang' },
  rezka:       { title: 'Kim kesdi?',                  hint: 'Kim kesgan bölsa, belgilang' },
  qadoqlash:   { title: 'Kim qadoqladi?',              hint: 'Kim qadoqlagan bölsa, belgilang' },
}

function readMemo(track: string): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(memoKey(track)) || '[]')
    return Array.isArray(v) ? v.map(String) : []
  } catch { return [] }
}

export function WorkersModal({ orderLabel, trackLabel, track, maxPicked, countTotal, onClose, onSubmit }: {
  orderLabel: string
  trackLabel: string
  track: string
  /** Ko'pi bilan nechta xodim (masalan Laminatsiya — 2) */
  maxPicked?: number
  /** Berilsa — har bir xodim nechta kitob qilganini yozadi (jami shu songa teng bo'lishi kerak) */
  countTotal?: number
  onClose: () => void
  /** null — muvaffaqiyatli; matn — xato. counts — faqat countTotal rejimida */
  onSubmit: (participants: string[], counts?: Record<string, number>) => Promise<string | null>
}) {
  const countMode = Boolean(countTotal && countTotal > 0)
  // Har bir tanlangan xodimning kitoblari soni (faqat raqamlar)
  const [counts, setCounts] = useState<Record<string, string>>({})
  const [workers, setWorkers] = useState<Worker[] | null>(null)
  const [loadErr, setLoadErr] = useState('')
  const [picked, setPicked] = useState<string[]>([])
  const [query, setQuery] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    let off = false
    let pickedOnce = false
    const apply = (j: WorkersResponse) => {
      const list = j.workers || []
      setWorkers(list)
      if (pickedOnce) return // fondagi yangilanish foydalanuvchi tanlovini o'zgartirmaydi
      pickedOnce = true
      // Oldingi safar shu ishda tanlanganlar, bo'lmasa — o'zim
      const ids = new Set(list.map((w) => w.id))
      const memo = readMemo(track).filter((id) => ids.has(id))
      const start = memo.length ? memo : j.me && ids.has(j.me) ? [j.me] : []
      setPicked(maxPicked ? start.slice(0, maxPicked) : start)
    }
    // Avval xotiradagi ro'yxat — oyna "Bajarildi" bosilishi bilan to'liq chiqadi (HOLAT.md T2);
    // server baribir fonda so'raladi va ro'yxat yangilanadi (xodim qo'shilgan/o'chirilgan bo'lsa)
    const cached = workersCache.get(track)
    if (cached) apply(cached)
    fetch(`/api/employees/workers?track=${encodeURIComponent(track)}`, { cache: 'no-store' })
      .then(async (r) => { const j = await r.json(); if (!r.ok) throw new Error(j?.error || `HTTP ${r.status}`); return j })
      .then((j: WorkersResponse) => { workersCache.set(track, j); if (!off) apply(j) })
      .catch((e) => { if (!off && !cached) setLoadErr(e?.message || 'Xodimlar yuklanmadi') })
    return () => { off = true }
  }, [track])

  const q = query.trim().toLowerCase()
  const shown = (workers || [])
    .filter((w) => !q || w.full_name.toLowerCase().includes(q) || (w.position || '').toLowerCase().includes(q))
  const full = Boolean(maxPicked && picked.length >= maxPicked)
  const toggle = (id: string) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : maxPicked && p.length >= maxPicked ? p : [...p, id]))
  const share = picked.length ? Math.round(100 / picked.length) : 0
  // Bitta xodim tanlangan va soni yozilmagan — butun tiraj unga
  useEffect(() => {
    if (!countMode || picked.length !== 1) return
    setCounts((c) => (c[picked[0]] ? c : { ...c, [picked[0]]: String(countTotal) }))
  }, [countMode, countTotal, picked])
  const countOf = (id: string) => Number(counts[id] || 0)
  const countSum = picked.reduce((s, id) => s + countOf(id), 0)
  const countsOk = !countMode || (picked.every((id) => countOf(id) > 0) && countSum === countTotal)

  async function submit() {
    if (!picked.length) { setError('Kamida bitta xodimni tanlang'); return }
    if (countMode && !countsOk) {
      setError(picked.some((id) => !(countOf(id) > 0))
        ? 'Har bir tanlangan xodim uçun nechta nusxa çiqarganini yozing'
        : `Jami ${countTotal} ta bölişi kerak, hozir ${countSum} ta`)
      return
    }
    setSaving(true)
    setError('')
    try { localStorage.setItem(memoKey(track), JSON.stringify(picked)) } catch {}
    const err = await onSubmit(picked, countMode ? Object.fromEntries(picked.map((id) => [id, countOf(id)])) : undefined)
    if (err) { setError(err); setSaving(false) }
  }

  return (
    <Modal isOpen onClose={saving ? () => {} : onClose} contentClassName="bg-white rounded-2xl w-full max-w-md shadow-2xl">
      <div className="p-5 border-b border-slate-100 flex items-start gap-3">
        <span className="w-10 h-10 shrink-0 rounded-full bg-emerald-100 text-emerald-700 flex items-center justify-center" aria-hidden="true">
          <Users className="w-5 h-5" />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="font-semibold text-slate-900">{(ACTION[track] || { title: 'Kim işladi?' }).title}</h2>
          <p className="text-sm text-slate-500 truncate">{orderLabel} · {trackLabel}</p>
        </div>
        <button type="button" onClick={onClose} disabled={saving} aria-label="Yopiş" className="p-1.5 rounded-lg hover:bg-slate-100">
          <X className="w-4 h-4 text-slate-500" />
        </button>
      </div>

      <div className="p-5 space-y-3">
        <label className="relative block">
          <span className="sr-only">Xodimni qidiriş</span>
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" aria-hidden="true" />
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Ism yoki lavozim böyiça qidiriş"
            className="w-full h-10 pl-9 pr-3 rounded-lg border border-slate-200 text-sm focus:border-blue-500 focus:ring-2 focus:ring-blue-100 outline-none" />
        </label>

        <div className="max-h-72 overflow-y-auto rounded-xl border border-slate-200 divide-y divide-slate-100" role="group" aria-label="Xodimlar">
          {!workers && !loadErr && (
            <p className="flex items-center gap-2 p-4 text-sm text-slate-500"><Loader2 className="w-4 h-4 animate-spin" /> Yuklanmoqda…</p>
          )}
          {loadErr && <p className="p-4 text-sm text-rose-700">{loadErr}</p>}
          {workers && shown.length === 0 && <p className="p-4 text-sm text-slate-500">Xodim topilmadi.</p>}
          {shown.map((w) => {
            const on = picked.includes(w.id)
            return (
              <div key={w.id} className={cn('flex items-center', on ? 'bg-emerald-50' : 'hover:bg-slate-50')}>
              <button type="button" role="checkbox" aria-checked={on} onClick={() => toggle(w.id)}
                disabled={!on && full}
                className="min-w-0 flex-1 flex items-center gap-3 px-3.5 py-2.5 text-left transition-colors disabled:opacity-40 disabled:cursor-not-allowed">
                <span className={cn('w-5 h-5 shrink-0 rounded-md border-2 flex items-center justify-center',
                  on ? 'bg-emerald-600 border-emerald-600 text-white' : 'border-slate-300')} aria-hidden="true">
                  {on && <Check className="w-3.5 h-3.5" />}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-medium text-slate-900 truncate">{w.full_name}</span>
                  <span className="block text-xs text-slate-500">{w.position || w.role}</span>
                </span>
                {on && picked.length > 1 && !countMode && <span className="text-sm font-semibold text-emerald-700 tabular-nums">{share}%</span>}
              </button>
              {/* Tikish: tanlangan xodim nechta kitob qilgani — faqat raqam */}
              {countMode && on && (
                <label className="shrink-0 mr-3 flex items-center gap-1.5 text-xs text-slate-500">
                  <input
                    type="text"
                    inputMode="numeric"
                    autoComplete="off"
                    aria-label={`${w.full_name}: nechta nusxa`}
                    value={counts[w.id] || ''}
                    onChange={(e) => {
                      const v = e.target.value.replace(/\D/g, '').replace(/^0+(?=\d)/, '').slice(0, 6)
                      setCounts((c) => ({ ...c, [w.id]: v }))
                      setError('')
                    }}
                    placeholder="0"
                    className={cn('w-16 h-8 px-2 rounded-lg border bg-white text-sm text-right tabular-nums text-slate-900 outline-none focus:ring-2',
                      counts[w.id] && countOf(w.id) > 0 ? 'border-slate-200 focus:border-blue-500 focus:ring-blue-100' : 'border-amber-300 focus:ring-amber-100')}
                  />
                  ta
                </label>
              )}
              </div>
            )
          })}
        </div>

        {countMode && picked.length > 0 && (
          <p className={cn('text-xs tabular-nums', countSum === countTotal ? 'text-emerald-700' : 'text-amber-700')} aria-live="polite">
            Nusxalar: {countSum} / {countTotal} ta{countSum === countTotal ? ' — töğri' : countSum > countTotal! ? ' — köp yozildi' : ` — yana ${countTotal! - countSum} ta qoldi`}
          </p>
        )}
        <p className="text-xs text-slate-500" aria-live="polite">
          {countMode && picked.length > 1 ? 'Iş xodimlar orasida nusxalar soni böyiça bölinadi.'
            : picked.length === 0 ? (maxPicked ? `${(ACTION[track]?.hint || 'Bu işni kim bajargan bölsa, belgilang')} (köpi bilan ${maxPicked} kişi).` : `${ACTION[track]?.hint || 'Bu işni kim bajargan bölsa, belgilang'}.`)
            : picked.length === 1 ? 'Iş bitta xodimga yoziladi.'
            : `Iş ${picked.length} xodim orasida teng bölinadi.`}
          {full && picked.length > 1 ? ' Boşqa xodim qöşiş uçun avval birini olib taşlang.' : ''}
        </p>
        {error && <p role="alert" className="text-sm text-rose-700">{error}</p>}
      </div>

      <div className="px-5 pb-5 flex justify-end gap-2">
        <button type="button" onClick={onClose} disabled={saving}
          className="h-10 px-4 rounded-xl bg-white ring-1 ring-slate-300 hover:bg-slate-50 text-sm font-semibold text-slate-800">
          Bekor qiliş
        </button>
        <button type="button" onClick={submit} disabled={saving || !picked.length || !countsOk}
          className="h-10 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-sm font-semibold inline-flex items-center gap-2">
          {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
          Bajarildi
        </button>
      </div>
    </Modal>
  )
}
