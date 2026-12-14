'use client'

// Onlayn vaqt (2026-12-14, egasi tasdiqlagan reja — Trello «Onlayn 1–2»). Xodim saytda qancha faol bo'lganini o'lchaydi.
//   active — sayt varag'i ko'rinib turibdi, oyna tanlangan va oxirgi 10 daqiqada harakat bor (sichqoncha, klaviatura,
//            aylantirish, bosish yoki video o'ynayapti)
//   idle   — sayt tanlangan, lekin 10 daqiqadan beri harakat yo'q (oxirgi harakatdan boshlab sanaladi)
//   away   — sayt ochiq, lekin boshqa varaq yoki boshqa dastur (Yandex, Chrome, Telegram ...) tanlangan
//   (yozuv yo'q vaqt — oflayn: sayt yopiq, kompyuter uxlagan yoki internet yo'q)
// Boshqa saytlar nomi yozilmaydi — brauzer buni bermaydi ham.
//
// Serverga yuklamani kamaytirish: har varaq o'z oraliqlarini localStorage'ga yozadi, serverga esa FAQAT bitta varaq
// (Web Locks bilan tanlangan «yuboruvchi») 10 daqiqada bir marta va sayt yopilayotganda yuboradi. Yangi ma'lumot
// bo'lmasa — yubormaydi. Xato bo'lsa darhol qayta urinmaydi: navbat saqlanadi, oraliq 10 → 20 → 40 daqiqaga cho'ziladi.

import { useEffect } from 'react'
import { createClient } from '@/lib/supabase/client'
import { ASK_TOPIC, LIVE_TOPIC, WATCH_TTL_MS, type LiveMsg } from '@/lib/presence/live'

type State = 'active' | 'idle' | 'away'
type Span = { c: string; s: State; a: number; b: number } // client, state, start ms, end ms
type Open = Span & { seen: number }

const IDLE_MS = 10 * 60_000
const TICK_MS = 20_000
const FLUSH_MS = 10 * 60_000
const MAX_BACKOFF_MS = 40 * 60_000
const STALE_MS = 2 * 60_000 // varaq shuncha yangilanmasa — yopilgan yoki kompyuter uxlagan
const MIN_SPAN_MS = 1000

export function PresenceTracker({ employeeId, companyId }: { employeeId?: string | null; companyId?: string | null }) {
  useEffect(() => {
    if (!employeeId || typeof window === 'undefined' || !('localStorage' in window)) return
    const QKEY = `presence:q:${employeeId}` // tugagan oraliqlar navbati
    const OKEY = `presence:o:${employeeId}:` // har varaqning ochiq oralig'i
    const client = Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4)

    const read = <T,>(k: string, d: T): T => { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) as T : d } catch { return d } }
    const write = (k: string, v: unknown) => { try { localStorage.setItem(k, JSON.stringify(v)) } catch { /* to'la */ } }

    let lastAct = Date.now()
    let open: Open | null = null

    // ── Jonli holat (lib/presence/live.ts): faqat hisobotni kimdir ko'rib turganda, faqat o'zgarganda, Vercel'siz
    let watchedUntil = 0
    let liveSent: LiveMsg['s'] | null = null
    let liveTimer = 0
    const sb = companyId ? createClient() : null
    const liveCh = sb && companyId ? sb.channel(LIVE_TOPIC(companyId)) : null // obuna bo'linmaydi — faqat yuboriladi
    const sendLive = (s: LiveMsg['s']) => {
      if (!liveCh || Date.now() > watchedUntil || s === liveSent) return
      liveSent = s
      const msg: LiveMsg = { e: employeeId, c: client, s, a: open?.a ?? Date.now() }
      void liveCh.httpSend('s', msg).catch(() => { liveSent = null })
    }
    // Tez almashishlar (boshqa oynaga o'tib-qaytish) bitta xabarga yig'iladi
    const liveNotify = () => {
      if (!liveCh || Date.now() > watchedUntil) return
      window.clearTimeout(liveTimer)
      liveTimer = window.setTimeout(() => sendLive(open?.s ?? 'off'), 2000)
    }

    const current = (): State => {
      if (document.visibilityState !== 'visible' || !document.hasFocus()) return 'away'
      const playing = Array.from(document.querySelectorAll('video')).some((v) => !v.paused && !v.ended)
      if (playing) lastAct = Date.now()
      return Date.now() - lastAct < IDLE_MS ? 'active' : 'idle'
    }
    const saveOpen = () => { if (open) write(OKEY + client, open) }
    const close = (end: number) => {
      if (!open) return
      const span: Span = { c: open.c, s: open.s, a: open.a, b: Math.max(open.a, end) }
      if (span.b - span.a >= MIN_SPAN_MS) {
        const q = read<Span[]>(QKEY, [])
        q.push(span)
        write(QKEY, q.slice(-2000))
      }
      open = null
      try { localStorage.removeItem(OKEY + client) } catch { /* */ }
    }
    const update = () => {
      const now = Date.now()
      // Kompyuter uxlagan / brauzer varaqni to'xtatgan: oraliq oxirgi ko'rilgan paytda yopiladi
      if (open && now - open.seen > STALE_MS) close(open.seen)
      let s = current()
      // Harakatsizlik oxirgi harakatdan boshlanadi (10 daqiqa kutilgani ham harakatsiz)
      let start = now
      if (s === 'idle' && open?.s === 'active') { close(lastAct); start = lastAct }
      if (open && open.s !== s) close(now)
      if (!open) open = { c: client, s, a: start, b: now, seen: now }
      open.b = now; open.seen = now
      saveOpen()
      if (s !== liveSent) liveNotify()
      return s
    }

    // ── Harakat belgilari (tez-tez keladi — faqat vaqt yoziladi, holat o'zgarsagina qayta hisoblanadi)
    const onAct = () => {
      const was = Date.now() - lastAct >= IDLE_MS
      lastAct = Date.now()
      if (was || open?.s !== 'active') update()
    }
    const onView = () => update()
    const acts = ['mousedown', 'keydown', 'wheel', 'touchstart', 'scroll', 'pointermove'] as const
    let moveAt = 0
    const onMove = () => { const n = Date.now(); if (n - moveAt > 5000) { moveAt = n; onAct() } }
    acts.forEach((e) => window.addEventListener(e, e === 'pointermove' ? onMove : onAct, { passive: true, capture: true }))
    document.addEventListener('visibilitychange', onView)
    window.addEventListener('focus', onView)
    window.addEventListener('blur', onView)
    update()
    const tick = window.setInterval(() => update(), TICK_MS)

    // ── Yuborish (faqat yuboruvchi varaq)
    const collect = () => {
      const now = Date.now()
      const q = read<Span[]>(QKEY, [])
      const opens: Span[] = []
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i)
        if (!k || !k.startsWith(OKEY)) continue
        const o = read<Open | null>(k, null)
        if (!o) continue
        // Yopilgan (o'lik) varaq oralig'i — oxirgi ko'rilgan paytda tugagan deb navbatga o'tadi
        if (now - o.seen > STALE_MS && k !== OKEY + client) {
          if (o.seen - o.a >= MIN_SPAN_MS) q.push({ c: o.c, s: o.s, a: o.a, b: o.seen })
          try { localStorage.removeItem(k) } catch { /* */ }
        } else if (o.b - o.a >= MIN_SPAN_MS) opens.push({ c: o.c, s: o.s, a: o.a, b: o.b })
      }
      write(QKEY, q)
      return { q, opens }
    }
    let lastSig = ''
    const body = (q: Span[], opens: Span[]) => JSON.stringify({
      spans: [...q, ...opens].map((x) => ({ client_id: x.c, state: x.s, started_at: new Date(x.a).toISOString(), ended_at: new Date(x.b).toISOString() })),
    })
    const flush = async (): Promise<boolean> => {
      update()
      const { q, opens } = collect()
      const sig = JSON.stringify([q.length, q[q.length - 1]?.b, opens.map((o) => [o.c, o.a, Math.round(o.b / 60_000)])])
      if ((!q.length && !opens.length) || sig === lastSig) return true // yangi ma'lumot yo'q
      try {
        const res = await fetch('/api/presence', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: body(q, opens) })
        if (!res.ok) return res.status === 401 || res.status === 403 // kirish yo'q — keyin urinish foydasiz
        // Yuborilganlar navbatdan olinadi (shu orada qo'shilgani qoladi)
        const now = read<Span[]>(QKEY, [])
        write(QKEY, now.slice(q.length))
        lastSig = sig
        return true
      } catch { return false }
    }

    let stop = false
    let releaseLock: (() => void) | null = null
    let flushTimer = 0
    const lead = async () => {
      let delay = FLUSH_MS
      const loop = async () => {
        if (stop) return
        const ok = await flush()
        delay = ok ? FLUSH_MS : Math.min(delay * 2, MAX_BACKOFF_MS)
        flushTimer = window.setTimeout(loop, delay)
      }
      // Birinchi yuborish — oldingi kundan qolgan navbat bo'lsa ham bir daqiqadan keyin
      flushTimer = window.setTimeout(loop, 60_000)
    }
    const locks = (navigator as any).locks
    if (locks?.request) {
      // Yuboruvchi varaq yopilsa — qulf keyingi varaqqa o'tadi
      locks.request(`presence-sender:${employeeId}`, () => new Promise<void>((res) => { releaseLock = res; if (!stop) void lead(); else res() })).catch(() => {})
    } else {
      void lead()
    }

    // Sayt yopilayotganda: shu varaq oralig'i yopiladi; yuboruvchi bo'lsa — navbat sendBeacon bilan ketadi
    const onHide = () => {
      update()
      window.clearTimeout(liveTimer)
      sendLive('off')
      if (releaseLock || !locks?.request) {
        const { q, opens } = collect()
        if ((q.length || opens.length) && navigator.sendBeacon?.('/api/presence', new Blob([body(q, opens)], { type: 'application/json' }))) {
          write(QKEY, [])
        }
      }
    }
    window.addEventListener('pagehide', onHide)

    // Hisobot «kim ko'ryapti» deb so'radi — 6 daqiqa davomida holat o'zgarishlari yuboriladi
    const askCh = sb && companyId ? sb.channel(ASK_TOPIC(companyId)).on('broadcast', { event: 'ask' }, () => {
      watchedUntil = Date.now() + WATCH_TTL_MS
      liveSent = null
      window.clearTimeout(liveTimer)
      liveTimer = window.setTimeout(() => sendLive(update()), Math.random() * 1500) // hamma bir vaqtda javob bermasin
    }).subscribe() : null

    return () => {
      stop = true
      window.clearInterval(tick)
      window.clearTimeout(flushTimer)
      acts.forEach((e) => window.removeEventListener(e, e === 'pointermove' ? onMove : onAct, { capture: true }))
      document.removeEventListener('visibilitychange', onView)
      window.removeEventListener('focus', onView)
      window.removeEventListener('blur', onView)
      window.removeEventListener('pagehide', onHide)
      window.clearTimeout(liveTimer)
      sendLive('off')
      close(Date.now())
      releaseLock?.()
      if (sb && askCh) void sb.removeChannel(askCh)
      if (sb && liveCh) void sb.removeChannel(liveCh)
    }
  }, [employeeId, companyId])

  return null
}
