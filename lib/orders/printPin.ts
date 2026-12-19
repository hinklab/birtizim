import { PRINT_TRACKS } from '@/lib/orders/workflow'

type Started = { by?: string | null; at?: string }
type PinOrder = { tracks_done?: string[] | null; tracks_started?: unknown }

/** Shu iş «Bosilmoqda» bölsa — boshlangan vaqti va kim boshlagani, aks holda null */
export function printStartedAt(o: PinOrder, track: string): Started | null {
  if ((o.tracks_done || []).includes(track)) return null
  const st = ((o.tracks_started || {}) as Record<string, Started | undefined>)[track]
  return st?.at ? st : null
}

/** Kartaning öringi: 0 — men bosayapman, 1 — boşqa xodim bosayapti, 2 — hali hech kim; at — eng birinçi boshlangan vaqti */
function pinKey(o: PinOrder, me: string | null): { tier: number; at: string } {
  let mine: string | null = null
  let any: string | null = null
  for (const t of PRINT_TRACKS) {
    const st = printStartedAt(o, t)
    if (!st?.at) continue
    if (!any || st.at < any) any = st.at
    if (me && st.by === me && (!mine || st.at < mine)) mine = st.at
  }
  if (mine) return { tier: 0, at: mine }
  if (any) return { tier: 1, at: any }
  return { tier: 2, at: '' }
}

/**
 * Bosma ustunlari (Içki va Muqova) tartibi — IKKALA ustunda BIR XIL, şunda bitta buyurtmaning kartalari
 * yonma-yon (bir qatorda) qoladi:
 * 1) shu xodim özi bosayotgan buyurtmalar — özi boshlagan ketma-ketlikda;
 * 2) boşqa xodimlar bosayotganlari — boshlangan ketma-ketlikda;
 * 3) qolganlari — tepada tanlangan tartib (Muddat / Buyurtma).
 * Doniyor ORD-255 ni, Orif ORD-395 ni bosayotgan bölsa — Doniyorda tepada 255, Orifda 395 (ikkita turli körinish).
 */
export function pinPrinting<T extends PinOrder>(me: string | null, base: (a: T, b: T) => number) {
  const cache = new Map<T, { tier: number; at: string }>()
  const key = (o: T) => {
    let k = cache.get(o)
    if (!k) { k = pinKey(o, me); cache.set(o, k) }
    return k
  }
  return (a: T, b: T) => {
    const ka = key(a), kb = key(b)
    if (ka.tier !== kb.tier) return ka.tier - kb.tier
    if (ka.at !== kb.at) return ka.at < kb.at ? -1 : 1
    return base(a, b)
  }
}
