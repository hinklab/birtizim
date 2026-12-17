import { describe, expect, it } from 'vitest'
import { requestIdFor, type RequestRef } from '@/lib/utils/requestId'

// Takroriy yuborishdan himoya (Tizim 4): bir xil ma'lumot qayta yuborilsa — bir xil raqam, server ikkinchi marta yozmaydi
describe('requestIdFor', () => {
  it("bir xil ma'lumot — bir xil raqam", () => {
    const ref: RequestRef = { current: null }
    const a = requestIdFor(ref, { amount: 100, client: 'x' })
    const b = requestIdFor(ref, { amount: 100, client: 'x' })
    expect(a).toBe(b)
    expect(a).toMatch(/^[0-9a-f-]{36}$/)
  })
  it("ma'lumot o'zgarsa — yangi raqam (bu boshqa amal)", () => {
    const ref: RequestRef = { current: null }
    const a = requestIdFor(ref, { amount: 100 })
    const b = requestIdFor(ref, { amount: 200 })
    expect(a).not.toBe(b)
  })
  it('saqlangandan keyin (ref tozalanadi) — xuddi shu ma\'lumot yangi amal', () => {
    const ref: RequestRef = { current: null }
    const a = requestIdFor(ref, { amount: 100 })
    ref.current = null
    expect(requestIdFor(ref, { amount: 100 })).not.toBe(a)
  })
})
