'use client'

// Mijoz bilan yozişma paneli (CRM lid oynasi va mijozlar bazasidagi mijoz oynasi uchun umumiy, L22–L24).
// Tepada kanal tanlovi (logo + mijozning o'sha tarmoqdagi ismi + @username), o'rtada xabarlar (mijozniki — chapda,
// bot va menejerniki — o'ngda; ovoz, rasm, video, fayl), pastda yozish maydoni. Qaysi kanal ochiq — oxirgi xabar kelgani.

import { hasFeature } from '@/lib/company/features'
import { useEffect, useRef, useState, type MouseEvent as ReactMouseEvent } from 'react'
import { Check, Loader2, Palette, Paperclip, Send, X } from 'lucide-react'
import { alertDialog } from '@/components/ui/app-dialog'
import { MediaPlayer } from '@/components/media/MediaPlayer'
import { isPdfFile, usePdfViewer } from '@/components/media/usePdfViewer'
import { VoiceNote } from '@/components/crm/VoiceNote'
import { InstagramLogo, TelegramLogo } from '@/components/crm/BrandIcons'
import { TemplatesButton } from '@/components/crm/ChatTemplates'
import { SPLIT_FOOT_MIN_H, SPLIT_HEAD_H } from '@/components/crm/SplitWindow'
import { formatDayTime } from '@/lib/utils/format'
import Lightbox from 'yet-another-react-lightbox'
import Zoom from 'yet-another-react-lightbox/plugins/zoom'
import Counter from 'yet-another-react-lightbox/plugins/counter'
import Download from 'yet-another-react-lightbox/plugins/download'
import 'yet-another-react-lightbox/styles.css'
import 'yet-another-react-lightbox/plugins/counter.css'
import { cn } from '@/lib/utils'

export type ChatChannel = 'instagram' | 'telegram'
/** Suhbatdagi media — R2 da (L24), /api/leads/media orqali */
export type ChatMedia = { kind: 'audio' | 'image' | 'video' | 'file'; key: string; type: string; name?: string | null; size?: number; duration?: number | null; note?: boolean }
export type ChatMsg = { text: string; at: string; from?: 'client' | 'bot' | 'manager'; channel?: ChatChannel; by?: string | null; media?: ChatMedia }

export type ChannelSpec = {
  id: ChatChannel
  /** Mijozning shu tarmoqdagi ismi (bo'lmasa — tarmoq nomi) */
  name?: string | null
  handle?: string | null
  /** "Oçiş" tugmasi havolasi (tarmoqning o'zida) */
  openHref?: string | null
  openTitle?: string
  /** Lid heç qaysi tarmoqda yozişmagan (qönğiroq, ofis, tanişlar): tarmoq logosi örniga oddiy sarlavha */
  plain?: { title: string; sub?: string }
  canWrite: boolean
  /** Yozib bo'lmasa — nega (pastda) */
  cantWriteNote?: React.ReactNode
  /** Yozish maydoni ostidagi izoh */
  hint?: string
  /** Xabarlar ostidagi qo'shimcha qator (masalan, Instagram boti holati) */
  extra?: React.ReactNode
  /**
   * Sayt orqali yozib bo'lmasa (mijoz hali yozmagan) — matn bilan Telegram'ni ochish havolasi: menejer kompaniya
   * akkauntidan "Yuborish"ni bosadi; shundan keyin chat saytga ulanadi va keyingi javoblar shu yerdan boradi
   */
  composeHref?: (text: string) => string
}

const LABEL: Record<ChatChannel, string> = { instagram: 'Instagram', telegram: 'Telegram' }
export const chOf = (m: ChatMsg): ChatChannel => (m.channel === 'telegram' ? 'telegram' : 'instagram')
const mediaUrl = (md: ChatMedia, dl = false) => `/api/leads/media?key=${encodeURIComponent(md.key)}${md.name ? `&name=${encodeURIComponent(md.name)}` : ''}${dl ? '&dl=1' : ''}`

/** Xabardagi ovoz, rasm, video yoki fayl */
function ChatMediaView({ md, ours, onOpenImage, onOpenPdf }: {
  md: ChatMedia; ours: boolean; onOpenImage?: () => void
  /** PDF hujjat — sayt ichidagi ko'ruvchida (belgilash rejimida berilmaydi) */
  onOpenPdf?: (src: string, name: string, downloadUrl: string) => (e: ReactMouseEvent) => void
}) {
  if (md.kind === 'audio') return <div className="mb-1"><VoiceNote src={mediaUrl(md)} duration={md.duration} ours={ours} /></div>
  // Telegram dumaloq video-xabari — dumaloq, bosganda ijro
  if (md.kind === 'video' && md.note) {
    return <video src={mediaUrl(md)} controls playsInline preload="metadata" className="mb-1 w-56 h-56 max-w-full rounded-full object-cover bg-slate-900" />
  }
  if (md.kind === 'video') {
    return (
      <div className="mb-1 -mx-1 w-80 max-w-full rounded-xl overflow-hidden bg-slate-900">
        <MediaPlayer src={mediaUrl(md)} kind="video" />
      </div>
    )
  }
  if (md.kind === 'image') {
    return (
      // Bosilsa — sahifa ichida rasm ko'rgichi (kattalashtirish, varaqlash, yuklab olish), yangi oyna emas (egasi, 2026-11-28)
      <button type="button" onClick={onOpenImage} aria-label={`${md.name || 'Rasm'} — kattalashtirib ko'rish`}
        className="block mb-1 -mx-1 cursor-zoom-in rounded-xl overflow-hidden">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={mediaUrl(md)} alt={md.name || 'Rasm'} loading="lazy" className="max-h-72 max-w-full rounded-xl object-contain bg-slate-100" />
      </button>
    )
  }
  return (
    <a href={mediaUrl(md, true)}
      onClick={onOpenPdf && isPdfFile(md.name, md.type) ? onOpenPdf(mediaUrl(md), md.name || 'PDF', mediaUrl(md, true)) : undefined}
      className={cn('mb-1 flex items-center gap-2 rounded-xl px-2.5 py-2 text-xs font-medium',
      ours ? 'bg-white/10 hover:bg-white/15' : 'bg-slate-50 hover:bg-slate-100 ring-1 ring-slate-200')}>
      <Paperclip className="w-4 h-4 shrink-0" aria-hidden="true" />
      <span className="truncate">{md.name || 'Fayl'}</span>
      {md.size ? <span className="shrink-0 opacity-60 tabular-nums">{(md.size / 1024 / 1024).toFixed(1)} MB</span> : null}
    </a>
  )
}

/** "Dizaynerga yuborish": belgilangan xabarlar buyurtmaning dizayn chatiga ko'chadi (C variant, 2026-12-02) */
export type ForwardTarget = { clientId?: string | null; orderId?: string | null }
type DesignOrder = { id: string; number: string | null; name: string; stage: string | null }
const STAGE_SHORT: Record<string, string> = { reception: 'PDF buyurtma', design: 'Dizayn TB', design_ready: 'Dizayn TY', print: 'Bosma', cutting: 'Bosmadan keyin', ready: 'Tayyor' }
const MEDIA_TAG = /^\[(Rasm|Ovozli xabar|Video|Video xabar|Audio|Fayl[^\]]*)\]\s*/
/**
 * Fayli saytga tushmagan xabar (2026-12-12): Telegram'dan yuklab bo'lmagan ovoz (28-noyabr, ulanishning birinchi kuni),
 * tarix importida yuklanmagan video-xabar, fayl yoki rasm. Oldin oddiy matn «[Ovozli xabar]» bo'lib turardi va menejer
 * pleyer qani deb o'ylardi — endi aniq yoziladi va Telegram'ning o'zida ochish havolasi beriladi.
 */
const MISSING_MEDIA = /^\[(Ovozli xabar|Video xabar|Video|Audio|Rasm|Fayl[^\]]*)\]/
const MISSING_LABEL: Record<string, string> = { 'Ovozli xabar': 'Ovozli xabar', 'Video xabar': 'Video xabar', Video: 'Video', Audio: 'Audio', Rasm: 'Rasm' }
function MissingMedia({ text, ours, href }: { text: string; ours: boolean; href?: string | null }) {
  const m = text.match(MISSING_MEDIA)!
  const kind = m[1].startsWith('Fayl') ? (m[1].length > 5 ? m[1] : 'Fayl') : MISSING_LABEL[m[1]] || m[1]
  const rest = text.slice(m[0].length).trim()
  return (
    <span className="block">
      <span className={cn('flex items-center gap-2 rounded-xl px-2.5 py-2 text-xs', ours ? 'bg-white/10' : 'bg-slate-50 ring-1 ring-slate-200')}>
        <Paperclip className="w-4 h-4 shrink-0 opacity-60" aria-hidden="true" />
        <span className="min-w-0">
          <span className="block font-medium truncate">{kind}</span>
          <span className={cn('block', ours ? 'text-white/70' : 'text-slate-500')}>
            Fayl saytga yuklanmagan{href ? <> — <a href={href} target="_blank" rel="noreferrer" className="underline underline-offset-2">Telegram'da oçiş</a></> : ''}
          </span>
        </span>
      </span>
      {rest && <span className="mt-1 block">{rest}</span>}
    </span>
  )
}

export function ChatPanel({ messages, channels, onSend, onSendFile, onSent, loading, emptyText, forward, compact = false }: {
  /**
   * Fayl yoki rasm yuborish (faqat Telegram). Berilsa — yozish maydoni yonida biriktirish tugmasi chiqadi: fayl avval
   * R2 ga yuklanadi (/api/crm/chats/upload), so'ng shu funksiya `media` bilan chaqiriladi. Xato bo'lsa — matn
   */
  onSendFile?: (ch: ChatChannel, media: ChatMedia, caption: string) => Promise<string | null>
  /** Ixcham sarlavha (chat paneli): mijoz ismi ustidagi sarlavhada bor — bu yerda faqat kanal va @username, bir qator */
  compact?: boolean
  /** Berilsa — sarlavhada "Dizaynerga" tugmasi (mijozning buyurtmalaridan biriga yuboriladi) */
  forward?: ForwardTarget
  messages: ChatMsg[]
  /** Ko'rsatiladigan kanallar (kamida bittasi) */
  channels: ChannelSpec[]
  /** Yuborish — xato bo'lsa matn */
  onSend: (ch: ChatChannel, text: string) => Promise<string | null>
  /** Yuborilgandan keyin (yangilash) */
  onSent?: () => void
  loading?: boolean
  emptyText?: (label: string) => string
}) {
  const [draft, setDraft] = useState('')
  const [sending, setSending] = useState(false)
  const [sendErr, setSendErr] = useState('')
  const [pending, setPending] = useState<ChatMsg[]>([])
  const [uploading, setUploading] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)
  const ids = channels.map((c) => c.id)
  const latest = messages.length ? chOf(messages[messages.length - 1]) : ids[0]
  const [chosen, setChosen] = useState<ChatChannel | null>(null)
  const ch: ChatChannel = chosen && ids.includes(chosen) ? chosen : ids.includes(latest) ? latest : ids[0]
  const spec = channels.find((c) => c.id === ch) ?? channels[0]
  const sent = messages.filter((m) => chOf(m) === ch)
  // Yuborilayotgan xabar (server tasdiqlaguncha) — kelgan ro'yxatda bor bo'lsa — olib taşlanadi
  const msgs = [...sent, ...pending.filter((p) => chOf(p) === ch && !sent.some((m) => m.from === 'manager' && m.text === p.text))]
  const endRef = useRef<HTMLDivElement>(null)
  useEffect(() => { endRef.current?.scrollIntoView({ block: 'end' }) }, [msgs.length, ch])
  // Rasm ko'rgichi: shu kanaldagi barcha rasmlar — o'qlar bilan varaqlanadi
  const images = msgs.filter((m) => m.media?.kind === 'image').map((m) => m.media as ChatMedia)
  const [viewer, setViewer] = useState(-1)
  // Dizaynerga yuborish: tanlash rejimi
  const [picking, setPicking] = useState(false)
  const pdf = usePdfViewer()
  const [picked, setPicked] = useState<Set<ChatMsg>>(new Set())
  const [orders, setOrders] = useState<DesignOrder[] | null>(null)
  const [orderId, setOrderId] = useState('')
  const [forwarding, setForwarding] = useState(false)
  const canForward = Boolean(forward && (forward.clientId || forward.orderId))
  async function startPick() {
    setPicking(true)
    setPicked(new Set())
    if (orders) return
    try {
      const q = new URLSearchParams({ ...(forward?.clientId ? { clientId: forward.clientId } : {}), ...(forward?.orderId ? { orderId: forward.orderId } : {}) })
      const r = await fetch(`/api/design/orders?${q}`, { cache: 'no-store' })
      const j = await r.json().catch(() => ({}))
      const list = (j.orders || []) as DesignOrder[]
      setOrders(list)
      setOrderId((cur) => cur || (forward?.orderId && list.some((o) => o.id === forward.orderId) ? forward.orderId : list[0]?.id) || '')
    } catch {
      setOrders([])
    }
  }
  function togglePick(m: ChatMsg) {
    setPicked((prev) => { const n = new Set(prev); if (n.has(m)) n.delete(m); else n.add(m); return n })
  }
  async function doForward() {
    if (!orderId || !picked.size || forwarding) return
    setForwarding(true)
    try {
      const list = msgs.filter((m) => picked.has(m)).map((m) => ({ text: m.media ? m.text.replace(MEDIA_TAG, '') : m.text, at: m.at, from: m.from || 'client', media: m.media || null }))
      const r = await fetch('/api/design/messages', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ orderId, forward: list }) })
      const j = await r.json().catch(() => ({}))
      if (!r.ok) throw new Error(j?.error || `HTTP ${r.status}`)
      const o = orders?.find((x) => x.id === orderId)
      setPicking(false)
      setPicked(new Set())
      await alertDialog({ title: 'Dizaynerga yuborildi', message: `${list.length} ta xabar ${o?.number || 'buyurtma'} dizayn chatiga ötdi.`, tone: 'success' })
    } catch (e: any) {
      await alertDialog({ title: 'Yuborilmadi', message: e?.message || 'Xato', tone: 'error' })
    } finally {
      setForwarding(false)
    }
  }

  async function send() {
    const text = draft.trim()
    if (!text || sending) return
    if (!spec.canWrite && spec.composeHref) {
      window.open(spec.composeHref(text), '_blank', 'noopener,noreferrer')
      setDraft('')
      return
    }
    setSending(true); setSendErr('')
    const mine: ChatMsg = { text, at: new Date().toISOString(), from: 'manager', channel: ch }
    setPending((p) => [...p, mine])
    setDraft('')
    const err = await onSend(ch, text)
    setSending(false)
    if (err) { setSendErr(err); setPending((p) => p.filter((x) => x !== mine)); setDraft(text); return }
    onSent?.()
  }

  /** Fayl tanlandi: R2 ga yuklaymiz, keyin Telegram'ga yuboramiz. Yozilgan matn — fayl izohi (caption) bo'lib ketadi */
  async function sendFile(file: File) {
    if (!onSendFile || uploading) return
    setSendErr('')
    if (file.size > 20 * 1024 * 1024) { setSendErr('Fayl 20 MB dan katta — Telegram orqali yuborib bölmaydi'); return }
    setUploading(true)
    try {
      const r = await fetch('/api/crm/chats/upload', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: file.name, type: file.type, size: file.size }) })
      const j = await r.json().catch(() => ({}))
      if (!r.ok) throw new Error(j?.error || 'Fayl yuklanmadi')
      const put = await fetch(j.url, { method: 'PUT', body: file, headers: { 'content-type': j.media.type } })
      if (!put.ok) throw new Error(`Fayl yuklanmadi (${put.status})`)
      const caption = draft.trim()
      const err = await onSendFile(ch, j.media as ChatMedia, caption)
      if (err) throw new Error(err)
      setDraft('')
      onSent?.()
    } catch (e: any) {
      setSendErr(e?.message || 'Fayl yuborilmadi')
    } finally {
      setUploading(false)
      if (fileRef.current) fileRef.current.value = ''
    }
  }

  return (
    <aside aria-label={spec.plain ? 'Xabarlar' : `${LABEL[ch]} suhbati`}
      className="lead-chat-in bg-white rounded-2xl shadow-2xl flex flex-col overflow-hidden w-full shrink-0 min-h-[320px]">
      <header className={cn(compact ? 'h-12' : SPLIT_HEAD_H, 'shrink-0 px-3 border-b border-slate-100 flex items-center gap-2')}>
        {/* Kanal tanlovi: bitta bo'lsa — oddiy sarlavha, ikkita bo'lsa — tab */}
        <div role={channels.length > 1 ? 'tablist' : undefined} aria-label="Suhbat kanali" className="flex items-center gap-1 min-w-0 flex-1">
          {channels.map((c) => {
            const on = c.id === ch
            return (
              <button key={c.id} type="button" role={channels.length > 1 ? 'tab' : undefined} aria-selected={channels.length > 1 ? on : undefined}
                onClick={() => setChosen(c.id)} disabled={channels.length === 1}
                className={cn('min-w-0 flex items-center gap-2 rounded-xl px-2 text-left transition-colors', compact ? 'py-1' : 'py-1.5',
                  channels.length > 1 && (on ? 'bg-slate-100' : 'opacity-60 hover:opacity-100 hover:bg-slate-50'))}>
                {c.plain ? null : c.id === 'instagram' ? <InstagramLogo className={cn('shrink-0', compact ? 'w-5 h-5' : 'w-8 h-8')} /> : <TelegramLogo className={cn('shrink-0', compact ? 'w-5 h-5' : 'w-8 h-8')} />}
                {c.plain ? (
                  <span className="min-w-0">
                    <span className="block text-sm font-semibold text-slate-900 truncate">{c.plain.title}</span>
                    {c.plain.sub && <span className="block text-xs text-slate-500 truncate">{c.plain.sub}</span>}
                  </span>
                ) : compact ? (
                  <span className="min-w-0 truncate text-sm font-medium text-slate-800">{c.handle ? `@${c.handle}` : LABEL[c.id]}</span>
                ) : <span className="min-w-0">
                  {/* Tarmoq logodan ma'lum — sarlavhada mijozning o'sha tarmoqdagi ismi (bo'lmasa — tarmoq nomi) */}
                  <span className="block text-sm font-semibold text-slate-900 truncate" title={LABEL[c.id]}>{c.name || LABEL[c.id]}</span>
                  <span className="block text-xs text-slate-500 truncate">{c.handle ? `@${c.handle}` : 'Username kiritilmagan'}</span>
                </span>}
              </button>
            )
          })}
        </div>
        {hasFeature('crm_design') && canForward && !picking && (
          <button type="button" onClick={() => void startPick()} title="Mijoz xabarlarini (ovoz, video, fayl) dizaynerga yuboriş"
            className="h-8 px-2.5 shrink-0 rounded-lg border border-slate-200 text-xs font-medium inline-flex items-center gap-1 text-violet-700 hover:bg-violet-50">
            <Palette className="w-3.5 h-3.5" aria-hidden="true" /> Dizaynerga
          </button>
        )}
        {spec.openHref && (
          <a href={spec.openHref} target="_blank" rel="noreferrer" title={spec.openTitle}
            className={cn('h-8 px-2.5 shrink-0 rounded-lg border border-slate-200 text-xs font-medium inline-flex items-center',
              ch === 'telegram' ? 'text-sky-700 hover:bg-sky-50' : 'text-pink-700 hover:bg-pink-50')}>Oçiş</a>
        )}
      </header>
      <div className="flex-1 min-h-0 overflow-y-auto px-3 py-3 space-y-2 bg-slate-50/70">
        {loading ? (
          <p className="h-full min-h-[200px] flex items-center justify-center text-slate-400"><Loader2 className="w-5 h-5 animate-spin" aria-label="Yuklanmoqda" /></p>
        ) : msgs.length === 0 ? (
          <p className="h-full min-h-[200px] flex items-center justify-center text-center text-sm text-slate-400 px-6">
            {emptyText ? emptyText(LABEL[ch]) : `${LABEL[ch]}'da yozişma yöq`}
          </p>
        ) : msgs.map((m, i) => {
          const ours = m.from === 'bot' || m.from === 'manager'
          const on = picked.has(m)
          return (
            <div key={i} className={cn('flex items-center gap-2', ours ? 'justify-end' : 'justify-start', picking && 'cursor-pointer rounded-xl', picking && on && 'bg-violet-50')}
              onClick={picking ? () => togglePick(m) : undefined} role={picking ? 'checkbox' : undefined} aria-checked={picking ? on : undefined}>
              {picking && (
                <span className={cn('order-first w-5 h-5 shrink-0 rounded-full border-2 flex items-center justify-center', on ? 'bg-violet-600 border-violet-600 text-white' : 'border-slate-300 bg-white')} aria-hidden="true">
                  {on && <Check className="w-3 h-3" />}
                </span>
              )}
              <div className={cn('max-w-[85%] rounded-2xl px-3 py-2 text-sm leading-snug break-words whitespace-pre-wrap',
                ours ? 'bg-[#373435] text-white rounded-br-md' : 'bg-white ring-1 ring-slate-200 text-slate-800 rounded-bl-md')}>
                {m.from === 'bot' && <p className="text-2xs font-medium opacity-70 mb-0.5">Bot</p>}
                {m.from === 'manager' && m.by && <p className="text-2xs font-medium opacity-70 mb-0.5">{m.by}</p>}
                {m.media && <ChatMediaView md={m.media} ours={ours} onOpenImage={() => setViewer(images.indexOf(m.media as ChatMedia))}
                  onOpenPdf={picking ? undefined : pdf.onPdfClick} />}
                {/* Media bor — "[Rasm]", "[Ovozli xabar]" belgisi ortiqcha; izoh (caption) yoki ovoz matni qoladi */}
                {m.media ? m.text.replace(/^\[(Rasm|Ovozli xabar|Video|Video xabar|Audio|Fayl[^\]]*)\]\s*/, '').replace(/^🎤 Ovozli xabar$/, '')
                  : MISSING_MEDIA.test(m.text) ? <MissingMedia text={m.text} ours={ours} href={spec.openHref} />
                  : m.text}
                <p className={cn('mt-1 text-2xs tabular-nums text-right', ours ? 'text-white/60' : 'text-slate-400')}>{formatDayTime(m.at)}</p>
              </div>
            </div>
          )
        })}
        <div ref={endRef} />
      </div>
      {picking && (
        <div className="shrink-0 border-t border-violet-200 bg-violet-50 p-2.5 space-y-2">
          <p className="text-xs text-violet-900">Dizaynerga yuboriladigan xabarlarni belgilang (ovoz, video, fayl, matn) — <b>{picked.size}</b> ta tanlandi</p>
          <div className="flex items-center gap-2">
            {orders === null ? <span className="flex-1 text-xs text-slate-500 inline-flex items-center gap-1.5"><Loader2 className="w-3.5 h-3.5 animate-spin" /> Buyurtmalar…</span>
              : orders.length === 0 ? <span className="flex-1 text-xs text-rose-700">Mijozning faol buyurtmasi yöq — avval buyurtma yozing</span>
              : (
                <select value={orderId} onChange={(e) => setOrderId(e.target.value)} aria-label="Buyurtma"
                  className="flex-1 min-w-0 h-9 rounded-lg border border-slate-200 bg-white px-2 text-sm outline-none focus:border-slate-400">
                  {orders.map((o) => <option key={o.id} value={o.id}>{[o.number, o.name, STAGE_SHORT[o.stage || ''] || ''].filter(Boolean).join(' · ')}</option>)}
                </select>
              )}
            <button type="button" onClick={() => void doForward()} disabled={!picked.size || !orderId || forwarding}
              className="h-9 px-3 shrink-0 rounded-lg bg-violet-700 hover:bg-violet-800 text-white text-sm font-medium inline-flex items-center gap-1.5 disabled:opacity-50">
              {forwarding ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />} Yuboriş
            </button>
            <button type="button" onClick={() => { setPicking(false); setPicked(new Set()) }} aria-label="Bekor qiliş"
              className="h-9 w-9 shrink-0 rounded-lg text-slate-500 hover:bg-white inline-flex items-center justify-center"><X className="w-4 h-4" /></button>
          </div>
        </div>
      )}
      {spec.extra}
      {!spec.canWrite && !spec.composeHref && spec.cantWriteNote && (
        <p className="px-4 py-2.5 border-t border-slate-100 text-xs text-slate-500">{spec.cantWriteNote}</p>
      )}
      {(spec.canWrite || spec.composeHref) && (
        <form className={cn(SPLIT_FOOT_MIN_H, 'shrink-0 border-t border-slate-100 p-2.5')} onSubmit={(e) => { e.preventDefault(); void send() }}>
          {sendErr && <p role="alert" className="px-1 pb-2 text-xs font-medium text-rose-600">{sendErr}</p>}
          <div className="flex items-end gap-2">
            {/* Tayyor javoblar — matn yozish maydoniga qo'yiladi (yuborilmaydi) */}
            <TemplatesButton onPick={(t) => setDraft((d) => (d.trim() ? `${d.trimEnd()}\n${t}` : t))} />
            {onSendFile && spec.canWrite && ch === 'telegram' && (
              <>
                <input ref={fileRef} type="file" className="sr-only" tabIndex={-1} aria-hidden="true"
                  onChange={(e) => { const f = e.target.files?.[0]; if (f) void sendFile(f) }} />
                <button type="button" onClick={() => fileRef.current?.click()} disabled={uploading || sending}
                  aria-label="Fayl yoki rasm yuboriş" title="Fayl yoki rasm yuboriş (20 MB gaça). Yozilgan matn — fayl izohi böladi"
                  className="h-10 w-10 shrink-0 inline-flex items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 disabled:opacity-40">
                  {uploading ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" /> : <Paperclip className="w-4 h-4" aria-hidden="true" />}
                </button>
              </>
            )}
            <textarea value={draft} onChange={(e) => setDraft(e.target.value)} rows={1} placeholder="Xabar yozing…" aria-label="Xabar"
              onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); void send() } }}
              className="flex-1 min-h-10 max-h-32 resize-none rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 outline-none [field-sizing:content]" />
            <button type="submit" disabled={!draft.trim() || sending} aria-label="Yuboriş" title="Yuboriş (Enter)"
              className={cn('h-10 w-10 shrink-0 inline-flex items-center justify-center rounded-lg bg-[#373435] hover:bg-[#4a4748] text-white disabled:opacity-40 transition-colors')}>
              {sending ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" /> : <Send className="w-4 h-4" aria-hidden="true" />}
            </button>
          </div>
          <p className="px-1 pt-1.5 text-2xs text-slate-400">
            {spec.canWrite
              ? `${spec.hint ? `${spec.hint} ` : ''}Enter — yuboriş, Shift+Enter — yangi qator`
              : "Mijoz hali yozmagan: Telegram matn bilan oçiladi — kompaniya akkauntidan «Yuboriş»ni bosing. Keyin suhbat şu yerda körinadi."}
          </p>
        </form>
      )}
      {pdf.viewer}
      <Lightbox open={viewer >= 0} index={Math.max(0, viewer)} close={() => setViewer(-1)}
        slides={images.map((md) => ({ src: mediaUrl(md), alt: md.name || 'Rasm', download: { url: mediaUrl(md, true), filename: md.name || 'rasm.jpg' } }))}
        plugins={[Zoom, Counter, Download]} carousel={{ finite: true }} controller={{ closeOnBackdropClick: true }}
        zoom={{ maxZoomPixelRatio: 4, scrollToZoom: true }} styles={{ container: { backgroundColor: 'rgba(15, 23, 42, 0.92)' } }} />
    </aside>
  )
}
