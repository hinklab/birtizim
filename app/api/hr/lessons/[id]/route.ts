import { NextResponse, type NextRequest } from 'next/server'
import { serviceClient, UUID_RE } from '@/lib/storage/access'
import { presignInlineStable } from '@/lib/storage/r2'
import { LESSON_COLS, canSeeLesson, forbidden, lessonActor, lessonAudience, pickRandom } from '@/lib/hr/lessons'

export const dynamic = 'force-dynamic'

/**
 * GET — bitta darslik: video havolasi (3 soat amal qiladi — uzun videoni oxirigacha aylantirsa ham ishlaydi),
 * o'z holati va testi (xodimga — unga biriktirilgan savollar, to'g'ri javobsiz).
 * Admin uchun: savollar banki (to'g'ri javobi bilan) va xodimlar kesimida kim ko'rdi / o'tdi.
 */
export async function GET(_req: NextRequest, { params: paramsP }: { params: Promise<{ id: string }> }) {
  const params = await paramsP // Next 15: params — Promise (Tizim 9)
  if (!UUID_RE.test(params.id)) return NextResponse.json({ error: 'Topilmadi' }, { status: 404 })
  const r = await lessonActor()
  if ('error' in r) return r.error
  const { actor } = r
  const db = serviceClient()

  const { data: lesson } = await db.from('hr_lessons').select(LESSON_COLS).eq('id', params.id).maybeSingle()
  if (!lesson || !canSeeLesson(actor, lesson as any)) return NextResponse.json({ error: 'Topilmadi' }, { status: 404 })
  const l = lesson as any

  const video = l.video_key ? presignInlineStable(l.video_key, l.video_key.split('/').pop() || 'video.mp4', 3).url : null
  const [{ data: questions }, { data: myRow }] = await Promise.all([
    db.from('hr_lesson_questions').select('id, question, options, correct, position').eq('lesson_id', l.id).order('position'),
    actor.employeeId
      ? db.from('hr_lesson_progress').select('*').eq('employee_id', actor.employeeId).eq('lesson_id', l.id).maybeSingle()
      : Promise.resolve({ data: null }),
  ])
  const bank = (questions || []) as { id: string; question: string; options: string[]; correct: number }[]
  let my = myRow as any

  // Test: savollar yetarli va e'lon qilingan bo'lsa — xodimga tasodifiy quiz_size ta biriktiriladi va saqlanadi
  // (qayta topshirganda ham aynan shular; variantlar tartibi har safar aralashadi)
  let quiz: { id: string; question: string; options: { i: number; text: string }[] }[] | null = null
  if (!actor.isAdmin && actor.employeeId && l.quiz_published && bank.length >= l.quiz_size) {
    const ids = new Set(bank.map((q) => q.id))
    let assigned: string[] = (my?.question_ids || []).filter((x: string) => ids.has(x))
    if (assigned.length < l.quiz_size) {
      assigned = pickRandom(bank.map((q) => q.id), l.quiz_size)
      const { data: up } = await db.from('hr_lesson_progress')
        .upsert({ employee_id: actor.employeeId, lesson_id: l.id, question_ids: assigned, updated_at: new Date().toISOString() }, { onConflict: 'employee_id,lesson_id' })
        .select('*').single()
      my = up || my
    }
    const byId = new Map(bank.map((q) => [q.id, q]))
    quiz = assigned.map((id) => byId.get(id)!).filter(Boolean).map((q) => ({
      id: q.id, question: q.question,
      options: pickRandom((q.options || []).map((text, i) => ({ i, text })), 99),
    }))
  }

  let people: unknown[] | undefined
  if (actor.isAdmin) {
    const [aud, { data: prog }] = await Promise.all([
      lessonAudience(l.positions),
      db.from('hr_lesson_progress').select('employee_id, watched_s, completed_at, attempts, best_score, passed_at, updated_at').eq('lesson_id', l.id),
    ])
    const pm = new Map(((prog || []) as any[]).map((p) => [p.employee_id, p]))
    people = aud.filter((e) => e.role !== 'admin').map((e) => {
      const p = pm.get(e.id)
      return {
        id: e.id, name: e.full_name,
        watched_pct: p && l.duration_s ? Math.min(100, Math.round((p.watched_s / l.duration_s) * 100)) : p?.completed_at ? 100 : 0,
        completed_at: p?.completed_at || null, attempts: p?.attempts || 0, best_score: p?.best_score ?? null, passed_at: p?.passed_at || null,
        last_at: p?.updated_at || null,
      }
    }).sort((a, b) => a.name.localeCompare(b.name))
  }

  return NextResponse.json({
    lesson: {
      id: l.id, title: l.title, description: l.description, positions: l.positions || [], duration_s: l.duration_s,
      video_size: l.video_size, transcript: actor.isAdmin ? l.transcript : undefined,
      quiz_size: l.quiz_size, pass_score: l.pass_score, quiz_published: l.quiz_published, archived: Boolean(l.archived_at),
    },
    video,
    my: my ? { watched_s: my.watched_s, completed_at: my.completed_at, attempts: my.attempts, best_score: my.best_score, passed_at: my.passed_at } : null,
    quiz,
    questions: actor.isAdmin ? bank : undefined,
    people,
  })
}

/** PATCH — darslikni tahrirlash (faqat admin): nomi, izohi, kim uchun, matn, test sozlamasi, arxiv */
export async function PATCH(req: NextRequest, { params: paramsP }: { params: Promise<{ id: string }> }) {
  const params = await paramsP // Next 15: params — Promise (Tizim 9)
  if (!UUID_RE.test(params.id)) return NextResponse.json({ error: 'Topilmadi' }, { status: 404 })
  const r = await lessonActor()
  if ('error' in r) return r.error
  if (!r.actor.isAdmin) return forbidden()
  const b = await req.json().catch(() => ({}))
  const patch: Record<string, unknown> = { updated_at: new Date().toISOString() }
  if (typeof b.title === 'string') {
    const t = b.title.trim().replace(/\s+/g, ' ').slice(0, 160)
    if (t.length < 2) return NextResponse.json({ error: 'Darslik nomini kiriting' }, { status: 400 })
    patch.title = t
  }
  if (typeof b.description === 'string') patch.description = b.description.trim().slice(0, 4000)
  if (typeof b.transcript === 'string') patch.transcript = b.transcript.slice(0, 200_000)
  if (Array.isArray(b.positions)) patch.positions = b.positions.filter((x: unknown) => typeof x === 'string' && UUID_RE.test(x))
  if (Number.isFinite(b.duration_s) && b.duration_s > 0) patch.duration_s = Math.round(b.duration_s)
  if (Number.isInteger(b.quiz_size) && b.quiz_size >= 1 && b.quiz_size <= 20) patch.quiz_size = b.quiz_size
  if (Number.isInteger(b.pass_score) && b.pass_score >= 1 && b.pass_score <= 20) patch.pass_score = b.pass_score
  if (typeof b.quiz_published === 'boolean') patch.quiz_published = b.quiz_published
  if (typeof b.archived === 'boolean') patch.archived_at = b.archived ? new Date().toISOString() : null

  const db = serviceClient()
  if (patch.quiz_published === true || patch.quiz_size || patch.pass_score) {
    const [{ data: cur }, { count }] = await Promise.all([
      db.from('hr_lessons').select('quiz_size, pass_score').eq('id', params.id).maybeSingle(),
      db.from('hr_lesson_questions').select('id', { count: 'exact', head: true }).eq('lesson_id', params.id),
    ])
    const size = (patch.quiz_size as number) ?? (cur as any)?.quiz_size ?? 5
    const pass = (patch.pass_score as number) ?? (cur as any)?.pass_score ?? 4
    if (pass > size) return NextResponse.json({ error: `O'tish chegarasi (${pass}) savollar sonidan (${size}) katta bölmasin` }, { status: 400 })
    if (patch.quiz_published === true && (count || 0) < size) {
      return NextResponse.json({ error: `Testni e'lon qiliş uçun kamida ${size} ta savol kerak (hozir ${count || 0})` }, { status: 400 })
    }
  }
  const { error } = await db.from('hr_lessons').update(patch).eq('id', params.id)
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ ok: true })
}
