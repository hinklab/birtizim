'use client'

// Instagram natijasi (/leads/instagram, admin): bot qanday işlayapti — raqamda. Manba: /api/crm/ig-report (lib/crm/igReport.ts).
// Davr: 7 / 14 / 30 kun, strelkalar bilan orqaga; har körsatkiç yonida oldingi teng davr.

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { ArrowLeft, ChevronLeft, ChevronRight, ExternalLink, Loader2, RefreshCw } from 'lucide-react'
import { formatNumber } from '@/lib/utils/format'
import { cn } from '@/lib/utils'
import { manychatPage } from '@/lib/company/features'

type Period = {
  from: string; to: string; days: number
  chats: number; newChats: number; withContact: number; offHours: number; offHoursContact: number; bounced: number
  followups: number; followupReplied: number; followupContact: number
  leads: number; leadsInProgress: number; leadsLost: number; leadsWithOrder: number; leadsWon: number; ordersSum: number
}
type Day = { day: string; chats: number; newChats: number; contacts: number; offHours: number; followups: number }
type NoContact = { contactId: string; name: string | null; lastClient: string; lastAt: string; messages: number; lastFrom: string; followupAt: string | null }
type Report = {
  current: Period; previous: Period; byDay: Day[]; noContact: NoContact[]; dataSince: string | null
  work: { days: number[]; startHour: number; endHour: number }; followupOn: boolean
}

const BLOCK = 'rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden'
const today = () => new Date(Date.now() + 5 * 3600_000).toISOString().slice(0, 10)
const shiftDay = (d: string, n: number) => new Date(Date.parse(`${d}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10)
const fmtDay = (d: string) => d.slice(8, 10) + '.' + d.slice(5, 7)
const pct = (a: number, b: number) => (b ? Math.round((a / b) * 100) : 0)
const WEEKDAYS = ['Ya', 'Du', 'Se', 'Ch', 'Pa', 'Ju', 'Sh']
const hh = (h: number) => `${String(h).padStart(2, '0')}:00`
/** "Du–Sh 09:00–19:00" yoki "Du, Ça, Ju 10:00–18:00" */
function workText(w: Report['work']) {
  const order = [1, 2, 3, 4, 5, 6, 0].filter((d) => w.days.includes(d))
  const idx = order.map((d) => (d + 6) % 7)
  const run = idx.every((x, i) => i === 0 || x === idx[i - 1] + 1)
  const days = run && order.length > 2 ? `${WEEKDAYS[order[0]]}–${WEEKDAYS[order[order.length - 1]]}` : order.map((d) => WEEKDAYS[d]).join(', ')
  return `${days} ${hh(w.startHour)}–${hh(w.endHour)}`
}
const weekday = (d: string) => WEEKDAYS[new Date(`${d}T12:00:00Z`).getUTCDay()]
const timeAt = (iso: string) => {
  const d = new Date(Date.parse(iso) + 5 * 3600_000).toISOString()
  return `${d.slice(8, 10)}.${d.slice(5, 7)} ${d.slice(11, 16)}`
}

export function IgReport() {
  const [days, setDays] = useState(7)
  const [end, setEnd] = useState(today)
  const [data, setData] = useState<Report | null>(null)
  const [err, setErr] = useState('')
  const [loading, setLoading] = useState(false)

  const load = useCallback(async () => {
    setLoading(true); setErr('')
    try {
      const r = await fetch(`/api/crm/ig-report?days=${days}&end=${end}`, { cache: 'no-store' })
      const j = await r.json()
      if (!r.ok) throw new Error(j?.error || `HTTP ${r.status}`)
      setData(j)
    } catch (e: any) {
      setErr(e?.message || 'Yuklanmadi')
    } finally {
      setLoading(false)
    }
  }, [days, end])
  useEffect(() => { void load() }, [load])

  const isToday = end >= today()
  const c = data?.current, p = data?.previous
  // Oldingi davr ma'lumot boshlanişidan oldin boşlansa — taqqoslaş töliq emas
  const prevPartial = Boolean(data?.dataSince && p && p.from < data.dataSince)

  return (
    <div className="p-4 sm:p-6 space-y-4 w-full">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <Link href="/leads" className="inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-900"><ArrowLeft className="w-4 h-4" aria-hidden="true" />CRM</Link>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight text-slate-900">Instagram natijasi</h1>
          <p className="mt-0.5 text-sm text-slate-500">
            {c ? <>{fmtDay(c.from)}–{fmtDay(c.to)} · bot suhbatlari, qoldirilgan raqamlar, eslatma va buyurtmalar</> : 'Bot suhbatlari, qoldirilgan raqamlar, eslatma va buyurtmalar'}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <div className="flex rounded-xl border border-slate-200 bg-white p-0.5" role="group" aria-label="Davr">
            {[7, 14, 30].map((d) => (
              <button key={d} type="button" onClick={() => setDays(d)} aria-pressed={days === d}
                className={cn('h-9 px-3 rounded-lg text-sm font-medium', days === d ? 'bg-slate-900 text-white' : 'text-slate-600 hover:text-slate-900')}>
                {d} kun
              </button>
            ))}
          </div>
          <div className="flex items-center rounded-xl border border-slate-200 bg-white">
            <button type="button" onClick={() => setEnd((e) => shiftDay(e, -days))} aria-label="Oldingi davr" className="h-10 w-10 inline-flex items-center justify-center text-slate-600 hover:text-slate-900"><ChevronLeft className="w-4 h-4" /></button>
            <button type="button" onClick={() => setEnd((e) => { const n = shiftDay(e, days); return n > today() ? today() : n })} disabled={isToday} aria-label="Keyingi davr" className="h-10 w-10 inline-flex items-center justify-center text-slate-600 hover:text-slate-900 disabled:opacity-30"><ChevronRight className="w-4 h-4" /></button>
          </div>
          <button type="button" onClick={() => void load()} aria-label="Yangilaş" title="Yangilaş" className="h-10 w-10 rounded-xl border border-slate-200 bg-white inline-flex items-center justify-center text-slate-600 hover:text-slate-900">
            {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <RefreshCw className="w-4 h-4" />}
          </button>
        </div>
      </div>

      {err && <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-700">Yuklanmadi: {err}</p>}

      {!c || !p ? (
        <div className="py-16 flex justify-center text-slate-400"><Loader2 className="w-5 h-5 animate-spin" aria-label="Yuklanmoqda" /></div>
      ) : (
        <>
          <div className="grid gap-3 grid-cols-2 lg:grid-cols-4">
            <Stat label="Suhbatlar" value={String(c.chats)} sub={`${c.newChats} tasi yangi`} prev={`${p.chats}`} />
            <Stat label="Raqam yoki Telegram qoldirdi" value={`${c.withContact} · ${pct(c.withContact, c.chats)}%`}
              sub={`${c.chats - c.withContact} ta suhbat kontaktsiz`} prev={`${p.withContact} · ${pct(p.withContact, p.chats)}%`}
              tone={c.chats && pct(c.withContact, c.chats) < 30 ? 'amber' : 'slate'} />
            <Stat label="Ish vaqtidan taşqari boşlangan" value={`${c.offHours} · ${pct(c.offHours, c.chats)}%`}
              sub={`şulardan ${c.offHoursContact} tasi kontakt qoldirdi`} prev={`${p.offHours} · ${pct(p.offHours, p.chats)}%`} />
            {data!.followupOn && (
              <Stat label="Eslatma yuborildi" value={String(c.followups)}
                sub={`${c.followupReplied} tasi javob yozdi · ${c.followupContact} tasi kontakt qoldirdi`} prev={`${p.followups}`} />
            )}
            <Stat label="Instagram lidlari" value={String(c.leads)} sub={`${c.leadsInProgress} tasi jarayonda`} prev={`${p.leads}`} />
            <Stat label="Buyurtmaga aylandi" value={`${c.leadsWithOrder} · ${pct(c.leadsWithOrder, c.leads)}%`}
              sub={c.ordersSum ? `${formatNumber(c.ordersSum)} söm` : 'buyurtma summasi yöq'} prev={`${p.leadsWithOrder}`} tone={c.leadsWithOrder ? 'emerald' : 'slate'} />
            <Stat label="Bekor qilingan lid" value={String(c.leadsLost)} sub={`${c.leadsWon} ta yakunlangan`} prev={`${p.leadsLost}`} />
            <Stat label="Birinçi javobdan keyin ketgan" value={`${c.bounced} · ${pct(c.bounced, c.chats)}%`} sub="bitta xabar yozib, kontaktsiz jim qolgan" prev={`${p.bounced}`} />
          </div>
          <p className="text-xs text-slate-500">
            Kulrang raqam — oldingi {p.days} kun ({fmtDay(p.from)}–{fmtDay(p.to)}).
            {prevPartial && <> Suhbat ma'lumoti {data?.dataSince ? fmtDay(data.dataSince) : ''} dan bor — oldingi davr töliq emas.</>}
            {' '}Ish vaqti: {workText(data!.work)}. Kontakt — mijoz xabarida telefon raqami yoki @username, yoki lid oçilgan.
          </p>

          <div className="grid gap-4 xl:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] items-start">
            <section className={BLOCK}>
              <div className="px-5 py-3.5 border-b border-slate-100"><h2 className="text-base font-semibold text-slate-900">Kun böyiça</h2></div>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="text-xs text-slate-500 bg-slate-50/60">
                    <tr>
                      <th className="text-left font-medium px-5 py-2.5">Kun</th>
                      <th className="text-right font-medium px-3 py-2.5">Suhbat</th>
                      <th className="text-right font-medium px-3 py-2.5">Yangi</th>
                      <th className="text-right font-medium px-3 py-2.5" title="Şu kuni raqam/Telegram qoldirgan yoki lid oçilgan">Kontakt</th>
                      <th className="text-right font-medium px-3 py-2.5" title="Ish vaqtidan taşqari yozgan mijozlar">Taşqari</th>
                      {data!.followupOn && <th className="text-right font-medium px-5 py-2.5">Eslatma</th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {data!.byDay.map((d) => (
                      <tr key={d.day} className={cn(!d.chats && 'text-slate-400')}>
                        <td className="px-5 py-2.5 tabular-nums">{fmtDay(d.day)} <span className="text-slate-400">{weekday(d.day)}</span></td>
                        <td className="px-3 py-2.5 text-right tabular-nums">{d.chats || '—'}</td>
                        <td className="px-3 py-2.5 text-right tabular-nums">{d.newChats || '—'}</td>
                        <td className="px-3 py-2.5 text-right tabular-nums">{d.contacts ? <span className="font-medium text-emerald-700">{d.contacts}</span> : '—'}</td>
                        <td className="px-3 py-2.5 text-right tabular-nums">{d.offHours || '—'}</td>
                        {data!.followupOn && <td className="px-5 py-2.5 text-right tabular-nums">{d.followups || '—'}</td>}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>

            <section className={BLOCK}>
              <div className="px-5 py-3.5 border-b border-slate-100">
                <h2 className="text-base font-semibold text-slate-900">Kontaktsiz suhbatlar <span className="font-normal text-slate-400">({data!.noContact.length})</span></h2>
                <p className="text-xs text-slate-500 mt-0.5">Mijoz raqam ham, Telegram ham qoldirmagan — oxirgi xabari şu davrda. Bot javobini tekşiriş uçun.</p>
              </div>
              {data!.noContact.length === 0 ? (
                <p className="px-5 py-8 text-center text-sm text-slate-400">Kontaktsiz suhbat yöq</p>
              ) : (
                <ul className="divide-y divide-slate-100 max-h-[calc(560*var(--px))] overflow-y-auto">
                  {data!.noContact.map((n) => (
                    <li key={n.contactId} className="px-5 py-3 flex items-start gap-3">
                      <div className="min-w-0 flex-1">
                        <p className="text-sm text-slate-900 break-words">“{n.lastClient || '…'}”</p>
                        <p className="mt-0.5 text-xs text-slate-500 tabular-nums">
                          {timeAt(n.lastAt)} · {n.messages} xabar · oxirgisi {n.lastFrom === 'bot' ? 'botdan' : n.lastFrom === 'manager' ? 'menejerdan' : 'mijozdan'}
                          {n.followupAt && <> · eslatma {timeAt(n.followupAt)}</>}
                        </p>
                      </div>
                      {manychatPage() && (
                        <a href={`https://app.manychat.com/${manychatPage()}/chat/${n.contactId}`} target="_blank" rel="noreferrer"
                          className="shrink-0 h-8 px-2.5 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1">
                          Suhbat <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                        </a>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        </>
      )}
    </div>
  )
}

function Stat({ label, value, sub, prev, tone = 'slate' }: { label: string; value: string; sub: string; prev: string; tone?: 'slate' | 'amber' | 'emerald' }) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-white px-4 py-3 shadow-sm">
      <p className="text-xs text-slate-500">{label}</p>
      <p className="mt-1 flex items-baseline gap-2">
        <span className={cn('text-xl font-semibold tabular-nums', tone === 'amber' ? 'text-amber-700' : tone === 'emerald' ? 'text-emerald-700' : 'text-slate-900')}>{value}</span>
        <span className="text-xs text-slate-400 tabular-nums" title="Oldingi davr">{prev}</span>
      </p>
      <p className="mt-0.5 text-xs text-slate-500">{sub}</p>
    </div>
  )
}
