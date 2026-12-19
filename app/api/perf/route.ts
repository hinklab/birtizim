import { NextResponse, type NextRequest } from 'next/server'
import { selectAll } from '@/lib/supabase/fetchAll'
import { getFileActor, serviceClient } from '@/lib/storage/access'
import { dupKey, isNetworkEvent, mergeInteractions } from '@/lib/perf/classify'

export const dynamic = 'force-dynamic'

/**
 * Qotish va sekin so'rovlar jurnali (2026-12-14, tezlik 4-bosqiç; jadval — supabase/birtizim/10_perf_events.sql).
 *  POST { events: [{ kind, page, ms, detail? }], device } — brauzer yuboradi (components/perf/PerfMonitor.tsx)
 *  GET  ?days=7 — Diagnostika (faqat admin): vaqt bo'yiça sayt holati bali { points, avg, worst, byKind, byPage }
 * Jadval hali yaratilmagan bölsa — xato emas: POST jim qabul qiladi, GET { ready: false } qaytaradi.
 */
const KINDS = new Set(['longtask', 'input', 'request'])
const MISSING = (m?: string) => /perf_events|relation .* does not exist|schema cache/i.test(m || '')
const clip = (v: unknown, n: number) => String(v ?? '').slice(0, n)

export async function POST(req: NextRequest) {
  // Lokal sinov serveri (next dev) jonli bazaga ulangan: uning sekinligi (kompilyatsiya) xodimlar diagnostikasini buzmasin
  if (process.env.NODE_ENV !== 'production') return NextResponse.json({ ok: true, saved: 0, skipped: 'dev' })
  const actor = await getFileActor()
  if (!actor) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const body = await req.json().catch(() => null)
  const list = Array.isArray(body?.events) ? (body.events as any[]).slice(0, 20) : []
  const d = body?.device || {}
  const device = {
    cores: Number(d.cores) || null, memory: Number(d.memory) || null,
    net: clip(d.net, 20) || null, screen: clip(d.screen, 20) || null, ua: clip(d.ua, 160) || null, ver: clip(d.ver, 12) || null,
    rtt: Number.isFinite(Number(d.rtt)) && d.rtt !== null ? Math.round(Number(d.rtt)) : null,
    downlink: Number.isFinite(Number(d.downlink)) && d.downlink !== null ? Number(d.downlink) : null,
  }
  const rows = list
    .filter((e) => KINDS.has(e?.kind) && Number.isFinite(Number(e?.ms)) && Number(e.ms) > 0)
    .map((e) => ({
      employee_id: actor.employeeId, kind: e.kind as string,
      page: clip(e.page, 120).split('?')[0] || '/', duration_ms: Math.min(600_000, Math.round(Number(e.ms))),
      // So'rov qatori (?…) olib taşlanadi, «· kutiş …» izohi qoladi
      detail: e.detail ? clip(e.detail, 300).replace(/\?[^ ·]*/, '') : null, device,
    }))
  if (!rows.length) return NextResponse.json({ ok: true, saved: 0 })
  // Internet uzilganda brauzer to'plamni qayta yuboradi (19.12: bir xil yozuvlar juft bo'lib tushdi) — so'nggi 10 daqiqada
  // shu xodimdan aynan shunday yozuv kelgan bo'lsa, ikkinchi marta yozilmaydi
  let fresh = rows
  if (actor.employeeId) {
    const { data: recent } = await serviceClient().from('perf_events').select('employee_id, kind, page, duration_ms, detail')
      .eq('employee_id', actor.employeeId).gte('created_at', new Date(Date.now() - 600_000).toISOString()).limit(200)
    const seen = new Set(((recent || []) as any[]).map(dupKey))
    fresh = rows.filter((r) => { const k = dupKey(r); if (seen.has(k)) return false; seen.add(k); return true })
  }
  if (!fresh.length) return NextResponse.json({ ok: true, saved: 0 })
  const { error } = await serviceClient().from('perf_events').insert(fresh)
  if (error && !MISSING(error.message)) console.error('perf_events:', error.message)
  return NextResponse.json({ ok: !error, saved: error ? 0 : fresh.length })
}

// Sayt holati bali (0–100) vaqt bo'yiça — Diagnostika çizig'i (egasi, 14.12: xodim bo'yiça emas, umumiy sayt ishlaşi).
// Har hodisa «jarima» beradi: qotiş eng og'ir, keyin bosişga keç javob, keyin sekin so'rov. Bitta hodisa ko'pi bilan
// CAP ms hisoblanadi — tasdiqlaş oynasi oçiq turgan 2 daqiqa bitta yozuv bilan butun kunni qizil qilmasin.
const WEIGHT: Record<string, number> = { longtask: 6, input: 4, request: 2 } // 1 soniya uçun ball
const CAP: Record<string, number> = { longtask: 8000, input: 5000, request: 8000 }
const isPhone = (ua: string | null) => /Android|iPhone|iPad|Mobile/i.test(ua || '')
const penalty = (kind: string, ms: number) => (WEIGHT[kind] || 2) * Math.min(ms, CAP[kind] || 8000) / 1000
const TZ = 5 * 3600_000 // Toşkent
// Jonli oraliqlar: bölak uzunligi va nuqtalar soni (30 s → oxirgi 1 soat, 1 daqiqa → 2 soat, 5 daqiqa → 12 soat, 1 soat → 5 kun)
const LIVE: Record<string, { step: number; n: number }> = {
  '30s': { step: 30_000, n: 120 }, '1m': { step: 60_000, n: 120 }, '5m': { step: 300_000, n: 144 }, '1h': { step: 3600_000, n: 120 },
}

export async function GET(req: NextRequest) {
  const actor = await getFileActor()
  if (!actor) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (String(actor.role || '').toLowerCase() !== 'admin') return NextResponse.json({ error: 'Faqat admin' }, { status: 403 })
  const days = Math.min(30, Math.max(1, Number(req.nextUrl.searchParams.get('days')) || 7))
  // Jonli grafik (2026-12-19, egasi: «tradingdagi çart kabi»): ?tf=30s|1m|5m|1h — bölak şu oraliq, oxirgi LIVE[tf].n ta bölak.
  // tf berilmasa — kunlar: 1 kun — 30 daqiqa, 7 kun — 1 soat, 30 kun — 6 soat (ekran eniga ~50–170 nuqta)
  const live = LIVE[req.nextUrl.searchParams.get('tf') || '']
  const step = live ? live.step : (days <= 1 ? 0.5 : days <= 7 ? 1 : 6) * 3600_000
  const end = Math.ceil((Date.now() + TZ) / step) * step - TZ
  const start = end - (live ? live.n : Math.ceil(days * 86_400_000 / step)) * step
  const { data, error } = await selectAll<any>((a, b) => serviceClient().from('perf_events')
    .select('created_at, employee_id, kind, page, duration_ms, detail, rtt:device->rtt, downlink:device->downlink, ua:device->>ua')
    .gte('created_at', new Date(start).toISOString()).order('created_at', { ascending: true }).order('id').range(a, b))
  if (error) {
    if (MISSING(error.message)) return NextResponse.json({ ready: false })
    return NextResponse.json({ error: error.message }, { status: 500 })
  }
  // Eski soxta yozuvlar (14.12 gaça brauzer sichqoncha ustidan ötiş va fayl sudrașni ham «keç javob» deb yozardi) hisobga olinmaydi
  const HOVER = /^(pointer|mouse)(enter|leave|over|out)$|^drag|^drop$/
  // Takror yozuvlar (to'plam ikki marta yuborilgan) — bitta sanaladi: bir xil xodim, sahifa, vaqt va matn 10 daqiqa içida
  const dup = new Set<string>()
  const rows = mergeInteractions(((data || []) as { created_at: string; employee_id: string | null; kind: string; page: string; duration_ms: number; detail: string | null; rtt: number | null; downlink: number | null; ua: string | null }[])
    .filter((r) => !(r.kind === 'input' && (HOVER.test(r.detail || '') || r.duration_ms > 60_000)))
    .filter((r) => { const k = `${Math.floor(Date.parse(r.created_at) / 600_000)}|${dupKey(r)}`; if (dup.has(k)) return false; dup.add(k); return true }))
  const n = Math.round((end - start) / step)
  const buckets = Array.from({ length: n }, (_, i) => ({ t: start + i * step, pen: 0, count: 0, net: 0, kinds: {} as Record<string, number>, worst: null as null | { kind: string; page: string; ms: number } }))
  const byKind = new Map<string, { kind: string; count: number; total: number; max: number }>()
  const byPage = new Map<string, { page: string; count: number; pen: number }>()
  // Internet (Tizim 10): xodimning interneti yoki brauzer navbati tufayli sekin so'rovlar — alohida sanaladi, ballga kirmaydi
  const net = { count: 0, total: 0, max: 0, people: new Set<string>() }
  // Telefondagi qotiş va keç javoblar (Tizim 11, 19.12: qotişlarning 2/3 qismi bitta telefondan edi)
  const phone = { count: 0, freezes: 0, people: new Set<string>() }
  for (const r of rows) {
    const i = Math.floor((Date.parse(r.created_at) - start) / step)
    if (i < 0 || i >= n) continue
    const b = buckets[i]
    if (isNetworkEvent(r)) {
      b.net++
      net.count++; net.total += Math.min(r.duration_ms, CAP.request); net.max = Math.max(net.max, r.duration_ms)
      if (r.employee_id) net.people.add(r.employee_id)
      continue
    }
    if (r.kind !== 'request') {
      phone.freezes++
      if (isPhone(r.ua)) { phone.count++; if (r.employee_id) phone.people.add(r.employee_id) }
    }
    const pen = penalty(r.kind, r.duration_ms)
    b.pen += pen; b.count++; b.kinds[r.kind] = (b.kinds[r.kind] || 0) + 1
    if (!b.worst || pen > penalty(b.worst.kind, b.worst.ms)) b.worst = { kind: r.kind, page: r.page, ms: r.duration_ms }
    const k = byKind.get(r.kind) || { kind: r.kind, count: 0, total: 0, max: 0 }
    k.count++; k.total += Math.min(r.duration_ms, CAP[r.kind] || 8000); k.max = Math.max(k.max, r.duration_ms); byKind.set(r.kind, k)
    const p = byPage.get(r.page) || { page: r.page, count: 0, pen: 0 }
    p.count++; p.pen += pen; byPage.set(r.page, p)
  }
  // Ball sekin pasayadi: bitta 3 s lik sekin so'rov ≈ 90, ko'p muammo — 0 ga yaqinlaşadi, lekin hammasi bir xil 0 bo'lib qolmaydi
  const score = (pen: number) => Math.round(100 * Math.exp(-pen / 60))
  const busy = buckets.filter((b) => b.count)
  // Davr bahosi faqat iş soatlari (08–20, Toşkent) bo'yiça — tungi tinç soatlar muammoni yaşirmasin
  // Qisqa jonli oraliqlarda (30 s – 5 daqiqa) butun oyna hisoblanadi: u baribir «hozir»ni körsatadi
  const work = step < 3600_000 && live ? buckets
    : buckets.filter((b) => { const h = new Date(b.t + TZ).getUTCHours(); return step >= 6 * 3600_000 ? h >= 6 && h < 20 : h >= 8 && h < 20 })
  return NextResponse.json({
    ready: true, days, step, span: end - start, now: Date.now(), total: rows.length,
    points: buckets.map((b) => ({ t: b.t, score: score(b.pen), count: b.count, net: b.net, kinds: b.kinds, worst: b.worst })),
    phone: { count: phone.count, of: phone.freezes, people: phone.people.size },
    net: { count: net.count, avg: net.count ? Math.round(net.total / net.count) : 0, max: net.max, people: net.people.size },
    avg: work.length ? Math.round(work.reduce((s, b) => s + score(b.pen), 0) / work.length) : 100,
    worst: busy.length ? Math.min(...busy.map((b) => score(b.pen))) : 100,
    byKind: Array.from(byKind.values()).map((k) => ({ ...k, avg: Math.round(k.total / k.count) })).sort((a, b) => b.count - a.count),
    byPage: Array.from(byPage.values()).sort((a, b) => b.pen - a.pen).slice(0, 5),
  })
}
