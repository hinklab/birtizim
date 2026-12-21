'use client'

// "Tizimni sozlaş" — admin kompaniya tizimini qadam-baqadam yiğadi:
//   1) qaysi bölimlar kerak (MES, CRM, POS, WMS, HR, MKT) — keraksizi bosib öçiriladi;
//   2) har yoqilgan bölim uçun — çap menyu bandlari va şu bölimning qöşimçalari bittadan bosib yoqiladi yoki öçiriladi.
// "Keyingi bosqiç" — ekranning öng pastida. Oxirgi qadamda saqlanadi (lib/company/config.ts) va boş ekran oçiladi.
// Bölim qadami — haqiqiy çap menyuning nusxasi: admin xodim köradigan narsaning özini sozlaydi.

import { useMemo, useState } from 'react'
import { ArrowLeft, ArrowRight, Check, Loader2, X } from 'lucide-react'
import { cn } from '@/lib/utils'
import { MODULES, moduleNavItems, type ModuleId } from '@/lib/modules'
import { MODULE_ICONS } from '@/components/layout/moduleIcons'
import { DEFAULT_MAIN_LINE_NAME, navKey, normalizeLineName, type CompanyConfig } from '@/lib/company/config'
import { COMPANY_FEATURES, FEATURE_KEYS, type CompanyFeature } from '@/lib/company/features'
import { confirmDialog } from '@/components/ui/app-dialog'

type Step = 'modules' | ModuleId

const focusRing = 'outline-none focus-visible:ring-2 focus-visible:ring-[#373435] focus-visible:ring-offset-2 dark:focus-visible:ring-[#dfdcda] dark:focus-visible:ring-offset-[#1b1a1a]'

/** Yoqiq / öçiq belgisi: tölgan yoki böş doira */
function Mark({ on, light }: { on: boolean; light?: boolean }) {
  return (
    <span aria-hidden="true"
      className={cn('inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full border transition-colors duration-150',
        on
          ? (light ? 'border-white bg-white text-[#373435]' : 'border-[#373435] bg-[#373435] text-white dark:border-[#eceae8] dark:bg-[#eceae8] dark:text-[#1b1a1a]')
          : (light ? 'border-white/25 text-transparent' : 'border-[#C9C8C6] text-transparent dark:border-[#57534f]'))}>
      <Check className="h-3.5 w-3.5" strokeWidth={3} />
    </span>
  )
}

export function SetupWizard({ initial, onSave, onClose, title = 'Tizimni sozlaş', saveLabel = 'Saqlaş' }: {
  initial: CompanyConfig
  /** Berilsa — saqlash o'rniga shu chaqiriladi (masalan yangi kompaniya yaratish: "Kompaniyalar" sahifasi) */
  onSave?: (config: CompanyConfig) => Promise<void>
  /** Berilsa — "Yopish" shu (aks holda bosh ekranga) */
  onClose?: () => void
  title?: string
  saveLabel?: string
}) {
  const [modulesOff, setModulesOff] = useState<Set<string>>(() => new Set(initial.modulesOff))
  const [navOff, setNavOff] = useState<Set<string>>(() => new Set(initial.navOff))
  const [features, setFeatures] = useState<Set<string>>(() => new Set(initial.features))
  const [mainLineName, setMainLineName] = useState(initial.mainLineName)
  const [step, setStep] = useState<Step>('modules')
  const [hint, setHint] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')

  const steps = useMemo<Step[]>(() => ['modules', ...MODULES.filter((m) => !modulesOff.has(m.id)).map((m) => m.id)], [modulesOff])
  const index = Math.max(0, steps.indexOf(step))
  const isLast = index === steps.length - 1
  const current = step === 'modules' ? null : MODULES.find((m) => m.id === step) || null

  const dirty = useMemo(() => {
    const same = (a: Set<string>, b: readonly string[]) => a.size === b.length && b.every((x) => a.has(x))
    return !same(modulesOff, initial.modulesOff) || !same(navOff, initial.navOff) || !same(features, initial.features)
      || normalizeLineName(mainLineName) !== initial.mainLineName
  }, [modulesOff, navOff, features, mainLineName, initial])

  const flip = (set: Set<string>, key: string) => { const next = new Set(set); if (next.has(key)) next.delete(key); else next.add(key); return next }

  function toggleModule(id: ModuleId) {
    setHint('')
    if (!modulesOff.has(id) && modulesOff.size >= MODULES.length - 1) { setHint('Kamida bitta bölim yoqiq qolişi kerak.'); return }
    setModulesOff((s) => flip(s, id))
  }

  async function save() {
    setBusy(true); setErr('')
    try {
      if (onSave) {
        await onSave({ modulesOff: Array.from(modulesOff) as CompanyConfig['modulesOff'], navOff: Array.from(navOff), features: Array.from(features) as CompanyConfig['features'], mainLineName: normalizeLineName(mainLineName) })
        setBusy(false)
        return
      }
      const r = await fetch('/api/company/config', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ modulesOff: Array.from(modulesOff), navOff: Array.from(navOff), features: Array.from(features), mainLineName: normalizeLineName(mainLineName) }),
      })
      const j = await r.json().catch(() => ({}))
      if (!r.ok) throw new Error(j?.error || `Xato (${r.status})`)
      // Töliq qayta yuklaş — menyu va boş ekran yangi sozlama bilan oçiladi
      window.location.href = '/'
    } catch (e: any) {
      setErr(e?.message || 'Saqlanmadi')
      setBusy(false)
    }
  }

  async function close() {
    if (dirty && !(await confirmDialog({ title: 'Özgarişlar saqlanmasinmi?', message: 'Sozlaş ekranidan çiqsangiz, belgilaganlaringiz saqlanmaydi.', confirmLabel: 'Saqlamasdan çiqiş', tone: 'danger' }))) return
    if (onClose) { onClose(); return }
    window.location.href = '/'
  }

  return (
    <div className="hub flex min-h-screen flex-col bg-white text-[#373435] dark:text-[#eceae8]">
      <header className="flex h-16 flex-shrink-0 items-center justify-between gap-4 border-b border-[#E4E4E2] bg-white px-5 dark:border-[#363433] sm:px-8">
        <div className="flex min-w-0 items-center gap-4">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/brand/birtizim-logo.svg" alt="1tizim" className="hub-logo h-7 w-auto" />
          <h1 className="truncate text-lg font-bold tracking-tight">{title}</h1>
        </div>
        <button type="button" onClick={() => void close()} className={cn('inline-flex h-10 items-center gap-1.5 rounded-lg px-3 text-sm font-semibold text-[#373435] hover:bg-[#F5F5F4] dark:text-[#eceae8] dark:hover:bg-white/5', focusRing)}>
          <X className="h-4 w-4" aria-hidden="true" />Yopiş
        </button>
      </header>

      <main className="flex-1 pb-24">
        {step === 'modules' ? (
          <section aria-labelledby="setup-modules">
            <div className="px-5 pb-6 pt-8 sm:px-8 lg:px-10">
              <h2 id="setup-modules" className="text-3xl font-bold tracking-tight sm:text-4xl">Qaysi bölimlar kerak?</h2>
              <p className="mt-2 max-w-2xl text-[length:calc(15*var(--px))] text-[#6B6968] dark:text-[#94908d]">
                Kerak emasini bosib öçiring. Öçirilgan bölim xodimlarning boş ekranida yopiq turadi, uning sahifalari oçilmaydi.
              </p>
              {hint && <p role="alert" className="mt-3 text-sm font-semibold text-rose-700 dark:text-rose-400">{hint}</p>}
            </div>
            <ul className="grid grid-cols-1 gap-px border-y border-[#E4E4E2] bg-[#E4E4E2] dark:border-[#363433] dark:bg-[#383636] sm:grid-cols-2 lg:grid-cols-3 lg:[grid-auto-rows:minmax(13rem,calc((100vh-17.5rem)/2))]">
              {MODULES.map((m) => {
                const on = !modulesOff.has(m.id)
                const Icon = MODULE_ICONS[m.id]
                return (
                  <li key={m.id} className="flex">
                    <button type="button" role="switch" aria-checked={on} onClick={() => toggleModule(m.id)}
                      className={cn('group flex min-h-[13rem] flex-1 flex-col justify-between gap-8 p-6 text-left transition-colors duration-150 sm:p-8', focusRing, 'focus-visible:ring-inset focus-visible:ring-offset-0',
                        on ? 'bg-white dark:bg-[#1b1a1a]' : 'bg-[#F5F5F4] text-[#B5B3B1] dark:bg-[#201f1f] dark:text-[#4a4745]')}>
                      <span className="flex items-start justify-between gap-4">
                        <span className="block text-6xl font-semibold leading-none tracking-[-0.04em] sm:text-7xl">{m.short}</span>
                        <Mark on={on} />
                      </span>
                      <span className="flex items-end justify-between gap-4">
                        <span className="block min-w-0">
                          <span className="block text-xl font-bold tracking-tight">{m.name}</span>
                          <span className={cn('mt-1 block text-sm', on ? 'text-[#8A8887] dark:text-[#94908d]' : 'text-inherit')}>{on ? (m.empty ? 'Sahifalari hali tayyor emas' : m.about) : 'Öçiq — xodimlarga yopiq'}</span>
                        </span>
                        {Icon && <Icon className={cn('h-6 w-6 shrink-0', on ? 'text-[#8A8887] dark:text-[#7a7673]' : 'text-inherit')} strokeWidth={1.75} aria-hidden="true" />}
                      </span>
                    </button>
                  </li>
                )
              })}
            </ul>
          </section>
        ) : current && (
          <ModuleStep key={current.id} moduleId={current.id} navOff={navOff} features={features}
            mainLineName={mainLineName} onMainLineName={setMainLineName}
            onNav={(href) => setNavOff((s) => flip(s, navKey(current.id, href)))}
            onFeature={(f) => setFeatures((s) => flip(s, f))} />
        )}
      </main>

      {/* Pastki qator: çapda — orqaga, örtada — qadamlar, öngda — keyingi bosqiç */}
      <footer className="fixed inset-x-0 bottom-0 z-10 flex h-20 items-center justify-between gap-3 border-t border-[#E4E4E2] bg-white px-5 dark:border-[#363433] dark:bg-[#1b1a1a] sm:px-8">
        <button type="button" onClick={() => setStep(steps[index - 1])} disabled={index === 0 || busy}
          className={cn('inline-flex h-12 items-center gap-2 rounded-lg border border-[#E4E4E2] px-4 text-[length:calc(15*var(--px))] font-semibold hover:bg-[#F5F5F4] disabled:invisible dark:border-[#454242] dark:hover:bg-white/5', focusRing)}>
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />Orqaga
        </button>
        <ol className="hidden min-w-0 items-center gap-1 md:flex" aria-label="Qadamlar">
          {steps.map((s, i) => {
            const label = s === 'modules' ? 'Bölimlar' : MODULES.find((m) => m.id === s)?.short || s
            return (
              <li key={s}>
                <button type="button" onClick={() => setStep(s)} aria-current={i === index ? 'step' : undefined}
                  className={cn('h-9 rounded-lg px-3 text-sm transition-colors', focusRing,
                    i === index ? 'bg-[#373435] font-bold text-white dark:bg-[#eceae8] dark:text-[#1b1a1a]' : 'font-medium text-[#8A8887] hover:bg-[#F5F5F4] hover:text-[#373435] dark:hover:bg-white/5 dark:hover:text-[#eceae8]')}>
                  {label}
                </button>
              </li>
            )
          })}
        </ol>
        <div className="flex items-center gap-3">
          {err && <span role="alert" className="max-w-[16rem] text-right text-sm font-semibold text-rose-700 dark:text-rose-400">{err}</span>}
          <button type="button" disabled={busy} onClick={() => (isLast ? void save() : setStep(steps[index + 1]))}
            className={cn('inline-flex h-12 items-center gap-2 rounded-lg bg-[#373435] px-6 text-[length:calc(15*var(--px))] font-bold text-white hover:bg-[#4a4748] disabled:opacity-60 dark:bg-[#eceae8] dark:text-[#1b1a1a] dark:hover:bg-white', focusRing)}>
            {busy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
            {isLast ? saveLabel : 'Keyingi bosqiç'}
            {!isLast && <ArrowRight className="h-4 w-4" aria-hidden="true" />}
          </button>
        </div>
      </footer>
    </div>
  )
}

function ModuleStep({ moduleId, navOff, features, mainLineName, onMainLineName, onNav, onFeature }: {
  moduleId: ModuleId; navOff: Set<string>; features: Set<string>
  mainLineName: string; onMainLineName: (v: string) => void
  onNav: (href: string) => void; onFeature: (f: CompanyFeature) => void
}) {
  // Ikkinchi yo'nalish (UV) yoqilgan bo'lsa — asosiy yo'nalish nomi (almashtirgichda: «<nom> / UV»)
  const lineFeature: CompanyFeature | null = moduleId === 'mes' ? 'mes_uv' : moduleId === 'crm' ? 'crm_lines' : null
  const mod = MODULES.find((m) => m.id === moduleId)!
  const items = moduleNavItems(moduleId)
  const own = items.filter((i) => i.module === moduleId)
  const feats = FEATURE_KEYS.filter((k) => COMPANY_FEATURES[k].module === moduleId && !('hidden' in COMPANY_FEATURES[k] && COMPANY_FEATURES[k].hidden))
  const allOff = own.length > 0 && own.every((i) => navOff.has(navKey(moduleId, i.href)))

  return (
    <section aria-labelledby="setup-module" className="grid lg:min-h-[calc(100vh-9rem)] lg:grid-cols-[18rem_minmax(0,1fr)]">
      {/* Çap menyu nusxasi — xodim köradigan panelning özi; band bosilsa yonadi yoki xiralaşadi */}
      <div className="bg-[#373435] px-2.5 py-5 text-white">
        <div className="px-3 pb-4 pt-1">
          <p className="text-[2.5rem] font-semibold leading-none tracking-[-0.04em]">{mod.short}</p>
          <p className="mt-1.5 text-sm font-medium text-white/60">{mod.name}</p>
        </div>
        <ul className="space-y-1">
          {items.map((i) => {
            const on = !navOff.has(navKey(moduleId, i.href))
            return (
              <li key={i.href}>
                <button type="button" role="switch" aria-checked={on} onClick={() => onNav(i.href)}
                  className={cn('flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left transition-colors duration-150 outline-none hover:bg-white/10 focus-visible:ring-2 focus-visible:ring-white/70',
                    on ? 'text-white' : 'text-white/30')}>
                  <i.icon size={20} className="shrink-0" aria-hidden="true" />
                  <span className={cn('flex-1 truncate text-[length:calc(15*var(--px))]', on ? 'font-semibold' : 'font-medium')}>{i.label}</span>
                  <Mark on={on} light />
                </button>
              </li>
            )
          })}
        </ul>
      </div>

      <div className="px-5 pb-10 pt-8 sm:px-8 lg:px-12">
        <h2 id="setup-module" className="text-3xl font-bold tracking-tight sm:text-4xl">{mod.name} menyusi</h2>
        <p className="mt-2 max-w-xl text-[length:calc(15*var(--px))] text-[#6B6968] dark:text-[#94908d]">
          Çapdagi bandlarni bosib yoqing yoki öçiring. Öçirilgan band xodimlar menyusida körinmaydi va sahifasi oçilmaydi.
        </p>
        {mod.empty && <p className="mt-3 max-w-xl text-sm font-medium text-[#8A8887] dark:text-[#94908d]">Bu bölimning sahifalari hali tayyor emas — yoqiq bölsa ham içi böş turadi.</p>}
        {allOff && <p role="status" className="mt-3 max-w-xl text-sm font-semibold text-amber-800 dark:text-amber-400">Hamma band öçiq — bölim xodimlarning boş ekranida yopiq turadi.</p>}

        {feats.length > 0 && (
          <div className="mt-10 max-w-2xl">
            <h3 className="text-xl font-bold tracking-tight">Qöşimçalar</h3>
            <p className="mt-1 text-sm text-[#6B6968] dark:text-[#94908d]">Har kompaniyaga kerak emas. Kerak bölsa yoqing.</p>
            <ul className="mt-4 divide-y divide-[#E4E4E2] border-y border-[#E4E4E2] dark:divide-[#363433] dark:border-[#363433]">
              {feats.map((k) => {
                const on = features.has(k)
                return (
                  <li key={k}>
                    <button type="button" role="switch" aria-checked={on} onClick={() => onFeature(k)}
                      className={cn('flex w-full items-start gap-4 py-4 text-left', focusRing)}>
                      <span className="mt-0.5"><Mark on={on} /></span>
                      <span className="min-w-0">
                        <span className={cn('block text-[length:calc(17*var(--px))] tracking-tight', on ? 'font-bold' : 'font-semibold text-[#6B6968] dark:text-[#94908d]')}>{COMPANY_FEATURES[k].label}</span>
                        <span className="mt-0.5 block text-sm text-[#8A8887] dark:text-[#7a7673]">{COMPANY_FEATURES[k].about}</span>
                      </span>
                    </button>
                  </li>
                )
              })}
            </ul>
            {lineFeature && features.has(lineFeature) && (
              <label className="mt-6 block max-w-sm">
                <span className="block text-[length:calc(15*var(--px))] font-semibold">Asosiy yönaliş nomi</span>
                <span className="mt-0.5 block text-sm text-[#8A8887] dark:text-[#7a7673]">Almaştirgiçda UV yonida çiqadi. Masalan: Zavod.</span>
                <input value={mainLineName} onChange={(e) => onMainLineName(e.target.value)} maxLength={24} placeholder={DEFAULT_MAIN_LINE_NAME}
                  className="mt-2 h-12 w-full rounded-lg border border-[#E4E4E2] bg-white px-3 text-[length:calc(15*var(--px))] outline-none focus:border-[#373435] dark:border-[#454242] dark:bg-transparent dark:focus:border-[#eceae8]" />
              </label>
            )}
          </div>
        )}
      </div>
    </section>
  )
}
