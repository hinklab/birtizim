'use client'

// Bosh admin: bitta kompaniyani boshqarish oynasi (Kompaniyalar → Boshqarish, 2026-12-10).
// Nomi, to'xtatish / qayta yoqish, adminlar: yangi parol (bosh admin o'zi yozadi) va bloklash.
// Bo'limlar, menyu va qo'shimchalar — faqat shu yerdan (kompaniya admini o'zi yoqa olmaydi).
// Kirish kodi o'zgarmaydi — xodimlarning kirish manzili shunga bog'liq.

import { useEffect, useState } from 'react'
import { Eye, EyeOff, Loader2, X } from 'lucide-react'
import { Modal } from '@/components/ui/modal'
import { confirmDialog } from '@/components/ui/app-dialog'
import { cn } from '@/lib/utils'
import { BIRTIZIM_COMPANY_ID } from '@/lib/company/tenant'
import { MODULES } from '@/lib/modules'
import type { CompanyConfig } from '@/lib/company/config'

type Admin = { id: string; fullName: string | null; login: string | null; active: boolean; hasAccount: boolean; blocked: boolean }
type Company = { id: string; slug: string; name: string; status: string }

const focusRing = 'outline-none focus-visible:ring-2 focus-visible:ring-[#373435] focus-visible:ring-offset-2'
const input = 'h-11 w-full rounded-lg border border-[#E4E4E2] bg-white px-3 text-[length:calc(15*var(--px))] text-[#373435] outline-none focus:border-[#373435]'
const btn = cn('inline-flex h-11 items-center justify-center gap-2 rounded-lg px-4 text-sm font-semibold disabled:opacity-60', focusRing)

export function CompanyManage({ companyId, onClose, onChanged, onConfigure }: {
  companyId: string
  onClose: () => void
  /** "Bo'limlarni sozlash" — tizim sozlash ekrani shu kompaniya uchun ochiladi */
  onConfigure: (c: { id: string; name: string; config: CompanyConfig }) => void
  /** Nomi yoki holati o'zgardi — ro'yxat yangilanadi */
  onChanged: (c: { id: string; name: string; status: string }) => void
}) {
  const [company, setCompany] = useState<Company | null>(null)
  const [admins, setAdmins] = useState<Admin[]>([])
  const [config, setConfig] = useState<CompanyConfig | null>(null)
  const [loadErr, setLoadErr] = useState('')
  const [name, setName] = useState('')
  const [busy, setBusy] = useState<string | null>(null)
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  // Parol qo'yilayotgan admin
  const [pwFor, setPwFor] = useState<string | null>(null)
  const [pw, setPw] = useState('')
  const [showPw, setShowPw] = useState(false)

  async function load() {
    const r = await fetch(`/api/platform/companies/${companyId}`, { cache: 'no-store' })
    const j = await r.json().catch(() => ({}))
    if (!r.ok) { setLoadErr(j?.error || `Xato (${r.status})`); return }
    setCompany(j.company); setName(j.company.name); setAdmins(j.admins || []); setConfig(j.config || null)
  }
  useEffect(() => { void load() }, [companyId]) // eslint-disable-line react-hooks/exhaustive-deps

  async function act(key: string, body: Record<string, unknown>, okText: string) {
    setBusy(key); setMsg(null)
    try {
      const r = await fetch(`/api/platform/companies/${companyId}`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
      })
      const j = await r.json().catch(() => ({}))
      if (!r.ok) throw new Error(j?.error || `Xato (${r.status})`)
      setMsg({ ok: true, text: okText })
      return j
    } catch (e: any) {
      setMsg({ ok: false, text: e?.message || 'Bajarilmadi' })
      return null
    } finally {
      setBusy(null)
    }
  }

  async function rename() {
    const j = await act('rename', { action: 'rename', name }, 'Nomi saqlandi')
    if (j && company) { setCompany({ ...company, name: j.name }); setName(j.name); onChanged({ id: company.id, name: j.name, status: company.status }) }
  }

  async function toggleStatus() {
    if (!company) return
    const pause = company.status !== 'paused'
    if (pause && !(await confirmDialog({
      title: `${company.name} — töxtatiş`,
      message: "Kompaniya xodimlari tizimga kira olmaydi va işlay olmaydi. Maʼlumotlar öçmaydi — qayta yoqsangiz, hammasi joyida böladi.",
      confirmLabel: 'Töxtatiş', tone: 'danger',
    }))) return
    const j = await act('status', { action: 'status', status: pause ? 'paused' : 'active' }, pause ? 'Kompaniya töxtatildi' : 'Kompaniya qayta yoqildi')
    if (j) { setCompany({ ...company, status: j.status }); onChanged({ id: company.id, name: company.name, status: j.status }) }
  }

  async function savePassword(a: Admin) {
    const j = await act(`pw:${a.id}`, { action: 'password', employeeId: a.id, password: pw }, `${a.fullName || a.login}: yangi parol qöyildi`)
    if (j) { setPwFor(null); setPw(''); setShowPw(false) }
  }

  async function toggleBlock(a: Admin) {
    if (!a.blocked && !(await confirmDialog({
      title: `${a.fullName || a.login} — bloklaş`,
      message: 'Bu admin tizimga kira olmaydi. Keyin qayta oçiş mumkin.',
      confirmLabel: 'Bloklaş', tone: 'danger',
    }))) return
    const j = await act(`block:${a.id}`, { action: 'block', employeeId: a.id, blocked: !a.blocked }, a.blocked ? 'Admin oçildi' : 'Admin bloklandi')
    if (j) setAdmins((list) => list.map((x) => (x.id === a.id ? { ...x, blocked: j.blocked } : x)))
  }

  const paused = company?.status === 'paused'
  const nameOk = name.replace(/\s+/g, ' ').trim().length >= 2

  return (
    <Modal isOpen onClose={busy ? () => {} : onClose} contentClassName="w-full max-w-xl rounded-2xl bg-white text-[#373435] shadow-2xl">
      <div className="flex items-start justify-between gap-3 border-b border-[#E4E4E2] p-5">
        <div className="min-w-0">
          <h2 className="truncate text-xl font-bold tracking-tight">{company?.name || 'Kompaniya'}</h2>
          {company && <p className="mt-0.5 text-sm text-[#8A8887]">Kiriş kodi: <span className="font-semibold text-[#373435]">{company.slug}</span>{paused ? ' · töxtatilgan' : ''}</p>}
        </div>
        <button type="button" onClick={onClose} disabled={busy !== null} aria-label="Yopiş" className={cn('rounded-lg p-1.5 hover:bg-[#F5F5F4]', focusRing)}>
          <X className="h-5 w-5 text-[#8A8887]" aria-hidden="true" />
        </button>
      </div>

      <div className="max-h-[70dvh] space-y-8 overflow-y-auto p-5">
        {loadErr && <p role="alert" className="text-sm font-medium text-rose-700">{loadErr}</p>}
        {!company && !loadErr && <p className="flex items-center gap-2 text-sm text-[#8A8887]"><Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />Yuklanmoqda…</p>}

        {company && (
          <>
            <section aria-labelledby="cm-name">
              <h3 id="cm-name" className="text-base font-bold">Nomi</h3>
              <div className="mt-2 flex gap-2">
                <input value={name} onChange={(e) => setName(e.target.value)} maxLength={100} aria-label="Kompaniya nomi" className={input} />
                <button type="button" onClick={() => void rename()} disabled={busy !== null || !nameOk || name.trim() === company.name}
                  className={cn(btn, 'shrink-0 bg-[#373435] text-white hover:bg-[#4a4748]')}>
                  {busy === 'rename' && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}Saqlaş
                </button>
              </div>
              <p className="mt-1.5 text-xs text-[#8A8887]">Kiriş kodi özgarmaydi — xodimlar loginlari şunga boğlangan.</p>
            </section>

            <section aria-labelledby="cm-admins">
              <h3 id="cm-admins" className="text-base font-bold">Adminlar</h3>
              {admins.length === 0 && <p className="mt-2 text-sm text-[#8A8887]">Admin yöq.</p>}
              <ul className="mt-2 divide-y divide-[#E4E4E2] border-y border-[#E4E4E2]">
                {admins.map((a) => (
                  <li key={a.id} className="py-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate font-semibold">{a.fullName || '—'}</p>
                        <p className="text-sm text-[#8A8887]">
                          {a.login ? <>Login: <span className="font-semibold text-[#373435]">{a.login}</span></> : 'Kiriş hisobi yöq'}
                          {!a.active ? ' · nofaol' : ''}{a.blocked ? ' · bloklangan' : ''}
                        </p>
                      </div>
                      {a.hasAccount && (
                        <div className="flex gap-2">
                          <button type="button" onClick={() => { setPwFor(pwFor === a.id ? null : a.id); setPw(''); setShowPw(false); setMsg(null) }} disabled={busy !== null}
                            className={cn(btn, 'h-9 border border-[#E4E4E2] px-3 hover:bg-[#F5F5F4]')}>Yangi parol</button>
                          <button type="button" onClick={() => void toggleBlock(a)} disabled={busy !== null}
                            className={cn(btn, 'h-9 border border-[#E4E4E2] px-3 hover:bg-[#F5F5F4]', !a.blocked && 'text-rose-700')}>
                            {busy === `block:${a.id}` && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
                            {a.blocked ? 'Oçiş' : 'Bloklaş'}
                          </button>
                        </div>
                      )}
                    </div>
                    {pwFor === a.id && (
                      <form className="mt-3 flex gap-2" onSubmit={(e) => { e.preventDefault(); if (pw.length >= 8) void savePassword(a) }}>
                        <span className="relative block flex-1">
                          <input type={showPw ? 'text' : 'password'} value={pw} onChange={(e) => setPw(e.target.value)} autoComplete="new-password"
                            maxLength={72} placeholder="Kamida 8 belgi" aria-label={`${a.fullName || a.login}: yangi parol`} className={cn(input, 'pr-11')} />
                          <button type="button" onClick={() => setShowPw((v) => !v)} aria-label={showPw ? 'Parolni yaşiriş' : 'Parolni körsatiş'}
                            className="absolute right-1 top-1/2 -translate-y-1/2 rounded-md p-2 text-[#8A8887] hover:text-[#373435]">
                            {showPw ? <EyeOff className="h-4 w-4" aria-hidden="true" /> : <Eye className="h-4 w-4" aria-hidden="true" />}
                          </button>
                        </span>
                        <button type="submit" disabled={busy !== null || pw.length < 8} className={cn(btn, 'shrink-0 bg-[#373435] text-white hover:bg-[#4a4748]')}>
                          {busy === `pw:${a.id}` && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}Saqlaş
                        </button>
                      </form>
                    )}
                  </li>
                ))}
              </ul>
            </section>

            {config && (
              <section aria-labelledby="cm-modules">
                <h3 id="cm-modules" className="text-base font-bold">Bölimlar</h3>
                <p className="mt-1 text-sm text-[#6B6968]">
                  {MODULES.filter((m) => !config.modulesOff.includes(m.id)).map((m) => m.name).join(', ') || 'Yöq'}
                </p>
                <button type="button" onClick={() => onConfigure({ id: company.id, name: company.name, config })} disabled={busy !== null}
                  className={cn(btn, 'mt-3 border border-[#E4E4E2] hover:bg-[#F5F5F4]')}>
                  Bölimlar va qöşimçalarni sozlaş
                </button>
                <p className="mt-1.5 text-xs text-[#8A8887]">Kompaniya admini buni özi özgartira olmaydi — faqat şu yerdan.</p>
              </section>
            )}

            {company.id !== BIRTIZIM_COMPANY_ID && (
              <section aria-labelledby="cm-status">
                <h3 id="cm-status" className="text-base font-bold">Holati</h3>
                <p className="mt-1 text-sm text-[#6B6968]">
                  {paused ? 'Töxtatilgan: xodimlar tizimga kira olmaydi. Maʼlumotlar saqlangan.' : 'Işlayapti.'}
                </p>
                <button type="button" onClick={() => void toggleStatus()} disabled={busy !== null}
                  className={cn(btn, 'mt-3', paused ? 'bg-[#373435] text-white hover:bg-[#4a4748]' : 'border border-rose-200 text-rose-700 hover:bg-rose-50')}>
                  {busy === 'status' && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
                  {paused ? 'Qayta yoqiş' : 'Kompaniyani töxtatiş'}
                </button>
                {!paused && <p className="mt-1.5 text-xs text-[#8A8887]">Töxtatiş 30 soniya içida kuçga kiradi.</p>}
              </section>
            )}
          </>
        )}

        {msg && <p role={msg.ok ? 'status' : 'alert'} className={cn('text-sm font-semibold', msg.ok ? 'text-emerald-700' : 'text-rose-700')}>{msg.text}</p>}
      </div>
    </Modal>
  )
}
