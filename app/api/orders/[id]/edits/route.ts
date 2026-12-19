import { NextResponse, type NextRequest } from 'next/server'
import { timed } from '@/lib/perf/serverTiming'
import { UUID_RE, getFileActor } from '@/lib/storage/access'
import { unseenEdits } from '@/lib/orders/editAlerts'
import { logActivity } from '@/lib/activity/log'

export const dynamic = 'force-dynamic'

const CAN_SEE = new Set(['admin', 'manager', 'sales', 'designer'])

/** GET — dizayn bosqichidagi buyurtmaning ko'rilmagan tahrirlari (kim, qachon, nima o'zgardi) */
async function handleGET(_req: NextRequest, { params: paramsP }: { params: Promise<{ id: string }> }) {
  const params = await paramsP // Next 15: params — Promise (Tizim 9)
  const actor = await getFileActor()
  if (!actor) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (!UUID_RE.test(params.id)) return NextResponse.json({ error: 'id notöğri' }, { status: 400 })
  if (!CAN_SEE.has(String(actor.role || '').toLowerCase())) return NextResponse.json({ edits: [] })
  const map = await unseenEdits([params.id])
  return NextResponse.json({ edits: map.get(params.id) || [] })
}

/** POST — dizayner tahrirni ko'rdi ("Ko'rdim"): ogohlantirish yo'qoladi, Tarixga yoziladi */
async function handlePOST(_req: NextRequest, { params: paramsP }: { params: Promise<{ id: string }> }) {
  const params = await paramsP // Next 15: params — Promise (Tizim 9)
  const actor = await getFileActor()
  if (!actor) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (!UUID_RE.test(params.id)) return NextResponse.json({ error: 'id notöğri' }, { status: 400 })
  const role = String(actor.role || '').toLowerCase()
  if (role !== 'designer' && role !== 'admin') return NextResponse.json({ error: "Faqat dizayner tasdiqlaydi" }, { status: 403 })
  await logActivity({ actor, action: 'edit_seen', orderId: params.id })
  return NextResponse.json({ ok: true })
}

// Javobga server vaqti (lib/perf/serverTiming.ts): app, actor, db, dbn
export const GET = timed(handleGET)
export const POST = timed(handlePOST)
