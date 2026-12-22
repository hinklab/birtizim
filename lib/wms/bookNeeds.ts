// Kitob hisoblagichi (Ombor 3-bosqich, 2026-12-22): buyurtmadagi texnik ko'rsatkichdan qog'oz sarfi.
// Faqat «Kitob buyurtmalari» qo'shimchasi yoqilgan kompaniyada ishlatiladi. Formula egasi bilan kelishilgan (22.12):
//   • ichki blok (Bosma PDF): ikki tomonlama — list = pechat betlari ÷ 2 (toq bo'lsa yuqoriga) × nusxa;
//   • muqova (Bosma Muqova): har nusxaga 1 list; muqovasiz kitobda — yo'q;
//   • brak zaxirasi qo'shilmaydi (haqiqiy brak alohida chiqim bo'lib yoziladi).
// Material buyurtma formasidagi qiymat bo'yicha topiladi: wms_items.spec_key = 'paper:<qiymat>' / 'cover:<qiymat>'.

import { COVER_PAPERS, PAPERS, isNoCover } from '@/lib/orders/bookSpec'

export type BookTrack = 'pechat' | 'muqova'
export type BookNeed = { track: BookTrack; spec_key: string; qty: number }

type ItemLike = { spec?: unknown; quantity?: number | string | null }

export const BOOK_TRACK_LABEL: Record<BookTrack, string> = { pechat: 'Bosma PDF', muqova: 'Bosma Muqova' }
export const autoKey = (track: BookTrack) => `book:${track}`

/** Material bog'lash ro'yxati (Material oynasida): buyurtma formasidagi qog'oz turlari */
export const SPEC_KEY_OPTIONS: { value: string; label: string }[] = [
  ...PAPERS.map((p) => ({ value: `paper:${p.value}`, label: `Içki qoğoz — ${p.label}` })),
  ...COVER_PAPERS.map((p) => ({ value: `cover:${p.value}`, label: `Muqova — ${p.label}` })),
]
export const isSpecKey = (v: unknown): v is string => typeof v === 'string' && SPEC_KEY_OPTIONS.some((o) => o.value === v)

/** Buyurtma kitoblari bo'yicha kerakli qog'oz (bir xil qog'oz bir nechta kitobda bo'lsa — qo'shiladi) */
export function bookNeeds(items: ItemLike[] | null | undefined, orderQty: number | string | null | undefined): BookNeed[] {
  const sum = new Map<string, BookNeed>()
  const add = (track: BookTrack, spec_key: string, qty: number) => {
    if (!(qty > 0)) return
    const k = `${track}|${spec_key}`
    const cur = sum.get(k)
    if (cur) cur.qty += qty
    else sum.set(k, { track, spec_key, qty })
  }
  const list = items || []
  for (const it of list) {
    const spec = (it?.spec || {}) as { pages?: unknown; paper?: unknown; coverPaper?: unknown; coverType?: string | null }
    // Nusxa: kitobning o'z soni; bo'lmasa (bitta kitobli eski buyurtma) — buyurtma soni
    const copies = Math.floor(Number(it?.quantity) || (list.length === 1 ? Number(orderQty) || 0 : 0))
    if (!(copies > 0)) continue
    const pages = Math.floor(Number(spec.pages) || 0)
    if (pages > 0 && typeof spec.paper === 'string' && spec.paper) add('pechat', `paper:${spec.paper}`, Math.ceil(pages / 2) * copies)
    if (!isNoCover(spec as { coverType?: 'none' }) && typeof spec.coverPaper === 'string' && spec.coverPaper) add('muqova', `cover:${spec.coverPaper}`, copies)
  }
  return Array.from(sum.values())
}
