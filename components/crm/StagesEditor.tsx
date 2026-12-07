'use client'

// CRM bosqiçlari: voronka ustunlarining nomi va tartibi. Har biznes öz sözlarini işlatadi
// ("Jarayon" örniga "Şartnoma", "Yangi sörov" örniga "Murojaat"). Bosqiçning vazifasi özgarmaydi —
// u izoh sifatida yonida turadi.

import { useCallback, useEffect, useState } from 'react'
import { ArrowDown, ArrowUp } from 'lucide-react'
import { LoadError } from '@/components/ui/load-error'
import { STAGE_ROLE, type LeadStage, type StageConfig } from '@/lib/crm/stages'

const input = 'h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 placeholder:text-slate-400'

export function StagesEditor() {
  const [cfg, setCfg] = useState<StageConfig | null>(null)
  const [saved, setSaved] = useState<StageConfig | null>(null)
  const [defaults, setDefaults] = useState<StageConfig | null>(null)
  const [loadErr, setLoadErr] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState(false)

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

  function rename(k: LeadStage, label: string) {
    setCfg((c) => (c ? { ...c, labels: { ...c.labels, [k]: label } } : c)); setDone(false)
  }
  function move(i: number, by: -1 | 1) {
    setCfg((c) => {
      if (!c) return c
      const order = [...c.order]
      const j = i + by
      if (j < 0 || j >= order.length) return c
      ;[order[i], order[j]] = [order[j], order[i]]
      return { ...c, order }
    })
    setDone(false)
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

  return (
    <section aria-labelledby="crm-stages" className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6">
      <h2 id="crm-stages" className="text-lg font-bold tracking-tight text-slate-900">Bosqiçlar</h2>
      <p className="mt-1 text-sm text-slate-600">Voronka ustunlarining nomi va tartibi. Bosqiçning vazifasi özgarmaydi — faqat qanday atalişi va qayerda turişi.</p>

      {loadErr && <LoadError className="mt-4" message={loadErr} onRetry={load} />}
      {!cfg && !loadErr && <p className="mt-4 text-sm text-slate-500">Yuklanmoqda…</p>}

      {cfg && (
        <>
          <ol className="mt-5 space-y-2">
            {cfg.order.map((k, i) => (
              <li key={k} className="grid grid-cols-[auto_minmax(0,16rem)_minmax(0,1fr)] items-center gap-3">
                <span className="flex gap-1">
                  <button type="button" onClick={() => move(i, -1)} disabled={i === 0} aria-label={`${cfg.labels[k]}: yuqoriga suriş`} title="Yuqoriga (taxtada çapga)"
                    className="h-10 w-9 rounded-lg border border-slate-200 inline-flex items-center justify-center text-slate-600 hover:bg-slate-50 disabled:opacity-30 transition-colors">
                    <ArrowUp className="w-4 h-4" aria-hidden="true" />
                  </button>
                  <button type="button" onClick={() => move(i, 1)} disabled={i === cfg.order.length - 1} aria-label={`${cfg.labels[k]}: pastga suriş`} title="Pastga (taxtada öngga)"
                    className="h-10 w-9 rounded-lg border border-slate-200 inline-flex items-center justify-center text-slate-600 hover:bg-slate-50 disabled:opacity-30 transition-colors">
                    <ArrowDown className="w-4 h-4" aria-hidden="true" />
                  </button>
                </span>
                <input value={cfg.labels[k]} onChange={(e) => rename(k, e.target.value)} maxLength={40} aria-label={`${i + 1}-ustun nomi`} className={input} />
                <span className="text-xs text-slate-500">{STAGE_ROLE[k]}</span>
              </li>
            ))}
          </ol>

          <div className="mt-5 flex flex-wrap items-center gap-3">
            <button type="button" onClick={() => void post({ labels: cfg.labels, order: cfg.order })} disabled={!dirty || busy}
              className="h-10 rounded-lg bg-slate-900 px-4 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-40 transition-colors">
              Saqlaş
            </button>
            <button type="button" onClick={() => void post({ reset: true })} disabled={busy || (isDefault && !dirty)}
              className="h-10 rounded-lg border border-slate-200 px-4 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40 transition-colors">
              Standart nomlarga qaytariş
            </button>
            {done && <span role="status" className="text-sm text-slate-600">Saqlandi. Lidlar sahifasi keyingi oçilişda yangi nomlarni körsatadi.</span>}
            {err && <span role="alert" className="text-sm text-rose-700">{err}</span>}
          </div>
        </>
      )}
    </section>
  )
}
