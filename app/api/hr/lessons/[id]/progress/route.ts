import { NextResponse, type NextRequest } from 'next/server'
import { serviceClient, UUID_RE } from '@/lib/storage/access'
import { canSeeLesson, lessonActor } from '@/lib/hr/lessons'

export const dynamic = 'force-dynamic'

/**
 * POST { watched_s, duration_s? } — xodim videoni qayergacha ko'rgani (eng uzog'i saqlanadi).
 * 90% ko'rilsa — «ko'rildi». Brauzer pauza, tugash, varaq yashirilishida va ko'rish paytida daqiqada bir marta yuboradi.
 */
export async function POST(req: NextRequest, { params: paramsP }: { params: Promise<{ id: string }> }) {
  const params = await paramsP // Next 15: params — Promise (Tizim 9)
  if (!UUID_RE.test(params.id)) return NextResponse.json({ error: 'Topilmadi' }, { status: 404 })
  const r = await lessonActor()
  if ('error' in r) return r.error
  const { actor } = r
  if (!actor.employeeId) return NextResponse.json({ ok: true })
  const b = await req.json().catch(() => ({}))
  const watched = Math.max(0, Math.round(Number(b.watched_s) || 0))
  const db = serviceClient()

  const { data: lesson } = await db.from('hr_lessons').select('id, positions, archived_at, duration_s').eq('id', params.id).maybeSingle()
  if (!lesson || !canSeeLesson(actor, lesson as any)) return NextResponse.json({ error: 'Topilmadi' }, { status: 404 })
  let duration = (lesson as any).duration_s as number | null
  // Davomiylik hali yozilmagan bo'lsa (eski yuklash) — pleyer aytganini saqlaymiz
  if (!duration && Number.isFinite(b.duration_s) && b.duration_s > 0) {
    duration = Math.round(b.duration_s)
    await db.from('hr_lessons').update({ duration_s: duration }).eq('id', params.id)
  }

  const { data: cur } = await db.from('hr_lesson_progress').select('watched_s, completed_at').eq('employee_id', actor.employeeId).eq('lesson_id', params.id).maybeSingle()
  const best = Math.max(watched, (cur as any)?.watched_s || 0)
  const done = (cur as any)?.completed_at || (duration && best >= duration * 0.9 ? new Date().toISOString() : null)
  const { error } = await db.from('hr_lesson_progress').upsert(
    { employee_id: actor.employeeId, lesson_id: params.id, watched_s: best, completed_at: done, updated_at: new Date().toISOString() },
    { onConflict: 'employee_id,lesson_id' },
  )
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ ok: true, watched_s: best, completed: Boolean(done) })
}
