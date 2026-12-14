'use client'

// Qöng‘iroqlar ro‘yxati (Moi zvonki yozuvlari, tinglaş bilan):
//  - LeadCalls — lid kartasida (lidga yoki uning raqamiga boğlanganlar); qöng‘iroq yöq bölsa — bölim körinmaydi;
//  - EmployeeCalls — Analitikada xodim ustiga bosilganda: xodimning oxirgi qöng‘iroqlari, har biri qaysi lid bilan.

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { PhoneIncoming, PhoneOutgoing, PhoneMissed, Loader2 } from 'lucide-react'
import { formatPhone } from '@/lib/utils/format'
import { cn } from '@/lib/utils'
import { VoiceNote } from '@/components/crm/VoiceNote'

export type Call = {
  id: string; direction: 'in' | 'out'; phone: string | null; contact_name: string | null; started_at: string; duration: number; answered: boolean
  recording_status: 'none' | 'pending' | 'saved' | 'failed'; audio: string | null
  /** Bazada saqlangan ovoz to'lqini (44 ta ustun, 0…1) — bölsa fayl to'lqin uçun yuklanmaydi */
  peaks?: number[] | null
  /** Kim gaplashdi: xodim, jamoa qatori (umumiy raqam) yoki Moi zvonki hisobi */
  employee: string | null
  /** Kompaniyaning qaysi raqamidan gaplashilgan */
  line?: string | null
  /** Mijoz ismi (bazadagi mijoz yoki telefon kontakti); faqat raqam bo'lsa — null */
  client_name?: string | null
  lead_id?: string | null
}

/** Hisoblangan to'lqinni bazaga yozadi (har qöng'iroq uçun bir marta; xato bölsa — jim, keyingi safar yana urinadi) */
const sentPeaks = new Set<string>()
export function saveCallPeaks(id: string, peaks: number[]) {
  if (sentPeaks.has(id)) return
  sentPeaks.add(id)
  void fetch('/api/telephony/calls', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id, peaks }) })
    .then((r) => { if (!r.ok) sentPeaks.delete(id) }).catch(() => sentPeaks.delete(id))
}

const dur = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
const when = (iso: string) => new Date(iso).toLocaleString('ru-RU', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Tashkent' })

function useCalls(query: string) {
  const [calls, setCalls] = useState<Call[] | null>(null)
  const [err, setErr] = useState(false)
  useEffect(() => {
    let off = false
    setCalls(null); setErr(false)
    if (!query) return
    fetch(`/api/telephony/calls?${query}`, { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((j) => { if (!off) setCalls(j.calls || []) })
      .catch(() => { if (!off) { setErr(true); setCalls([]) } })
    return () => { off = true }
  }, [query])
  return { calls, err }
}

export function CallList({ calls, withContact }: { calls: Call[]; withContact?: boolean }) {
  return (
    <ul className="space-y-3">
      {calls.map((c) => {
        const Icon = !c.answered ? PhoneMissed : c.direction === 'out' ? PhoneOutgoing : PhoneIncoming
        const who = [c.client_name || c.contact_name, c.phone ? formatPhone(c.phone) : null].filter(Boolean).join(' · ')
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
                : null}
            </div>
            {/* Kim gaplashdi va kompaniyaning qaysi raqamidan */}
            {(c.employee || c.line) && (
              <p className="mt-0.5 pl-6 text-xs text-slate-500">
                {c.employee && <span className="font-medium text-slate-700">{c.employee}</span>}
                {c.employee && c.line ? ' · ' : ''}
                {c.line && <span className="tabular-nums">{c.line}</span>}
              </p>
            )}
            {c.audio
              ? <div className="mt-1.5"><VoiceNote src={c.audio} duration={c.duration} tone="ink" lazy peaks={c.peaks} onPeaks={c.peaks ? undefined : (p) => saveCallPeaks(c.id, p)} className="w-full" /></div>
              : c.recording_status === 'pending' ? <p className="mt-1 text-xs text-slate-500">Yozuv köçirilmoqda…</p>
              : c.recording_status === 'failed' ? <p className="mt-1 text-xs text-amber-700">Yozuv köçmadi</p>
              : c.recording_status === 'saved' ? <p className="mt-1 text-xs text-amber-700">Yozuv saqlangan, lekin oçilmadi (fayl omboriga ulanmagan)</p>
              : c.answered ? <p className="mt-1 text-xs text-slate-400">Yozuv yöq</p> : null}
          </li>
        )
      })}
    </ul>
  )
}

/** Lid qöng‘iroqlari — lid oynasi bir marta yuklab, "Lid" bölimidagi röyxatga ham, "Tarix"dagi vaqt çizigiga ham beradi */
export function useLeadCalls(leadId: string) {
  return useCalls(`lead=${leadId}`).calls
}

/** Tarix (vaqt çizigi) içidagi bitta qöng‘iroq: turi, kim gaplaşgani va ostida yozuvi */
export function CallEntry({ call: c }: { call: Call }) {
  const Icon = !c.answered ? PhoneMissed : c.direction === 'out' ? PhoneOutgoing : PhoneIncoming
  return (
    <>
      <p className="flex flex-wrap items-center gap-x-1.5 text-slate-800">
        <Icon className={cn('w-4 h-4 shrink-0', c.answered ? 'text-emerald-600' : 'text-rose-600')} aria-hidden="true" />
        <span className="font-medium">Qöng‘iroq:</span>
        <span className="text-slate-600">{c.direction === 'out' ? 'çiquvçi' : 'kiruvçi'}{c.answered ? `, ${dur(c.duration)}` : ', javobsiz'}</span>
      </p>
      {c.audio
        ? <div className="mt-1.5"><VoiceNote src={c.audio} duration={c.duration} tone="ink" lazy peaks={c.peaks} onPeaks={c.peaks ? undefined : (p) => saveCallPeaks(c.id, p)} className="w-full" /></div>
        : c.recording_status === 'pending' ? <p className="mt-0.5 text-xs text-slate-500">Yozuv köçirilmoqda…</p>
        : c.recording_status === 'failed' ? <p className="mt-0.5 text-xs text-amber-700">Yozuv köçmadi</p>
        : c.recording_status === 'saved' ? <p className="mt-0.5 text-xs text-amber-700">Yozuv saqlangan, lekin oçilmadi (fayl omboriga ulanmagan)</p> : null}
      <p className="mt-0.5 text-xs text-slate-400 tabular-nums">{when(c.started_at)}{c.employee ? `, ${c.employee}` : ''}{c.line ? ` · ${c.line}` : ''}</p>
    </>
  )
}

export function LeadCalls({ leadId, calls: given }: { leadId: string; calls?: Call[] | null }) {
  const own = useCalls(given === undefined ? `lead=${leadId}` : '')
  const calls = given === undefined ? own.calls : given
  if (!calls?.length) return null
  return (
    <div className="rounded-lg border border-slate-200 p-4">
      <p className="text-base font-bold tracking-tight text-slate-900 mb-2">Qöng‘iroqlar <span className="text-sm font-medium text-slate-500 tabular-nums">{calls.length}</span></p>
      <CallList calls={calls} />
    </div>
  )
}

/** Xodim (yoki jamoa qatori a'zolari) qöng‘iroqlari — Analitikadagi yon panel ichida. ids null — xodimga boğlanmaganlar */
export function EmployeeCalls({ ids, team }: { ids: string[] | null; team?: string | null }) {
  // team — jamoa qatori: a'zolarining o'z qöng‘iroqlari + umumiy raqamdagi qöng‘iroqlar
  const { calls, err } = useCalls(`employee=${ids ? ids.join(',') : 'none'}${team ? `&team=${team}` : ''}`)
  if (ids && ids.length === 0) return <p className="text-sm text-slate-500">Bu qatorga hali xodim boğlanmagan — qöng‘iroqlar xodim qöşilgaç çiqadi.</p>
  return calls === null ? <p className="text-sm text-slate-500 inline-flex items-center gap-2"><Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />Yuklanmoqda…</p>
    : err ? <p role="alert" className="text-sm text-rose-700">Qöng‘iroqlar yuklanmadi.</p>
    : calls.length === 0 ? <p className="text-sm text-slate-500">Hali qöng‘iroq yöq. Moi zvonki ulanib, telefon şu xodimga boğlangandan keyin şu yerda çiqadi (Sozlamalar → Tashqi ulanişlar → Moi zvonki).</p>
    : <><p className="mb-3 text-sm text-slate-500">Oxirgi 50 ta, yangisi tepada. Raqam ustiga bossangiz — lid kartasi oçiladi.</p><CallList calls={calls} withContact /></>
}
