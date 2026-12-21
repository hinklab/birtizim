'use client'

// Yangi xodim — minimal oyna. Ism, telefon, login, lavozim. Parol tasodifiy yaratiladi va FAQAT
// yakuniy oynada bir marta ko'rsatiladi; xodim keyin uni Profil sahifasidan o'zi almashtiradi.

import { PhoneInput } from '@/components/ui/phone-input'
import { useEffect, useRef, useState } from 'react'
import { Check, Copy, Loader2, Plus, X } from 'lucide-react'
import { AnimatePresence, m } from 'motion/react'
import { Modal } from '@/components/ui/modal'
import { cn } from '@/lib/utils'
import { ROLE_HINTS, ROLE_LABELS, type Position } from '@/lib/employees/shared'
import { RolePills } from '@/components/employees/RolePicker'

const LOGIN_RE = /^[a-z0-9][a-z0-9._-]{2,31}$/

/** "Ali Valiyev" → "ali.valiyev" (lotin, kichik harf) */
function suggestLogin(name: string) {
  const map: Record<string, string> = { ö: 'o', ğ: 'g', ş: 'sh', ç: 'ch', ʻ: '', ʼ: '', "'": '', 'ı': 'i' }
  return name.toLowerCase().trim().split('').map((c) => map[c] ?? c).join('')
    .replace(/[^a-z0-9\s.-]/g, '').trim().split(/\s+/).slice(0, 2).join('.').slice(0, 32)
}

const field = 'w-full h-11 px-3.5 rounded-lg border bg-white text-sm text-slate-900 placeholder:text-slate-400 outline-none transition-colors focus:border-blue-500 focus:ring-2 focus:ring-blue-100'

function CopyRow({ label, value }: { label: string; value: string }) {
  const [done, setDone] = useState(false)
  return (
    <div className="flex items-center justify-between gap-3 px-4 py-3">
      <div className="min-w-0">
        <p className="text-xs text-slate-500">{label}</p>
        <p className="font-mono text-sm font-semibold text-slate-900 select-all break-all">{value}</p>
      </div>
      <button type="button" aria-label={`${label}ni nusxalaş`}
        onClick={async () => { try { await navigator.clipboard.writeText(value); setDone(true); setTimeout(() => setDone(false), 1800) } catch {} }}
        className="shrink-0 w-10 h-10 rounded-lg flex items-center justify-center text-slate-500 hover:bg-slate-100 hover:text-slate-900 focus-visible:ring-2 focus-visible:ring-blue-300 outline-none">
        {done ? <Check className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4" />}
      </button>
    </div>
  )
}

export function NewEmployeeModal({ positions, onPositionAdded, onClose, onCreated }: {
  /** Lavozimlar oldindan (sahifa bilan) keladi — oyna ochilishi bilan darhol ko'rinadi */
  positions: Position[]
  onPositionAdded: (p: Position) => void
  onClose: () => void
  onCreated: () => void
}) {
  const [fullName, setFullName] = useState('')
  const [phone, setPhone] = useState('')
  const [login, setLogin] = useState('')
  const [loginTouched, setLoginTouched] = useState(false)
  const [loginBlurred, setLoginBlurred] = useState(false)
  const [positionId, setPositionId] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [created, setCreated] = useState<{ name: string; login: string; password: string } | null>(null)

  // Yangi lavozim (shu oynaning ichida)
  const [addingPos, setAddingPos] = useState(false)
  const [posName, setPosName] = useState('')
  const [posSaving, setPosSaving] = useState(false)
  const posNameRef = useRef<HTMLInputElement>(null)
  const nameRef = useRef<HTMLInputElement>(null)

  useEffect(() => { const t = setTimeout(() => nameRef.current?.focus(), 60); return () => clearTimeout(t) }, [])
  useEffect(() => { if (!loginTouched) setLogin(suggestLogin(fullName)) }, [fullName, loginTouched])
  useEffect(() => { if (addingPos) posNameRef.current?.focus() }, [addingPos])

  const loginError = loginBlurred && login && !LOGIN_RE.test(login)
    ? "3–32 belgi: kiçik lotin harflari, raqam, nuqta, '-' yoki '_'"
    : ''
  const selected = positions.find((p) => p.id === positionId)
  const canSubmit = fullName.trim().length >= 2 && LOGIN_RE.test(login) && Boolean(positionId) && !saving

  async function addPosition() {
    setPosSaving(true)
    setError('')
    try {
      const r = await fetch('/api/employees/positions', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        // Faqat nom — ruxsat darajasi alohida tanlanmaydi (yangi lavozim: oddiy ishchi ruxsati)
        body: JSON.stringify({ name: posName, accessRole: 'worker' }),
      })
      const j = await r.json().catch(() => ({}))
      if (!r.ok) throw new Error(j?.error || `HTTP ${r.status}`)
      onPositionAdded(j.position)
      setPositionId(j.position.id)
      setAddingPos(false)
      setPosName('')
    } catch (e: any) {
      setError(e?.message || 'Lavozim qöşilmadi')
    } finally {
      setPosSaving(false)
    }
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setLoginBlurred(true)
    if (!canSubmit) return
    setSaving(true)
    setError('')
    try {
      const r = await fetch('/api/employees', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ fullName, phone, login, positionId }),
      })
      const j = await r.json().catch(() => ({}))
      if (!r.ok) throw new Error(j?.error || `HTTP ${r.status}`)
      setCreated({ name: fullName.trim(), login: j.login, password: j.password })
      onCreated()
    } catch (e: any) {
      setError(e?.message || 'Xodim yaratilmadi')
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal isOpen onClose={saving ? () => {} : onClose} contentClassName="bg-white rounded-2xl w-full max-w-[calc(520*var(--px))] shadow-2xl max-h-[92dvh] flex flex-col">
      <AnimatePresence mode="wait" initial={false}>
      {created ? (
        // ── Yaratildi ── (forma so'nib, shu ekran pastdan chiqadi; ✓ prujina bilan "otilib" chiqadi)
        <m.div key="done" className="p-6 sm:p-7"
          initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>
          <div className="flex flex-col items-center text-center">
            <m.span className="w-12 h-12 rounded-full bg-emerald-100 text-emerald-600 flex items-center justify-center" aria-hidden="true"
              initial={{ scale: 0.4, opacity: 0 }} animate={{ scale: 1, opacity: 1 }}
              transition={{ type: 'spring', stiffness: 500, damping: 18, delay: 0.08 }}>
              <Check className="w-6 h-6" strokeWidth={2.5} />
            </m.span>
            <h2 className="mt-4 text-lg font-semibold text-slate-900">{created.name} qöşildi</h2>
            <p className="mt-1 text-sm text-slate-500 max-w-xs">Kiriş maʼlumotlarini xodimga bering. Parol faqat hozir körinadi.</p>
          </div>
          <div className="mt-6 rounded-xl border border-slate-200 divide-y divide-slate-100">
            <CopyRow label="Login" value={created.login} />
            <CopyRow label="Parol" value={created.password} />
          </div>
          <p className="mt-3 text-xs text-slate-500 text-center">Xodim kirgaç parolni Profil sahifasidan özi almaştiradi.</p>
          <button type="button" onClick={onClose} autoFocus
            className="mt-6 w-full h-11 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold focus-visible:ring-2 focus-visible:ring-blue-300 focus-visible:ring-offset-2 outline-none">
            Tayyor
          </button>
        </m.div>
      ) : (
        <m.form key="form" onSubmit={submit} noValidate className="flex flex-col min-h-0"
          exit={{ opacity: 0, transition: { duration: 0.12 } }}>
          {/* ── Sarlavha ── */}
          <div className="flex items-start justify-between gap-4 px-6 pt-6 pb-4">
            <div>
              <h2 className="text-lg font-semibold text-slate-900">Yangi xodim</h2>
              <p className="mt-0.5 text-sm text-slate-500">Login va parol avtomatik yaratiladi.</p>
            </div>
            <button type="button" onClick={onClose} disabled={saving} aria-label="Oynani yopiş"
              className="-mr-2 -mt-1 w-10 h-10 rounded-lg flex items-center justify-center text-slate-400 hover:text-slate-700 hover:bg-slate-100 focus-visible:ring-2 focus-visible:ring-blue-300 outline-none">
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* ── Maydonlar ── */}
          <div className="px-6 pb-6 space-y-5 overflow-y-auto">
            <div>
              <label htmlFor="emp-name" className="block text-sm font-medium text-slate-800 mb-1.5">Ism-familiya</label>
              <input id="emp-name" ref={nameRef} value={fullName} onChange={(e) => setFullName(e.target.value)} autoComplete="off"
                placeholder="Ism Familiya" className={cn(field, 'border-slate-200')} />
            </div>

            <div className="grid gap-5 sm:grid-cols-2">
              <div>
                <label htmlFor="emp-phone" className="block text-sm font-medium text-slate-800 mb-1.5">
                  Telefon <span className="font-normal text-slate-400">(ixtiyoriy)</span>
                </label>
                <PhoneInput id="emp-phone" value={phone} onValueChange={setPhone} className={cn(field, 'border-slate-200 tabular-nums')} />
              </div>
              <div>
                <label htmlFor="emp-login" className="block text-sm font-medium text-slate-800 mb-1.5">Login</label>
                <div className="relative">
                  <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 text-sm pointer-events-none" aria-hidden="true">@</span>
                  <input id="emp-login" value={login} autoComplete="off" spellCheck={false}
                    onChange={(e) => { setLoginTouched(true); setLogin(e.target.value.toLowerCase().replace(/\s+/g, '')) }}
                    onBlur={() => setLoginBlurred(true)}
                    aria-invalid={Boolean(loginError)} aria-describedby={loginError ? 'emp-login-err' : 'emp-login-hint'}
                    placeholder="Ism Familiya"
                    className={cn(field, 'pl-8', loginError ? 'border-rose-400 focus:border-rose-500 focus:ring-rose-100' : 'border-slate-200')} />
                </div>
                {loginError
                  ? <p id="emp-login-err" className="mt-1.5 text-xs text-rose-600">{loginError}</p>
                  : <p id="emp-login-hint" className="mt-1.5 text-xs text-slate-500">Ismdan taklif qilindi</p>}
              </div>
            </div>

            <div>
              <p id="emp-pos-label" className="text-sm font-medium text-slate-800 mb-2">Lavozim</p>
              <RolePills name="position" label="Lavozim" value={positionId} onChange={setPositionId}
                options={positions.map((p) => ({ value: p.id, title: p.name, role: p.access_role }))}>
                {!addingPos && (
                  <button type="button" onClick={() => setAddingPos(true)}
                    className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-full border border-dashed border-slate-300 text-sm text-slate-600 hover:border-slate-500 hover:text-slate-900 focus-visible:ring-2 focus-visible:ring-blue-300 outline-none">
                    <Plus className="w-4 h-4" aria-hidden="true" /> Yangi lavozim
                  </button>
                )}
              </RolePills>
              {selected && !addingPos && (
                <p className="mt-2 text-xs text-slate-500">
                  {ROLE_LABELS[selected.access_role]} ruxsati: {ROLE_HINTS[selected.access_role]?.toLowerCase()}
                </p>
              )}

              {addingPos && (
                <div className="mt-3 rounded-xl bg-slate-50 p-4 space-y-3">
                  <div>
                    <label htmlFor="pos-name" className="block text-sm font-medium text-slate-800 mb-1.5">Lavozim nomi</label>
                    <input id="pos-name" ref={posNameRef} value={posName} onChange={(e) => setPosName(e.target.value)}
                      onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); if (posName.trim().length >= 2) addPosition() } }}
                      placeholder="Tikuvçi" className={cn(field, 'border-slate-200')} />
                  </div>
                  <div className="flex justify-end gap-2 pt-1">
                    <button type="button" onClick={() => setAddingPos(false)}
                      className="h-9 px-3.5 rounded-lg text-sm font-medium text-slate-600 hover:bg-white focus-visible:ring-2 focus-visible:ring-blue-300 outline-none">Bekor</button>
                    <button type="button" onClick={addPosition} disabled={posSaving || posName.trim().length < 2}
                      className="h-9 px-3.5 rounded-lg bg-slate-900 hover:bg-slate-800 disabled:opacity-40 text-white text-sm font-medium inline-flex items-center gap-1.5 focus-visible:ring-2 focus-visible:ring-blue-300 outline-none">
                      {posSaving && <Loader2 className="w-4 h-4 animate-spin" />} Lavozimni qöşiş
                    </button>
                  </div>
                </div>
              )}
            </div>

            {error && <p role="alert" className="text-sm text-rose-600">{error}</p>}
          </div>

          {/* ── Pastki qism ── */}
          <div className="flex items-center justify-end gap-2 px-6 py-4 border-t border-slate-100">
            <button type="button" onClick={onClose} disabled={saving}
              className="h-11 px-4 rounded-xl text-sm font-medium text-slate-600 hover:bg-slate-100 focus-visible:ring-2 focus-visible:ring-blue-300 outline-none">
              Bekor qiliş
            </button>
            <button type="submit" disabled={!canSubmit}
              className="h-11 px-5 rounded-xl bg-slate-900 hover:bg-slate-700 disabled:bg-slate-200 disabled:text-slate-400 text-white text-sm font-semibold inline-flex items-center gap-2 focus-visible:ring-2 focus-visible:ring-blue-300 focus-visible:ring-offset-2 outline-none">
              {saving && <Loader2 className="w-4 h-4 animate-spin" />} Xodimni qöşiş
            </button>
          </div>
        </m.form>
      )}
      </AnimatePresence>
    </Modal>
  )
}
