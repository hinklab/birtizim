'use client'

// Darslik testi (xodim): unga biriktirilgan savollar (odatda 15 tadan tasodifiy 5 ta — har xodimda har xil).
// Qayta topshirganda aynan shu savollar; to'g'ri javob ko'rsatilmaydi — faqat qaysi savolda xato.

import { useState } from 'react'
import { CheckCircle2, Loader2, Lock, RotateCcw, Trophy, XCircle } from 'lucide-react'
import { cn } from '@/lib/utils'

type Q = { id: string; question: string; options: { i: number; text: string }[] }
type My = { attempts: number; best_score: number | null; passed_at: string | null } | null

export function LessonQuiz({ lessonId, quiz, passScore, my, watched, onDone }: {
  lessonId: string; quiz: Q[]; passScore: number; my: My; watched: boolean; onDone: () => void
}) {
  const [answers, setAnswers] = useState<Record<string, number>>({})
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<{ score: number; total: number; passed: boolean; wrong: string[] } | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [open, setOpen] = useState(!my?.passed_at)

  const submit = async () => {
    setBusy(true); setErr(null)
    try {
      const res = await fetch(`/api/hr/lessons/${lessonId}/quiz`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ answers }) })
      const j = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(j?.error || `HTTP ${res.status}`)
      setResult(j)
      onDone()
    } catch (e: any) { setErr(e?.message || 'Xato') } finally { setBusy(false) }
  }

  const all = quiz.every((q) => answers[q.id] !== undefined)

  return (
    <section className="rounded-xl border border-slate-200 bg-white p-5" aria-labelledby="quiz-h">
      <div className="flex items-center justify-between gap-3">
        <h3 id="quiz-h" className="text-base font-semibold text-slate-900">Test · {quiz.length} ta savol</h3>
        <span className="text-xs text-slate-500">Ötiş: {passScore} / {quiz.length}{my?.attempts ? ` · urinişlar: ${my.attempts}` : ''}</span>
      </div>

      {my?.passed_at && !result && (
        <div className="mt-3 flex items-center justify-between gap-3 rounded-lg bg-emerald-50 px-4 py-3">
          <p className="text-sm text-emerald-800 flex items-center gap-2"><Trophy className="w-4 h-4" aria-hidden="true" /> Test ötilgan — eng yaxşi natija {my.best_score} / {quiz.length}</p>
          {!open && <button type="button" onClick={() => setOpen(true)} className="text-sm text-emerald-800 underline underline-offset-2">Takrorlaş</button>}
        </div>
      )}

      {!watched && !my?.passed_at ? (
        <p className="mt-3 flex items-center gap-2 text-sm text-slate-500"><Lock className="w-4 h-4" aria-hidden="true" /> Test video oxirigaça körilgandan keyin oçiladi</p>
      ) : result ? (
        <div className={cn('mt-4 rounded-lg px-4 py-4', result.passed ? 'bg-emerald-50' : 'bg-amber-50')} role="status">
          <p className={cn('text-base font-semibold flex items-center gap-2', result.passed ? 'text-emerald-800' : 'text-amber-800')}>
            {result.passed ? <CheckCircle2 className="w-5 h-5" /> : <XCircle className="w-5 h-5" />}
            {result.score} / {result.total} — {result.passed ? 'Ötdingiz' : 'Ötmadingiz'}
          </p>
          {!result.passed && <p className="mt-1 text-sm text-amber-800">Xato savollar belgilandi. Videoni qayta körib, yana topşiring.</p>}
          <button type="button" onClick={() => { setResult(null); setAnswers({}) }} className="mt-3 h-9 px-4 rounded-lg border border-slate-300 bg-white text-sm text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1.5">
            <RotateCcw className="w-4 h-4" aria-hidden="true" /> Qayta topşiriş
          </button>
          <ol className="mt-4 space-y-1 text-sm">
            {quiz.map((q, n) => (
              <li key={q.id} className={result.wrong.includes(q.id) ? 'text-rose-700' : 'text-emerald-800'}>
                {result.wrong.includes(q.id) ? '✗' : '✓'} {n + 1}. {q.question}
              </li>
            ))}
          </ol>
        </div>
      ) : open ? (
        <>
          <ol className="mt-4 space-y-5">
            {quiz.map((q, n) => (
              <li key={q.id}>
                <fieldset>
                  <legend className="text-sm font-medium text-slate-900">{n + 1}. {q.question}</legend>
                  <div className="mt-2 grid gap-1.5">
                    {q.options.map((o) => (
                      <label key={o.i} className={cn('flex items-start gap-2.5 rounded-lg border px-3 py-2 text-sm cursor-pointer transition-colors',
                        answers[q.id] === o.i ? 'border-slate-900 bg-slate-50' : 'border-slate-200 hover:border-slate-400')}>
                        <input type="radio" name={q.id} checked={answers[q.id] === o.i} onChange={() => setAnswers((a) => ({ ...a, [q.id]: o.i }))} className="mt-0.5 accent-slate-900" />
                        <span>{o.text}</span>
                      </label>
                    ))}
                  </div>
                </fieldset>
              </li>
            ))}
          </ol>
          {err && <p className="mt-3 rounded-lg bg-rose-50 text-rose-700 text-sm px-3 py-2">{err}</p>}
          <button type="button" onClick={submit} disabled={!all || busy}
            className="mt-5 h-10 px-5 rounded-lg bg-slate-900 hover:bg-slate-700 text-white text-sm font-medium disabled:opacity-40 inline-flex items-center gap-2">
            {busy && <Loader2 className="w-4 h-4 animate-spin" />} Topşiriş
          </button>
          {!all && <span className="ml-3 text-xs text-slate-500">Hamma savolga javob bering</span>}
        </>
      ) : null}
    </section>
  )
}
