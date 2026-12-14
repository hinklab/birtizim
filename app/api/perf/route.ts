import { NextResponse, type NextRequest } from 'next/server'
import { getFileActor, serviceClient } from '@/lib/storage/access'

export const dynamic = 'force-dynamic'

/**
 * Qotish va sekin so'rovlar jurnali (2026-12-14, tezlik 4-bosqiç; jadval — supabase/birtizim/10_perf_events.sql).
 *  POST { events: [{ kind, page, ms, detail? }], device } — brauzer yuboradi (components/perf/PerfMonitor.tsx)
 *  GET  ?days=7 — hisobot, faqat admin: { ready, total, byEmployee, byPage, byKind, recent }
 * Jadval hali yaratilmagan bölsa — xato emas: POST jim qabul qiladi, GET { ready: false } qaytaradi.
 */
const KINDS = new Set(['longtask', 'input', 'request'])
const MISSING = (m?: string) => /perf_events|relation .* does not exist|schema cache/i.test(m || '')
const clip = (v: unknown, n: number) => String(v ?? '').slice(0, n)

export async function POST(req: NextRequest) {
  const actor = await getFileActor()
  if (!actor) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const body = await req.json().catch(() => null)
  const list = Array.isArray(body?.events) ? (body.events as any[]).slice(0, 20) : []
  const d = body?.device || {}
  const device = {
    cores: Number(d.cores) || null, memory: Number(d.memory) || null,
    net: clip(d.net, 20) || null, screen: clip(d.screen, 20) || null, ua: clip(d.ua, 160) || null,
    rtt: Number.isFinite(Number(d.rtt)) && d.rtt !== null ? Math.round(Number(d.rtt)) : null,
    downlink: Number.isFinite(Number(d.downlink)) && d.downlink !== null ? Number(d.downlink) : null,
  }
  const rows = list
    .filter((e) => KINDS.has(e?.kind) && Number.isFinite(Number(e?.ms)) && Number(e.ms) > 0)
    .map((e) => ({
      employee_id: actor.employeeId, kind: e.kind as string,
      page: clip(e.page, 120).split('?')[0] || '/', duration_ms: Math.min(600_000, Math.round(Number(e.ms))),
      // So'rov qatori (?…) olib taşlanadi, «· kutiş …» izohi qoladi
      detail: e.detail ? clip(e.detail, 200).replace(/\?[^ ·]*/, '') : null, device,
    }))
  if (!rows.length) return NextResponse.json({ ok: true, saved: 0 })
  const { error } = await serviceClient().from('perf_events').insert(rows)
  if (error && !MISSING(error.message)) console.error('perf_events:', error.message)
  return NextResponse.json({ ok: !error, saved: error ? 0 : rows.length })
}

export async function GET(req: NextRequest) {
  const actor = await getFileActor()
  if (!actor) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (String(actor.role || '').toLowerCase() !== 'admin') return NextResponse.json({ error: 'Faqat admin' }, { status: 403 })
  const days = Math.min(30, Math.max(1, Number(req.nextUrl.searchParams.get('days')) || 7))
  const since = new Date(Date.now() - days * 86_400_000).toISOString()
  const { data, error } = await serviceClient().from('perf_events')
    .select('id, created_at, kind, page, duration_ms, detail, device, employee:employees(full_name)')
    .gte('created_at', since).order('created_at', { ascending: false }).limit(5000)
  if (error) {
    if (MISSING(error.message)) return NextResponse.json({ ready: false })
    return NextResponse.json({ error: error.message }, { status: 500 })
  }
  const rows = ((data || []) as any[]).map((r) => ({ ...r, who: r.employee?.full_name || 'Noma’lum', employee: undefined }))
  const group = (key: (r: any) => string) => {
    const m = new Map<string, { name: string; count: number; total: number; max: number; kinds: Record<string, number> }>()
    for (const r of rows) {
      const k = key(r)
      const g = m.get(k) || { name: k, count: 0, total: 0, max: 0, kinds: {} }
      g.count++; g.total += r.duration_ms; g.max = Math.max(g.max, r.duration_ms); g.kinds[r.kind] = (g.kinds[r.kind] || 0) + 1
      m.set(k, g)
    }
    return Array.from(m.values()).map((g) => ({ ...g, avg: Math.round(g.total / g.count) })).sort((a, b) => b.count - a.count).slice(0, 30)
  }
  return NextResponse.json({
    ready: true, days, total: rows.length,
    byEmployee: group((r) => r.who), byPage: group((r) => r.page), byKind: group((r) => r.kind),
    // Xodim bo'yiça kompyuter: oxirgi yozuvdagi quvvat
    devices: Array.from(new Map(rows.slice().reverse().map((r) => [r.who, r.device])).entries()).map(([who, device]) => ({ who, device })),
    recent: rows.slice(0, 60),
  })
}
