// Qotish va sekin so'rovlarni yiğib serverga yuboradi (2026-12-14, tezlik 4-bosqiç; /api/perf, jadval perf_events).
// Maqsad — «sayt qotyapti» degan gapni raqamga aylantiriş: kimda, qaysi sahifada, nimadan.
//   longtask — sahifa 200 ms dan uzoq qotdi (protsessor band);
//   input    — bosiş yoki yozişga javob 400 ms dan keç keldi;
//   request  — so'rov 2 soniyadan uzoq davom etdi (/api va baza).
// Yuk bölmasligi uçun: o'lçov brauzerning öz kuzatuvçisi (PerformanceObserver) orqali, yuboriş 30 soniyada bir marta
// to'plam bölib; bir brauzer kuniga ko'pi bilan 60 ta, bir sahifa oçilişida 15 ta yozuv yuboradi.

import { perfMarksBetween } from '@/lib/perf/why'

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
    const n = navigator as Navigator & { deviceMemory?: number; connection?: { effectiveType?: string; rtt?: number; downlink?: number } }
    return {
      cores: n.hardwareConcurrency || null, memory: n.deviceMemory || null, net: n.connection?.effectiveType || null,
      // Brauzer bahosi: serverga borib-keliş vaqti (ms) va tezlik (Mbit/s) — sekinlik internetdanmi, bilish uçun
      rtt: n.connection?.rtt ?? null, downlink: n.connection?.downlink ?? null,
      screen: `${window.screen.width}x${window.screen.height}`, ua: navigator.userAgent,
      // Sayt versiyasi: tuzatiş xodimning brauzeriga yetib kelganmi — shundan bilinadi
      ver: process.env.NEXT_PUBLIC_BUILD || null,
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
  // Çop etiş oynasi (window.print) oçiq turgan vaqt «qotiş» emas — texnik kartada 8 s lik soxta yozuvlar şundan edi
  let printFrom = -1, printTo = -1
  const onBeforePrint = () => { printFrom = performance.now(); printTo = Infinity }
  const onAfterPrint = () => { printTo = performance.now() }
  window.addEventListener('beforeprint', onBeforePrint)
  window.addEventListener('afterprint', onAfterPrint)
  const duringPrint = (e: PerformanceEntry) => printFrom >= 0 && e.startTime <= printTo + 1000 && e.startTime + e.duration >= printFrom - 1000
  // Qotish sababi (Tizim 6, 2026-12-17): brauzer "uzun kadr"ni (long-animation-frame) qo'llasa — qaysi kod (fayl, funksiya,
  // nima chaqirgani: realtime, taymer, bosish, fetch) va chizishga (layout) qancha ketgani yoziladi. Dashboard'dagi 400+ qotishning
  // sababi kodni o'qib topilmadi — xodimlarning o'z kompyuterida o'lchanadi. Qo'llamasa — avvalgidek longtask (sababsiz)
  type LoafScript = { invoker?: string; sourceFunctionName?: string; sourceURL?: string; duration: number; forcedStyleAndLayoutDuration?: number }
  type Loaf = PerformanceEntry & { blockingDuration?: number; styleAndLayoutStart?: number; scripts?: LoafScript[] }
  const loaf = typeof PerformanceObserver !== 'undefined' && (PerformanceObserver.supportedEntryTypes || []).includes('long-animation-frame')
  const shortSrc = (u?: string) => (u || '').split('?')[0].split('/').slice(-2).join('/').replace(/-[0-9a-f]{8,}(?=\.js$)/, '').slice(0, 60)
  if (loaf) {
    watch('long-animation-frame', {}, (raw) => {
      const e = raw as Loaf
      // blockingDuration 0 — kadr kod tufayli emas, brauzer o'zi sekinlatgan (oyna yashirin yoki yopiq): qotish emas
      if (!(e.blockingDuration && e.blockingDuration > 0) || e.duration < LONG_MS || e.startTime - started <= 3000 || duringPrint(e)) return
      const scripts = (e.scripts || []).slice().sort((a, b) => b.duration - a.duration)
      const js = Math.round(scripts.reduce((s, x) => s + x.duration, 0))
      const layout = e.styleAndLayoutStart ? Math.round(e.startTime + e.duration - e.styleAndLayoutStart) : 0
      const forced = Math.round(scripts.reduce((s, x) => s + (x.forcedStyleAndLayoutDuration || 0), 0))
      const top = scripts.slice(0, 2).map((x) => `${Math.round(x.duration)} ${(x.invoker || '?').slice(0, 50)} ${x.sourceFunctionName || ''}@${shortSrc(x.sourceURL)}`.trim())
      // Nima boşladi: kadr davomida (va undan sal oldin) sahifaning qaysi holati özgargan — lib/perf/why.ts
      const why = perfMarksBetween(e.startTime - 30, e.startTime + e.duration)
      push({ kind: 'longtask', page: '', ms: e.duration, detail: `js ${js}, layout ${layout}${forced ? `, forced ${forced}` : ''}${top.length ? ' · ' + top.join(' | ') : ''}${why ? ' · nima: ' + why : ''}` })
    })
  } else {
    watch('longtask', {}, (e) => {
      if (e.duration >= LONG_MS && e.startTime - started > 3000 && !duringPrint(e)) push({ kind: 'longtask', page: '', ms: e.duration })
    })
  }
  // Fayl sudraş hodisalari (dragover…) kiritilmaydi: sudraş paytida brauzer ekranni kam çizadi va ölçov buni «keç javob»
  // deb sanaydi (14.12 da 34 ta soxta yozuv). Bir xil hodisa ketma-ket kelsa — 3 soniyada bitta yozuv (eng uzuni)
  const lastInput = new Map<string, { at: number; ev: Ev }>()
  // Bitta harakat — bitta yozuv: tugma bosilişi brauzerda keydown + keypress + keyup, siçqonça — pointerdown + pointerup +
  // click bölib keladi, hammasining interactionId'si bir xil. Oldin har biri alohida yozilardi — bitta bosiş 3 marta
  // sanalib, ball 3 baravar pasayardi (19.12, 15:02: bitta tugma 1,1 s → 3 ta «keç javob»)
  const byInteraction = new Map<number, Ev>()
  watch('event', { durationThreshold: INPUT_MS } as PerformanceObserverInit, (e) => {
    // Faqat haqiqiy harakat (bosiş, yoziş, teginiş — interactionId > 0). Sichqoncha ustidan öting (pointerenter, mouseover …)
    // hisoblanmaydi: varaq yaşirin turganda bular 100+ soniyalik soxta «keç javob» berardi (14.12, Dashboard).
    // 60 s dan uzun «javob» ham soxta (alert/confirm oynasi yoki uxlagan kompyuter)
    if (!((e as any).interactionId > 0) || e.duration > 60_000) return
    if (e.duration < INPUT_MS || /^drag|^drop$/.test(e.name) || duringPrint(e)) return
    const iid = (e as any).interactionId as number
    const same = byInteraction.get(iid)
    if (same) { same.ms = Math.max(same.ms, Math.round(e.duration)); return }
    const prev = lastInput.get(e.name)
    if (prev && e.startTime - prev.at < 3000) { prev.ev.ms = Math.max(prev.ev.ms, Math.round(e.duration)); return }
    const before = queue.length
    push({ kind: 'input', page: '', ms: e.duration, detail: e.name })
    if (queue.length > before) {
      const ev = queue[queue.length - 1]
      lastInput.set(e.name, { at: e.startTime, ev })
      byInteraction.set(iid, ev)
      if (byInteraction.size > 50) byInteraction.delete(byInteraction.keys().next().value as number)
    }
  })
  watch('resource', {}, (e) => {
    const r = e as PerformanceResourceTiming
    if (r.duration < REQUEST_MS || (r.initiatorType !== 'fetch' && r.initiatorType !== 'xmlhttprequest')) return
    let path = ''
    try { const u = new URL(r.name); path = (u.origin === location.origin ? '' : u.host) + u.pathname } catch { path = r.name }
    // O'z hisobotimiz, fayl yuklaş (katta fayl uzoq ketadi — bu qotiş emas) va Realtime kiritilmaydi
    if (path.startsWith('/api/perf') || /\/api\/files|\/storage\/|r2\.cloudflarestorage|\/realtime\//.test(path)) return
    // Server javobini kutiş (so'rov ketgandan birinçi baytgaça) va yuklab oliş — qaysi qismi sekin ekanini körsatadi.
    // Boşqa domenlar (Supabase) uçun brauzer bu vaqtlarni bermaydi (0) — unda faqat umumiy vaqt yoziladi
    const wait = r.responseStart > 0 && r.requestStart > 0 ? Math.round(r.responseStart - r.requestStart) : 0
    const down = r.responseEnd > 0 && r.responseStart > 0 ? Math.round(r.responseEnd - r.responseStart) : 0
    // Navbat: so'rov boşlanganidan serverga ketguniça (band ulaniş, oldindan yuklaş navbati, qayta ulaniş) —
    // bu vaqt sayt aybi emas, diagnostika uni internetga yozadi (lib/perf/classify.ts)
    const queue = r.requestStart > 0 ? Math.round(r.requestStart - r.startTime) : 0
    // Server vaqti (Tizim 5): mw-auth — middleware, app — handler, cold — server nusxasi endi uyg'ongan (lib/perf/serverTiming.ts)
    const st = ((r as PerformanceResourceTiming & { serverTiming?: { name: string; duration: number }[] }).serverTiming || [])
      .map((x) => `${x.name} ${Math.round(x.duration)}`).join(', ')
    push({ kind: 'request', page: '', ms: r.duration, detail: (wait ? `${path} · kutiş ${wait} ms, yuklaş ${down} ms${queue >= 300 ? `, navbat ${queue} ms` : ''}` : path) + (st ? ` · server: ${st}` : '') })
  })

  const timer = window.setInterval(() => flush(), FLUSH_MS)
  const onHide = () => { if (document.visibilityState === 'hidden') flush(true) }
  document.addEventListener('visibilitychange', onHide)
  window.addEventListener('pagehide', onHide)
  return () => {
    window.clearInterval(timer)
    document.removeEventListener('visibilitychange', onHide)
    window.removeEventListener('pagehide', onHide)
    window.removeEventListener('beforeprint', onBeforePrint)
    window.removeEventListener('afterprint', onAfterPrint)
    observers.forEach((o) => o.disconnect())
    flush(true)
  }
}
