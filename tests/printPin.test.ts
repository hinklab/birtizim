import { describe, it, expect } from 'vitest'
import { pinPrinting, printStartedAt } from '@/lib/orders/printPin'

type O = { id: string; n: number; tracks_done?: string[]; tracks_started?: Record<string, { at: string }> }
const byN = (a: O, b: O) => a.n - b.n
const ids = (list: O[]) => list.map((o) => o.id)

describe('pinPrinting', () => {
  const list: O[] = [
    { id: 'a', n: 1 },
    { id: 'b', n: 2, tracks_started: { pechat: { at: '2026-12-19T09:00:00Z' } } },
    { id: 'c', n: 3 },
    { id: 'd', n: 4, tracks_started: { pechat: { at: '2026-12-19T08:00:00Z' } } },
  ]

  it('«Bosilmoqda» kartalar tepada, boshlangan ketma-ketlikda; qolganlari tanlangan tartibda', () => {
    expect(ids([...list].sort(pinPrinting('pechat', byN)))).toEqual(['d', 'b', 'a', 'c'])
  })

  it('boshqa iş (muqova) ustunida pechat belgisi tartibga ta\'sir qilmaydi', () => {
    expect(ids([...list].sort(pinPrinting('muqova', byN)))).toEqual(['a', 'b', 'c', 'd'])
  })

  it('bajarilgan iş endi «Bosilmoqda» emas', () => {
    expect(printStartedAt({ tracks_done: ['pechat'], tracks_started: { pechat: { at: 'x' } } }, 'pechat')).toBeNull()
  })
})
