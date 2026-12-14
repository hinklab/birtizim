'use client'

// Darslik boshqaruvi (admin): kim ko'rdi, video matni (ElevenLabs), test savollari banki, sozlama (nomi, kim uchun,
// videoni almashtirish, arxiv).

import { useMemo, useRef, useState } from 'react'
import { Archive, ArchiveRestore, Check, ClipboardCopy, FileText, Loader2, Plus, Trash2, Upload, Users, Wand2 } from 'lucide-react'
import { cn } from '@/lib/utils'
import { uploadLessonVideo } from '@/lib/hr/uploadVideo'
import { parseQuizText, quizPrompt, type DraftQuestion } from '@/lib/hr/quizText'
import { PositionPicker, type Detail, type Position } from '@/components/hr/LessonsClient'

type Tab = 'people' | 'text' | 'quiz' | 'settings'
const TABS: { id: Tab; label: string }[] = [
  { id: 'people', label: 'Kim kördi' },
  { id: 'text', label: 'Matn' },
  { id: 'quiz', label: 'Test' },
  { id: 'settings', label: 'Sozlama' },
]

async function api(url: string, method: string, body?: unknown) {
  const res = await fetch(url, { method, headers: { 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined })
  const j = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(j?.error || `HTTP ${res.status}`)
  return j
}

const fmtDay = (s: string | null) => (s ? new Date(s).toLocaleDateString('uz-UZ', { day: '2-digit', month: '2-digit' }) : '')

export function LessonAdmin({ detail, positions, reload }: { detail: Detail; positions: Position[]; reload: () => Promise<void> }) {
  const [tab, setTab] = useState<Tab>('people')
  const l = detail.lesson
  return (
    <section className="rounded-xl border border-slate-200 bg-white">
      <div role="tablist" aria-label="Darslik boşqaruvi" className="flex gap-x-6 px-5 border-b border-slate-200 overflow-x-auto">
        {TABS.map((t) => (
          <button key={t.id} role="tab" type="button" aria-selected={tab === t.id} onClick={() => setTab(t.id)}
            className={cn('relative h-11 text-sm whitespace-nowrap transition-colors', tab === t.id ? 'text-slate-900 font-medium' : 'text-slate-500 hover:text-slate-800')}>
            {t.label}
            {t.id === 'quiz' && <span className="ml-1.5 text-slate-400 tabular-nums">{detail.questions?.length || 0}</span>}
            {tab === t.id && <span className="absolute inset-x-0 -bottom-px h-0.5 bg-slate-900 rounded-full" />}
          </button>
        ))}
      </div>
      <div className="p-5">
        {tab === 'people' && <People detail={detail} />}
        {tab === 'text' && <Transcript lessonId={l.id} initial={l.transcript || ''} hasVideo={Boolean(detail.video)} reload={reload} />}
        {tab === 'quiz' && <QuizEditor detail={detail} reload={reload} />}
        {tab === 'settings' && <Settings detail={detail} positions={positions} reload={reload} />}
      </div>
    </section>
  )
}

function People({ detail }: { detail: Detail }) {
  const people = detail.people || []
  const quiz = detail.lesson.quiz_published
  if (!people.length) return <p className="text-sm text-slate-500">Bu darslik biriktirilgan lavozimda faol xodim yöq.</p>
  const watched = people.filter((p) => p.completed_at).length
  const passed = people.filter((p) => p.passed_at).length
  return (
    <div>
      <p className="text-sm text-slate-600 flex items-center gap-2"><Users className="w-4 h-4 text-slate-400" aria-hidden="true" />
        {watched} / {people.length} körgan{quiz ? ` · ${passed} ta testdan ötgan` : ''}
      </p>
      <table className="mt-3 w-full text-sm">
        <thead><tr className="text-left text-xs text-slate-500 border-b border-slate-100">
          <th className="py-2 font-medium">Xodim</th><th className="py-2 font-medium">Körgani</th>
          {quiz && <th className="py-2 font-medium">Test</th>}<th className="py-2 font-medium text-right">Oxirgi</th>
        </tr></thead>
        <tbody>
          {people.map((p) => (
            <tr key={p.id} className="border-b border-slate-50 last:border-0">
              <td className="py-2 text-slate-900">{p.name}</td>
              <td className="py-2">
                <span className="inline-flex items-center gap-2">
                  <span className="w-20 h-1.5 rounded-full bg-slate-100 overflow-hidden"><span className={cn('block h-full', p.completed_at ? 'bg-emerald-600' : 'bg-amber-500')} style={{ width: `${p.watched_pct}%` }} /></span>
                  <span className={cn('tabular-nums text-xs', p.completed_at ? 'text-emerald-700' : 'text-slate-500')}>{p.completed_at ? 'körildi' : `${p.watched_pct}%`}</span>
                </span>
              </td>
              {quiz && (
                <td className="py-2 text-xs">
                  {p.passed_at ? <span className="text-emerald-700">ötdi · {p.best_score}</span>
                    : p.attempts ? <span className="text-amber-700">ötmadi · {p.best_score ?? 0} ({p.attempts} marta)</span>
                      : <span className="text-slate-400">topşirmagan</span>}
                </td>
              )}
              <td className="py-2 text-right text-xs text-slate-400 tabular-nums">{fmtDay(p.last_at)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function Transcript({ lessonId, initial, hasVideo, reload }: { lessonId: string; initial: string; hasVideo: boolean; reload: () => Promise<void> }) {
  const [text, setText] = useState(initial)
  const [busy, setBusy] = useState<'stt' | 'save' | null>(null)
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null)
  const stt = async () => {
    setBusy('stt'); setMsg(null)
    try {
      const j = await api(`/api/hr/lessons/${lessonId}/transcribe`, 'POST')
      setText(j.transcript); setMsg({ ok: true, t: 'Matn tayyor va saqlandi. Xatolarni tuzatib, «Saqlaş» ni bosing.' })
      await reload()
    } catch (e: any) { setMsg({ ok: false, t: e.message }) } finally { setBusy(null) }
  }
  const save = async () => {
    setBusy('save'); setMsg(null)
    try { await api(`/api/hr/lessons/${lessonId}`, 'PATCH', { transcript: text }); setMsg({ ok: true, t: 'Saqlandi' }); await reload() }
    catch (e: any) { setMsg({ ok: false, t: e.message }) } finally { setBusy(null) }
  }
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" onClick={stt} disabled={!hasVideo || busy !== null}
          className="h-9 px-4 rounded-lg bg-slate-900 hover:bg-slate-700 text-white text-sm font-medium disabled:opacity-40 inline-flex items-center gap-2">
          {busy === 'stt' ? <Loader2 className="w-4 h-4 animate-spin" /> : <Wand2 className="w-4 h-4" />} Videoni matnga aylantiriş (ElevenLabs)
        </button>
        {busy === 'stt' && <span className="text-xs text-slate-500">Uzun videoda 1–3 daqiqa oladi…</span>}
      </div>
      <textarea value={text} onChange={(e) => setText(e.target.value)} rows={12} placeholder="Darslik matni — ElevenLabs chiqaradi yoki qölda yozing"
        className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm leading-relaxed outline-none focus:border-slate-500 resize-y" />
      <div className="flex items-center gap-3">
        <button type="button" onClick={save} disabled={busy !== null || text === initial}
          className="h-9 px-4 rounded-lg border border-slate-300 text-sm text-slate-800 hover:bg-slate-50 disabled:opacity-40 inline-flex items-center gap-2">
          {busy === 'save' && <Loader2 className="w-4 h-4 animate-spin" />} Saqlaş
        </button>
        <span className="text-xs text-slate-400 tabular-nums">{text.length.toLocaleString('ru-RU')} belgi</span>
        {msg && <span className={cn('text-sm', msg.ok ? 'text-emerald-700' : 'text-rose-700')}>{msg.t}</span>}
      </div>
    </div>
  )
}

function QuizEditor({ detail, reload }: { detail: Detail; reload: () => Promise<void> }) {
  const l = detail.lesson
  const [qs, setQs] = useState<DraftQuestion[]>(() => (detail.questions || []).map((q) => ({ id: q.id, question: q.question, options: [...q.options], correct: q.correct })))
  const [size, setSize] = useState(l.quiz_size)
  const [pass, setPass] = useState(l.pass_score)
  const [importText, setImportText] = useState('')
  const [showImport, setShowImport] = useState(false)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null)
  const [copied, setCopied] = useState(false)
  const saved = useMemo(() => JSON.stringify((detail.questions || []).map((q) => [q.id, q.question, q.options, q.correct])), [detail.questions])
  const dirty = JSON.stringify(qs.map((q) => [q.id, q.question, q.options, q.correct])) !== saved

  const upd = (i: number, patch: Partial<DraftQuestion>) => setQs((a) => a.map((q, n) => (n === i ? { ...q, ...patch } : q)))
  const copyPrompt = async () => {
    await navigator.clipboard.writeText(quizPrompt(l.title, l.transcript || '', 15))
    setCopied(true); setTimeout(() => setCopied(false), 2000)
  }
  const doImport = () => {
    const { questions, skipped } = parseQuizText(importText)
    if (!questions.length) { setMsg({ ok: false, t: "Matndan savol topilmadi — namunadagi köriniş: «1. Savol?», «A) …», «Javob: B»" }); return }
    setQs((a) => [...a, ...questions]); setImportText(''); setShowImport(false)
    setMsg({ ok: true, t: `${questions.length} ta savol qöşildi${skipped ? `, ${skipped} tasi tuşib qoldi (köriniş notöğri)` : ''}. «Saqlaş» ni bosing.` })
  }
  const save = async (publish?: boolean) => {
    setBusy(true); setMsg(null)
    try {
      if (dirty) await api(`/api/hr/lessons/${l.id}/questions`, 'PUT', { questions: qs })
      await api(`/api/hr/lessons/${l.id}`, 'PATCH', { quiz_size: size, pass_score: pass, ...(publish !== undefined ? { quiz_published: publish } : {}) })
      setMsg({ ok: true, t: publish === true ? "Test e'lon qilindi — xodimlar körishi mumkin" : publish === false ? 'Test yaşirildi' : 'Saqlandi' })
      await reload()
    } catch (e: any) { setMsg({ ok: false, t: e.message }) } finally { setBusy(false) }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm">
        <span className={cn('px-2.5 py-1 rounded-full text-xs font-medium', l.quiz_published ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-600')}>
          {l.quiz_published ? "E'lon qilingan" : 'Qoralama'}
        </span>
        <label className="inline-flex items-center gap-2 text-slate-600">Har xodimga
          <input type="number" min={1} max={20} value={size} onChange={(e) => setSize(Math.max(1, Math.min(20, Number(e.target.value) || 1)))} className="w-14 h-8 px-2 rounded-md border border-slate-200 text-sm tabular-nums" /> ta savol
        </label>
        <label className="inline-flex items-center gap-2 text-slate-600">Ötiş:
          <input type="number" min={1} max={size} value={pass} onChange={(e) => setPass(Math.max(1, Math.min(size, Number(e.target.value) || 1)))} className="w-14 h-8 px-2 rounded-md border border-slate-200 text-sm tabular-nums" /> ta töğri
        </label>
        <span className="text-xs text-slate-500">Bankda {qs.length} ta · tavsiya 15 ta (har xodimga tasodifiy {size} ta)</span>
      </div>

      <div className="rounded-lg bg-slate-50 px-4 py-3 text-sm text-slate-700 space-y-2">
        <p><b>Savollarni AI bilan tayyorlaş:</b> «Promptni nusxalaş» → Claude yoki ChatGPT'ga qöying → javobni «Matndan qöşiş» ga joylang.</p>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={copyPrompt} disabled={!l.transcript} title={l.transcript ? '' : 'Avval «Matn» bölimida video matnini chiqaring'}
            className="h-8 px-3 rounded-md border border-slate-300 bg-white text-sm hover:bg-slate-50 disabled:opacity-40 inline-flex items-center gap-1.5">
            {copied ? <Check className="w-4 h-4 text-emerald-600" /> : <ClipboardCopy className="w-4 h-4" />} {copied ? 'Nusxalandi' : "Promptni nusxalaş"}
          </button>
          <button type="button" onClick={() => setShowImport((v) => !v)} className="h-8 px-3 rounded-md border border-slate-300 bg-white text-sm hover:bg-slate-50 inline-flex items-center gap-1.5">
            <FileText className="w-4 h-4" /> Matndan qöşiş
          </button>
        </div>
        {!l.transcript && <p className="text-xs text-amber-700">Video matni hali yöq — «Matn» bölimida ElevenLabs bilan chiqaring.</p>}
        {showImport && (
          <div className="space-y-2">
            <textarea value={importText} onChange={(e) => setImportText(e.target.value)} rows={8} placeholder={'1. Savol?\nA) …\nB) …\nC) …\nD) …\nJavob: B'}
              className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white text-sm font-mono outline-none focus:border-slate-500" />
            <button type="button" onClick={doImport} className="h-8 px-3 rounded-md bg-slate-900 text-white text-sm">Qöşiş</button>
          </div>
        )}
      </div>

      <ol className="space-y-3">
        {qs.map((q, i) => (
          <li key={q.id || `n${i}`} className="rounded-lg border border-slate-200 p-3">
            <div className="flex gap-2">
              <span className="pt-2 text-sm text-slate-400 tabular-nums w-6 shrink-0">{i + 1}.</span>
              <textarea value={q.question} onChange={(e) => upd(i, { question: e.target.value })} rows={1} placeholder="Savol"
                className="flex-1 px-2 py-1.5 rounded-md border border-slate-200 text-sm outline-none focus:border-slate-500 resize-y" />
              <button type="button" onClick={() => setQs((a) => a.filter((_, n) => n !== i))} className="p-2 text-slate-400 hover:text-rose-600" aria-label={`${i + 1}-savolni olib taşlaş`}>
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
            <div className="mt-2 ml-8 grid gap-1.5">
              {q.options.map((o, k) => (
                <label key={k} className="flex items-center gap-2">
                  <input type="radio" name={`c-${i}`} checked={q.correct === k} onChange={() => upd(i, { correct: k })} className="accent-emerald-600" aria-label="Töğri javob" />
                  <span className="text-xs text-slate-400 w-4">{'ABCDEF'[k]}</span>
                  <input value={o} onChange={(e) => upd(i, { options: q.options.map((x, n) => (n === k ? e.target.value : x)) })}
                    className={cn('flex-1 h-8 px-2 rounded-md border text-sm outline-none focus:border-slate-500', q.correct === k ? 'border-emerald-300 bg-emerald-50/40' : 'border-slate-200')} />
                </label>
              ))}
            </div>
          </li>
        ))}
      </ol>
      <button type="button" onClick={() => setQs((a) => [...a, { question: '', options: ['', '', '', ''], correct: 0 }])}
        className="h-9 px-3 rounded-lg border border-dashed border-slate-300 text-sm text-slate-600 hover:border-slate-500 inline-flex items-center gap-1.5">
        <Plus className="w-4 h-4" /> Savol qöşiş
      </button>

      <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100">
        <button type="button" onClick={() => save()} disabled={busy}
          className="h-9 px-4 rounded-lg border border-slate-300 text-sm text-slate-800 hover:bg-slate-50 disabled:opacity-40 inline-flex items-center gap-2">
          {busy && <Loader2 className="w-4 h-4 animate-spin" />} Saqlaş
        </button>
        {l.quiz_published
          ? <button type="button" onClick={() => save(false)} disabled={busy} className="h-9 px-4 rounded-lg text-sm text-slate-600 hover:bg-slate-50">Testni yaşiriş</button>
          : <button type="button" onClick={() => save(true)} disabled={busy || qs.length < size}
            className="h-9 px-4 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-medium disabled:opacity-40">E'lon qiliş</button>}
        {msg && <span className={cn('text-sm', msg.ok ? 'text-emerald-700' : 'text-rose-700')}>{msg.t}</span>}
      </div>
    </div>
  )
}

function Settings({ detail, positions, reload }: { detail: Detail; positions: Position[]; reload: () => Promise<void> }) {
  const l = detail.lesson
  const [title, setTitle] = useState(l.title)
  const [desc, setDesc] = useState(l.description)
  const [pos, setPos] = useState<string[]>(l.positions)
  const [busy, setBusy] = useState(false)
  const [progress, setProgress] = useState<number | null>(null)
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null)
  const file = useRef<HTMLInputElement | null>(null)

  const save = async (extra?: Record<string, unknown>, okText = 'Saqlandi') => {
    setBusy(true); setMsg(null)
    try { await api(`/api/hr/lessons/${l.id}`, 'PATCH', { title, description: desc, positions: pos, ...extra }); setMsg({ ok: true, t: okText }); await reload() }
    catch (e: any) { setMsg({ ok: false, t: e.message }) } finally { setBusy(false) }
  }
  const replace = async (f: File) => {
    setMsg(null); setProgress(0)
    try { await uploadLessonVideo(l.id, f, setProgress); setMsg({ ok: true, t: 'Video yangilandi' }); await reload() }
    catch (e: any) { setMsg({ ok: false, t: e.message }) } finally { setProgress(null) }
  }

  return (
    <div className="space-y-4 max-w-2xl">
      <label className="block">
        <span className="text-sm font-medium text-slate-700">Nomi</span>
        <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={160} className="mt-1.5 w-full h-10 px-3 rounded-lg border border-slate-200 text-sm outline-none focus:border-slate-500" />
      </label>
      <div>
        <span className="text-sm font-medium text-slate-700">Kim uçun</span>
        <div className="mt-2"><PositionPicker positions={positions} value={pos} onChange={setPos} /></div>
      </div>
      <label className="block">
        <span className="text-sm font-medium text-slate-700">Izoh</span>
        <textarea value={desc} onChange={(e) => setDesc(e.target.value)} rows={3} className="mt-1.5 w-full px-3 py-2 rounded-lg border border-slate-200 text-sm outline-none focus:border-slate-500 resize-y" />
      </label>
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={() => save()} disabled={busy} className="h-9 px-4 rounded-lg bg-slate-900 hover:bg-slate-700 text-white text-sm font-medium disabled:opacity-40 inline-flex items-center gap-2">
          {busy && <Loader2 className="w-4 h-4 animate-spin" />} Saqlaş
        </button>
        <button type="button" onClick={() => file.current?.click()} disabled={progress !== null}
          className="h-9 px-4 rounded-lg border border-slate-300 text-sm text-slate-800 hover:bg-slate-50 disabled:opacity-40 inline-flex items-center gap-2">
          <Upload className="w-4 h-4" /> {detail.video ? 'Videoni almaştiriş' : 'Video yuklaş'}
        </button>
        <input ref={file} type="file" accept="video/*" className="sr-only" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void replace(f) }} />
        <button type="button" onClick={() => save({ archived: !l.archived }, l.archived ? 'Arxivdan qaytarildi' : 'Arxivga olindi — xodimlarga körinmaydi')} disabled={busy}
          className="h-9 px-4 rounded-lg text-sm text-slate-600 hover:bg-slate-50 inline-flex items-center gap-2">
          {l.archived ? <ArchiveRestore className="w-4 h-4" /> : <Archive className="w-4 h-4" />} {l.archived ? 'Arxivdan qaytariş' : 'Arxivlaş'}
        </button>
      </div>
      {progress !== null && (
        <div role="status"><div className="h-2 rounded-full bg-slate-100 overflow-hidden"><div className="h-full bg-emerald-600 transition-[width]" style={{ width: `${progress * 100}%` }} /></div>
          <p className="mt-1 text-xs text-slate-500 tabular-nums">{Math.round(progress * 100)}% — varaqni yopmang</p></div>
      )}
      {msg && <p className={cn('text-sm', msg.ok ? 'text-emerald-700' : 'text-rose-700')}>{msg.t}</p>}
      <p className="text-xs text-slate-400">Arxivlangan darslik va eski videolar öçirilmaydi (R2 da saqlanadi).</p>
    </div>
  )
}
