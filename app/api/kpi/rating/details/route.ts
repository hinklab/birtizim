import { NextResponse, type NextRequest } from 'next/server'
import { timed } from '@/lib/perf/serverTiming'
import { UUID_RE, getFileActor, serviceClient } from '@/lib/storage/access'
import { currentMonthTashkent, ratingDetails, ratingDetailsAll } from '@/lib/kpi/rating'
import { PERIOD_RE } from '@/lib/kpi/summary'

export const dynamic = 'force-dynamic'

/**
 * GET ?month=YYYY-MM&employeeId= — xodim shu davrda ballni qaysi ishlar uchun olgani.
 * GET ?month=…&all=1 — hamma xodimlarniki bitta javobda ({ byEmployee }): Reyting ochilganda fonda olinadi,
 * xodim bosilganda ro'yxat kutishsiz ochiladi.
 * Reyting kabi hamma xodimlarga ochiq (tizimga kirgan bo'lishi kifoya).
 */
async function handleGET(req: NextRequest) {
  if (!(await getFileActor())) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const sp = req.nextUrl.searchParams
  const q = sp.get('month') || ''
  // Oy (YYYY-MM) yoki hafta (YYYY-MM-DD — dushanba)
  const month = PERIOD_RE.test(q) ? q : currentMonthTashkent()
  if (sp.get('all') === '1') {
    try {
      return NextResponse.json({ byEmployee: await ratingDetailsAll(serviceClient(), month) })
    } catch (e: any) {
      return NextResponse.json({ error: e?.message || 'Xato' }, { status: 500 })
    }
  }
  const employeeId = sp.get('employeeId') || ''
  if (!UUID_RE.test(employeeId)) return NextResponse.json({ error: 'employeeId notöğri' }, { status: 400 })
  try {
    return NextResponse.json({ items: await ratingDetails(serviceClient(), month, employeeId) })
  } catch (e: any) {
    return NextResponse.json({ error: e?.message || 'Xato' }, { status: 500 })
  }
}

// Javobga server vaqti (lib/perf/serverTiming.ts): app, actor, db, dbn
export const GET = timed(handleGET)
