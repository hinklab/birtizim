'use client'

import { rememberStageMove, forgetStageMove } from '@/components/orders/initial-board-context'

// Dizayner "PDF buyurtma" ustunidagi buyurtmani ochishi bilan — u avtomatik "Dizayn TY" ga o'tadi (ishni o'ziga oldi).
// Kanban'ga qaytganda karta darhol yangi joyida turadi (server javobini kutmasdan); xato bo'lsa — eski joyiga qaytadi.
const claimed = new Set<string>()

export function claimForDesign(orderId: string): Promise<boolean> {
  if (claimed.has(orderId)) return Promise.resolve(true)
  claimed.add(orderId)
  rememberStageMove(orderId, 'design_ready')
  return fetch('/api/orders/advance', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ orderId, toStage: 'design_ready' }),
    // Sahifa almashsa ham so'rov yetib borsin
    keepalive: true,
  })
    .then((r) => r.json().then((j) => Boolean(r.ok && j?.success)))
    .catch(() => false)
    .then((ok) => {
      // Muvaffaqiyatda ham eslatma o'chiriladi: server tasdiqladi, keyingi o'zgarishlar (boshqa bosqich) to'sib qolinmasin
      if (!ok) claimed.delete(orderId)
      forgetStageMove(orderId)
      return ok
    })
}
