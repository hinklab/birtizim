'use client'

// Dizayn chati (C variant, 2026-12-02) — Telegram'dagi "Texnik zadaniya" / "Dizayn tayyor" guruhlari o'rniga, buyurtma ichida.
// Menejer: matn, fayl (PDF, Corel, rasm — sudrab tashlash yoki Ctrl+V), ovozli xabar, dumaloq video; CRM mijoz chatidan
// yuborilganlar ham shu yerda. Dizayner: savol, variant (fayl → "N-variant"). Menejer variantni Tasdiqlaydi yoki Tuzatishga qaytaradi.

import { useCallback, useEffect, useRef, useState, type MouseEvent as ReactMouseEvent } from 'react'
import { CheckCircle2, ChevronsRight, Circle, Download, FileText, Loader2, Mic, Paperclip, RotateCcw, Send, Square, Video, X } from 'lucide-react'
import dynamic from 'next/dynamic'
import { VoiceNote } from '@/components/crm/VoiceNote'
import { MediaPlayer } from '@/components/media/MediaPlayer'
import { usePdfViewer } from '@/components/media/usePdfViewer'
import { alertDialog } from '@/components/ui/app-dialog'
import { createClient } from '@/lib/supabase/client'
import { fileDownloadUrl, uploadOrderFile } from '@/lib/storage/uploadClient'
import { cn } from '@/lib/utils'

// Rasm köriş oynasi faqat rasm bosilganda yuklanadi (2026-12-14, tezlik 1-bosqiç)
const ImageLightbox = dynamic(() => import('@/components/media/ImageLightbox'), { ssr: false })

type Media = { kind: 'audio' | 'image' | 'video' | 'file'; key: string; type: string; name?: string | null; size?: number; duration?: number | null; note?: boolean }
type Msg = {
  id: string; authorId: string | null; authorRole: string | null; authorName: string | null
  text: string | null; media: Media | null
  file: { id: string; name: string; contentType: string | null; size: number | null; kind: string } | null
  fileGone: boolean
  forwardedFrom: string | null; forwardedAt: string | null
  version: number | null; review: 'approved' | 'changes' | null; reviewNote: string | null; reviewedBy: string | null; reviewedAt: string | null
  createdAt: string
}
type Me = { id: string | null; role: string; canReview: boolean }

const ROLE: Record<string, string> = { admin: 'Admin', manager: 'Menejer', sales: 'Sotuvçi', designer: 'Dizayner' }
const time = (iso: string) => {
  const d = new Date(iso)
  const p = (n: number) => String(n).padStart(2, '0')
  return `${p(d.getDate())}.${p(d.getMonth() + 1)}, ${p(d.getHours())}:${p(d.getMinutes())}`
}
const mb = (n?: number | null) => (n ? `${(n / 1024 / 1024).toFixed(n < 10 * 1024 * 1024 ? 1 : 0)} MB` : '')
const kindOfType = (t: string | null | undefined, name = ''): Media['kind'] => {
  const ct = (t || '').toLowerCase()
  if (ct.startsWith('audio/')) return 'audio'
  if (ct.startsWith('image/') && !/\.(cdr|ai|psd)$/i.test(name)) return 'image'
  if (ct.startsWith('video/')) return 'video'
  return 'file'
}

async function api<T = any>(url: string, init?: RequestInit): Promise<T> {
  const r = await fetch(url, { cache: 'no-store', ...init, headers: { 'Content-Type': 'application/json', ...(init?.headers || {}) } })
  const j = await r.json().catch(() => ({}))
  if (!r.ok) throw new Error(j?.error || `HTTP ${r.status}`)
  return j as T
}

/** Xabar ilovasi: buyurtma fayli yoki CRM media */
function Attachment({ m, ours, onImage, onPdf }: {
  m: Msg; ours: boolean; onImage: (src: string, name: string) => void
  onPdf: (src: string, name: string, downloadUrl: string) => (e: ReactMouseEvent) => void
}) {
  let src = '', dl = '', name = '', kind: Media['kind'] = 'file', size: number | null | undefined, note = false, duration: number | null | undefined
  if (m.file) {
    kind = kindOfType(m.file.contentType, m.file.name)
    src = fileDownloadUrl(m.file.id, kind !== 'file' || m.file.contentType === 'application/pdf')
    dl = fileDownloadUrl(m.file.id)
    name = m.file.name
    size = m.file.size
    note = /^dumaloq-video/.test(name)
  } else if (m.media) {
    const q = `key=${encodeURIComponent(m.media.key)}${m.media.name ? `&name=${encodeURIComponent(m.media.name)}` : ''}`
    src = `/api/design/media?${q}`
    dl = `/api/design/media?${q}&dl=1`
    kind = m.media.kind
    name = m.media.name || ''
    size = m.media.size
    note = Boolean(m.media.note)
    duration = m.media.duration
  } else if (m.fileGone) {
    return <p className="mb-1 text-xs italic opacity-70">Fayl öçirilgan</p>
  } else return null

  if (kind === 'audio') return <div className="mb-1"><VoiceNote src={src} duration={duration} ours={ours} /></div>
  if (kind === 'video' && note) return <video src={src} controls playsInline preload="metadata" className="mb-1 w-56 h-56 max-w-full rounded-full object-cover bg-slate-900" />
  if (kind === 'video') return <div className="mb-1 w-80 max-w-full rounded-xl overflow-hidden bg-slate-900"><MediaPlayer src={src} kind="video" /></div>
  if (kind === 'image') {
    return (
      <button type="button" onClick={() => onImage(src, name)} className="block mb-1 cursor-zoom-in rounded-xl overflow-hidden" aria-label={`${name || 'Rasm'} — kattalashtirish`}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={src} alt={name || 'Rasm'} loading="lazy" className="max-h-72 max-w-full rounded-xl object-contain bg-slate-100" />
      </button>
    )
  }
  const isPdf = /\.pdf$/i.test(name)
  return (
    <div className={cn('mb-1 flex items-center gap-2 rounded-xl px-2.5 py-2 text-xs font-medium', ours ? 'bg-white/10' : 'bg-slate-50 ring-1 ring-slate-200')}>
      <FileText className="w-4 h-4 shrink-0" aria-hidden="true" />
      {isPdf ? <a href={src} target="_blank" rel="noreferrer" onClick={onPdf(src, name || 'PDF', dl)} className="truncate hover:underline">{name || 'Fayl'}</a> : <span className="truncate">{name || 'Fayl'}</span>}
      {size ? <span className="shrink-0 opacity-60 tabular-nums">{mb(size)}</span> : null}
      <a href={dl} className={cn('ml-auto shrink-0 p-1 rounded-md', ours ? 'hover:bg-white/15' : 'hover:bg-slate-200')} aria-label="Yuklab oliş" title="Yuklab oliş">
        <Download className="w-3.5 h-3.5" />
      </a>
    </div>
  )
}

/** Ovoz yoki dumaloq video yozib olish */
export function useRecorder(onDone: (file: File) => void) {
  const [mode, setMode] = useState<'audio' | 'video' | null>(null)
  const [secs, setSecs] = useState(0)
  const rec = useRef<MediaRecorder | null>(null)
  const stream = useRef<MediaStream | null>(null)
  const chunks = useRef<Blob[]>([])
  const cancelled = useRef(false)
  const videoEl = useRef<HTMLVideoElement | null>(null)

  const stopTracks = () => { stream.current?.getTracks().forEach((t) => t.stop()); stream.current = null }
  useEffect(() => () => { cancelled.current = true; rec.current?.state === 'recording' && rec.current.stop(); stopTracks() }, [])
  useEffect(() => {
    if (!mode) return
    const t = setInterval(() => setSecs((s) => s + 1), 1000)
    return () => clearInterval(t)
  }, [mode])

  async function start(m: 'audio' | 'video') {
    try {
      const s = await navigator.mediaDevices.getUserMedia(m === 'video' ? { audio: true, video: { width: 480, height: 480, facingMode: 'user' } } : { audio: true })
      stream.current = s
      const prefer = m === 'video' ? ['video/webm;codecs=vp9,opus', 'video/webm', 'video/mp4'] : ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4']
      const type = prefer.find((t) => MediaRecorder.isTypeSupported(t)) || ''
      const r = new MediaRecorder(s, type ? { mimeType: type } : undefined)
      chunks.current = []
      cancelled.current = false
      r.ondataavailable = (e) => { if (e.data.size) chunks.current.push(e.data) }
      r.onstop = () => {
        stopTracks()
        const ct = (r.mimeType || type || (m === 'video' ? 'video/webm' : 'audio/webm')).split(';')[0]
        const blob = new Blob(chunks.current, { type: ct })
        setMode(null)
        if (cancelled.current || !blob.size) return
        const ext = ct.includes('mp4') ? 'mp4' : 'webm'
        const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')
        onDone(new File([blob], `${m === 'video' ? 'dumaloq-video' : 'ovoz'}-${stamp}.${ext}`, { type: ct }))
      }
      rec.current = r
      r.start(1000)
      setSecs(0)
      setMode(m)
      if (m === 'video') requestAnimationFrame(() => { if (videoEl.current) { videoEl.current.srcObject = s; void videoEl.current.play().catch(() => {}) } })
    } catch {
      stopTracks()
      await alertDialog({ title: m === 'video' ? 'Kamera oçilmadi' : 'Mikrofon oçilmadi', message: 'Brauzerga mikrofon (va kamera) uçun ruxsat bering.', tone: 'error' })
    }
  }
  const stop = () => { if (rec.current?.state === 'recording') rec.current.stop() }
  const cancel = () => { cancelled.current = true; stop() }
  return { mode, secs, start, stop, cancel, videoEl }
}

/** Dizayn so'rovi chatiga fayl: imzolangan havola olib R2 ga to'g'ridan-to'g'ri PUT (buyurtma hali yo'q — order_files emas) */
export async function uploadRequestFile(requestId: string, f: File, onProgress?: (pct: number) => void): Promise<Media> {
  const j = await api<{ url: string; media: Media }>('/api/design/upload', { method: 'POST', body: JSON.stringify({ requestId, name: f.name, type: f.type, size: f.size }) })
  await new Promise<void>((resolve, reject) => {
    const x = new XMLHttpRequest()
    x.open('PUT', j.url)
    x.setRequestHeader('Content-Type', f.type || 'application/octet-stream')
    x.upload.onprogress = (e) => { if (e.lengthComputable) onProgress?.(Math.round((e.loaded / e.total) * 100)) }
    x.onload = () => (x.status >= 200 && x.status < 300 ? resolve() : reject(new Error(`Yuklanmadi (HTTP ${x.status})`)))
    x.onerror = () => reject(new Error("Internet uzildi — qayta yuboring"))
    x.send(f)
  })
  return j.media
}

export function DesignChat({ orderId, requestId, orderItemId, className, onCollapse, subtitle }: {
  /** Chat kimniki: buyurtma (orderId) yoki buyurtmasiz dizayn so'rovi (requestId) */
  orderId?: string | null; requestId?: string | null
  orderItemId?: string | null; className?: string; subtitle?: string
  /** Berilsa — sarlavhada "yig'ish" tugmasi (panel o'ng chetga kirib ketadi) */
  onCollapse?: () => void
}) {
  const [msgs, setMsgs] = useState<Msg[] | null>(null)
  const [me, setMe] = useState<Me | null>(null)
  const [err, setErr] = useState('')
  const [text, setText] = useState('')
  const [sending, setSending] = useState<string | null>(null)
  const [asVersion, setAsVersion] = useState(true)
  const [dragOver, setDragOver] = useState(false)
  const [image, setImage] = useState<{ src: string; name: string } | null>(null)
  const pdf = usePdfViewer()
  const listRef = useRef<HTMLDivElement>(null)
  const fileRef = useRef<HTMLInputElement>(null)

  const target = orderId ? `orderId=${orderId}` : `requestId=${requestId}`
  const targetBody = orderId ? { orderId } : { requestId }
  const load = useCallback(async (read = true) => {
    try {
      const j = await api<{ messages: Msg[]; me: Me; needsMigration?: boolean; error?: string }>(`/api/design/messages?${target}${read && document.visibilityState === 'visible' ? '&read=1' : ''}`)
      setMsgs(j.messages || [])
      if (j.me) setMe(j.me)
      setErr(j.needsMigration ? j.error || '' : '')
    } catch (e: any) {
      setErr(e?.message || 'Yuklanmadi')
    }
  }, [target])

  useEffect(() => { void load() }, [load])
  // Jonli: yangi xabar yoki tasdiq — qayta yuklanadi (0,4 s kutib, ketma-ket hodisalar bitta so'rovga)
  useEffect(() => {
    const supabase = createClient()
    let t: ReturnType<typeof setTimeout> | null = null
    const ch = supabase.channel(`design-chat-${orderId || requestId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'design_messages', filter: orderId ? `order_id=eq.${orderId}` : `request_id=eq.${requestId}` }, () => {
        if (t) clearTimeout(t)
        t = setTimeout(() => void load(), 400)
      })
      .subscribe()
    const onVis = () => { if (document.visibilityState === 'visible') void load() }
    document.addEventListener('visibilitychange', onVis)
    return () => { if (t) clearTimeout(t); void supabase.removeChannel(ch); document.removeEventListener('visibilitychange', onVis) }
  }, [orderId, requestId, load])
  // Pastga — yangi xabar kelganda
  useEffect(() => { const el = listRef.current; if (el) el.scrollTop = el.scrollHeight }, [msgs?.length])

  const isDesigner = me?.role === 'designer'

  async function sendFiles(files: File[]) {
    for (const f of files) {
      setSending(`${f.name} yuklanmoqda…`)
      try {
        const isRecording = /^(ovoz|dumaloq-video)-/.test(f.name)
        const version = isDesigner && asVersion && !isRecording
        if (orderId) {
          const fileId = await uploadOrderFile(f, { orderId, orderItemId: orderItemId || undefined, kind: 'chat' })
          await api('/api/design/messages', { method: 'POST', body: JSON.stringify({ orderId, fileId, version }) })
        } else {
          const media = await uploadRequestFile(requestId!, f, (p) => setSending(`${f.name} — ${p}%`))
          await api('/api/design/messages', { method: 'POST', body: JSON.stringify({ requestId, media, version }) })
        }
      } catch (e: any) {
        await alertDialog({ title: 'Yuborilmadi', message: `${f.name}: ${e?.message || 'xato'}`, tone: 'error' })
      }
    }
    setSending(null)
    void load()
  }
  const recorder = useRecorder((file) => void sendFiles([file]))

  async function sendText() {
    const t = text.trim()
    if (!t || sending) return
    setSending('Yuborilmoqda…')
    try {
      await api('/api/design/messages', { method: 'POST', body: JSON.stringify({ ...targetBody, text: t }) })
      setText('')
      void load()
    } catch (e: any) {
      await alertDialog({ title: 'Yuborilmadi', message: e?.message || 'xato', tone: 'error' })
    } finally {
      setSending(null)
    }
  }

  async function review(m: Msg, decision: 'approved' | 'changes') {
    let note: string | null = null
    if (decision === 'changes') {
      note = window.prompt(`${m.version}-variant: nimani tuzatiş kerak?`) || ''
      if (!note.trim()) return
    }
    try {
      await api('/api/design/messages', { method: 'PATCH', body: JSON.stringify({ id: m.id, review: decision, note }) })
      void load()
    } catch (e: any) {
      await alertDialog({ title: 'Saqlanmadi', message: e?.message || 'xato', tone: 'error' })
    }
  }

  return (
    <section
      className={cn('rounded-xl border border-slate-200 bg-white flex flex-col min-h-0 relative', dragOver && 'ring-2 ring-slate-400', className)}
      aria-label="Dizayn chati"
      onDragOver={(e) => { if (e.dataTransfer.types.includes('Files')) { e.preventDefault(); setDragOver(true) } }}
      onDragLeave={(e) => { if (e.currentTarget === e.target) setDragOver(false) }}
      onDrop={(e) => { e.preventDefault(); setDragOver(false); const fs = Array.from(e.dataTransfer.files || []); if (fs.length) void sendFiles(fs) }}
    >
      <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-semibold text-slate-900">Dizayn chati</h2>
          <p className="text-xs text-slate-500">{subtitle || 'Texnik topşiriq, savollar va variantlar — şu buyurtma uçun'}</p>
        </div>
        {onCollapse && (
          <button type="button" onClick={onCollapse} title="Chatni yiğiş (öngga)" aria-label="Chatni yiğiş"
            className="h-8 w-8 shrink-0 rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 inline-flex items-center justify-center">
            <ChevronsRight className="w-4 h-4" />
          </button>
        )}
      </div>

      <div ref={listRef} className="flex-1 min-h-[calc(240*var(--px))] overflow-y-auto px-4 py-3 space-y-3 bg-slate-50/50">
        {err ? <p className="text-sm text-rose-600">{err}</p>
          : !msgs ? <p className="flex items-center gap-2 text-sm text-slate-500"><Loader2 className="w-4 h-4 animate-spin" /> Yuklanmoqda…</p>
          : msgs.length === 0 ? <p className="text-sm text-slate-500 text-center py-8">Hali xabar yöq. Texnik topşiriqni yozing, fayl yoki ovozli xabar yuboring.</p>
          : msgs.map((m) => {
            const ours = Boolean(me?.id && m.authorId === me.id)
            const fromClient = m.forwardedFrom === 'client'
            return (
              <div key={m.id} className={cn('flex flex-col max-w-[85%]', ours ? 'ml-auto items-end' : 'items-start')}>
                <div className={cn('rounded-2xl px-3 py-2 text-sm', ours ? 'bg-slate-900 text-white rounded-br-md' : 'bg-white ring-1 ring-slate-200 text-slate-900 rounded-bl-md')}>
                  {!ours && (
                    <p className="text-xs font-semibold opacity-80 mb-0.5">
                      {m.authorName || '—'} <span className="font-normal opacity-70">{ROLE[m.authorRole || ''] || ''}</span>
                    </p>
                  )}
                  {m.forwardedFrom && (
                    <p className={cn('text-[length:calc(11*var(--px))] mb-1', ours ? 'text-white/70' : 'text-sky-700')}>
                      ↪ {fromClient ? 'Mijozdan' : 'CRM chatidan'}{m.forwardedAt ? ` · ${time(m.forwardedAt)}` : ''}
                    </p>
                  )}
                  {m.version && (
                    <p className={cn('inline-flex items-center gap-1 text-xs font-semibold mb-1 rounded-md px-1.5 py-0.5',
                      m.review === 'approved' ? 'bg-emerald-100 text-emerald-800' : m.review === 'changes' ? 'bg-amber-100 text-amber-800' : ours ? 'bg-white/15' : 'bg-violet-100 text-violet-800')}>
                      {m.version}-variant{m.review === 'approved' ? ' · tasdiqlandi' : m.review === 'changes' ? ' · tuzatiş kerak' : ''}
                    </p>
                  )}
                  <Attachment m={m} ours={ours} onImage={(src, name) => setImage({ src, name })} onPdf={pdf.onPdfClick} />
                  {m.text && <p className="whitespace-pre-wrap break-words">{m.text}</p>}
                  {m.review === 'changes' && m.reviewNote && (
                    <p className={cn('mt-1 text-xs rounded-lg px-2 py-1', ours ? 'bg-white/10' : 'bg-amber-50 text-amber-900')}>Tuzatiş: {m.reviewNote}{m.reviewedBy ? ` — ${m.reviewedBy}` : ''}</p>
                  )}
                </div>
                <div className="mt-1 flex items-center gap-2 text-[length:calc(11*var(--px))] text-slate-400">
                  <span>{time(m.createdAt)}</span>
                  {m.version && me?.canReview && !ours && (
                    <>
                      <button type="button" onClick={() => review(m, 'approved')} disabled={m.review === 'approved'}
                        className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-emerald-700 hover:bg-emerald-50 disabled:opacity-50">
                        <CheckCircle2 className="w-3.5 h-3.5" /> Tasdiqlaş
                      </button>
                      <button type="button" onClick={() => review(m, 'changes')}
                        className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-amber-700 hover:bg-amber-50">
                        <RotateCcw className="w-3.5 h-3.5" /> Tuzatiş
                      </button>
                    </>
                  )}
                </div>
              </div>
            )
          })}
      </div>

      {/* Yozish */}
      <div className="border-t border-slate-100 p-3 space-y-2">
        {sending && <p className="flex items-center gap-2 text-xs text-slate-500"><Loader2 className="w-3.5 h-3.5 animate-spin" /> {sending}</p>}
        {recorder.mode && (
          <div className="flex items-center gap-3 rounded-lg bg-rose-50 px-3 py-2">
            {recorder.mode === 'video' && <video ref={recorder.videoEl} muted playsInline className="w-20 h-20 rounded-full object-cover bg-slate-900 -scale-x-100" />}
            <span className="flex items-center gap-1.5 text-sm text-rose-700"><Circle className="w-3 h-3 fill-current animate-pulse" /> {recorder.mode === 'video' ? 'Video' : 'Ovoz'} yozilmoqda · {Math.floor(recorder.secs / 60)}:{String(recorder.secs % 60).padStart(2, '0')}</span>
            <button type="button" onClick={recorder.stop} className="ml-auto h-9 px-3 rounded-lg bg-slate-900 text-white text-sm inline-flex items-center gap-1.5"><Square className="w-3.5 h-3.5 fill-current" /> Yuboriş</button>
            <button type="button" onClick={recorder.cancel} className="h-9 w-9 rounded-lg text-slate-500 hover:bg-white inline-flex items-center justify-center" aria-label="Bekor qiliş"><X className="w-4 h-4" /></button>
          </div>
        )}
        {isDesigner && (
          <label className="flex items-center gap-2 text-xs text-slate-600 select-none">
            <input type="checkbox" checked={asVersion} onChange={(e) => setAsVersion(e.target.checked)} className="accent-slate-900" />
            Yuborilgan fayl — variant (menejer tasdiqlaydi)
          </label>
        )}
        <div className="flex items-end gap-2">
          <input ref={fileRef} type="file" multiple className="hidden" onChange={(e) => { const fs = Array.from(e.target.files || []); e.target.value = ''; if (fs.length) void sendFiles(fs) }} />
          <button type="button" onClick={() => fileRef.current?.click()} disabled={Boolean(sending) || Boolean(recorder.mode)}
            className="h-10 w-10 shrink-0 rounded-lg text-slate-500 hover:bg-slate-100 inline-flex items-center justify-center disabled:opacity-50" aria-label="Fayl qöşiş" title="Fayl (PDF, Corel, rasm, video) — yoki shu yerga sudrab taşlang">
            <Paperclip className="w-5 h-5" />
          </button>
          <textarea value={text} onChange={(e) => setText(e.target.value)} rows={1}
            onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); void sendText() } }}
            onPaste={(e) => { const fs = Array.from(e.clipboardData.files || []); if (fs.length) { e.preventDefault(); void sendFiles(fs) } }}
            placeholder={isDesigner ? 'Savol yoki izoh…' : 'Texnik topşiriq, izoh…'}
            className="flex-1 min-h-10 max-h-40 resize-y rounded-lg border border-slate-200 px-3 py-2 text-sm outline-none focus:border-slate-400" />
          {text.trim() ? (
            <button type="button" onClick={() => void sendText()} disabled={Boolean(sending)}
              className="h-10 w-10 shrink-0 rounded-lg bg-slate-900 hover:bg-slate-700 text-white inline-flex items-center justify-center disabled:opacity-50" aria-label="Yuboriş">
              <Send className="w-4 h-4" />
            </button>
          ) : (
            <>
              <button type="button" onClick={() => void recorder.start('audio')} disabled={Boolean(sending) || Boolean(recorder.mode)}
                className="h-10 w-10 shrink-0 rounded-lg text-slate-500 hover:bg-slate-100 inline-flex items-center justify-center disabled:opacity-50" aria-label="Ovozli xabar" title="Ovozli xabar">
                <Mic className="w-5 h-5" />
              </button>
              <button type="button" onClick={() => void recorder.start('video')} disabled={Boolean(sending) || Boolean(recorder.mode)}
                className="h-10 w-10 shrink-0 rounded-lg text-slate-500 hover:bg-slate-100 inline-flex items-center justify-center disabled:opacity-50" aria-label="Dumaloq video" title="Dumaloq video">
                <Video className="w-5 h-5" />
              </button>
            </>
          )}
        </div>
      </div>

      {dragOver && (
        <div className="pointer-events-none absolute inset-0 rounded-xl bg-white/80 flex items-center justify-center text-sm font-medium text-slate-700">
          Faylni şu yerga taşlang
        </div>
      )}
      {pdf.viewer}
      {image && <ImageLightbox close={() => setImage(null)} slides={[{ src: image.src, alt: image.name }]} />}
    </section>
  )
}
