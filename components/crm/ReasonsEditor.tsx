'use client'

// CRM sabablari: lid "Öylab köraman" yoki "Bekor" ga ötkazilganda menejer tanlaydigan röyxat.
// Har biznesda sabablar boşqa — admin özi tahrirlaydi. Sabab öçirilmaydi (eski lidlar unga boğlangan),
// faqat tanlovdan olib taşlanadi.

import { useCallback, useEffect, useState } from 'react'
import { Plus } from 'lucide-react'
import { LoadError } from '@/components/ui/load-error'
import { cn } from '@/lib/utils'

type Kind = 'thinking' | 'lost'
interface Reason { id: string; kind: Kind; label: string; sort: number; active: boolean }

const GROUPS: { kind: Kind; title: string; hint: string }[] = [
  { kind: 'thinking', title: 'Öylab köraman', hint: 'Mijoz hali qaror qilmagan — nega kutyapmiz' },
  { kind: 'lost', title: 'Bekor', hint: 'Lid yöqoldi — nega' },
]

const input = 'h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 placeholder:text-slate-400'

export function ReasonsEditor() {
  const [reasons, setReasons] = useState<Reason[] | null>(null)
  const [loadErr, setLoadErr] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState<string | null>(null)
  const [draft, setDraft] = useState<Record<Kind, string>>({ thinking: '', lost: '' })

  const load = useCallback(async () => {
    setLoadErr('')
    try {
      const r = await fetch('/api/crm/reasons', { cache: 'no-store' })
      const j = await r.json()
      if (!r.ok) throw new Error(j?.error || `HTTP ${r.status}`)
      setReasons(j.reasons || [])
    } catch (e: any) {
      setLoadErr(e?.message || 'Sabablar yuklanmadi')
    }
  }, [])
  useEffect(() => { void load() }, [load])

  async function save(body: Record<string, unknown>, key: string) {
    setBusy(key)
    setErr('')
    try {
      const r = await fetch('/api/crm/reasons', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
      const j = await r.json().catch(() => ({}))
      if (!r.ok) throw new Error(j?.error || `Xato (${r.status})`)
      const saved = j.reason as Reason
      setReasons((list) => {
        const rest = (list || []).filter((x) => x.id !== saved.id)
        return [...rest, saved].sort((a, b) => a.kind.localeCompare(b.kind) || a.sort - b.sort)
      })
      return true
    } catch (e: any) {
      setErr(e?.message || 'Saqlanmadi')
      return false
    } finally {
      setBusy(null)
    }
  }

  async function add(kind: Kind) {
    const label = draft[kind].trim()
    if (!label) return
    if (await save({ kind, label }, `new:${kind}`)) setDraft((d) => ({ ...d, [kind]: '' }))
  }

  return (
    <section aria-labelledby="crm-reasons" className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6">
      <h2 id="crm-reasons" className="text-lg font-bold tracking-tight text-slate-900">Sabablar</h2>
      <p className="mt-1 text-sm text-slate-600">Menejer lidni “Öylab köraman” yoki “Bekor” ga ötkazganda şu röyxatdan tanlaydi.</p>

      {loadErr && <LoadError className="mt-4" message={loadErr} onRetry={load} />}
      {err && <p role="alert" className="mt-4 text-sm text-rose-700">{err}</p>}
      {!reasons && !loadErr && <p className="mt-4 text-sm text-slate-500">Yuklanmoqda…</p>}

      {reasons && (
        <div className="mt-5 grid gap-8 lg:grid-cols-2">
          {GROUPS.map((g) => {
            const items = reasons.filter((r) => r.kind === g.kind)
            return (
              <div key={g.kind}>
                <h3 className="text-sm font-semibold text-slate-900">{g.title}</h3>
                <p className="text-xs text-slate-500">{g.hint}</p>
                <ul className="mt-3 space-y-2">
                  {items.map((r) => (
                    <ReasonRow key={r.id} reason={r} busy={busy === r.id}
                      onSave={(label) => save({ id: r.id, label }, r.id)}
                      onToggle={() => save({ id: r.id, label: r.label, active: !r.active }, r.id)} />
                  ))}
                  {items.length === 0 && <li className="text-sm text-slate-500">Hali sabab yöq. Pastda birinçisini qöşing.</li>}
                </ul>
                <form className="mt-3 flex gap-2" onSubmit={(e) => { e.preventDefault(); void add(g.kind) }}>
                  <input value={draft[g.kind]} onChange={(e) => setDraft((d) => ({ ...d, [g.kind]: e.target.value }))}
                    placeholder="Yangi sabab" aria-label={`${g.title}: yangi sabab`} maxLength={80} className={input} />
                  <button type="submit" disabled={!draft[g.kind].trim() || busy === `new:${g.kind}`}
                    className="h-10 shrink-0 rounded-lg bg-slate-900 px-3.5 text-sm font-medium text-white inline-flex items-center gap-1.5 hover:bg-slate-800 disabled:opacity-40 transition-colors">
                    <Plus className="w-4 h-4" aria-hidden="true" /> Qöşiş
                  </button>
                </form>
              </div>
            )
          })}
        </div>
      )}
    </section>
  )
}

function ReasonRow({ reason, busy, onSave, onToggle }: { reason: Reason; busy: boolean; onSave: (label: string) => Promise<boolean>; onToggle: () => void }) {
  const [label, setLabel] = useState(reason.label)
  useEffect(() => { setLabel(reason.label) }, [reason.label])
  const changed = label.trim() !== reason.label && label.trim() !== ''
  return (
    <li className="flex items-center gap-2">
      <input value={label} onChange={(e) => setLabel(e.target.value)} maxLength={80} aria-label="Sabab nomi"
        onKeyDown={(e) => { if (e.key === 'Enter' && changed) void onSave(label.trim()) }}
        className={cn(input, !reason.active && 'text-slate-400 line-through')} />
      {changed ? (
        <button type="button" disabled={busy} onClick={() => void onSave(label.trim())}
          className="h-10 shrink-0 rounded-lg bg-slate-900 px-3 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-40 transition-colors">
          Saqlaş
        </button>
      ) : (
        <button type="button" disabled={busy} onClick={onToggle} aria-pressed={!reason.active}
          title={reason.active ? 'Tanlovdan olib taşlaş (eski lidlarda qoladi)' : 'Tanlovga qaytariş'}
          className="h-10 w-24 shrink-0 rounded-lg border border-slate-200 px-3 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40 transition-colors">
          {reason.active ? 'Öçiriş' : 'Yoqiş'}
        </button>
      )}
    </li>
  )
}
