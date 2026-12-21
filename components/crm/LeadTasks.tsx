'use client'

// Lid oynasidagi "Keyingi qadam": şu lidning oçiq vazifalari va tez qöşiş (nom va muddat — bir qatorda).
// "Jarayon"dagi lidda oçiq vazifa bölmasa — nazorat "Keyingi qadam" majburiyatini körsatadi (lib/crm/obligations.ts);
// vazifa qöşilgaç yoki bajarilgaç taxta qayta yuklanadi (onChanged).

import { useCallback, useEffect, useState } from 'react'
import { Check, Loader2, Plus } from 'lucide-react'
import { cn } from '@/lib/utils'

interface Task { id: string; title: string; due_at: string; done_at: string | null }

const pad = (n: number) => String(n).padStart(2, '0')
const sameDay = (a: Date, b: Date) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate()
function dueText(iso: string, now: Date) {
  const d = new Date(iso)
  const time = `${pad(d.getHours())}:${pad(d.getMinutes())}`
  if (sameDay(d, now)) return `Bugun, ${time}`
  const tomorrow = new Date(now); tomorrow.setDate(now.getDate() + 1)
  if (sameDay(d, tomorrow)) return `Ertaga, ${time}`
  return `${pad(d.getDate())}.${pad(d.getMonth() + 1)}, ${time}`
}

/** Tez muddatlar: bugun 18:00 (ötib ketgan bölsa — bir soatdan keyin), keyingi kunlar — 10:00 */
const DUE_OPTIONS = [
  { key: 'today', label: 'Bugun' },
  { key: 'd1', label: 'Ertaga' },
  { key: 'd3', label: '3 kundan keyin', short: '3 kundan' },
  { key: 'd7', label: 'Bir haftadan keyin', short: '1 haftadan' },
] as const
type DueKey = (typeof DUE_OPTIONS)[number]['key']
function dueDate(key: DueKey) {
  const d = new Date()
  if (key === 'today') {
    const at18 = new Date(d); at18.setHours(18, 0, 0, 0)
    return at18.getTime() - d.getTime() > 30 * 60_000 ? at18 : new Date(d.getTime() + 3600_000)
  }
  d.setDate(d.getDate() + (key === 'd1' ? 1 : key === 'd3' ? 3 : 7))
  d.setHours(10, 0, 0, 0)
  return d
}

export function LeadTasks({ leadId, onChanged }: { leadId: string; onChanged: () => void }) {
  const [tasks, setTasks] = useState<Task[] | null>(null)
  const [title, setTitle] = useState('')
  const [due, setDue] = useState<DueKey>('d1')
  const [busy, setBusy] = useState<string | null>(null)
  const [err, setErr] = useState('')
  const now = new Date()

  const load = useCallback(async () => {
    try {
      const r = await fetch(`/api/crm/tasks?lead=${leadId}`, { cache: 'no-store' })
      const j = await r.json().catch(() => ({}))
      if (!r.ok) throw new Error(j?.error || `Xato (${r.status})`)
      setTasks(j.tasks || [])
    } catch (e: any) {
      setErr(e?.message || 'Vazifalar yuklanmadi')
      setTasks((t) => t ?? [])
    }
  }, [leadId])
  useEffect(() => { void load() }, [load])

  async function post(body: Record<string, unknown>, key: string) {
    setBusy(key); setErr('')
    try {
      const r = await fetch('/api/crm/tasks', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
      const j = await r.json().catch(() => ({}))
      if (!r.ok) throw new Error(j?.error || `Xato (${r.status})`)
      return j as { task?: Task }
    } catch (e: any) {
      setErr(e?.message || 'Saqlanmadi')
      return null
    } finally {
      setBusy(null)
    }
  }

  async function add(e: React.FormEvent) {
    e.preventDefault()
    if (!title.trim()) return
    const res = await post({ action: 'create', title: title.trim(), due_at: dueDate(due).toISOString(), lead_id: leadId }, 'new')
    if (!res?.task) return
    setTitle('')
    setTasks((list) => [...(list || []), res.task!].sort((a, b) => a.due_at.localeCompare(b.due_at)))
    onChanged()
  }

  async function done(t: Task) {
    const res = await post({ action: 'done', id: t.id, done: true }, t.id)
    if (!res?.task) return
    setTasks((list) => (list || []).filter((x) => x.id !== t.id))
    onChanged()
  }

  return (
    <div className="rounded-lg border border-slate-200 p-4">
      <p className="text-base font-bold tracking-tight text-slate-900">Keyingi qadam</p>
      {tasks === null ? (
        <div className="py-3 text-slate-400"><Loader2 className="w-4 h-4 animate-spin" aria-label="Yuklanmoqda" /></div>
      ) : tasks.length > 0 && (
        <ul className="mt-2 space-y-1.5">
          {tasks.map((t) => {
            const late = new Date(t.due_at).getTime() < now.getTime()
            return (
              <li key={t.id} className="flex items-start gap-2.5">
                <button type="button" onClick={() => void done(t)} disabled={busy === t.id} aria-label={`${t.title}: bajarildi`} title="Bajarildi"
                  className="mt-0.5 h-6 w-6 shrink-0 rounded-md border border-slate-300 inline-flex items-center justify-center text-transparent hover:text-slate-500 hover:border-slate-500 disabled:opacity-50 transition-colors">
                  {busy === t.id ? <Loader2 className="w-3.5 h-3.5 animate-spin text-slate-400" aria-hidden="true" /> : <Check className="w-4 h-4" aria-hidden="true" />}
                </button>
                <span className="min-w-0">
                  <span className="block text-[length:calc(15*var(--px))] font-semibold text-slate-900 break-words">{t.title}</span>
                  <span className={cn('block text-xs tabular-nums', late ? 'font-semibold text-rose-700' : 'text-slate-500')}>{dueText(t.due_at, now)}{late ? ' — muddati ötdi' : ''}</span>
                </span>
              </li>
            )
          })}
        </ul>
      )}
      <form onSubmit={add} className="mt-3">
        <div className="flex gap-2">
          <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={200} aria-label="Yangi vazifa"
            placeholder="Masalan: narxni yuborib, qayta qönğiroq qiliş"
            className="h-10 min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-3 text-[length:calc(15*var(--px))] text-slate-900 placeholder:text-slate-400 outline-none" />
          <button type="submit" disabled={!title.trim() || busy === 'new'}
            className="h-10 shrink-0 rounded-lg bg-[#373435] px-3.5 text-sm font-bold text-white hover:bg-[#4a4748] disabled:opacity-40 inline-flex items-center gap-1.5 transition-colors">
            {busy === 'new' ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" /> : <Plus className="w-4 h-4" aria-hidden="true" />}Qöşiş
          </button>
        </div>
        {/* Telefonda tört muddat bitta qatorda (egasi, 2026-12-12) — qisqa nomlar */}
        <div className="mt-2 flex gap-1 sm:flex-wrap sm:gap-1.5" role="radiogroup" aria-label="Muddat">
          {DUE_OPTIONS.map((o) => (
            <button key={o.key} type="button" role="radio" aria-checked={due === o.key} onClick={() => setDue(o.key)}
              className={cn('h-8 rounded-lg border px-1.5 sm:px-2.5 text-xs font-medium whitespace-nowrap transition-colors max-sm:flex-1 max-sm:min-w-0',
                due === o.key ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-200 text-slate-700 hover:bg-slate-50')}>
              {'short' in o ? <><span className="sm:hidden">{o.short}</span><span className="max-sm:hidden">{o.label}</span></> : o.label}
            </button>
          ))}
        </div>
      </form>
      {err && <p role="alert" className="mt-2 text-sm font-medium text-rose-600">{err}</p>}
    </div>
  )
}
