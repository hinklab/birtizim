// Bildirishnoma bosilganda ochiladigan sahifa — qo'ng'iroqcha, ekrandagi xabar va telefon push'i uchun bitta qoida
export type NoteTarget = { kind?: string | null; track?: string | null; order_id?: string | null }

export function notificationHref(n: NoteTarget): string | null {
  // Dizayn so'rovi (buyurtmasiz) — track: 'dreq:<id>'
  if (n.kind === 'design_request') return n.track?.startsWith('dreq:') ? `/design/${n.track.slice(5)}` : '/design'
  // Yangi darslik — track: 'lesson:<id>'
  if (n.kind === 'lesson') return n.track?.startsWith('lesson:') ? `/darslik?l=${n.track.slice(7)}` : '/darslik'
  // Ombor: material kam qoldi / minusda
  if (n.kind === 'wms') return '/wms'
  if (n.kind === 'lead') return n.track?.startsWith('lead:') ? `/leads?lead=${n.track.slice(5)}` : '/leads'
  if (n.order_id) return n.track === 'design' ? `/orders/${n.order_id}/design` : `/dashboard?highlight=${n.order_id}`
  return null
}
