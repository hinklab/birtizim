import { NextResponse, type NextRequest } from 'next/server'
import { serviceClient } from '@/lib/storage/access'
import { LESSON_COLS, canSeeLesson, forbidden, lessonActor } from '@/lib/hr/lessons'

export const dynamic = 'force-dynamic'

/**
 * GET — darsliklar ro'yxati (xodimga — o'ziga tegishlilari) va o'z holati (ko'rdi / test).
 * Admin uchun qo'shimcha: lavozimlar ro'yxati va har darslik bo'yicha nechta xodim ko'rgani / o'tgani.
 */
export async function GET() {
  const r = await lessonActor()
  if ('error' in r) return r.error
  const { actor } = r
  const db = serviceClient()

  const [lessons, mine, positions, all] = await Promise.all([
    db.from('hr_lessons').select(LESSON_COLS).order('position').order('created_at'),
    actor.employeeId
      ? db.from('hr_lesson_progress').select('lesson_id, watched_s, completed_at, attempts, best_score, passed_at').eq('employee_id', actor.employeeId)
      : Promise.resolve({ data: [] as any[] }),
    db.from('employee_positions').select('id, name').order('created_at'),
    actor.isAdmin ? db.from('hr_lesson_progress').select('lesson_id, completed_at, passed_at') : Promise.resolve({ data: [] as any[] }),
  ])
  if (lessons.error) {
    const missing = /hr_lessons|schema cache/.test(lessons.error.message)
    return NextResponse.json({ error: missing ? 'Baza hali yangilanmagan (darsliklar jadvali yöq)' : lessons.error.message }, { status: missing ? 409 : 500 })
  }

  const my = new Map((mine.data || []).map((p: any) => [p.lesson_id, p]))
  const stats = new Map<string, { watched: number; passed: number }>()
  for (const p of (all.data || []) as any[]) {
    const s = stats.get(p.lesson_id) || { watched: 0, passed: 0 }
    if (p.completed_at) s.watched++
    if (p.passed_at) s.passed++
    stats.set(p.lesson_id, s)
  }

  const list = (lessons.data || [])
    .filter((l: any) => canSeeLesson(actor, l) && (actor.isAdmin || (l.video_key || l.description)))
    .map((l: any) => ({
      id: l.id, title: l.title, description: l.description, positions: l.positions || [],
      hasVideo: Boolean(l.video_key), duration_s: l.duration_s, quiz: l.quiz_published, archived: Boolean(l.archived_at),
      created_at: l.created_at,
      my: my.get(l.id) || null,
      stats: actor.isAdmin ? stats.get(l.id) || { watched: 0, passed: 0 } : undefined,
    }))

  return NextResponse.json({ lessons: list, positions: positions.data || [], isAdmin: actor.isAdmin, myPosition: actor.positionId })
}

/** POST { title, description, positions[] } — yangi darslik (video keyin yuklanadi). Faqat admin */
export async function POST(req: NextRequest) {
  const r = await lessonActor()
  if ('error' in r) return r.error
  if (!r.actor.isAdmin) return forbidden('Darslikni faqat admin yuklaydi')
  const body = await req.json().catch(() => null)
  const title = String(body?.title ?? '').trim().replace(/\s+/g, ' ').slice(0, 160)
  if (title.length < 2) return NextResponse.json({ error: 'Darslik nomini kiriting' }, { status: 400 })
  const description = String(body?.description ?? '').trim().slice(0, 4000)
  const positions = Array.isArray(body?.positions) ? body.positions.filter((x: unknown) => typeof x === 'string' && /^[0-9a-f-]{36}$/i.test(x)) : []

  const db = serviceClient()
  const { data: last } = await db.from('hr_lessons').select('position').order('position', { ascending: false }).limit(1).maybeSingle()
  const { data, error } = await db.from('hr_lessons')
    .insert({ title, description, positions, position: ((last as any)?.position ?? 0) + 1, created_by: r.actor.employeeId })
    .select('id').single()
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ id: data.id })
}
