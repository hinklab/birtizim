import { describe, expect, it } from 'vitest'
import { dueTime, parseDbTime, quantile, tashkentDay, weekStart, workHoursBetween } from '@/lib/orders/leadStats'

// Muddatlar hisoboti: vaqt zonasi xatosi bir marta bo'lgan (27.11: zonasiz vaqt 5 soat erta o'qilgan) — qaytmasin
describe('vaqt', () => {
  it("zonasiz baza vaqti UTC deb o'qiladi", () => {
    expect(parseDbTime('2026-12-17T04:00:00')).toBe(Date.parse('2026-12-17T04:00:00Z'))
    expect(parseDbTime('2026-12-17T09:00:00+05:00')).toBe(Date.parse('2026-12-17T04:00:00Z'))
    expect(parseDbTime(null)).toBeNull()
    expect(parseDbTime('xato')).toBeNull()
  })

  it('Toshkent sanasi: UTC 20:00 — ertasi kun', () => {
    expect(tashkentDay(Date.parse('2026-12-17T18:59:00Z'))).toBe('2026-12-17')
    expect(tashkentDay(Date.parse('2026-12-17T19:00:00Z'))).toBe('2026-12-18')
  })

  it('hafta dushanbadan boshlanadi', () => {
    expect(weekStart('2026-12-17')).toBe('2026-12-14') // payshanba → dushanba
    expect(weekStart('2026-12-14')).toBe('2026-12-14')
    expect(weekStart('2026-12-20')).toBe('2026-12-14') // yakshanba
  })

  it("muddat: soat yo'q — 18:00 Toshkent", () => {
    expect(dueTime('2026-12-17', null)).toBe(Date.parse('2026-12-17T13:00:00Z'))
    expect(dueTime('2026-12-17', '10:30')).toBe(Date.parse('2026-12-17T05:30:00Z'))
    expect(dueTime(null, null)).toBeNull()
  })
})

describe('ish soatlari (9:00–18:00, yakshanba dam)', () => {
  const at = (s: string) => Date.parse(`${s}+05:00`)
  it('bir kun ichida', () => {
    expect(workHoursBetween(at('2026-12-17T10:00:00'), at('2026-12-17T12:30:00'))).toBe(2.5)
  })
  it('ishdan tashqari vaqt sanalmaydi', () => {
    expect(workHoursBetween(at('2026-12-17T17:00:00'), at('2026-12-18T10:00:00'))).toBe(2)
  })
  it("yakshanba o'tkazib yuboriladi", () => {
    // shanba 17:00 → dushanba 10:00: shanba 1 soat + dushanba 1 soat
    expect(workHoursBetween(at('2026-12-19T17:00:00'), at('2026-12-21T10:00:00'))).toBe(2)
  })
  it('teskari oraliq — 0', () => {
    expect(workHoursBetween(at('2026-12-17T12:00:00'), at('2026-12-17T10:00:00'))).toBe(0)
  })
})

describe('quantile', () => {
  it('median va chekkalar', () => {
    expect(quantile([5, 1, 3], 0.5)).toBe(3)
    expect(quantile([1, 2, 3, 4], 0.5)).toBe(2.5)
    expect(quantile([7], 0.9)).toBe(7)
    expect(quantile([], 0.5)).toBeNull()
  })
})
