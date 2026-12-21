'use client'

// CRM nazorati sahifasi (/leads/nazorat; docs/REJA-CRM-nazorat.md, 4-bosqiç).
// Admin: oy bo'yiça menejerlar jadvali (oçiq/kechikkan majburiyat, eslatmalar, qoidabuzarlik, jarima, javob tezligi) va
// jarimalar ro'yxati — sabab bilan bekor qiliş / qaytariş. Menejer: öz natijasi va jarimalari, e'tiroz yoziş.

import { useCallback, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { ArrowLeft, ChevronLeft, ChevronRight, Loader2, RefreshCw, Settings } from 'lucide-react'
import { formatNumber } from '@/lib/utils/format'
import { cn } from '@/lib/utils'

export type ControlRow = {
  employee_id: string; name: string; open: number; overdue: number; reminders: number; escalations: number
  violations: number; amount: number; test_amount: number; cancelled: number; leads: number; reply_median_min: number | null
}
export type Penalty = {
  id: number; lead_id: string | null; employee_id: string; kind: string; label: string | null; lead_title: string | null
  due: string; day: string; day_no: number; amount: number; test: boolean; status: 'active' | 'cancelled'
  cancel_reason: string | null; cancelled_at: string | null; appeal: string | null
  employee: { full_name: string } | null; canceller: { full_name: string } | null
}

const MONTHS = ['Yanvar', 'Fevral', 'Mart', 'Aprel', 'May', 'Iyun', 'Iyul', 'Avgust', 'Sentabr', 'Oktabr', 'Noyabr', 'Dekabr']
const thisMonth = () => new Date(Date.now() + 5 * 3600_000).toISOString().slice(0, 7)
const shiftMonth = (m: string, d: number) => {
  const [y, mo] = m.split('-').map(Number)
  const t = new Date(Date.UTC(y, mo - 1 + d, 1))
  return t.toISOString().slice(0, 7)
}
const monthLabel = (m: string) => `${MONTHS[Number(m.slice(5)) - 1]} ${m.slice(0, 4)}`
const fmtDay = (d: string) => d.split('-').reverse().join('.')
const som = (n: number) => `${formatNumber(n)} söm`
function minutesText(m: number | null) {
  if (m === null) return '—'
  if (m < 60) return `${m} daq.`
  const h = Math.floor(m / 60)
  if (h < 24) return m % 60 ? `${h} s ${m % 60} daq.` : `${h} soat`
  return `${Math.round(h / 24)} kun`
}
const BLOCK = 'rounded-xl border border-slate-200 bg-white overflow-hidden'
const INPUT = 'h-9 px-3 rounded-lg border border-slate-200 bg-white text-sm text-slate-900 outline-none'
const BTN_SM = 'h-8 px-2.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 disabled:opacity-50'

async function post(body: Record<string, unknown>) {
  try {
    const r = await fetch('/api/crm/control', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
    const j = await r.json().catch(() => ({}))
    return r.ok ? null : (j?.error || `Xato (${r.status})`)
  } catch (e: any) { return e?.message || 'Tarmoq xatosi' }
}

export function ControlReport() {
  const [month, setMonth] = useState(thisMonth)
  const [data, setData] = useState<{ rows: ControlRow[]; penalties: Penalty[]; me: { id: string | null; all: boolean } } | null>(null)
  const [err, setErr] = useState('')
  const [loading, setLoading] = useState(false)
  const [fEmp, setFEmp] = useState('')
  // Telegram'i ulangan xodimlar (5-bosqiç) — jadvalda belgi
  const [tgLinked, setTgLinked] = useState<Set<string>>(new Set())

  const load = useCallback(async () => {
    setLoading(true); setErr('')
    try {
      const r = await fetch(`/api/crm/control?month=${month}`, { cache: 'no-store' })
      const j = await r.json()
      if (!r.ok) throw new Error(j?.error || `HTTP ${r.status}`)
      setData(j)
    } catch (e: any) {
      setErr(e?.message || 'Yuklanmadi')
    } finally {
      setLoading(false)
    }
  }, [month])
  useEffect(() => { void load() }, [load])

  const all = Boolean(data?.me.all)
  const current = month === thisMonth()
  const pens = useMemo(() => (data?.penalties || []).filter((p) => !fEmp || p.employee_id === fEmp), [data, fEmp])
  const totals = useMemo(() => (data?.rows || []).reduce((t, r) => ({
    overdue: t.overdue + r.overdue, violations: t.violations + r.violations, amount: t.amount + r.amount, test: t.test + r.test_amount,
  }), { overdue: 0, violations: 0, amount: 0, test: 0 }), [data])

  return (
    <div className="p-4 sm:p-6 space-y-4 w-full">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <Link href="/leads" className="inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-900"><ArrowLeft className="w-4 h-4" aria-hidden="true" />Lidlar</Link>
          <h1 className="mt-2 text-3xl font-bold tracking-tight text-slate-900">{all ? 'Nazorat' : 'Mening natijam'}</h1>
          <p className="mt-1 text-[length:calc(15*var(--px))] text-slate-600">
            {all ? 'Menejerlar majburiyatlari, eslatmalar, qoidabuzarliklar va jarimalar' : "Majburiyatlarim, eslatmalar va jarimalarim"}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <div className="flex items-center rounded-xl border border-slate-200 bg-white">
            <button type="button" onClick={() => setMonth((m) => shiftMonth(m, -1))} aria-label="Oldingi oy" className="h-10 w-10 inline-flex items-center justify-center text-slate-600 hover:text-slate-900"><ChevronLeft className="w-4 h-4" /></button>
            <span className="px-2 text-sm font-medium text-slate-900 tabular-nums min-w-[calc(104*var(--px))] sm:min-w-[calc(120*var(--px))] text-center">{monthLabel(month)}</span>
            <button type="button" onClick={() => setMonth((m) => shiftMonth(m, 1))} disabled={current} aria-label="Keyingi oy" className="h-10 w-10 inline-flex items-center justify-center text-slate-600 hover:text-slate-900 disabled:opacity-30"><ChevronRight className="w-4 h-4" /></button>
          </div>
          <button type="button" onClick={() => void load()} aria-label="Yangilaş" title="Yangilaş" className="h-10 w-10 rounded-xl border border-slate-200 bg-white inline-flex items-center justify-center text-slate-600 hover:text-slate-900">
            {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <RefreshCw className="w-4 h-4" />}
          </button>
          {all && (
            <Link href="/settings?tab=crm#jarima" className="h-10 px-3.5 max-sm:w-10 max-sm:px-0 justify-center rounded-xl border border-slate-200 bg-white text-sm font-medium text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1.5" title="Qoidalar">
              <Settings className="w-4 h-4" aria-hidden="true" /><span className="max-sm:sr-only">Qoidalar</span>
            </Link>
          )}
        </div>
      </div>

      {err && <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-700">Yuklanmadi: {err}</p>}

      <TelegramCard onLinked={setTgLinked} />

      {data === null ? (
        <div className="py-16 flex justify-center text-slate-400"><Loader2 className="w-5 h-5 animate-spin" aria-label="Yuklanmoqda" /></div>
      ) : (
        <>
          {/* Qisqaça */}
          <div className="grid gap-3 grid-cols-2 lg:grid-cols-4">
            <Stat label={current ? 'Hozir kechikkan majburiyat' : 'Hozir kechikkan (joriy holat)'} value={String(totals.overdue)} tone={totals.overdue ? 'rose' : 'slate'} />
            <Stat label="Qoidabuzarlik kunlari" value={String(totals.violations)} tone={totals.violations ? 'amber' : 'slate'} />
            <Stat label="Jarima (haqiqiy)" value={som(totals.amount)} tone={totals.amount ? 'rose' : 'slate'} />
            <Stat label="Jarima (sinov — ushlanmaydi)" value={som(totals.test)} tone="slate" />
          </div>

          {/* Keng ekranda: menejerlar çapda, jarimalar öngda */}
          <div className="grid gap-4 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] items-start">
          {/* Menejerlar */}
          <section className={BLOCK}>
            <div className="px-5 py-3.5 border-b border-slate-100"><h2 className="text-lg font-bold tracking-tight text-slate-900">{all ? 'Menejerlar' : 'Mening körsatkiçlarim'}</h2></div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-slate-50/80 text-xs text-slate-500">
                  <tr>
                    <th className="text-left font-medium px-5 py-2.5">Menejer</th>
                    <th className="text-right font-medium px-3 py-2.5" title="Hozir oçiq majburiyatlar (kechikkani)">Majburiyat</th>
                    <th className="text-right font-medium px-3 py-2.5" title="Oy davomida: eslatma / adminga ötgan kechikiş">Eslatma</th>
                    <th className="text-right font-medium px-3 py-2.5">Qoidabuzarlik</th>
                    <th className="text-right font-medium px-3 py-2.5">Jarima</th>
                    <th className="text-right font-medium px-3 py-2.5" title="Şu oyda tuşgan lidlar va birinçi natijagaça vaqt (mediana)">Lidlar · javob</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.rows.length === 0 && <tr><td colSpan={6} className="px-5 py-6 text-center text-slate-400">Ma'lumot yöq</td></tr>}
                  {data.rows.map((r) => (
                    <tr key={r.employee_id} className={cn(all && 'cursor-pointer hover:bg-slate-50', fEmp === r.employee_id && 'bg-slate-50')}
                      onClick={all ? () => setFEmp((v) => (v === r.employee_id ? '' : r.employee_id)) : undefined}>
                      <td className="px-5 py-3 font-medium text-slate-900">
                        {r.name}
                        <span className={cn('ml-2 text-2xs font-medium', tgLinked.has(r.employee_id) ? 'text-sky-600' : 'text-slate-300')}
                          title={tgLinked.has(r.employee_id) ? 'Telegram ulangan — xabarlar telefonga ham boradi' : 'Telegram ulanmagan'}>TG</span>
                      </td>
                      <td className="px-3 py-3 text-right tabular-nums">
                        {r.open}{r.overdue > 0 && <span className="ml-1.5 rounded-md bg-rose-100 px-1.5 py-0.5 text-xs font-semibold text-rose-700">{r.overdue} kechikkan</span>}
                      </td>
                      <td className="px-3 py-3 text-right tabular-nums text-slate-700">{r.reminders}{r.escalations > 0 && <span className="text-rose-600"> / {r.escalations}</span>}</td>
                      <td className="px-3 py-3 text-right tabular-nums text-slate-700">{r.violations}{r.cancelled > 0 && <span className="text-slate-400"> (+{r.cancelled} bekor)</span>}</td>
                      <td className="px-3 py-3 text-right tabular-nums">
                        {r.amount > 0 && <span className="font-semibold text-rose-700">{som(r.amount)}</span>}
                        {r.test_amount > 0 && <span className="block text-xs text-slate-500">sinov: {som(r.test_amount)}</span>}
                        {!r.amount && !r.test_amount && <span className="text-slate-400">—</span>}
                      </td>
                      <td className="px-3 py-3 text-right tabular-nums text-slate-700">{r.leads} · {minutesText(r.reply_median_min)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {all && <p className="px-5 py-2 border-t border-slate-100 text-xs text-slate-400">Qatorni bosing — pastdagi jarimalar şu menejer bo'yiça süziladi. Eslatma: menejerga / adminga ötgan.</p>}
          </section>

          {/* Jarimalar */}
          <section className={BLOCK}>
            <div className="px-5 py-3.5 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-lg font-bold tracking-tight text-slate-900">
                {all ? 'Jarimalar' : 'Mening jarimalarim'} <span className="font-normal text-slate-500 tabular-nums">· {pens.length}</span>
              </h2>
              {fEmp && <button type="button" onClick={() => setFEmp('')} className="text-sm text-slate-500 hover:text-slate-900">Hammasini körsatiş</button>}
            </div>
            {pens.length === 0 ? (
              <p className="px-5 py-8 text-center text-sm text-slate-400">{monthLabel(month)} uçun jarima yöq</p>
            ) : (
              <ul className="divide-y divide-slate-100 xl:max-h-[calc(100vh-22rem)] xl:overflow-y-auto">
                {pens.map((p) => <PenaltyItem key={p.id} p={p} admin={all} mine={p.employee_id === data.me.id} onChanged={() => void load()} />)}
              </ul>
            )}
          </section>
          </div>
        </>
      )}
    </div>
  )
}

/**
 * Telegram'ni ulaş (5-bosqiç): CRM xabarlari (yangi lid, mijoz yozdi, eslatma, kechikiş, jarima) @BFxabarchi_bot orqali
 * telefonga ham keladi. "Ulaş" — bot havolasi yangi oynada (bir martalik, 30 daqiqa), "Start" bosilgaç ulanadi
 */
export function TelegramCard({ onLinked }: { onLinked?: (s: Set<string>) => void }) {
  const [me, setMe] = useState<{ tg_username: string | null; tg_name: string | null; linked_at: string } | null | undefined>(undefined)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')
  const [waiting, setWaiting] = useState(false)
  const load = useCallback(async () => {
    try {
      const r = await fetch('/api/crm/telegram', { cache: 'no-store' })
      const j = await r.json()
      if (!r.ok) throw new Error(j?.error || `HTTP ${r.status}`)
      setMe(j.me); onLinked?.(new Set(j.linked || []))
      return Boolean(j.me)
    } catch (e: any) {
      setMe(null); setMsg(e?.message || 'Yuklanmadi')
      return false
    }
  }, [onLinked])
  useEffect(() => { void load() }, [load])
  // Bot oynasida "Start" bosilişini kutiş (2 daqiqa, har 3 soniyada)
  useEffect(() => {
    if (!waiting) return
    let n = 0
    const i = setInterval(async () => {
      n++
      if ((await load()) || n > 40) { setWaiting(false); clearInterval(i) }
    }, 3000)
    return () => clearInterval(i)
  }, [waiting, load])

  async function act(action: 'link' | 'unlink' | 'test') {
    setBusy(true); setMsg('')
    try {
      const r = await fetch('/api/crm/telegram', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action }) })
      const j = await r.json().catch(() => ({}))
      if (!r.ok) { setMsg(j?.error || `Xato (${r.status})`); return }
      if (action === 'link') { window.open(j.url, '_blank', 'noopener,noreferrer'); setWaiting(true); setMsg("Telegram oçildi — botda «Start» ni bosing") }
      if (action === 'unlink') { await load(); setMsg('Uzildi') }
      if (action === 'test') setMsg('Sinov xabari yuborildi')
    } finally {
      setBusy(false)
    }
  }
  if (me === undefined) return null
  return (
    <section className="rounded-xl border border-slate-200 bg-white px-5 py-4 flex flex-wrap items-center justify-between gap-3">
      <div className="min-w-0 text-sm">
        <p className="text-base font-bold tracking-tight text-slate-900">Telegram xabarlari</p>
        <p className="text-slate-500">
          {me
            ? <>Ulangan{me.tg_username ? <> — <span className="font-medium text-sky-700">@{me.tg_username}</span></> : me.tg_name ? ` — ${me.tg_name}` : ''}. Yangi lid, eslatma, kechikiş va jarima telefonga ham keladi.</>
            : "Ulanmagan. Ulasangiz — yangi lid, eslatma va kechikiş haqidagi xabarlar telefoningizga ham keladi."}
        </p>
        {msg && <p role="status" className="mt-0.5 text-xs font-medium text-slate-700">{waiting && <Loader2 className="inline w-3 h-3 mr-1 animate-spin" />}{msg}</p>}
      </div>
      <div className="flex items-center gap-2">
        {me ? (
          <>
            <button type="button" disabled={busy} onClick={() => void act('test')} className={cn(BTN_SM, 'h-9 px-3 border border-slate-200 text-slate-700 hover:bg-slate-50')}>Sinov xabari</button>
            <button type="button" disabled={busy} onClick={() => void act('unlink')} className={cn(BTN_SM, 'h-9 px-3 text-slate-500 hover:text-rose-600')}>Uziş</button>
          </>
        ) : (
          <button type="button" disabled={busy} onClick={() => void act('link')} className={cn(BTN_SM, 'h-10 px-4 bg-[#373435] hover:bg-[#4a4748] text-white font-bold')}>
            {busy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}Telegram'ni ulaş
          </button>
        )}
      </div>
    </section>
  )
}

function Stat({ label, value, tone }: { label: string; value: string; tone: 'rose' | 'amber' | 'slate' }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white px-5 py-4">
      <p className="text-[length:calc(13*var(--px))] font-medium text-slate-600">{label}</p>
      <p className={cn('mt-1 text-3xl font-bold tracking-tight tabular-nums', tone === 'rose' ? 'text-rose-700' : tone === 'amber' ? 'text-amber-700' : 'text-slate-900')}>{value}</p>
    </div>
  )
}

/** Bitta jarima: admin — bekor qiliş (sabab bilan) / qaytariş; menejer — e'tiroz */
export function PenaltyItem({ p, admin, mine, onChanged }: { p: Penalty; admin: boolean; mine: boolean; onChanged: () => void }) {
  const [mode, setMode] = useState<'' | 'cancel' | 'appeal'>('')
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const cancelled = p.status === 'cancelled'
  async function submit(body: Record<string, unknown>) {
    setBusy(true); setErr('')
    const e = await post({ id: p.id, ...body })
    setBusy(false)
    if (e) { setErr(e); return }
    setMode(''); setText('')
    onChanged()
  }
  return (
    <li className={cn('px-5 py-3 text-sm', cancelled && 'bg-slate-50/60')}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className={cn('text-slate-900', cancelled && 'line-through text-slate-400')}>
            <span className="tabular-nums text-slate-500">{fmtDay(p.day)}</span>
            {admin && <span className="font-medium"> · {p.employee?.full_name || '—'}</span>}
            {' · '}{p.label || p.kind} <span className="text-slate-500">({p.day_no}-kun)</span>
          </p>
          <p className="mt-0.5 text-xs text-slate-500">
            {p.lead_id ? <Link href={`/leads?lead=${p.lead_id}`} className="font-medium text-slate-700 hover:underline">{p.lead_title || 'Lid'}</Link> : (p.lead_title || 'Lid öçirilgan')}
          </p>
          {cancelled && <p className="mt-1 text-xs text-slate-600">Bekor qilindi{p.canceller?.full_name ? ` (${p.canceller.full_name})` : ''}: {p.cancel_reason}</p>}
          {p.appeal && <p className="mt-1 rounded-lg bg-amber-50 px-2.5 py-1.5 text-xs text-amber-900 ring-1 ring-amber-200">E'tiroz: {p.appeal}</p>}
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <span className={cn('tabular-nums font-semibold', cancelled ? 'text-slate-400 line-through' : p.test ? 'text-slate-600' : 'text-rose-700')}>{som(p.amount)}</span>
          {p.test && <span className="rounded-md bg-slate-100 px-1.5 py-0.5 text-2xs font-medium text-slate-600">sinov</span>}
          {admin && !cancelled && <button type="button" onClick={() => setMode((m) => (m === 'cancel' ? '' : 'cancel'))} className={cn(BTN_SM, 'border border-slate-200 text-slate-700 hover:bg-slate-50')}>Bekor qiliş</button>}
          {admin && cancelled && <button type="button" disabled={busy} onClick={() => void submit({ action: 'restore' })} className={cn(BTN_SM, 'border border-slate-200 text-slate-700 hover:bg-slate-50')}>Qaytariş</button>}
          {mine && !admin && !cancelled && <button type="button" onClick={() => { setMode((m) => (m === 'appeal' ? '' : 'appeal')); setText(p.appeal || '') }} className={cn(BTN_SM, 'border border-slate-200 text-slate-700 hover:bg-slate-50')}>{p.appeal ? "E'tirozni özgartiriş" : "E'tiroz"}</button>}
        </div>
      </div>
      {mode && (
        <form className="mt-2 flex flex-wrap items-center gap-2" onSubmit={(e) => { e.preventDefault(); void submit(mode === 'cancel' ? { action: 'cancel', reason: text } : { action: 'appeal', text }) }}>
          <input autoFocus value={text} onChange={(e) => setText(e.target.value)} className={cn(INPUT, 'flex-1 min-w-[calc(220*var(--px))]')}
            placeholder={mode === 'cancel' ? 'Sabab: mijoz özi söradi, texnik nosozlik…' : "Nega jarima notöğri — qisqaça"} aria-label={mode === 'cancel' ? 'Bekor qiliş sababi' : "E'tiroz"} />
          <button type="submit" disabled={!text.trim() || busy} className={cn(BTN_SM, 'h-9 px-3 bg-slate-900 text-white hover:bg-slate-700')}>
            {busy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}{mode === 'cancel' ? 'Bekor qiliş' : 'Yuboriş'}
          </button>
          <button type="button" onClick={() => setMode('')} className={cn(BTN_SM, 'h-9 text-slate-500 hover:text-slate-900')}>Yopiş</button>
          {err && <p role="alert" className="w-full text-xs font-medium text-rose-600">{err}</p>}
        </form>
      )}
    </li>
  )
}
