'use client'

// Juft ustunlar (Bosma PDF | Bosma Muqova) birga aylanishi — kechikishsiz (egasi, 2026-12-21).
//
// Oldin: brauzer bitta ustunni o'zi (alohida oqimda, kompozitorda) surardi, ikkinchisi "scroll" hodisasidan keyin
// unga yetib olardi — surilayotgan ustun oldinda, qo'shnisi bir kadr orqada ko'rinardi.
// Endi g'ildirak, sensorli panel va g'ildirakni bosib surish (avtoaylanish) saytning o'zida bajariladi: har kadrda
// IKKALA ustunning joyi bitta joyda yoziladi — ular bir kadrda, bir xil masofaga suriladi.
// Aylantirish chizig'ini sichqoncha bilan sudrash (kam ishlatiladi) — avvalgidek "scroll" hodisasi orqali.

/** Biz qo'ygan scrollTop'dan keladigan "scroll" hodisasi (aks-sado) — o'tkazib yuboriladi */
const pending = new WeakMap<HTMLElement, number>()

const groupOf = (stage: string) => Array.from(document.querySelectorAll<HTMLElement>(`[data-stage-scroll="${stage}"]`))
const maxOf = (els: HTMLElement[]) => els.reduce((m, el) => Math.max(m, el.scrollHeight - el.clientHeight), 0)
/** Guruhning joriy joyi — eng uzun ustunniki (qisqasi o'z oxirida to'xtab qolgan bo'lishi mumkin) */
const topOf = (els: HTMLElement[]) => els.reduce((m, el) => Math.max(m, el.scrollTop), 0)

/** Guruhdagi hamma ustunlarni bitta joyga (har biri o'z oxirigacha) */
function applyTop(els: HTMLElement[], top: number) {
  for (const el of els) {
    const t = Math.max(0, Math.min(top, el.scrollHeight - el.clientHeight))
    if (Math.abs(el.scrollTop - t) >= 0.5) { pending.set(el, t); el.scrollTop = t }
  }
}

/** Aylantirish chizig'i sudralganda (yoki boshqa yo'l bilan) bitta ustun surilsa — qolganlari unga */
export function syncStageScroll(stage: string, source: HTMLElement) {
  const want = pending.get(source)
  if (want !== undefined) {
    pending.delete(source)
    if (Math.abs(source.scrollTop - want) <= 1) return // aks-sado — o'zimiz surgan joy
  }
  if (anim.has(stage)) return // o'zimiz surayotganda brauzer hodisalari e'tiborsiz
  applyTop(groupOf(stage).filter((el) => el !== source), source.scrollTop)
}

// ── G'ildirak / sensorli panel: silliq, ikkala ustun birga
type Anim = { pos: number; target: number; raf: number }
const anim = new Map<string, Anim>()

function step(stage: string) {
  const a = anim.get(stage)
  if (!a) return
  const els = groupOf(stage)
  const max = maxOf(els)
  a.target = Math.max(0, Math.min(a.target, max))
  a.pos += (a.target - a.pos) * 0.28
  if (Math.abs(a.target - a.pos) < 0.5) a.pos = a.target
  applyTop(els, a.pos)
  if (a.pos === a.target) { anim.delete(stage); return }
  a.raf = requestAnimationFrame(() => step(stage))
}

function onWheel(stage: string, el: HTMLElement, e: WheelEvent) {
  if (e.ctrlKey || e.shiftKey || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return // masshtab / gorizontal — brauzerga
  const dy = e.deltaY * (e.deltaMode === 1 ? 40 : e.deltaMode === 2 ? el.clientHeight : 1)
  if (!dy) return
  e.preventDefault()
  const a = anim.get(stage)
  if (a) { a.target += dy; return }
  const start = topOf(groupOf(stage))
  const next: Anim = { pos: start, target: start + dy, raf: 0 }
  anim.set(stage, next)
  next.raf = requestAnimationFrame(() => step(stage))
}

// ── G'ildirakni bosib surish (avtoaylanish): sichqoncha boshlang'ich nuqtadan qancha uzoq — shuncha tez
let auto: { stage: string; originY: number; y: number; pos: number; raf: number; toggle: boolean; downAt: number } | null = null

function stopAuto() {
  if (!auto) return
  cancelAnimationFrame(auto.raf)
  auto = null
  document.documentElement.style.cursor = ''
  window.removeEventListener('mousemove', onAutoMove, true)
  window.removeEventListener('mouseup', onAutoUp, true)
  window.removeEventListener('mousedown', onAutoDown, true)
  window.removeEventListener('keydown', onAutoKey, true)
  window.removeEventListener('blur', stopAuto)
}
function onAutoMove(e: MouseEvent) { if (auto) auto.y = e.clientY }
function onAutoUp(e: MouseEvent) {
  if (!auto || e.button !== 1) return
  // Tez bosib qo'yib yuborildi va sichqoncha qimirlamadi — "bosib qo'yish" rejimi: keyingi bosishgacha aylanadi
  if (!auto.toggle && Date.now() - auto.downAt < 300 && Math.abs(auto.y - auto.originY) < 6) { auto.toggle = true; return }
  stopAuto()
}
function onAutoDown(e: MouseEvent) { if (auto?.toggle) { e.preventDefault(); e.stopPropagation(); stopAuto() } }
function onAutoKey(e: KeyboardEvent) { if (e.key === 'Escape') stopAuto() }

function autoStep() {
  if (!auto) return
  const d = auto.y - auto.originY
  const dead = 10
  const v = Math.abs(d) <= dead ? 0 : Math.sign(d) * Math.min(60, Math.pow(Math.abs(d) - dead, 1.15) / 6)
  if (v) {
    const els = groupOf(auto.stage)
    auto.pos = Math.max(0, Math.min(auto.pos + v, maxOf(els)))
    applyTop(els, auto.pos)
  }
  auto.raf = requestAnimationFrame(autoStep)
}

function onMouseDown(stage: string, e: MouseEvent) {
  if (e.button !== 1) return
  // Havola ustida — brauzerning odatiy ishi (yangi vkladkada ochish)
  if ((e.target as Element | null)?.closest?.('a[href]')) return
  e.preventDefault() // brauzerning o'z avtoaylanishi (u faqat bitta ustunni surardi) o'rniga
  stopAuto()
  const a = anim.get(stage)
  if (a) { cancelAnimationFrame(a.raf); anim.delete(stage) }
  auto = { stage, originY: e.clientY, y: e.clientY, pos: topOf(groupOf(stage)), raf: 0, toggle: false, downAt: Date.now() }
  document.documentElement.style.cursor = 'ns-resize'
  window.addEventListener('mousemove', onAutoMove, true)
  window.addEventListener('mouseup', onAutoUp, true)
  window.addEventListener('mousedown', onAutoDown, true)
  window.addEventListener('keydown', onAutoKey, true)
  window.addEventListener('blur', stopAuto)
  auto.raf = requestAnimationFrame(autoStep)
}

/** Ustun tanasiga ulanadi (faqat juft ustunlarda). Qaytaradi — uzish funksiyasi */
export function attachStageScroll(el: HTMLElement, stage: string): () => void {
  const wheel = (e: WheelEvent) => onWheel(stage, el, e)
  const down = (e: MouseEvent) => onMouseDown(stage, e)
  // passive: false — g'ildirakda brauzerning o'z aylantirishini to'xtatish uchun
  el.addEventListener('wheel', wheel, { passive: false })
  el.addEventListener('mousedown', down)
  return () => {
    el.removeEventListener('wheel', wheel)
    el.removeEventListener('mousedown', down)
    if (auto?.stage === stage && !document.contains(el)) stopAuto()
  }
}
