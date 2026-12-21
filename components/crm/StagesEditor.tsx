'use client'

// CRM bosqiçlari: voronka ustunlarining nomi, tartibi va kompaniya özi qöşadigan bosqiçlar.
// Beşta asosiy bosqiçning vazifasi özgarmaydi (u yonida izoh bölib turadi) — faqat nomi va örni.
// Qöşimça bosqiç ("Taklif yuborildi", "Keyingi oy", "Raqobatçiga ketdi" ...) taxtada alohida ustun böladi. Turi —
// Jarayon, Öylayapti yoki Yöqotildi: şu asosiy bosqiçning qoidasi işlaydi (sabab, qayta aloqa sanasi).
// Kun yozilsa — lid bosqiçda şuncha ish kunidan ortiq tursa mas'ulga eslatma. Öçirilsa — lidlar öz asosiy ustuniga qaytadi.

import { useCallback, useEffect, useState } from 'react'
import { ArrowDown, ArrowUp, Plus, Trash2 } from 'lucide-react'
import { LoadError } from '@/components/ui/load-error'
import {
  CUSTOM_BASE_INFO, CUSTOM_STAGE_BASES, LEAD_STAGES, MAX_CUSTOM_STAGES, MAX_STAGE_DAYS, STAGE_ROLE,
  type CustomStageBase, type LeadStage, type StageConfig,
} from '@/lib/crm/stages'

const input = 'h-11 w-full rounded-lg border border-slate-200 bg-white px-3 text-[length:calc(15*var(--px))] text-slate-900 placeholder:text-slate-400'
const iconBtn = 'h-11 w-10 rounded-lg border border-slate-200 inline-flex items-center justify-center text-slate-600 hover:bg-slate-50 disabled:opacity-30 transition-colors'

const isBase = (k: string): k is LeadStage => (LEAD_STAGES as readonly string[]).includes(k)
const newKey = () => 'c_' + Math.random().toString(36).slice(2, 10).padEnd(6, '0')

export function StagesEditor() {
  const [cfg, setCfg] = useState<StageConfig | null>(null)
  const [saved, setSaved] = useState<StageConfig | null>(null)
  const [defaults, setDefaults] = useState<StageConfig | null>(null)
  const [loadErr, setLoadErr] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState(false)
  const [draft, setDraft] = useState('')
  const [draftBase, setDraftBase] = useState<CustomStageBase>('in_progress')

  const load = useCallback(async () => {
    setLoadErr('')
    try {
      const r = await fetch('/api/crm/stages', { cache: 'no-store' })
      const j = await r.json()
      if (!r.ok) throw new Error(j?.error || `HTTP ${r.status}`)
      setCfg(j.stages); setSaved(j.stages); setDefaults(j.defaults)
    } catch (e: any) {
      setLoadErr(e?.message || 'Bosqiçlar yuklanmadi')
    }
  }, [])
  useEffect(() => { void load() }, [load])

  const dirty = Boolean(cfg && saved && JSON.stringify(cfg) !== JSON.stringify(saved))
  const isDefault = Boolean(saved && defaults && JSON.stringify(saved) === JSON.stringify(defaults))
  const change = (fn: (c: StageConfig) => StageConfig) => { setCfg((c) => (c ? fn(c) : c)); setDone(false) }

  const labelOf = (c: StageConfig, k: string) => (isBase(k) ? c.labels[k] : c.custom.find((x) => x.key === k)?.label || '')
  const rename = (k: string, label: string) => change((c) => (isBase(k)
    ? { ...c, labels: { ...c.labels, [k]: label } }
    : { ...c, custom: c.custom.map((x) => (x.key === k ? { ...x, label } : x)) }))
  const move = (i: number, by: -1 | 1) => change((c) => {
    const columns = [...c.columns]
    const j = i + by
    if (j < 0 || j >= columns.length) return c
    ;[columns[i], columns[j]] = [columns[j], columns[i]]
    return { ...c, columns }
  })
  const setCustom = (k: string, patch: { base?: CustomStageBase; days?: number | null }) =>
    change((c) => ({ ...c, custom: c.custom.map((x) => (x.key === k ? { ...x, ...patch } : x)) }))
  const remove = (k: string) => change((c) => ({ ...c, custom: c.custom.filter((x) => x.key !== k), columns: c.columns.filter((x) => x !== k) }))
  const add = () => {
    const label = draft.trim()
    if (!label) return
    change((c) => {
      if (c.custom.length >= MAX_CUSTOM_STAGES) return c
      const key = newKey()
      const columns = [...c.columns]
      // Yangi bosqiç — öz turidagi asosiy bosqiçdan (va undan keyingi qöşimça bosqiçlardan) keyin
      let at = columns.indexOf(draftBase) + 1
      while (at < columns.length && !isBase(columns[at])) at++
      columns.splice(at, 0, key)
      return { ...c, custom: [...c.custom, { key, label, base: draftBase, days: null }], columns }
    })
    setDraft('')
  }

  async function post(body: Record<string, unknown>) {
    setBusy(true); setErr(''); setDone(false)
    try {
      const r = await fetch('/api/crm/stages', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
      const j = await r.json().catch(() => ({}))
      if (!r.ok) throw new Error(j?.error || `Xato (${r.status})`)
      setCfg(j.stages); setSaved(j.stages); setDone(true)
    } catch (e: any) {
      setErr(e?.message || 'Saqlanmadi')
    } finally {
      setBusy(false)
    }
  }

  const full = Boolean(cfg && cfg.custom.length >= MAX_CUSTOM_STAGES)

  return (
    <section aria-labelledby="crm-stages" className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6">
      <h2 id="crm-stages" className="text-lg font-bold tracking-tight text-slate-900">Bosqiçlar</h2>
      <p className="mt-1 text-sm text-slate-600">Voronka ustunlari: nomini özgartiring, örnini almaştiring yoki öz bosqiçingizni qöşing.</p>

      {loadErr && <LoadError className="mt-4" message={loadErr} onRetry={load} />}
      {!cfg && !loadErr && <p className="mt-4 text-sm text-slate-500">Yuklanmoqda…</p>}

      {cfg && (
        <>
          <ol className="mt-5 space-y-2">
            {cfg.columns.map((k, i) => {
              const name = labelOf(cfg, k)
              return (
                <li key={k} className="grid grid-cols-[auto_minmax(0,16rem)_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1.5">
                  <span className="flex gap-1">
                    <button type="button" onClick={() => move(i, -1)} disabled={i === 0} aria-label={`${name}: yuqoriga suriş`} title="Yuqoriga (taxtada çapga)" className={iconBtn}>
                      <ArrowUp className="w-4 h-4" aria-hidden="true" />
                    </button>
                    <button type="button" onClick={() => move(i, 1)} disabled={i === cfg.columns.length - 1} aria-label={`${name}: pastga suriş`} title="Pastga (taxtada öngga)" className={iconBtn}>
                      <ArrowDown className="w-4 h-4" aria-hidden="true" />
                    </button>
                  </span>
                  <input value={name} onChange={(e) => rename(k, e.target.value)} maxLength={40} aria-label={`${i + 1}-ustun nomi`} className={input} />
                  <span className="text-xs text-slate-500">
                    {isBase(k) ? STAGE_ROLE[k] : CUSTOM_BASE_INFO[cfg.custom.find((x) => x.key === k)!.base].rule}
                  </span>
                  {isBase(k)
                    ? <span className="w-10" aria-hidden="true" />
                    : (
                      <button type="button" onClick={() => remove(k)} aria-label={`${name}: öçiriş`} title="Öçiriş — undagi lidlar öz asosiy ustuniga qaytadi" className={iconBtn}>
                        <Trash2 className="w-4 h-4" aria-hidden="true" />
                      </button>
                    )}
                  {!isBase(k) && (() => {
                    const cs = cfg.custom.find((x) => x.key === k)!
                    return (
                      <span className="col-start-2 col-span-3 flex flex-wrap items-center gap-x-4 gap-y-2 pb-2 text-sm text-slate-600">
                        <label className="inline-flex items-center gap-2">
                          <span>Turi</span>
                          <select value={cs.base} onChange={(e) => setCustom(k, { base: e.target.value as CustomStageBase })}
                            aria-label={`${name}: turi`}
                            className="h-9 rounded-lg border border-slate-200 bg-white px-2 text-sm text-slate-800">
                            {CUSTOM_STAGE_BASES.map((b) => <option key={b} value={b}>{CUSTOM_BASE_INFO[b].name}</option>)}
                          </select>
                        </label>
                        <label className="inline-flex items-center gap-2 whitespace-nowrap">
                          <span>Eslatma</span>
                          <input type="number" inputMode="numeric" min={1} max={MAX_STAGE_DAYS} value={cs.days ?? ''} placeholder="—"
                            onChange={(e) => {
                              const n = Math.floor(Number(e.target.value))
                              setCustom(k, { days: e.target.value === '' || !Number.isFinite(n) || n < 1 ? null : Math.min(n, MAX_STAGE_DAYS) })
                            }}
                            aria-label={`${name}: necha ish kunidan keyin eslatma`}
                            className="h-9 w-16 rounded-lg border border-slate-200 bg-white px-2 text-sm text-slate-800 tabular-nums" />
                          <span>ish kunidan keyin {cs.days ? '' : '(böş — eslatma yöq)'}</span>
                        </label>
                      </span>
                    )
                  })()}
                </li>
              )
            })}
          </ol>

          <form className="mt-4 flex max-w-2xl flex-wrap gap-2 sm:flex-nowrap" onSubmit={(e) => { e.preventDefault(); add() }}>
            <select value={draftBase} onChange={(e) => setDraftBase(e.target.value as CustomStageBase)} disabled={full}
              aria-label="Yangi bosqiç turi" title={CUSTOM_BASE_INFO[draftBase].rule}
              className="h-11 shrink-0 rounded-lg border border-slate-200 bg-white px-3 text-[length:calc(15*var(--px))] text-slate-900">
              {CUSTOM_STAGE_BASES.map((b) => <option key={b} value={b}>{CUSTOM_BASE_INFO[b].name}</option>)}
            </select>
            <input value={draft} onChange={(e) => setDraft(e.target.value)} maxLength={40} disabled={full}
              placeholder={full ? `Köpi bilan ${MAX_CUSTOM_STAGES} ta qöşimça bosqiç` : draftBase === 'thinking' ? 'Masalan: Keyingi oy' : draftBase === 'lost' ? 'Masalan: Raqobatçiga ketdi' : 'Masalan: Taklif yuborildi'}
              aria-label="Yangi bosqiç nomi" className={input} />
            <button type="submit" disabled={!draft.trim() || full}
              className="h-11 shrink-0 rounded-lg border border-slate-900 px-4 text-[length:calc(15*var(--px))] font-semibold text-slate-900 inline-flex items-center gap-1.5 hover:bg-slate-50 disabled:opacity-40 transition-colors">
              <Plus className="w-4 h-4" aria-hidden="true" /> Bosqiç qöşiş
            </button>
          </form>

          <div className="mt-5 flex flex-wrap items-center gap-3">
            <button type="button" onClick={() => void post({ labels: cfg.labels, columns: cfg.columns, custom: cfg.custom })} disabled={!dirty || busy}
              className="h-11 rounded-lg bg-[#373435] px-5 text-[length:calc(15*var(--px))] font-bold text-white hover:bg-[#4a4748] disabled:opacity-40 transition-colors">
              Saqlaş
            </button>
            <button type="button" onClick={() => void post({ reset: true })} disabled={busy || (isDefault && !dirty)}
              className="h-11 rounded-lg border border-slate-200 px-4 text-[length:calc(15*var(--px))] font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40 transition-colors">
              Standartga qaytariş
            </button>
            {dirty && !busy && <span className="text-sm text-slate-600">Özgarişlar hali saqlanmagan.</span>}
            {done && <span role="status" className="text-sm text-slate-600">Saqlandi. Lidlar sahifasi keyingi oçilişda yangi ustunlarni körsatadi.</span>}
            {err && <span role="alert" className="text-sm text-rose-700">{err}</span>}
          </div>
        </>
      )}
    </section>
  )
}
