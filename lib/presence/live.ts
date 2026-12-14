'use client'

// Onlayn vaqt — jonli holat (Trello «Onlayn 6», egasi 14.12: limitlarga ta'sir qilmasin).
// Vercel'dan o'tmaydi: Supabase Realtime broadcast (xodimlarda allaqachon ochiq websocket).
//   presence-ask:<company>  — hisobot ochiq turganda 5 daqiqada bir «kim ko'ryapti» signali. Xodim varaqlari tinglaydi.
//   presence-live:<company> — xodim varag'i holatini yuboradi (faqat oxirgi signaldan keyin 6 daqiqa ichida va
//                             faqat holat o'zgarganda yoki signalga javoban). Faqat hisobot tinglaydi.
// Hech kim hisobotni ko'rmasa — birorta ham xabar ketmaydi.

import { useEffect, useRef, useState } from 'react'
import { createClient } from '@/lib/supabase/client'

export type LiveState = 'active' | 'idle' | 'away'
export type LiveMsg = { e: string; c: string; s: LiveState | 'off'; a: number }

export const ASK_TOPIC = (company: string) => `presence-ask:${company}`
export const LIVE_TOPIC = (company: string) => `presence-live:${company}`
export const ASK_EVERY_MS = 5 * 60_000
export const WATCH_TTL_MS = ASK_EVERY_MS + 60_000 // xodim shuncha vaqt signal kelmasa — yuborishni to'xtatadi
const TAB_STALE_MS = WATCH_TTL_MS + 60_000 // varaqdan shuncha xabar kelmasa — yopilgan deb hisoblanadi

const RANK: Record<LiveState, number> = { active: 3, idle: 2, away: 1 }

export type LiveSeg = { s: LiveState; a: number; b: number }
export type LivePerson = { segs: LiveSeg[]; cur: { s: LiveState; a: number } | null; at: number }

/** Hisobot uchun: xodimlarning hozirgi holati va sahifa ochilgandan beri jonli bo'laklar */
export function useLivePresence(companyId: string | null | undefined, enabled: boolean) {
  const [people, setPeople] = useState<Record<string, LivePerson>>({})
  const tabs = useRef(new Map<string, LiveMsg & { t: number }>())
  const state = useRef<Record<string, LivePerson>>({})

  useEffect(() => {
    if (!companyId || !enabled) return
    tabs.current.clear()
    state.current = {}
    setPeople({})
    const sb = createClient()

    // Xodim holati = uning ochiq varaqlaridan eng yaxshisi (faol > harakatsiz > boshqa oynada)
    const recompute = (emp: string, hint?: LiveMsg) => {
      const now = Date.now()
      let best: (LiveMsg & { t: number }) | null = null
      tabs.current.forEach((t) => {
        if (t.e !== emp || t.s === 'off') return
        if (!best || RANK[t.s as LiveState] > RANK[best.s as LiveState]) best = t
      })
      const p = state.current[emp] || { segs: [], cur: null, at: now }
      const nextS = best ? (best as LiveMsg).s as LiveState : null
      if (p.cur?.s !== nextS) {
        if (p.cur) p.segs = [...p.segs, { s: p.cur.s, a: p.cur.a, b: now }]
        // Yangi holat boshi: shu holatni bergan varaqning o'z boshlanish vaqti (javob signaliga bo'lsa — eski bo'lishi mumkin)
        const start = best && hint && (best as LiveMsg).c === hint.c ? Math.min(now, hint.a) : now
        p.cur = nextS ? { s: nextS, a: p.cur ? Math.max(start, p.cur.a) : start } : null
      }
      p.at = now
      state.current = { ...state.current, [emp]: { ...p } }
      setPeople(state.current)
    }

    const live = sb.channel(LIVE_TOPIC(companyId))
      .on('broadcast', { event: 's' }, ({ payload }) => {
        const m = payload as LiveMsg
        if (!m?.e || !m?.c || !m?.s) return
        tabs.current.set(m.c, { ...m, t: Date.now() })
        recompute(m.e, m)
      })
    const ask = sb.channel(ASK_TOPIC(companyId))
    const sendAsk = () => { if (document.visibilityState === 'visible') void ask.httpSend('ask', { t: Date.now() }).catch(() => {}) }
    live.subscribe((st) => { if (st === 'SUBSCRIBED') sendAsk() })

    const askTimer = window.setInterval(sendAsk, ASK_EVERY_MS)
    // Javob bermay qolgan (yopilgan) varaqlar olib tashlanadi
    const sweep = window.setInterval(() => {
      const now = Date.now()
      const hit = new Set<string>()
      tabs.current.forEach((t, k) => { if (now - t.t > TAB_STALE_MS) { tabs.current.delete(k); hit.add(t.e) } })
      hit.forEach((e) => recompute(e))
    }, 30_000)
    const onVis = () => { if (document.visibilityState === 'visible') sendAsk() }
    document.addEventListener('visibilitychange', onVis)
    return () => {
      window.clearInterval(askTimer)
      window.clearInterval(sweep)
      document.removeEventListener('visibilitychange', onVis)
      void sb.removeChannel(live)
      void sb.removeChannel(ask)
    }
  }, [companyId, enabled])

  return people
}
