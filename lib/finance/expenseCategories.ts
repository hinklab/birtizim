// Chiqim kategoriyalari (Moliya → Kassa). Bazada `expenses.expense_category` — shu kalitlardan biri.
// `expenses.category` — bu kategoriya EMAS: u kirim/chiqim va karta/naqdni saqlaydi (income, income_cash, expense, expense_cash).
// Yangi kategoriya qo'shsangiz — oxiriga qo'shing ("other" doim oxirida qolsin); kalitni o'zgartirmang (eski yozuvlar unga bog'langan).

import { hasFeature } from '@/lib/company/features'

export type ExpenseCategoryKey =
  | 'material' | 'zapchast' | 'repair' | 'salary' | 'rent' | 'utility' | 'transport' | 'food'
  | 'office' | 'outsource' | 'marketing' | 'tax_bank' | 'debt' | 'equipment' | 'owner' | 'other'

export type ExpenseCategory = {
  key: ExpenseCategoryKey
  label: string
  /** Kitob qo'shimchasi (mes_books) yoqiq kompaniyadagi nomi — bosmaxona uchun */
  bookLabel?: string
  /** Tavsif matnidan kategoriyani taxmin qilish uchun (kichik harflarda, qism-so'z) */
  hints: string[]
}

export const EXPENSE_CATEGORIES: ExpenseCategory[] = [
  { key: 'material', label: 'Material', bookLabel: 'Qoğoz / Material', hints: ['qog', 'qoğ', 'material', 'kraska', 'bo\'yoq', 'boyoq', 'toner', 'plyonka', 'plenka', 'karton', 'kley', 'prujina', 'skoba', 'laminat'] },
  { key: 'zapchast', label: 'Zapçast', hints: ['zapchast', 'zapçast', 'detal'] },
  { key: 'repair', label: 'Remont', hints: ['remont', 'ta\'mir', 'tamir', 'usta'] },
  { key: 'salary', label: 'Avans / Oylik', hints: ['avans', 'oylik', 'maosh', 'zarplata', 'bonus'] },
  { key: 'rent', label: 'Arenda', hints: ['arenda', 'ijara'] },
  { key: 'utility', label: 'Kommunal (svet, gaz, internet)', hints: ['svet', 'elektr', 'gaz', 'internet', 'kommunal', 'suv puli', 'telefon'] },
  { key: 'transport', label: 'Yöl kira / Yetkazib beriş', hints: ['yandex', 'taksi', 'taxi', 'yo\'l', 'yöl', 'yol kira', 'benzin', 'dostavka', 'yetkaz', 'kuryer', 'pochta'] },
  { key: 'food', label: 'Ovqat / Oşxona', hints: ['non', 'ovqat', 'oshxona', 'oşxona', 'choy', 'çoy', 'suv', 'shakar', 'obed', 'abed', 'abet', 'tushlik'] },
  { key: 'office', label: 'Kanselyariya / Xöjalik', hints: ['kansel', 'ruchka', 'ruçka', 'qalam', 'xo\'jalik', 'xojalik', 'xöjalik', 'tozalash', 'sovun', 'salfetka'] },
  { key: 'outsource', label: 'Taşqi seh', hints: ['tashqi', 'taşqi', 'sex', 'seh', 'outsource'] },
  { key: 'marketing', label: 'Reklama / Marketing', hints: ['reklama', 'target', 'instagram', 'telegram', 'manychat', 'marketing', 'smm', 'banner'] },
  { key: 'tax_bank', label: 'Soliq / Bank xizmati', hints: ['soliq', 'nalog', 'bank', 'komissiya', 'terminal'] },
  { key: 'debt', label: 'Qarz tölovi', hints: ['qarz tölovi', 'qarz to\'lovi', 'qarz tolovi'] },
  { key: 'equipment', label: 'Jihoz / Mebel', hints: ['kreslo', 'stol', 'stul', 'mebel', 'jihoz', 'shkaf', 'şkaf', 'kompyuter', 'printer', 'stanok', 'monitor'] },
  { key: 'owner', label: 'Asoschiga', hints: ['asoschi', 'ozod akaga'] },
  { key: 'other', label: 'Boşqa', hints: [] },
]

const BY_KEY = new Map(EXPENSE_CATEGORIES.map((c) => [c.key, c]))

/** Kategoriya nomi joriy kompaniyaga qarab (bosmaxonada "Qoğoz / Material", boshqasida "Material") */
export function categoryName(c: ExpenseCategory): string {
  return (c.bookLabel && hasFeature('mes_books')) ? c.bookLabel : c.label
}

export const isExpenseCategory = (v: unknown): v is ExpenseCategoryKey => typeof v === 'string' && BY_KEY.has(v as ExpenseCategoryKey)

/** Kalit → nom ("Boşqa" — kalit noma'lum bo'lsa); null → "Kategoriyasiz" */
export function expenseCategoryLabel(key: string | null | undefined): string {
  if (!key) return 'Kategoriyasiz'
  const c = BY_KEY.get(key as ExpenseCategoryKey)
  return c ? categoryName(c) : 'Boşqa'
}

/** Tavsif matnidan kategoriya taxmini (topilmasa null). "Qarz tölovi" birinchi tekshiriladi. */
export function guessExpenseCategory(description: string | null | undefined): ExpenseCategoryKey | null {
  const t = (description || '').toLowerCase().replace(/[ʻʼ‘’`]/g, '\'')
  if (!t.trim()) return null
  const order: ExpenseCategoryKey[] = ['debt', ...EXPENSE_CATEGORIES.map((c) => c.key).filter((k) => k !== 'debt' && k !== 'other')]
  for (const k of order) {
    if (BY_KEY.get(k)!.hints.some((h) => t.includes(h))) return k
  }
  return null
}
