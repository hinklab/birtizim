import { describe, expect, it } from 'vitest'
import { bookNeeds } from '@/lib/wms/bookNeeds'

// Kitob hisoblagichi: qog'oz sarfi formulasi (egasi bilan kelishilgan, 22.12.2026)
describe('bookNeeds', () => {
  const spec = { pages: 200, paper: 'ilm_a4_80', coverPaper: 'a3_250', coverType: 'soft' }

  it("ichki blok — ikki tomonlama: list = bet ÷ 2 × nusxa; muqova — har nusxaga 1 list", () => {
    expect(bookNeeds([{ spec, quantity: 100 }], 100)).toEqual([
      { track: 'pechat', spec_key: 'paper:ilm_a4_80', qty: 10000 },
      { track: 'muqova', spec_key: 'cover:a3_250', qty: 100 },
    ])
  })

  it('toq bet yuqoriga yaxlitlanadi', () => {
    expect(bookNeeds([{ spec: { ...spec, pages: 95 }, quantity: 10 }], 10)[0]).toEqual({ track: 'pechat', spec_key: 'paper:ilm_a4_80', qty: 480 })
  })

  it("muqovasiz kitobda muqova qog'ozi yo'q", () => {
    expect(bookNeeds([{ spec: { ...spec, coverType: 'none' }, quantity: 5 }], 5).map((n) => n.track)).toEqual(['pechat'])
  })

  it("bitta kitobli eski buyurtmada nusxa buyurtmadan olinadi", () => {
    expect(bookNeeds([{ spec, quantity: null }], 30)[0].qty).toBe(3000)
  })

  it("bir xil qog'ozli ikki kitob qo'shiladi; ko'p kitobli buyurtmada sonsiz kitob hisobga olinmaydi", () => {
    const needs = bookNeeds([{ spec, quantity: 10 }, { spec: { ...spec, pages: 100 }, quantity: 20 }, { spec, quantity: null }], 999)
    expect(needs.find((n) => n.track === 'pechat')?.qty).toBe(1000 + 1000)
    expect(needs.find((n) => n.track === 'muqova')?.qty).toBe(30)
  })

  it("ko'rsatkich yo'q yoki to'liq emas — hech narsa", () => {
    expect(bookNeeds([{ spec: {}, quantity: 10 }], 10)).toEqual([])
    expect(bookNeeds(null, 10)).toEqual([])
    expect(bookNeeds([{ spec: { pages: 0, paper: 'ilm_a4_80' }, quantity: 10 }], 10)).toEqual([])
  })
})
