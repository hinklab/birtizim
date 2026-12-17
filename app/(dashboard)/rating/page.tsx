import { cookies } from 'next/headers'
import { RatingClient } from '@/components/kpi/RatingClient'
import { serviceClient } from '@/lib/storage/access'
import { currentMonthTashkent, ratingRows, type RatingRow } from '@/lib/kpi/rating'

export const dynamic = 'force-dynamic'
// Bazaga so'rovlar hech qachon keshlanmaydi (saytda eskirgan ballar ko'rinib qolgan edi)
export const fetchCache = 'force-no-store'
export const revalidate = 0

/** Joriy haftaning dushanbasi (YYYY-MM-DD, Toshkent vaqti) — haftalik reyting kaliti */
function currentWeekTashkent() {
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Tashkent' })
  const [y, m, d] = today.split('-').map(Number)
  const wd = (new Date(Date.UTC(y, m - 1, d)).getUTCDay() + 6) % 7
  return new Date(Date.UTC(y, m - 1, d - wd)).toISOString().slice(0, 10)
}

/**
 * Reyting — hamma xodimlarga ochiq (kirish dashboard layout'ida tekshiriladi).
 * Joriy oy VA joriy hafta ballari shu yerda, serverda parallel tayyorlanadi: sahifa ochilishi bilan raqamlar
 * sanab chiqadi (brauzer so'rovini kutmaydi), Oy ↔ Hafta almashtirilganda ham ma'lumot tayyor turadi.
 * Oxirgi tanlangan ko'rinish cookie'da (rating-mode) — sahifa shu ko'rinishda ochiladi.
 */
export default async function RatingPage() {
  const month = currentMonthTashkent()
  const week = currentWeekTashkent()
  const mode = (await cookies()).get('rating-mode')?.value === 'week' ? 'week' : 'month'
  const db = serviceClient()
  const [monthRows, weekRows] = await Promise.all([
    ratingRows(db, month).catch((): RatingRow[] | null => null), // xato bo'lsa brauzer o'zi qayta so'raydi
    ratingRows(db, week).catch((): RatingRow[] | null => null),
  ])
  return (
    <RatingClient
      initialMode={mode}
      initialMonth={month}
      initialRows={monthRows}
      initialWeek={week}
      initialWeekRows={weekRows}
    />
  )
}
