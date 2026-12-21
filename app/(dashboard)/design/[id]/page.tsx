'use client'

// Dizayn so'rovi sahifasi (A + B, 2026-12-02): chapda — kim, nima, muddat, holat va amallar; o'ngda — dizayn chati.
// Amallar: dizayner — "Ishni olish"; menejer — "Buyurtmaga aylantirish" (chat va fayllar buyurtmaga ko'chadi),
// "Bekor — ketdi" (sababi bilan; lid bo'lsa u ham Bekor), "Qayta ochish".

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { useRouter, useParams } from 'next/navigation'
import { ArrowLeft, CalendarClock, CheckCircle2, Hand, Loader2, Palette, PhoneCall, RotateCcw, ShoppingBag, XCircle } from 'lucide-react'
import { DesignChat } from '@/components/design/DesignChat'
import { ChatDock } from '@/components/design/ChatDock'
import { alertDialog, confirmDialog } from '@/components/ui/app-dialog'
import { usePersistentState } from '@/lib/hooks/usePersistentState'
import { cn } from '@/lib/utils'

type Req = {
  id: string; code: string; title: string; brief: string | null; status: string; deadline: string | null
  clientId: string | null; leadId: string | null; client: { id: string; code: string | null; name: string | null; phone: string | null } | null
  contactName: string | null; contactPhone: string | null; lostReason: string | null
  designerId: string | null; designerName: string | null; creatorName: string | null
  order: { id: string; order_number: string; stage: string } | null; createdAt: string; closedAt: string | null
}
const STATUS: Record<string, { label: string; cls: string }> = {
  new: { label: 'Yangi', cls: 'bg-sky-50 text-sky-700 ring-sky-200' },
  in_work: { label: 'Ishda', cls: 'bg-violet-50 text-violet-700 ring-violet-200' },
  review: { label: 'Tekşiruvda', cls: 'bg-amber-50 text-amber-800 ring-amber-200' },
  approved: { label: 'Tasdiqlangan', cls: 'bg-emerald-50 text-emerald-700 ring-emerald-200' },
  converted: { label: 'Buyurtma bölgan', cls: 'bg-emerald-600 text-white ring-emerald-600' },
  lost: { label: 'Bekor — ketdi', cls: 'bg-rose-50 text-rose-700 ring-rose-200' },
}
const dmy = (iso: string | null) => (iso ? `${iso.slice(8, 10)}.${iso.slice(5, 7)}.${iso.slice(0, 4)}` : '—')

export default function DesignRequestPage() {
  // Next 15: sahifa params — Promise; brauzer komponentida useParams() (React 19 shart emas, Tizim 9)
  const params = useParams<{ id: string }>()
  const router = useRouter()
  const [req, setReq] = useState<Req | null>(null)
  const [role, setRole] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const [chatOpen, setChatOpen] = usePersistentState<boolean>('design.chatOpen', true, (v): v is boolean => typeof v === 'boolean')

  const load = useCallback(async () => {
    try {
      const r = await fetch(`/api/design/requests?id=${params.id}`, { cache: 'no-store' })
      const j = await r.json()
      if (!r.ok) throw new Error(j?.error || `HTTP ${r.status}`)
      setReq(j.request); setRole(j.me?.role || '')
    } catch (e: any) { setErr(e?.message || 'Yuklanmadi') }
  }, [params.id])
  useEffect(() => { void load() }, [load])

  async function act(body: Record<string, unknown>) {
    setBusy(true)
    try {
      const r = await fetch('/api/design/requests', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: params.id, ...body }) })
      const j = await r.json().catch(() => ({}))
      if (!r.ok) throw new Error(j?.error || `HTTP ${r.status}`)
      setReq(j.request)
    } catch (e: any) {
      await alertDialog({ title: 'Bajarilmadi', message: e?.message || 'Xato', tone: 'error' })
    } finally { setBusy(false) }
  }
  async function markLost() {
    const reason = window.prompt('Mijoz nega ketdi? (masalan: narx qimmat, boşqa joyda bosadi, javob bermadi)')
    if (!reason?.trim()) return
    await act({ action: 'lost', reason })
  }
  async function toOrder() {
    if (!req) return
    if (req.status !== 'approved' && !(await confirmDialog({ title: 'Dizayn hali tasdiqlanmagan', message: 'Baribir buyurtmaga aylantirasizmi? Chat va fayllar buyurtmaga köçadi.', confirmLabel: 'Ha, aylantiriş' }))) return
    const q = new URLSearchParams({ designRequest: req.id, ...(req.clientId ? { client: req.clientId } : {}), ...(req.leadId ? { lead: req.leadId } : {}) })
    router.push(`/orders/new?${q}`)
  }

  if (err) return <p className="p-8 text-rose-600">{err}</p>
  if (!req) return <p className="p-8 flex items-center gap-2 text-slate-500"><Loader2 className="w-4 h-4 animate-spin" /> Yuklanmoqda…</p>

  const isDesigner = role === 'designer'
  const closed = req.status === 'converted' || req.status === 'lost'
  const st = STATUS[req.status] || STATUS.new
  const overdue = req.deadline && !closed ? new Date(`${req.deadline}T23:59:59`).getTime() < Date.now() : false
  const who = req.client ? [req.client.code, req.client.name].filter(Boolean).join(' · ') : req.contactName || '—'
  const phone = req.client?.phone || req.contactPhone

  return (
    <div className={`px-4 sm:px-8 py-5 space-y-4 max-w-[calc(1400*var(--px))] mx-auto 2xl:max-w-none 2xl:mx-0 2xl:transition-[margin] 2xl:duration-300 2xl:ease-out ${chatOpen ? '2xl:mr-[calc(460*var(--px))]' : '2xl:mr-12'}`}>
      <Link href="/design" className="inline-flex items-center gap-2 text-sm font-medium text-slate-500 hover:text-slate-900"><ArrowLeft className="w-4 h-4" /> Dizayn navbati</Link>

      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-center gap-3.5 min-w-0">
          <span className="w-11 h-11 shrink-0 rounded-xl bg-slate-900 text-white flex items-center justify-center" aria-hidden="true"><Palette className="w-5 h-5" /></span>
          <div className="min-w-0">
            <h1 className="text-2xl font-semibold tracking-tight text-slate-900 truncate">{req.code} <span className="text-slate-300 font-normal">·</span> {req.title}</h1>
            <p className="mt-0.5 text-sm text-slate-500">Buyurtmasiz dizayn sörovi{req.creatorName ? ` · ${req.creatorName} ochgan ${dmy(req.createdAt)}` : ''}</p>
          </div>
        </div>
        <span className={cn('inline-flex items-center h-9 px-3 rounded-lg text-sm font-semibold ring-1', st.cls)}>{st.label}</span>
      </header>

      <section className="rounded-xl border border-slate-200 bg-white p-5 grid gap-5 md:grid-cols-2">
        <dl className="space-y-3 text-sm">
          <div><dt className="text-slate-500">Mijoz</dt><dd className="font-medium text-slate-900">{who}{phone ? <span className="text-slate-500 font-normal"> · {phone}</span> : null}</dd></div>
          {req.leadId && (
            <div><dt className="text-slate-500">CRM</dt><dd><Link href={`/leads?lead=${req.leadId}`} className="inline-flex items-center gap-1.5 text-sky-700 hover:underline"><PhoneCall className="w-3.5 h-3.5" /> Lidni oçiş</Link></dd></div>
          )}
          <div><dt className="text-slate-500">Dizayner</dt><dd className="font-medium text-slate-900">{req.designerName || <span className="text-slate-400 font-normal">hali olinmagan</span>}</dd></div>
          <div><dt className="text-slate-500">Muddat</dt><dd className={cn('font-medium inline-flex items-center gap-1.5', overdue ? 'text-rose-600' : 'text-slate-900')}><CalendarClock className="w-4 h-4" />{dmy(req.deadline)}{overdue && ' · kech qoldi'}</dd></div>
          {req.status === 'lost' && <div><dt className="text-slate-500">Sabab</dt><dd className="text-rose-700">{req.lostReason}</dd></div>}
          {req.order && <div><dt className="text-slate-500">Buyurtma</dt><dd><Link href={`/orders/${req.order.id}/design`} className="text-emerald-700 font-semibold hover:underline">{req.order.order_number}</Link></dd></div>}
        </dl>
        <div>
          <p className="text-sm text-slate-500 mb-1.5">Qisqa TZ</p>
          <p className="text-sm text-slate-800 whitespace-pre-wrap rounded-xl bg-violet-50/60 border border-violet-100 px-4 py-3 min-h-[calc(80*var(--px))]">{req.brief || <span className="text-slate-400">Yozilmagan — batafsili chatda</span>}</p>
        </div>
      </section>

      {/* Amallar */}
      <section className="flex flex-wrap items-center gap-2">
        {isDesigner && !closed && !req.designerId && (
          <button type="button" disabled={busy} onClick={() => void act({ action: 'take' })} className="h-11 px-4 rounded-lg bg-slate-900 hover:bg-slate-700 text-white text-sm font-semibold inline-flex items-center gap-2 disabled:opacity-50">
            <Hand className="w-4 h-4" /> Ishni oliş
          </button>
        )}
        {!isDesigner && !closed && (
          <>
            <button type="button" disabled={busy} onClick={() => void toOrder()} className="h-11 px-4 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold inline-flex items-center gap-2 disabled:opacity-50">
              <ShoppingBag className="w-4 h-4" /> Buyurtmaga aylantiriş
            </button>
            <button type="button" disabled={busy} onClick={() => void markLost()} className="h-11 px-4 rounded-lg ring-1 ring-rose-200 bg-white hover:bg-rose-50 text-rose-700 text-sm font-semibold inline-flex items-center gap-2 disabled:opacity-50">
              <XCircle className="w-4 h-4" /> Bekor — mijoz ketdi
            </button>
          </>
        )}
        {!isDesigner && req.status === 'lost' && (
          <button type="button" disabled={busy} onClick={() => void act({ action: 'reopen' })} className="h-11 px-4 rounded-lg ring-1 ring-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-sm font-semibold inline-flex items-center gap-2 disabled:opacity-50">
            <RotateCcw className="w-4 h-4" /> Qayta oçiş (mijoz qaytdi)
          </button>
        )}
        {req.status === 'approved' && !isDesigner && (
          <p className="text-sm text-emerald-700 inline-flex items-center gap-1.5"><CheckCircle2 className="w-4 h-4" /> Dizayn tasdiqlangan — mijoz rozi bölsa buyurtmaga aylantiring</p>
        )}
      </section>

      <ChatDock open={chatOpen} onOpen={() => setChatOpen(true)}>
        <DesignChat requestId={req.id} onCollapse={() => setChatOpen(false)} subtitle="TZ, savollar va variantlar — şu dizayn sörovi uçun"
          className="h-[calc(600*var(--px))] 2xl:h-full 2xl:rounded-none 2xl:border-y-0 2xl:border-r-0" />
      </ChatDock>
    </div>
  )
}
