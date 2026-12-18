'use client'

// Kanban kartalari harakati (FLIP): taxta o'zgarishidan OLDIN hamma kartalar joyi yozib olinadi, keyin har bir karta
// eski joyidan yangi joyiga prujina (spring) bilan siljiydi. Faqat transform/opacity — brauzer kompozitorida (WAAPI),
// sahifa band bo'lsa ham silliq. Ko'chgan karta ham, uning o'rniga suriladigan qo'shnilari ham birga harakatlanadi —
// oldingi "sakrash" (qo'shnilar bir zumda joyiga tushishi) yo'q. Animatsiya yarim yo'lda bo'lsa — joriy ko'rinishidan
// davom etadi (uzilmaydi).

import { animate } from 'motion/mini'
import { spring } from 'motion'

type Controls = ReturnType<typeof animate>
export type BoardSnapshot = { byKey: Map<string, DOMRect>; byOrder: Map<string, DOMRect> }

const CARD_SELECTOR = '[data-order-card="true"]'
const running = new WeakMap<HTMLElement, Controls>()

/** Karta siljishi: tez boshlanadi, yumshoq to'xtaydi, deyarli sakramaydi */
const MOVE = { type: spring, visualDuration: 0.42, bounce: 0.12 } as const
const ENTER = { type: spring, visualDuration: 0.36, bounce: 0.1 } as const

const bodyOf = (el: HTMLElement) => (el.querySelector('[data-card-body="true"]') || el.firstElementChild) as HTMLElement | null
const orderIdOfEl = (el: HTMLElement) => el.id.replace('order-card-', '').split('--')[0]

/**
 * Ekrandan tashqaridagi (content-visibility: auto bilan chizilmay turgan) karta ölçanmaydi: uning joyini so'raş
 * brauzerni o'şa yaşirin kartalarni ham joylaşga majbur qiladi — yuzta karta bölsa 400–900 ms qotiş (18.12 diagnostika).
 * Körinmaydigan karta uçun animatsiya baribir kerak emas.
 */
const onScreen = (el: HTMLElement) =>
  typeof el.checkVisibility === 'function' ? el.checkVisibility({ contentVisibilityAuto: true } as CheckVisibilityOptions) : true

export function motionAllowed(): boolean {
  if (typeof window === 'undefined' || document.hidden) return false
  return !window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

/** Hozirgi (ko'rinib turgan) joylar — animatsiya ketayotgan bo'lsa, uning shu ondagi holati */
export function snapshotBoard(): BoardSnapshot {
  const byKey = new Map<string, DOMRect>()
  const byOrder = new Map<string, DOMRect>()
  document.querySelectorAll<HTMLElement>(CARD_SELECTOR).forEach((el) => {
    if (!onScreen(el)) return
    const body = bodyOf(el)
    if (!body) return
    const r = body.getBoundingClientRect()
    if (!r.width && !r.height) return
    byKey.set(el.id, r)
    const id = orderIdOfEl(el)
    if (!byOrder.has(id)) byOrder.set(id, r)
  })
  return { byKey, byOrder }
}

/**
 * Yozib olingan joylardan yangi joylarga siljitadi.
 * entrances — taxtaga yangi kelgan buyurtmalar (eski joyi yo'q): yuqoridan ohista paydo bo'ladi.
 * Bo'lingan bosqichga o'tgan buyurtma (Bosma PDF + Bosma Muqova) — bitta eski joyidan har bir qismiga tarqaladi.
 */
export function playBoardFlip(
  snap: BoardSnapshot,
  entrances: Set<string>,
  hooks: { onStart?: () => void; onEnd?: () => void } = {}
) {
  if (!motionAllowed()) return
  const all = Array.from(document.querySelectorAll<HTMLElement>(CARD_SELECTOR))

  // 1. Yozish: ketayotgan animatsiyalar to'xtatiladi — haqiqiy (yangi) joyni o'lchash uchun
  all.forEach((el) => { const b = bodyOf(el); if (b) { running.get(b)?.cancel(); running.delete(b) } })
  const els = all.filter(onScreen)
  const bodies = els.map(bodyOf)
  // 2. O'qish: yangi joylar (hammasi birdaniga — layout bir marta hisoblanadi)
  const rects = bodies.map((b) => b?.getBoundingClientRect() ?? null)

  // 3. Yozish: har bir karta eski joyidan suriladi
  const partIndex = new Map<string, number>()
  els.forEach((el, i) => {
    const body = bodies[i]
    const now = rects[i]
    if (!body || !now) return
    const orderId = orderIdOfEl(el)
    const exact = snap.byKey.get(el.id)
    const prev = exact ?? snap.byOrder.get(orderId)

    if (!prev) {
      if (!entrances.has(orderId)) return
      const n = partIndex.get(orderId) ?? 0
      partIndex.set(orderId, n + 1)
      run(body, el, { opacity: [0, 1], transform: ['translateY(-12px) scale(0.97)', 'none'] }, { ...ENTER, delay: n * 0.06 }, false, hooks)
      return
    }

    const dx = prev.left - now.left
    const dy = prev.top - now.top
    if (Math.abs(dx) < 1 && Math.abs(dy) < 1) return
    // Boshqa qismning joyidan uchsa (bo'linish) — qismlar ketma-ket tarqaladi
    const n = exact ? 0 : (partIndex.get(orderId) ?? 0)
    if (!exact) partIndex.set(orderId, n + 1)
    const crossing = Math.abs(dx) > 24
    run(body, el, { transform: [`translate(${dx}px, ${dy}px)`, 'none'] }, { ...MOVE, delay: n * 0.05 }, crossing, hooks)
  })
}

function run(
  body: HTMLElement,
  container: HTMLElement,
  keyframes: Record<string, (string | number)[]>,
  options: Record<string, unknown>,
  lift: boolean,
  hooks: { onStart?: () => void; onEnd?: () => void }
) {
  // Ustundan ustunga uchayotgan karta qo'shni ustunlar ostida qolib ketmasin
  const col = lift ? (container.closest('[id^="kanban-column-"]') as HTMLElement | null) : null
  if (lift) {
    container.style.zIndex = '50'
    if (col) col.style.zIndex = '40'
  }
  // Boshlang'ich holat darhol (kechikish bo'lsa ham karta yangi joyida bir lahza ko'rinib qolmaydi)
  const first = Object.fromEntries(Object.entries(keyframes).map(([k, v]) => [k, String(v[0])]))
  Object.assign(body.style, first)
  hooks.onStart?.()
  const controls = animate(body, keyframes as any, options as any)
  running.set(body, controls)
  let done = false
  const finish = () => {
    if (done) return
    done = true
    body.style.transform = ''
    body.style.opacity = ''
    if (running.get(body) === controls) running.delete(body)
    if (lift) {
      container.style.zIndex = ''
      if (col) col.style.zIndex = ''
    }
    hooks.onEnd?.()
  }
  // Bekor qilinsa ham (yangi harakat) — inline holat tozalanadi, hisoblagich kamayadi
  controls.then(finish, finish)
  // Kadrlar to'xtab qolsa (vkladka fonda) — inline holat va hisoblagich baribir tozalanadi
  setTimeout(finish, 1200 + Number(options.delay || 0) * 1000)
  const origCancel = controls.cancel.bind(controls)
  controls.cancel = () => { origCancel(); finish() }
}

/** Karta taxtadan ketishi (arxiv, bekor qilish, bajarilgan qism): ohista so'nadi — keyin qo'shnilar suriladi */
export function fadeOutCard(container: HTMLElement, onComplete: () => void) {
  const body = bodyOf(container)
  if (!body || !motionAllowed()) { onComplete(); return }
  running.get(body)?.cancel()
  container.style.pointerEvents = 'none'
  let called = false
  const done = () => { if (!called) { called = true; onComplete() } }
  animate(body, { opacity: [1, 0], transform: ['none', 'scale(0.96)'] }, { duration: 0.18, ease: [0.4, 0, 1, 1] })
    .then(() => {
      // Holat yangilanib karta DOMdan olib tashlanguncha ko'rinmay tursin
      body.style.opacity = '0'
      done()
    }, done)
  // Vkladka yashirin bo'lsa kadrlar to'xtashi mumkin — holat baribir yangilansin
  setTimeout(done, 600)
}
