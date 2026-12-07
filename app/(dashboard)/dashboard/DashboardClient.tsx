'use client'

import OrdersBoard from '../orders/page'
import { InitialBoardProvider, type InitialBoard } from '@/components/orders/initial-board-context'

/**
 * Dashboard = buyurtmalar Kanbani (Arxiv tabi bilan). Hamma rol Kanbanni ko'radi, faqat o'z bosqichlari bilan
 * (orders/page.tsx → ROLE_COLUMNS). Birinchi Kanban ma'lumoti SERVERDA tayyorlanadi (page.tsx) — sahifa
 * ochilishi bilan kartalar chiqadi.
 *
 * 2026-11-20: eski alohida panellar (Sotuv/Dizayner/Bosmachi/Admin statistikasi, ~2600 qator) olib tashlandi —
 * ular ishlatilmas edi, lekin Kanban sahifasining yuklanishini og'irlashtirardi.
 */
export default function DashboardClient({ initialBoard }: { initialBoard: InitialBoard }) {
  return (
    <InitialBoardProvider value={initialBoard}>
      <OrdersBoard />
    </InitialBoardProvider>
  )
}
