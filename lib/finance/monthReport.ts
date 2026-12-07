// Moliya oylik hisoboti (Excel) — 2026-12-01. Brauzerda, sahifada allaqachon yuklangan ma'lumotdan tuziladi.
// Varaqlar: Xulosa, Kunlik, Kirim, Chiqim, Kategoriyalar, Qarzdorlar. Faqat admin va hisobçi (jamlar ko'rinadi).

import { buildXlsx, downloadBlob, type Cell, type Sheet } from './xlsx'
import { EXPENSE_CATEGORIES, expenseCategoryLabel } from './expenseCategories'
import { formatClientLabel } from '@/lib/orders/displayNumber'

export type ReportTx = {
  type: 'income' | 'expense'
  payment_method?: 'card' | 'cash'
  amount: number
  description: string
  date: string
  created_at?: string
  expense_category?: string | null
}
export type ReportDebtOrder = {
  order_number: string | null
  telegram_card_no: string | null
  order_name: string | null
  total_amount: number | null
  remaining_amount: number | null
  remaining_paid: boolean | null
  created_at: string
  client: { client_code: string | null; first_name: string | null; last_name: string | null; company_name: string | null; phone_primary: string | null } | null
}

const MONTHS = ['Yanvar', 'Fevral', 'Mart', 'Aprel', 'May', 'Iyun', 'Iyul', 'Avgust', 'Sentyabr', 'Oktyabr', 'Noyabr', 'Dekabr']
const ddmm = (iso: string) => (/^\d{4}-\d{2}-\d{2}/.test(iso) ? `${iso.slice(8, 10)}.${iso.slice(5, 7)}.${iso.slice(0, 4)}` : iso)
const hhmm = (ts?: string) => {
  if (!ts) return ''
  const d = new Date(ts)
  return isNaN(d.getTime()) ? '' : d.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Tashkent' })
}
const method = (m?: string) => (m === 'cash' ? 'Naqd' : 'Karta')
const sum = (a: ReportTx[]) => a.reduce((s, t) => s + t.amount, 0)

/** year, month (0–11) — tanlangan oy; tx — barcha kassa yozuvlari (shu oy filtrlanadi); orders — buyurtmalar (qarzdorlar uchun) */
export type ReportTransfer = { date: string; direction: 'cash_to_card' | 'card_to_cash'; amount: number; note: string | null; by?: string | null }

export function exportFinanceMonth(year: number, month: number, tx: ReportTx[], orders: ReportDebtOrder[], transfers: ReportTransfer[] = []) {
  const prefix = `${year}-${String(month + 1).padStart(2, '0')}-`
  const list = tx.filter((t) => (t.date || '').startsWith(prefix)).sort((a, b) => a.date.localeCompare(b.date) || String(a.created_at).localeCompare(String(b.created_at)))
  const inc = list.filter((t) => t.type === 'income')
  const exp = list.filter((t) => t.type === 'expense')
  const cash = (a: ReportTx[]) => sum(a.filter((t) => t.payment_method === 'cash'))
  const card = (a: ReportTx[]) => sum(a.filter((t) => t.payment_method !== 'cash'))
  const title = `${MONTHS[month]} ${year}`

  const debtors = orders
    .filter((o) => o.remaining_paid === false && (Number(o.remaining_amount) || 0) > 0)
    .sort((a, b) => (Number(b.remaining_amount) || 0) - (Number(a.remaining_amount) || 0))
  const debtTotal = debtors.reduce((s, o) => s + (Number(o.remaining_amount) || 0), 0)

  const summary: Cell[][] = [
    ['Körsatkiç', 'Summa (söm)'],
    ['Oy', title],
    ['Jami kirim', sum(inc)],
    ['  Karta', card(inc)],
    ['  Naqd', cash(inc)],
    ['Jami çiqim', sum(exp)],
    ['  Karta', card(exp)],
    ['  Naqd', cash(exp)],
    ['Sof foyda (kirim − çiqim)', sum(inc) - sum(exp)],
    ['Kirim amallari soni', inc.length],
    ['Çiqim amallari soni', exp.length],
    ['Kategoriyasiz çiqimlar', exp.filter((t) => !t.expense_category).length],
    ['Mijozlar qarzi (hozirgi holat)', debtTotal],
    ['Hisobot tuzilgan', new Date().toLocaleString('ru-RU', { timeZone: 'Asia/Tashkent' })],
  ]

  const days = Array.from(new Set(list.map((t) => t.date))).sort()
  const daily: Cell[][] = [['Sana', 'Kirim karta', 'Kirim naqd', 'Çiqim karta', 'Çiqim naqd', 'Sof']]
  for (const d of days) {
    const di = inc.filter((t) => t.date === d)
    const de = exp.filter((t) => t.date === d)
    daily.push([ddmm(d), card(di), cash(di), card(de), cash(de), sum(di) - sum(de)])
  }
  daily.push(['Jami', card(inc), cash(inc), card(exp), cash(exp), sum(inc) - sum(exp)])

  const byCat = new Map<string, { n: number; s: number }>()
  for (const t of exp) {
    const k = t.expense_category || ''
    const v = byCat.get(k) || { n: 0, s: 0 }
    v.n++; v.s += t.amount
    byCat.set(k, v)
  }
  const order = [...EXPENSE_CATEGORIES.map((c) => c.key as string), '']
  const cats: Cell[][] = [['Kategoriya', 'Soni', 'Summa', 'Ulush, %']]
  for (const k of order) {
    const v = byCat.get(k)
    if (!v) continue
    cats.push([expenseCategoryLabel(k || null), v.n, v.s, sum(exp) ? Math.round((v.s / sum(exp)) * 1000) / 10 : 0])
  }
  cats.push(['Jami', exp.length, sum(exp), sum(exp) ? 100 : 0])

  const sheets: Sheet[] = [
    { name: 'Xulosa', rows: summary, widths: [32, 22] },
    { name: 'Kunlik', rows: daily, widths: [12, 16, 16, 16, 16, 16] },
    { name: 'Kirim', rows: [['Sana', 'Vaqt', 'Mijoz / izoh', 'Usul', 'Summa'], ...inc.map((t) => [ddmm(t.date), hhmm(t.created_at), t.description, method(t.payment_method), t.amount])], widths: [12, 8, 48, 8, 16] },
    { name: 'Çiqim', rows: [['Sana', 'Vaqt', 'Kategoriya', 'Izoh', 'Usul', 'Summa'], ...exp.map((t) => [ddmm(t.date), hhmm(t.created_at), expenseCategoryLabel(t.expense_category), t.description, method(t.payment_method), t.amount])], widths: [12, 8, 26, 44, 8, 16] },
    { name: 'Kategoriyalar', rows: cats, widths: [30, 8, 16, 10] },
    {
      name: 'Ötkazmalar',
      rows: [['Sana', 'Yönaliş', 'Summa', 'Izoh', 'Kim'], ...[...transfers].sort((a, b) => a.date.localeCompare(b.date)).map((t) => [
        ddmm(t.date), t.direction === 'cash_to_card' ? 'Naqd → karta' : 'Karta → naqd', t.amount, t.note || '', t.by || '',
      ])],
      widths: [12, 16, 16, 40, 20],
    },
    {
      name: 'Qarzdorlar',
      rows: [
        ['Mijoz', 'Telefon', 'Buyurtma', 'Nomi', 'Sana', 'Jami', 'Qarz'],
        ...debtors.map((o) => [
          formatClientLabel(o.client as any, '—'), o.client?.phone_primary || '', o.order_number || o.telegram_card_no || '', o.order_name || '',
          ddmm((o.created_at || '').slice(0, 10)), Number(o.total_amount) || 0, Number(o.remaining_amount) || 0,
        ]),
        ['Jami', '', '', '', '', '', debtTotal],
      ],
      widths: [24, 16, 12, 30, 12, 14, 14],
    },
  ]
  downloadBlob(buildXlsx(sheets), `Moliya_${year}-${String(month + 1).padStart(2, '0')}.xlsx`)
}
