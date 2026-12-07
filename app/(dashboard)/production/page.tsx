import { redirect } from 'next/navigation'

// Eski manzil (xatcho'plar uchun): seh xaritasi endi Sozlamalar ichida. Server yo'naltiradi — xarita yuklanmaydi.
export default function ProductionPage() {
  redirect('/settings?tab=mapping')
}
