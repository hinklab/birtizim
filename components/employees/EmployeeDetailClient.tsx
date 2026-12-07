'use client'

// Xodim sahifasi — minimal (Swiss) uslub: kartochka va soyalarsiz, ingichka chiziqlar bilan bo'lingan
// bo'limlar; yagona urg'u — brak (qizil). Admin uchun kirish amallari sarlavha yonida, matnli tugmalar.

import { useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import {
  AlertTriangle, ArrowLeft, AtSign, Ban, BookOpen, CalendarDays, Check, Clock, Copy, KeyRound, Loader2, Lock,
  MessageSquareText, Phone, ShieldCheck, Trash2, Unlock, UserRound,
} from 'lucide-react'
import { AnimatePresence, m } from 'motion/react'
import { cn } from '@/lib/utils'
import { MotionProvider } from '@/components/motion/MotionProvider'
import { listParent, longListItem, panel, sectionItem, sectionParent } from '@/lib/motion/variants'
import { Avatar, RoleIcon } from '@/components/employees/EmployeesClient'
import { ROLE_HINTS, ROLE_LABELS, fmtDateTime, type DefectRow, type EmployeeDetail } from '@/lib/employees/shared'

const textBtn = 'h-9 px-3 rounded-lg text-sm font-medium transition-colors outline-none focus-visible:ring-2 focus-visible:ring-blue-300 disabled:opacity-50'

export function EmployeeDetailClient({ initialEmployee, defects: initialDefects, canManage, canDeleteDefects = false }: {
  initialEmployee: EmployeeDetail
  defects: DefectRow[]
  canManage: boolean
  /** admin/menejer — xato yozilgan brakni o'chira oladi */
  canDeleteDefects?: boolean
}) {
  const router = useRouter()
  const [emp, setEmp] = useState(initialEmployee)
  const [defects, setDefects] = useState(initialDefects)
  const [confirmDefect, setConfirmDefect] = useState('')
  const [defectError, setDefectError] = useState('')

  /** Tasdiqdan keyin qator darhol yo'qoladi; server rad etsa — joyiga qaytadi */
  async function removeDefect(id: string) {
    const prev = defects
    setConfirmDefect('')
    setDefectError('')
    setDefects((rows) => rows.filter((r) => r.id !== id))
    try {
      const r = await fetch(`/api/defects/${id}`, { method: 'DELETE' })
      const j = await r.json().catch(() => ({}))
      if (!r.ok && r.status !== 404) throw new Error(j?.error || `HTTP ${r.status}`)
      router.refresh()
    } catch (e: any) {
      setDefects(prev)
      setDefectError(e?.message || 'Brak öçirilmadi')
    }
  }
  const [busy, setBusy] = useState<'' | 'reset' | 'block'>('')
  const [confirm, setConfirm] = useState<'' | 'reset' | 'block'>('')
  const [newPassword, setNewPassword] = useState('')
  const [copied, setCopied] = useState(false)
  const [error, setError] = useState('')

  const role = emp.position?.access_role || emp.role
  const position = emp.position?.name || ROLE_LABELS[emp.role] || emp.role
  const totalBooks = defects.reduce((s, d) => s + d.quantity, 0)

  async function act(action: 'reset-password' | 'block' | 'unblock') {
    setBusy(action === 'reset-password' ? 'reset' : 'block')
    setConfirm('')
    setError('')
    try {
      const r = await fetch(`/api/employees/${emp.id}`, {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action }),
      })
      const j = await r.json().catch(() => ({}))
      if (!r.ok) throw new Error(j?.error || `HTTP ${r.status}`)
      if (j.password) setNewPassword(j.password)
      else {
        setEmp((e) => ({ ...e, blocked: Boolean(j.blocked), is_active: !j.blocked }))
        setNewPassword('')
        router.refresh()
      }
    } catch (e: any) {
      setError(e?.message || 'Bajarilmadi')
    } finally {
      setBusy('')
    }
  }

  return (
    <MotionProvider>
    <m.div className="px-4 sm:px-8 py-8 max-w-6xl mx-auto" variants={sectionParent} initial="hidden" animate="show">
      <Link href="/employees" className="group inline-flex items-center gap-1.5 text-sm text-slate-500 hover:text-slate-900 outline-none focus-visible:underline">
        <ArrowLeft className="w-4 h-4 transition-transform duration-200 group-hover:-translate-x-0.5" aria-hidden="true" /> Xodimlar
      </Link>

      {/* 1-blok: kim (profil, kirish amallari, ma'lumotlar) */}
      <m.section variants={sectionItem} aria-label="Xodim maʼlumotlari" className="mt-5 rounded-xl border border-slate-200 bg-white p-6">
      <header className="flex flex-wrap items-center gap-x-5 gap-y-4">
        <Avatar name={emp.full_name} src={emp.avatar_url} size="lg" muted={emp.blocked} />
        <div className="min-w-0 flex-1">
          <h1 className={cn('text-2xl font-semibold tracking-tight', emp.blocked ? 'text-slate-400' : 'text-slate-900')}>{emp.full_name}</h1>
          <p className="mt-0.5 text-sm text-slate-500 flex items-center gap-1.5">
            {position}
            {emp.blocked && <><span aria-hidden="true">,</span><Lock className="w-3.5 h-3.5" aria-hidden="true" /> bloklangan</>}
          </p>
        </div>
        {canManage && emp.has_login && !confirm && (
          <div className="flex items-center gap-1">
            <button type="button" onClick={() => setConfirm('reset')} disabled={Boolean(busy)} className={cn(textBtn, 'inline-flex items-center gap-1.5 text-slate-700 hover:bg-slate-100')}>
              {busy === 'reset' ? <Loader2 className="w-4 h-4 animate-spin" /> : <KeyRound className="w-4 h-4" aria-hidden="true" />} Parolni tiklaş
            </button>
            <button type="button" onClick={() => setConfirm('block')} disabled={Boolean(busy)}
              className={cn(textBtn, 'inline-flex items-center gap-1.5', emp.blocked ? 'text-emerald-700 hover:bg-emerald-50' : 'text-rose-600 hover:bg-rose-50')}>
              {busy === 'block' ? <Loader2 className="w-4 h-4 animate-spin" /> : emp.blocked ? <Unlock className="w-4 h-4" aria-hidden="true" /> : <Ban className="w-4 h-4" aria-hidden="true" />}
              {emp.blocked ? 'Blokdan çiqariş' : 'Bloklaş'}
            </button>
          </div>
        )}
      </header>

      {/* Tasdiq / yangi parol — sarlavha ostida, kerak bo'lgandagina (silliq ochiladi va yopiladi) */}
      <AnimatePresence initial={false}>
      {confirm && (
        <m.div key="confirm" variants={panel} initial="hidden" animate="show" exit="exit"
          role="alertdialog" aria-label="Tasdiqlang" className="mt-5 flex flex-wrap items-center justify-between gap-3 border-y border-slate-200 py-3">
          <p className="text-sm text-slate-700">
            {confirm === 'reset'
              ? 'Eski parol işlamay qoladi, yangi parol yaratiladi.'
              : emp.blocked ? 'Xodim yana tizimga kira oladi.' : 'Xodim tizimga kira olmaydi. Maʼlumotlari saqlanadi.'}
          </p>
          <div className="flex gap-1">
            {/* Fokus "Bekor"da: Enter tasodifan parolni tiklab yoki xodimni bloklab yubormasin */}
            <button type="button" autoFocus onClick={() => setConfirm('')} className={cn(textBtn, 'text-slate-600 hover:bg-slate-100')}>Bekor</button>
            <button type="button" onClick={() => act(confirm === 'reset' ? 'reset-password' : emp.blocked ? 'unblock' : 'block')}
              className={cn(textBtn, 'bg-slate-900 text-white hover:bg-slate-700')}>
              {confirm === 'reset' ? 'Parolni tiklaş' : emp.blocked ? 'Blokdan çiqariş' : 'Bloklaş'}
            </button>
          </div>
        </m.div>
      )}
      {newPassword && (
        <m.div key="password" variants={panel} initial="hidden" animate="show" exit="exit"
          className="mt-5 flex items-center justify-between gap-3 border-y border-slate-200 py-3">
          <p className="text-sm text-slate-600">Yangi parol (faqat hozir körinadi): <span className="ml-1 font-mono font-semibold text-slate-900 select-all">{newPassword}</span></p>
          <button type="button" aria-label="Parolni nusxalaş"
            onClick={async () => { try { await navigator.clipboard.writeText(newPassword); setCopied(true); setTimeout(() => setCopied(false), 1800) } catch {} }}
            className="w-9 h-9 rounded-lg flex items-center justify-center text-slate-500 hover:bg-slate-100 outline-none focus-visible:ring-2 focus-visible:ring-blue-300">
            {copied ? <Check className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4" />}
          </button>
        </m.div>
      )}
      </AnimatePresence>
      {error && <p role="alert" className="mt-3 text-sm text-rose-600">{error}</p>}

      {/* Ma'lumotlar */}
      <dl className="mt-6 grid grid-cols-2 sm:grid-cols-4 gap-6 border-t border-slate-100 pt-5 text-sm">
        <div><dt className="flex items-center gap-1.5 text-slate-500"><AtSign className="w-3.5 h-3.5" aria-hidden="true" />Login</dt><dd className="mt-1 text-slate-900">{emp.login || '—'}</dd></div>
        <div><dt className="flex items-center gap-1.5 text-slate-500"><Phone className="w-3.5 h-3.5" aria-hidden="true" />Telefon</dt><dd className="mt-1 text-slate-900 tabular-nums">{emp.phone || '—'}</dd></div>
        <div><dt className="flex items-center gap-1.5 text-slate-500"><CalendarDays className="w-3.5 h-3.5" aria-hidden="true" />Qöşilgan</dt><dd className="mt-1 text-slate-900 tabular-nums">{fmtDateTime(emp.created_at).slice(0, 10)}</dd></div>
        <div><dt className="flex items-center gap-1.5 text-slate-500"><ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />Ruxsat</dt><dd className="mt-1 flex items-center gap-2 text-slate-900" title={ROLE_HINTS[role]}><RoleIcon role={role} />{ROLE_LABELS[role] || role}</dd></div>
      </dl>
      </m.section>

      {/* 2-blok: braklar */}
      <m.section variants={sectionItem} className="mt-5 rounded-xl border border-slate-200 bg-white overflow-hidden" aria-labelledby="defects-h">
        <div className="flex items-baseline justify-between gap-4 px-6 py-4 bg-slate-50/80 border-b border-slate-200">
          <h2 id="defects-h" className="flex items-center gap-2 text-base font-semibold text-slate-900">
            <AlertTriangle className={cn('w-4 h-4', totalBooks ? 'text-rose-500' : 'text-slate-400')} aria-hidden="true" /> Braklar
          </h2>
          <p className="text-sm text-slate-500 tabular-nums">
            {totalBooks > 0 ? <><span className="font-semibold text-rose-600">{totalBooks}</span> kitob, {defects.length} holat</> : 'Brak yozilmagan'}
          </p>
        </div>
        {defectError && <p role="alert" className="px-6 pt-3 text-sm text-rose-600">{defectError}</p>}
        {defects.length > 0 && (
          <m.ul className="divide-y divide-slate-100" variants={listParent}>
            <AnimatePresence>
            {defects.map((d, i) => (
              <m.li key={d.id} custom={i} variants={longListItem} exit={{ opacity: 0, scale: 0.98, transition: { duration: 0.15 } }}
                className="group/row relative flex items-start gap-4 px-6 py-4">
                <span className="w-10 shrink-0 text-right text-lg font-semibold text-rose-600 tabular-nums leading-6">{d.quantity}</span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-1.5 text-sm text-slate-900">
                    <BookOpen className="w-3.5 h-3.5 text-slate-400 shrink-0" aria-hidden="true" />
                    <span className="truncate"><span className="font-medium">{d.order_number || 'Buyurtma'}</span>{d.book_title ? `, ${d.book_title}` : ''}</span>
                  </span>
                  {d.note && (
                    <span className="flex items-start gap-1.5 mt-1 text-sm text-slate-600">
                      <MessageSquareText className="w-3.5 h-3.5 mt-0.5 text-slate-400 shrink-0" aria-hidden="true" />{d.note}
                    </span>
                  )}
                </span>
                <span className="shrink-0 text-right text-xs text-slate-400 tabular-nums space-y-0.5">
                  <span className="flex items-center justify-end gap-1"><Clock className="w-3 h-3" aria-hidden="true" />{fmtDateTime(d.created_at)}</span>
                  {d.marked_by_email && <span className="flex items-center justify-end gap-1"><UserRound className="w-3 h-3" aria-hidden="true" />{d.marked_by_email.replace(/@bookfactory\.uz$/, '')}</span>}
                </span>
                {canDeleteDefects && (
                  confirmDefect === d.id ? (
                    <span role="alertdialog" aria-label="Brakni öçirişni tasdiqlang" className="shrink-0 flex items-center gap-1">
                      <span className="text-sm text-slate-700 mr-1">Öçirilsinmi?</span>
                      <button type="button" onClick={() => setConfirmDefect('')}
                        className={cn(textBtn, 'h-8 px-2.5 text-slate-600 hover:bg-slate-100')}>Yöq</button>
                      <button type="button" onClick={() => removeDefect(d.id)}
                        className={cn(textBtn, 'h-8 px-2.5 text-rose-600 ring-1 ring-rose-200 hover:bg-rose-50')}>Ha, öçiriş</button>
                    </span>
                  ) : (
                    <button type="button" onClick={() => { setConfirmDefect(d.id); setDefectError('') }}
                      aria-label={`${d.order_number || 'Buyurtma'} brakini öçiriş`} title="Brakni öçiriş"
                      className="shrink-0 w-8 h-8 -my-1 rounded-lg flex items-center justify-center text-slate-300 hover:text-rose-600 hover:bg-rose-50 opacity-60 group-hover/row:opacity-100 focus-visible:opacity-100 transition outline-none focus-visible:ring-2 focus-visible:ring-blue-300">
                      <Trash2 className="w-4 h-4" aria-hidden="true" />
                    </button>
                  )
                )}
              </m.li>
            ))}
            </AnimatePresence>
          </m.ul>
        )}
      </m.section>
    </m.div>
    </MotionProvider>
  )
}
