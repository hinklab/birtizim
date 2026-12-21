'use client'

// Sozlamalar → CRM nazorati (faqat admin; docs/REJA-CRM-nazorat.md, 3-bosqiç).
// Ish vaqti (kompaniya özi tanlaydi): lid muddatlari, eslatmalar, jarimalar va Instagram hisoboti shunga qarab hisoblanadi.
// Jarima: sinov rejimi, har majburiyat uçun bir kunlik summa, çegaralar. Muddatlar — kodda (körsatiladi).
// Xodim ishda emas (ta'til, kasal): lid taqsimlanmaydi, eslatma adminga boradi, jarima yozilmaydi.

import { useCallback, useEffect, useState } from 'react'
import { Check, Loader2, Plus, Save, Trash2 } from 'lucide-react'
import { DateInput } from '@/components/ui/date-input'
import { SelectMenu } from '@/components/ui/select-menu'
import { DEFAULT_CRM_WORK, obligationKindLabels, setCrmWork, type CrmWork, type ObligationKind } from '@/lib/crm/obligations'
import { formatNumber } from '@/lib/utils/format'
import { cn } from '@/lib/utils'

type Penalties = {
  enabled: boolean; test_mode: boolean; notify_manager: boolean; amounts: Record<ObligationKind, number>
  max_days: number; daily_cap: number; monthly_cap: number
}
type DayOff = { id: number; employee_id: string; from_date: string; to_date: string; note: string | null; employee: { full_name: string } | null }
type Manager = { id: string; full_name: string; role: string }

const BLOCK = 'rounded-xl border border-slate-200 bg-white overflow-hidden'
const HEAD = 'px-5 py-3 bg-slate-50/80 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3'
const INPUT = 'h-9 px-3 rounded-lg border border-slate-200 bg-white text-sm text-slate-900 tabular-nums outline-none'
const BTN = 'h-9 px-3.5 rounded-lg bg-slate-900 hover:bg-slate-700 text-white text-sm font-medium inline-flex items-center gap-1.5 disabled:opacity-50'
const DAYS = ['Yak', 'Du', 'Se', 'Ço', 'Pa', 'Ju', 'Şa']
/** Haftani duşanbadan körsatiş tartibi */
const WEEK = [1, 2, 3, 4, 5, 6, 0]
const HOURS = Array.from({ length: 25 }, (_, h) => h)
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
  const [work, setWork] = useState<CrmWork>(DEFAULT_CRM_WORK)
  const [workDirty, setWorkDirty] = useState(false)
  const [workBusy, setWorkBusy] = useState(false)
  const [workSaved, setWorkSaved] = useState(false)
  const [workErr, setWorkErr] = useState('')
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
      if (j.work) { setWork(j.work); setCrmWork(j.work); setWorkDirty(false) }
      if (j.daysOffError) setLoadErr(`Ta'til jadvali: ${j.daysOffError}`)
    } catch (e: any) {
      setLoadErr(e?.message || 'Yuklanmadi')
    }
  }, [])
  useEffect(() => { void load() }, [load])
  // «Qoidalar» havolasi (Analitika, Nazorat): /settings?tab=crm#jarima — bölimga olib boriladi va u 3 marta yonib-öçadi (2026-12-14)
  const loaded = Boolean(p)
  useEffect(() => {
    if (!loaded) return
    const id = window.location.hash.slice(1)
    if (!id || !document.getElementById(id)) return
    // Yuqoridagi bölimlar (bosqiçlar, shakllar) keyinroq yuklanib sahifani suradi — bölim joyi tinçiguniça kutiladi.
    // Jonli saytda ma'lumot sekinroq keladi: aylantirilgandan keyin ham 4 soniya kuzatiladi — joy surilsa, tuzatiladi
    // (foydalanuvçi özi aylantirsa — tegilmaydi).
    let last = -1, same = 0, tries = 0
    let flashT: ReturnType<typeof setTimeout> | undefined
    let watch: ReturnType<typeof setInterval> | undefined
    let userMoved = false
    const stop = () => { userMoved = true }
    const gapPx = () => (window.matchMedia('(min-width: 1024px)').matches ? 40 : 76)
    const iv = setInterval(() => {
      const el = document.getElementById(id)
      if (!el) { clearInterval(iv); return }
      const top = Math.round(el.getBoundingClientRect().top + window.scrollY)
      same = top === last ? same + 1 : 0
      last = top
      if (same < 2 && ++tries < 24) return
      clearInterval(iv)
      // Bölim ekran tepasiga yaqin keladi: kompyuterda 40 px, telefonda yuqori panel (64 px) ostida
      window.scrollTo({ top: Math.max(0, el.getBoundingClientRect().top + window.scrollY - gapPx()), behavior: 'smooth' })
      window.addEventListener('wheel', stop, { passive: true })
      window.addEventListener('touchmove', stop, { passive: true })
      window.addEventListener('keydown', stop)
      const until = Date.now() + 4000
      watch = setInterval(() => {
        if (userMoved || Date.now() > until) { clearInterval(watch); return }
        const off = el.getBoundingClientRect().top - gapPx()
        if (Math.abs(off) > 6) window.scrollTo({ top: Math.max(0, window.scrollY + off) })
      }, 400)
      flashT = setTimeout(() => {
        el.classList.remove('flash-3'); void el.offsetWidth; el.classList.add('flash-3')
        flashT = setTimeout(() => el.classList.remove('flash-3'), 2600)
      }, 600)
    }, 250)
    return () => {
      clearInterval(iv); if (watch) clearInterval(watch); if (flashT) clearTimeout(flashT)
      window.removeEventListener('wheel', stop); window.removeEventListener('touchmove', stop); window.removeEventListener('keydown', stop)
    }
  }, [loaded])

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
  const editWork = (patch: Partial<CrmWork>) => { setWork((w) => ({ ...w, ...patch })); setWorkDirty(true); setWorkSaved(false); setWorkErr('') }
  const toggleDay = (d: number) => editWork({ days: work.days.includes(d) ? work.days.filter((x) => x !== d) : [...work.days, d].sort((a, b) => a - b) })
  async function saveWork() {
    setWorkBusy(true); setWorkErr('')
    const e = await post({ action: 'save_work', value: work })
    setWorkBusy(false)
    if (e) { setWorkErr(e); return }
    setCrmWork(work); setWorkDirty(false); setWorkSaved(true)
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
  const hourSelect = (value: number, onChange: (h: number) => void, label: string, from: number, to: number) => (
    <SelectMenu value={String(value)} ariaLabel={label} className="h-9 w-24 text-sm" onChange={(v) => onChange(Number(v))}
      options={HOURS.filter((h) => h >= from && h <= to).map((h) => ({ value: String(h), label: `${String(h).padStart(2, '0')}:00` }))} />
  )

  return (
    <div className="space-y-4">
      {/* Ish vaqti */}
      <section id="ish-vaqti" className={cn(BLOCK, 'scroll-mt-20 lg:scroll-mt-10')}>
        <div className={HEAD}>
          <div>
            <h2 className="text-base font-semibold text-slate-900">Ish vaqti</h2>
            <p className="mt-0.5 text-sm text-slate-500">Lid muddatlari, eslatmalar, jarimalar va Instagram hisobotidagi «ish vaqtidan taşqari» şunga qarab hisoblanadi (Toshkent vaqti).</p>
          </div>
          <button type="button" onClick={() => void saveWork()} disabled={!workDirty || workBusy || !work.days.length} className={BTN}>
            {workBusy ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" /> : workSaved ? <Check className="w-4 h-4" aria-hidden="true" /> : <Save className="w-4 h-4" aria-hidden="true" />}
            {workSaved && !workDirty ? 'Saqlandi' : 'Saqlaş'}
          </button>
        </div>
        <div className="p-6 space-y-4">
          <div role="group" aria-label="Ish kunlari" className="flex flex-wrap gap-1.5">
            {WEEK.map((d) => (
              <button key={d} type="button" aria-pressed={work.days.includes(d)} onClick={() => toggleDay(d)}
                className={cn('h-9 w-12 rounded-lg border text-sm font-medium transition-colors',
                  work.days.includes(d) ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-200 bg-white text-slate-600 hover:text-slate-900')}>
                {DAYS[d]}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-2 text-sm text-slate-700">
            {hourSelect(work.startHour, (h) => editWork({ startHour: h }), 'Ish boşlanişi', 0, work.endHour - 1)}
            <span className="text-slate-400">—</span>
            {hourSelect(work.endHour, (h) => editWork({ endHour: h }), 'Ish tugaşi', work.startHour + 1, 24)}
          </div>
          {!work.days.length && <p className="text-sm text-rose-600">Kamida bitta ish kunini tanlang</p>}
          {workErr && <p role="alert" className="text-sm font-medium text-rose-600">{workErr}</p>}
        </div>
      </section>

      {/* Jarima */}
      <section id="jarima" className={cn(BLOCK, 'scroll-mt-20 lg:scroll-mt-10')}>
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
          <label className="flex items-start gap-3 rounded-lg border border-slate-200 p-3.5 cursor-pointer">
            <input type="checkbox" checked={p.enabled} onChange={(e) => edit({ enabled: e.target.checked })} className="mt-0.5 accent-slate-900" />
            <span className="text-sm">
              <span className="font-semibold text-slate-900">Jarima yoqilgan</span>
              <span className="block text-slate-600">{p.enabled ? 'Majburiyat bajarilmasa — jarima yoziladi.' : "Jarima yozilmaydi. Eslatmalar va muddatlar ishlayveradi."}</span>
            </span>
          </label>
          <label className={cn('flex items-start gap-3 rounded-lg border p-3.5 cursor-pointer', !p.enabled && 'hidden', p.test_mode ? 'border-amber-200 bg-amber-50' : 'border-rose-200 bg-rose-50')}>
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
            Muddatlar kunlik summalar yonida, ish vaqti bo'yiça sanaladi.
            Çegara 0 — çeklovsiz. Jarima faqat mas'ul menejerga, faqat şu majburiyat bo'yiça eslatma yuborilgandan keyin va menejer ishda bo'lgan kuni yoziladi.
            Muddatlarni özgartiriş — dasturçi orqali. Ichki tartib qoidalariga jarima bandi kiritilişi kerak (HR/yurist).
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
              <SelectMenu value={off.employeeId} onChange={(v) => setOff((o) => ({ ...o, employeeId: v }))} ariaLabel="Xodim" className="h-9 min-w-[calc(200*var(--px))]"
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
            <label className="flex-1 min-w-[calc(160*var(--px))]">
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
