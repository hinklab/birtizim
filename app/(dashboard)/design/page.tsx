'use client'

// "Dizayn" bo'limi (A + B, 2026-12-02): dizaynerning navbati — buyurtmasiz dizayn so'rovlari (holat bo'yicha ustunlar)
// va dizayndagi buyurtmalar (Kanban'dagi PDF buyurtma / Dizayn TY). Menejer bu yerdan yangi so'rov ochadi.

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { CalendarClock, ExternalLink, Hand, KanbanSquare, Loader2, Palette, Pencil, Plus, SquareArrowOutUpRight, Trash2 } from 'lucide-react'
import { RequestForm, type RequestEditValue } from '@/components/design/RequestForm'
import { CardMenu, menuTriggers, type CardMenuItem } from '@/components/design/CardMenu'
import { alertDialog } from '@/components/ui/app-dialog'
import { createClient } from '@/lib/supabase/client'
import { cn } from '@/lib/utils'
import { useCompanyConfig } from '@/lib/company/context'

type Req = {
  id: string; code: string; title: string; brief: string | null; status: string; deadline: string | null; designerName: string | null
  designerId: string | null; clientId: string | null
  client: { name: string | null; code: string | null } | null; contactName: string | null; contactPhone: string | null; leadId: string | null
  lostReason: string | null; order: { order_number: string } | null; createdAt: string; closedAt: string | null
}
type Ord = { id: string; number: string; name: string; stage: string; line?: 'main' | 'uv'; deadline: string | null; client: string | null }

const COLS: { key: string; label: string; tone: string }[] = [
  { key: 'new', label: 'Yangi', tone: 'text-sky-700' },
  { key: 'in_work', label: 'Ishda', tone: 'text-violet-700' },
  { key: 'review', label: 'Tekşiruvda', tone: 'text-amber-700' },
  { key: 'approved', label: 'Tasdiqlangan', tone: 'text-emerald-700' },
]
const STAGE: Record<string, string> = { reception: 'PDF buyurtma', design: 'Dizayn TB', design_ready: 'Dizayn TY' }
const dmy = (iso: string | null) => (iso ? `${iso.slice(8, 10)}.${iso.slice(5, 7)}` : '')
const who = (r: Req) => r.client?.code || r.client?.name || r.contactName || '—'

export default function DesignQueuePage() {
  const [tab, setTab] = useState<'active' | 'closed'>('active')
  const router = useRouter()
  const [data, setData] = useState<{ requests: Req[]; orders: Ord[]; unread: Record<string, number>; me: { id: string | null; role: string } } | null>(null)
  const [err, setErr] = useState('')
  const [creating, setCreating] = useState(false)
  // O'ng tugma menyusi va undan ochilgan tahrirlash oynasi
  const [menu, setMenu] = useState<{ x: number; y: number; title: string; items: CardMenuItem[] } | null>(null)
  const [editing, setEditing] = useState<RequestEditValue | null>(null)
  const closeMenu = useCallback(() => setMenu(null), [])

  const load = useCallback(async () => {
    try {
      const r = await fetch(`/api/design/requests${tab === 'closed' ? '?closed=1' : ''}`, { cache: 'no-store' })
      const j = await r.json()
      if (!r.ok) throw new Error(j?.error || `HTTP ${r.status}`)
      setData(j); setErr(j.needsMigration ? j.error : '')
    } catch (e: any) { setErr(e?.message || 'Yuklanmadi') }
  }, [tab])
  useEffect(() => { setData(null); void load() }, [load])
  useEffect(() => {
    const supabase = createClient()
    let t: ReturnType<typeof setTimeout> | null = null
    const soon = () => { if (t) clearTimeout(t); t = setTimeout(() => void load(), 600) }
    const ch = supabase.channel(`design-queue-${Date.now()}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'design_requests' }, soon)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'design_messages' }, soon)
      .subscribe()
    return () => { if (t) clearTimeout(t); void supabase.removeChannel(ch) }
  }, [load])

  const isDesigner = data?.me?.role === 'designer'
  // UV xodim (2026-12-07): faqat UV buyurtmalar (dizayn sörovlari, yangi sörov va tahrirlaş yöq)
  const isUv = data?.me?.role === 'uv'
  // Buyurtmalar: hammasi / asosiy yönaliş (nomi kompaniya sozlamasidan) / UV — UV dizayn buyurtmalari alohida ajraladi
  const { mainLineName } = useCompanyConfig()
  const [lineFilter, setLineFilter] = useState<'all' | 'main' | 'uv'>('all')
  const shownOrders = (data?.orders || []).filter((o) => isUv || lineFilter === 'all' || (o.line === 'uv' ? 'uv' : 'main') === lineFilter)
  const uvCount = (data?.orders || []).filter((o) => o.line === 'uv').length

  async function act(fn: () => Promise<Response>) {
    try {
      const r = await fn()
      const j = await r.json().catch(() => ({}))
      if (!r.ok) throw new Error(j?.error || `HTTP ${r.status}`)
      void load()
    } catch (e: any) {
      await alertDialog({ title: 'Bajarilmadi', message: e?.message || 'Xato', tone: 'error' })
    }
  }
  const openNew = (href: string) => window.open(href, '_blank', 'noopener')
  function reqMenu(r: Req, x: number, y: number) {
    const href = `/design/${r.id}`
    const items: CardMenuItem[] = [
      { label: 'Oçiş', icon: ExternalLink, onSelect: () => router.push(href) },
      { label: 'Yangi oynada oçiş', icon: SquareArrowOutUpRight, onSelect: () => openNew(href) },
    ]
    if (isDesigner && r.designerId !== data?.me?.id && r.status !== 'converted' && r.status !== 'lost') {
      items.push({ label: 'Işni olaman', icon: Hand, onSelect: () => void act(() => fetch('/api/design/requests', {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: r.id, action: 'take' }) })) })
    }
    if (!isDesigner && r.status !== 'converted') {
      items.push({ label: 'Tahrirlaş', icon: Pencil, onSelect: () => setEditing({
        id: r.id, title: r.title, brief: r.brief, deadline: r.deadline, clientId: r.clientId, leadId: r.leadId, contactName: r.contactName, contactPhone: r.contactPhone,
      }) })
      items.push({ label: 'Öçiriş', icon: Trash2, danger: true,
        confirm: `${r.code} va uning çati öçiriladi. Qaytarib bölmaydi.`,
        onSelect: () => void act(() => fetch(`/api/design/requests?id=${r.id}`, { method: 'DELETE' })) })
    }
    setMenu({ x, y, title: `${r.code} · ${r.title}`, items })
  }
  function orderMenu(o: Ord, x: number, y: number) {
    const href = `/orders/${o.id}/design`
    setMenu({ x, y, title: `${o.number} · ${o.name || ''}`, items: [
      { label: 'Dizayn kartasini oçiş', icon: ExternalLink, onSelect: () => router.push(href) },
      { label: 'Yangi oynada oçiş', icon: SquareArrowOutUpRight, onSelect: () => openNew(href) },
      { label: 'Taxtada körsatiş', icon: KanbanSquare, onSelect: () => router.push(`/dashboard?highlight=${o.id}`) },
    ] })
  }
  // Tezkor tugma: "+" — yangi dizayn so'rovi (menejer, sotuvchi, admin). Matn yozilayotganda yoki oyna ochiq bo'lsa — ishlamaydi
  useEffect(() => {
    if (!data || isDesigner || isUv) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== '+' && e.code !== 'NumpadAdd') return
      if (e.ctrlKey || e.metaKey || e.altKey || creating) return
      const el = e.target as HTMLElement | null
      if (el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName))) return
      if (document.querySelector('[role="dialog"], [role="menu"]')) return
      e.preventDefault()
      setCreating(true)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [data, isDesigner, isUv, creating])

  return (
    <div className="px-4 sm:px-8 py-6 max-w-[calc(1700*var(--px))] mx-auto space-y-5">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3.5">
          <span className="max-lg:hidden w-11 h-11 rounded-xl bg-slate-900 text-white flex items-center justify-center" aria-hidden="true"><Palette className="w-5 h-5" /></span>
          <div>
            <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Dizayn</h1>
            <p className="text-sm text-slate-500">{isUv ? 'Dizayndagi UV buyurtmalar' : 'Buyurtmasiz dizayn sörovlari va dizayndagi buyurtmalar'}</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {!isUv && <div className="inline-flex rounded-lg ring-1 ring-slate-200 bg-white p-0.5">
            {(['active', 'closed'] as const).map((k) => (
              <button key={k} type="button" onClick={() => setTab(k)}
                className={cn('h-9 px-3 rounded-md text-sm font-medium', tab === k ? 'bg-slate-900 text-white' : 'text-slate-600 hover:text-slate-900')}>
                {k === 'active' ? 'Ishdagilar' : 'Yopilganlar'}
              </button>
            ))}
          </div>}
          {!isDesigner && !isUv && (
            <button type="button" onClick={() => setCreating(true)} title="Tezkor tugma: +" aria-keyshortcuts="+" className="h-10 px-4 rounded-lg bg-slate-900 hover:bg-slate-700 text-white text-sm font-medium inline-flex items-center gap-1.5 whitespace-nowrap">
              <Plus className="w-4 h-4" /> Yangi<span className="max-sm:hidden"> dizayn sörovi</span>
            </button>
          )}
        </div>
      </header>

      {err && <p className="text-sm text-rose-600">{err}</p>}
      {!data && !err && <p className="flex items-center gap-2 text-sm text-slate-500"><Loader2 className="w-4 h-4 animate-spin" /> Yuklanmoqda…</p>}

      {data && tab === 'active' && (
        <>
          {!isUv && <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
            {COLS.map((c) => {
              const list = data.requests.filter((r) => r.status === c.key)
              return (
                <section key={c.key} className="rounded-xl border border-slate-200 bg-white/90 flex flex-col min-h-[calc(160*var(--px))]">
                  <h2 className={cn('px-4 py-3 text-sm font-semibold border-b border-slate-100 flex items-center justify-between', c.tone)}>
                    {c.label} <span className="text-slate-400 font-medium">{list.length}</span>
                  </h2>
                  <div className="p-2 space-y-2">
                    {list.length === 0 && <p className="px-2 py-4 text-xs text-slate-400 text-center">Böş</p>}
                    {list.map((r) => <ReqCard key={r.id} r={r} unread={data.unread[r.id] || 0} onMenu={(x, y) => reqMenu(r, x, y)} />)}
                  </div>
                </section>
              )
            })}
          </div>}

          <section className="rounded-xl border border-slate-200 bg-white/90">
            <h2 className="px-4 py-3 text-sm font-semibold text-slate-900 border-b border-slate-100 flex items-center justify-between gap-3">
              <span>{isUv ? 'UV buyurtmalar' : 'Dizayndagi buyurtmalar'} <span className="text-slate-400 font-medium">{shownOrders.length}</span></span>
              {!isUv && uvCount > 0 && (
                <span role="radiogroup" aria-label="Buyurtma turi" className="inline-flex items-center gap-1">
                  {([['all', 'Hammasi'], ['main', mainLineName], ['uv', `UV · ${uvCount}`]] as const).map(([k, label]) => (
                    <button key={k} type="button" role="radio" aria-checked={lineFilter === k} onClick={() => setLineFilter(k)}
                      className={cn('h-7 px-2.5 rounded-md text-xs font-semibold transition-colors',
                        lineFilter === k ? (k === 'uv' ? 'bg-fuchsia-600 text-white' : 'bg-slate-900 text-white') : 'text-slate-500 hover:text-slate-900 hover:bg-slate-100')}>
                      {label}
                    </button>
                  ))}
                </span>
              )}
            </h2>
            {shownOrders.length === 0 ? <p className="px-4 py-4 text-sm text-slate-400">Yöq</p> : (
              <ul className="divide-y divide-slate-100">
                {shownOrders.map((o) => (
                  <li key={o.id}>
                    <Link href={isUv ? `/dashboard?highlight=${o.id}` : `/orders/${o.id}/design`} {...(isUv ? {} : menuTriggers((x, y) => orderMenu(o, x, y)))} className="flex items-center gap-3 px-4 py-2.5 hover:bg-slate-50 text-sm">
                      <span className="font-semibold text-slate-500 tabular-nums w-20 shrink-0">{o.number}</span>
                      <span className="min-w-0 flex-1 truncate text-slate-900">
                        {o.line === 'uv' && !isUv && <span className="mr-1.5 inline-flex rounded bg-fuchsia-100 px-1.5 text-2xs font-bold leading-4 text-fuchsia-800">UV</span>}
                        {o.name || '—'}
                      </span>
                      <span className="hidden sm:block text-slate-500 truncate max-w-[calc(200*var(--px))]">{o.client || ''}</span>
                      <span className="text-xs text-slate-500 shrink-0 w-24">{STAGE[o.stage] || o.stage}</span>
                      {o.deadline && <span className="text-xs text-slate-500 shrink-0 inline-flex items-center gap-1"><CalendarClock className="w-3.5 h-3.5" />{dmy(o.deadline)}</span>}
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      )}

      {data && tab === 'closed' && (
        <section className="rounded-xl border border-slate-200 bg-white/90">
          {data.requests.length === 0 ? <p className="px-4 py-6 text-sm text-slate-400">Yopilgan sörov yöq</p> : (
            <ul className="divide-y divide-slate-100">
              {data.requests.map((r) => (
                <li key={r.id}>
                  <Link href={`/design/${r.id}`} {...menuTriggers((x, y) => reqMenu(r, x, y))} className="flex items-center gap-3 px-4 py-2.5 hover:bg-slate-50 text-sm">
                    <span className="font-semibold text-slate-500 tabular-nums w-16 shrink-0">{r.code}</span>
                    <span className="min-w-0 flex-1 truncate text-slate-900">{r.title}</span>
                    <span className="hidden sm:block text-slate-500 truncate max-w-[calc(200*var(--px))]">{who(r)}</span>
                    {r.status === 'converted'
                      ? <span className="text-xs font-medium text-emerald-700 shrink-0">Buyurtma {r.order?.order_number || ''}</span>
                      : <span className="text-xs font-medium text-rose-700 shrink-0 truncate max-w-[calc(260*var(--px))]" title={r.lostReason || ''}>Ketdi: {r.lostReason || '—'}</span>}
                    <span className="text-xs text-slate-400 shrink-0 w-12 text-right">{dmy(r.closedAt)}</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      {creating && <RequestForm onClose={() => setCreating(false)} />}
      {editing && <RequestForm edit={editing} onClose={() => setEditing(null)} onSaved={() => void load()} />}
      {menu && <CardMenu {...menu} onClose={closeMenu} />}
    </div>
  )
}

function ReqCard({ r, unread, onMenu }: { r: Req; unread: number; onMenu: (x: number, y: number) => void }) {
  const overdue = r.deadline ? new Date(`${r.deadline}T23:59:59`).getTime() < Date.now() : false
  return (
    <Link href={`/design/${r.id}`} {...menuTriggers(onMenu)} title="Öng tugma — amallar" className="block rounded-lg border border-slate-200 bg-white px-3 py-2.5 hover:border-slate-300 hover:shadow-sm transition">
      <div className="flex items-center gap-2 text-xs text-slate-500">
        <span className="font-semibold tabular-nums">{r.code}</span>
        {r.leadId && <span className="rounded bg-sky-50 text-sky-700 px-1.5">CRM</span>}
        {unread > 0 && <span className="ml-auto rounded-md bg-violet-600 text-white px-1.5 font-semibold">{unread}</span>}
      </div>
      <p className="mt-1 text-sm font-medium text-slate-900 line-clamp-2">{r.title}</p>
      <div className="mt-1.5 flex items-center gap-2 text-xs text-slate-500">
        <span className="truncate">{who(r)}</span>
        {r.designerName && <span className="truncate">· {r.designerName}</span>}
        {r.deadline && <span className={cn('ml-auto shrink-0 inline-flex items-center gap-1', overdue && 'text-rose-600 font-medium')}><CalendarClock className="w-3.5 h-3.5" />{dmy(r.deadline)}</span>}
      </div>
    </Link>
  )
}
