'use client'

// Sozlamalar → KPI (faqat admin, sinov davri). Ball jadvalini tahrirlash va xodimlar natijasini tekshirish.
// Ball = Tayyorlash + 1 nusxa balli × nusxa soni; "Bajarildi"da hisoblanadi, buyurtma "Tayyor"ga o'tganda tasdiqlanadi.

import { SelectMenu } from '@/components/ui/select-menu'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { Check, Loader2, Plus, Trash2 } from 'lucide-react'
import { cn } from '@/lib/utils'
import { kpiPoints, thinFactor } from '@/lib/kpi/points'

type Tier = { upto: number | null; rate: number }
type Rate = { track: string; label: string; setup_points: number; per_copy: number; mode: 'flat' | 'per16' | 'per100' | 'per100thin' | 'tiers'; tiers: Tier[] | null; updated_at?: string; workers?: string[] | null }
type Staff = { id: string; name: string }
type SumRow = { employee_id: string; name: string; confirmed: number; jobs: number; pending: number; defect_minus: number; net: number }
type Recent = { id: string; order_number: string | null; track: string; name: string; share: number; quantity: number | null; pages: number | null; points: number | null; created_at: string; confirmed_at: string | null; voided_at: string | null }

const BLOCK = 'rounded-xl border border-slate-200 bg-white'
const HEAD = 'px-6 py-4 bg-slate-50/80 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3'
const INPUT = 'h-9 w-20 px-2.5 rounded-lg border border-slate-200 bg-white text-sm text-slate-900 tabular-nums text-right focus:border-blue-500 focus:ring-2 focus:ring-blue-100 outline-none'
const MODE_LABEL: Record<Rate['mode'], string> = { flat: 'Qat\'iy', per16: 'Har 16 betga', per100: 'Har 100 betga', per100thin: 'Har 100 betga + yupqa ×20', tiers: 'Qalinlik böyiça' }

/** Bazadagi kpi_points() bilan bir xil hisob — misol uchun */
const points = (r: Rate, qty: number, pages: number) => kpiPoints(r, qty, pages)
const fmt = (n: number) => n.toLocaleString('uz-UZ', { maximumFractionDigits: 1 })

export function KpiPanel() {
  const [month, setMonth] = useState(() => new Date().toISOString().slice(0, 7))
  const [rates, setRates] = useState<Rate[] | null>(null)
  const [summary, setSummary] = useState<SumRow[]>([])
  const [recent, setRecent] = useState<Recent[]>([])
  const [staff, setStaff] = useState<Staff[]>([])
  const [loadErr, setLoadErr] = useState('')
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)
  const [saveErr, setSaveErr] = useState('')
  const [dirty, setDirty] = useState(false)
  const [exQty, setExQty] = useState(50)
  const [exPages, setExPages] = useState(300)

  const load = useCallback(async (opts: { keepRates?: boolean } = {}) => {
    setLoadErr('')
    try {
      const r = await fetch(`/api/kpi?month=${month}`, { cache: 'no-store' })
      const j = await r.json()
      if (!r.ok) throw new Error(j?.error || `HTTP ${r.status}`)
      if (!opts.keepRates) { setRates(j.rates); setDirty(false) }
      setSummary(j.summary || [])
      setRecent(j.recent || [])
      setStaff(j.staff || [])
    } catch (e: any) {
      setLoadErr(e?.message || 'Yuklanmadi')
    }
  }, [month])
  useEffect(() => { void load({ keepRates: dirty }) }, [month]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { void load() }, []) // eslint-disable-line react-hooks/exhaustive-deps

  const labelOf = useMemo(() => new Map((rates || []).map((r) => [r.track, r.label])), [rates])

  function edit(track: string, patch: Partial<Rate>) {
    setRates((rs) => (rs || []).map((r) => (r.track === track ? { ...r, ...patch } : r)))
    setDirty(true)
    setSaved(false)
  }
  function editTier(track: string, i: number, patch: Partial<Tier>) {
    const r = rates?.find((x) => x.track === track)
    if (!r) return
    edit(track, { tiers: (r.tiers || []).map((t, k) => (k === i ? { ...t, ...patch } : t)) })
  }

  async function save() {
    if (!rates) return
    setSaving(true)
    setSaveErr('')
    try {
      const r = await fetch('/api/kpi', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ rates }) })
      const j = await r.json().catch(() => ({}))
      if (!r.ok) throw new Error(j?.error || `HTTP ${r.status}`)
      setSaved(true)
      await load()
    } catch (e: any) {
      setSaveErr(e?.message || 'Saqlanmadi')
    } finally {
      setSaving(false)
    }
  }

  if (loadErr && !rates) return <p role="alert" className={cn(BLOCK, 'p-6 text-sm text-rose-700')}>{loadErr}</p>
  if (!rates) return <p className={cn(BLOCK, 'p-6 flex items-center gap-2 text-sm text-slate-500')}><Loader2 className="w-4 h-4 animate-spin" /> Yuklanmoqda…</p>

  return (
    <div className="space-y-6">
      <p className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
        Sinov davri: ballni faqat admin köradi. Ball <b>Tayyorlaş + 1 nusxa balli × nusxa soni</b>, "Bajarildi" bosilgan paytdagi jadval böyiça hisoblanadi
        va darhol beriladi. Buyurtma <b>Tayyor</b>ga ötganda işlaganlarga +1 bonus. Brak bölsa — şu buyurtma bali qaytarib olinadi (brak bölmagan qism xodimlariniki qoladi).
      </p>

      {/* Ball jadvali */}
      <section className={cn(BLOCK, 'overflow-hidden')}>
        <div className={HEAD}>
          <div>
            <h2 className="text-base font-semibold text-slate-900">Ball jadvali</h2>
            <p className="text-xs text-slate-500 mt-0.5">Özgarişlar faqat yangi "Bajarildi"larga ta'sir qiladi.</p>
          </div>
          <div className="flex items-center gap-2 text-xs text-slate-500">
            Misol:
            <input aria-label="Misol: nusxa soni" type="number" min={1} value={exQty} onChange={(e) => setExQty(Math.max(1, +e.target.value || 1))} className={cn(INPUT, 'w-16')} />
            nusxa,
            <input aria-label="Misol: sahifa soni" type="number" min={1} value={exPages} onChange={(e) => setExPages(Math.max(1, +e.target.value || 1))} className={cn(INPUT, 'w-16')} />
            bet
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="h-10 border-b border-slate-200 text-xs font-medium text-slate-500">
                <th className="px-6 text-left font-medium">Jarayon</th>
                <th className="px-3 text-right font-medium">Tayyorlaş</th>
                <th className="px-3 text-left font-medium">1 nusxaga</th>
                <th className="px-6 text-right font-medium">Misol balli</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rates.map((r) => (
                <tr key={r.track} className="align-top">
                  <td className="px-6 py-3">
                    <span className="font-medium text-slate-900">{r.label}</span>
                    {/* Kimlar bajaradi — "Kim ishladi?" oynasida faqat shular chiqadi; hech kim tanlanmasa — hamma */}
                    {staff.length > 0 && (
                      <div className="mt-2" role="group" aria-label={`${r.label}: kimlar bajaradi`}>
                        <p className="text-2xs text-slate-500 mb-1">
                          Kimlar: {r.workers?.length ? `${r.workers.length} kişi` : 'hamma'}
                        </p>
                        <div className="flex flex-wrap gap-1 max-w-[340px]">
                          {staff.map((s) => {
                            const on = Boolean(r.workers?.includes(s.id))
                            return (
                              <button key={s.id} type="button" aria-pressed={on}
                                onClick={() => {
                                  const cur = r.workers || []
                                  edit(r.track, { workers: on ? cur.filter((x) => x !== s.id) : [...cur, s.id] })
                                }}
                                className={cn('h-6 px-2 rounded-md text-2xs font-medium border transition-colors',
                                  on ? 'bg-slate-900 border-slate-900 text-white' : 'bg-white border-slate-200 text-slate-600 hover:border-slate-300')}>
                                {s.name.split(' ')[0]}
                              </button>
                            )
                          })}
                        </div>
                      </div>
                    )}
                  </td>
                  <td className="px-3 py-2.5 text-right">
                    <input aria-label={`${r.label}: tayyorlaş balli`} type="number" min={0} step={0.5} value={r.setup_points}
                      onChange={(e) => edit(r.track, { setup_points: +e.target.value })} className={INPUT} />
                  </td>
                  <td className="px-3 py-2.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <SelectMenu ariaLabel={`${r.label}: hisob usuli`} value={r.mode} className="min-w-[150px]"
                        options={(Object.keys(MODE_LABEL) as Rate['mode'][]).map((k) => ({ value: k, label: MODE_LABEL[k] }))}
                        onChange={(mode) => edit(r.track, { mode, tiers: mode === 'tiers' && !r.tiers?.length ? [{ upto: 250, rate: r.per_copy }, { upto: null, rate: r.per_copy }] : r.tiers })} />
                      {r.mode !== 'tiers' && (
                        <input aria-label={`${r.label}: 1 nusxa balli`} type="number" min={0} step={0.05} value={r.per_copy}
                          onChange={(e) => edit(r.track, { per_copy: +e.target.value })} className={INPUT} />
                      )}
                    </div>
                    {r.mode === 'tiers' && (
                      <ul className="mt-2 space-y-1.5">
                        {(r.tiers || []).map((t, i) => (
                          <li key={i} className="flex items-center gap-2 text-xs text-slate-500">
                            {t.upto === null ? <span className="w-[7.5rem]">qolgan barçasi</span> : (
                              <span className="w-[7.5rem] inline-flex items-center gap-1.5">
                                <input aria-label="Sahifa çegarasi" type="number" min={1} value={t.upto}
                                  onChange={(e) => editTier(r.track, i, { upto: Math.max(1, +e.target.value || 1) })} className={cn(INPUT, 'w-16 h-8')} /> betgaça
                              </span>
                            )}
                            <input aria-label="1 nusxa balli" type="number" min={0} step={0.05} value={t.rate}
                              onChange={(e) => editTier(r.track, i, { rate: +e.target.value })} className={cn(INPUT, 'h-8')} /> ball
                            {t.upto !== null && (r.tiers || []).length > 2 && (
                              <button type="button" aria-label="Pog'onani öçiriş" onClick={() => edit(r.track, { tiers: (r.tiers || []).filter((_, k) => k !== i) })}
                                className="p-1 rounded hover:bg-slate-100 text-slate-400 hover:text-rose-600"><Trash2 className="w-3.5 h-3.5" /></button>
                            )}
                          </li>
                        ))}
                        <li>
                          <button type="button" onClick={() => {
                            const ts = r.tiers || []
                            const last = ts.filter((t) => t.upto !== null).reduce((m, t) => Math.max(m, t.upto || 0), 0)
                            edit(r.track, { tiers: [...ts.filter((t) => t.upto !== null), { upto: last + 150, rate: r.per_copy }, ...ts.filter((t) => t.upto === null)] })
                          }} className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:underline">
                            <Plus className="w-3.5 h-3.5" /> Pog'ona qöşiş
                          </button>
                        </li>
                      </ul>
                    )}
                    {r.mode === 'per100' && <p className="mt-1 text-xs text-slate-400">{exPages} bet = {Math.round(exPages / 100 * 100) / 100} × nusxa (kitob hajmi)</p>}
                    {r.mode === 'per100thin' && <p className="mt-1 text-xs text-slate-400">{exPages} bet = {Math.round(exPages / 100 * 100) / 100} × nusxa × {Math.round(thinFactor(exPages) * 10) / 10} (yupqa: ≤4 bet ×20, 100+ bet ×1)</p>}
                    {r.mode === 'per16' && <p className="mt-1 text-xs text-slate-400">{exPages} bet = {Math.round(exPages / 16 * 100) / 100} daftarça (yaxlitlanmaydi)</p>}
                  </td>
                  <td className="px-6 py-3 text-right font-semibold tabular-nums text-slate-900">{fmt(points(r, exQty, exPages))}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="px-6 py-4 border-t border-slate-100 flex items-center justify-end gap-3">
          {saveErr && <p role="alert" className="text-sm text-rose-700 mr-auto">{saveErr}</p>}
          {saved && !dirty && <span className="text-sm text-emerald-700 inline-flex items-center gap-1"><Check className="w-4 h-4" /> Saqlandi</span>}
          <button type="button" onClick={save} disabled={saving || !dirty}
            className="h-10 px-4 rounded-lg bg-slate-900 hover:bg-slate-700 text-white text-sm font-medium inline-flex items-center gap-1.5 disabled:opacity-50">
            {saving && <Loader2 className="w-4 h-4 animate-spin" />} Jadvalni saqlaş
          </button>
        </div>
      </section>

      {/* Oy natijasi */}
      <section className={cn(BLOCK, 'overflow-hidden')}>
        <div className={HEAD}>
          <div>
            <h2 className="text-base font-semibold text-slate-900">Xodimlar natijasi</h2>
            <p className="text-xs text-slate-500 mt-0.5">Ball «Bajarildi» bilan darhol beriladi; buyurtma Tayyor bölganda — har bir işlaganga +1 bonus.</p>
          </div>
          <input aria-label="Oy" type="month" value={month} onChange={(e) => e.target.value && setMonth(e.target.value)}
            className="h-9 px-2.5 rounded-lg border border-slate-200 bg-white text-sm text-slate-900 outline-none focus:border-blue-500" />
        </div>
        {summary.length === 0 ? (
          <p className="px-6 py-8 text-sm text-slate-500 text-center">Bu oyda hali ball yozilmagan.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="h-10 border-b border-slate-200 text-xs font-medium text-slate-500">
                  <th className="px-6 text-left font-medium">Xodim</th>
                  <th className="px-3 text-right font-medium">Işlar</th>
                  <th className="px-3 text-right font-medium">Tasdiqlangan</th>
                  <th className="px-3 text-right font-medium">Brak (kitob)</th>
                  <th className="px-3 text-right font-medium">Sof ball</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 tabular-nums">
                {summary.map((s) => (
                  <tr key={s.employee_id} className="h-12">
                    <td className="px-6 font-medium text-slate-900">{s.name}</td>
                    <td className="px-3 text-right text-slate-600">{s.jobs}</td>
                    <td className="px-3 text-right text-slate-700">{fmt(s.confirmed)}</td>
                    <td className={cn('px-3 text-right', (s as any).defects > 0 ? 'text-rose-700' : 'text-slate-400')}>{(s as any).defects > 0 ? (s as any).defects : '—'}</td>
                    <td className="px-3 text-right font-semibold text-slate-900">{fmt(s.net)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Oxirgi ishlar — adolatni tekshirish uchun */}
      <section className={cn(BLOCK, 'overflow-hidden')}>
        <div className={HEAD}>
          <h2 className="text-base font-semibold text-slate-900">Oxirgi işlar</h2>
        </div>
        {recent.length === 0 ? (
          <p className="px-6 py-8 text-sm text-slate-500 text-center">Hali "Bajarildi" yozuvlari yöq.</p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {recent.map((w) => (
              <li key={w.id} className="px-6 py-2.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
                <span className="w-28 text-xs text-slate-500 tabular-nums">{new Date(w.created_at).toLocaleString('uz-UZ', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}</span>
                <span className="min-w-0 flex-1 truncate">
                  <b className="font-medium text-slate-900">{w.name}</b>
                  <span className="text-slate-500"> · {w.track === 'bonus' ? 'Tayyor bonusi' : labelOf.get(w.track) || w.track} · {w.order_number || '—'} · {w.quantity ?? '?'} nusxa{w.pages ? `, ${w.pages} bet` : ''}{Number(w.share) < 1 ? ` · ulush ${Math.round(Number(w.share) * 100)}%` : ''}</span>
                </span>
                <span className={cn('tabular-nums font-semibold', w.voided_at ? 'text-slate-400 line-through' : 'text-slate-900')}>{w.points != null ? fmt(Number(w.points)) : '—'}</span>
                <span className={cn('w-24 text-right text-xs font-medium',
                  w.voided_at ? 'text-slate-400' : w.confirmed_at ? 'text-emerald-700' : 'text-amber-700')}>
                  {w.voided_at ? 'Bekor' : w.confirmed_at ? 'Tasdiqlandi' : 'Kutilmoqda'}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  )
}
