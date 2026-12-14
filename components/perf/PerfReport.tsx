'use client'

// Qotişlar hisoboti (admin, 2026-12-14, tezlik 4-bosqiç): xodimlar brauzeridan yiğilgan qotiş va sekin so'rovlar —
// kimda, qaysi sahifada, nimadan. Ma'lumot — /api/perf (jadval perf_events). Profil → «Bu kompyuter» ostida turadi,
// oçilganda yuklanadi.

import { useCallback, useState } from 'react'
import { Activity, Loader2 } from 'lucide-react'
import { SelectMenu } from '@/components/ui/select-menu'

type Group = { name: string; count: number; avg: number; max: number; kinds: Record<string, number> }
type Row = { id: number; created_at: string; kind: string; page: string; duration_ms: number; detail: string | null; who: string }
type Data = {
  ready: boolean; days?: number; total?: number
  byEmployee?: Group[]; byPage?: Group[]; byKind?: Group[]; recent?: Row[]
  devices?: { who: string; device: { cores?: number | null; memory?: number | null; net?: string | null; screen?: string | null; rtt?: number | null; downlink?: number | null } }[]
}

const KIND: Record<string, string> = { longtask: 'Sahifa qotdi', input: 'Bosişga keç javob', request: 'Sekin so‘rov' }
const sec = (ms: number) => (ms >= 1000 ? `${(ms / 1000).toFixed(1)} s` : `${ms} ms`)
const when = (iso: string) => new Date(iso).toLocaleString('ru-RU', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Tashkent' })

export function PerfReport() {
  const [days, setDays] = useState('7')
  const [data, setData] = useState<Data | null>(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const load = useCallback(async (d: string) => {
    setBusy(true); setErr('')
    try {
      const r = await fetch(`/api/perf?days=${d}`, { cache: 'no-store' })
      const j = await r.json().catch(() => ({}))
      if (!r.ok) throw new Error(j?.error || `HTTP ${r.status}`)
      setData(j as Data)
    } catch (e: any) { setErr(e?.message || 'Yuklanmadi') } finally { setBusy(false) }
  }, [])

  const dev = new Map((data?.devices || []).map((x) => [x.who, x.device]))
  const table = (title: string, rows: Group[] | undefined, first: string, extra?: (g: Group) => string) => (
    <div>
      <h3 className="text-sm font-semibold text-slate-900">{title}</h3>
      <div className="mt-2 overflow-x-auto rounded-lg border border-slate-200">
        <table className="w-full min-w-[28rem] text-sm">
          <thead>
            <tr className="text-left text-slate-500">
              <th scope="col" className="px-3 py-2 font-medium">{first}</th>
              <th scope="col" className="px-3 py-2 text-right font-medium">Soni</th>
              <th scope="col" className="px-3 py-2 text-right font-medium">O‘rtaça</th>
              <th scope="col" className="px-3 py-2 text-right font-medium">Eng uzuni</th>
              {extra && <th scope="col" className="px-3 py-2 font-medium">Kompyuter</th>}
            </tr>
          </thead>
          <tbody>
            {(rows || []).map((g) => (
              <tr key={g.name} className="border-t border-slate-100">
                <td className="px-3 py-2 text-slate-900 break-all">{KIND[g.name] || g.name}</td>
                <td className="px-3 py-2 text-right tabular-nums text-slate-900">{g.count}</td>
                <td className="px-3 py-2 text-right tabular-nums text-slate-700">{sec(g.avg)}</td>
                <td className="px-3 py-2 text-right tabular-nums text-slate-700">{sec(g.max)}</td>
                {extra && <td className="px-3 py-2 text-xs text-slate-500">{extra(g)}</td>}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )

  return (
    <section className="rounded-xl border border-slate-200 bg-white">
      <details onToggle={(e) => { if ((e.currentTarget as HTMLDetailsElement).open && !data && !busy) void load(days) }}>
        <summary className="cursor-pointer select-none list-none px-6 py-5 flex items-start gap-3">
          <span className="w-9 h-9 shrink-0 rounded-lg bg-slate-100 text-slate-600 flex items-center justify-center" aria-hidden="true"><Activity className="w-[18px] h-[18px]" /></span>
          <span>
            <span className="block text-base font-semibold text-slate-900">Qotişlar hisoboti</span>
            <span className="mt-0.5 block text-sm text-slate-500 max-w-prose">Xodimlar kompyuterida sayt qaçon va qayerda qotgani. Faqat admin köradi.</span>
          </span>
        </summary>
        <div className="px-6 pb-6 space-y-5 border-t border-slate-100 pt-5">
          <div className="flex items-center gap-3">
            <SelectMenu value={days} ariaLabel="Davr" className="h-9 w-40" onChange={(v) => { setDays(v); void load(v) }}
              options={[{ value: '1', label: 'Oxirgi 1 kun' }, { value: '7', label: 'Oxirgi 7 kun' }, { value: '30', label: 'Oxirgi 30 kun' }]} />
            {busy && <Loader2 className="w-4 h-4 animate-spin text-slate-400" aria-label="Yuklanmoqda" />}
            {data?.ready && <span className="text-sm text-slate-500">Jami {data.total} ta yozuv</span>}
          </div>
          {err && <p role="alert" className="text-sm font-medium text-rose-600">{err}</p>}
          {data && !data.ready && (
            <p className="text-sm text-slate-600">Jurnal jadvali hali yaratilmagan. Bazada <code className="rounded bg-slate-100 px-1">supabase/birtizim/10_perf_events.sql</code> faylini işga tuşiring — şundan keyin yozuvlar yiğila boşlaydi.</p>
          )}
          {data?.ready && data.total === 0 && <p className="text-sm text-slate-600">Bu davrda qotiş yozilmagan.</p>}
          {data?.ready && (data.total || 0) > 0 && (
            <>
              {table('Turi bo‘yiça', data.byKind, 'Nima böldi')}
              {table('Xodim bo‘yiça', data.byEmployee, 'Xodim', (g) => {
                const d = dev.get(g.name)
                return d ? [d.cores ? `${d.cores} yadro` : '', d.memory ? `${d.memory} GB` : '', d.net ? `internet: ${d.net}` : '', d.rtt ? `javob ${d.rtt} ms` : '', d.downlink ? `${d.downlink} Mbit/s` : '', d.screen || ''].filter(Boolean).join(' · ') : ''
              })}
              {table('Sahifa bo‘yiça', data.byPage, 'Sahifa')}
              <div>
                <h3 className="text-sm font-semibold text-slate-900">Oxirgi yozuvlar</h3>
                <ul className="mt-2 divide-y divide-slate-100 rounded-lg border border-slate-200 text-sm">
                  {(data.recent || []).slice(0, 25).map((r) => (
                    <li key={r.id} className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5 px-3 py-2">
                      <span className="tabular-nums text-slate-500">{when(r.created_at)}</span>
                      <span className="font-medium text-slate-900">{r.who}</span>
                      <span className="text-slate-700">{KIND[r.kind] || r.kind} — {sec(r.duration_ms)}</span>
                      <span className="text-slate-500 break-all">{r.page}{r.detail ? ` · ${r.detail}` : ''}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </>
          )}
        </div>
      </details>
    </section>
  )
}
