import { describe, expect, it } from 'vitest'
import { perfMark, perfMarksBetween } from '@/lib/perf/why'

describe('perfMarksBetween', () => {
  it('oraliqdagi belgilarni takror soni bilan qaytaradi', () => {
    const t0 = performance.now()
    perfMark('doska[orders]')
    perfMark('doska[orders]')
    perfMark('doska[designChat]')
    const t1 = performance.now()
    expect(perfMarksBetween(t0 - 1, t1 + 1)).toBe('doska[orders] ×2, doska[designChat]')
  })
  it('oraliqdan tashqaridagilar kirmaydi va uzunlik cheklangan', () => {
    const t0 = performance.now()
    expect(perfMarksBetween(t0 + 10_000, t0 + 20_000)).toBe('')
    for (let i = 0; i < 80; i++) perfMark(`doska[holat-${i}-uzun-nom]`)
    expect(perfMarksBetween(0, performance.now() + 1).length).toBeLessThanOrEqual(110)
  })
})
