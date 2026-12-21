import { describe, expect, it } from 'vitest'
import { specFactor } from '@/lib/kpi/points'

describe('specFactor — Bosma PDF koeffitsientlari', () => {
  it('Epson 5390 (53/90) — ×1,5 (2 ball → 3)', () => {
    expect(specFactor('pechat', { printer: 'epson_5390', format: 'A5', coverType: 'soft' })).toBe(1.5)
  })
  it('Riso 9150 — ×1', () => {
    expect(specFactor('pechat', { printer: 'riso_9150', format: 'A5', coverType: 'soft' })).toBe(1)
  })
  it('Epson faqat Bosma PDF ga ta\'sir qiladi', () => {
    expect(specFactor('muqova', { printer: 'epson_5390' })).toBe(1)
  })
  it('Qattiq muqova A4 — ×1,5; Epson bilan — ×2,25', () => {
    expect(specFactor('pechat', { printer: 'riso_9150', format: 'A4', coverType: 'hard' })).toBe(1.5)
    expect(specFactor('pechat', { printer: 'epson_5390', format: 'A4', coverType: 'hard' })).toBe(2.25)
  })
  it('spec yo\'q — ×1', () => {
    expect(specFactor('pechat', null)).toBe(1)
  })
})
