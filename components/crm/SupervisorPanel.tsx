'use client'

// Call center rahbari paneli (/leads/rahbar, 2026-12-12; docs/REJA-cc-rahbar-paneli.md, 1-bosqich).
// Yuqoridan pastga: hozirgi holat → bugungi natija → operatorlar (amallar bilan) → kutayotgan lidlar va oy voronkasi.
// Ma'lumot /api/crm/supervisor dan, har 30 soniyada yangilanadi. Admin shu yerda rahbarni va gaplashish maqsadini belgilaydi.

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { ArrowLeft, ArrowRightLeft, Loader2 } from 'lucide-react'
import { LoadError } from '@/components/ui/load-error'
import { Modal } from '@/components/ui/modal'
import { SelectMenu } from '@/components/ui/select-menu'
import { hm } from '@/components/crm/TalkTime'
import { cn } from '@/lib/utils'
import { formatPhone } from '@/lib/utils/format'

type Op = {
  id: string; name: string; off: boolean; supervisor: boolean; open: number; overdue: number
  today: { leads: number; contacted: number; progress: number; lost: number; won: number }
  replyMin: number | null; talkMin: number; talkNote: { reason: string; note: string | null } | null
}
type Data = {
  access: { admin: boolean; supervisor: boolean }; today: string; workDay: boolean; talkTarget: number; talkReady: boolean
  team: { supervisors: string[]; talk_min: number }
  live: { waiting: { id: string; title: string; assignee: string | null; min: number }[]; waitingCount: number; late: number; limit: number; overdue: number; unassigned: number }
  totals: Op['today']
  operators: Op[]
  funnel: { leads: number; contacted: number; thinking: number; progress: number; won: number; lost: number }
}

const CARD = 'rounded-xl border border-slate-200 bg-white p-5'
const waitText = (m: number) => (m < 60 ? `${m} daq` : m < 1440 ? `${Math.floor(m / 60)} s ${m % 60} daq` : `${Math.floor(m / 1440)} kun`)
const title = (t: string) => (/^\+998\d{9}$/.test(t) ? formatPhone(t) : t)

export function SupervisorPanel() {
  const [data, setData] = useState<Data | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [actErr, setActErr] = useState<string | null>(null)
  const [move, setMove] = useState<Op | null>(null)

  const load = useCallback(async () => {
    try {
      const r = await fetch('/api/crm/supervisor', { cache: 'no-store' })
      const j = await r.json()
      if (!r.ok) throw new Error(j.error || 'Panel yuklanmadi')
      setData(j); setError(null)
    } catch (e: any) { setError(e.message || 'Panel yuklanmadi') }
  }, [])
  useEffect(() => {
    void load()
    const i = window.setInterval(() => { if (document.visibilityState === 'visible') void load() }, 30_000)
    return () => window.clearInterval(i)
  }, [load])

  const act = async (key: string, body: Record<string, unknown>) => {
    setBusy(key); setActErr(null)
    try {
      const r = await fetch('/api/crm/supervisor', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
      const j = await r.json().catch(() => ({}))
      if (!r.ok) throw new Error(j.error || 'Bajarilmadi')
      await load()
      return true
    } catch (e: any) { setActErr(e.message); return false } finally { setBusy(null) }
  }

  return (
    <div className="px-4 sm:px-6 py-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <Link href="/leads" aria-label="Lidlar" className="h-9 w-9 rounded-lg border border-slate-200 bg-white inline-flex items-center justify-center text-slate-500 hover:text-slate-900">
            <ArrowLeft className="w-4 h-4" aria-hidden="true" />
          </Link>
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">Rahbar paneli</h1>
            <p className="text-sm text-slate-500">Call center · bugun{data && !data.workDay ? ' (dam olish kuni)' : ''}</p>
          </div>
        </div>
      </div>

      {error && <LoadError className="mt-4" message={error} stale={Boolean(data)} onRetry={load} />}
      {actErr && <p role="alert" className="mt-4 text-sm text-rose-700">{actErr}</p>}
      {!data && !error && <p className="mt-10 text-sm text-slate-500">Yuklanmoqda…</p>}

      {data && (
        <div className="mt-4 grid grid-cols-1 gap-4 xl:grid-cols-4">
          {/* 1. Hozirgi holat */}
          <section className={cn(CARD, 'xl:col-span-2')} aria-label="Hozirgi holat">
            <h2 className="text-base font-semibold text-slate-900">Hozirgi holat</h2>
            <dl className="mt-4 grid grid-cols-3 gap-4">
              <Stat label="Yangi sörovda kutmoqda" value={data.live.waitingCount}
                sub={data.live.late ? `${data.live.late} tasi ${data.live.limit} daqiqadan oşdi` : `hammasi ${data.live.limit} daqiqa içida`} tone={data.live.late ? 'bad' : 'ok'} />
              <Stat label="Muddati ötgan majburiyat" value={data.live.overdue} tone={data.live.overdue ? 'bad' : 'ok'} />
              <Stat label="Biriktirilmagan lid" value={data.live.unassigned} tone={data.live.unassigned ? 'warn' : 'ok'} />
            </dl>
          </section>

          {/* 2. Bugungi natija */}
          <section className={cn(CARD, 'xl:col-span-2')} aria-label="Bugungi natija">
            <h2 className="text-base font-semibold text-slate-900">Bugungi natija</h2>
            <dl className="mt-4 grid grid-cols-5 gap-4">
              <Stat label="Kelgan lid" value={data.totals.leads} />
              <Stat label="Boğlanildi" value={data.totals.contacted} />
              <Stat label="Jarayonga ötdi" value={data.totals.progress} />
              <Stat label="Buyurtma" value={data.totals.won} tone={data.totals.won ? 'good' : undefined} />
              <Stat label="Bekor böldi" value={data.totals.lost} />
            </dl>
          </section>

          {/* 3. Operatorlar */}
          <section className={cn(CARD, 'xl:col-span-4')} aria-label="Operatorlar">
            <h2 className="text-base font-semibold text-slate-900">Operatorlar</h2>
            <div className="mt-3 -mx-5 overflow-x-auto">
              <table className="w-full min-w-[64rem] text-sm">
                <thead>
                  <tr className="text-slate-500">
                    <th scope="col" className="pb-2 pl-5 pr-3 text-left font-medium">Operator</th>
                    <th scope="col" className="pb-2 px-3 text-left font-medium">Holat</th>
                    <th scope="col" className="pb-2 px-3 text-right font-medium">Oçiq lid</th>
                    <th scope="col" className="pb-2 px-3 text-right font-medium">Kechikkan</th>
                    <th scope="col" className="pb-2 px-3 text-right font-medium" title="Bugun tuşgan lidlar">Bugun: lid</th>
                    <th scope="col" className="pb-2 px-3 text-right font-medium">Boğlandi</th>
                    <th scope="col" className="pb-2 px-3 text-right font-medium">Jarayon</th>
                    <th scope="col" className="pb-2 px-3 text-right font-medium">Buyurtma</th>
                    <th scope="col" className="pb-2 px-3 text-right font-medium">Bekor</th>
                    <th scope="col" className="pb-2 px-3 text-right font-medium" title="Lid tuşgandan birinçi natijagaça, mediana (bugun)">Javob</th>
                    <th scope="col" className="pb-2 px-3 text-left font-medium" title={`Maqsad — kuniga ${hm(data.talkTarget)}`}>Gaplaşdi</th>
                    <th scope="col" className="pb-2 pl-3 pr-5 text-right font-medium"><span className="sr-only">Amallar</span></th>
                  </tr>
                </thead>
                <tbody>
                  {data.operators.map((o) => (
                    <tr key={o.id} className={cn('border-t border-slate-100', o.off && 'text-slate-400')}>
                      <th scope="row" className="py-2.5 pl-5 pr-3 text-left font-medium text-slate-900 whitespace-nowrap">
                        {o.name}{o.supervisor && <span className="ml-2 rounded bg-slate-100 px-1.5 py-px text-xs font-medium text-slate-600">rahbar</span>}
                      </th>
                      <td className="py-2.5 px-3">
                        <button type="button" disabled={busy === `off-${o.id}`} onClick={() => void act(`off-${o.id}`, { action: 'day_off', employeeId: o.id, off: !o.off })}
                          aria-pressed={!o.off} title={o.off ? 'Bugun yöq — bosilsa işga qaytadi' : 'Işda — bosilsa «bugun yöq» böladi (lid tuşmaydi, muddat sanalmaydi)'}
                          className={cn('h-8 rounded-full px-3 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors',
                            o.off ? 'bg-slate-100 text-slate-600 hover:bg-slate-200' : 'bg-emerald-100 text-emerald-800 hover:bg-emerald-200')}>
                          <span className={cn('h-1.5 w-1.5 rounded-full', o.off ? 'bg-slate-400' : 'bg-emerald-600')} aria-hidden="true" />
                          {o.off ? 'Bugun yöq' : 'Işda'}
                        </button>
                      </td>
                      <td className="py-2.5 px-3 text-right tabular-nums text-slate-900">{o.open}</td>
                      <td className="py-2.5 px-3 text-right tabular-nums">{o.overdue ? <span className="font-semibold text-rose-700">{o.overdue}</span> : 0}</td>
                      <td className="py-2.5 px-3 text-right tabular-nums">{o.today.leads}</td>
                      <td className="py-2.5 px-3 text-right tabular-nums">{o.today.contacted}</td>
                      <td className="py-2.5 px-3 text-right tabular-nums">{o.today.progress}</td>
                      <td className="py-2.5 px-3 text-right tabular-nums">{o.today.won ? <span className="font-semibold text-emerald-700">{o.today.won}</span> : 0}</td>
                      <td className="py-2.5 px-3 text-right tabular-nums">{o.today.lost}</td>
                      <td className="py-2.5 px-3 text-right tabular-nums">{o.replyMin === null ? '—' : waitText(o.replyMin)}</td>
                      <td className="py-2.5 px-3">
                        <span className={cn('tabular-nums font-medium', o.talkMin >= data.talkTarget ? 'text-emerald-700' : 'text-slate-900')}>{hm(o.talkMin)}</span>
                        <span className="text-slate-400"> / {hm(data.talkTarget)}</span>
                        {o.talkNote && (
                          <span className="block max-w-[18rem] truncate text-xs text-slate-500" title={[o.talkNote.reason, o.talkNote.note].filter(Boolean).join(' — ')}>
                            Sabab: {o.talkNote.reason}{o.talkNote.note ? ` — ${o.talkNote.note}` : ''}
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 pl-3 pr-5 text-right">
                        <button type="button" disabled={!o.open} onClick={() => setMove(o)}
                          className="h-8 rounded-lg border border-slate-200 px-2.5 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5 hover:bg-slate-50 disabled:opacity-40">
                          <ArrowRightLeft className="w-3.5 h-3.5" aria-hidden="true" />Lidlarini ötkaziş
                        </button>
                      </td>
                    </tr>
                  ))}
                  {data.operators.length === 0 && <tr><td colSpan={12} className="px-5 py-6 text-slate-500">Menejer yoki operator yöq.</td></tr>}
                </tbody>
              </table>
            </div>
            <p className="mt-3 text-xs text-slate-400">
              Gaplaşiş vaqti — Moi zvonki qöng‘iroqlaridan (javob berilganlari). Maqsadga yetmagan operator sababni Lidlar sahifasida yozadi.
              {!data.talkReady && ' Sabablar jadvali hali bazaga qöyilmagan.'}
            </p>
          </section>

          {/* 4. Kutayotgan lidlar */}
          <section className={cn(CARD, 'xl:col-span-2')} aria-label="Yangi sörovda kutayotgan lidlar">
            <h2 className="text-base font-semibold text-slate-900">Yangi sörovda kutayotganlar <span className="font-normal text-slate-500">· {data.live.waitingCount}</span></h2>
            {data.live.waiting.length === 0 ? <p className="mt-3 text-sm text-slate-500">Kutayotgan lid yöq.</p> : (
              <ul className="mt-2 divide-y divide-slate-100 max-h-80 overflow-y-auto">
                {data.live.waiting.map((w) => (
                  <li key={w.id}>
                    <Link href={`/leads?lead=${w.id}`} className="flex items-center justify-between gap-4 py-2.5 text-sm hover:bg-slate-50 -mx-2 px-2 rounded-lg">
                      <span className="min-w-0">
                        <span className="font-medium tabular-nums text-slate-900">{title(w.title)}</span>
                        <span className={cn('ml-2', w.assignee ? 'text-slate-500' : 'text-amber-700')}>{w.assignee || 'biriktirilmagan'}</span>
                      </span>
                      <span className={cn('shrink-0 tabular-nums', w.min > data.live.limit ? 'font-semibold text-rose-700' : 'text-slate-600')}>{waitText(w.min)}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {/* 5. Oy voronkasi */}
          <section className={cn(CARD, 'xl:col-span-2')} aria-label="Oy voronkasi">
            <h2 className="text-base font-semibold text-slate-900">Şu oy voronkasi</h2>
            <ol className="mt-4 space-y-3">
              {[
                { k: 'Kelgan lid', v: data.funnel.leads },
                { k: 'Boğlanildi', v: data.funnel.contacted },
                { k: 'Öylab köraman va undan keyin', v: data.funnel.thinking },
                { k: 'Jarayon', v: data.funnel.progress },
                { k: 'Buyurtma berdi', v: data.funnel.won },
              ].map((s) => (
                <li key={s.k}>
                  <div className="flex items-baseline justify-between text-sm">
                    <span className="text-slate-700">{s.k}</span>
                    <span className="tabular-nums font-semibold text-slate-900">{s.v}
                      <span className="ml-2 font-normal text-slate-400">{data.funnel.leads ? `${Math.round((s.v / data.funnel.leads) * 100)}%` : ''}</span>
                    </span>
                  </div>
                  <div className="mt-1 h-2 rounded-full bg-slate-100 overflow-hidden">
                    <div className="h-full rounded-full bg-[#373435]" style={{ width: `${data.funnel.leads ? Math.max(1, (s.v / data.funnel.leads) * 100) : 0}%` }} />
                  </div>
                </li>
              ))}
            </ol>
            <p className="mt-3 text-xs text-slate-400">Şu oyda kelgan lidlar, hozirgi bosqiçi böyiça. Bekor bölgan: {data.funnel.lost}.</p>
          </section>

          {/* Admin: rahbar va maqsad */}
          {data.access.admin && <TeamSettings data={data} saving={busy === 'team'} onSave={(v) => act('team', { action: 'save_team', ...v })} />}
        </div>
      )}

      {move && data && (
        <MoveDialog from={move} operators={data.operators.filter((o) => o.id !== move.id && !o.off)} busy={busy === 'move'}
          onClose={() => setMove(null)}
          onMove={async (to) => { if (await act('move', { action: 'reassign', from: move.id, to })) setMove(null) }} />
      )}
    </div>
  )
}

function Stat({ label, value, sub, tone }: { label: string; value: number; sub?: string; tone?: 'ok' | 'bad' | 'warn' | 'good' }) {
  return (
    <div className="border-l-2 border-slate-200 pl-3">
      <dd className={cn('text-3xl font-semibold tracking-tight tabular-nums', tone === 'bad' ? 'text-rose-700' : tone === 'warn' ? 'text-amber-700' : tone === 'good' ? 'text-emerald-700' : 'text-slate-900')}>{value}</dd>
      <dt className="mt-0.5 text-sm text-slate-500">{label}</dt>
      {sub && <p className={cn('text-xs', tone === 'bad' ? 'text-rose-700' : 'text-slate-400')}>{sub}</p>}
    </div>
  )
}

function MoveDialog({ from, operators, busy, onClose, onMove }: { from: Op; operators: Op[]; busy: boolean; onClose: () => void; onMove: (to: string) => void }) {
  const [to, setTo] = useState('')
  return (
    <Modal isOpen onClose={onClose} contentClassName="max-w-md bg-white overflow-visible">
      <div className="px-6 py-5">
        <h2 className="text-lg font-semibold tracking-tight text-slate-900">Lidlarni ötkaziş</h2>
        <p className="mt-1 text-sm text-slate-600">{from.name}ning <b className="tabular-nums">{from.open}</b> ta oçiq lidi tanlangan operatorga ötadi. Yopilgan lidlar özida qoladi.</p>
        <div className="mt-4">
          <SelectMenu value={to} onChange={setTo} ariaLabel="Qabul qiluvçi operator"
            options={[{ value: '', label: 'Operatorni tanlang' }, ...operators.map((o) => ({ value: o.id, label: `${o.name} · ${o.open} oçiq` }))]} />
        </div>
        <div className="mt-6 flex justify-end gap-2">
          <button type="button" onClick={onClose} className="h-10 px-4 rounded-lg text-sm font-medium text-slate-600 hover:bg-slate-100">Bekor</button>
          <button type="button" disabled={!to || busy} onClick={() => onMove(to)}
            className="h-10 px-4 rounded-lg bg-slate-900 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-40 inline-flex items-center gap-2">
            {busy && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}Ötkaziş
          </button>
        </div>
      </div>
    </Modal>
  )
}

function TeamSettings({ data, saving, onSave }: { data: Data; saving: boolean; onSave: (v: { supervisors: string[]; talk_min: number }) => void }) {
  const [sup, setSup] = useState(data.team.supervisors[0] || '')
  const [talk, setTalk] = useState(String(data.team.talk_min))
  const n = Math.floor(Number(talk))
  const ok = Number.isFinite(n) && n >= 0 && n <= 600
  const dirty = sup !== (data.team.supervisors[0] || '') || n !== data.team.talk_min
  return (
    <section className={cn(CARD, 'xl:col-span-4')} aria-label="Jamoa sozlamasi">
      <h2 className="text-base font-semibold text-slate-900">Sozlama <span className="font-normal text-slate-500">· faqat admin köradi</span></h2>
      <div className="mt-4 flex flex-wrap items-end gap-4">
        <div className="w-72">
          <p className="mb-1.5 text-sm font-medium text-slate-800">Call center rahbari</p>
          <SelectMenu value={sup} onChange={setSup} ariaLabel="Call center rahbari"
            options={[{ value: '', label: 'Tanlanmagan' }, ...data.operators.map((o) => ({ value: o.id, label: o.name }))]} />
        </div>
        <label className="block">
          <span className="mb-1.5 block text-sm font-medium text-slate-800">Kunlik gaplaşiş maqsadi, daqiqa</span>
          <input value={talk} onChange={(e) => setTalk(e.target.value)} inputMode="numeric" aria-invalid={!ok}
            className={cn('h-10 w-32 rounded-lg border bg-white px-3 text-sm tabular-nums', ok ? 'border-slate-200' : 'border-rose-400')} />
        </label>
        <button type="button" disabled={!dirty || !ok || saving} onClick={() => onSave({ supervisors: sup ? [sup] : [], talk_min: n })}
          className="h-10 px-4 rounded-lg bg-slate-900 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-40 inline-flex items-center gap-2">
          {saving && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}Saqlaş
        </button>
      </div>
      <p className="mt-3 text-xs text-slate-400">Rahbar öz rolida qoladi; unga şu panel oçiladi, hamma lidlar va yozişmalar körinadi, lidni boşqa operatorga ötkaza oladi. Moliya va reja sozlamalari oçilmaydi.</p>
    </section>
  )
}
