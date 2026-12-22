// Ombor 5-bosqich (2026-12-22, Trello «Ombor 5»): hisobot hisob-kitobi — toza funksiya (bazaga bormaydi, test bilan yopilgan).
// Qiymat (so'm) materialning o'rtacha kirim narxi bilan hisoblanadi; narxi yozilmagan material qiymati 0 va «narxsiz» deb belgilanadi.
// Sarf = ombordan chiqqan (chiqim, avtomatik sarf, hisobdan chiqarish); bekor qilingan yozuvlar hisobga olinmaydi.
// Sanash tuzatishlari sarf emas — alohida ko'rsatiladi (kamomad / ortiqcha).

export type RItem = { id: string; name: string; category: string; unit: string; qty: number; avg_price: number | null; archived: boolean }
export type RMove = {
  id: number; item_id: string; kind: 'in' | 'out' | 'adjust'; qty: number; unit_price: number | null
  happened_on: string; order_id: string | null; tag: string | null; reverses: number | null; reversed: boolean
}
export type ROrder = { id: string; order_number: string; title: string; total_amount: number }
export type RPurchase = { supplier: string; happened_on: string; total: number; paid: number; debt: number; cancelled: boolean }

export type WmsReport = {
  month: string
  summary: { stockValue: number; unpriced: number; purchases: number; purchasesPaid: number; consumed: number; writtenOff: number; countDiff: number }
  /** Material bo'yicha oy sarfi va «necha kunga yetadi» (oxirgi 30 kun o'rtacha sarfi bo'yicha) */
  items: { id: string; name: string; category: string; unit: string; qty: number; used: number; writtenOff: number; value: number; perDay: number; daysLeft: number | null; priced: boolean }[]
  categories: { category: string; value: number }[]
  /** Buyurtma material tannarxi (shu oyda buyurtma raqami bilan chiqarilgan) */
  orders: { id: string; order_number: string; title: string; cost: number; total_amount: number; share: number | null }[]
  writeoffs: { cause: string; qty: number; value: number; count: number }[]
  suppliers: { supplier: string; count: number; total: number; paid: number; debt: number }[]
  /** Narx o'zgarishi: oxirgi kirim narxi oldingisiga nisbatan */
  prices: { id: string; name: string; unit: string; last: number; prev: number; changePct: number; last_on: string }[]
}

const r2 = (n: number) => Math.round(n * 100) / 100
const addDays = (iso: string, days: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10)

export function buildReport(input: {
  month: string            // 'YYYY-MM'
  today: string            // 'YYYY-MM-DD' (Toshkent)
  items: RItem[]
  moves: RMove[]           // oy boshidan (yoki 30 kun oldindan — qaysi erta bo'lsa) hozirgacha; narx tarixi uchun kirimlar — hammasi
  orders: ROrder[]
  purchases: RPurchase[]
}): WmsReport {
  const { month, today, items, moves, orders, purchases } = input
  const inMonth = (d: string) => d.slice(0, 7) === month
  const since30 = addDays(today, -29)
  const byItem = new Map(items.map((i) => [i.id, i]))
  const price = (id: string) => byItem.get(id)?.avg_price ?? null
  const live = moves.filter((m) => !m.reversed && !m.reverses)
  const outs = live.filter((m) => m.kind === 'out' && m.qty < 0)

  const acc = new Map<string, { used: number; writtenOff: number; last30: number }>()
  const of = (id: string) => { let a = acc.get(id); if (!a) { a = { used: 0, writtenOff: 0, last30: 0 }; acc.set(id, a) } return a }
  const orderCost = new Map<string, number>()
  const causes = new Map<string, { qty: number; value: number; count: number }>()
  for (const m of outs) {
    const q = -m.qty
    const p = price(m.item_id) || 0
    const a = of(m.item_id)
    if (m.happened_on >= since30 && m.happened_on <= today) a.last30 += q
    if (!inMonth(m.happened_on)) continue
    if (m.tag?.startsWith('writeoff:')) {
      a.writtenOff += q
      const c = m.tag.slice('writeoff:'.length)
      const w = causes.get(c) || { qty: 0, value: 0, count: 0 }
      w.qty += q; w.value += q * p; w.count++
      causes.set(c, w)
    } else {
      a.used += q
    }
    if (m.order_id) orderCost.set(m.order_id, (orderCost.get(m.order_id) || 0) + q * p)
  }

  const rows = items.filter((i) => !i.archived || acc.has(i.id)).map((i) => {
    const a = acc.get(i.id) || { used: 0, writtenOff: 0, last30: 0 }
    const perDay = a.last30 / 30
    return {
      id: i.id, name: i.name, category: i.category, unit: i.unit, qty: i.qty, used: r2(a.used), writtenOff: r2(a.writtenOff),
      value: Math.round((a.used + a.writtenOff) * (i.avg_price || 0)), perDay: r2(perDay),
      daysLeft: perDay > 0 ? Math.max(0, Math.floor(i.qty / perDay)) : null, priced: i.avg_price != null,
    }
  }).filter((x) => x.used > 0 || x.writtenOff > 0 || x.qty !== 0)
    .sort((a, b) => b.value - a.value || a.name.localeCompare(b.name))

  const cats = new Map<string, number>()
  for (const x of rows) if (x.value > 0) cats.set(x.category || 'Toifasiz', (cats.get(x.category || 'Toifasiz') || 0) + x.value)

  const orderById = new Map(orders.map((o) => [o.id, o]))
  const orderRows = Array.from(orderCost.entries()).map(([id, cost]) => {
    const o = orderById.get(id)
    const total = o?.total_amount || 0
    return { id, order_number: o?.order_number || '—', title: o?.title || '', cost: Math.round(cost), total_amount: total, share: total > 0 ? r2((cost / total) * 100) : null }
  }).sort((a, b) => b.cost - a.cost)

  const sup = new Map<string, { count: number; total: number; paid: number; debt: number }>()
  for (const p of purchases) {
    if (p.cancelled || !inMonth(p.happened_on)) continue
    const s = sup.get(p.supplier) || { count: 0, total: 0, paid: 0, debt: 0 }
    s.count++; s.total += p.total; s.paid += p.paid; s.debt += p.debt
    sup.set(p.supplier, s)
  }

  // Narx o'zgarishi: bekor qilinmagan, narxli kirimlar — sanasi (va id) bo'yicha oxirgi ikkitasi
  const ins = new Map<string, RMove[]>()
  for (const m of live) if (m.kind === 'in' && m.unit_price != null && m.unit_price > 0) ins.set(m.item_id, [...(ins.get(m.item_id) || []), m])
  const prices: WmsReport['prices'] = []
  for (const [id, list] of Array.from(ins.entries())) {
    const it = byItem.get(id)
    if (!it || list.length < 2) continue
    list.sort((a, b) => a.happened_on.localeCompare(b.happened_on) || a.id - b.id)
    const last = list[list.length - 1], prev = list[list.length - 2]
    if (last.unit_price === prev.unit_price) continue
    prices.push({ id, name: it.name, unit: it.unit, last: last.unit_price!, prev: prev.unit_price!, changePct: r2(((last.unit_price! - prev.unit_price!) / prev.unit_price!) * 100), last_on: last.happened_on })
  }
  prices.sort((a, b) => Math.abs(b.changePct) - Math.abs(a.changePct))

  const countDiff = live.filter((m) => m.kind === 'adjust' && inMonth(m.happened_on)).reduce((s, m) => s + m.qty * (price(m.item_id) || 0), 0)
  const active = items.filter((i) => !i.archived)
  return {
    month,
    summary: {
      stockValue: Math.round(active.reduce((s, i) => s + (i.qty > 0 && i.avg_price ? i.qty * i.avg_price : 0), 0)),
      unpriced: active.filter((i) => i.qty > 0 && i.avg_price == null).length,
      purchases: Math.round(Array.from(sup.values()).reduce((s, x) => s + x.total, 0)),
      purchasesPaid: Math.round(Array.from(sup.values()).reduce((s, x) => s + x.paid, 0)),
      consumed: rows.reduce((s, x) => s + Math.round(x.used * ((byItem.get(x.id)?.avg_price) || 0)), 0),
      writtenOff: Math.round(Array.from(causes.values()).reduce((s, x) => s + x.value, 0)),
      countDiff: Math.round(countDiff),
    },
    items: rows,
    categories: Array.from(cats.entries()).map(([category, value]) => ({ category, value })).sort((a, b) => b.value - a.value),
    orders: orderRows,
    writeoffs: Array.from(causes.entries()).map(([cause, w]) => ({ cause, qty: r2(w.qty), value: Math.round(w.value), count: w.count })).sort((a, b) => b.value - a.value),
    suppliers: Array.from(sup.entries()).map(([supplier, s]) => ({ supplier, ...s })).sort((a, b) => b.total - a.total),
    prices,
  }
}
