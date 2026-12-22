import { describe, expect, it } from 'vitest'
import { buildReport, type RItem, type RMove } from '@/lib/wms/reportCalc'

// Ombor hisoboti (5-bosqich): oy sarfi, tannarx, «necha kunga yetadi», narx o'zgarishi
const item = (o: Partial<RItem> & { id: string }): RItem => ({ name: o.id, category: 'Qoğoz', unit: 'list', qty: 0, avg_price: null, archived: false, ...o })
let seq = 0
const mv = (o: Partial<RMove> & { item_id: string; kind: RMove['kind']; qty: number; happened_on: string }): RMove =>
  ({ id: ++seq, unit_price: null, order_id: null, tag: null, reverses: null, reversed: false, ...o })

describe('buildReport', () => {
  const items = [item({ id: 'a', qty: 600, avg_price: 60 }), item({ id: 'b', qty: 10, unit: 'dona' })]
  const moves = [
    mv({ item_id: 'a', kind: 'in', qty: 2000, unit_price: 50, happened_on: '2026-11-20' }),
    mv({ item_id: 'a', kind: 'in', qty: 1000, unit_price: 80, happened_on: '2026-12-02' }),
    mv({ item_id: 'a', kind: 'out', qty: -900, happened_on: '2026-12-05', order_id: 'o1' }),
    mv({ item_id: 'a', kind: 'out', qty: -300, happened_on: '2026-12-10', tag: 'book:pechat', order_id: 'o1' }),
    mv({ item_id: 'a', kind: 'out', qty: -100, happened_on: '2026-12-11', tag: 'writeoff:damaged' }),
    mv({ item_id: 'a', kind: 'out', qty: -500, happened_on: '2026-12-12', reversed: true }),  // bekor qilingan — hisobga olinmaydi
    mv({ item_id: 'a', kind: 'adjust', qty: 500, happened_on: '2026-12-12', reverses: 999 }),  // bekor qilish yozuvi — ham
    mv({ item_id: 'a', kind: 'adjust', qty: -50, happened_on: '2026-12-15' }),                // sanash farqi
    mv({ item_id: 'a', kind: 'out', qty: -600, happened_on: '2026-11-25' }),                  // o'tgan oy, lekin oxirgi 30 kun ichida
    mv({ item_id: 'b', kind: 'out', qty: -5, happened_on: '2026-12-08', order_id: 'o2' }),    // narxsiz material
  ]
  const rep = buildReport({
    month: '2026-12', today: '2026-12-22', items, moves,
    orders: [{ id: 'o1', order_number: 'ORD-1', title: 'Kitob', total_amount: 720000 }, { id: 'o2', order_number: 'ORD-2', title: '', total_amount: 0 }],
    purchases: [
      { supplier: 'Bozor', happened_on: '2026-12-02', total: 80000, paid: 50000, debt: 30000, cancelled: false },
      { supplier: 'Bozor', happened_on: '2026-12-03', total: 99999, paid: 0, debt: 0, cancelled: true },
      { supplier: 'Eski', happened_on: '2026-11-20', total: 100000, paid: 100000, debt: 0, cancelled: false },
    ],
  })
  const a = rep.items.find((x) => x.id === 'a')!

  it('oy sarfi: chiqim va avto sarf birga, hisobdan chiqarish alohida, bekor qilingani yo‘q', () => {
    expect(a.used).toBe(1200)
    expect(a.writtenOff).toBe(100)
    expect(a.value).toBe(1300 * 60)
  })
  it('necha kunga yetadi — oxirgi 30 kun sarfi bo‘yicha (o‘tgan oy oxiri ham kiradi)', () => {
    expect(a.perDay).toBeCloseTo(1900 / 30, 2)
    expect(a.daysLeft).toBe(Math.floor(600 / (1900 / 30)))
  })
  it('buyurtma tannarxi va narxdagi ulushi', () => {
    expect(rep.orders[0]).toMatchObject({ order_number: 'ORD-1', cost: 72000, share: 10 })
    expect(rep.orders.find((o) => o.id === 'o2')).toMatchObject({ cost: 0, share: null })
  })
  it('xulosa: qoldiq qiymati, xarid, sarf, hisobdan chiqarish, sanash farqi, narxsiz', () => {
    expect(rep.summary).toEqual({ stockValue: 36000, unpriced: 1, purchases: 80000, purchasesPaid: 50000, consumed: 72000, writtenOff: 6000, countDiff: -3000 })
    expect(rep.writeoffs).toEqual([{ cause: 'damaged', qty: 100, value: 6000, count: 1 }])
  })
  it('yetkazib beruvchilar — faqat shu oy, bekor qilinmaganlari', () => {
    expect(rep.suppliers).toEqual([{ supplier: 'Bozor', count: 1, total: 80000, paid: 50000, debt: 30000 }])
  })
  it('narx o‘zgarishi: oxirgi kirim oldingisiga nisbatan', () => {
    expect(rep.prices).toEqual([{ id: 'a', name: 'a', unit: 'list', last: 80, prev: 50, changePct: 60, last_on: '2026-12-02' }])
  })
})
