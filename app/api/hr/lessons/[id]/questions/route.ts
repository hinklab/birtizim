import { NextResponse, type NextRequest } from 'next/server'
import { serviceClient, UUID_RE } from '@/lib/storage/access'
import { forbidden, lessonActor } from '@/lib/hr/lessons'

export const dynamic = 'force-dynamic'

type Q = { id?: string; question: string; options: string[]; correct: number }

/**
 * PUT { questions: [{ id?, question, options[2..6], correct }] } — savollar banki (faqat admin).
 * Mavjud savol (id bilan) tahrirlanadi — xodimlarga biriktirilgan savollar saqlanib qoladi;
 * ro'yxatdan olib tashlangani o'chadi (xodimga keyingi ochishda o'rniga boshqasi biriktiriladi).
 */
export async function PUT(req: NextRequest, { params: paramsP }: { params: Promise<{ id: string }> }) {
  const params = await paramsP // Next 15: params — Promise (Tizim 9)
  if (!UUID_RE.test(params.id)) return NextResponse.json({ error: 'Topilmadi' }, { status: 404 })
  const r = await lessonActor()
  if ('error' in r) return r.error
  if (!r.actor.isAdmin) return forbidden()
  const b = await req.json().catch(() => ({}))
  const raw: unknown[] = Array.isArray(b?.questions) ? b.questions.slice(0, 60) : []

  const list: Q[] = []
  for (let n = 0; n < raw.length; n++) {
    const x = raw[n]
    const q = x as any
    const question = String(q?.question ?? '').trim().slice(0, 600)
    // Bo'sh variantlar tashlanadi — to'g'ri javob raqami shunga moslab suriladi
    const rawOpts: string[] = (Array.isArray(q?.options) ? q.options : []).slice(0, 6).map((o: unknown) => String(o ?? '').trim().slice(0, 300))
    const options = rawOpts.filter(Boolean)
    const c0 = Number(q?.correct)
    const correct = Number.isInteger(c0) && rawOpts[c0] ? rawOpts.slice(0, c0).filter(Boolean).length : -1
    if (!question) return NextResponse.json({ error: `${n + 1}-savol matni böş` }, { status: 400 })
    if (options.length < 2) return NextResponse.json({ error: `${n + 1}-savolda kamida 2 ta variant kerak` }, { status: 400 })
    if (!Number.isInteger(correct) || correct < 0 || correct >= options.length) return NextResponse.json({ error: `${n + 1}-savolda töğri javob belgilanmagan` }, { status: 400 })
    list.push({ id: typeof q?.id === 'string' && UUID_RE.test(q.id) ? q.id : undefined, question, options, correct })
  }

  const db = serviceClient()
  const { data: lesson } = await db.from('hr_lessons').select('id, quiz_size, quiz_published').eq('id', params.id).maybeSingle()
  if (!lesson) return NextResponse.json({ error: 'Darslik topilmadi' }, { status: 404 })
  if ((lesson as any).quiz_published && list.length < (lesson as any).quiz_size) {
    return NextResponse.json({ error: `Test e'lon qilingan — kamida ${(lesson as any).quiz_size} ta savol qolsin` }, { status: 400 })
  }

  const { data: existing } = await db.from('hr_lesson_questions').select('id').eq('lesson_id', params.id)
  const keep = new Set(list.map((q) => q.id).filter(Boolean) as string[])
  const remove = ((existing || []) as { id: string }[]).map((e) => e.id).filter((id) => !keep.has(id))
  if (remove.length) {
    const { error } = await db.from('hr_lesson_questions').delete().in('id', remove)
    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  }
  const known = new Set(((existing || []) as { id: string }[]).map((e) => e.id))
  const updates = list.map((q, i) => ({ ...q, position: i })).filter((q) => q.id && known.has(q.id))
  const inserts = list.map((q, i) => ({ ...q, position: i })).filter((q) => !q.id || !known.has(q.id))
  for (const q of updates) {
    const { error } = await db.from('hr_lesson_questions').update({ question: q.question, options: q.options, correct: q.correct, position: q.position }).eq('id', q.id!)
    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  }
  if (inserts.length) {
    const { error } = await db.from('hr_lesson_questions').insert(inserts.map((q) => ({ lesson_id: params.id, question: q.question, options: q.options, correct: q.correct, position: q.position })))
    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  }
  return NextResponse.json({ ok: true, count: list.length })
}
