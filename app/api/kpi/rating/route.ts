import { NextResponse, type NextRequest } from 'next/server'
import { timed } from '@/lib/perf/serverTiming'
import { getFileActor, serviceClient } from '@/lib/storage/access'
import { currentMonthTashkent, ratingRows } from '@/lib/kpi/rating'
import { PERIOD_RE } from '@/lib/kpi/summary'

export const dynamic = 'force-dynamic'

/**
 * GET ?month=YYYY-MM — xodimlar reytingi (sof ball bo'yicha). Hamma xodimlarga ochiq.
 * Ro'yxatda hamma faol seh xodimlari (bosmachi, ishchi) — shu oy hali ball olmaganlar ham.
 * Sahifa birinchi ochilganda ma'lumot serverda tayyorlanadi — bu API faqat oy almashtirilganda chaqiriladi.
 */
async function handleGET(req: NextRequest) {
  // Hamma xodimlarga ochiq (tizimga kirgan bo'lishi kifoya)
  if (!(await getFileActor())) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const q = req.nextUrl.searchParams.get('month') || ''
  // Oy (YYYY-MM) yoki hafta (YYYY-MM-DD — dushanba)
  const month = PERIOD_RE.test(q) ? q : currentMonthTashkent()
  try {
    return NextResponse.json({ month, rows: await ratingRows(serviceClient(), month) })
  } catch (e: any) {
    return NextResponse.json({ error: e?.message || 'Xato' }, { status: 500 })
  }
}

// Javobga server vaqti (lib/perf/serverTiming.ts): app, actor, db, dbn
export const GET = timed(handleGET)
