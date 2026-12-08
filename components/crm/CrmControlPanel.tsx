'use client'

// Sozlamalar → CRM nazorati (faqat admin; docs/REJA-CRM-nazorat.md, 3-bosqiç).
// Jarima: sinov rejimi, har majburiyat uçun bir kunlik summa, çegaralar. Ish vaqti va muddatlar — kodda (körsatiladi).
// Xodim ishda emas (ta'til, kasal): lid taqsimlanmaydi, eslatma adminga boradi, jarima yozilmaydi.

import { useCallback, useEffect, useState } from 'react'
import { Check, Loader2, Plus, Save, Trash2 } from 'lucide-react'
import { DateInput } from '@/components/ui/date-input'
import { SelectMenu } from '@/components/ui/select-menu'
import { CRM_WORK, obligationKindLabels, type ObligationKind } from '@/lib/crm/obligations'
import { formatNumber } from '@/lib/utils/format'
import { cn } from '@/lib/utils'

type Penalties = {
  test_mode: boolean; notify_manager: boolean; amounts: Record<ObligationKind, number>
  max_days: number; daily_cap: number; monthly_cap: number
}
type DayOff = { id: number; employee_id: string; from_date: string; to_date: string; note: string | null; employee: { full_name: string } | null }
type Manager = { id: string; full_name: string; role: string }

const BLOCK = 'rounded-xl border border-slate-200 bg-white overflow-hidden'
const HEAD = 'px-6 py-4 bg-slate-50/80 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3'
const INPUT = 'h-9 px-3 rounded-lg border border-slate-200 bg-white text-sm text-slate-900 tabular-nums outline-none'
const BTN = 'h-9 px-3.5 rounded-lg bg-slate-900 hover:bg-slate-700 text-white text-sm font-medium inline-flex items-center gap-1.5 disabled:opacity-50'
const DAYS = ['Yak', 'Du', 'Se', 'Ço', 'Pa', 'Ju', 'Şa']
const fmtDate = (d: string) => d.split('-').reverse().join('.')
const today = () => new Date(Date.now() + 5 * 3600_000).toISOString().slice(0, 10)

/** Summa maydoni: "20 000" körinişida, faqat raqam */
function MoneyInput({ value, onChange, label }: { value: number; onChange: (n: number) => void; label: string }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <input value={formatNumber(value)} inputMode="numeric" aria-label={label}
        onChange={(e) => onChange(Number(e.target.value.replace(/\D/g, '')) || 0)} className={cn(INPUT, 'w-32 text-right')} />
      <span className="text-sm text-slate-500">söm</span>
    </span>
  )
}

export function CrmControlPanel() {
  const [p, setP] = useState<Penalties | null>(null)
  const [daysOff, setDaysOff] = useState<DayOff[]>([])
  const [managers, setManagers] = useState<Manager[]>([])
  const [loadErr, setLoadErr] = useState('')
  const [dirty, setDirty] = useState(false)
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)
  const [err, setErr] = useState('')
  const [off, setOff] = useState({ employeeId: '', from: today(), to: today(), note: '' })
  const [offBusy, setOffBusy] = useState(false)
  const [offErr, setOffErr] = useState('')

  const load = useCallback(async () => {
    setLoadErr('')
    try {
      const r = await fetch('/api/crm/settings', { cache: 'no-store' })
      const j = await r.json()
      if (!r.ok) throw new Error(j?.error || `HTTP ${r.status}`)
      setP(j.penalties); setDaysOff(j.daysOff || []); setManagers(j.managers || []); setDirty(false)
      if (j.daysOffError) setLoadErr(`Ta'til jadvali: ${j.daysOffError}`)
    } catch (e: any) {
      setLoadErr(e?.message || 'Yuklanmadi')
    }
  }, [])
  useEffect(() => { void load() }, [load])

  const edit = (patch: Partial<Penalties>) => { setP((x) => (x ? { ...x, ...patch } : x)); setDirty(true); setSaved(false) }
  async function post(body: Record<string, unknown>) {
    const r = await fetch('/api/crm/settings', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
    const j = await r.json().catch(() => ({}))
    return r.ok ? null : (j?.error || `Xato (${r.status})`)
  }
  async function save() {
    if (!p) return
    setSaving(true); setErr('')
    const e = await post({ action: 'save_penalties', value: p })
    setSaving(false)
    if (e) { setErr(e); return }
    setDirty(false); setSaved(true)
  }
  async function addOff() {
    setOffBusy(true); setOffErr('')
    const e = await post({ action: 'add_day_off', ...off })
    setOffBusy(false)
    if (e) { setOffErr(e); return }
    setOff((o) => ({ ...o, note: '' }))
    void load()
  }
  async function delOff(id: number) {
    const e = await post({ action: 'delete_day_off', id })
    if (e) { setOffErr(e); return }
    void load()
  }

  if (!p) {
    return loadErr
      ? <p role="alert" className="text-sm text-rose-700">CRM nazorati yuklanmadi: {loadErr}</p>
      : <div className="py-10 flex justify-center text-slate-400"><Loader2 className="w-5 h-5 animate-spin" aria-label="Yuklanmoqda" /></div>
  }
  const workDays = CRM_WORK.days.map((d) => DAYS[d]).join(', ')

  return (
    <div className="space-y-6 max-w-4xl">
      {/* Jarima */}
      <section className={BLOCK}>
        <div className={HEAD}>
          <div>
            <h2 className="text-base font-semibold text-slate-900">Jarima</h2>
            <p className="mt-0.5 text-sm text-slate-500">Eslatmadan keyin ham majburiyat bajarilmasa — har ish kuni uçun. Lid tarixiga «Qoidabuzarlik» bo'lib yoziladi.</p>
          </div>
          <button type="button" onClick={() => void save()} disabled={!dirty || saving} className={BTN}>
            {saving ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" /> : saved ? <Check className="w-4 h-4" aria-hidden="true" /> : <Save className="w-4 h-4" aria-hidden="true" />}
            {saved && !dirty ? 'Saqlandi' : 'Saqlaş'}
          </button>
        </div>
        <div className="p-6 space-y-5">
          <label className={cn('flex items-start gap-3 rounded-lg border p-3.5 cursor-pointer', p.test_mode ? 'border-amber-200 bg-amber-50' : 'border-rose-200 bg-rose-50')}>
            <input type="checkbox" checked={p.test_mode} onChange={(e) => edit({ test_mode: e.target.checked })} className="mt-0.5 accent-slate-900" />
            <span className="text-sm">
              <span className="font-semibold text-slate-900">Sinov rejimi</span>
              <span className="block text-slate-600">
                {p.test_mode
                  ? "Jarimalar yoziladi va körsatiladi, lekin «sinov — ushlanmaydi» belgisi bilan. Qoidalarni 2 hafta haqiqiy ma'lumotda tekşirib, keyin öçiring."
                  : 'Sinov öçiq: yangi jarimalar haqiqiy deb yoziladi. Tizim pulni özi ushlamaydi — oy oxirida hisobot bo\'yiça.'}
              </span>
            </span>
          </label>
          <label className="flex items-center gap-3 text-sm text-slate-700 cursor-pointer">
            <input type="checkbox" checked={p.notify_manager} onChange={(e) => edit({ notify_manager: e.target.checked })} className="accent-slate-900" />
            Menejerga jarima haqida bildirişnoma yuboriş
          </label>

          <div>
            <p className="text-sm font-medium text-slate-800 mb-2">Bir kunlik summa</p>
            <div className="divide-y divide-slate-100 rounded-lg border border-slate-200">
              {(Object.keys(obligationKindLabels()) as ObligationKind[]).map((k) => (
                <div key={k} className="flex flex-wrap items-center justify-between gap-3 px-3.5 py-2.5">
                  <span className="text-sm text-slate-700">{obligationKindLabels()[k]}</span>
                  <MoneyInput value={p.amounts[k] ?? 0} label={obligationKindLabels()[k]} onChange={(n) => edit({ amounts: { ...p.amounts, [k]: n } })} />
                </div>
              ))}
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <label className="block text-sm text-slate-700">Bitta majburiyat bo'yiça, ko'pi bilan
              <span className="mt-1 flex items-center gap-1.5">
                <input value={p.max_days} inputMode="numeric" onChange={(e) => edit({ max_days: Math.max(1, Number(e.target.value.replace(/\D/g, '')) || 1) })} className={cn(INPUT, 'w-20 text-right')} />
                <span className="text-slate-500">kun</span>
              </span>
            </label>
            <div className="text-sm text-slate-700">Bir kunda, ko'pi bilan
              <div className="mt-1"><MoneyInput value={p.daily_cap} label="Kunlik çegara" onChange={(n) => edit({ daily_cap: n })} /></div>
            </div>
            <div className="text-sm text-slate-700">Bir oyda, ko'pi bilan
              <div className="mt-1"><MoneyInput value={p.monthly_cap} label="Oylik çegara" onChange={(n) => edit({ monthly_cap: n })} /></div>
            </div>
          </div>
          {err && <p role="alert" className="text-sm font-medium text-rose-600">{err}</p>}
          <p className="rounded-lg border border-slate-200 bg-slate-50/60 p-3.5 text-xs leading-relaxed text-slate-600">
            Ish vaqti: {workDays}, {CRM_WORK.startHour}:00–{CRM_WORK.endHour}:00 (Toshkent). Muddatlar kunlik summalar yonida.
            Çegara 0 — çeklovsiz. Jarima faqat mas'ul menejerga, faqat şu majburiyat bo'yiça eslatma yuborilgandan keyin va menejer ishda bo'lgan kuni yoziladi.
            Ish vaqti va muddatlarni özgartiriş — dasturçi orqali. Ichki tartib qoidalariga jarima bandi kiritilişi kerak (HR/yurist).
          </p>
        </div>
      </section>

      {/* Ishda emas */}
      <section className={BLOCK}>
        <div className={HEAD}>
          <div>
            <h2 className="text-base font-semibold text-slate-900">Ishda emas (ta'til, kasal)</h2>
            <p className="mt-0.5 text-sm text-slate-500">Şu kunlarda xodimga yangi lid tuşmaydi, eslatmalar adminga boradi, jarima yozilmaydi.</p>
          </div>
        </div>
        <div className="p-6 space-y-4">
          <div className="flex flex-wrap items-end gap-2">
            <div>
              <span className="block text-xs text-slate-500 mb-1">Xodim</span>
              <SelectMenu value={off.employeeId} onChange={(v) => setOff((o) => ({ ...o, employeeId: v }))} ariaLabel="Xodim" className="h-9 min-w-[200px]"
                options={[{ value: '', label: 'Tanlang' }, ...managers.map((m) => ({ value: m.id, label: m.full_name }))]} />
            </div>
            <div>
              <span className="block text-xs text-slate-500 mb-1">Dan</span>
              <DateInput value={off.from} onChange={(v) => setOff((o) => ({ ...o, from: v, to: o.to < v ? v : o.to }))} aria-label="Boşlaniş sanasi" className={cn(INPUT, 'w-40')} />
            </div>
            <div>
              <span className="block text-xs text-slate-500 mb-1">Gaça</span>
              <DateInput value={off.to} min={off.from} onChange={(v) => setOff((o) => ({ ...o, to: v }))} aria-label="Tugaş sanasi" className={cn(INPUT, 'w-40')} />
            </div>
            <label className="flex-1 min-w-[160px]">
              <span className="block text-xs text-slate-500 mb-1">Izoh</span>
              <input value={off.note} onChange={(e) => setOff((o) => ({ ...o, note: e.target.value }))} placeholder="Ta'til, kasal…" className={cn(INPUT, 'w-full')} />
            </label>
            <button type="button" onClick={() => void addOff()} disabled={!off.employeeId || offBusy} className={BTN}>
              {offBusy ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" /> : <Plus className="w-4 h-4" aria-hidden="true" />}Qöşiş
            </button>
          </div>
          {offErr && <p role="alert" className="text-sm font-medium text-rose-600">{offErr}</p>}
          {loadErr && <p role="alert" className="text-sm text-rose-700">{loadErr}</p>}
          {daysOff.length === 0 ? (
            <p className="text-sm text-slate-400">Oxirgi 30 kunda va oldinda yozuv yöq</p>
          ) : (
            <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200">
              {daysOff.map((d) => (
                <li key={d.id} className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-sm">
                  <span className="min-w-0">
                    <span className="font-medium text-slate-900">{d.employee?.full_name || '—'}</span>
                    <span className="text-slate-600 tabular-nums"> · {fmtDate(d.from_date)}{d.to_date !== d.from_date ? ` – ${fmtDate(d.to_date)}` : ''}</span>
                    {d.note && <span className="text-slate-500"> · {d.note}</span>}
                  </span>
                  <button type="button" onClick={() => void delOff(d.id)} aria-label="Öçiriş" title="Öçiriş"
                    className="h-8 w-8 shrink-0 inline-flex items-center justify-center rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50">
                    <Trash2 className="w-4 h-4" aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>
    </div>
  )
}
