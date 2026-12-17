import { NextResponse, type NextRequest } from 'next/server'
import { timed } from '@/lib/perf/serverTiming'
import { UUID_RE, getFileActor, serviceClient } from '@/lib/storage/access'

// Panelga bir qatorda sig'ishi uchun (components/orders/OrdersTicker.tsx bilan bir xil)
const TEXT_MAX = 40
const COUNT_MAX = 999

export const dynamic = 'force-dynamic'

// Kanban xabar paneli — qo'lda yozilgan xabarlar. Avtomatik xabarlar (muddat, jarayondagi buyurtmalar...) o'chirilmaydi.
//  GET                  — qo'lda qo'shilgan xabarlar (ko'radi: admin, menejer, dizayner)
//  POST { count, text } — yangi xabar (faqat asoschi va admin; o'chirish ham)
//  DELETE ?id=…         — qo'lda qo'shilgan xabarni o'chirish

/** Qo'lda qo'shilgan xabarlarni ko'radi */
const VIEWERS = new Set(['admin', 'manager', 'designer'])
/** Qo'shadi va o'chiradi — faqat asoschi va admin (ikkalasi ham 'admin' roli) */
const MANAGERS = new Set(['admin'])

/**
 * Ochiq Kanbanlarga "xabarlar o'zgardi" signali (HOLAT.md N7). Oldin har ochiq Kanban har 30 s da bu API'ni
 * so'rardi (1 xodim = soatiga 120 ta server chaqiruvi; Vercel CPU sarfining eng kattasi). Endi brauzerlar
 * Supabase Realtime broadcast kanalini ('pf-ticker') tinglaydi, so'rash esa 10 daqiqada bir (zaxira).
 * Broadcast bazaga yozilmaydi va jadval ruxsatlarini (RLS) o'zgartirmaydi — faqat "yangilang" degan bo'sh signal.
 */
// OrdersTicker.tsx da ham shu nom (route faylidan boshqa narsa eksport qilib bo'lmaydi)
const TICKER_TOPIC = 'pf-ticker'
async function notifyTickerChanged() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !key) return
  try {
    await fetch(`${url}/realtime/v1/api/broadcast`, {
      method: 'POST',
      headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ messages: [{ topic: TICKER_TOPIC, event: 'changed', payload: {} }] }),
      signal: AbortSignal.timeout(3000),
    })
  } catch { /* signal yetib bormasa — brauzerlar 10 daqiqada o'zi yangilaydi */ }
}

async function actorOrError(needManage: boolean) {
  const actor = await getFileActor()
  if (!actor) return { error: NextResponse.json({ error: 'Unauthorized' }, { status: 401 }) }
  const role = String(actor.role || '').toLowerCase()
  if (needManage && !MANAGERS.has(role)) return { error: NextResponse.json({ error: 'Forbidden' }, { status: 403 }) }
  return { actor, view: VIEWERS.has(role) }
}

async function handleGET() {
  const { error, view } = await actorOrError(false)
  if (error) return error
  if (!view) return NextResponse.json({ messages: [] })
  const { data } = await serviceClient()
    .from('ticker_messages')
    .select('id, count, text, created_at')
    .order('created_at', { ascending: true })
    .limit(30)
  return NextResponse.json({ messages: data || [] })
}

export async function POST(req: NextRequest) {
  const { actor, error } = await actorOrError(true)
  if (error) return error
  const body = await req.json().catch(() => null)
  const text = String(body?.text ?? '').replace(/\s+/g, ' ').trim().slice(0, TEXT_MAX)
  if (!text) return NextResponse.json({ error: 'Yozuv bo\'sh' }, { status: 400 })
  const raw = body?.count
  const count = raw === null || raw === undefined || raw === '' ? null : Math.trunc(Number(raw))
  if (count !== null && (!Number.isFinite(count) || count < 0 || count > COUNT_MAX)) {
    return NextResponse.json({ error: `Son 0 dan ${COUNT_MAX} gacha bo'lishi kerak` }, { status: 400 })
  }
  const { data, error: dbErr } = await serviceClient()
    .from('ticker_messages')
    .insert({ text, count, created_by: actor!.employeeId ?? null })
    .select('id, count, text, created_at')
    .single()
  if (dbErr) return NextResponse.json({ error: 'Saqlab bo\'lmadi' }, { status: 500 })
  await notifyTickerChanged()
  return NextResponse.json({ message: data })
}

export async function DELETE(req: NextRequest) {
  const { error } = await actorOrError(true)
  if (error) return error
  const id = req.nextUrl.searchParams.get('id') || ''
  if (!UUID_RE.test(id)) return NextResponse.json({ error: 'Bad id' }, { status: 400 })
  const { error: dbErr } = await serviceClient().from('ticker_messages').delete().eq('id', id)
  if (dbErr) return NextResponse.json({ error: 'O\'chirib bo\'lmadi' }, { status: 500 })
  await notifyTickerChanged()
  return NextResponse.json({ ok: true })
}

// Javobga server vaqti (Tizim 5, lib/perf/serverTiming.ts)
export const GET = timed(handleGET)
