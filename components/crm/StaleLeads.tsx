'use client'

// Unutilgan lidlar (Sotuv 4): qayta bog'lanish sanasi o'tib ketgan yoki 7 kundan beri harakatsiz ochiq lidlar,
// menejer bo'yicha. Voronka hisoboti va Rahbar panelida — lib/crm/staleLeads.ts

import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { LoadError } from '@/components/ui/load-error'
import { cn } from '@/lib/utils'
import type { StaleLead, StaleLeadsData } from '@/lib/crm/staleLeads'

export function StaleLeads({ className }: { className?: string }) {
  const [data, setData] = useState<StaleLeadsData | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [tick, setTick] = useState(0)

  useEffect(() => {
    let alive = true
    setError(null)
    fetch('/api/crm/stale', { cache: 'no-store' })
      .then(async (r) => { const j = await r.json(); if (!r.ok) throw new Error(j.error || 'Yuklanmadi'); return j })
      .then((j) => { if (alive) setData(j) })
      .catch((e) => { if (alive) setError(e.message || 'Yuklanmadi') })
    return () => { alive = false }
  }, [tick])

  const groups = useMemo(() => {
    const m = new Map<string, StaleLead[]>()
    for (const l of data?.leads || []) m.set(l.manager, [...(m.get(l.manager) || []), l])
    return Array.from(m.entries())
  }, [data])

  return (
    <section aria-labelledby="stale-leads" className={className}>
      <h2 id="stale-leads" className="text-lg font-bold tracking-tight text-slate-900">Unutilgan lidlar</h2>
      {error && <LoadError className="mt-3" message={error} stale={Boolean(data)} onRetry={() => setTick((t) => t + 1)} />}
      {!data && !error && <p className="mt-3 text-sm text-slate-500">Yuklanmoqda…</p>}
      {data && (
        data.total === 0 ? (
          <p className="mt-2 text-sm text-slate-600">Hamma oçiq lid bilan işlanyapti: qayta boğlaniş sanasi ötgan yoki {data.idleDays} kundan beri harakatsiz lid yöq.</p>
        ) : (
          <>
            <p className="mt-1 text-sm text-slate-600">
              {data.total} ta oçiq lid bilan hech kim işlamayapti: {data.overdue} tasida qayta boğlaniş sanasi ötib ketgan, {data.idle} tasi {data.idleDays} kundan beri harakatsiz.
            </p>
            <div className="mt-3 overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr>
                    {['Lid', 'Bosqiç', 'Qayta boğlaniş', 'Oxirgi harakat'].map((h, i) => (
                      <th key={h} scope="col" className={cn('pb-2 font-medium text-slate-500', i === 0 ? 'text-left pr-4' : i === 1 ? 'text-left px-4' : 'text-right pl-4')}>{h}</th>
                    ))}
                  </tr>
                </thead>
                {groups.map(([manager, items]) => (
                  <tbody key={manager}>
                    <tr className="border-t border-slate-200">
                      <th scope="rowgroup" colSpan={4} className="pt-4 pb-1.5 text-left font-semibold text-slate-900">
                        {manager} <span className="font-normal text-slate-500">· {items.length}</span>
                      </th>
                    </tr>
                    {items.map((l) => (
                      <tr key={l.id} className="border-t border-slate-100">
                        <td className="py-2 pr-4">
                          <Link href={`/leads?lead=${l.id}`} className="font-medium text-slate-900 underline decoration-slate-300 underline-offset-4 hover:decoration-slate-700">{l.title}</Link>
                        </td>
                        <td className="py-2 px-4 text-slate-700">{l.stageLabel}</td>
                        <td className="py-2 pl-4 text-right whitespace-nowrap">
                          {l.overdueDays == null ? <span className="text-slate-400">—</span> : <span className="text-red-700">{l.overdueDays} kun ötdi</span>}
                        </td>
                        <td className={cn('py-2 pl-4 text-right tabular-nums whitespace-nowrap', l.idleDays >= data.idleDays ? 'text-red-700' : 'text-slate-700')}>
                          {l.idleDays === 0 ? 'bugun' : `${l.idleDays} kun oldin`}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                ))}
              </table>
            </div>
          </>
        )
      )}
    </section>
  )
}
