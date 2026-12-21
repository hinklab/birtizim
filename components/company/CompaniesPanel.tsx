'use client'

// "Kompaniyalar" — bosh admin (platforma egasi) sahifasi: tizimdagi kompaniyalar va yangi tizim yaratish.
// Kompaniya bosilsa — uning admini bo'lib kiriladi (app/api/platform/companies/enter).
// Yangi tizim: 1) kompaniya va uning admini; 2) bo'limlar va menyu (Tizimni sozlash ekranining o'zi); 3) tayyor —
// kirish kodi va admin logini ko'rsatiladi (parol ko'rsatilmaydi — uni kiritgan odam biladi).

import { useState } from 'react'
import Link from 'next/link'
import { ArrowLeft, ArrowRight, Check, Eye, EyeOff, Loader2, LogIn, Plus, Settings2 } from 'lucide-react'
import { cn } from '@/lib/utils'
import { createClient } from '@/lib/supabase/client'
import { markLoginPass } from '@/lib/auth/pinSession'
import { confirmDialog } from '@/components/ui/app-dialog'
import { SetupWizard } from '@/components/company/SetupWizard'
import { CompanyManage } from '@/components/company/CompanyManage'
import { DEFAULT_COMPANY_CONFIG, type CompanyConfig } from '@/lib/company/config'
import { COMPANY_SLUG_RE } from '@/lib/company/tenant'

export interface CompanyItem { id: string; slug: string; name: string; status: string; created_at: string; employees: number }

const focusRing = 'outline-none focus-visible:ring-2 focus-visible:ring-[#373435] focus-visible:ring-offset-2'
const input = 'mt-1.5 h-12 w-full rounded-lg border border-[#E4E4E2] bg-white px-3.5 text-[length:calc(16*var(--px))] text-[#373435] placeholder:text-[#B5B3B1] outline-none focus:border-[#373435]'
const LOGIN_RE = /^[a-z0-9][a-z0-9._-]{2,31}$/

type Draft = { name: string; slug: string; fullName: string; login: string; password: string }
const EMPTY: Draft = { name: '', slug: '', fullName: '', login: 'admin', password: '' }

/** Kompaniya nomidan kirish kodi taklifi: "Oltin Bosma" → "oltinbosma" */
const slugFrom = (name: string) => name.toLowerCase().replace(/[ʻʼ'`]/g, '').replace(/[^a-z0-9]+/g, '').slice(0, 31)

export function CompaniesPanel({ initial }: { initial: CompanyItem[] }) {
  const [companies, setCompanies] = useState(initial)
  const [stage, setStage] = useState<'list' | 'info' | 'setup' | 'done'>('list')
  const [draft, setDraft] = useState<Draft>(EMPTY)
  const [slugTouched, setSlugTouched] = useState(false)
  const [showPw, setShowPw] = useState(false)
  const [showErrors, setShowErrors] = useState(false)
  const [created, setCreated] = useState<{ slug: string; login: string; name: string } | null>(null)
  const [entering, setEntering] = useState<string | null>(null)
  const [enterErr, setEnterErr] = useState('')
  // Boshqarish oynasi ochiq kompaniya
  const [managing, setManaging] = useState<string | null>(null)
  // Bosh admin: kompaniyaning bo'limlari va qo'shimchalari (tizim sozlash ekrani shu kompaniya uchun)
  const [configFor, setConfigFor] = useState<{ id: string; name: string; config: CompanyConfig } | null>(null)

  /** Kompaniya adminining profiliga kirish: server bir martalik kod beradi, brauzer sessiyani shu admin bilan almashtiradi */
  async function enter(c: CompanyItem) {
    if (!(await confirmDialog({
      title: `${c.name} — admin bölib kiriş`,
      message: "Şu kompaniya adminining hisobiga kirasiz, öz hisobingizdan çiqasiz. Qaytiş — çiqib, öz kodingiz bilan kiriş.",
      confirmLabel: 'Kiriş', tone: 'question',
    }))) return
    setEntering(c.id); setEnterErr('')
    try {
      const r = await fetch('/api/platform/companies/enter', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ companyId: c.id }) })
      const j = await r.json().catch(() => ({}))
      if (!r.ok || !j.tokenHash) throw new Error(j?.error || `Xato (${r.status})`)
      const { error } = await createClient().auth.verifyOtp({ token_hash: j.tokenHash, type: 'magiclink' })
      if (error) throw new Error(error.message)
      try { localStorage.setItem('tz.company', j.slug) } catch { /* jim */ }
      markLoginPass()
      document.cookie = 'pf_logged_out=; Max-Age=0; path=/'
      window.location.href = '/'
    } catch (e: any) {
      setEnterErr(e?.message || 'Kirib bölmadi')
      setEntering(null)
    }
  }

  const errors: Partial<Record<keyof Draft, string>> = {
    name: draft.name.trim().length < 2 ? 'Kompaniya nomini yozing' : undefined,
    slug: !COMPANY_SLUG_RE.test(draft.slug) ? "Kiçik lotin harflari, raqam va '-', harf bilan boşlanadi"
      : companies.some((c) => c.slug === draft.slug) ? 'Bu kod band' : undefined,
    fullName: draft.fullName.trim().length < 2 ? 'Adminning ism-familiyasini yozing' : undefined,
    login: !LOGIN_RE.test(draft.login) ? "3–32 belgi: kiçik lotin harflari, raqam, '.', '-', '_'" : undefined,
    password: draft.password.length < 8 ? 'Kamida 8 belgi' : undefined,
  }
  const valid = Object.values(errors).every((e) => !e)
  const set = (k: keyof Draft, v: string) => setDraft((d) => ({ ...d, [k]: v, ...(k === 'name' && !slugTouched ? { slug: slugFrom(v) } : {}) }))

  async function create(config: CompanyConfig) {
    const r = await fetch('/api/platform/companies', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: draft.name.trim(), slug: draft.slug, admin: { fullName: draft.fullName.trim(), login: draft.login, password: draft.password }, config }),
    })
    const j = await r.json().catch(() => ({}))
    if (!r.ok) throw new Error(j?.error || `Xato (${r.status})`)
    setCreated({ slug: draft.slug, login: draft.login, name: draft.name.trim() })
    setDraft(EMPTY)
    setSlugTouched(false)
    setStage('done')
    const list = await fetch('/api/platform/companies', { cache: 'no-store' }).then((x) => x.json()).catch(() => null)
    if (list?.companies) setCompanies(list.companies)
  }

  if (configFor) {
    return (
      <SetupWizard initial={configFor.config} title={`${configFor.name}: bölimlar`} saveLabel="Saqlaş"
        onClose={() => setConfigFor(null)}
        onSave={async (config) => {
          const r = await fetch(`/api/platform/companies/${configFor.id}`, {
            method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'config', config }),
          })
          const j = await r.json().catch(() => ({}))
          if (!r.ok) throw new Error(j?.error || `Xato (${r.status})`)
          setConfigFor(null)
          setManaging(configFor.id)
        }} />
    )
  }

  if (stage === 'setup') {
    return (
      <SetupWizard initial={{ ...DEFAULT_COMPANY_CONFIG, features: [] }} onSave={create} onClose={() => setStage('info')}
        title={`Yangi tizim: ${draft.name.trim()}`} saveLabel="Tizimni yaratiş" />
    )
  }

  return (
    <div className="hub flex min-h-screen flex-col bg-white text-[#373435]">
      <header className="flex h-16 flex-shrink-0 items-center justify-between gap-4 border-b border-[#E4E4E2] bg-white px-5 sm:px-8">
        <div className="flex min-w-0 items-center gap-4">
          <Link href="/" aria-label="Bosh ekran" className={cn('rounded-md', focusRing)}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/brand/birtizim-logo.svg" alt="1tizim" className="hub-logo h-7 w-auto" />
          </Link>
          <h1 className="truncate text-lg font-bold tracking-tight">Kompaniyalar</h1>
        </div>
        <Link href="/" className={cn('inline-flex h-10 items-center gap-1.5 rounded-lg px-3 text-sm font-semibold hover:bg-[#F5F5F4]', focusRing)}>
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />Bosh ekran
        </Link>
      </header>

      <main className="flex-1 px-5 pb-16 pt-8 sm:px-8 lg:px-10">
        {stage === 'list' && (
          <>
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div>
                <h2 className="text-3xl font-bold tracking-tight sm:text-4xl">Tizimdagi kompaniyalar</h2>
                <p className="mt-2 text-[length:calc(15*var(--px))] text-[#6B6968]">Har kompaniya faqat öz maʼlumotini köradi. Xodimlar kirişda kompaniya kodini yozadi.</p>
              </div>
              <button type="button" onClick={() => { setShowErrors(false); setStage('info') }}
                className={cn('inline-flex h-12 items-center gap-2 rounded-lg bg-[#373435] px-5 text-[length:calc(15*var(--px))] font-bold text-white hover:bg-[#4a4748]', focusRing)}>
                <Plus className="h-4 w-4" aria-hidden="true" />Yangi tizim yaratiş
              </button>
            </div>
            <ul className="mt-8 divide-y divide-[#E4E4E2] border-y border-[#E4E4E2]">
              {companies.map((c) => (
                <li key={c.id} className="flex items-center gap-2">
                  <button type="button" disabled={entering !== null || c.status === 'paused'} onClick={() => void enter(c)}
                    className={cn('group flex min-w-0 flex-1 flex-wrap items-center justify-between gap-x-6 gap-y-1 py-5 text-left hover:bg-[#F5F5F4] disabled:opacity-60 sm:-ml-3 sm:px-3 rounded-lg', focusRing)}>
                    <span className="min-w-0">
                      <span className="block text-2xl font-bold tracking-tight">{c.name}</span>
                      <span className="mt-0.5 block text-sm text-[#8A8887]">Kiriş kodi: <span className="font-semibold text-[#373435]">{c.slug}</span></span>
                    </span>
                    <span className="flex items-center gap-4">
                      <span className="text-sm text-[#6B6968] tabular-nums">
                        {c.employees} ta faol xodim{c.status === 'paused' ? ' · töxtatilgan' : ''}
                      </span>
                      {c.status !== 'paused' && (
                        <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#373435]">
                          {entering === c.id ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <LogIn className="h-4 w-4" aria-hidden="true" />}
                          Admin bölib kiriş
                        </span>
                      )}
                    </span>
                  </button>
                  <button type="button" onClick={() => setManaging(c.id)} aria-label={`${c.name}: boşqariş`}
                    className={cn('inline-flex h-11 shrink-0 items-center gap-1.5 rounded-lg border border-[#E4E4E2] px-3 text-sm font-semibold hover:bg-[#F5F5F4]', focusRing)}>
                    <Settings2 className="h-4 w-4" aria-hidden="true" /><span className="max-sm:sr-only">Boşqariş</span>
                  </button>
                </li>
              ))}
            </ul>
            {enterErr && <p role="alert" className="mt-3 text-sm font-medium text-rose-700">{enterErr}</p>}
            {managing && (
              <CompanyManage companyId={managing} onClose={() => setManaging(null)}
                onConfigure={(c) => { setManaging(null); setConfigFor(c) }}
                onChanged={(u) => setCompanies((list) => list.map((x) => (x.id === u.id ? { ...x, name: u.name, status: u.status } : x)))} />
            )}
          </>
        )}

        {stage === 'info' && (
          <form className="max-w-2xl" onSubmit={(e) => { e.preventDefault(); setShowErrors(true); if (valid) setStage('setup') }} noValidate>
            <h2 className="text-3xl font-bold tracking-tight sm:text-4xl">Yangi tizim</h2>
            <p className="mt-2 text-[length:calc(15*var(--px))] text-[#6B6968]">Kompaniya va uning admini. Keyingi qadamda — qaysi bölimlar kerakligi.</p>

            <fieldset className="mt-8 grid gap-5 sm:grid-cols-2">
              <legend className="sr-only">Kompaniya</legend>
              <label className="block text-sm font-semibold">Kompaniya nomi
                <input value={draft.name} onChange={(e) => set('name', e.target.value)} maxLength={100} placeholder="Masalan: Oltin Bosma" className={input} aria-invalid={showErrors && !!errors.name} />
                {showErrors && errors.name && <span role="alert" className="mt-1 block text-sm font-medium text-rose-700">{errors.name}</span>}
              </label>
              <label className="block text-sm font-semibold">Kiriş kodi
                <input value={draft.slug} onChange={(e) => { setSlugTouched(true); set('slug', e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '')) }}
                  maxLength={31} placeholder="oltinbosma" className={cn(input, 'font-semibold')} aria-invalid={showErrors && !!errors.slug} />
                {showErrors && errors.slug
                  ? <span role="alert" className="mt-1 block text-sm font-medium text-rose-700">{errors.slug}</span>
                  : <span className="mt-1 block text-xs text-[#8A8887]">Xodimlar kirişda şuni yozadi</span>}
              </label>
            </fieldset>

            <fieldset className="mt-8 grid gap-5 sm:grid-cols-2">
              <legend className="text-xl font-bold tracking-tight">Kompaniya admini</legend>
              <label className="block text-sm font-semibold sm:col-span-2">Ism-familiya
                <input value={draft.fullName} onChange={(e) => set('fullName', e.target.value)} maxLength={100} className={input} aria-invalid={showErrors && !!errors.fullName} />
                {showErrors && errors.fullName && <span role="alert" className="mt-1 block text-sm font-medium text-rose-700">{errors.fullName}</span>}
              </label>
              <label className="block text-sm font-semibold">Login
                <input value={draft.login} onChange={(e) => set('login', e.target.value.toLowerCase().trim())} maxLength={32} autoComplete="off" className={input} aria-invalid={showErrors && !!errors.login} />
                {showErrors && errors.login && <span role="alert" className="mt-1 block text-sm font-medium text-rose-700">{errors.login}</span>}
              </label>
              <label className="block text-sm font-semibold">Parol
                <span className="relative block">
                  <input type={showPw ? 'text' : 'password'} value={draft.password} onChange={(e) => set('password', e.target.value)} autoComplete="new-password"
                    className={cn(input, 'pr-12')} aria-invalid={showErrors && !!errors.password} />
                  <button type="button" onClick={() => setShowPw((v) => !v)} aria-label={showPw ? 'Parolni yaşiriş' : 'Parolni körsatiş'}
                    className="absolute right-1.5 top-[calc(50%+3px)] -translate-y-1/2 rounded-md p-2 text-[#8A8887] hover:text-[#373435]">
                    {showPw ? <EyeOff className="h-4 w-4" aria-hidden="true" /> : <Eye className="h-4 w-4" aria-hidden="true" />}
                  </button>
                </span>
                {showErrors && errors.password && <span role="alert" className="mt-1 block text-sm font-medium text-rose-700">{errors.password}</span>}
              </label>
            </fieldset>

            <div className="mt-10 flex flex-wrap items-center justify-between gap-3 border-t border-[#E4E4E2] pt-6">
              <button type="button" onClick={() => setStage('list')} className={cn('inline-flex h-12 items-center gap-2 rounded-lg border border-[#E4E4E2] px-4 text-[length:calc(15*var(--px))] font-semibold hover:bg-[#F5F5F4]', focusRing)}>
                <ArrowLeft className="h-4 w-4" aria-hidden="true" />Bekor qiliş
              </button>
              <button type="submit" className={cn('inline-flex h-12 items-center gap-2 rounded-lg bg-[#373435] px-6 text-[length:calc(15*var(--px))] font-bold text-white hover:bg-[#4a4748]', focusRing)}>
                Keyingi bosqiç<ArrowRight className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </form>
        )}

        {stage === 'done' && created && (
          <section className="max-w-2xl" aria-live="polite">
            <span className="inline-flex h-12 w-12 items-center justify-center rounded-full bg-[#373435] text-white"><Check className="h-6 w-6" aria-hidden="true" /></span>
            <h2 className="mt-5 text-3xl font-bold tracking-tight sm:text-4xl">{created.name} tizimi tayyor</h2>
            <p className="mt-3 text-[length:calc(15*var(--px))] text-[#6B6968]">Admin şu maʼlumot bilan kiradi. Parolni siz kiritdingiz — uni adminga özingiz bering.</p>
            <dl className="mt-6 grid grid-cols-[auto_1fr] gap-x-8 gap-y-3 border-y border-[#E4E4E2] py-5 text-[length:calc(17*var(--px))]">
              <dt className="text-[#8A8887]">Kompaniya kodi</dt><dd className="font-bold">{created.slug}</dd>
              <dt className="text-[#8A8887]">Login</dt><dd className="font-bold">{created.login}</dd>
            </dl>
            <button type="button" onClick={() => setStage('list')} className={cn('mt-8 inline-flex h-12 items-center gap-2 rounded-lg bg-[#373435] px-6 text-[length:calc(15*var(--px))] font-bold text-white hover:bg-[#4a4748]', focusRing)}>
              Kompaniyalar röyxati
            </button>
          </section>
        )}
      </main>
    </div>
  )
}
