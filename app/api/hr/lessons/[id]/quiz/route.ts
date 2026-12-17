import { NextResponse, type NextRequest } from 'next/server'
import { serviceClient, UUID_RE } from '@/lib/storage/access'
import { canSeeLesson, lessonActor } from '@/lib/hr/lessons'

export const dynamic = 'force-dynamic'

/**
 * POST { answers: { [questionId]: optionIndex } } — testni topshirish. Faqat xodimga biriktirilgan savollar hisoblanadi.
 * Javob: nechta to'g'ri, o'tdimi va qaysi savollarda xato (to'g'ri javob ko'rsatilmaydi — qayta o'qib topshirsin).
 */
export async function POST(req: NextRequest, { params: paramsP }: { params: Promise<{ id: string }> }) {
  const params = await paramsP // Next 15: params — Promise (Tizim 9)
  if (!UUID_RE.test(params.id)) return NextResponse.json({ error: 'Topilmadi' }, { status: 404 })
  const r = await lessonActor()
  if ('error' in r) return r.error
  const { actor } = r
  if (!actor.employeeId) return NextResponse.json({ error: 'Xodim hisobi kerak' }, { status: 400 })
  const b = await req.json().catch(() => ({}))
  const answers = (b?.answers && typeof b.answers === 'object') ? b.answers as Record<string, unknown> : {}
  const db = serviceClient()

  const [{ data: lesson }, { data: prog }] = await Promise.all([
    db.from('hr_lessons').select('id, positions, archived_at, quiz_published, pass_score').eq('id', params.id).maybeSingle(),
    db.from('hr_lesson_progress').select('question_ids, attempts, best_score, passed_at').eq('employee_id', actor.employeeId).eq('lesson_id', params.id).maybeSingle(),
  ])
  if (!lesson || !canSeeLesson(actor, lesson as any)) return NextResponse.json({ error: 'Topilmadi' }, { status: 404 })
  if (!(lesson as any).quiz_published) return NextResponse.json({ error: "Test hali e'lon qilinmagan" }, { status: 400 })
  const ids: string[] = (prog as any)?.question_ids || []
  if (!ids.length) return NextResponse.json({ error: 'Savollar biriktirilmagan — sahifani yangilang' }, { status: 409 })

  const { data: qs } = await db.from('hr_lesson_questions').select('id, correct').in('id', ids)
  const correct = new Map(((qs || []) as { id: string; correct: number }[]).map((q) => [q.id, q.correct]))
  const wrong: string[] = []
  let score = 0
  for (const id of ids) {
    if (!correct.has(id)) continue
    if (Number(answers[id]) === correct.get(id)) score++
    else wrong.push(id)
  }
  const total = ids.filter((id) => correct.has(id)).length
  const passed = score >= Math.min((lesson as any).pass_score, total)
  const now = new Date().toISOString()

  await db.from('hr_quiz_attempts').insert({ employee_id: actor.employeeId, lesson_id: params.id, score, total, passed, answers })
  const p = prog as any
  await db.from('hr_lesson_progress').update({
    attempts: (p?.attempts || 0) + 1,
    best_score: Math.max(score, p?.best_score ?? 0),
    passed_at: p?.passed_at || (passed ? now : null),
    updated_at: now,
  }).eq('employee_id', actor.employeeId).eq('lesson_id', params.id)

  return NextResponse.json({ score, total, passed, wrong })
}
