type PinOrder = { tracks_done?: string[] | null; tracks_started?: unknown }

/** Bosma ustunida (Içki / Muqova) shu iş «Bosilmoqda» bölsa — boshlangan vaqti, aks holda null */
export function printStartedAt(o: PinOrder, track: string): string | null {
  if ((o.tracks_done || []).includes(track)) return null
  const st = ((o.tracks_started || {}) as Record<string, { at?: string } | undefined>)[track]
  return st?.at || null
}
/**
 * Bosma ustunlari tartibi: «Bosilmoqda» kartalar har doim eng tepada, bosiş boshlangan ketma-ketlikda
 * (birinçi boshlangani yuqorida). Qolganlari — tepada tanlangan tartib (Muddat / Buyurtma).
 */
export function pinPrinting<T extends PinOrder>(track: string, base: (a: T, b: T) => number) {
  return (a: T, b: T) => {
    const sa = printStartedAt(a, track), sb = printStartedAt(b, track)
    if (sa || sb) {
      if (!sa) return 1
      if (!sb) return -1
      if (sa !== sb) return sa < sb ? -1 : 1
    }
    return base(a, b)
  }
}
