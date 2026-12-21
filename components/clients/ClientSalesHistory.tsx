'use client'

// Mijoz kartasidagi "Sotuv tarixi": shu mijozning murojaatlari (lidlar) va buyurtmalari bitta ro'yxatda, eng yangisi
// tepada. Lid — qayerdan kelgani, nima sörgani, qanday tugagani (sabab yoki summa), mas'ul; buyurtma — raqami, bosqiçi,
// summasi va qarzi. Ma'lumot: /api/clients/history. Lid mijozga boğlanadi: lid kartasida "Mijozga boğlaş" yoki sotuv
// yopilganda bazadagi mos mijozga avtomatik.

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { Loader2 } from 'lucide-react'
import { cn } from '@/lib/utils'
import { formatNumber } from '@/lib/utils/format'
import { LoadError } from '@/components/ui/load-error'
import { ORDER_STAGE_FOR_LEAD, normalizeStageConfig, type StageConfig, type LeadStage } from '@/lib/crm/stages'
import { normalizeLeadForm, visibleFields, type LeadField } from '@/lib/crm/fields'

type HLead = {
  id: string; createdAt: string; source: string; stage: LeadStage; substage: string | null; won: boolean; archived: boolean
  request: Record<string, unknown>; message: string | null; reason: string | null; reasonNote: string | null; assignee: string | null; orderId: string | null
}
type HOrder = { id: string; label: string; name: string; stage: string; cancelled: boolean; total: number; debt: number; createdAt: string }
type History = { leads: HLead[]; orders: HOrder[]; stages: unknown; leadForm: unknown; canOpenLeads: boolean }

const day = (iso: string) => new Date(iso).toLocaleDateString('ru-RU', { timeZone: 'Asia/Tashkent' })
const som = (n: number) => `${formatNumber(n)} söm`

function fieldText(f: LeadField, v: unknown): string | null {
  if (v === null || v === undefined || String(v).trim() === '') return null
  if (f.type === 'money') return som(Number(v) || 0)
  if (f.type === 'number') return formatNumber(Number(v) || 0)
  if (f.type === 'date') return String(v).split('-').reverse().join('.')
  return String(v)
}

function stageOf(cfg: StageConfig, l: HLead): string {
  const c = l.substage ? cfg.custom.find((x) => x.key === l.substage && x.base === l.stage) : null
  return c?.label || cfg.labels[l.stage] || l.stage
}

export function ClientSalesHistory({ clientId }: { clientId: string }) {
  const [data, setData] = useState<History | null>(null)
  const [err, setErr] = useState('')

  const load = useCallback(async () => {
    setErr('')
    try {
      const r = await fetch(`/api/clients/history?clientId=${clientId}`, { cache: 'no-store' })
      const j = await r.json().catch(() => ({}))
      if (!r.ok) throw new Error(j?.error || `HTTP ${r.status}`)
      setData(j as History)
    } catch (e: any) {
      setErr(e?.message || 'Sotuv tarixi yuklanmadi')
    }
  }, [clientId])
  useEffect(() => { setData(null); void load() }, [load])

  if (err) return <LoadError message={err} onRetry={load} />
  if (!data) return <p className="flex items-center gap-2 text-xs text-slate-500"><Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" /> Sotuv tarixi yuklanmoqda…</p>

  const cfg = normalizeStageConfig(data.stages)
  const fields = visibleFields(normalizeLeadForm(data.leadForm))
  // Sotuvlar: bekor qilinmagan buyurtmalar + buyurtmasiz yopilgan lidlar (buyurtma moduli yöq kompaniyada sotuv — lid summasi).
  // Buyurtmaga boğlangan yutilgan lid ikki marta sanalmaydi
  const liveOrders = data.orders.filter((o) => !o.cancelled)
  const orderIds = new Set(data.orders.map((o) => o.id))
  const wonOnly = data.leads.filter((l) => l.won && !(l.orderId && orderIds.has(l.orderId)))
  const salesCount = liveOrders.length + wonOnly.length
  const wonSum = liveOrders.reduce((s, o) => s + o.total, 0) + wonOnly.reduce((s, l) => s + (Number(l.request?.amount) || 0), 0)
  const items = [
    ...data.leads.map((l) => ({ kind: 'lead' as const, at: l.createdAt, l })),
    ...data.orders.map((o) => ({ kind: 'order' as const, at: o.createdAt, o })),
  ].sort((a, b) => String(b.at).localeCompare(String(a.at)))
  const orderLabel = new Map(data.orders.map((o) => [o.id, o.label]))

  return (
    <section aria-labelledby={`sales-${clientId}`} className="space-y-3">
      <h3 id={`sales-${clientId}`} className="text-base font-bold tracking-tight text-slate-900">Sotuv tarixi</h3>

      <dl className="grid grid-cols-3 rounded-lg border border-slate-200 divide-x divide-slate-200">
        <div className="px-4 py-3">
          <dt className="text-[length:calc(13*var(--px))] font-medium text-slate-600">Murojaatlar</dt>
          <dd className="mt-1 text-xl font-bold tracking-tight text-slate-900 tabular-nums">{data.leads.length}</dd>
        </div>
        <div className="px-4 py-3">
          <dt className="text-[length:calc(13*var(--px))] font-medium text-slate-600">Sotuvlar</dt>
          <dd className="mt-1 text-xl font-bold tracking-tight text-slate-900 tabular-nums">{salesCount}</dd>
        </div>
        <div className="px-4 py-3 min-w-0">
          <dt className="text-[length:calc(13*var(--px))] font-medium text-slate-600">Sotuv summasi</dt>
          <dd className="mt-1 text-xl font-bold tracking-tight text-slate-900 tabular-nums truncate">{wonSum ? som(wonSum) : '—'}</dd>
        </div>
      </dl>

      {items.length === 0 ? (
        <p className="text-sm text-slate-600">
          Bu mijozning murojaati va buyurtmasi hali yöq. Lid kartasida “Mijozga boğlaş” bosilsa, lid şu yerda körinadi.
        </p>
      ) : (
        <ol className="rounded-xl border border-slate-200 divide-y divide-slate-100 max-h-96 overflow-y-auto">
          {items.map((it) => {
            if (it.kind === 'order') {
              const o = it.o
              return (
                <li key={`o-${o.id}`} className="px-3 py-2.5 text-sm">
                  <div className="flex items-baseline justify-between gap-3">
                    <p className="min-w-0 truncate">
                      <span className="text-slate-500 tabular-nums">{day(o.createdAt)}</span>
                      <span className="text-slate-900"> · Buyurtma <b className="tabular-nums">{o.label}</b></span>
                      {o.name ? <span className="text-slate-600"> · {o.name}</span> : null}
                    </p>
                    <span className={cn('shrink-0 tabular-nums font-semibold', o.cancelled ? 'text-slate-400 line-through' : 'text-slate-900')}>{o.total ? som(o.total) : '—'}</span>
                  </div>
                  <p className="mt-0.5 text-xs text-slate-500">
                    {ORDER_STAGE_FOR_LEAD[o.stage] || o.stage}
                    {o.debt > 0 && <span className="text-rose-600 font-medium"> · qarz {som(o.debt)}</span>}
                  </p>
                </li>
              )
            }
            const l = it.l
            const req = fields.map((f) => ({ f, t: fieldText(f, l.request?.[f.key]) })).filter((x) => x.t && x.f.key !== 'amount')
            const amount = Number(l.request?.amount) || 0
            const tone = l.won ? 'text-emerald-700' : l.stage === 'lost' ? 'text-rose-700' : 'text-slate-700'
            const body = (
              <>
                <div className="flex items-baseline justify-between gap-3">
                  <p className="min-w-0 truncate">
                    <span className="text-slate-500 tabular-nums">{day(l.createdAt)}</span>
                    <span className="text-slate-900"> · Murojaat</span>
                    <span className="text-slate-600"> · {l.source}</span>
                  </p>
                  <span className={cn('shrink-0 text-xs font-semibold', tone)}>{stageOf(cfg, l)}</span>
                </div>
                {req.length > 0 && <p className="mt-0.5 text-xs text-slate-700 break-words">{req.map((x) => `${x.f.label}: ${x.t}`).join(' · ')}</p>}
                <p className="mt-0.5 text-xs text-slate-500 break-words">
                  {[
                    l.won && amount ? <span key="a" className="text-emerald-700 font-semibold tabular-nums">{som(amount)}</span> : null,
                    l.stage === 'lost' || l.stage === 'thinking' ? (l.reason || l.reasonNote ? [l.reason, l.reasonNote].filter(Boolean).join(' — ') : null) : null,
                    l.orderId && orderLabel.get(l.orderId) ? `buyurtma ${orderLabel.get(l.orderId)}` : null,
                    l.assignee,
                  ].filter(Boolean).map((x, i) => <span key={i}>{i > 0 ? ' · ' : ''}{x}</span>)}
                </p>
              </>
            )
            return (
              <li key={`l-${l.id}`} className="text-sm">
                {data.canOpenLeads
                  ? <Link href={`/leads?lead=${l.id}${l.archived ? '&arxiv=1' : ''}`} className="block px-3 py-2.5 hover:bg-slate-50" title="Lid kartasini oçiş">{body}</Link>
                  : <div className="px-3 py-2.5">{body}</div>}
              </li>
            )
          })}
        </ol>
      )}
    </section>
  )
}
