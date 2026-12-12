import { NextResponse, type NextRequest } from 'next/server'
import { getFileActor, requestCompanyId, systemClient } from '@/lib/storage/access'
import { pushConfigured } from '@/lib/push/send'

export const dynamic = 'force-dynamic'

// Telefon app'i (Capacitor) push uchun o'zini shu yerda ro'yxatdan o'tkazadi — components/push/AppPush.tsx.
// Tokenlar push_devices jadvalida (20270101). Jadval hali yo'q bo'lsa — jim o'tadi.

const missingTable = (m: string) => /push_devices|schema cache/.test(m)
const okToken = (t: unknown): t is string => typeof t === 'string' && t.length >= 20 && t.length <= 4096 && /^[\w:.\-]+$/.test(t)

/** GET — qaysi platformada push yoqilgan (server kalitlari kiritilganmi). Yoqilmagan bo'lsa app ruxsat ham so'ramaydi */
export async function GET() {
  return NextResponse.json(pushConfigured())
}

/** POST { token, platform } — kirgan xodimning telefoni. Bitta telefon — bitta qator: boshqa xodim kirsa, unga o'tadi */
export async function POST(req: NextRequest) {
  const actor = await getFileActor()
  if (!actor?.employeeId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const companyId = requestCompanyId()
  if (!companyId) return NextResponse.json({ error: 'Kompaniya aniqlanmadi' }, { status: 400 })
  const body = await req.json().catch(() => ({}))
  const platform = body?.platform === 'ios' ? 'ios' : body?.platform === 'android' ? 'android' : null
  if (!platform || !okToken(body?.token)) return NextResponse.json({ error: 'token yoki platform notöğri' }, { status: 400 })

  const { error } = await systemClient().from('push_devices').upsert(
    { token: body.token, platform, employee_id: actor.employeeId, company_id: companyId, last_seen_at: new Date().toISOString() },
    { onConflict: 'token' }
  )
  if (error && !missingTable(error.message)) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ ok: true })
}
