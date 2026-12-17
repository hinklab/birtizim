import { describe, expect, it } from 'vitest'
import { parseUzSum } from '@/lib/finance/parseUzSum'
import { debtOf } from '@/lib/finance/clientsSummary'

// Pul summasini o'qish (Moliya va import) — xodim yozadigan turli ko'rinishlar
describe('parseUzSum', () => {
  const ok: [unknown, number][] = [
    ['1500000', 1_500_000],
    ['1 500 000', 1_500_000],
    ['1.500.000', 1_500_000],
    ['1 500 000', 1_500_000], // Excel'dan nusxalangan bo'sh joy
    ['12,5', 12.5],
    ['-300', -300],
    ['+300', 300],
    ['100+50*2', 200],
    ['1 000 - 250', 750],
    ['10/4', 2.5],
    ["1 200 000 so'm", 1_200_000],
    [250000, 250000],
    [null, 0],
    [undefined, 0],
    ['', 0],
  ]
  for (const [input, value] of ok) {
    it(`${JSON.stringify(input)} → ${value}`, () => {
      expect(parseUzSum(input)).toEqual({ value, error: null })
    })
  }

  for (const bad of ['1 50', '1.50.000', '12,5,0', '100+']) {
    it(`${JSON.stringify(bad)} — xato`, () => {
      const r = parseUzSum(bad)
      expect(r.error).not.toBeNull()
      expect(r.value).toBe(0)
    })
  }
})

describe('debtOf (mijoz qarzi)', () => {
  it("to'langan buyurtmada qarz yo'q", () => {
    expect(debtOf({ remaining_paid: true, remaining_amount: 500, total_amount: 1000 })).toBe(0)
  })
  it("qoldiq bo'lsa — qoldiq", () => {
    expect(debtOf({ remaining_paid: false, remaining_amount: 300, total_amount: 1000 })).toBe(300)
  })
  it("qoldiq yozilmagan bo'lsa — butun summa", () => {
    expect(debtOf({ remaining_paid: false, remaining_amount: null, total_amount: 1000 })).toBe(1000)
  })
  it('manfiy qoldiq — 0', () => {
    expect(debtOf({ remaining_paid: false, remaining_amount: -50, total_amount: 1000 })).toBe(0)
  })
})
