'use client'

// Chap menyudagi qöng'iroqça — bildirişnomalar tarixi (2026-11-26).
// Ekrandagi bildirişnoma 3 soniyada yo'qolardi va qaytib topib bo'lmasdi. Endi oxirgi 7 kundagilari şu yerda;
// belgi — oxirgi oçilgandan beri kelganlar soni. Admin hisoblariga bildirişnoma yozilmaydi — ularda körinmaydi.

import { useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useRouter } from 'next/navigation'
import { Bell, Loader2, X } from 'lucide-react'
import { cn } from '@/lib/utils'

type Note = { id: string; order_id: string | null; kind: string; track: string | null; title: string; body: string | null; urgency: string; created_at: string }
const SEEN_KEY = 'pf-bell-seen'

const when = (iso: string) => {
  const m = Math.round((Date.now() - new Date(iso).getTime()) / 60_000)
  if (m < 1) return 'hozirgina'
  if (m < 60) return `${m} daq. oldin`
  const h = Math.round(m / 60)
  if (h < 24) return `${h} soat oldin`
  return new Date(iso).toLocaleString('ru-RU', { timeZone: 'Asia/Tashkent', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })
}

export function NotificationBell({ expanded = true }: { expanded?: boolean }) {
  const [open, setOpen] = useState(false)
  const [notes, setNotes] = useState<Note[] | null>(null)
  const [unseen, setUnseen] = useState(0)
  const [failed, setFailed] = useState(false)
  const [mounted, setMounted] = useState(false)
  const router = useRouter()
  const btnRef = useRef<HTMLButtonElement>(null)
  const panelRef = useRef<HTMLDivElement>(null)

  const load = useCallback(async () => {
    try {
      const r = await fetch('/api/user-notifications?history=1', { cache: 'no-store' })
      if (!r.ok) throw new Error(String(r.status))
      const j = await r.json()
      const list = (j.notifications || []) as Note[]
      setNotes(list)
      setFailed(false)
      const seen = Number(localStorage.getItem(SEEN_KEY) || 0)
      setUnseen(list.filter((n) => new Date(n.created_at).getTime() > seen).length)
    } catch {
      // Eski ro'yxat qoladi; bo'sh bo'lsa — "yo'q" emas, "yuklanmadi" deyiladi (HOLAT.md I2)
      setFailed(true)
      setNotes((prev) => prev ?? [])
    }
  }, [])

  useEffect(() => {
    setMounted(true)
    void load()
    const onNew = (e: Event) => setUnseen((u) => u + (Number((e as CustomEvent).detail?.count) || 1))
    window.addEventListener('pf-notify', onNew)
    return () => window.removeEventListener('pf-notify', onNew)
  }, [load])

  useEffect(() => {
    if (!open) return
    void load()
    localStorage.setItem(SEEN_KEY, String(Date.now()))
    setUnseen(0)
    const down = (e: MouseEvent) => {
      const t = e.target as Node
      if (!panelRef.current?.contains(t) && !btnRef.current?.contains(t)) setOpen(false)
    }
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('mousedown', down)
    document.addEventListener('keydown', esc)
    return () => { document.removeEventListener('mousedown', down); document.removeEventListener('keydown', esc) }
  }, [open, load])

  function go(n: Note) {
    setOpen(false)
    // Dizayn so'rovi (buyurtmasiz) — track: 'dreq:<id>'
    if (n.kind === 'design_request') { router.push(n.track?.startsWith('dreq:') ? `/design/${n.track.slice(5)}` : '/design'); return }
    if (n.kind === 'lead') { router.push(n.track?.startsWith('lead:') ? `/leads?lead=${n.track.slice(5)}` : '/leads'); return }
    if (n.order_id) router.push(n.track === 'design' ? `/orders/${n.order_id}/design` : `/dashboard?highlight=${n.order_id}`)
  }

  const rect = btnRef.current?.getBoundingClientRect()
  return (
    <>
      <button ref={btnRef} type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-haspopup="dialog"
        title={!expanded ? 'Bildirişnomalar' : undefined} aria-label={`Bildirişnomalar${unseen ? `, ${unseen} ta yangi` : ''}`}
        className={cn('relative w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-slate-400 hover:bg-slate-800 hover:text-white transition-colors', !expanded && 'justify-center px-0')}>
        <span className="relative">
          <Bell className="w-5 h-5" aria-hidden="true" />
          {unseen > 0 && (
            <span className="absolute -top-1.5 -right-2 min-w-[18px] h-[18px] px-1 rounded-full bg-rose-500 text-white text-2xs font-bold leading-[18px] text-center tabular-nums">{unseen > 99 ? '99+' : unseen}</span>
          )}
        </span>
        {expanded && <span className="text-sm font-medium">Bildirişnomalar</span>}
      </button>
      {open && mounted && createPortal(
        <div ref={panelRef} role="dialog" aria-label="Bildirişnomalar"
          style={{ left: (rect?.right ?? 240) + 8, bottom: Math.max(12, window.innerHeight - (rect?.bottom ?? 0)) }}
          className="fixed z-[200] w-[min(380px,calc(100vw-24px))] max-h-[70vh] flex flex-col rounded-2xl border border-slate-200 bg-white shadow-2xl overflow-hidden max-sm:left-3">
          <div className="flex items-center justify-between px-4 py-3 border-b border-slate-100">
            <p className="text-sm font-semibold text-slate-900">Bildirişnomalar</p>
            <button type="button" onClick={() => setOpen(false)} aria-label="Yopiş" className="p-1 rounded-md text-slate-400 hover:text-slate-700"><X className="w-4 h-4" /></button>
          </div>
          <div className="flex-1 overflow-y-auto overscroll-contain">
            {notes === null ? (
              <div className="py-8 flex justify-center text-slate-400"><Loader2 className="w-5 h-5 animate-spin" aria-label="Yuklanmoqda" /></div>
            ) : notes.length === 0 && failed ? (
              <div className="px-4 py-8 text-center text-sm text-rose-700" role="alert">
                Bildirişnomalar yuklanmadi.{' '}
                <button type="button" onClick={() => void load()} className="font-semibold underline underline-offset-2">Qayta uriniş</button>
              </div>
            ) : notes.length === 0 ? (
              <p className="px-4 py-8 text-center text-sm text-slate-500">Oxirgi 7 kunda bildirişnoma yöq</p>
            ) : (
              <ul className="divide-y divide-slate-100">
                {notes.map((n) => (
                  <li key={n.id}>
                    <button type="button" onClick={() => go(n)} className="w-full text-left px-4 py-3 hover:bg-slate-50 flex gap-3">
                      <span className={cn('mt-1.5 w-2 h-2 shrink-0 rounded-full', n.urgency === 'urgent' ? 'bg-rose-500' : n.urgency === 'success' ? 'bg-emerald-500' : 'bg-sky-500')} aria-hidden="true" />
                      <span className="min-w-0 flex-1">
                        <span className="block text-sm font-medium text-slate-900">{n.title}</span>
                        {n.body && <span className="block text-sm text-slate-600 line-clamp-2 whitespace-pre-line">{n.body}</span>}
                        <span className="block mt-0.5 text-xs text-slate-400">{when(n.created_at)}</span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>,
        document.body,
      )}
    </>
  )
}
