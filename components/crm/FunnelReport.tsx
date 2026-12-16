'use client'

// Voronka hisoboti — tanlangan davrda kelgan lidlar qayerda yöqolayotganini körsatadi.
// Bitta savolga javob beradi: "100 ta liddan nechtasi pulga aylandi va qolgani qayerda qoldi?"

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { ArrowLeft } from 'lucide-react'
import { LoadError } from '@/components/ui/load-error'
import { StaleLeads } from '@/components/crm/StaleLeads'
import { cn } from '@/lib/utils'
import type { FunnelReportData, FunnelRow, ManagerRow } from '@/lib/crm/funnelReport'

const PERIODS = [
  { days: 7, label: '7 kun' },
  { days: 30, label: '30 kun' },
  { days: 90, label: '90 kun' },
  { days: 365, label: 'Yil' },
] as const

const money = (n: number) => (n ? `${Math.round(n).toLocaleString('ru-RU').replace(/,/g, ' ')} söm` : '—')
const dayText = (d: number | null) => (d == null ? '—' : d < 1 ? `${Math.max(1, Math.round(d * 24))} soat` : `${d.toLocaleString('ru-RU')} kun`)
const minutes = (m: number | null) => (m == null ? '—' : m < 60 ? `${m} daq.` : m < 1440 ? `${Math.round(m / 60)} soat` : `${Math.round(m / 1440)} kun`)

export function FunnelReport() {
  const [days, setDays] = useState<number>(30)
  const [data, setData] = useState<FunnelReportData | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)

  const load = useCallback(async (d: number) => {
    setLoading(true)
    setError(null)
    try {
      const res = await fetch(`/api/crm/funnel?days=${d}`, { cache: 'no-store' })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error || 'Hisobot yuklanmadi')
      setData(json)
    } catch (e: any) {
      setError(e.message || 'Hisobot yuklanmadi')
    } finally {
      setLoading(false)
    }
  }, [])
  useEffect(() => { void load(days) }, [days, load])

  return (
    <div className="px-4 sm:px-6 py-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <Link href="/leads" className="inline-flex items-center gap-1.5 text-sm text-slate-500 hover:text-slate-900 transition-colors">
            <ArrowLeft className="w-4 h-4" aria-hidden="true" /> Lidlar
          </Link>
          <h1 className="mt-2 text-3xl font-bold tracking-tight text-slate-900">Voronka hisoboti</h1>
        </div>
        <div role="tablist" aria-label="Davr" className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5">
          {PERIODS.map((p) => (
            <button key={p.days} type="button" role="tab" aria-selected={days === p.days} onClick={() => setDays(p.days)}
              className={cn('h-9 px-3.5 rounded-md text-sm font-medium transition-colors', days === p.days ? 'bg-slate-900 text-white' : 'text-slate-600 hover:text-slate-900')}>
              {p.label}
            </button>
          ))}
        </div>
      </div>

      {error && <LoadError className="mt-6" message={error} stale={Boolean(data)} onRetry={() => load(days)} />}

      {!data && loading && <p className="mt-10 text-sm text-slate-500">Yuklanmoqda…</p>}

      {data && (
        <div className={cn('mt-5 space-y-6 transition-opacity', loading && 'opacity-50')}>
          {data.total === 0 ? (
            <p className="text-sm text-slate-600">Bu davrda lid kelmagan. Davrni kengaytirib köring.</p>
          ) : (
            <>
              {/* Uç asosiy raqam */}
              <dl className="grid gap-px overflow-hidden rounded-lg border border-slate-200 bg-slate-200 sm:grid-cols-3">
                <Figure label="Kelgan lidlar" value={String(data.total)} />
                {data.money ? (
                  <>
                    <Figure label="Lidlardan buyurtma" value={money(data.money.ordered)} note={`${data.money.orders} ta buyurtma${data.money.cancelled ? `, ${data.money.cancelled} tasi bekor qilingan` : ''}`} />
                    <Figure label="Tölangan" value={money(data.money.paid)} note={data.money.debt ? `qarz: ${money(data.money.debt)}` : 'qarz yöq'} />
                  </>
                ) : (
                  <>
                    <Figure label="Yopilgan savdo" value={money(data.wonSum)} note={`${data.wonCount} ta lid, ${data.wonShare}%`} />
                    <Figure label="Oçiq lidlar summasi" value={money(data.openSum)} note="taxminiy, lidda körsatilgan summa böyiça" />
                  </>
                )}
              </dl>

              {/* Voronka: har qadam oldingisidan qança kiçrayganini körsatadi */}
              <section aria-labelledby="funnel-steps">
                <h2 id="funnel-steps" className="text-lg font-bold tracking-tight text-slate-900">Lidlar qayerda yöqolyapti</h2>
                <ol className="mt-4 space-y-2">
                  {data.steps.map((s, i) => {
                    const prev = i > 0 ? data.steps[i - 1].count : s.count
                    const dropped = prev - s.count
                    return (
                      <li key={s.key} className="grid grid-cols-[minmax(0,11rem)_minmax(0,1fr)_auto] items-center gap-3 text-sm">
                        <span className="truncate text-slate-700">{s.label}</span>
                        <span className="h-7 rounded bg-slate-100" aria-hidden="true">
                          <span className="block h-full rounded bg-slate-900" style={{ width: `${Math.max(s.share, s.count ? 1.5 : 0)}%` }} />
                        </span>
                        <span className="w-36 text-right tabular-nums text-slate-900">
                          <span className="font-semibold">{s.count}</span>
                          <span className="text-slate-500"> · {s.share}%</span>
                          {i > 0 && dropped > 0 && <span className="block text-xs text-slate-500">−{dropped} ta</span>}
                        </span>
                      </li>
                    )
                  })}
                </ol>
              </section>

              {/* Bosqiçda turiş: lid har bosqiçda qança turadi va u yerdan qayerga ketadi (lid tarixidan) */}
              {data.flow.length > 0 && (
                <section aria-labelledby="funnel-flow">
                  <h2 id="funnel-flow" className="text-lg font-bold tracking-tight text-slate-900">Bosqiçlarda qança turadi</h2>
                  <p className="mt-1 text-sm text-slate-600">Har bosqiçga nechta lid kirgani, u yerda qança turgani (mediana) va keyin qayerga ketgani.</p>
                  <Table head={['Bosqiç', 'Kirgan', 'Turiş', 'Keyingisiga ötgan', 'Bekor qilingan', 'Hozir şu yerda']}>
                    {data.flow.map((f) => (
                      <tr key={f.key} className="border-t border-slate-200">
                        <td className="py-2.5 pr-4 text-slate-900">{f.label}</td>
                        <Num>{f.entered}</Num>
                        <Num>{dayText(f.medianDays)}</Num>
                        <Num>{f.movedOn}</Num>
                        <Num>{f.lost ? <span className="text-red-700">{f.lost} · {Math.round((f.lost / f.entered) * 100)}%</span> : 0}</Num>
                        <Num>{f.still}</Num>
                      </tr>
                    ))}
                  </Table>
                </section>
              )}

              {/* Hozir oçiq turgan lidlar bosqiçlar böyiça */}
              <section aria-labelledby="funnel-open">
                <h2 id="funnel-open" className="text-lg font-bold tracking-tight text-slate-900">Hozir oçiq lidlar</h2>
                <Table head={['Bosqiç', 'Lidlar', 'Summa']}>
                  {data.stages.map((s) => (
                    <tr key={s.key} className="border-t border-slate-200">
                      <td className="py-2.5 pr-4 text-slate-900">{s.label}</td>
                      <Num>{s.count}</Num>
                      <Num>{money(s.sum)}</Num>
                    </tr>
                  ))}
                </Table>
              </section>

              <section aria-labelledby="funnel-sources">
                  <h2 id="funnel-sources" className="text-lg font-bold tracking-tight text-slate-900">Manbalar</h2>
                  <Breakdown rows={data.sources} first="Manba" />
              </section>

              {/* Yöqotiş tahlili (Sotuv 3): sabab → qaysi bosqiçdan, qaysi manba va menejerda köp */}
              <section aria-labelledby="funnel-lost">
                  <h2 id="funnel-lost" className="text-lg font-bold tracking-tight text-slate-900">Nega bekor bölyapti</h2>
                  {data.lostReasons.length === 0 ? (
                    <p className="mt-3 text-sm text-slate-600">Bu davrda bekor bölgan lid yöq.</p>
                  ) : (
                    <>
                      <p className="mt-1 text-sm text-slate-600">
                        {data.lostReasons.reduce((s, r) => s + r.count, 0)} ta lid bekor qilingan. Har sabab qaysi bosqiçdan, qaysi manba va menejerda köp.
                      </p>
                      <Table head={['Sabab', 'Lidlar', 'Qaysi bosqiçdan', 'Manba', 'Menejer']}>
                        {data.lostReasons.map((r) => (
                          <tr key={r.label} className="border-t border-slate-200 align-top">
                            <td className="py-2.5 pr-4 text-slate-900">{r.label}</td>
                            <Num>{r.count} <span className="text-slate-500">· {r.share}%</span></Num>
                            <Parts items={r.fromStages} />
                            <Parts items={r.sources} />
                            <Parts items={r.managers} />
                          </tr>
                        ))}
                      </Table>
                      {data.lostMonths.length > 1 && (
                        <>
                          <h3 className="mt-5 text-sm font-semibold text-slate-900">Oyma-oy</h3>
                          <Table head={['Oy', 'Kelgan', 'Bekor', 'Ulushi']}>
                            {data.lostMonths.map((m) => (
                              <tr key={m.month} className="border-t border-slate-200">
                                <td className="py-2.5 pr-4 text-slate-900">{monthLabel(m.month)}</td>
                                <Num>{m.leads}</Num>
                                <Num>{m.lost}</Num>
                                <Num>{m.share}%</Num>
                              </tr>
                            ))}
                          </Table>
                        </>
                      )}
                    </>
                  )}
              </section>

              <section aria-labelledby="funnel-managers">
                <h2 id="funnel-managers" className="text-lg font-bold tracking-tight text-slate-900">Menejerlar</h2>
                <Breakdown rows={data.managers} first="Menejer" withFirstContact />
              </section>
            </>
          )}
          {/* Hozir unutilgan lidlar — davrga bog'liq emas, shuning uchun davrda lid kelmagan bo'lsa ham ko'rinadi (Sotuv 4) */}
          <StaleLeads />
        </div>
      )}
    </div>
  )
}

function Figure({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <div className="bg-white px-5 py-4">
      <dt className="text-sm text-slate-600">{label}</dt>
      <dd className="mt-1 text-2xl font-semibold tracking-tight tabular-nums text-slate-900">{value}</dd>
      {note && <dd className="mt-0.5 text-xs text-slate-500">{note}</dd>}
    </div>
  )
}

function Table({ head, children }: { head: string[]; children: React.ReactNode }) {
  return (
    <div className="mt-3 overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr>
            {head.map((h, i) => (
              <th key={h} scope="col" className={cn('pb-2 font-medium text-slate-500', i === 0 ? 'text-left pr-4' : 'text-right pl-4')}>{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  )
}

const MONTHS = ['yanvar', 'fevral', 'mart', 'aprel', 'may', 'iyun', 'iyul', 'avgust', 'sentabr', 'oktabr', 'noyabr', 'dekabr']
const monthLabel = (ym: string) => `${MONTHS[Number(ym.slice(5, 7)) - 1] ?? ym} ${ym.slice(0, 4)}`

/** "Jarayon 3, Yangi 1" — kesim ichidagi eng köp qiymatlar */
function Parts({ items }: { items: { label: string; count: number }[] }) {
  return (
    <td className="py-2.5 pl-4 text-right text-slate-700">
      {items.map((i) => (
        <span key={i.label} className="block whitespace-nowrap">{i.label} <span className="tabular-nums text-slate-500">{i.count}</span></span>
      ))}
    </td>
  )
}

function Num({ children }: { children: React.ReactNode }) {
  return <td className="py-2.5 pl-4 text-right tabular-nums text-slate-900 whitespace-nowrap">{children}</td>
}

function Breakdown({ rows, first, withFirstContact }: { rows: (FunnelRow | ManagerRow)[]; first: string; withFirstContact?: boolean }) {
  return (
    <Table head={[first, 'Lidlar', 'Oçiq', 'Sotildi', 'Bekor', 'Konversiya', ...(withFirstContact ? ['Birinçi aloqa'] : []), 'Savdo']}>
      {rows.map((r) => (
        <tr key={r.name} className="border-t border-slate-200">
          <td className="py-2.5 pr-4 text-slate-900">{r.name}</td>
          <Num>{r.leads}</Num>
          <Num>{r.open}</Num>
          <Num>{r.won}</Num>
          <Num>{r.lost}</Num>
          <Num>{r.conversion}%</Num>
          {withFirstContact && <Num>{minutes((r as ManagerRow).firstContactMin)}</Num>}
          <Num>{money(r.wonSum)}</Num>
        </tr>
      ))}
    </Table>
  )
}
