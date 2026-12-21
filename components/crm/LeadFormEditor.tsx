'use client'

// CRM sozlamasi: lid kartasidagi "Sörov tafsiloti" maydonlari va "Qayerdan keldi" manbalari (lib/crm/fields.ts).
// Ikki blok, bitta sozlama: har blok öz qismini saqlaydi, ikkinçisining saqlanmagan özgarişi joyida qoladi.
// Maydon öçirilmaydi — yashiriladi (eski lidlardagi qiymat qoladi); Summa yashirilmaydi.

import { useCallback, useEffect, useState } from 'react'
import { ArrowDown, ArrowUp, Eye, EyeOff, Plus, Trash2 } from 'lucide-react'
import { LoadError } from '@/components/ui/load-error'
import { SelectMenu } from '@/components/ui/select-menu'
import {
  BASE_FIELD_TYPES, LEAD_FIELD_TYPES, LEAD_FIELD_TYPE_LABELS, MAX_LEAD_FIELDS, MAX_LEAD_SOURCES, REQUIRED_FIELD,
  type LeadField, type LeadFieldType, type LeadFormConfig,
} from '@/lib/crm/fields'

const input = 'h-11 w-full rounded-lg border border-slate-200 bg-white px-3 text-[length:calc(15*var(--px))] text-slate-900 placeholder:text-slate-400'
const iconBtn = 'h-11 w-10 shrink-0 rounded-lg border border-slate-200 inline-flex items-center justify-center text-slate-600 hover:bg-slate-50 disabled:opacity-30 transition-colors'
const addBtn = 'h-11 shrink-0 rounded-lg border border-slate-900 px-4 text-[length:calc(15*var(--px))] font-semibold text-slate-900 inline-flex items-center gap-1.5 hover:bg-slate-50 disabled:opacity-40 transition-colors'
const saveBtn = 'h-11 rounded-lg bg-[#373435] px-5 text-[length:calc(15*var(--px))] font-bold text-white hover:bg-[#4a4748] disabled:opacity-40 transition-colors'
const ghostBtn = 'h-11 rounded-lg border border-slate-200 px-4 text-[length:calc(15*var(--px))] font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40 transition-colors'

const isBase = (k: string) => Object.prototype.hasOwnProperty.call(BASE_FIELD_TYPES, k)
const newKey = () => 'f_' + Math.random().toString(36).slice(2, 10).padEnd(6, '0')
const typeOptions = LEAD_FIELD_TYPES.map((t) => ({ value: t, label: LEAD_FIELD_TYPE_LABELS[t] }))
const splitOptions = (s: string) => s.split(',').map((x) => x.trim())

function moveIn<T>(list: T[], i: number, j: number): T[] {
  if (j < 0 || j >= list.length) return list
  const out = [...list]
  ;[out[i], out[j]] = [out[j], out[i]]
  return out
}

type Part = 'fields' | 'sources'

export function LeadFormEditor() {
  const [cfg, setCfg] = useState<LeadFormConfig | null>(null)
  const [saved, setSaved] = useState<LeadFormConfig | null>(null)
  const [defaults, setDefaults] = useState<LeadFormConfig | null>(null)
  const [loadErr, setLoadErr] = useState('')
  const [busy, setBusy] = useState<Part | 'reset' | null>(null)
  const [msg, setMsg] = useState<Record<Part, { ok: boolean; text: string } | null>>({ fields: null, sources: null })
  // "Röyxatdan tanlaş" variantlari yozilayotgan matn (vergul bilan) — kalit bo'yiça
  const [optText, setOptText] = useState<Record<string, string>>({})
  const [newField, setNewField] = useState<{ label: string; type: LeadFieldType }>({ label: '', type: 'text' })
  const [newSource, setNewSource] = useState('')

  const take = useCallback((f: LeadFormConfig) => {
    setOptText(Object.fromEntries(f.fields.filter((x) => x.type === 'select').map((x) => [x.key, (x.options || []).join(', ')])))
  }, [])

  const load = useCallback(async () => {
    setLoadErr('')
    try {
      const r = await fetch('/api/crm/lead-form', { cache: 'no-store' })
      const j = await r.json()
      if (!r.ok) throw new Error(j?.error || `HTTP ${r.status}`)
      setCfg(j.form); setSaved(j.form); setDefaults(j.defaults); take(j.form)
    } catch (e: any) {
      setLoadErr(e?.message || 'Sozlama yuklanmadi')
    }
  }, [take])
  useEffect(() => { void load() }, [load])

  const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)
  const dirty = (p: Part) => Boolean(cfg && saved && (!same(cfg[p], saved[p]) || (p === 'sources' && cfg.igSource !== saved.igSource)))
  const isDefault = Boolean(saved && defaults && same(saved, defaults))

  const setFields = (fn: (f: LeadField[]) => LeadField[]) => { setCfg((c) => (c ? { ...c, fields: fn(c.fields) } : c)); setMsg((m) => ({ ...m, fields: null })) }
  const setSources = (fn: (s: string[]) => string[]) => { setCfg((c) => (c ? { ...c, sources: fn(c.sources) } : c)); setMsg((m) => ({ ...m, sources: null })) }
  const patchField = (key: string, p: Partial<LeadField>) => setFields((fs) => fs.map((f) => (f.key === key ? { ...f, ...p } : f)))

  async function save(part: Part | 'reset') {
    if (!cfg || !saved) return
    setBusy(part)
    const at: Part = part === 'sources' ? 'sources' : 'fields'
    setMsg((m) => ({ ...m, [at]: null }))
    const body = part === 'reset' ? { reset: true }
      : part === 'fields' ? { fields: cfg.fields, sources: saved.sources, igSource: saved.igSource }
      : { fields: saved.fields, sources: cfg.sources.filter((s) => s.trim()), igSource: cfg.igSource }
    try {
      const r = await fetch('/api/crm/lead-form', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
      const j = await r.json().catch(() => ({}))
      if (!r.ok) throw new Error(j?.error || `Xato (${r.status})`)
      const form = j.form as LeadFormConfig
      setSaved(form)
      // Ikkinçi blokning saqlanmagan özgarişi joyida qoladi (tiklaşda — hammasi standart)
      setCfg((c) => (part === 'reset' || !c ? form : part === 'fields' ? { ...c, fields: form.fields } : { ...c, sources: form.sources, igSource: form.igSource }))
      if (part !== 'sources') take(form)
      setMsg((m) => ({ ...m, [at]: { ok: true, text: 'Saqlandi. Lid kartasi keyingi oçilişda yangi körinişda böladi.' } }))
    } catch (e: any) {
      setMsg((m) => ({ ...m, [at]: { ok: false, text: e?.message || 'Saqlanmadi' } }))
    } finally {
      setBusy(null)
    }
  }

  function addField() {
    const label = newField.label.trim()
    if (!label || !cfg || cfg.fields.length >= MAX_LEAD_FIELDS) return
    const key = newKey()
    setFields((fs) => [...fs, { key, label, type: newField.type, ...(newField.type === 'select' ? { options: [] } : {}) }])
    if (newField.type === 'select') setOptText((o) => ({ ...o, [key]: '' }))
    setNewField({ label: '', type: 'text' })
  }
  function addSource() {
    const s = newSource.trim()
    if (!s || !cfg || cfg.sources.length >= MAX_LEAD_SOURCES) return
    if (cfg.sources.some((x) => x.toLowerCase() === s.toLowerCase())) { setNewSource(''); return }
    setSources((list) => [...list, s])
    setNewSource('')
  }

  const status = (p: Part) => {
    const m = msg[p]
    if (dirty(p) && busy !== p) return <span className="text-sm text-slate-600">Özgarişlar hali saqlanmagan.</span>
    if (!m) return null
    return <span role={m.ok ? 'status' : 'alert'} className={m.ok ? 'text-sm text-slate-600' : 'text-sm text-rose-700'}>{m.text}</span>
  }

  const shown = cfg ? cfg.fields.filter((f) => !f.off) : []
  const hidden = cfg ? cfg.fields.filter((f) => f.off) : []
  const fieldsFull = Boolean(cfg && cfg.fields.length >= MAX_LEAD_FIELDS)
  const sourcesFull = Boolean(cfg && cfg.sources.length >= MAX_LEAD_SOURCES)
  // Körinadiganlar ičida suriş: butun röyxatdagi örinlar bo'yiça
  const moveField = (key: string, by: -1 | 1) => setFields((fs) => {
    const vis = fs.filter((f) => !f.off).map((f) => f.key)
    const i = vis.indexOf(key)
    const other = vis[i + by]
    if (!other) return fs
    return moveIn(fs, fs.findIndex((f) => f.key === key), fs.findIndex((f) => f.key === other))
  })

  return (
    <>
      <section aria-labelledby="crm-lead-fields" className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6">
        <h2 id="crm-lead-fields" className="text-lg font-bold tracking-tight text-slate-900">Lid maydonlari</h2>
        <p className="mt-1 text-sm text-slate-600">Lid kartasidagi “Sörov tafsiloti”: mijoz nima söraganini yozadigan maydonlar. Öz biznesingizga moslang.</p>

        {loadErr && <LoadError className="mt-4" message={loadErr} onRetry={load} />}
        {!cfg && !loadErr && <p className="mt-4 text-sm text-slate-500">Yuklanmoqda…</p>}

        {cfg && (
          <>
            <ol className="mt-5 space-y-3">
              {shown.map((f, i) => (
                <li key={f.key} className="space-y-2">
                  <div className="flex flex-wrap items-center gap-2 sm:gap-3">
                    <span className="flex gap-1">
                      <button type="button" onClick={() => moveField(f.key, -1)} disabled={i === 0} aria-label={`${f.label}: yuqoriga suriş`} title="Yuqoriga" className={iconBtn}>
                        <ArrowUp className="w-4 h-4" aria-hidden="true" />
                      </button>
                      <button type="button" onClick={() => moveField(f.key, 1)} disabled={i === shown.length - 1} aria-label={`${f.label}: pastga suriş`} title="Pastga" className={iconBtn}>
                        <ArrowDown className="w-4 h-4" aria-hidden="true" />
                      </button>
                    </span>
                    <input value={f.label} onChange={(e) => patchField(f.key, { label: e.target.value })} maxLength={40} aria-label={`${i + 1}-maydon nomi`} className={`${input} min-w-0 flex-1 sm:max-w-[16rem]`} />
                    <div className="w-48 shrink-0">
                      {isBase(f.key)
                        ? <span className="block text-xs text-slate-500" title="Bu maydonga bot va Instagram ham yozadi — turi özgarmaydi">{LEAD_FIELD_TYPE_LABELS[f.type]}{f.key === REQUIRED_FIELD ? ' · hisobotda işlatiladi' : ''}</span>
                        : <SelectMenu value={f.type} options={typeOptions} ariaLabel={`${f.label}: turi`} className="h-11 w-full text-[length:calc(15*var(--px))]"
                            onChange={(t) => {
                              patchField(f.key, { type: t, options: t === 'select' ? splitOptions(optText[f.key] || '').filter(Boolean) : undefined })
                              if (t === 'select') setOptText((o) => ({ ...o, [f.key]: o[f.key] || '' }))
                            }} />}
                    </div>
                    {f.key === REQUIRED_FIELD
                      ? <span className="w-10 shrink-0" aria-hidden="true" />
                      : (
                        <button type="button" onClick={() => patchField(f.key, { off: true })} aria-label={`${f.label}: yaşiriş`}
                          title="Yaşiriş — kartada körinmaydi, eski lidlardagi qiymat saqlanadi" className={iconBtn}>
                          <EyeOff className="w-4 h-4" aria-hidden="true" />
                        </button>
                      )}
                  </div>
                  {f.type === 'select' && (
                    <label className="block pl-[5.75rem] max-w-[calc(5.75rem+16rem+12rem+1.5rem)] text-[length:calc(13*var(--px))] font-medium text-slate-600">
                      Variantlar, vergul bilan
                      <input value={optText[f.key] ?? (f.options || []).join(', ')} maxLength={1200}
                        onChange={(e) => { setOptText((o) => ({ ...o, [f.key]: e.target.value })); patchField(f.key, { options: splitOptions(e.target.value).filter(Boolean) }) }}
                        placeholder="Masalan: Ingliz tili, Matematika, IT" className={`${input} mt-1`} />
                    </label>
                  )}
                </li>
              ))}
            </ol>

            {hidden.length > 0 && (
              <div className="mt-5">
                <p className="text-sm font-semibold text-slate-700">Yaşirilgan maydonlar</p>
                <ul className="mt-2 flex flex-wrap gap-2">
                  {hidden.map((f) => (
                    <li key={f.key}>
                      <button type="button" onClick={() => patchField(f.key, { off: undefined })} title="Kartaga qaytariş"
                        className="h-9 rounded-lg border border-slate-200 px-3 text-sm text-slate-700 inline-flex items-center gap-1.5 hover:bg-slate-50 transition-colors">
                        <Eye className="w-4 h-4" aria-hidden="true" />{f.label}
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            <form className="mt-5 flex flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); addField() }}>
              <input value={newField.label} onChange={(e) => setNewField((n) => ({ ...n, label: e.target.value }))} maxLength={40} disabled={fieldsFull}
                placeholder={fieldsFull ? `Köpi bilan ${MAX_LEAD_FIELDS} ta maydon` : 'Yangi maydon nomi, masalan: Yetkazib beriş manzili'}
                aria-label="Yangi maydon nomi" className={`${input} min-w-0 flex-1 basis-64`} />
              <SelectMenu value={newField.type} options={typeOptions} ariaLabel="Yangi maydon turi" className="h-11 w-44 text-[length:calc(15*var(--px))]"
                onChange={(t) => setNewField((n) => ({ ...n, type: t }))} />
              <button type="submit" disabled={!newField.label.trim() || fieldsFull} className={addBtn}>
                <Plus className="w-4 h-4" aria-hidden="true" /> Maydon qöşiş
              </button>
            </form>

            <div className="mt-5 flex flex-wrap items-center gap-3">
              <button type="button" onClick={() => void save('fields')} disabled={!dirty('fields') || busy !== null} className={saveBtn}>Saqlaş</button>
              <button type="button" onClick={() => void save('reset')} disabled={busy !== null || (isDefault && !dirty('fields') && !dirty('sources'))}
                title="Maydonlar va manbalar standartga qaytadi; lidlardagi yozuvlar öçmaydi" className={ghostBtn}>
                Standartga qaytariş
              </button>
              {status('fields')}
            </div>
          </>
        )}
      </section>

      {cfg && (
        <section aria-labelledby="crm-lead-sources" className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6">
          <h2 id="crm-lead-sources" className="text-lg font-bold tracking-tight text-slate-900">Manbalar</h2>
          <p className="mt-1 text-sm text-slate-600">Lid qölda qöşilganda “Qayerdan keldi” röyxati. Öçirilgan manba eski lidlarda yozilganiça qoladi.</p>

          <ol className="mt-5 space-y-2">
            {cfg.sources.map((s, i) => (
              <li key={i} className="flex items-center gap-2 max-w-xl">
                <button type="button" onClick={() => setSources((l) => moveIn(l, i, i - 1))} disabled={i === 0} aria-label={`${s}: yuqoriga suriş`} className={iconBtn}>
                  <ArrowUp className="w-4 h-4" aria-hidden="true" />
                </button>
                <button type="button" onClick={() => setSources((l) => moveIn(l, i, i + 1))} disabled={i === cfg.sources.length - 1} aria-label={`${s}: pastga suriş`} className={iconBtn}>
                  <ArrowDown className="w-4 h-4" aria-hidden="true" />
                </button>
                <input value={s} onChange={(e) => setSources((l) => l.map((x, j) => (j === i ? e.target.value : x)))} maxLength={60} aria-label={`${i + 1}-manba`} className={input} />
                <button type="button" onClick={() => setSources((l) => l.filter((_, j) => j !== i))} disabled={cfg.sources.length <= 1}
                  aria-label={`${s}: öçiriş`} title="Röyxatdan olib taşlaş" className={iconBtn}>
                  <Trash2 className="w-4 h-4" aria-hidden="true" />
                </button>
              </li>
            ))}
          </ol>

          <form className="mt-4 flex max-w-xl gap-2" onSubmit={(e) => { e.preventDefault(); addSource() }}>
            <input value={newSource} onChange={(e) => setNewSource(e.target.value)} maxLength={60} disabled={sourcesFull}
              placeholder={sourcesFull ? `Köpi bilan ${MAX_LEAD_SOURCES} ta manba` : 'Yangi manba, masalan: Körgazma'}
              aria-label="Yangi manba" className={input} />
            <button type="submit" disabled={!newSource.trim() || sourcesFull} className={addBtn}>
              <Plus className="w-4 h-4" aria-hidden="true" /> Manba qöşiş
            </button>
          </form>

          <div className="mt-5 max-w-xl text-sm text-slate-700">
            <p className="font-medium text-slate-900">Instagram'dan kelgan lidlar manbasi</p>
            <p className="text-slate-500">Instagram ko'prigi manba yubormasa, lidga şu yoziladi; «Instagram natijasi» hisoboti şu manbani sanaydi.</p>
            <SelectMenu value={cfg.igSource} ariaLabel="Instagram'dan kelgan lidlar manbasi" className="mt-2 h-11 w-full text-[length:calc(15*var(--px))]"
              options={Array.from(new Set([cfg.igSource, ...cfg.sources.filter((s) => s.trim())])).map((s) => ({ value: s, label: s }))}
              onChange={(v) => { setCfg((c) => (c ? { ...c, igSource: v } : c)); setMsg((m) => ({ ...m, sources: null })) }} />
          </div>

          <div className="mt-5 flex flex-wrap items-center gap-3">
            <button type="button" onClick={() => void save('sources')} disabled={!dirty('sources') || busy !== null} className={saveBtn}>Saqlaş</button>
            {status('sources')}
          </div>
        </section>
      )}
    </>
  )
}
