'use client'

// CRM → Qöng‘iroqlar (2026-12-12): Moi zvonki'dan saytga ko'chirilgan hamma qo'ng'iroq va yozuvlar bir joyda.
// Har qatorda: kim gaplashgan (xodim yoki jamoa — umumiy raqam), kompaniyaning qaysi raqamidan, kim bilan, qachon,
// qancha va yozuvni tinglash. Filtrlar: kim, raqam, faqat yozuvi borlar, mijoz raqami yoki ismi.

import { useCallback, useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { Loader2, PhoneIncoming, PhoneMissed, PhoneOutgoing, Search } from 'lucide-react'
import { LoadError } from '@/components/ui/load-error'
import { SelectMenu } from '@/components/ui/select-menu'
import type { Call } from '@/components/crm/LeadCalls'
import { formatPhone } from '@/lib/utils/format'
import { cn } from '@/lib/utils'
import { VoiceNote } from '@/components/crm/VoiceNote'

type Row = Call & { lead_id?: string | null; lead_stage?: string | null }

/** Qator foni — mijoz holati (egasi, 2026-12-12): lidda yöq raqam — to'q sariq, jarayon/buyurtma — yaşil, bekor — qizil */
function rowTone(c: Row): { cls: string; label: string } | null {
  if (!c.phone) return null
  if (!c.lead_id) return { cls: 'bg-orange-50/80', label: 'Lidlarda yöq raqam' }
  if (c.lead_stage === 'in_progress' || c.lead_stage === 'won') return { cls: 'bg-emerald-50/80', label: 'Lid muvaffaqiyatli' }
  if (c.lead_stage === 'lost') return { cls: 'bg-rose-50/80', label: 'Lid bekor bölgan' }
  return null
}
type Meta = { staff: { id: string; name: string }[]; teams: { id: string; name: string }[]; lines: { key: string; label: string }[] }

const dur = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
const when = (iso: string) => new Date(iso).toLocaleString('ru-RU', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Tashkent' })

export function CallsPage() {
  const [rows, setRows] = useState<Row[] | null>(null)
  const [meta, setMeta] = useState<Meta>({ staff: [], teams: [], lines: [] })
  const [more, setMore] = useState(false)
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const [who, setWho] = useState('')
  const [line, setLine] = useState('')
  const [rec, setRec] = useState(false)
  const [q, setQ] = useState('')
  const [text, setText] = useState('')
  const seq = useRef(0)

  // Qidiruv: yozib bo'lgach (350 ms) so'raladi
  useEffect(() => { const t = setTimeout(() => setQ(text.trim()), 350); return () => clearTimeout(t) }, [text])

  const load = useCallback(async (before?: string) => {
    const mine = ++seq.current
    setBusy(true)
    try {
      const p = new URLSearchParams({ all: '1' })
      if (who) p.set('who', who)
      if (line) p.set('line', line)
      if (rec) p.set('rec', '1')
      if (q) p.set('q', q)
      if (before) p.set('before', before)
      const r = await fetch(`/api/telephony/calls?${p}`, { cache: 'no-store' })
      const j = await r.json()
      if (!r.ok) throw new Error(j?.error || `HTTP ${r.status}`)
      if (mine !== seq.current) return
      setRows((prev) => (before && prev ? [...prev, ...(j.calls as Row[])] : (j.calls as Row[])))
      setMore(Boolean(j.more))
      setMeta({ staff: j.staff || [], teams: j.teams || [], lines: j.lines || [] })
      setErr('')
    } catch (e: any) {
      if (mine === seq.current) setErr(e?.message || 'Qöng‘iroqlar yuklanmadi')
    } finally {
      if (mine === seq.current) setBusy(false)
    }
  }, [who, line, rec, q])
  useEffect(() => { void load() }, [load])

  const filtered = Boolean(who || line || rec || q)

  return (
    <div className="px-4 sm:px-6 py-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">Qöng‘iroqlar</h1>
            <p className="text-sm text-slate-500">Moi zvonki yozuvlari — kim, qaysi raqamdan, kim bilan gaplaşgan</p>
          </div>
        </div>
        {busy && <Loader2 className="w-4 h-4 animate-spin text-slate-400" aria-label="Yuklanmoqda" />}
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-white p-3">
        <label className="relative block w-full sm:w-auto sm:min-w-[14rem] flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" aria-hidden="true" />
          <input type="search" value={text} onChange={(e) => setText(e.target.value)} placeholder="Mijoz raqami yoki ismi" aria-label="Qöng‘iroqni qidiriş"
            className="h-10 w-full rounded-lg border border-slate-200 bg-white pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 outline-none" />
        </label>
        {/* Telefonda uçala filtr bitta qatorda (egasi, 2026-12-12) */}
        <div className="flex w-full gap-2 sm:contents">
        <SelectMenu value={who} onChange={setWho} ariaLabel="Kim gaplaşgan" className="h-10 flex-1 min-w-0 sm:flex-none sm:min-w-[13rem]"
          options={[{ value: '', label: 'Xodimlar' }, ...meta.teams.map((t) => ({ value: `row:${t.id}`, label: `Jamoa: ${t.name}` })),
            ...meta.staff.map((s) => ({ value: s.id, label: s.name })), { value: 'none', label: 'Biriktirilmagan' }]} />
        <SelectMenu value={line} onChange={setLine} ariaLabel="Kompaniya raqami" className="h-10 flex-1 min-w-0 sm:flex-none sm:min-w-[12rem]"
          options={[{ value: '', label: 'Raqamlar' }, ...meta.lines.map((l) => ({ value: l.key, label: l.label }))]} />
        <button type="button" onClick={() => setRec((v) => !v)} aria-pressed={rec}
          className={cn('h-10 shrink-0 rounded-lg border px-2.5 sm:px-3.5 text-sm font-semibold transition-colors', rec ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-200 bg-white text-slate-800 hover:bg-slate-50')}>
          <span className="sm:hidden">Yozuvli</span><span className="max-sm:hidden">Faqat yozuvi bor</span>
        </button>
        </div>
        {filtered && (
          <button type="button" onClick={() => { setWho(''); setLine(''); setRec(false); setText('') }}
            className="h-10 rounded-lg px-3 text-sm font-medium text-slate-500 hover:bg-slate-100 hover:text-slate-900">Tozalaş</button>
        )}
      </div>

      {err && <LoadError className="mt-4" message={err} stale={Boolean(rows)} onRetry={() => load()} />}

      <div className="mt-4 rounded-xl border border-slate-200 bg-white">
        {rows === null ? (
          <p className="px-5 py-10 text-sm text-slate-500">Yuklanmoqda…</p>
        ) : rows.length === 0 ? (
          <p className="px-5 py-10 text-sm text-slate-600">
            {filtered ? 'Mos qöng‘iroq topilmadi.' : 'Hali qöng‘iroq yöq. Moi zvonki ulangaç (Sozlamalar → Tashqi ulanişlar) qöng‘iroqlar va yozuvlar şu yerda çiqadi.'}
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[64rem] text-sm">
              <thead>
                <tr className="text-slate-500">
                  <th scope="col" className="py-3 pl-5 pr-2 text-left font-medium"><span className="sr-only">Turi</span></th>
                  <th scope="col" className="py-3 px-3 text-left font-medium">Mijoz raqami</th>
                  <th scope="col" className="py-3 px-3 text-left font-medium">Mijoz</th>
                  <th scope="col" className="py-3 px-3 text-left font-medium">Kim gaplaşdi</th>
                  <th scope="col" className="py-3 px-3 text-left font-medium">Qaysi raqamdan</th>
                  <th scope="col" className="py-3 px-3 text-left font-medium">Vaqt</th>
                  <th scope="col" className="py-3 px-3 text-right font-medium">Davomiyligi</th>
                  <th scope="col" className="py-3 pl-3 pr-5 text-left font-medium">Yozuv</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((c) => {
                  const Icon = !c.answered ? PhoneMissed : c.direction === 'out' ? PhoneOutgoing : PhoneIncoming
                  const kind = `${c.direction === 'out' ? 'Çiquvçi' : 'Kiruvçi'}${c.answered ? '' : ', javobsiz'}`
                  const phone = c.phone ? (/^\+998\d{9}$/.test(c.phone) ? formatPhone(c.phone) : c.phone) : '—'
                  const tone = rowTone(c)
                  return (
                    <tr key={c.id} title={tone?.label} className={cn('border-t border-slate-100 align-middle', tone?.cls)}>
                      {/* Turi — faqat ikonka (yashil — gaplaşildi, qizil — javobsiz); nomi sichqoncha ostida va ekran o'quvçiga */}
                      <td className="py-2.5 pl-5 pr-2" title={kind}>
                        <Icon className={cn('w-4 h-4', c.answered ? 'text-emerald-600' : 'text-rose-600')} aria-label={kind} />
                      </td>
                      <td className="py-2.5 px-3 tabular-nums whitespace-nowrap">
                        {c.lead_id
                          ? <Link href={`/leads?lead=${c.lead_id}`} className="font-semibold text-slate-900 underline decoration-slate-300 underline-offset-4 hover:decoration-slate-700">{phone}</Link>
                          : <span className="font-semibold text-slate-900">{phone}</span>}
                      </td>
                      <td className="py-2.5 px-3 font-semibold text-slate-900">{c.client_name || ''}</td>
                      <td className="py-2.5 px-3 font-medium text-slate-800">{c.employee || <span className="font-normal text-amber-700">biriktirilmagan</span>}</td>
                      <td className="py-2.5 px-3 tabular-nums whitespace-nowrap text-slate-500">{c.line || '—'}</td>
                      <td className="py-2.5 px-3 tabular-nums whitespace-nowrap text-slate-500">{when(c.started_at)}</td>
                      <td className="py-2.5 px-3 text-right tabular-nums text-slate-700">{c.answered ? dur(c.duration) : '—'}</td>
                      <td className="py-2.5 pl-3 pr-5">
                        {c.audio ? <VoiceNote src={c.audio} duration={c.duration} tone="ink" className="w-64" />
                          : c.recording_status === 'pending' ? <span className="text-xs text-slate-500">köçirilmoqda…</span>
                          : c.recording_status === 'failed' ? <span className="text-xs text-amber-700">köçmadi</span>
                          : <span className="text-xs text-slate-400">yozuv yöq</span>}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
        {more && rows && rows.length > 0 && (
          <div className="border-t border-slate-100 p-3 text-center">
            <button type="button" disabled={busy} onClick={() => void load(rows[rows.length - 1].started_at)}
              className="h-10 rounded-lg border border-slate-200 px-4 text-sm font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-40">Yana körsatiş</button>
          </div>
        )}
      </div>
      <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-500" aria-label="Qator ranglari">
        <span className="inline-flex items-center gap-1.5"><i className="w-3 h-3 rounded-sm bg-orange-100 ring-1 ring-orange-200" />lidlarda yöq raqam</span>
        <span className="inline-flex items-center gap-1.5"><i className="w-3 h-3 rounded-sm bg-emerald-100 ring-1 ring-emerald-200" />jarayonda yoki buyurtma berdi</span>
        <span className="inline-flex items-center gap-1.5"><i className="w-3 h-3 rounded-sm bg-rose-100 ring-1 ring-rose-200" />bekor bölgan</span>
        <span className="inline-flex items-center gap-1.5"><i className="w-3 h-3 rounded-sm bg-white ring-1 ring-slate-200" />yangi, öylayapti va boşqa bosqiçlar</span>
      </div>
      <p className="mt-2 text-xs text-slate-400">Yozuvlar Moi zvonki'dan saytga köçiriladi va şu yerda saqlanadi. Umumiy raqamdan gaplaşilgan qöng‘iroq jamoaga yoziladi. Mijoz raqami bosilsa — lid kartasi oçiladi. Ikonka: yaşil — gaplaşildi, qizil — javobsiz; ustiga sichqonçani olib borsangiz kiruvçi yoki çiquvçi ekani yoziladi.</p>
    </div>
  )
}
