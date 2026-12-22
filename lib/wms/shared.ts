// Ombor (WMS) — brauzer va server uchun umumiy turlar va yordamchilar (2026-12-22, Trello «Ombor 1»).

export const WMS_UNITS = ['dona', 'list', 'kg', 'metr', 'litr', 'rulon'] as const
export type WmsUnit = (typeof WMS_UNITS)[number]

export type WmsItem = {
  id: string
  name: string
  category: string
  unit: string
  pack_name: string | null
  pack_size: number | null
  min_qty: number
  note: string
  archived: boolean
  /** Buyurtma formasidagi qog'oz (kitob hisoblagichi): 'paper:…' / 'cover:…' */
  spec_key: string | null
  /** Qoldiq (jurnal yig'indisi) */
  qty: number
  /** Faol buyurtmalarga band (kerak − chiqarilgani) */
  reserved: number
  /** O'rtacha kirim narxi (bir birlik) */
  avg_price: number | null
  last_move_at: string | null
}

export type WmsMove = {
  id: number
  kind: 'in' | 'out' | 'adjust'
  qty: number
  unit_price: number | null
  reason: string
  order_number: string | null
  happened_on: string
  employee_name: string
  created_at: string
  reverses: number | null
  /** Bu yozuv keyin bekor qilingan */
  reversed: boolean
  /** Belgi: 'writeoff:<sabab>' — hisobdan chiqarish, 'book:<ish>' — avtomatik sarf */
  tag?: string | null
}

/** Umumiy jurnal qatori (hamma materiallar) */
export type WmsJournalRow = WmsMove & { item_id: string; item: string; unit: string }

// Hisobdan chiqarish sabablari (ombordan yo'qotish — ishlab chiqarishga berilgan chiqim emas)
export const WRITEOFF_CAUSES = [
  { value: 'damaged', label: 'Buzilgan / yaroqsiz' },
  { value: 'defect', label: 'Brak (qayta pechat)' },
  { value: 'lost', label: 'Yöqolgan' },
  { value: 'other', label: 'Boşqa' },
] as const
export type WriteoffCause = (typeof WRITEOFF_CAUSES)[number]['value']
export const isWriteoff = (m: { tag?: string | null }) => Boolean(m.tag?.startsWith('writeoff:'))
/** Jurnalda körinadigan tur nomi */
export const moveLabel = (m: Pick<WmsMove, 'kind' | 'tag'>) => (isWriteoff(m) ? 'Hisobdan çiq.' : m.tag?.startsWith('book:') ? 'Avto sarf' : MOVE_LABEL[m.kind])

export const MOVE_LABEL: Record<WmsMove['kind'], string> = { in: 'Kirim', out: 'Çiqim', adjust: 'Tuzatiş' }

/** Bo'sh qoldiq: band qilinganidan ortgani (minus — yetmaydi) */
export const freeQty = (i: Pick<WmsItem, 'qty' | 'reserved'>) => Math.round((i.qty - i.reserved) * 1000) / 1000

/** Kam qoldi: eng kam qoldiq belgilangan va qoldiq undan oşmagan */
export const isLow = (i: Pick<WmsItem, 'qty' | 'min_qty'>) => i.min_qty > 0 && i.qty <= i.min_qty

/** 12 500 / 12,5 — ortiqça nollarsiz */
export function fmtQty(n: number | null | undefined): string {
  if (n == null || !Number.isFinite(n)) return '—'
  return new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 3 }).format(n).replace(/\u00a0/g, ' ')
}

/** Qoldiq öramlarda: 12 500 list → «25 paçka» (töliq bölinmasa — «24 paçka + 300 list») */
export function packsText(i: Pick<WmsItem, 'qty' | 'pack_size' | 'pack_name' | 'unit'>): string {
  if (!i.pack_size || i.qty <= 0) return ''
  const packs = Math.floor(i.qty / i.pack_size + 1e-9)
  const rest = Math.round((i.qty - packs * i.pack_size) * 1000) / 1000
  const name = i.pack_name || 'öram'
  if (!packs) return ''
  return rest > 0 ? `${fmtQty(packs)} ${name} + ${fmtQty(rest)} ${i.unit}` : `${fmtQty(packs)} ${name}`
}

export const parseNum = (v: unknown): number | null => {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null
  const s = String(v ?? '').replace(/\s/g, '').replace(',', '.')
  if (!s) return null
  const n = Number(s)
  return Number.isFinite(n) ? n : null
}

// ── 2-bosqich: yetkazib beruvchilar va xarid

export type WmsSupplier = {
  id: string
  name: string
  phone: string
  note: string
  archived: boolean
  /** Bekor qilinmagan xaridlar soni va jami summasi */
  purchases: number
  total: number
  /** Qarzimiz qoldig'i (Moliya → Qarzlarimiz bo'yicha) */
  debt: number
  last_on: string | null
}

export type WmsPurchase = {
  id: string
  supplier_id: string
  supplier: string
  happened_on: string
  total: number
  paid: number
  method: 'cash' | 'card' | null
  /** Qarzga qolgan qismdan hali to'lanmagani */
  debt: number
  note: string
  employee_name: string
  cancelled: boolean
  lines: { item: string; unit: string; qty: number; unit_price: number | null }[]
}

export const fmtSum = (n: number) => `${fmtQty(Math.round(n))} söm`

// ── 3-bosqich: buyurtmaga band

export type WmsNeedRow = {
  key: string
  /** Qo'lda yozilgan band yozuvi (o'chirish uchun); faqat hisoblangan bo'lsa — null */
  need_id: string | null
  order_id: string
  order_number: string
  order_title: string
  stage: string
  item_id: string
  item: string
  unit: string
  need: number
  issued: number
  /** Hali chiqarilmagan (band) */
  left: number
  /** Qayerdan: «Qölda», «Bosma PDF», «Bosma Muqova» */
  source: string
  note: string
}

// ── 6-bosqich: tayyor mahsulot

export type WmsReadyRow = {
  id: string
  order_number: string
  title: string
  client: string
  quantity: number
  /** Qachondan beri tayyor turibdi */
  ready_at: string
  deadline: string | null
  /** Hali to'lanmagan qoldiq (so'm) */
  unpaid: number
}
