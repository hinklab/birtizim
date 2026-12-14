// Qotish va sekin so'rovlarni yiğib serverga yuboradi (2026-12-14, tezlik 4-bosqiç; /api/perf, jadval perf_events).
// Maqsad — «sayt qotyapti» degan gapni raqamga aylantiriş: kimda, qaysi sahifada, nimadan.
//   longtask — sahifa 200 ms dan uzoq qotdi (protsessor band);
//   input    — bosiş yoki yozişga javob 400 ms dan keç keldi;
//   request  — so'rov 2 soniyadan uzoq davom etdi (/api va baza).
// Yuk bölmasligi uçun: o'lçov brauzerning öz kuzatuvçisi (PerformanceObserver) orqali, yuboriş 30 soniyada bir marta
// to'plam bölib; bir brauzer kuniga ko'pi bilan 60 ta, bir sahifa oçilişida 15 ta yozuv yuboradi.

type Ev = { kind: 'longtask' | 'input' | 'request'; page: string; ms: number; detail?: string }

const LONG_MS = 200, INPUT_MS = 400, REQUEST_MS = 2000
const DAY_MAX = 60, LOAD_MAX = 15, FLUSH_MS = 30_000
const DAY_KEY = 'perf.sent'

function dayCount(): number {
  try {
    const v = JSON.parse(localStorage.getItem(DAY_KEY) || '{}') as { d?: string; n?: number }
    return v.d === new Date().toISOString().slice(0, 10) ? Number(v.n) || 0 : 0
  } catch { return 0 }
}
function addDayCount(n: number) {
  try { localStorage.setItem(DAY_KEY, JSON.stringify({ d: new Date().toISOString().slice(0, 10), n: dayCount() + n })) } catch { /* yopiq rejim */ }
}

/** Kuzatuvni boşlaydi; qaytgan funksiya — töxtatiş */
export function startPerfReport(): () => void {
  if (typeof window === 'undefined' || typeof PerformanceObserver === 'undefined') return () => {}
  const queue: Ev[] = []
  let taken = 0
  const push = (e: Ev) => {
    if (document.hidden || taken >= LOAD_MAX) return
    taken++
    queue.push({ ...e, page: location.pathname, ms: Math.round(e.ms) })
  }
  const device = () => {
    const n = navigator as Navigator & { deviceMemory?: number; connection?: { effectiveType?: string } }
    return {
      cores: n.hardwareConcurrency || null, memory: n.deviceMemory || null, net: n.connection?.effectiveType || null,
      screen: `${window.screen.width}x${window.screen.height}`, ua: navigator.userAgent,
    }
  }
  const flush = (beacon = false) => {
    if (!queue.length) return
    const room = DAY_MAX - dayCount()
    const events = queue.splice(0, queue.length).slice(0, Math.max(0, room))
    if (!events.length) return
    addDayCount(events.length)
    const body = JSON.stringify({ events, device: device() })
    try {
      if (beacon && navigator.sendBeacon) navigator.sendBeacon('/api/perf', new Blob([body], { type: 'application/json' }))
      else void fetch('/api/perf', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body, keepalive: true }).catch(() => {})
    } catch { /* yuborilmasa — yöqoladi, sayt işiga ta'sir qilmaydi */ }
  }

  const observers: PerformanceObserver[] = []
  const watch = (type: string, opts: PerformanceObserverInit, on: (e: PerformanceEntry) => void) => {
    try {
      const po = new PerformanceObserver((list) => { for (const e of list.getEntries()) on(e) })
      po.observe({ type, ...opts } as PerformanceObserverInit)
      observers.push(po)
    } catch { /* brauzer bu turni qöllamaydi */ }
  }
  // Sahifa oçilişidagi birinçi soniyalar hisobga olinmaydi (kod yuklanayotganda uzun vazifa — odatiy hol)
  const started = performance.now()
  watch('longtask', {}, (e) => { if (e.duration >= LONG_MS && e.startTime - started > 3000) push({ kind: 'longtask', page: '', ms: e.duration }) })
  watch('event', { durationThreshold: INPUT_MS } as PerformanceObserverInit, (e) => {
    if (e.duration >= INPUT_MS) push({ kind: 'input', page: '', ms: e.duration, detail: e.name })
  })
  watch('resource', {}, (e) => {
    const r = e as PerformanceResourceTiming
    if (r.duration < REQUEST_MS || (r.initiatorType !== 'fetch' && r.initiatorType !== 'xmlhttprequest')) return
    let path = ''
    try { const u = new URL(r.name); path = (u.origin === location.origin ? '' : u.host) + u.pathname } catch { path = r.name }
    // O'z hisobotimiz, fayl yuklaş (katta fayl uzoq ketadi — bu qotiş emas) va Realtime kiritilmaydi
    if (path.startsWith('/api/perf') || /\/api\/files|\/storage\/|r2\.cloudflarestorage|\/realtime\//.test(path)) return
    push({ kind: 'request', page: '', ms: r.duration, detail: path })
  })

  const timer = window.setInterval(() => flush(), FLUSH_MS)
  const onHide = () => { if (document.visibilityState === 'hidden') flush(true) }
  document.addEventListener('visibilitychange', onHide)
  window.addEventListener('pagehide', onHide)
  return () => {
    window.clearInterval(timer)
    document.removeEventListener('visibilitychange', onHide)
    window.removeEventListener('pagehide', onHide)
    observers.forEach((o) => o.disconnect())
    flush(true)
  }
}
