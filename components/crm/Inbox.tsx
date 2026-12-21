'use client'

// Yozişmalar — barça lidlar bilan suhbatlar bitta röyxatda. Çapda suhbatlar (oxirgi xabar vaqti böyiça),
// öngda tanlangan lid yozişmasi (lid oynasidagi bilan aynan bir xil panel — LeadChat).
// Asosiy savol: "kim javob kutyapti?" — oxirgi xabari mijozdan bölgan suhbatlar alohida sanaladi va belgilanadi.
// Telefonda: avval röyxat, suhbat tanlangaç — yozişma (orqaga tugmasi bilan).

import { useCallback, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { ArrowLeft, Check, Copy, Phone, Search, X } from 'lucide-react'
import { m as motion } from 'motion/react'
import { ENTER_T, EXIT_T } from '@/components/crm/SplitWindow'
import { SelectMenu } from '@/components/ui/select-menu'
import { chatChannel, chatLastAt, chatWaits, isChat, lastChatMsg } from '@/lib/crm/chatList'
import { formatPhone } from '@/lib/utils/format'
import { TgChatView, TgRow, tgSearchText, useTgChats, type TgItem } from '@/components/crm/TgChats'
import { InstagramLogo, TelegramLogo } from '@/components/crm/BrandIcons'
import { LeadChat, ago, leadName, leadTitle, type Lead } from '@/components/crm/LeadsBoard'
import { LoadError } from '@/components/ui/load-error'
import { applyStageConfig, stageLabelOfLead } from '@/lib/crm/stages'
import { cn } from '@/lib/utils'
import { useLiveReload } from '@/lib/hooks/useLiveReload'
import { SAVE_KEY, CHAT_OPEN_EVENT } from '@/lib/crm/chatDock'

type Msg = { text: string; at: string; from?: 'client' | 'bot' | 'manager'; channel?: 'telegram' | 'instagram' }

// Qoidalar (nima suhbat, kim javob kutyapti) — lib/crm/chatList.ts: tugmadagi son ham shulardan hisoblanadi
const lastMsg = (l: Lead) => lastChatMsg(l) as Msg | null
const lastAt = (l: Lead) => chatLastAt(l)

/** Panel holati (qidiruv, filtrlar, ochiq suhbat) — panel yopib ochilganda saqlanadi (shu brauzer oynasi davomida) */
type Section = 'leads' | 'clients' | 'other'
type Saved = { q: string; onlyWaiting: boolean; manager: string; channel: string; openId: string | null; section: Section; tgId: number | null }
export { SAVE_KEY, CHAT_OPEN_EVENT } from '@/lib/crm/chatDock'
/** Bildirişnoma bosilganda chat paneli shu hodisa bilan ochiladi: detail { leadId } yoki { tgId }; panel `handled = true` qo'yadi */
function loadSaved(): Partial<Saved> {
  try { return JSON.parse(sessionStorage.getItem(SAVE_KEY) || '{}') } catch { return {} }
}
/** Suhbat yopilish harakati (ms) — SplitWindow EXIT_T bilan bir xil */
const BACK_MS = 170

/**
 * `dock` — o'ng pastdagi chat tugmasidan ochiladigan yon panel ichida (components/crm/ChatDock.tsx): bitta ustun,
 * ro'yxat → suhbat (suhbat o'ngdan siljib kiradi, orqaga tugmasi bilan qaytadi). Menejerga — faqat o'ziga biriktirilgan
 * suhbatlar; admin va call center rahbariga — hammasi, kim yozishayotgani bilan.
 */
export function Inbox({ dock = false, onClose }: { dock?: boolean; onClose?: () => void }) {
  const [me, setMe] = useState<{ id: string | null; all: boolean } | null>(null)
  const [leads, setLeads] = useState<Lead[] | null>(null)
  // «Javob shart emas» belgilari (lid id → vaqt) — /api/crm/chats; jadval bazaga qo'yilmagan bo'lsa readsReady false
  const [reads, setReads] = useState<Record<string, string>>({})
  const [readsReady, setReadsReady] = useState(false)
  const waits = useCallback((l: Lead) => chatWaits(l, reads[l.id]), [reads])
  const [err, setErr] = useState('')
  const saved = useMemo(() => (dock ? loadSaved() : {}), [dock])
  const [openId, setOpenId] = useState<string | null>(saved.openId ?? null)
  const [q, setQ] = useState(saved.q ?? '')
  const [onlyWaiting, setOnlyWaiting] = useState(saved.onlyWaiting ?? false)
  // Filtrlar: menejer ('' — hammasi, 'none' — biriktirilmagan; faqat admin va rahbarda) va kanal
  const [manager, setManager] = useState(saved.manager ?? '')
  const [channel, setChannel] = useState(saved.channel ?? '')
  // Bo'limlar (faqat panelda): Lidlar — lid suhbatlari; Mijozlar — bazadagi mijozga mos Telegram suhbatlari;
  // Boshqalar — hech kimga mos kelmaganlari (admin va rahbar)
  const [section, setSection] = useState<Section>(saved.section ?? 'leads')
  const [tgId, setTgId] = useState<number | null>(saved.tgId ?? null)
  const tg = useTgChats(dock)
  useEffect(() => {
    if (!dock) return
    try { sessionStorage.setItem(SAVE_KEY, JSON.stringify({ q, onlyWaiting, manager, channel, openId, section, tgId } satisfies Saved)) } catch { /* saqlanmasa ham ishlaydi */ }
  }, [dock, q, onlyWaiting, manager, channel, openId, section, tgId])
  // Suhbatdan ro'yxatga qaytish: avval o'ngga siljib ketadi, keyin yopiladi
  const [backing, setBacking] = useState(false)
  const back = useCallback(() => {
    if (!dock || window.matchMedia('(prefers-reduced-motion: reduce)').matches) { setOpenId(null); setTgId(null); return }
    setBacking(true)
    window.setTimeout(() => { setOpenId(null); setTgId(null); setBacking(false) }, BACK_MS)
  }, [dock])
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => { const i = setInterval(() => setNow(Date.now()), 60_000); return () => clearInterval(i) }, [])

  const load = useCallback(async () => {
    try {
      const [r, c] = await Promise.all([
        fetch('/api/leads', { cache: 'no-store' }),
        fetch('/api/crm/chats', { cache: 'no-store' }).then((x) => (x.ok ? x.json() : null)).catch(() => null),
      ])
      const j = await r.json()
      if (!r.ok) throw new Error(j?.error || `HTTP ${r.status}`)
      applyStageConfig(j.stages)
      if (c) { setReads(c.reads || {}); setReadsReady(Boolean(c.readsReady)) }
      setLeads(j.leads as Lead[])
      setMe(j.me || null)
      setErr('')
    } catch (e: any) {
      setErr(e?.message || 'Yozişmalar yuklanmadi')
    }
  }, [])
  useEffect(() => { void load() }, [load])
  // Yangi xabarlar: lidlarda özgariş bölganda (Realtime) — darhol; zaxira — har 90 soniyada. Avval har 20 soniyada
  // butun röyxat so'ralardi (2026-12-14, tezlik 5-bosqiç)
  useLiveReload(load, { tables: ['leads'], fallbackMs: 90_000, channel: dock ? 'crm_inbox_dock' : 'crm_inbox' })

  // Suhbat — kamida bitta xabari bor lid; eng yangi xabar tepada
  // Panelda menejer faqat o'ziga biriktirilgan suhbatlarni ko'radi (biriktirilmaganlari — admin va rahbarda)
  const chats = useMemo(() => (leads || [])
    .filter((l) => isChat(l) && (!dock || !me || me.all || (l as any).assigned_to === me.id))
    .sort((a, b) => lastAt(b).localeCompare(lastAt(a))), [leads, dock, me])
  // Menejer va kanal filtri sonlarga ham ta'sir qiladi («Javob kutmoqda N» — tanlangan menejerniki)
  const scoped = useMemo(() => chats.filter((l) => {
    const a = (l as any).assigned_to as string | null
    return (!manager || (manager === 'none' ? !a : a === manager)) && (!channel || chatChannel(l) === channel)
  }), [chats, manager, channel])
  const waitingCount = useMemo(() => scoped.filter(waits).length, [scoped, waits])
  const managers = useMemo(() => {
    const m = new Map<string, string>()
    for (const l of chats) if (l.assignee?.full_name && (l as any).assigned_to) m.set((l as any).assigned_to, l.assignee.full_name)
    return Array.from(m, ([value, label]) => ({ value, label })).sort((a, b) => a.label.localeCompare(b.label))
  }, [chats])
  const shown = useMemo(() => {
    const s = q.trim().toLowerCase().replace(/\s/g, '')
    return scoped.filter((l) => (!onlyWaiting || waits(l))
      && (!s || [leadName(l), l.phone, l.instagram, l.telegram, l.contact_raw, lastMsg(l)?.text].some((x) => (x || '').toLowerCase().replace(/\s/g, '').includes(s))))
  }, [scoped, q, onlyWaiting, waits])
  const open = useMemo(() => (section === 'leads' ? (leads || []).find((l) => l.id === openId) || null : null), [leads, openId, section])
  // Lidsiz Telegram suhbatlari: bo'lim, menejer (mas'ul), qidiruv va «javob kutmoqda» bo'yicha
  const tgAll = tg.items || []
  const tgOf = useCallback((k: 'client' | 'other') => tgAll.filter((i) => i.kind === k), [tgAll])
  const tgScoped = useMemo(() => (section === 'leads' ? [] : tgOf(section === 'clients' ? 'client' : 'other')
    .filter((i) => !manager || section !== 'clients' || (manager === 'none' ? !i.owner : i.owner?.id === manager))), [section, tgOf, manager])
  const tgShown = useMemo(() => {
    const t = q.trim().toLowerCase().replace(/\s/g, '')
    return tgScoped.filter((i) => (!onlyWaiting || i.waiting) && (!t || tgSearchText(i).includes(t)))
  }, [tgScoped, q, onlyWaiting])
  const tgOpen: TgItem | null = useMemo(() => (section !== 'leads' && tgId !== null ? tgAll.find((i) => i.chat_id === tgId) || null : null), [section, tgId, tgAll])
  const tgManagers = useMemo(() => {
    const m = new Map<string, string>()
    for (const i of tgOf('client')) if (i.owner) m.set(i.owner.id, i.owner.name)
    return Array.from(m, ([value, label]) => ({ value, label })).sort((a, b) => a.label.localeCompare(b.label))
  }, [tgOf])
  const inLeads = section === 'leads'
  const listCount = inLeads ? scoped.length : tgScoped.length
  const listWaiting = inLeads ? waitingCount : tgScoped.filter((i) => i.waiting).length
  const anyOpen = Boolean(open || tgOpen)
  // Esc: suhbat ichida — avval ro'yxatga qaytadi (panelni yopmaydi). Rasm ko'rgichi yoki boshqa ichki oyna ochiq bo'lsa — tegilmaydi
  useEffect(() => {
    if (!dock || !anyOpen) return
    const onKey = (e: KeyboardEvent) => {
      // Ichki oyna (rasm ko'rgichi, PDF, tasdiq oynasi) ochiq bo'lsa — Esc o'shaniki
      if (e.key !== 'Escape' || e.defaultPrevented || document.querySelector('.yarl__root') || document.querySelectorAll('[role="dialog"][aria-modal="true"]').length > 1) return
      e.preventDefault(); e.stopPropagation()
      back()
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [dock, anyOpen, back])

  return (
    <div className={cn('flex min-h-0', dock ? 'relative h-full w-full overflow-hidden' : 'h-[calc(100dvh-4rem)] lg:h-dvh')}>
      {/* Suhbatlar röyxati */}
      <section aria-label="Suhbatlar" className={cn('flex min-h-0 w-full flex-col bg-white', dock ? '' : 'border-r border-slate-200 lg:w-[calc(380*var(--px))] lg:shrink-0', !dock && open && 'max-lg:hidden')}>
        <div className={cn('px-5 pb-3', dock ? 'pt-5' : 'pt-6')}>
          <div className="flex items-center justify-between gap-4">
            <h1 className={cn('font-bold tracking-tight text-slate-900', dock ? 'text-xl' : 'text-3xl')}>Yozişmalar</h1>
            {dock && onClose && (
              <button type="button" onClick={onClose} aria-label="Yopiş"
                className="h-10 w-10 shrink-0 rounded-lg inline-flex items-center justify-center text-slate-500 hover:text-slate-900 hover:bg-slate-100 transition-colors">
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            )}
          </div>
          <p className="mt-1 text-[length:calc(15*var(--px))] text-slate-600">
            {(inLeads ? leads === null : tg.items === null) ? 'Yuklanmoqda…' : listWaiting > 0
              ? <span className="font-semibold text-slate-900">{listWaiting} ta suhbat javob kutyapti{inLeads ? '' : ' (sönggi 7 kun)'}</span>
              : listCount ? 'Hamma suhbatlarga javob berilgan' : 'Hali suhbat yöq'}
          </p>
          {dock && (
            <div role="tablist" aria-label="Bölimlar" className="mt-3 flex gap-1 border-b border-slate-200">
              {([
                { id: 'leads' as Section, label: 'Lidlar', n: chats.filter(waits).length },
                { id: 'clients' as Section, label: 'Mijozlar', n: tgOf('client').filter((i) => i.waiting).length },
                ...(me?.all ? [{ id: 'other' as Section, label: 'Boşqalar', n: tgOf('other').filter((i) => i.waiting).length }] : []),
              ]).map((t) => (
                <button key={t.id} type="button" role="tab" aria-selected={section === t.id} onClick={() => { setSection(t.id); setManager(''); setChannel('') }}
                  title={t.id === 'leads' ? 'Lidlar bilan suhbatlar' : t.id === 'clients' ? 'Bazadagi mijozlar bilan Telegram suhbatlari' : 'Bazadagi mijozga mos kelmagan Telegram suhbatlari'}
                  className={cn('-mb-px h-10 border-b-2 px-3 text-sm font-semibold transition-colors', section === t.id ? 'border-[#373435] text-slate-900' : 'border-transparent text-slate-500 hover:text-slate-900')}>
                  {t.label}
                  {t.n > 0 && <span className="ml-1.5 rounded-full bg-rose-600 px-1.5 py-px text-xs font-bold tabular-nums text-white">{t.n}</span>}
                </button>
              ))}
            </div>
          )}
          <label className="relative mt-4 block">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" aria-hidden="true" />
            <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Ism, telefon, username yoki xabar" aria-label="Suhbatni qidiriş"
              className="h-11 w-full rounded-lg border border-slate-200 bg-white pl-9 pr-3 text-[length:calc(15*var(--px))] text-slate-900 placeholder:text-slate-400 outline-none" />
          </label>
          <div role="tablist" aria-label="Suhbatlar filtri" className="mt-3 inline-flex rounded-lg border border-slate-200 p-0.5">
            {[{ v: false, label: `Hammasi ${listCount}` }, { v: true, label: `Javob kutmoqda ${listWaiting}` }].map((o) => (
              <button key={String(o.v)} type="button" role="tab" aria-selected={onlyWaiting === o.v} onClick={() => setOnlyWaiting(o.v)}
                className={cn('h-9 rounded-md px-3 text-sm font-semibold tabular-nums transition-colors', onlyWaiting === o.v ? 'bg-[#373435] text-white' : 'text-slate-600 hover:text-slate-900')}>
                {o.label}
              </button>
            ))}
          </div>
          {/* Filtrlar: kim yozişyapti (admin va rahbar) va qaysi tarmoq */}
          {dock && (
            <div className="mt-3 flex flex-wrap items-center gap-2">
              {me?.all && section !== 'other' && (
                <SelectMenu value={manager} onChange={setManager} ariaLabel="Menejer" className="min-w-[11rem]"
                  options={[{ value: '', label: 'Menejerlar' }, ...(inLeads ? managers : tgManagers), { value: 'none', label: inLeads ? 'Biriktirilmagan' : 'Umumiy' }]} />
              )}
              {inLeads && (
                <SelectMenu value={channel} onChange={setChannel} ariaLabel="Tarmoq" className="min-w-[9rem]"
                  options={[{ value: '', label: 'Tarmoqlar' }, { value: 'telegram', label: 'Telegram' }, { value: 'instagram', label: 'Instagram' }]} />
              )}
              {(manager || channel || q || onlyWaiting) && (
                <button type="button" onClick={() => { setManager(''); setChannel(''); setQ(''); setOnlyWaiting(false) }}
                  className="h-9 rounded-lg px-2.5 text-sm font-medium text-slate-500 hover:text-slate-900 hover:bg-slate-100">Tozalaş</button>
              )}
            </div>
          )}
        </div>

        {inLeads && err && <LoadError className="mx-5 mb-3" message={err} stale={Boolean(leads)} onRetry={load} />}
        {!inLeads && tg.err && <LoadError className="mx-5 mb-3" message={tg.err} stale={Boolean(tg.items)} onRetry={tg.load} />}

        {!inLeads ? (
          <ul className="min-h-0 flex-1 overflow-y-auto border-t border-slate-200">
            {tgShown.map((i) => <TgRow key={i.chat_id} item={i} active={tgId === i.chat_id} showOwner={Boolean(me?.all)} now={now} onOpen={() => setTgId(i.chat_id)} />)}
            {tg.items !== null && tgShown.length === 0 && (
              <li className="px-5 py-10 text-[length:calc(15*var(--px))] text-slate-600">
                {tgScoped.length === 0
                  ? section === 'clients'
                    ? `${me?.all ? 'Bazadagi mijozlar' : 'Sizga körinadigan mijozlar'} bilan Telegram suhbati yöq. Suhbat mijozga Telegram username yoki kontakt nomidagi mijoz ID'si orqali boğlanadi.`
                    : 'Bazadagi mijozga mos kelmagan suhbat yöq.'
                  : onlyWaiting && !q ? 'Javob kutayotgan suhbat yöq.' : 'Mos suhbat topilmadi.'}
              </li>
            )}
          </ul>
        ) : (
        <ul className="min-h-0 flex-1 overflow-y-auto border-t border-slate-200">
          {shown.map((l) => {
            const m = lastMsg(l)!
            const w = waits(l)
            const ch = m.channel || (/telegram/i.test(l.source) ? 'telegram' : /instagram/i.test(l.source) ? 'instagram' : null)
            return (
              <li key={l.id}>
                <button type="button" onClick={() => setOpenId(l.id)} aria-current={openId === l.id ? 'true' : undefined}
                  className={cn('flex w-full gap-3 border-b border-slate-200 px-5 py-3.5 text-left transition-colors', openId === l.id ? 'bg-slate-100' : 'hover:bg-slate-50')}>
                  {/* Javob kutayotgan suhbat — çapda töq nuqta */}
                  <span className={cn('mt-2 h-2.5 w-2.5 shrink-0 rounded-full', w ? 'bg-[#373435]' : 'bg-transparent')} aria-hidden="true" />
                  <span className="min-w-0 flex-1">
                    <span className="flex items-baseline justify-between gap-2">
                      <span className="min-w-0 truncate">
                        <span className={cn('text-[length:calc(15*var(--px))] tabular-nums text-slate-900', w ? 'font-bold' : 'font-semibold')}>{leadName(l) || leadTitle(l)}</span>
                        {leadName(l) && <span className="ml-1.5 text-xs tabular-nums text-slate-500">{leadTitle(l)}</span>}
                      </span>
                      <span className="shrink-0 text-xs tabular-nums text-slate-500">{m.at ? ago(m.at, now) : ''}</span>
                    </span>
                    <span className={cn('mt-0.5 block truncate text-sm', w ? 'text-slate-900' : 'text-slate-600')}>
                      {m.from === 'manager' ? 'Siz: ' : m.from === 'bot' ? 'Bot: ' : ''}{m.text}
                    </span>
                    <span className="mt-1 flex items-center gap-1.5 text-xs text-slate-500">
                      {ch === 'instagram' ? <InstagramLogo className="w-3.5 h-3.5" /> : ch === 'telegram' ? <TelegramLogo className="w-3.5 h-3.5" /> : null}
                      <span className="truncate">{stageLabelOfLead(l)}</span>
                      {/* Kim yozishyapti — admin va rahbarga (menejer o'zinikini ko'radi) */}
                      {(!dock || me?.all) && (
                        <span className={cn('ml-auto shrink-0 rounded-md px-1.5 py-0.5 font-medium', l.assignee?.full_name ? 'bg-slate-100 text-slate-700' : 'bg-amber-100 text-amber-800')}>
                          {l.assignee?.full_name || 'Biriktirilmagan'}
                        </span>
                      )}
                      {w && <span className="sr-only">, javob kutyapti</span>}
                    </span>
                  </span>
                </button>
              </li>
            )
          })}
          {leads !== null && shown.length === 0 && (
            <li className="px-5 py-10 text-[length:calc(15*var(--px))] text-slate-600">
              {chats.length === 0
                ? 'Mijoz yozganda yoki lid xabar bilan qöşilganda suhbat şu yerda paydo böladi.'
                : onlyWaiting && !q ? 'Javob kutayotgan suhbat yöq.' : 'Mos suhbat topilmadi.'}
            </li>
          )}
        </ul>
        )}
      </section>

      {/* Tanlangan suhbat */}
      {dock && tgOpen && (
        <motion.section aria-label="Yozişma" className="absolute inset-0 z-10 flex min-h-0 flex-col bg-white"
          initial={{ x: '100%' }} animate={{ x: backing ? '100%' : '0%' }} transition={backing ? EXIT_T : ENTER_T}>
          <TgChatView key={tgOpen.chat_id} item={tgOpen} canManage={Boolean(me?.all)} managers={tg.managers} onBack={back} onChanged={() => void tg.load()}
            onNoReply={readsReady && tgOpen.waiting ? async () => { await markRead('tg', String(tgOpen.chat_id)); await tg.load() } : undefined}
            onLead={(leadId) => { setTgId(null); setSection('leads'); setOpenId(leadId); void load() }} />
        </motion.section>
      )}
      {dock ? open && (
        <motion.section aria-label="Yozişma" className="absolute inset-0 z-10 flex min-h-0 flex-col bg-white"
          initial={{ x: '100%' }} animate={{ x: backing ? '100%' : '0%' }} transition={backing ? EXIT_T : ENTER_T}>
          <ChatView lead={open} dock onBack={back} onNavigate={onClose} onSent={() => void load()}
            onNoReply={readsReady && waits(open) ? async () => { await markRead('lead', open.id); await load() } : undefined} />
        </motion.section>
      ) : (
        <section aria-label="Yozişma" className={cn('min-h-0 min-w-0 flex-1 flex-col bg-white', open ? 'flex' : 'hidden lg:flex')}>
          {open ? <ChatView lead={open} onBack={() => setOpenId(null)} onSent={() => void load()} /> : (
            <div className="m-auto max-w-sm px-6 text-center">
              <p className="text-lg font-bold tracking-tight text-slate-900">Suhbatni tanlang</p>
              <p className="mt-1 text-[length:calc(15*var(--px))] text-slate-600">Çapdagi röyxatdan lidni tanlasangiz, yozişma şu yerda oçiladi.</p>
            </div>
          )}
        </section>
      )}
    </div>
  )
}

export function NoReplyButton({ onClick }: { onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} title="Javob şart emas — suhbat «javob kutmoqda»dan çiqadi. Mijoz yana yozsa, qaytadi" aria-label="Javob şart emas"
      className="h-10 w-10 shrink-0 rounded-lg border border-slate-200 inline-flex items-center justify-center text-slate-600 hover:bg-slate-50 hover:text-emerald-700">
      <Check className="w-4 h-4" aria-hidden="true" />
    </button>
  )
}

/** «Javob shart emas»: suhbat «javob kutmoqda»dan chiqadi; mijoz yana yozsa — yana kutadi */
async function markRead(kind: 'lead' | 'tg', id: string) {
  await fetch('/api/crm/chats', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ kind, id }) }).catch(() => null)
}

/** Telefon raqami: bosilsa nusxalanadi (kompyuterda qöng‘iroq ilovasi yöq); telefonda — yonida qöng‘iroq tugmasi */
function PhoneCopy({ phone }: { phone: string }) {
  const [done, setDone] = useState(false)
  const copy = async () => {
    try { await navigator.clipboard.writeText(phone); setDone(true); window.setTimeout(() => setDone(false), 1600) } catch { /* nusxalanmadi */ }
  }
  return (
    <span className="inline-flex shrink-0 items-center gap-1">
      <button type="button" onClick={() => void copy()} title="Raqamni nusxalaş" aria-label={`Raqamni nusxalaş: ${phone}`}
        className="h-10 rounded-lg border border-slate-200 px-3 text-sm font-semibold tabular-nums text-slate-800 inline-flex items-center gap-2 hover:bg-slate-50">
        {done ? <Check className="w-4 h-4 text-emerald-600" aria-hidden="true" /> : <Copy className="w-4 h-4 text-slate-400" aria-hidden="true" />}
        <span aria-live="polite">{done ? 'Nusxalandi' : /^\+998\d{9}$/.test(phone) ? formatPhone(phone) : phone}</span>
      </button>
      {/* Sensorli qurilma (telefon, planşet): to'g'ridan qöng‘iroq */}
      <a href={`tel:${phone}`} title="Qöng‘iroq qiliş" aria-label={`Qöng‘iroq qiliş: ${phone}`}
        className="hidden [@media(pointer:coarse)]:inline-flex h-10 w-10 rounded-lg bg-[#373435] text-white items-center justify-center hover:bg-black">
        <Phone className="w-4 h-4" aria-hidden="true" />
      </a>
    </span>
  )
}

/** Suhbat: sarlavha (orqaga, ism, telefon, lidni oçiş) + yozişma paneli (Instagram / Telegram — LeadChat) */
function ChatView({ lead, dock = false, onBack, onNavigate, onSent, onNoReply }: {
  lead: Lead; dock?: boolean; onBack: () => void; onNavigate?: () => void; onSent: () => void
  /** Berilsa — «Javob shart emas» tugmasi (suhbat javob kutayotgan bo'lsa) */
  onNoReply?: () => void
}) {
  return (
    <>
      <div className={cn('flex shrink-0 items-center gap-2 border-b border-slate-200 px-3', dock ? 'h-16' : 'py-2')}>
        <button type="button" onClick={onBack} aria-label="Suhbatlar röyxatiga qaytiş"
          className={cn('h-10 w-10 shrink-0 rounded-lg inline-flex items-center justify-center text-slate-700 hover:bg-slate-100', !dock && 'lg:hidden')}>
          <ArrowLeft className="w-5 h-5" aria-hidden="true" />
        </button>
        <div className="min-w-0 flex-1 px-1">
          <p className="truncate text-lg font-bold tracking-tight tabular-nums text-slate-900">{leadName(lead) || leadTitle(lead)}</p>
          {/* Panelda: bosqich va kim yozişyapti (telefon — o'ngdagi tugmada); sahifada — kontakt */}
          <p className="truncate text-sm tabular-nums text-slate-500">
            {dock ? [stageLabelOfLead(lead), lead.assignee?.full_name || 'biriktirilmagan'].join(' · ') : leadName(lead) ? leadTitle(lead) : ''}
          </p>
        </div>
        {onNoReply && <NoReplyButton onClick={onNoReply} />}
        {lead.phone && <PhoneCopy phone={lead.phone} />}
        {/* Lid kartasi ochilganda chat paneli yopiladi (aks holda karta ustida ochiq qolardi) */}
        <Link href={`/leads?lead=${lead.id}`} onClick={onNavigate}
          className="h-10 shrink-0 rounded-lg border border-slate-200 px-3.5 text-sm font-semibold text-slate-800 inline-flex items-center hover:bg-slate-50">
          {dock ? 'Lid' : 'Lidni oçiş'}
        </Link>
      </div>
      <div className="min-h-0 flex-1 flex [&>aside]:h-full [&>aside]:w-full [&>aside]:max-h-none [&>aside]:min-h-0 [&>aside]:rounded-none [&>aside]:shadow-none [&>aside]:animate-none">
        <LeadChat key={lead.id} lead={lead} onSent={onSent} compact={dock} />
      </div>
    </>
  )
}
