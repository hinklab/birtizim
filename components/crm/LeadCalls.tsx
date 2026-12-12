'use client'

// Lid kartasi → «Qöng‘iroqlar»: Moi zvonki orqali yozilgan suhbatlar (lidga yoki uning raqamiga bog‘langan), tinglaş bilan.
// Qöng‘iroq yöq bölsa — bölim körinmaydi.

import { useEffect, useState } from 'react'
import { PhoneIncoming, PhoneOutgoing, PhoneMissed } from 'lucide-react'
import { cn } from '@/lib/utils'

type Call = {
  id: string; direction: 'in' | 'out'; started_at: string; duration: number; answered: boolean
  recording_status: 'none' | 'pending' | 'saved' | 'failed'; employee: string | null; audio: string | null
}

const dur = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
const when = (iso: string) => new Date(iso).toLocaleString('uz-UZ', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Tashkent' })

export function LeadCalls({ leadId }: { leadId: string }) {
  const [calls, setCalls] = useState<Call[] | null>(null)
  useEffect(() => {
    let off = false
    setCalls(null)
    fetch(`/api/telephony/calls?lead=${leadId}`, { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : { calls: [] }))
      .then((j) => { if (!off) setCalls(j.calls || []) })
      .catch(() => { if (!off) setCalls([]) })
    return () => { off = true }
  }, [leadId])

  if (!calls?.length) return null
  return (
    <div className="rounded-lg border border-slate-200 p-4">
      <p className="text-base font-bold tracking-tight text-slate-900 mb-2">Qöng‘iroqlar <span className="text-sm font-medium text-slate-500 tabular-nums">{calls.length}</span></p>
      <ul className="space-y-2.5">
        {calls.map((c) => {
          const Icon = !c.answered ? PhoneMissed : c.direction === 'out' ? PhoneOutgoing : PhoneIncoming
          return (
            <li key={c.id} className="text-sm">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                <Icon className={cn('w-4 h-4 shrink-0', c.answered ? 'text-emerald-600' : 'text-rose-600')} aria-hidden="true" />
                <span className="font-semibold text-slate-800">{c.direction === 'out' ? 'Chiquvçi' : 'Kiruvçi'}{c.answered ? '' : ', javobsiz'}</span>
                <span className="text-slate-500 tabular-nums">{when(c.started_at)}{c.answered ? ` · ${dur(c.duration)}` : ''}</span>
                {c.employee && <span className="text-slate-500 truncate">· {c.employee}</span>}
              </div>
              {c.audio
                ? <audio controls preload="none" src={c.audio} className="mt-1.5 h-9 w-full" />
                : c.recording_status === 'pending' ? <p className="mt-1 text-xs text-slate-500">Yozuv köçirilmoqda…</p>
                : c.recording_status === 'failed' ? <p className="mt-1 text-xs text-amber-700">Yozuv köçmadi</p> : null}
            </li>
          )
        })}
      </ul>
    </div>
  )
}
