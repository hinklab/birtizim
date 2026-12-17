import { NextResponse, type NextRequest } from 'next/server'
import { timed } from '@/lib/perf/serverTiming'
import { getFileActor, serviceClient } from '@/lib/storage/access'

export const dynamic = 'force-dynamic'

// Onlayn vaqt: brauzer (components/presence/PresenceTracker.tsx) 10 daqiqada bir marta yuboradigan oraliqlar.
// Bir oraliq qayta kelsa (hali ochiq edi) — ustiga yoziladi: tugash vaqti uzayadi (unique: xodim, varaq, boshlanish).

const STATES = new Set(['active', 'idle', 'away'])
const MAX_SPANS = 500
const MAX_SPAN_MS = 16 * 3600_000
const MAX_AGE_MS = 7 * 86_400_000

async function handlePOST(req: NextRequest) {
  const actor = await getFileActor()
  if (!actor?.employeeId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const b = await req.json().catch(() => null)
  const raw: unknown[] = Array.isArray(b?.spans) ? b.spans.slice(-MAX_SPANS) : []
  const now = Date.now()

  const rows = new Map<string, { employee_id: string; client_id: string; state: string; started_at: string; ended_at: string }>()
  for (const x of raw) {
    const s = x as any
    const a = Date.parse(s?.started_at), e = Date.parse(s?.ended_at)
    const client = String(s?.client_id || '').slice(0, 32)
    if (!client || !STATES.has(s?.state) || !Number.isFinite(a) || !Number.isFinite(e)) continue
    if (e < a || e - a > MAX_SPAN_MS || now - e > MAX_AGE_MS || e > now + 5 * 60_000) continue
    const key = `${client}|${a}`
    const prev = rows.get(key)
    // Bir so'rovda bir oraliq ikki marta kelsa (navbat + ochiq) — uzunrog'i
    if (!prev || Date.parse(prev.ended_at) < e) {
      rows.set(key, { employee_id: actor.employeeId, client_id: client, state: s.state, started_at: new Date(a).toISOString(), ended_at: new Date(e).toISOString() })
    }
  }
  if (!rows.size) return NextResponse.json({ ok: true, saved: 0 })

  const { error } = await serviceClient().from('presence_spans').upsert(Array.from(rows.values()), { onConflict: 'employee_id,client_id,started_at' })
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ ok: true, saved: rows.size })
}

// Javobga server vaqti (Tizim 5, lib/perf/serverTiming.ts)
export const POST = timed(handlePOST)
