'use client'

// CRM vazifalari — menejerning muddatli işlari: "ertaga qönğiroq qiliş", "taklif yuboriş".
// Röyxat uç guruhda: muddati ötgan, bugun, keyin. Vazifa lidga boğlangan bölsa — bir bosişda lid oçiladi.
// /leads/vazifalar?lead=<id> — yangi vazifa şu lidga boğlanadi (lid oynasidagi "Vazifa" tugmasi şu yerga olib keladi).

import { useCallback, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { ArrowLeft, Check, Plus, Trash2, X } from 'lucide-react'
import { LoadError } from '@/components/ui/load-error'
import { SelectMenu } from '@/components/ui/select-menu'
import { DateInput } from '@/components/ui/date-input'
import { confirmDialog } from '@/components/ui/app-dialog'
import { cn } from '@/lib/utils'

interface Task {
  id: string
  title: string
  due_at: string
  done_at: string | null
  lead_id: string | null
  assigned_to: string | null
  assignee: { id: string; full_name: string } | null
  lead: { id: string; phone: string | null; instagram: string | null; telegram: string | null; contact_raw: string | null } | null
}
interface Manager { id: string; full_name: string }

const input = 'h-10 rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 placeholder:text-slate-400'

const pad = (n: number) => String(n).padStart(2, '0')
/** <input type="datetime-local"> qiymati (mahalliy vaqt) */
const toLocalInput = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
/** Vaqt röyxati: 08:00–20:00, har 30 daqiqa; tanlangan vaqt röyxatda bölmasa (masalan 18:15) — u ham qöşiladi */
const TIMES = Array.from({ length: 25 }, (_, i) => `${pad(8 + Math.floor(i / 2))}:${i % 2 ? '30' : '00'}`)
const timeOptions = (cur: string) => (cur && !TIMES.includes(cur) ? [...TIMES, cur].sort() : TIMES).map((t) => ({ value: t, label: t }))
/** Bugundan `days` kun keyin, soat 10:00 */
const dayAt10 = (days: number) => { const d = new Date(); d.setDate(d.getDate() + days); d.setHours(10, 0, 0, 0); return d }
const sameDay = (a: Date, b: Date) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate()

function dueText(iso: string, now: Date) {
  const d = new Date(iso)
  const time = `${pad(d.getHours())}:${pad(d.getMinutes())}`
  if (sameDay(d, now)) return `Bugun, ${time}`
  const tomorrow = new Date(now); tomorrow.setDate(now.getDate() + 1)
  if (sameDay(d, tomorrow)) return `Ertaga, ${time}`
  return `${pad(d.getDate())}.${pad(d.getMonth() + 1)}.${d.getFullYear()}, ${time}`
}
const leadName = (l: NonNullable<Task['lead']>) => l.phone || (l.instagram ? `@${l.instagram}` : l.telegram ? `@${l.telegram}` : l.contact_raw || 'Lid')

export function TasksBoard() {
  const router = useRouter()
  const params = useSearchParams()
  const leadParam = params.get('lead')

  const [tasks, setTasks] = useState<Task[] | null>(null)
  const [managers, setManagers] = useState<Manager[]>([])
  const [me, setMe] = useState<{ id: string | null; all: boolean }>({ id: null, all: false })
  const [showDone, setShowDone] = useState(false)
  const [loadErr, setLoadErr] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState<string | null>(null)
  const [now, setNow] = useState(() => new Date())
  useEffect(() => { const i = setInterval(() => setNow(new Date()), 60_000); return () => clearInterval(i) }, [])

  const [title, setTitle] = useState('')
  const [due, setDue] = useState(() => toLocalInput(dayAt10(1)))
  const [assignee, setAssignee] = useState('')

  const load = useCallback(async (done: boolean) => {
    setLoadErr('')
    try {
      const r = await fetch(`/api/crm/tasks${done ? '?done=1' : ''}`, { cache: 'no-store' })
      const j = await r.json()
      if (!r.ok) throw new Error(j?.error || `HTTP ${r.status}`)
      setTasks(j.tasks || []); setManagers(j.managers || []); setMe(j.me || { id: null, all: false })
    } catch (e: any) {
      setLoadErr(e?.message || 'Vazifalar yuklanmadi')
    }
  }, [])
  useEffect(() => { setTasks(null); void load(showDone) }, [showDone, load])

  async function post(body: Record<string, unknown>, key: string) {
    setBusy(key); setErr('')
    try {
      const r = await fetch('/api/crm/tasks', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
      const j = await r.json().catch(() => ({}))
      if (!r.ok) throw new Error(j?.error || `Xato (${r.status})`)
      return j as { task?: Task; ok?: boolean }
    } catch (e: any) {
      setErr(e?.message || 'Saqlanmadi')
      return null
    } finally {
      setBusy(null)
    }
  }

  async function add(e: React.FormEvent) {
    e.preventDefault()
    if (!title.trim() || !due) return
    const res = await post({ action: 'create', title: title.trim(), due_at: new Date(due).toISOString(), lead_id: leadParam || undefined, assigned_to: assignee || undefined }, 'new')
    if (!res?.task) return
    setTitle('')
    if (!showDone) setTasks((list) => [...(list || []), res.task!].sort((a, b) => a.due_at.localeCompare(b.due_at)))
  }

  async function toggle(t: Task) {
    const res = await post({ action: 'done', id: t.id, done: !t.done_at }, t.id)
    if (res?.task) setTasks((list) => (list || []).filter((x) => x.id !== t.id))
  }

  async function remove(t: Task) {
    if (!(await confirmDialog({ title: 'Vazifa öçirilsinmi?', message: t.title, confirmLabel: 'Öçiriş', tone: 'danger' }))) return
    const res = await post({ action: 'delete', id: t.id }, t.id)
    if (res?.ok) setTasks((list) => (list || []).filter((x) => x.id !== t.id))
  }

  const groups = useMemo(() => {
    const list = tasks || []
    if (showDone) return [{ key: 'done', title: 'Bajarilgan', tone: 'plain' as const, items: list }]
    const overdue = list.filter((t) => new Date(t.due_at) < now && !sameDay(new Date(t.due_at), now))
    const today = list.filter((t) => sameDay(new Date(t.due_at), now))
    const later = list.filter((t) => new Date(t.due_at) > now && !sameDay(new Date(t.due_at), now))
    return [
      { key: 'overdue', title: 'Muddati ötgan', tone: 'late' as const, items: overdue },
      { key: 'today', title: 'Bugun', tone: 'plain' as const, items: today },
      { key: 'later', title: 'Keyin', tone: 'plain' as const, items: later },
    ].filter((g) => g.items.length > 0)
  }, [tasks, showDone, now])

  return (
    <div className="p-4 sm:p-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <Link href="/leads" className="inline-flex items-center gap-1.5 text-sm text-slate-500 hover:text-slate-900 transition-colors">
            <ArrowLeft className="w-4 h-4" aria-hidden="true" /> Lidlar
          </Link>
          <h1 className="mt-2 text-3xl font-bold tracking-tight text-slate-900">Vazifalar</h1>
        </div>
        <div role="tablist" aria-label="Holat" className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5">
          {[{ v: false, label: 'Oçiq' }, { v: true, label: 'Bajarilgan' }].map((o) => (
            <button key={o.label} type="button" role="tab" aria-selected={showDone === o.v} onClick={() => setShowDone(o.v)}
              className={cn('h-9 px-3.5 rounded-md text-sm font-medium transition-colors', showDone === o.v ? 'bg-slate-900 text-white' : 'text-slate-600 hover:text-slate-900')}>
              {o.label}
            </button>
          ))}
        </div>
      </div>

      {/* Yangi vazifa */}
      <form onSubmit={add} className="mt-6 rounded-xl border border-slate-200 bg-white p-4">
        {leadParam && (
          <p className="mb-3 inline-flex items-center gap-2 rounded-md bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-700">
            Vazifa tanlangan lidga boğlanadi
            <button type="button" onClick={() => router.replace('/leads/vazifalar')} aria-label="Lidga boğlamaslik" title="Lidga boğlamaslik" className="text-slate-500 hover:text-slate-900">
              <X className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </p>
        )}
        <div className="flex flex-wrap gap-2">
          <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={200} placeholder="Nima qiliş kerak? Masalan: narx taklifini yuboriş"
            aria-label="Vazifa" className={cn(input, 'flex-1 max-sm:order-1 max-sm:min-w-0 max-sm:basis-[calc(100%-3.5rem)] sm:min-w-[14rem]')} />
          {/* Muddat: saytning öz kalendari va vaqt röyxati (brauzerning ko'k oynasi örniga, 2026-12-14) */}
          <div className="flex gap-2 max-sm:order-3 max-sm:min-w-0 max-sm:flex-1">
            <DateInput value={due.slice(0, 10)} onChange={(d) => d && setDue(`${d}T${due.slice(11, 16) || '10:00'}`)} aria-label="Muddat sanasi"
              className={cn(input, 'tabular-nums w-36 max-sm:min-w-0 max-sm:flex-1')} />
            <SelectMenu value={due.slice(11, 16)} onChange={(t) => setDue(`${due.slice(0, 10)}T${t}`)} ariaLabel="Muddat vaqti" className="h-10 w-[5.5rem] shrink-0 tabular-nums"
              options={timeOptions(due.slice(11, 16))} />
          </div>
          {me.all && managers.length > 0 && (
            <SelectMenu value={assignee} onChange={setAssignee} ariaLabel="Masʼul" className="h-10 min-w-[11rem] max-sm:order-4 max-sm:w-[6.5rem] max-sm:min-w-0"
              options={[{ value: '', label: 'Özimga' }, ...managers.filter((m) => m.id !== me.id).map((m) => ({ value: m.id, label: m.full_name }))]} />
          )}
          <button type="submit" disabled={!title.trim() || !due || busy === 'new'}
            aria-label="Vazifa qöşiş"
            className="h-10 rounded-lg bg-slate-900 px-4 text-sm font-medium text-white inline-flex items-center justify-center gap-1.5 hover:bg-slate-800 disabled:opacity-40 transition-colors max-sm:order-2 max-sm:w-11 max-sm:px-0">
            <Plus className="w-4 h-4" aria-hidden="true" /> <span className="max-sm:hidden">Qöşiş</span>
          </button>
        </div>
        {/* Telefonda tört muddat bitta qatorda (egasi, 2026-12-12) — qisqa nomlar, ikkinçi qatorga tuşmaydi */}
        <div className="mt-2.5 flex gap-1 text-xs sm:flex-wrap sm:gap-1.5">
          {[{ label: 'Bugun 18:00', short: 'Bugun', make: () => { const d = new Date(); d.setHours(18, 0, 0, 0); return d } }, { label: 'Ertaga', short: 'Ertaga', make: () => dayAt10(1) }, { label: '3 kundan keyin', short: '3 kundan', make: () => dayAt10(3) }, { label: 'Bir haftadan keyin', short: '1 haftadan', make: () => dayAt10(7) }].map((q) => (
            <button key={q.label} type="button" onClick={() => setDue(toLocalInput(q.make()))}
              title={q.label}
              className="h-8 sm:h-7 rounded-md border border-slate-200 px-1 sm:px-2.5 font-medium whitespace-nowrap text-slate-600 hover:bg-slate-50 hover:text-slate-900 transition-colors max-sm:flex-1 max-sm:min-w-0">
              <span className="sm:hidden">{q.short}</span><span className="max-sm:hidden">{q.label}</span>
            </button>
          ))}
        </div>
        {err && <p role="alert" className="mt-3 text-sm text-rose-700">{err}</p>}
      </form>

      {loadErr && <LoadError className="mt-6" message={loadErr} onRetry={() => load(showDone)} />}
      {!tasks && !loadErr && <p className="mt-8 text-sm text-slate-500">Yuklanmoqda…</p>}

      {tasks && groups.length === 0 && (
        <p className="mt-8 text-sm text-slate-600">
          {showDone ? 'Hali bajarilgan vazifa yöq.' : 'Oçiq vazifa yöq. Yuqorida birinçisini qöşing.'}
        </p>
      )}

      <div className="mt-8 space-y-8">
        {groups.map((g) => (
          <section key={g.key} aria-labelledby={`tasks-${g.key}`}>
            <h2 id={`tasks-${g.key}`} className={cn('text-lg font-bold tracking-tight', g.tone === 'late' ? 'text-rose-700' : 'text-slate-900')}>
              {g.title} <span className="font-normal text-slate-500 tabular-nums">{g.items.length}</span>
            </h2>
            <ul className="mt-2 divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white">
              {g.items.map((t) => (
                <li key={t.id} className="flex items-center gap-3 px-4 py-3">
                  <button type="button" onClick={() => void toggle(t)} disabled={busy === t.id}
                    aria-label={t.done_at ? 'Bajarilmagan deb belgilaş' : 'Bajarildi deb belgilaş'} title={t.done_at ? 'Qaytariş' : 'Bajarildi'}
                    className={cn('h-6 w-6 shrink-0 rounded-md border inline-flex items-center justify-center transition-colors disabled:opacity-40',
                      t.done_at ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-300 text-transparent hover:border-slate-900 hover:text-slate-400')}>
                    <Check className="w-4 h-4" aria-hidden="true" />
                  </button>
                  <div className="min-w-0 flex-1">
                    <p className={cn('text-[length:calc(15*var(--px))] font-semibold text-slate-900', t.done_at && 'line-through font-normal text-slate-500')}>{t.title}</p>
                    <p className="mt-0.5 flex flex-wrap gap-x-3 text-xs text-slate-500">
                      <span className={cn('tabular-nums', g.tone === 'late' && 'text-rose-700 font-medium')}>{dueText(t.due_at, now)}</span>
                      {t.lead && <Link href={`/leads?lead=${t.lead.id}`} className="font-medium text-slate-700 underline-offset-2 hover:underline">{leadName(t.lead)}</Link>}
                      {me.all && t.assignee && <span>{t.assignee.full_name}</span>}
                    </p>
                  </div>
                  <button type="button" onClick={() => void remove(t)} disabled={busy === t.id} aria-label="Vazifani öçiriş" title="Öçiriş"
                    className="h-8 w-8 shrink-0 rounded-md inline-flex items-center justify-center text-slate-400 hover:bg-slate-100 hover:text-rose-700 disabled:opacity-40 transition-colors">
                    <Trash2 className="w-4 h-4" aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </div>
  )
}
