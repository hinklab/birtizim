import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { getCurrentUser } from '@/lib/auth/currentUser'
import { boardOrdersQuery } from '@/lib/orders/boardQuery'
import DashboardClient from './DashboardClient'

export const dynamic = 'force-dynamic'

/**
 * Server qismi: birinchi Kanban ma'lumoti shu yerda olinadi (rol layout'da tekshiriladi, bu yerda kutilmaydi).
 * Brauzer bo'sh sahifa ochib, keyin buyurtmalarni so'rab o'tirmaydi — kartalar HTML bilan birga keladi.
 */
export default async function DashboardPage() {
  // Hisobçi Kanbanda ishlamaydi — kirganda (login ham /dashboard ga olib keladi) Moliya oçiladi
  const me = await getCurrentUser()
  if ((me?.role || '').toLowerCase() === 'accountant') redirect('/finance')
  // Omborchi Kanbanda ishlamaydi — kirganda Ombor ochiladi
  if ((me as { navRole?: string } | null)?.navRole === 'warehouse') redirect('/wms')
  let initialBoard: { orders: any[]; generatedAt: number } | null = null
  {
    const { data, error } = await boardOrdersQuery((await createClient()))
    // Xato bo'lsa — brauzer o'zi qayta so'raydi (avvalgidek)
    if (!error && data) initialBoard = { orders: data, generatedAt: Date.now() }
  }

  return <DashboardClient initialBoard={initialBoard} />
}
