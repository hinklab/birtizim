import { describe, it, expect } from 'vitest'
import { pinPrinting, printStartedAt } from '@/lib/orders/printPin'

type O = { id: string; n: number; tracks_done?: string[]; tracks_started?: Record<string, { by: string; at: string }> }
const byN = (a: O, b: O) => a.n - b.n
const ids = (list: O[]) => list.map((o) => o.id)

// 19.12 holati: Doniyor ORD-255 içkisini, Orif ORD-395 muqovasini bosayapti; ORD-322 — içkisini Doniyor keyinroq boshlagan
const list: O[] = [
  { id: '100', n: 100 },
  { id: '255', n: 255, tracks_started: { pechat: { by: 'doniyor', at: '2026-12-19T00:09:00Z' } } },
  { id: '322', n: 322, tracks_started: { pechat: { by: 'doniyor', at: '2026-12-19T08:28:00Z' } } },
  { id: '395', n: 395, tracks_started: { muqova: { by: 'orif', at: '2026-12-19T06:05:00Z' } } },
  { id: '400', n: 400 },
]

describe('pinPrinting', () => {
  it('Doniyorda: avval özi bosayotganlari, keyin Orifniki, keyin qolganlari', () => {
    expect(ids([...list].sort(pinPrinting('doniyor', byN)))).toEqual(['255', '322', '395', '100', '400'])
  })

  it('Orifda: tepada 395', () => {
    expect(ids([...list].sort(pinPrinting('orif', byN)))).toEqual(['395', '255', '322', '100', '400'])
  })

  it('admin (hech narsa bosmayapti): boshlangan ketma-ketlikda', () => {
    expect(ids([...list].sort(pinPrinting(null, byN)))).toEqual(['255', '395', '322', '100', '400'])
  })

  it('tartib ustunga bog\'liq emas — ikkala ustunda bir xil (kartalar yonma-yon qoladi)', () => {
    const muqovaColumn = list.filter((o) => o.id !== '322')
    const pechatOrder = ids([...list].sort(pinPrinting('doniyor', byN))).filter((id) => id !== '322')
    expect(ids([...muqovaColumn].sort(pinPrinting('doniyor', byN)))).toEqual(pechatOrder)
  })

  it('bajarilgan iş endi «Bosilmoqda» emas', () => {
    expect(printStartedAt({ tracks_done: ['pechat'], tracks_started: { pechat: { at: 'x' } } }, 'pechat')).toBeNull()
  })
})
