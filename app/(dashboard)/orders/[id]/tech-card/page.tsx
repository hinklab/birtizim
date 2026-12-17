'use client'

import { useParams } from 'next/navigation'

// Kitob texnik ko'rsatkichi — Excel kartasining saytdagi, chop etiladigan nusxasi.
// Buyurtmadagi har bir kitob uchun alohida karta (chop etishda har biri alohida varaqda).
// Har guruhda barcha variantlar ko'rinadi, tanlangani belgilanadi (qog'ozda ham o'qiladi).

import { formatDate } from '@/lib/utils/format'
import { useEffect, useState } from 'react'
import Link from 'next/link'
import { ArrowLeft, Check, Loader2, Printer } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { cn } from '@/lib/utils'
import { formatClientLabel } from '@/lib/orders/displayNumber'
import { useDashboardUser } from '@/components/layout/dashboard-shell'
import { claimForDesign } from '@/lib/orders/designerClaim'
import {
  BINDINGS, BOOK_TYPES, COVER_PAPERS, COVER_SOURCES, COVER_TYPES, FORMATS, HARD_BINDINGS, LAMINATIONS, PAPERS, PRINTERS, isHardCover, isNoCover,
  READING_SIDES, SIGNATURES, STAPLE_SIDES, STITCHINGS, parseSpec, spineFromSpec, bookPages, isBooklet, usesTermokley, type BookSpec,
  BEGOVKA_OFFSET_MM, begovkaMm,
} from '@/lib/orders/bookSpec'

type ItemRow = { id: string; name: string; quantity: number | null; spec: unknown }

/** Chop etish varag'i: A5 (mm) */
const A5_MM = { w: 148, h: 210, margin: 6 }
type OrderRow = {
  id: string
  order_number: string
  created_at: string
  deadline: string | null
  hashtags: string[] | null
  client: any
  order_items: ItemRow[] | null
  /** Buyurtmani yozgan xodim */
  creator?: { full_name: string | null } | null
}

function OptionRow({ label, options, value }: { label: string; options: readonly { value: string; label: string }[]; value?: string }) {
  return (
    <div className="border-t border-slate-300 first:border-t-0">
      <p className="px-3 pt-2 text-xs font-semibold text-slate-600">{label}</p>
      <div className="flex flex-wrap gap-x-5 gap-y-1 px-3 pb-2 pt-1">
        {options.map((o) => {
          const on = value === o.value
          return (
            <span key={o.value} className={cn('inline-flex items-center gap-1.5 text-sm', on ? 'font-semibold text-slate-900' : 'text-slate-400')}>
              <span className={cn('w-4 h-4 border-2 rounded-sm flex items-center justify-center', on ? 'border-slate-900 bg-slate-900' : 'border-slate-300')} aria-hidden="true">
                {on && <Check className="w-3 h-3 text-white" />}
              </span>
              {o.label}
              {on && <span className="sr-only">(tanlangan)</span>}
            </span>
          )
        })}
      </div>
    </div>
  )
}

function BookTechCard({
  order, item, index, total, canEditSpine,
}: {
  order: OrderRow
  item: ItemRow
  index: number
  total: number
  canEditSpine: boolean
}) {
  const [spec, setSpec] = useState<BookSpec>(() => parseSpec(item.spec))
  // Saqlangan karishok; bo'lmasa bet sonidan jadval bo'yicha hisoblangani
  const autoSpine = spineFromSpec(spec)
  const realPages = bookPages(spec)
  const [spine, setSpine] = useState(spec.spineMm ? String(spec.spineMm) : autoSpine ? String(autoSpine) : '')
  const [saving, setSaving] = useState(false)
  const [msg, setMsg] = useState('')
  const date = formatDate(order.created_at)

  async function saveSpine() {
    setSaving(true)
    setMsg('')
    try {
      const res = await fetch(`/api/orders/${order.id}/spec`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ itemId: item.id, spineMm: spine.trim() === '' ? null : Number(spine.replace(',', '.')) }),
      })
      const json = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(json?.error || `HTTP ${res.status}`)
      setSpec((s) => ({ ...s, spineMm: json.spineMm }))
      setMsg('Karişok saqlandi')
    } catch (e: any) {
      setMsg(e?.message || 'Saqlanmadi')
    } finally {
      setSaving(false)
    }
  }

  const spineId = `spine-${item.id}`
  // Begovka — ekrandagi karişok qiymatidan (yozilayotganda darhol yangilanadi), bölmasa saqlangani/avtomatik
  const typedSpine = spine.trim() === '' ? null : Number(spine.replace(',', '.'))
  // Prujina — begovka yo'q (needsBegovka); o'lcham "—"
  const begovka = spec.binding === 'prujina' ? null
    : begovkaMm(spec.coverPaper, canEditSpine && typedSpine != null && Number.isFinite(typedSpine) ? typedSpine : (spec.spineMm ?? autoSpine))
  return (
    <article className="tech-card rounded-xl border-2 border-slate-900 bg-white text-slate-900" aria-label={`${spec.title || item.name}: texnik körsatkiç`}>
      {/* Sarlavha: chapda logo, o'rtada nom — balandligi oldingidek (A5 bitta varaqqa sig'adi) */}
      <h2 className="relative flex items-center justify-center text-lg font-bold py-2 px-3 border-b-2 border-slate-900">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/brand/birtizim-logo.svg" alt="1tizim" className="absolute left-3 top-1/2 -translate-y-1/2 h-6 w-auto" />
        <span>Kitob texnik körsatkiçi{total > 1 ? ` (${index + 1}/${total})` : ''}</span>
      </h2>

      <dl className="grid grid-cols-2 text-sm">
        <div className="px-3 py-2 border-b border-r border-slate-300"><dt className="text-xs text-slate-600">Buyurtma raqami</dt><dd className="font-semibold">{order.order_number}{order.creator?.full_name ? <span className="font-normal text-xs text-slate-600"> · yozgan: {order.creator.full_name}</span> : null}</dd></div>
        <div className="px-3 py-2 border-b border-slate-300"><dt className="text-xs text-slate-600">Kitob soni</dt><dd className="font-semibold">{item.quantity ?? '—'}</dd></div>
        <div className="px-3 py-2 border-b border-slate-300 col-span-2"><dt className="text-xs text-slate-600">Mijoz</dt><dd className="font-semibold">{formatClientLabel(order.client, order.hashtags?.[0] || '—')}</dd></div>
        <div className="px-3 py-2 border-b border-slate-300 col-span-2"><dt className="text-xs text-slate-600">Kitob nomi</dt><dd className="font-semibold">{spec.title || item.name || '—'}</dd></div>
        <div className="col-span-2 grid grid-cols-[1fr_1.4fr_1fr]">
          <div className="px-3 py-2 border-b border-r border-slate-300"><dt className="text-xs text-slate-600">Sahifalar</dt><dd className="font-semibold">{realPages ?? '—'}{isBooklet(spec) && spec.pages ? <span className="font-normal text-xs text-slate-600"> (booklet: {spec.pages} × 2)</span> : null}</dd></div>
          <div className="px-3 py-2 border-b border-r border-slate-300">
            <dt className="text-xs text-slate-600">Karişok (mm)</dt>
            <dd className="font-semibold">
              {/* Ekranda: tahrirlaş maydoni yoki matn; çop etişda — FAQAT print-only qiymat (oldin matn ham çiqib "12.112.1" bölardi) */}
              {canEditSpine ? (
                <span className="no-print-inline flex items-center gap-2">
                  <label htmlFor={spineId} className="sr-only">Karişok, mm</label>
                  <input id={spineId} type="text" inputMode="decimal" value={spine} onChange={(e) => setSpine(e.target.value)}
                    placeholder="masalan 12" className="w-20 h-8 px-2 rounded-lg border-2 border-slate-200 bg-white text-slate-900 placeholder:text-slate-400 text-sm font-normal outline-none focus:border-slate-400" />
                  <button type="button" onClick={saveSpine} disabled={saving}
                    className="h-8 px-3 rounded-lg bg-slate-900 text-white text-xs font-semibold disabled:opacity-50">
                    {saving ? 'Saqlanmoqda…' : 'Saqlaş'}
                  </button>
                </span>
              ) : <span className="no-print-inline">{spec.spineMm ?? autoSpine ?? '—'}</span>}
              <span className="print-only">{spec.spineMm ?? autoSpine ?? ''}</span>
            </dd>
            {msg && <p role="status" className="no-print text-xs mt-1 text-slate-600">{msg}</p>}
          </div>
          <div className="px-3 py-2 border-b border-slate-300" title={`Qoğoz eni/2 + karişok/2 + ${BEGOVKA_OFFSET_MM}`}>
            <dt className="text-xs text-slate-600">Begovka (mm)</dt>
            <dd className="font-semibold tabular-nums">{begovka != null ? begovka : '—'}</dd>
          </div>
        </div>
      </dl>

      <OptionRow label="Printer" options={PRINTERS} value={spec.printer} />
      <OptionRow label="Kitob turi" options={BOOK_TYPES} value={spec.bookType} />
      <OptionRow label="Kitob formati" options={FORMATS} value={spec.format} />
      <OptionRow label="Qoğoz formati va grami" options={PAPERS} value={spec.paper} />
      <OptionRow label="Muqova turi" options={COVER_TYPES} value={spec.coverType || 'soft'} />
      {!isNoCover(spec) && <>
      {/* Muqova fayli (PDF içida / Dizayn kerak) va dizayn TZ — faqat ekranda; bosma varağiga kerak emas */}
      <div className="no-print">
        <OptionRow label="Muqova fayli" options={COVER_SOURCES} value={spec.coverSource} />
      </div>
      {spec.coverSource === 'design' && (spec.coverBrief || spec.coverBriefMedia) && (
        <div className="no-print px-3 py-2 border-t border-slate-300 text-sm">
          <p className="text-xs text-slate-600">Dizayn texnik buyruği</p>
          {spec.coverBrief && <p className="font-medium whitespace-pre-wrap">{spec.coverBrief}</p>}
          {spec.coverBriefMedia && (
            <p className="text-xs font-semibold text-violet-700 mt-0.5">+ Audio/video izoh biriktirilgan (Dizayn fayllarida)</p>
          )}
        </div>
      )}
      <OptionRow label="Muqova turi va formati" options={COVER_PAPERS} value={spec.coverPaper} />
      <OptionRow label="Muqova laminatsiyasi" options={LAMINATIONS} value={spec.lamination} />
      {isHardCover(spec) ? (
        <>
          <OptionRow label="Içki qism (tashqi sehda)" options={HARD_BINDINGS} value={spec.hardBinding || 'nitko'} />
          <OptionRow label="Daftar (sahifa)" options={SIGNATURES} value={spec.signature} />
        </>
      ) : <OptionRow label="Termokley / Prujina" options={BINDINGS} value={spec.binding} />}
      {usesTermokley(spec) && (
        <>
          <OptionRow label="Tikilişi" options={STITCHINGS} value={spec.stitching} />
          {spec.stitching === 'nitko' && <OptionRow label="Daftar (sahifa)" options={SIGNATURES} value={spec.signature} />}
          {spec.stitching === 'stepler' && <OptionRow label="Daftar (tikiş joyi)" options={STAPLE_SIDES} value={spec.stapleSide} />}
        </>
      )}
      </>}
      <OptionRow label="Yiğilişi" options={READING_SIDES} value={spec.readingSide} />

      <p className="px-3 py-2 border-t-2 border-slate-900 text-sm">
        <span className="text-xs text-slate-600">Sana: </span><span className="font-semibold">{date}</span>
        {order.deadline && <><span className="text-xs text-slate-600"> · Kerakli sana: </span><span className="font-semibold">{formatDate(order.deadline)}</span></>}
      </p>
    </article>
  )
}

export default function TechCardPage() {
  // Next 15: sahifa params — Promise; brauzer komponentida useParams() (React 19 shart emas, Tizim 9)
  const params = useParams<{ id: string }>()
  const supabase = createClient()
  const [order, setOrder] = useState<OrderRow | null>(null)
  const [loading, setLoading] = useState(true)
  // Rol — layout aniqlagani (eskirgan localStorage emas)
  const role = (useDashboardUser()?.role || '').toLowerCase()

  // ── A5 chop etish: har bir karta bitta A5 varaqqa (148×210 mm, chetlari 6 mm) sig'diriladi.
  // Chop etishdan oldin karta A5 ish maydoni kengligida o'lchanadi; balandligi sig'masa — proporsional
  // kichraytiriladi (zoom). Chop etishdan keyin asl holiga qaytadi.
  useEffect(() => {
    const PX_PER_MM = 96 / 25.4
    const availW = (A5_MM.w - 2 * A5_MM.margin) * PX_PER_MM
    // 3% zaxira: kichraytirilganda matn chiziqli o'zgarmaydi, printer chetlari ham biroz farq qiladi
    const availH = (A5_MM.h - 2 * A5_MM.margin) * PX_PER_MM * 0.95
    const cards = () => Array.from(document.querySelectorAll<HTMLElement>('.tech-card'))
    const fit = () => {
      for (const card of cards()) {
        card.style.zoom = ''
        // Kichraytirilganda karta kengroq yoziladi va balandligi o'zgaradi — kenglikni bir necha marta
        // aniqlashtiramiz, oxirida HAR DOIM yakuniy kenglikda qayta o'lchab masshtabni hisoblaymiz
        let w = availW
        for (let i = 0; i < 4; i++) {
          card.style.width = `${w}px`
          // offsetHeight — ramka (border) bilan birga; scrollHeight ramkani hisoblamaydi
          const s = availH / card.offsetHeight
          if (s >= 1) break
          w = availW / s
        }
        card.style.width = `${w}px`
        const scale = Math.min(1, availW / w, availH / card.offsetHeight)
        card.style.zoom = String(Math.floor(scale * 1000) / 1000)
      }
    }
    const reset = () => {
      for (const card of cards()) { card.style.zoom = ''; card.style.width = '' }
    }
    window.addEventListener('beforeprint', fit)
    window.addEventListener('afterprint', reset)
    return () => {
      window.removeEventListener('beforeprint', fit)
      window.removeEventListener('afterprint', reset)
    }
  }, [])

  useEffect(() => {
    supabase
      .from('orders')
      .select('id, order_number, stage, created_at, deadline, hashtags, client:clients(*), order_items(id, name, quantity, spec), creator:employees!manager_id(full_name)')
      .eq('id', params.id)
      .maybeSingle()
      .then(({ data }) => {
        if (data) setOrder(data as unknown as OrderRow)
        // Dizayner "PDF buyurtma"dagi buyurtmani ochdi — avtomatik "Dizayn TY" ga
        if (data && role === 'designer' && (data as { stage?: string }).stage === 'reception') void claimForDesign(params.id)
        setLoading(false)
      })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params.id])

  if (loading) {
    return (
      <div className="min-h-[60vh] flex items-center justify-center" role="status" aria-label="Yuklanmoqda">
        <Loader2 className="w-7 h-7 animate-spin text-blue-600" />
      </div>
    )
  }
  if (!order) return <p className="p-6 text-slate-600">Buyurtma topilmadi.</p>

  const items = (order.order_items || []).filter((i) => i.spec)
  if (items.length === 0) {
    return (
      <div className="p-6 space-y-3">
        <p className="text-slate-700">Bu buyurtmada kitob texnik körsatkiçi yöq (eski yoki kitob bölmagan buyurtma).</p>
        <Link href="/dashboard" className="text-blue-700 hover:underline">Taxtaga qaytiş</Link>
      </div>
    )
  }

  const canEditSpine = ['admin', 'manager', 'designer'].includes(role)

  return (
    <div className="tech-card-page p-4 sm:p-6 max-w-3xl mx-auto">
      {/* Faqat shu sahifa: printerga A5 varaq; sahifa chetlari va kartalar orasidagi bo'shliq olib tashlanadi */}
      <style>{`@media print {
        /* margin 0 — brauzer sana/URL sarlavhalarini chiqara olmaydi (ular joy olib kartani 2-betga surardi);
           6 mm chet sahifaning o'zida beriladi */
        @page { size: A5 portrait; margin: 0; }
        .tech-card-page { padding: 0 !important; margin: 0 !important; max-width: none !important; }
        .tech-card-page .space-y-6 > * { margin-top: 0 !important; }
        .tech-card { overflow: hidden; margin: ${A5_MM.margin}mm !important; }
        .tech-card { border-width: 1.5px !important; }
        /* Brauzer chop etişda fon ranglarini tashlab yuboradi — tanlangan katakning qora foni va oq ✓ belgisi
           yöqolib, hamma katak böş körinardi. Karta ekrandagidek aniq ranglarda chop etilsin */
        .tech-card, .tech-card * { -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
      }`}</style>
      <div className="no-print flex items-center justify-between gap-3 mb-4">
        <Link href={`/dashboard?highlight=${order.id}`} className="inline-flex items-center gap-2 text-sm font-medium text-slate-500 hover:text-slate-900 transition-colors">
          <ArrowLeft className="w-4 h-4" aria-hidden="true" /> Taxtaga qaytiş
        </Link>
        <div className="flex items-center gap-3">
          {items.length > 1 && <span className="text-sm text-slate-500 tabular-nums">{items.length} ta kitob</span>}
          <button type="button" onClick={() => window.print()}
            className="h-10 px-4 rounded-lg bg-slate-900 hover:bg-slate-700 text-white text-sm font-medium inline-flex items-center gap-1.5 transition-colors">
            <Printer className="w-4 h-4" aria-hidden="true" /> {items.length > 1 ? 'Hammasini çop etiş (A5)' : 'Çop etiş (A5)'}
          </button>
        </div>
      </div>

      <h1 className="sr-only">{order.order_number} — kitob texnik körsatkiçlari</h1>
      <div className="space-y-6">
        {items.map((item, i) => (
          <BookTechCard key={item.id} order={order} item={item} index={i} total={items.length} canEditSpine={canEditSpine} />
        ))}
      </div>
    </div>
  )
}
