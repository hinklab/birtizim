import { NextResponse, type NextRequest } from 'next/server'
import { timed } from '@/lib/perf/serverTiming'
import { UUID_RE, getFileActor, serviceClient } from '@/lib/storage/access'

export const dynamic = 'force-dynamic'

// Xodimning bildirishnomalari (user_notifications).
//  GET  — hali ko'rilmaganlari (oxirgi 12 soat): sayt ochilganda yoki xodim sahifaga qaytganda ko'rsatish uchun
//  POST { ids } — ekranda ko'rsatildi: "ko'rildi" (read_at), qayta chiqmaydi

const WINDOW_MS = 12 * 3600 * 1000
/** Shu yangilanishgacha yuborilganlar "ko'rildi" deb belgilanmagan (ilgari belgi yo'q edi) — ular qayta chiqmasin */
const TRACKING_SINCE = Date.parse('2026-11-23T06:45:00Z')

async function handleGET(req: NextRequest) {
  const actor = await getFileActor()
  if (!actor) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (!actor.employeeId || String(actor.role || '').toLowerCase() === 'admin') return NextResponse.json({ notifications: [] })
  // ?history=1 — bildirişnomalar tarixi (qöng'iroqça paneli): oxirgi 7 kun, ko'rilgan-ko'rilmaganidan qat'i nazar
  if (req.nextUrl.searchParams.get('history') === '1') {
    const { data } = await serviceClient()
      .from('user_notifications')
      .select('id, order_id, kind, track, title, body, urgency, created_at, read_at')
      .eq('recipient_id', actor.employeeId)
      .gte('created_at', new Date(Date.now() - 7 * 86_400_000).toISOString())
      .order('created_at', { ascending: false })
      .limit(60)
    return NextResponse.json({ notifications: data || [] })
  }
  const { data, error } = await serviceClient()
    .from('user_notifications')
    .select('id, order_id, kind, track, title, body, urgency, created_at')
    .eq('recipient_id', actor.employeeId)
    .is('read_at', null)
    .gte('created_at', new Date(Math.max(Date.now() - WINDOW_MS, TRACKING_SINCE)).toISOString())
    .order('created_at', { ascending: true })
    .limit(50)
  if (error) return NextResponse.json({ notifications: [] })
  return NextResponse.json({ notifications: data || [] })
}

async function handlePOST(req: NextRequest) {
  const actor = await getFileActor()
  if (!actor) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (!actor.employeeId) return NextResponse.json({ ok: true })
  const body = await req.json().catch(() => null)
  const ids = (Array.isArray(body?.ids) ? body.ids : []).map(String).filter((x: string) => UUID_RE.test(x)).slice(0, 100)
  if (!ids.length) return NextResponse.json({ ok: true })
  // Faqat o'zining bildirishnomalari
  await serviceClient().from('user_notifications').update({ read_at: new Date().toISOString() })
    .in('id', ids).eq('recipient_id', actor.employeeId).is('read_at', null)
  return NextResponse.json({ ok: true })
}

// Javobga server vaqti (Tizim 5, lib/perf/serverTiming.ts)
export const GET = timed(handleGET)

// Javobga server vaqti (lib/perf/serverTiming.ts): app, actor, db, dbn
export const POST = timed(handlePOST)
