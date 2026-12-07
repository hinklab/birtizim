// Buyurtma muddatlari statistikasi (HOLAT.md 6.2 — M5; M4 ham shuni ishlatadi).
// SOF hisob: bazaga bormaydi, brauzer/server/skriptda bir xil ishlaydi. Boshqa moduldan import yo'q.
//
// Ta'riflar:
//   boshlanish — orders.created_at; tugash — tarixdagi BIRINCHI `ready`; muddat — deadline + deadline_time (yo'q bo'lsa 18:00, Toshkent).
//   "vaqtida" — Tayyor ≤ muddat. Ish soati — Du–Sha, 09:00 dan `endHour` gacha (Toshkent), yakshanba dam.
//
// DIQQAT (M0, 2026-11-28): orders.created_at — vaqt zonasiz `timestamp` (qiymati UTC). `Date.parse` uni mahalliy vaqt
// deb o'qiydi (Toshkentda 5 soat erta). Shuning uchun baza vaqtlari faqat `parseDbTime` orqali o'qiladi.

export type LeadCalendar = {
  /** Ish kuni boshlanishi va tugashi (soat, Toshkent) */
  startHour: number
  endHour: number
  /** Dam kunlari: 0 — yakshanba … 6 — shanba */
  restDays: number[]
}
export const DEFAULT_LEAD_CALENDAR: LeadCalendar = { startHour: 9, endHour: 18, restDays: [0] }

const TZ_MS = 5 * 3600_000
const HOUR = 3600_000
const DAY = 86_400_000

export type LeadOrderInput = {
  id: string
  order_number: string | null
  order_name?: string | null
  client_label?: string | null
  created_at: string
  deadline: string | null
  deadline_time: string | null
  stage: string | null
  status: string | null
}
export type LeadHistoryInput = { order_id: string; stage: string; changed_at: string }
/** activity_log: `track_start` / `track_done` (bosma navbati va ish vaqtini ajratish uchun) */
export type LeadTrackEvent = { order_id: string | null; action: string; track: string | null; created_at: string }

export type LeadDist = { n: number; p50: number | null; p75: number | null; p90: number | null; max: number | null }
export type LeadOnTime = { due: number; onTime: number; pct: number | null }
export type LeadSegmentKey = 'design' | 'toPrint' | 'print' | 'postpress' | 'printQueue' | 'printWork'
export type LeadSegment = LeadDist & { key: LeadSegmentKey }
export type LeadPeriod = {
  /** Kun (YYYY-MM-DD) yoki haftaning dushanbasi */
  key: string
  created: number
  ready: number
  due: number
  onTime: number
  pct: number | null
  /** Yaratilishdan Tayyorgacha, ish soati (median) */
  p50: number | null
  /** Kechikish medianasi (faqat kech qolganlar), ish soati */
  lateP50: number | null
}
export type LeadLateOrder = {
  id: string
  orderNumber: string
  name: string
  client: string
  createdAt: string
  dueAt: string
  /** null — hali tayyor emas (kechikish hozirgacha sanalgan) */
  readyAt: string | null
  lateHours: number
  tookHours: number | null
  rework: boolean
}
export type LeadReport = {
  calendar: LeadCalendar
  generatedAt: string
  counts: {
    /** Hisobga kirgan buyurtmalar (bekor qilingan va sinov buyurtmalarisiz) */
    orders: number
    excluded: number
    ready: number
    open: number
    openOverdue: number
    /** Bosqichi orqaga qaytgan (masalan "Muammo bor" bilan dizaynerga) */
    rework: number
  }
  toReady: LeadDist
  onTime: LeadOnTime
  late: LeadDist
  /** Orqaga qaytmagan / qaytgan buyurtmalar alohida */
  noRework: { toReady: LeadDist; onTime: LeadOnTime }
  reworkOnly: { toReady: LeadDist; onTime: LeadOnTime }
  segments: LeadSegment[]
  /** Bosmaga kirgan soat → shu kuni bosmadan chiqqanlar */
  printCutoff: { key: 'before12' | '12to15' | 'after15'; sameDay: number; total: number }[]
  days: LeadPeriod[]
  weeks: LeadPeriod[]
  topLate: LeadLateOrder[]
}

/** Baza vaqti → ms. Vaqt zonasi yozilmagan qiymat UTC deb o'qiladi (mahalliy emas). */
export function parseDbTime(s: string | null | undefined): number | null {
  if (!s) return null
  const t = Date.parse(/[zZ]$|[+-]\d\d:?\d\d$/.test(s) ? s : `${s}Z`)
  return Number.isNaN(t) ? null : t
}

/** Toshkent sanasi (YYYY-MM-DD) */
export const tashkentDay = (t: number) => new Date(t + TZ_MS).toISOString().slice(0, 10)
/** Shu sana tushgan haftaning dushanbasi (YYYY-MM-DD) */
export function weekStart(day: string): string {
  const d = new Date(`${day}T00:00:00Z`)
  const back = (d.getUTCDay() + 6) % 7
  return new Date(d.getTime() - back * DAY).toISOString().slice(0, 10)
}

/** Ikki vaqt orasidagi ISH soatlari */
export function workHoursBetween(a: number, b: number, cal: LeadCalendar = DEFAULT_LEAD_CALENDAR): number {
  if (!(b > a)) return 0
  let t = a
  let h = 0
  while (t < b) {
    const d = new Date(t + TZ_MS)
    const dayStart = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) - TZ_MS
    if (!cal.restDays.includes(d.getUTCDay())) {
      const from = Math.max(t, dayStart + cal.startHour * HOUR)
      const to = Math.min(b, dayStart + cal.endHour * HOUR)
      if (to > from) h += (to - from) / HOUR
    }
    t = dayStart + DAY
  }
  return h
}

/** Kvantil (chiziqli interpolyatsiya) */
export function quantile(values: number[], p: number): number | null {
  if (!values.length) return null
  const s = [...values].sort((x, y) => x - y)
  const i = (s.length - 1) * p
  const lo = Math.floor(i)
  const hi = Math.ceil(i)
  return s[lo] + (s[hi] - s[lo]) * (i - lo)
}

// 0,01 soatgacha (≈ yarim daqiqa): qisqa bosqichlar daqiqada ko'rsatiladi, 0,1 gacha yaxlitlash ularni buzardi
const r1 = (n: number | null) => (n == null ? null : Math.round(n * 100) / 100)
const dist = (v: number[]): LeadDist => ({ n: v.length, p50: r1(quantile(v, 0.5)), p75: r1(quantile(v, 0.75)), p90: r1(quantile(v, 0.9)), max: r1(quantile(v, 1)) })
const STAGE_INDEX: Record<string, number> = { reception: 0, design: 1, design_ready: 2, print: 3, cutting: 4, ready: 5, delivered: 6 }

/** Muddat (ms): sana + soat, Toshkent. Soat yo'q — 18:00 */
export function dueTime(deadline: string | null, deadlineTime: string | null): number | null {
  if (!deadline) return null
  const t = Date.parse(`${String(deadline).slice(0, 10)}T${(deadlineTime || '18:00').slice(0, 5)}:00+05:00`)
  return Number.isNaN(t) ? null : t
}

type Row = {
  o: LeadOrderInput
  created: number
  due: number | null
  tDesign: number | null
  tPrint: number | null
  tCut: number | null
  tReady: number | null
  rework: boolean
}

export function leadStats(
  orders: LeadOrderInput[],
  history: LeadHistoryInput[],
  opts: { calendar?: LeadCalendar; now?: number; trackEvents?: LeadTrackEvent[]; topLate?: number } = {},
): LeadReport {
  const cal = opts.calendar ?? DEFAULT_LEAD_CALENDAR
  const now = opts.now ?? Date.now()
  const wh = (a: number, b: number) => workHoursBetween(a, b, cal)

  const byOrder = new Map<string, { stage: string; t: number }[]>()
  for (const h of history) {
    const t = parseDbTime(h.changed_at)
    if (t == null) continue
    const list = byOrder.get(h.order_id)
    if (list) list.push({ stage: h.stage, t })
    else byOrder.set(h.order_id, [{ stage: h.stage, t }])
  }

  const rows: Row[] = []
  let excluded = 0
  for (const o of orders) {
    const created = parseDbTime(o.created_at)
    // Bekor qilingan va sinov buyurtmalari hisobga kirmaydi
    if (created == null || o.stage === 'cancelled' || o.status === 'cancelled' || /^SINOV/i.test(o.order_number || '')) { excluded++; continue }
    const raw = (byOrder.get(o.id) || []).sort((a, b) => a.t - b.t)
    // Ketma-ket takror qatorlar (bir xil bosqichga "ko'chirish") bittaga yig'iladi
    const hs = raw.filter((h, i) => i === 0 || h.stage !== raw[i - 1].stage)
    const first = (st: string) => hs.find((h) => h.stage === st)?.t ?? null
    let rework = false
    for (let i = 1; i < hs.length; i++) {
      const a = STAGE_INDEX[hs[i - 1].stage]
      const b = STAGE_INDEX[hs[i].stage]
      if (a == null || b == null || b < a) rework = true
    }
    rows.push({
      o, created, due: dueTime(o.deadline, o.deadline_time),
      tDesign: first('design_ready'), tPrint: first('print'), tCut: first('cutting'), tReady: first('ready'), rework,
    })
  }

  const summarize = (list: Row[]) => {
    const done = list.filter((r) => r.tReady != null)
    const withDue = done.filter((r) => r.due != null)
    const onTime = withDue.filter((r) => r.tReady! <= r.due!)
    const late = withDue.filter((r) => r.tReady! > r.due!).map((r) => wh(r.due!, r.tReady!))
    return {
      done,
      toReady: dist(done.map((r) => wh(r.created, r.tReady!))),
      onTime: { due: withDue.length, onTime: onTime.length, pct: withDue.length ? Math.round((onTime.length / withDue.length) * 100) : null } as LeadOnTime,
      late,
    }
  }
  const all = summarize(rows)
  const clean = summarize(rows.filter((r) => !r.rework))
  const re = summarize(rows.filter((r) => r.rework))
  const open = rows.filter((r) => r.tReady == null)

  // ── Bosqich segmentlari (birinchi kirish bo'yicha)
  const seg = (key: LeadSegmentKey, a: (r: Row) => number | null, b: (r: Row) => number | null): LeadSegment => {
    const v: number[] = []
    for (const r of rows) { const x = a(r); const y = b(r); if (x != null && y != null && y >= x) v.push(wh(x, y)) }
    return { key, ...dist(v) }
  }
  const segments: LeadSegment[] = [
    seg('design', (r) => r.created, (r) => r.tDesign),
    seg('toPrint', (r) => r.tDesign, (r) => r.tPrint),
    seg('print', (r) => r.tPrint, (r) => r.tCut),
    seg('postpress', (r) => r.tCut, (r) => r.tReady),
  ]
  // Bosma PDF: navbat (bosmaga kirdi → fayl olindi) va ish (fayl olindi → Bajarildi)
  if (opts.trackEvents) {
    const starts = new Map<string, number[]>()
    const dones = new Map<string, number[]>()
    for (const e of opts.trackEvents) {
      if (!e.order_id || e.track !== 'pechat') continue
      const t = parseDbTime(e.created_at)
      if (t == null) continue
      const m = e.action === 'track_start' ? starts : e.action === 'track_done' ? dones : null
      if (!m) continue
      const l = m.get(e.order_id)
      if (l) l.push(t)
      else m.set(e.order_id, [t])
    }
    const queue: number[] = []
    const work: number[] = []
    for (const r of rows) {
      if (r.tPrint == null) continue
      const s = (starts.get(r.o.id) || []).sort((x, y) => x - y).find((t) => t >= r.tPrint!)
      if (s == null) continue
      queue.push(wh(r.tPrint, s))
      const d = (dones.get(r.o.id) || []).sort((x, y) => x - y).find((t) => t >= s)
      if (d != null) work.push(wh(s, d))
    }
    segments.push({ key: 'printQueue', ...dist(queue) }, { key: 'printWork', ...dist(work) })
  }

  // ── Bosmaga kirgan soat → shu kuni chiqdimi
  const cut = { before12: [0, 0], '12to15': [0, 0], after15: [0, 0] } as Record<'before12' | '12to15' | 'after15', [number, number]>
  for (const r of rows) {
    if (r.tPrint == null || r.tCut == null) continue
    const h = new Date(r.tPrint + TZ_MS).getUTCHours()
    const k = h < 12 ? 'before12' : h < 15 ? '12to15' : 'after15'
    cut[k][1]++
    if (tashkentDay(r.tPrint) === tashkentDay(r.tCut)) cut[k][0]++
  }

  // ── Kun va hafta bo'yicha (yaratilgan sanasi bo'yicha)
  const periods = (keyOf: (r: Row) => string): LeadPeriod[] => {
    const g = new Map<string, Row[]>()
    for (const r of rows) { const k = keyOf(r); const l = g.get(k); if (l) l.push(r); else g.set(k, [r]) }
    return Array.from(g.entries()).sort((a, b) => (a[0] < b[0] ? -1 : 1)).map(([key, list]) => {
      const s = summarize(list)
      return { key, created: list.length, ready: s.done.length, due: s.onTime.due, onTime: s.onTime.onTime, pct: s.onTime.pct, p50: s.toReady.p50, lateP50: r1(quantile(s.late, 0.5)) }
    })
  }

  // ── Eng ko'p kechikkanlar (tayyor bo'lganlar va hali ochiq, muddati o'tganlar)
  const lateRows: LeadLateOrder[] = []
  for (const r of rows) {
    if (r.due == null) continue
    const end = r.tReady ?? now
    if (end <= r.due) continue
    const lateHours = wh(r.due, end)
    if (lateHours <= 0) continue
    lateRows.push({
      id: r.o.id,
      orderNumber: r.o.order_number || '—',
      name: r.o.order_name || '',
      client: r.o.client_label || '—',
      createdAt: new Date(r.created).toISOString(),
      dueAt: new Date(r.due).toISOString(),
      readyAt: r.tReady != null ? new Date(r.tReady).toISOString() : null,
      lateHours: r1(lateHours)!,
      tookHours: r.tReady != null ? r1(wh(r.created, r.tReady)) : null,
      rework: r.rework,
    })
  }
  lateRows.sort((a, b) => b.lateHours - a.lateHours)

  return {
    calendar: cal,
    generatedAt: new Date(now).toISOString(),
    counts: {
      orders: rows.length,
      excluded,
      ready: all.done.length,
      open: open.length,
      openOverdue: open.filter((r) => r.due != null && r.due < now).length,
      rework: rows.filter((r) => r.rework).length,
    },
    toReady: all.toReady,
    onTime: all.onTime,
    late: dist(all.late),
    noRework: { toReady: clean.toReady, onTime: clean.onTime },
    reworkOnly: { toReady: re.toReady, onTime: re.onTime },
    segments,
    printCutoff: (['before12', '12to15', 'after15'] as const).map((key) => ({ key, sameDay: cut[key][0], total: cut[key][1] })),
    days: periods((r) => tashkentDay(r.created)),
    weeks: periods((r) => weekStart(tashkentDay(r.created))),
    topLate: lateRows.slice(0, opts.topLate ?? 10),
  }
}
