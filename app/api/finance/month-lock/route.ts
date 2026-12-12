import { getFinanceActor } from '@/lib/crm/team'
import { NextResponse, type NextRequest } from 'next/server'
import { getFileActor, serviceClient } from '@/lib/storage/access'
import { logActivity } from '@/lib/activity/log'

export const dynamic = 'force-dynamic'

// Oyni qulflash (2026-12-01). Qulflangan oyning kassa yozuvlarini faqat admin o'zgartira oladi (lib/finance/monthLock.ts).
//  GET                         → { locks: [{ month, lockedAt, by }] }       — admin, menejer, hisobçi
//  POST { month, lock: true }  → qulflaş                                    — admin, hisobçi
//  POST { month, lock: false } → qayta ochiş                                — faqat admin

const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/
const NEEDS_MIGRATION = { error: 'Baza hali yangilanmagan (oy qulfi jadvali yöq) — migratsiyani qöying', needsMigration: true }
const missingTable = (msg: string) => /finance_month_locks|schema cache/.test(msg)

async function guard() {
  const actor = await getFinanceActor()
  if (!actor) return { error: NextResponse.json({ error: 'Unauthorized' }, { status: 401 }) }
  const role = (actor.role || '').toLowerCase()
  if (!['admin', 'manager', 'accountant'].includes(role)) return { error: NextResponse.json({ error: 'Moliya faqat admin, menejer va hisobçi uçun' }, { status: 403 }) }
  return { actor, role }
}

export async function GET() {
  const { error } = await guard()
  if (error) return error
  const { data, error: e } = await serviceClient()
    .from('finance_month_locks')
    .select('month, locked_at, by:employees(full_name)')
    .order('month', { ascending: false })
  if (e) return NextResponse.json(missingTable(e.message) ? { locks: [], ...NEEDS_MIGRATION } : { error: e.message }, { status: missingTable(e.message) ? 200 : 500 })
  return NextResponse.json({
    locks: (data || []).map((r: any) => ({ month: r.month, lockedAt: r.locked_at, by: (Array.isArray(r.by) ? r.by[0] : r.by)?.full_name || null })),
  })
}

export async function POST(req: NextRequest) {
  const { actor, role, error } = await guard()
  if (error) return error
  const body = await req.json().catch(() => null)
  const month = String(body?.month ?? '')
  const lock = body?.lock !== false
  if (!MONTH.test(month)) return NextResponse.json({ error: 'Oy notöğri' }, { status: 400 })
  if (lock && !['admin', 'accountant'].includes(role!)) return NextResponse.json({ error: 'Oyni faqat admin yoki hisobçi yopa oladi' }, { status: 403 })
  if (!lock && role !== 'admin') return NextResponse.json({ error: 'Yopilgan oyni faqat admin qayta oça oladi' }, { status: 403 })

  const db = serviceClient()
  const { error: e } = lock
    ? await db.from('finance_month_locks').upsert({ month, locked_by: actor!.employeeId, locked_at: new Date().toISOString() }, { onConflict: 'company_id,month' })
    : await db.from('finance_month_locks').delete().eq('month', month)
  if (e) return NextResponse.json(missingTable(e.message) ? NEEDS_MIGRATION : { error: e.message }, { status: missingTable(e.message) ? 409 : 500 })

  await logActivity({ actor: actor!, action: lock ? 'finance_lock' : 'finance_unlock', order: null, details: { note: `${month} oyi ${lock ? 'yopildi' : 'qayta oçildi'}` } })
  return NextResponse.json({ ok: true })
}
