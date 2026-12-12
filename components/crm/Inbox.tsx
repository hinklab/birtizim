'use client'

// Yozişmalar — barça lidlar bilan suhbatlar bitta röyxatda. Çapda suhbatlar (oxirgi xabar vaqti böyiça),
// öngda tanlangan lid yozişmasi (lid oynasidagi bilan aynan bir xil panel — LeadChat).
// Asosiy savol: "kim javob kutyapti?" — oxirgi xabari mijozdan bölgan suhbatlar alohida sanaladi va belgilanadi.
// Telefonda: avval röyxat, suhbat tanlangaç — yozişma (orqaga tugmasi bilan).

import { useCallback, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { ArrowLeft, Phone, Search, X } from 'lucide-react'
import { m as motion } from 'motion/react'
import { ENTER_T } from '@/components/crm/SplitWindow'
import { InstagramLogo, TelegramLogo } from '@/components/crm/BrandIcons'
import { LeadChat, ago, leadName, leadTitle, type Lead } from '@/components/crm/LeadsBoard'
import { LoadError } from '@/components/ui/load-error'
import { applyStageConfig, stageLabelOfLead } from '@/lib/crm/stages'
import { cn } from '@/lib/utils'

type Msg = { text: string; at: string; from?: 'client' | 'bot' | 'manager'; channel?: 'telegram' | 'instagram' }

const lastMsg = (l: Lead): Msg | null => {
  const m = (l.messages || []) as Msg[]
  if (m.length) return m[m.length - 1]
  return l.first_message ? { text: l.first_message, at: l.created_at || '', from: 'client' } : null
}
/** Oxirgi sözni mijoz aytgan — javob kutyapti */
const waits = (l: Lead) => { const m = lastMsg(l); return Boolean(m && (m.from ?? 'client') === 'client') }
const lastAt = (l: Lead) => lastMsg(l)?.at || l.last_inbound_at || l.created_at || ''

/**
 * `dock` — o'ng pastdagi chat tugmasidan ochiladigan yon panel ichida (components/crm/ChatDock.tsx): bitta ustun,
 * ro'yxat → suhbat (suhbat o'ngdan siljib kiradi, orqaga tugmasi bilan qaytadi). Menejerga — faqat o'ziga biriktirilgan
 * suhbatlar; admin va call center rahbariga — hammasi, kim yozishayotgani bilan.
 */
export function Inbox({ dock = false, onClose }: { dock?: boolean; onClose?: () => void }) {
  const [me, setMe] = useState<{ id: string | null; all: boolean } | null>(null)
  const [leads, setLeads] = useState<Lead[] | null>(null)
  const [err, setErr] = useState('')
  const [openId, setOpenId] = useState<string | null>(null)
  const [q, setQ] = useState('')
  const [onlyWaiting, setOnlyWaiting] = useState(false)
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => { const i = setInterval(() => setNow(Date.now()), 60_000); return () => clearInterval(i) }, [])

  const load = useCallback(async () => {
    try {
      const r = await fetch('/api/leads', { cache: 'no-store' })
      const j = await r.json()
      if (!r.ok) throw new Error(j?.error || `HTTP ${r.status}`)
      applyStageConfig(j.stages)
      setLeads(j.leads as Lead[])
      setMe(j.me || null)
      setErr('')
    } catch (e: any) {
      setErr(e?.message || 'Yozişmalar yuklanmadi')
    }
  }, [])
  useEffect(() => { void load() }, [load])
  // Yangi xabarlar: har 20 soniyada (faqat sahifa körinib turganda)
  useEffect(() => {
    const i = setInterval(() => { if (document.visibilityState === 'visible') void load() }, 20_000)
    return () => clearInterval(i)
  }, [load])

  // Suhbat — kamida bitta xabari bor lid; eng yangi xabar tepada
  // Panelda menejer faqat o'ziga biriktirilgan suhbatlarni ko'radi (biriktirilmaganlari — admin va rahbarda)
  const chats = useMemo(() => (leads || [])
    .filter((l) => lastMsg(l) && (!dock || !me || me.all || (l as any).assigned_to === me.id))
    .sort((a, b) => lastAt(b).localeCompare(lastAt(a))), [leads, dock, me])
  const waitingCount = useMemo(() => chats.filter(waits).length, [chats])
  const shown = useMemo(() => {
    const s = q.trim().toLowerCase().replace(/\s/g, '')
    return chats.filter((l) => (!onlyWaiting || waits(l))
      && (!s || [leadName(l), l.phone, l.instagram, l.telegram, l.contact_raw, lastMsg(l)?.text].some((x) => (x || '').toLowerCase().replace(/\s/g, '').includes(s))))
  }, [chats, q, onlyWaiting])
  const open = useMemo(() => (leads || []).find((l) => l.id === openId) || null, [leads, openId])

  return (
    <div className={cn('flex min-h-0', dock ? 'relative h-full w-full overflow-hidden' : 'h-[calc(100dvh-4rem)] lg:h-dvh')}>
      {/* Suhbatlar röyxati */}
      <section aria-label="Suhbatlar" className={cn('flex min-h-0 w-full flex-col bg-white', dock ? '' : 'border-r border-slate-200 lg:w-[380px] lg:shrink-0', !dock && open && 'max-lg:hidden')}>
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
          <p className="mt-1 text-[15px] text-slate-600">
            {leads === null ? 'Yuklanmoqda…' : waitingCount > 0
              ? <span className="font-semibold text-slate-900">{waitingCount} ta suhbat javob kutyapti</span>
              : chats.length ? 'Hamma suhbatlarga javob berilgan' : 'Hali suhbat yöq'}
          </p>
          <label className="relative mt-4 block">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" aria-hidden="true" />
            <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Ism, telefon, username yoki xabar" aria-label="Suhbatni qidiriş"
              className="h-11 w-full rounded-lg border border-slate-200 bg-white pl-9 pr-3 text-[15px] text-slate-900 placeholder:text-slate-400 outline-none" />
          </label>
          <div role="tablist" aria-label="Suhbatlar filtri" className="mt-3 inline-flex rounded-lg border border-slate-200 p-0.5">
            {[{ v: false, label: `Hammasi ${chats.length}` }, { v: true, label: `Javob kutmoqda ${waitingCount}` }].map((o) => (
              <button key={String(o.v)} type="button" role="tab" aria-selected={onlyWaiting === o.v} onClick={() => setOnlyWaiting(o.v)}
                className={cn('h-9 rounded-md px-3 text-sm font-semibold tabular-nums transition-colors', onlyWaiting === o.v ? 'bg-[#373435] text-white' : 'text-slate-600 hover:text-slate-900')}>
                {o.label}
              </button>
            ))}
          </div>
        </div>

        {err && <LoadError className="mx-5 mb-3" message={err} stale={Boolean(leads)} onRetry={load} />}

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
                        <span className={cn('text-[15px] tabular-nums text-slate-900', w ? 'font-bold' : 'font-semibold')}>{leadName(l) || leadTitle(l)}</span>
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
            <li className="px-5 py-10 text-[15px] text-slate-600">
              {chats.length === 0
                ? 'Mijoz yozganda yoki lid xabar bilan qöşilganda suhbat şu yerda paydo böladi.'
                : onlyWaiting && !q ? 'Javob kutayotgan suhbat yöq.' : 'Mos suhbat topilmadi.'}
            </li>
          )}
        </ul>
      </section>

      {/* Tanlangan suhbat */}
      {dock ? open && (
        <motion.section aria-label="Yozişma" className="absolute inset-0 z-10 flex min-h-0 flex-col bg-white"
          initial={{ x: '100%' }} animate={{ x: '0%' }} transition={ENTER_T}>
          <ChatView lead={open} dock onBack={() => setOpenId(null)} onSent={() => void load()} />
        </motion.section>
      ) : (
        <section aria-label="Yozişma" className={cn('min-h-0 min-w-0 flex-1 flex-col bg-white', open ? 'flex' : 'hidden lg:flex')}>
          {open ? <ChatView lead={open} onBack={() => setOpenId(null)} onSent={() => void load()} /> : (
            <div className="m-auto max-w-sm px-6 text-center">
              <p className="text-lg font-bold tracking-tight text-slate-900">Suhbatni tanlang</p>
              <p className="mt-1 text-[15px] text-slate-600">Çapdagi röyxatdan lidni tanlasangiz, yozişma şu yerda oçiladi.</p>
            </div>
          )}
        </section>
      )}
    </div>
  )
}

/** Suhbat: sarlavha (orqaga, ism, qöng‘iroq, lidni oçiş) + yozişma paneli (Instagram / Telegram — LeadChat) */
function ChatView({ lead, dock = false, onBack, onSent }: { lead: Lead; dock?: boolean; onBack: () => void; onSent: () => void }) {
  return (
    <>
      <div className={cn('flex shrink-0 items-center gap-2 border-b border-slate-200 px-3', dock ? 'h-[76px]' : 'py-2')}>
        <button type="button" onClick={onBack} aria-label="Suhbatlar röyxatiga qaytiş"
          className={cn('h-10 w-10 shrink-0 rounded-lg inline-flex items-center justify-center text-slate-700 hover:bg-slate-100', !dock && 'lg:hidden')}>
          <ArrowLeft className="w-5 h-5" aria-hidden="true" />
        </button>
        <div className="min-w-0 flex-1 px-2">
          <p className="truncate text-lg font-bold tracking-tight tabular-nums text-slate-900">{leadName(lead) || leadTitle(lead)}</p>
          <p className="truncate text-sm tabular-nums text-slate-500">
            {[leadName(lead) ? leadTitle(lead) : null, dock ? lead.assignee?.full_name : null].filter(Boolean).join(' · ')}
          </p>
        </div>
        {lead.phone && (
          <a href={`tel:${lead.phone}`} title={`Qöng‘iroq qiliş: ${lead.phone}`}
            className="h-10 shrink-0 rounded-lg bg-[#373435] px-3.5 text-sm font-semibold text-white inline-flex items-center gap-2 hover:bg-black">
            <Phone className="w-4 h-4" aria-hidden="true" /><span className={dock ? 'sr-only' : 'max-sm:sr-only'}>Qöng‘iroq</span>
          </a>
        )}
        <Link href={`/leads?lead=${lead.id}`} className="h-10 shrink-0 rounded-lg border border-slate-200 px-3.5 text-sm font-semibold text-slate-800 inline-flex items-center hover:bg-slate-50">
          {dock ? 'Lid' : 'Lidni oçiş'}
        </Link>
      </div>
      <div className="min-h-0 flex-1 flex [&>aside]:h-full [&>aside]:w-full [&>aside]:max-h-none [&>aside]:min-h-0 [&>aside]:rounded-none [&>aside]:shadow-none [&>aside]:animate-none">
        <LeadChat key={lead.id} lead={lead} onSent={onSent} />
      </div>
    </>
  )
}
