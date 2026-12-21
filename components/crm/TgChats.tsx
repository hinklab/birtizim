'use client'

// Chat paneli, 2-bosqich (2026-12-12): lidga bog'lanmagan Telegram suhbatlari — «Mijozlar» (bazadagi mijozga mos
// kelganlar; menejer faqat o'z mijozlarini ko'radi) va «Boshqalar» (mos kelmaganlar; faqat admin va rahbar).
// Ro'yxat yengil (/api/crm/chats/tg — faqat oxirgi xabar), suhbat ochilganda xabarlari alohida yuklanadi.

import { useCallback, useEffect, useState } from 'react'
import { ArrowLeft, Check, Link2, Loader2, UserPlus } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { ChatPanel, type ChatMsg } from '@/components/crm/ChatPanel'
import { TelegramLogo } from '@/components/crm/BrandIcons'
import { Modal } from '@/components/ui/modal'
import { SelectMenu } from '@/components/ui/select-menu'
import { ago } from '@/components/crm/LeadsBoard'
import { useChatSignal } from '@/lib/crm/chatLive'
import { cn } from '@/lib/utils'

export type TgItem = {
  chat_id: number; kind: 'client' | 'other'; title: string; handle: string | null; tg_name: string | null
  client: { id: string; code: string | null; name: string } | null
  owner: { id: string; name: string } | null
  last: { text: string; at: string; from: 'client' | 'manager' | 'bot' } | null
  waiting: boolean; updated_at: string
}

/** Lidsiz Telegram suhbatlari — panel ochiq turganda har 30 soniyada yangilanadi */
export function useTgChats(enabled: boolean) {
  const [items, setItems] = useState<TgItem[] | null>(null)
  const [managers, setManagers] = useState<{ id: string; name: string }[]>([])
  const [err, setErr] = useState('')
  const load = useCallback(async () => {
    try {
      const r = await fetch('/api/crm/chats/tg', { cache: 'no-store' })
      const j = await r.json()
      if (!r.ok) throw new Error(j?.error || `HTTP ${r.status}`)
      setItems(j.items as TgItem[]); setManagers(j.managers || []); setErr('')
    } catch (e: any) { setErr(e?.message || 'Suhbatlar yuklanmadi') }
  }, [])
  useEffect(() => {
    if (!enabled) return
    void load()
    // Zaxira so'rov — 2 daqiqada bir (avval 30 s): yangi xabar signali darhol keladi (useChatSignal, 2026-12-14)
    const i = window.setInterval(() => { if (document.visibilityState === 'visible') void load() }, 120_000)
    return () => window.clearInterval(i)
  }, [enabled, load])
  useChatSignal(() => { if (enabled) void load() })
  return { items, managers, err, load }
}

export const tgSearchText = (i: TgItem) => [i.title, i.handle, i.tg_name, i.client?.code, i.last?.text].filter(Boolean).join(' ').toLowerCase().replace(/\s/g, '')

/** Ro'yxat qatori */
export function TgRow({ item: i, active, showOwner, now, onOpen }: { item: TgItem; active: boolean; showOwner: boolean; now: number; onOpen: () => void }) {
  return (
    <li>
      <button type="button" onClick={onOpen} aria-current={active ? 'true' : undefined}
        className={cn('flex w-full gap-3 border-b border-slate-200 px-5 py-3.5 text-left transition-colors', active ? 'bg-slate-100' : 'hover:bg-slate-50')}>
        <span className={cn('mt-2 h-2.5 w-2.5 shrink-0 rounded-full', i.waiting ? 'bg-[#373435]' : 'bg-transparent')} aria-hidden="true" />
        <span className="min-w-0 flex-1">
          <span className="flex items-baseline justify-between gap-2">
            <span className="min-w-0 truncate">
              <span className={cn('text-[length:calc(15*var(--px))] text-slate-900', i.waiting ? 'font-bold' : 'font-semibold')}>{i.title}</span>
              {i.client?.code && <span className="ml-1.5 text-xs tabular-nums text-slate-500">{i.client.code}</span>}
            </span>
            <span className="shrink-0 text-xs tabular-nums text-slate-500">{i.last?.at ? ago(i.last.at, now) : ''}</span>
          </span>
          <span className={cn('mt-0.5 block truncate text-sm', i.waiting ? 'text-slate-900' : 'text-slate-600')}>
            {i.last ? `${i.last.from === 'manager' ? 'Biz: ' : i.last.from === 'bot' ? 'Bot: ' : ''}${i.last.text || '[fayl]'}` : 'Xabar yöq'}
          </span>
          <span className="mt-1 flex items-center gap-1.5 text-xs text-slate-500">
            <TelegramLogo className="w-3.5 h-3.5" />
            <span className="truncate">{i.handle ? `@${i.handle}` : i.tg_name || 'username yöq'}</span>
            {i.waiting && <span className="sr-only">, javob kutyapti</span>}
            {/* Menejerga: biriktirilmagan mijoz — jamoaning umumiy suhbati (hamma menejer ko'radi) */}
            {!showOwner && i.kind === 'client' && !i.owner && <span className="ml-auto shrink-0 rounded-md bg-slate-100 px-1.5 py-0.5 font-medium text-slate-600">Umumiy</span>}
            {showOwner && i.kind === 'client' && (
              <span className={cn('ml-auto shrink-0 rounded-md px-1.5 py-0.5 font-medium', i.owner ? 'bg-slate-100 text-slate-700' : 'bg-amber-100 text-amber-800')}>
                {i.owner?.name || 'Umumiy'}
              </span>
            )}
          </span>
        </span>
      </button>
    </li>
  )
}

type Full = TgItem & { bc_id: string | null; messages: ChatMsg[]; lead_id: string | null }

/** Ochilgan suhbat: sarlavha (orqaga, kim, amallar) + yozishma (Telegram, kompaniya akkaunti nomidan) */
export function TgChatView({ item, canManage, managers = [], onBack, onChanged, onLead, onNoReply }: {
  /** Berilsa — «Javob shart emas» tugmasi */
  onNoReply?: () => void
  item: TgItem
  /** Mas'ul tanlovi uchun menejerlar (admin va rahbarda) */
  managers?: { id: string; name: string }[]
  /** Admin va rahbar: mijozga bog'lash, lid qilish */
  canManage: boolean
  onBack: () => void
  /** Ro'yxatni yangilash (xabar yuborildi, mijozga bog'landi) */
  onChanged: () => void
  /** Lid yaratildi — «Lidlar» bo'limida shu suhbatni ochish */
  onLead: (leadId: string) => void
}) {
  const [chat, setChat] = useState<Full | null>(null)
  const [err, setErr] = useState('')
  const [linking, setLinking] = useState(false)
  const [busy, setBusy] = useState(false)
  const load = useCallback(async () => {
    try {
      const r = await fetch(`/api/crm/chats/tg?chat=${item.chat_id}`, { cache: 'no-store' })
      const j = await r.json()
      if (!r.ok) throw new Error(j?.error || `HTTP ${r.status}`)
      setChat(j.chat as Full); setErr('')
    } catch (e: any) { setErr(e?.message || 'Suhbat yuklanmadi') }
  }, [item.chat_id])
  useEffect(() => {
    void load()
    // Zaxira so'rov — daqiqada bir (avval 15 s): yangi xabar signali darhol keladi (useChatSignal, 2026-12-14)
    const i = window.setInterval(() => { if (document.visibilityState === 'visible') void load() }, 60_000)
    return () => window.clearInterval(i)
  }, [load])
  useChatSignal(() => void load())

  const cur = chat || item
  async function assign(managerId: string) {
    setBusy(true); setErr('')
    try {
      const r = await fetch('/api/crm/chats/tg', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ chat: item.chat_id, action: 'assign_client', managerId: managerId || null }) })
      const j = await r.json().catch(() => ({}))
      if (!r.ok) throw new Error(j?.error || 'Saqlanmadi')
      await load(); onChanged()
    } catch (e: any) { setErr(e.message) } finally { setBusy(false) }
  }
  async function makeLead() {
    if (!cur.handle || busy) return
    setBusy(true); setErr('')
    try {
      const r = await fetch('/api/leads', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'create', telegram: cur.handle, source: 'Telegram' }) })
      const j = await r.json().catch(() => ({}))
      if (!r.ok) throw new Error(j?.error || 'Lid yaratilmadi')
      onChanged()
      onLead(String(j.id))
    } catch (e: any) { setErr(e.message) } finally { setBusy(false) }
  }

  return (
    <>
      <div className="flex h-16 shrink-0 items-center gap-2 border-b border-slate-200 px-3">
        <button type="button" onClick={onBack} aria-label="Suhbatlar röyxatiga qaytiş"
          className="h-10 w-10 shrink-0 rounded-lg inline-flex items-center justify-center text-slate-700 hover:bg-slate-100">
          <ArrowLeft className="w-5 h-5" aria-hidden="true" />
        </button>
        <div className="min-w-0 flex-1 px-1">
          <p className="truncate text-lg font-bold tracking-tight text-slate-900">{cur.title}</p>
          <p className="truncate text-sm text-slate-500">
            {cur.kind === 'client'
              ? [cur.client?.code, cur.owner?.name || 'umumiy — hamma menejerga körinadi'].filter(Boolean).join(' · ')
              : 'Bazadagi mijozga boğlanmagan'}
          </p>
        </div>
        {onNoReply && (
          <button type="button" onClick={onNoReply} title="Javob şart emas — suhbat «javob kutmoqda»dan çiqadi. Mijoz yana yozsa, qaytadi" aria-label="Javob şart emas"
            className="h-10 w-10 shrink-0 rounded-lg border border-slate-200 inline-flex items-center justify-center text-slate-600 hover:bg-slate-50 hover:text-emerald-700">
            <Check className="w-4 h-4" aria-hidden="true" />
          </button>
        )}
        {/* Mijozning mas'ul menejeri: suhbat o'sha menejerga ko'rinadi (admin va rahbar belgilaydi) */}
        {canManage && cur.kind === 'client' && managers.length > 0 && (
          <SelectMenu value={cur.owner?.id || ''} onChange={(v) => void assign(v)} ariaLabel="Mas'ul menejer" className="min-w-[11rem] shrink-0"
            options={[{ value: '', label: 'Umumiy (hammaga)' }, ...managers.map((m) => ({ value: m.id, label: m.name })),
              ...(cur.owner && !managers.some((m) => m.id === cur.owner!.id) ? [{ value: cur.owner.id, label: cur.owner.name }] : [])]} />
        )}
        {canManage && cur.kind === 'other' && (
          <>
            <button type="button" onClick={() => setLinking(true)} title="Bu suhbat bazadagi qaysi mijozniki ekanini körsatiş"
              className="h-10 shrink-0 rounded-lg border border-slate-200 px-3 text-sm font-semibold text-slate-800 inline-flex items-center gap-2 hover:bg-slate-50">
              <Link2 className="w-4 h-4" aria-hidden="true" />Mijozga boğlaş
            </button>
            <button type="button" onClick={() => void makeLead()} disabled={!cur.handle || busy}
              title={cur.handle ? 'Yangi mijoz: şu suhbatdan lid oçiladi va menejerga biriktiriladi' : "Username yöq — lidni Lidlar sahifasida telefon bilan qöşing"}
              className="h-10 shrink-0 rounded-lg bg-[#373435] px-3 text-sm font-semibold text-white inline-flex items-center gap-2 hover:bg-black disabled:opacity-40">
              {busy ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" /> : <UserPlus className="w-4 h-4" aria-hidden="true" />}Lid qiliş
            </button>
          </>
        )}
      </div>
      {err && <p role="alert" className="shrink-0 border-b border-rose-200 bg-rose-50 px-4 py-2 text-sm text-rose-800">{err}</p>}
      <div className="min-h-0 flex-1 flex [&>aside]:h-full [&>aside]:w-full [&>aside]:max-h-none [&>aside]:min-h-0 [&>aside]:rounded-none [&>aside]:shadow-none [&>aside]:animate-none">
        <ChatPanel compact loading={!chat && !err} messages={chat?.messages || []}
          channels={[{
            id: 'telegram', name: cur.tg_name, handle: cur.handle, openHref: cur.handle ? `https://t.me/${cur.handle}` : null,
            canWrite: Boolean(chat?.bc_id),
            cantWriteNote: "Bu suhbatga saytdan yozib bölmaydi: Telegram Business ulanişi topilmadi.",
            hint: "Kompaniya akkaunti nomidan Telegram'da boradi.",
          }]}
          onSend={async (_ch, text) => {
            const r = await fetch('/api/crm/chats/tg', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ chat: item.chat_id, text }) })
            const j = await r.json().catch(() => ({}))
            return r.ok ? null : (j?.error || 'Yuborilmadi')
          }}
          onSendFile={async (_ch, media, caption) => {
            const r = await fetch('/api/crm/chats/tg', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ chat: item.chat_id, text: caption, media }) })
            const j = await r.json().catch(() => ({}))
            return r.ok ? null : (j?.error || 'Yuborilmadi')
          }}
          onSent={() => { void load(); onChanged() }}
          emptyText={() => 'Bu suhbatda xabar yöq'} />
      </div>
      {linking && <LinkClientDialog item={cur} onClose={() => setLinking(false)} onLinked={() => { setLinking(false); void load(); onChanged() }} />}
    </>
  )
}

type Hit = { id: string; client_code: string | null; first_name: string | null; last_name: string | null; company_name: string | null; phone_primary: string | null; telegram_username: string | null }
const cleanQ = (s: string) => s.replace(/[,()%*\\]/g, ' ').trim().slice(0, 60)
const hitName = (c: Hit) => c.company_name || [c.first_name, c.last_name].filter(Boolean).join(' ') || 'Mijoz'

/** Suhbatni bazadagi mijozga bog'lash: mijoz kartasiga shu suhbatning Telegram username'i yoziladi */
function LinkClientDialog({ item, onClose, onLinked }: { item: TgItem; onClose: () => void; onLinked: () => void }) {
  const [q, setQ] = useState('')
  const [hits, setHits] = useState<Hit[]>([])
  const [busy, setBusy] = useState<string | null>(null)
  const [err, setErr] = useState('')
  useEffect(() => {
    const s = cleanQ(q).replace(/^@/, '')
    if (s.length < 2) { setHits([]); return }
    let alive = true
    const t = setTimeout(async () => {
      const d = s.replace(/\D/g, '')
      const or = d.length >= 4 && d.length === s.replace(/[\s+\-]/g, '').length
        ? `phone_primary.ilike.%${d.split('').join('%')}%,phone_secondary.ilike.%${d.split('').join('%')}%`
        : ['first_name', 'last_name', 'company_name', 'client_code', 'telegram_username'].map((c) => `${c}.ilike.%${s}%`).join(',')
      const { data, error } = await createClient().from('clients')
        .select('id, client_code, first_name, last_name, company_name, phone_primary, telegram_username').or(or).order('client_code').limit(15)
      if (!alive) return
      if (error) { setErr(error.message); setHits([]) } else { setErr(''); setHits((data || []) as Hit[]) }
    }, 250)
    return () => { alive = false; clearTimeout(t) }
  }, [q])

  async function link(c: Hit) {
    setBusy(c.id); setErr('')
    const r = await fetch('/api/crm/chats/tg', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ chat: item.chat_id, action: 'link_client', clientId: c.id }) })
    const j = await r.json().catch(() => ({}))
    setBusy(null)
    if (!r.ok) { setErr(j?.error || 'Boğlanmadi'); return }
    onLinked()
  }

  return (
    <Modal isOpen onClose={onClose} className="z-[110]" contentClassName="max-w-lg bg-white flex flex-col max-h-[80dvh] overflow-hidden">
      <div className="px-6 pt-5 pb-3">
        <h2 className="text-lg font-semibold tracking-tight text-slate-900">Mijozga boğlaş</h2>
        <p className="mt-1 text-sm text-slate-600">{item.title}{item.handle ? ` (@${item.handle})` : ''} — bazadagi qaysi mijoz? Mijoz kartasiga şu Telegram yoziladi, suhbat «Mijozlar» bölimiga ötadi.</p>
        <input value={q} onChange={(e) => setQ(e.target.value)} autoFocus placeholder="Ism, ID, telefon yoki Telegram" aria-label="Mijozni qidiriş"
          className="mt-4 h-11 w-full rounded-lg border border-slate-200 bg-white px-3 text-[length:calc(15*var(--px))] text-slate-900 placeholder:text-slate-400 outline-none" />
        {err && <p role="alert" className="mt-2 text-sm text-rose-700">{err}</p>}
      </div>
      <ul className="min-h-0 flex-1 overflow-y-auto border-t border-slate-100">
        {hits.map((c) => (
          <li key={c.id}>
            <button type="button" disabled={busy !== null} onClick={() => void link(c)}
              className="flex w-full items-center justify-between gap-3 border-b border-slate-100 px-6 py-3 text-left hover:bg-slate-50 disabled:opacity-50">
              <span className="min-w-0">
                <span className="block truncate text-[length:calc(15*var(--px))] font-semibold text-slate-900">{hitName(c)}</span>
                <span className="block truncate text-xs tabular-nums text-slate-500">{[c.client_code, c.phone_primary, c.telegram_username ? `@${String(c.telegram_username).replace(/^@/, '')}` : null].filter(Boolean).join(' · ')}</span>
              </span>
              {busy === c.id && <Loader2 className="w-4 h-4 shrink-0 animate-spin text-slate-400" aria-hidden="true" />}
            </button>
          </li>
        ))}
        {q.trim().length >= 2 && hits.length === 0 && !err && <li className="px-6 py-6 text-sm text-slate-500">Mos mijoz topilmadi.</li>}
        {q.trim().length < 2 && <li className="px-6 py-6 text-sm text-slate-500">Kamida 2 ta belgi yozing.</li>}
      </ul>
    </Modal>
  )
}
