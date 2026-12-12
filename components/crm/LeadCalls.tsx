'use client'

// Qöng‘iroqlar ro‘yxati (Moi zvonki yozuvlari, tinglaş bilan):
//  - LeadCalls — lid kartasida (lidga yoki uning raqamiga boğlanganlar); qöng‘iroq yöq bölsa — bölim körinmaydi;
//  - EmployeeCalls — Analitikada xodim ustiga bosilganda: xodimning oxirgi qöng‘iroqlari, har biri qaysi lid bilan.

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { PhoneIncoming, PhoneOutgoing, PhoneMissed, Loader2, X } from 'lucide-react'
import { formatPhone } from '@/lib/utils/format'
import { cn } from '@/lib/utils'

export type Call = {
  id: string; direction: 'in' | 'out'; phone: string | null; contact_name: string | null; started_at: string; duration: number; answered: boolean
  recording_status: 'none' | 'pending' | 'saved' | 'failed'; employee: string | null; audio: string | null
  lead_id?: string | null
}

const dur = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
const when = (iso: string) => new Date(iso).toLocaleString('ru-RU', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Tashkent' })

function useCalls(query: string) {
  const [calls, setCalls] = useState<Call[] | null>(null)
  const [err, setErr] = useState(false)
  useEffect(() => {
    let off = false
    setCalls(null); setErr(false)
    fetch(`/api/telephony/calls?${query}`, { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((j) => { if (!off) setCalls(j.calls || []) })
      .catch(() => { if (!off) { setErr(true); setCalls([]) } })
    return () => { off = true }
  }, [query])
  return { calls, err }
}

function CallList({ calls, withContact }: { calls: Call[]; withContact?: boolean }) {
  return (
    <ul className="space-y-3">
      {calls.map((c) => {
        const Icon = !c.answered ? PhoneMissed : c.direction === 'out' ? PhoneOutgoing : PhoneIncoming
        const who = [c.contact_name, c.phone ? formatPhone(c.phone) : null].filter(Boolean).join(' · ')
        return (
          <li key={c.id} className="text-sm">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
              <Icon className={cn('w-4 h-4 shrink-0', c.answered ? 'text-emerald-600' : 'text-rose-600')} aria-hidden="true" />
              <span className="font-semibold text-slate-800">{c.direction === 'out' ? 'Çiquvçi' : 'Kiruvçi'}{c.answered ? '' : ', javobsiz'}</span>
              <span className="text-slate-500 tabular-nums">{when(c.started_at)}{c.answered ? ` · ${dur(c.duration)}` : ''}</span>
              {withContact
                ? (who && (c.lead_id
                    ? <Link href={`/leads?lead=${c.lead_id}`} className="font-medium text-slate-800 underline underline-offset-2 truncate">{who}</Link>
                    : <span className="text-slate-600 truncate">{who}</span>))
                : c.employee && <span className="text-slate-500 truncate">· {c.employee}</span>}
            </div>
            {c.audio
              ? <audio controls preload="none" src={c.audio} className="mt-1.5 h-9 w-full" />
              : c.recording_status === 'pending' ? <p className="mt-1 text-xs text-slate-500">Yozuv köçirilmoqda…</p>
              : c.recording_status === 'failed' ? <p className="mt-1 text-xs text-amber-700">Yozuv köçmadi</p>
              : c.answered ? <p className="mt-1 text-xs text-slate-400">Yozuv yöq</p> : null}
          </li>
        )
      })}
    </ul>
  )
}

export function LeadCalls({ leadId }: { leadId: string }) {
  const { calls } = useCalls(`lead=${leadId}`)
  if (!calls?.length) return null
  return (
    <div className="rounded-lg border border-slate-200 p-4">
      <p className="text-base font-bold tracking-tight text-slate-900 mb-2">Qöng‘iroqlar <span className="text-sm font-medium text-slate-500 tabular-nums">{calls.length}</span></p>
      <CallList calls={calls} />
    </div>
  )
}

export function EmployeeCalls({ employeeId, name, onClose }: { employeeId: string | null; name: string; onClose: () => void }) {
  const { calls, err } = useCalls(`employee=${employeeId ?? 'none'}`)
  return (
    <section aria-label={`${name} — qöng‘iroqlar`} className="rounded-xl border border-slate-200 bg-white p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-base font-bold tracking-tight text-slate-900">{name} — qöng‘iroqlar</h2>
          <p className="mt-0.5 text-sm text-slate-500">Oxirgi 50 ta, yangisi tepada. Raqam ustiga bossangiz — lid kartasi oçiladi.</p>
        </div>
        <button type="button" onClick={onClose} aria-label="Yopiş" className="h-9 w-9 shrink-0 rounded-lg border border-slate-200 inline-flex items-center justify-center text-slate-600 hover:bg-slate-50">
          <X className="w-4 h-4" aria-hidden="true" />
        </button>
      </div>
      <div className="mt-4">
        {calls === null ? <p className="text-sm text-slate-500 inline-flex items-center gap-2"><Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />Yuklanmoqda…</p>
          : err ? <p role="alert" className="text-sm text-rose-700">Qöng‘iroqlar yuklanmadi.</p>
          : calls.length === 0 ? <p className="text-sm text-slate-500">Hali qöng‘iroq yöq. Moi zvonki ulanib, telefon şu xodimga boğlangandan keyin şu yerda çiqadi.</p>
          : <CallList calls={calls} withContact />}
      </div>
    </section>
  )
}
