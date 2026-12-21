'use client'

// HR → Darsliklar (2026-12-14): chapda darsliklar ro'yxati (lavozim bo'yicha), o'ngda tanlangan darslik —
// video, izoh va test. Admin «Darslik yuklash» bilan yangi darslik qo'shadi va har darslikda kim ko'rgani, matni,
// test savollarini boshqaradi (LessonAdmin). Xodim faqat o'z lavozimiga biriktirilgan darsliklarni ko'radi.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { CheckCircle2, CircleDashed, GraduationCap, Loader2, PlayCircle, Plus, Trophy, Upload, X } from 'lucide-react'
import { cn } from '@/lib/utils'
import { uploadLessonVideo } from '@/lib/hr/uploadVideo'
import { LessonAdmin } from '@/components/hr/LessonAdmin'
import { LessonQuiz } from '@/components/hr/LessonQuiz'

export type Position = { id: string; name: string }
type My = { watched_s: number; completed_at: string | null; attempts: number; best_score: number | null; passed_at: string | null }
type ListItem = {
  id: string; title: string; description: string; positions: string[]; hasVideo: boolean; duration_s: number | null
  quiz: boolean; archived: boolean; created_at: string; my: My | null; stats?: { watched: number; passed: number }
}
export type Detail = {
  lesson: {
    id: string; title: string; description: string; positions: string[]; duration_s: number | null; video_size: number | null
    transcript?: string; quiz_size: number; pass_score: number; quiz_published: boolean; archived: boolean
  }
  video: string | null
  my: My | null
  quiz: { id: string; question: string; options: { i: number; text: string }[] }[] | null
  questions?: { id: string; question: string; options: string[]; correct: number }[]
  people?: { id: string; name: string; watched_pct: number; completed_at: string | null; attempts: number; best_score: number | null; passed_at: string | null; last_at: string | null }[]
}

export const fmtDur = (s: number | null | undefined) => {
  if (!s) return ''
  const m = Math.floor(s / 60), r = Math.round(s % 60)
  return m >= 60 ? `${Math.floor(m / 60)} soat ${m % 60} daq` : m ? `${m}:${String(r).padStart(2, '0')}` : `${r} s`
}

export function LessonsClient() {
  const router = useRouter()
  const search = useSearchParams()
  const [data, setData] = useState<{ lessons: ListItem[]; positions: Position[]; isAdmin: boolean } | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [sel, setSel] = useState<string | null>(search.get('l'))
  const [creating, setCreating] = useState(false)
  const [showArchived, setShowArchived] = useState(false)

  const load = useCallback(async () => {
    const res = await fetch('/api/hr/lessons', { cache: 'no-store' })
    const j = await res.json().catch(() => ({}))
    if (!res.ok) { setErr(j?.error || `HTTP ${res.status}`); return }
    setErr(null)
    setData(j)
  }, [])
  useEffect(() => { void load() }, [load])

  // Tanlangan darslik manzilda (?l=) — bildirishnoma havolasi va sahifani yangilash uchun
  const pick = (id: string | null) => {
    setSel(id); setCreating(false)
    const u = new URL(window.location.href)
    if (id) u.searchParams.set('l', id); else u.searchParams.delete('l')
    router.replace(u.pathname + u.search, { scroll: false })
  }

  const posName = useMemo(() => new Map((data?.positions || []).map((p) => [p.id, p.name])), [data])
  const groups = useMemo(() => {
    const out = new Map<string, ListItem[]>()
    for (const l of data?.lessons || []) {
      if (l.archived && !showArchived) continue
      const keys = l.archived ? ['Arxiv'] : l.positions.length ? l.positions.map((p) => posName.get(p) || 'Lavozim') : ['Hammaga']
      for (const k of keys) out.set(k, [...(out.get(k) || []), l])
    }
    return Array.from(out.entries()).sort(([a], [b]) => (a === 'Arxiv' ? 1 : b === 'Arxiv' ? -1 : a === 'Hammaga' ? -1 : b === 'Hammaga' ? 1 : a.localeCompare(b)))
  }, [data, posName, showArchived])

  // Birinchi ochilganda — birinchi ko'rilmagan darslik
  useEffect(() => {
    if (!data || sel || creating) return
    const first = data.lessons.find((l) => !l.archived && !l.my?.completed_at) || data.lessons.find((l) => !l.archived)
    if (first) setSel(first.id)
  }, [data, sel, creating])

  const isAdmin = Boolean(data?.isAdmin)
  const archivedCount = (data?.lessons || []).filter((l) => l.archived).length
  const total = (data?.lessons || []).filter((l) => !l.archived)
  const doneCount = total.filter((l) => l.my?.completed_at).length

  return (
    <div className="px-4 sm:px-6 py-5">
      <header className="flex items-end justify-between gap-4 max-sm:flex-wrap">
        <div className="flex items-center gap-3.5">
          <span className="max-lg:hidden w-11 h-11 rounded-xl bg-slate-900 text-white flex items-center justify-center" aria-hidden="true">
            <GraduationCap className="w-5 h-5" />
          </span>
          <div>
            <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Darsliklar</h1>
            <p className="mt-0.5 text-sm text-slate-500">
              {isAdmin ? `${total.length} ta darslik · video, matn va test` : total.length ? `${doneCount} / ${total.length} ta körildi` : 'Video darslar va test'}
            </p>
          </div>
        </div>
        {isAdmin && (
          <button type="button" onClick={() => { setCreating(true); setSel(null) }}
            className="h-10 px-4 rounded-lg bg-slate-900 hover:bg-slate-700 text-white text-sm font-medium inline-flex items-center gap-1.5 transition-colors outline-none focus-visible:ring-2 focus-visible:ring-slate-400 focus-visible:ring-offset-2">
            <Plus className="w-4 h-4" aria-hidden="true" /> Darslik yuklash
          </button>
        )}
      </header>

      {err && <p className="mt-4 rounded-lg bg-rose-50 text-rose-700 text-sm px-4 py-3">{err}</p>}

      <div className="mt-4 grid gap-4 lg:grid-cols-[320px_minmax(0,1fr)] items-start">
        {/* ── Chap: ro'yxat */}
        <nav aria-label="Darsliklar röyxati" className="rounded-xl border border-slate-200 bg-white lg:sticky lg:top-4 lg:max-h-[calc(100vh-2rem)] overflow-y-auto">
          {!data && !err && <p className="p-4 text-sm text-slate-400 flex items-center gap-2"><Loader2 className="w-4 h-4 animate-spin" /> Yuklanmoqda…</p>}
          {data && !groups.length && (
            <p className="p-5 text-sm text-slate-500">{isAdmin ? "Hali darslik yöq. «Darslik yuklash» bilan birinçisini qöşing." : 'Sizga hali darslik biriktirilmagan.'}</p>
          )}
          {groups.map(([group, items]) => (
            <section key={group} className="py-2 border-b border-slate-100 last:border-0">
              <h2 className="px-4 pt-1 pb-1.5 text-[length:calc(11*var(--px))] font-semibold uppercase tracking-wider text-slate-400">{group}</h2>
              <ul>
                {items.map((l) => {
                  const on = sel === l.id && !creating
                  const done = Boolean(l.my?.completed_at)
                  return (
                    <li key={group + l.id}>
                      <button type="button" onClick={() => pick(l.id)} aria-current={on ? 'true' : undefined}
                        className={cn('w-full text-left px-4 py-2.5 flex items-start gap-3 transition-colors outline-none focus-visible:bg-slate-50',
                          on ? 'bg-slate-900 text-white' : 'hover:bg-slate-50 text-slate-800')}>
                        <span className="mt-0.5 shrink-0" aria-hidden="true">
                          {isAdmin ? <PlayCircle className={cn('w-4 h-4', on ? 'text-white/70' : 'text-slate-400')} />
                            : done ? <CheckCircle2 className={cn('w-4 h-4', on ? 'text-emerald-300' : 'text-emerald-600')} />
                              : <CircleDashed className={cn('w-4 h-4', on ? 'text-white/60' : 'text-slate-300')} />}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block text-sm font-medium leading-snug">{l.title}</span>
                          <span className={cn('mt-0.5 flex flex-wrap gap-x-2 text-xs', on ? 'text-white/60' : 'text-slate-500')}>
                            {l.duration_s ? <span>{fmtDur(l.duration_s)}</span> : null}
                            {!l.hasVideo && <span className={on ? 'text-amber-200' : 'text-amber-600'}>video yöq</span>}
                            {isAdmin && l.stats && <span>{l.stats.watched} körgan{l.quiz ? ` · ${l.stats.passed} ötgan` : ''}</span>}
                            {!isAdmin && l.my?.passed_at && <span className={cn('inline-flex items-center gap-1', on ? 'text-emerald-300' : 'text-emerald-700')}><Trophy className="w-3 h-3" aria-hidden="true" /> test ötildi</span>}
                            {!isAdmin && !done && l.my && l.my.watched_s > 0 && l.duration_s ? <span>{Math.min(99, Math.round((l.my.watched_s / l.duration_s) * 100))}%</span> : null}
                          </span>
                        </span>
                      </button>
                    </li>
                  )
                })}
              </ul>
            </section>
          ))}
          {isAdmin && archivedCount > 0 && (
            <button type="button" onClick={() => setShowArchived((v) => !v)} className="w-full px-4 py-2.5 text-left text-xs text-slate-500 hover:text-slate-800 border-t border-slate-100">
              {showArchived ? 'Arxivni yaşiriş' : `Arxiv (${archivedCount})`}
            </button>
          )}
        </nav>

        {/* ── O'ng: darslik yoki yuklash */}
        <main className="min-w-0">
          {creating && data ? (
            <NewLesson positions={data.positions} onCancel={() => setCreating(false)} onDone={async (id) => { await load(); pick(id) }} />
          ) : sel ? (
            <LessonView key={sel} id={sel} isAdmin={isAdmin} positions={data?.positions || []} onChanged={load} />
          ) : data && data.lessons.length ? (
            <p className="rounded-xl border border-dashed border-slate-300 p-10 text-center text-sm text-slate-500">Chapdan darslikni tanlang</p>
          ) : null}
        </main>
      </div>
    </div>
  )
}

/** Kim uchun: lavozimlarni tanlash (hech biri tanlanmasa — hammaga) */
export function PositionPicker({ positions, value, onChange }: { positions: Position[]; value: string[]; onChange: (v: string[]) => void }) {
  const toggle = (id: string) => onChange(value.includes(id) ? value.filter((x) => x !== id) : [...value, id])
  return (
    <div className="flex flex-wrap gap-2" role="group" aria-label="Kim uçun">
      <button type="button" onClick={() => onChange([])} aria-pressed={value.length === 0}
        className={cn('h-8 px-3 rounded-full border text-sm transition-colors', value.length === 0 ? 'bg-slate-900 border-slate-900 text-white' : 'border-slate-200 text-slate-600 hover:border-slate-400')}>
        Hammaga
      </button>
      {positions.map((p) => (
        <button key={p.id} type="button" onClick={() => toggle(p.id)} aria-pressed={value.includes(p.id)}
          className={cn('h-8 px-3 rounded-full border text-sm transition-colors', value.includes(p.id) ? 'bg-slate-900 border-slate-900 text-white' : 'border-slate-200 text-slate-600 hover:border-slate-400')}>
          {p.name}
        </button>
      ))}
    </div>
  )
}

/** Yangi darslik: nomi, kim uchun, izoh, video → yaratiladi, video R2 ga yuklanadi */
function NewLesson({ positions, onCancel, onDone }: { positions: Position[]; onCancel: () => void; onDone: (id: string) => void }) {
  const [title, setTitle] = useState('')
  const [desc, setDesc] = useState('')
  const [pos, setPos] = useState<string[]>([])
  const [file, setFile] = useState<File | null>(null)
  const [progress, setProgress] = useState<number | null>(null)
  const [error, setError] = useState<string | null>(null)
  const abort = useRef<AbortController | null>(null)

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (title.trim().length < 2) { setError('Darslik nomini kiriting'); return }
    if (!file) { setError('Videoni tanlang'); return }
    setError(null); setProgress(0)
    abort.current = new AbortController()
    try {
      const res = await fetch('/api/hr/lessons', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ title, description: desc, positions: pos }) })
      const j = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(j?.error || `HTTP ${res.status}`)
      await uploadLessonVideo(j.id, file, setProgress, abort.current.signal)
      onDone(j.id)
    } catch (e: any) {
      setError(e?.name === 'AbortError' ? "Yuklaş töxtatildi. Darslik video'siz saqlandi — uni tanlab, videoni qayta yuklang" : e?.message || 'Xato')
      setProgress(null)
    }
  }

  const busy = progress !== null
  return (
    <form onSubmit={submit} className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6 space-y-5">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold text-slate-900">Darslik yuklash</h2>
        <button type="button" onClick={onCancel} disabled={busy} className="p-1.5 rounded-md text-slate-400 hover:text-slate-700 hover:bg-slate-100 disabled:opacity-40" aria-label="Yopiş"><X className="w-4 h-4" /></button>
      </div>
      <label className="block">
        <span className="text-sm font-medium text-slate-700">Darslik nomi</span>
        <input value={title} onChange={(e) => setTitle(e.target.value)} disabled={busy} maxLength={160} placeholder="Masalan: CRM — lid bilan işlaş"
          className="mt-1.5 w-full h-10 px-3 rounded-lg border border-slate-200 text-sm outline-none focus:border-slate-500" />
      </label>
      <div>
        <span className="text-sm font-medium text-slate-700">Kim uçun</span>
        <p className="text-xs text-slate-500 mb-2">Lavozim tanlanmasa — hamma xodimga körinadi</p>
        <PositionPicker positions={positions} value={pos} onChange={setPos} />
      </div>
      <label className="block">
        <span className="text-sm font-medium text-slate-700">Izoh <span className="font-normal text-slate-400">(ixtiyoriy)</span></span>
        <textarea value={desc} onChange={(e) => setDesc(e.target.value)} disabled={busy} rows={3} maxLength={4000}
          className="mt-1.5 w-full px-3 py-2 rounded-lg border border-slate-200 text-sm outline-none focus:border-slate-500 resize-y" />
      </label>
      <div>
        <span className="text-sm font-medium text-slate-700">Video</span>
        <label className={cn('mt-1.5 flex items-center gap-3 rounded-lg border border-dashed px-4 py-4 cursor-pointer transition-colors',
          file ? 'border-slate-400 bg-slate-50' : 'border-slate-300 hover:border-slate-500')}>
          <Upload className="w-5 h-5 text-slate-500 shrink-0" aria-hidden="true" />
          <span className="text-sm text-slate-700 min-w-0">
            {file ? <><span className="font-medium break-all">{file.name}</span> <span className="text-slate-500">· {(file.size / 1048576).toFixed(0)} MB</span></> : 'Video faylni tanlang (MP4 tavsiya, 4 GB gaça)'}
          </span>
          <input type="file" accept="video/*" className="sr-only" disabled={busy} onChange={(e) => setFile(e.target.files?.[0] || null)} />
        </label>
      </div>

      {busy && (
        <div role="status" aria-live="polite">
          <div className="flex justify-between text-xs text-slate-600 mb-1"><span>Yuklanmoqda… varaqni yopmang</span><span className="tabular-nums">{Math.round((progress || 0) * 100)}%</span></div>
          <div className="h-2 rounded-full bg-slate-100 overflow-hidden"><div className="h-full bg-emerald-600 transition-[width] duration-300" style={{ width: `${(progress || 0) * 100}%` }} /></div>
        </div>
      )}
      {error && <p className="rounded-lg bg-rose-50 text-rose-700 text-sm px-3 py-2">{error}</p>}

      <div className="flex gap-2">
        <button type="submit" disabled={busy} className="h-10 px-5 rounded-lg bg-slate-900 hover:bg-slate-700 text-white text-sm font-medium disabled:opacity-50 inline-flex items-center gap-2">
          {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />} Yuklaş
        </button>
        {busy && <button type="button" onClick={() => abort.current?.abort()} className="h-10 px-4 rounded-lg border border-slate-200 text-sm text-slate-700 hover:bg-slate-50">Töxtatiş</button>}
      </div>
    </form>
  )
}

/** Bitta darslik: video (qolgan joydan davom etadi), izoh, test; adminga — boshqaruv */
function LessonView({ id, isAdmin, positions, onChanged }: { id: string; isAdmin: boolean; positions: Position[]; onChanged: () => void }) {
  const [d, setD] = useState<Detail | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const video = useRef<HTMLVideoElement | null>(null)
  const maxSeen = useRef(0)
  const lastSent = useRef(0)

  const load = useCallback(async () => {
    const res = await fetch(`/api/hr/lessons/${id}`, { cache: 'no-store' })
    const j = await res.json().catch(() => ({}))
    if (!res.ok) { setErr(j?.error || `HTTP ${res.status}`); return }
    setErr(null); setD(j)
    maxSeen.current = j.my?.watched_s || 0
    lastSent.current = maxSeen.current
  }, [id])
  useEffect(() => { void load() }, [load])

  // Ko'rilgan joyni yuborish: daqiqada bir marta, pauza/tugash/varaq yashirilganda (adminniki yozilmaydi)
  const send = useCallback((force = false) => {
    if (isAdmin) return
    const v = video.current
    const seen = Math.round(maxSeen.current)
    if (seen <= lastSent.current && !force) return
    lastSent.current = seen
    void fetch(`/api/hr/lessons/${id}/progress`, {
      method: 'POST', keepalive: true, headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ watched_s: seen, duration_s: v && Number.isFinite(v.duration) ? v.duration : undefined }),
    }).then((r) => r.json()).then((j) => { if (j?.completed && !d?.my?.completed_at) { onChanged(); void load() } }).catch(() => {})
  }, [id, isAdmin, onChanged, load, d?.my?.completed_at])

  useEffect(() => {
    const onHide = () => { if (document.visibilityState === 'hidden') send() }
    document.addEventListener('visibilitychange', onHide)
    return () => { document.removeEventListener('visibilitychange', onHide); send() }
  }, [send])

  if (err) return <p className="rounded-lg bg-rose-50 text-rose-700 text-sm px-4 py-3">{err}</p>
  if (!d) return <div className="rounded-xl border border-slate-200 bg-white p-6 text-sm text-slate-400 flex items-center gap-2"><Loader2 className="w-4 h-4 animate-spin" /> Yuklanmoqda…</div>
  const l = d.lesson
  const watchedPct = d.my && l.duration_s ? Math.min(100, Math.round((d.my.watched_s / l.duration_s) * 100)) : 0

  return (
    <div className="space-y-4">
      <article className="rounded-xl border border-slate-200 bg-white overflow-hidden">
        {d.video ? (
          <video ref={video} src={d.video} controls preload="metadata" playsInline controlsList="nodownload"
            className="w-full aspect-video bg-black"
            onLoadedMetadata={(e) => {
              const v = e.currentTarget
              // Oxirgi ko'rilgan joydan davom etadi (oxirigacha ko'rilgan bo'lsa — boshidan)
              const at = d.my?.watched_s || 0
              if (at > 5 && at < v.duration - 10) v.currentTime = at
            }}
            onTimeUpdate={(e) => {
              const t = e.currentTarget.currentTime
              // Faqat ketma-ket ko'rilgani hisoblanadi: oldinga sakrash (aylantirish) «ko'rildi» qilmaydi
              if (t > maxSeen.current && t - maxSeen.current < 5) maxSeen.current = t
              if (maxSeen.current - lastSent.current >= 60) send()
            }}
            onPause={() => send()}
            onEnded={() => { maxSeen.current = Math.max(maxSeen.current, e2n(video.current?.duration)); send(true) }}
          />
        ) : (
          <div className="aspect-video bg-slate-100 flex items-center justify-center text-sm text-slate-500">Video hali yuklanmagan</div>
        )}
        <div className="p-5">
          <div className="flex items-start justify-between gap-4">
            <h2 className="text-xl font-semibold text-slate-900">{l.title}</h2>
            {!isAdmin && (
              <span className={cn('shrink-0 text-xs font-medium px-2.5 py-1 rounded-full',
                d.my?.completed_at ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-600')}>
                {d.my?.completed_at ? 'Körildi' : watchedPct ? `${watchedPct}% körildi` : 'Körilmagan'}
              </span>
            )}
          </div>
          <p className="mt-1 text-sm text-slate-500">
            {l.positions.length ? l.positions.map((p) => positions.find((x) => x.id === p)?.name || 'Lavozim').join(', ') : 'Hammaga'}
            {l.duration_s ? ` · ${fmtDur(l.duration_s)}` : ''}
          </p>
          {l.description && <p className="mt-3 text-sm text-slate-700 whitespace-pre-line">{l.description}</p>}
        </div>
      </article>

      {!isAdmin && d.quiz && (
        <LessonQuiz lessonId={id} quiz={d.quiz} passScore={l.pass_score} my={d.my} watched={Boolean(d.my?.completed_at)} onDone={() => { onChanged(); void load() }} />
      )}
      {isAdmin && <LessonAdmin detail={d} positions={positions} reload={async () => { await load(); onChanged() }} />}
    </div>
  )
}

const e2n = (n: number | undefined) => (n && Number.isFinite(n) ? n : 0)
