'use client'

import { PhoneInput } from '@/components/ui/phone-input'
import { useState, useEffect, useCallback } from 'react'
import Link from 'next/link'
import { m } from 'motion/react'
import { Loader2, Save, Building2, DollarSign, Calculator, Check, Printer, FileText, ArrowRight, User, Zap, AlertTriangle, BookOpen, Info, Tag, Map, Settings, Gauge, KeyRound, Timer, ShieldCheck, Activity } from 'lucide-react'
import { KpiPanel } from '@/components/kpi/KpiPanel'
import { hasFeature } from '@/lib/company/features'
import { CrmControlPanel } from '@/components/crm/CrmControlPanel'
import { ReasonsEditor } from '@/components/crm/ReasonsEditor'
import { LeadFormEditor } from '@/components/crm/LeadFormEditor'
import { StagesEditor } from '@/components/crm/StagesEditor'
import { IntegrationsPanel } from '@/components/company/IntegrationsPanel'
import { LeadTimePanel } from '@/components/reports/LeadTimePanel'
import { SiteHealth } from '@/components/perf/SiteHealth'
import { PinSettings } from '@/components/auth/PinSettings'
import { useDashboardUser } from '@/components/layout/dashboard-shell'
import { FactoryFloorMap } from '@/components/production/factory-floor-map'
import { MotionProvider } from '@/components/motion/MotionProvider'
import { sectionParent, sectionItem } from '@/lib/motion/variants'
import { createClient } from '@/lib/supabase/client'
import { cn } from '@/lib/utils'
import { useCompanyConfig } from '@/lib/company/context'
import { isModuleOn } from '@/lib/company/config'
import { MODULES, type ModuleId } from '@/lib/modules'

/** Sozlamalar bo'limlarga bo'lingan (egasi, 2026-12-10): har bo'limda faqat o'ziga tegishlisi + umumiy (kompaniya, PIN).
 *  Bosh ekrandagi "Sozlamalar" (?bolim=all) — hammasi, bo'lim nomi bilan. Bo'lim: ?bolim=<id>, bo'lmasa oxirgi ochilgan bo'lim */
const TAB_MODULE: Record<string, ModuleId | null> = { agency: null, pin: null, kpi: 'mes', mapping: 'mes', leadtime: 'mes', crm: 'crm', diag: null }
interface AgencySettings {
  name: string
  address: string
  phone: string
  email: string
  website: string
}

const AGENCY_KEY = 'eduworks_agency_settings'

const DEFAULT_AGENCY: AgencySettings = {
  name: '',
  address: '',
  phone: '',
  email: '',
  website: '',
}

// Dizayn tokenlari (docs/DESIGN_STYLE.md)
const INPUT = 'w-full h-11 px-3.5 rounded-lg border border-slate-200 bg-white text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:ring-2 focus:ring-blue-100 outline-none transition-colors'
const INPUT_SM = 'h-9 px-3 rounded-lg border border-slate-200 bg-white text-sm text-slate-900 tabular-nums focus:border-blue-500 focus:ring-2 focus:ring-blue-100 outline-none transition-colors'
const LABEL = 'block text-sm font-medium text-slate-800 mb-1.5'
const BTN_PRIMARY = 'h-10 px-4 rounded-lg bg-slate-900 hover:bg-slate-700 text-white text-sm font-medium inline-flex items-center gap-1.5 transition-colors disabled:opacity-50 disabled:cursor-not-allowed outline-none focus-visible:ring-2 focus-visible:ring-blue-300 focus-visible:ring-offset-2'
const BTN_SECONDARY = 'h-10 px-4 rounded-lg ring-1 ring-slate-200 bg-white hover:bg-slate-50 text-sm font-medium text-slate-700 inline-flex items-center gap-1.5 transition-colors outline-none focus-visible:ring-2 focus-visible:ring-blue-300'
const BLOCK = 'rounded-xl border border-slate-200 bg-white'
const BLOCK_HEAD = 'px-5 py-3 bg-slate-50/80 border-b border-slate-200'
const BLOCK_TITLE = 'text-base font-semibold text-slate-900'
const NOTE = 'rounded-lg border border-slate-200 bg-slate-50/60 p-4 text-sm text-slate-600'

function loadFromStorage<T>(key: string, fallback: T): T {
  if (typeof window === 'undefined') return fallback
  try {
    const raw = localStorage.getItem(key)
    return raw ? JSON.parse(raw) : fallback
  } catch { return fallback }
}

function BlockHeader({ title, subtitle, right }: { title: React.ReactNode; subtitle?: React.ReactNode; right?: React.ReactNode }) {
  return (
    <div className={cn(BLOCK_HEAD, 'flex flex-col sm:flex-row sm:items-center justify-between gap-2')}>
      <div className="min-w-0">
        <h2 className={BLOCK_TITLE}>{title}</h2>
        {subtitle && <p className="mt-0.5 text-sm text-slate-500">{subtitle}</p>}
      </div>
      {right}
    </div>
  )
}

function SaveButton({ onClick, saving, saved, disabled }: { onClick: () => void; saving?: boolean; saved: boolean; disabled?: boolean }) {
  return (
    <button type="button" onClick={onClick} disabled={disabled} className={BTN_PRIMARY}>
      {saving ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" /> : saved ? <Check className="w-4 h-4" aria-hidden="true" /> : <Save className="w-4 h-4" aria-hidden="true" />}
      <span>{saved ? 'Saqlandi' : 'Saqlaş'}</span>
    </button>
  )
}

export default function SettingsPage() {
  // Mapping (seh xaritasi) vaqtincha Dashboard'dan shu yerga ko'chirilgan — ustida ishlangach qaytariladi
  const [activeTab, setActiveTab] = useState<'mapping' | 'agency' | 'kpi' | 'pin' | 'leadtime' | 'crm' | 'diag'>('agency')
  // KPI (ball jadvali va natijalar) va Mapping (seh xaritasi) — ishlab chiqilayotgan davrda faqat admin;
  // boshqalarga tab umuman ko'rinmaydi (?tab=mapping havolasi ham ochmaydi)
  const role = (useDashboardUser()?.role || '').toLowerCase()
  const isAdmin = role === 'admin'
  const company = useCompanyConfig()
  // Qaysi bo'lim sozlamasi: 'all' — hammasi (bosh ekrandan)
  const [scope, setScope] = useState<ModuleId | 'all' | null>(null)
  useEffect(() => {
    const qs = new URLSearchParams(window.location.search)
    // ?tab=crm kabi havola — o'sha tab bo'limi
    const tabMod = TAB_MODULE[qs.get('tab') === 'muddatlar' ? 'leadtime' : qs.get('tab') || '']
    const b = qs.get('bolim') || tabMod
    let last: string | null = null
    try { last = localStorage.getItem('pf-module') } catch { /* jim */ }
    const pick = b || last
    setScope(pick === 'all' || !pick ? 'all' : MODULES.some((x) => x.id === pick) ? (pick as ModuleId) : 'all')
  }, [])
  // Muddatlar hisoboti (HOLAT.md 6.2, M5) — admin va menejer; API ham shuni tekshiradi
  const canSeeLeadTime = isAdmin || role === 'manager'
  useEffect(() => {
    const t = new URLSearchParams(window.location.search).get('tab')
    if (t === 'mapping' && isAdmin) setActiveTab('mapping')
    if (t === 'kpi' && isAdmin) setActiveTab('kpi')
    if (t === 'pin') setActiveTab('pin')
    if (t === 'diag' && isAdmin) setActiveTab('diag')
    if (t === 'muddatlar' && canSeeLeadTime) setActiveTab('leadtime')
    if (t === 'crm' && isAdmin) setActiveTab('crm')
  }, [isAdmin, canSeeLeadTime])
  const [agency, setAgency] = useState<AgencySettings>(DEFAULT_AGENCY)
  const [savingAgency, setSavingAgency] = useState(false)
  const [agencySaved, setAgencySaved] = useState(false)

  const supabase = createClient()

  useEffect(() => {
    const loaded = loadFromStorage(AGENCY_KEY, DEFAULT_AGENCY)
    if (loaded && (loaded.name === 'BookFactory Agency' || !loaded.name)) {
      loaded.name = ''
      localStorage.setItem(AGENCY_KEY, JSON.stringify(loaded))
    }
    setAgency(loaded)
  }, [])

  function saveAgency() {
    setSavingAgency(true)
    localStorage.setItem(AGENCY_KEY, JSON.stringify(agency))
    setTimeout(() => {
      setSavingAgency(false)
      setAgencySaved(true)
      setTimeout(() => setAgencySaved(false), 2000)
    }, 400)
  }

  const booksOn = hasFeature('mes_books')
  const TABS = [
    { key: 'agency',   label: 'Kompaniya maʼlumotlari', icon: Building2 },
    // PIN kod — har kim o'zi uchun (rolidan qat'i nazar)
    { key: 'pin',      label: 'PIN kod', icon: KeyRound },
    // KPI ballari (bosma va seh ishlari), sex xaritasi va Muddatlar (printer sonlari) — bosmaxonaniki (kitob qo'shimchasi)
    ...(isAdmin && booksOn ? [{ key: 'kpi', label: 'KPI ballari', icon: Gauge }] as const : []),
    ...(isAdmin && booksOn ? [{ key: 'mapping', label: 'Mapping', icon: Map }] as const : []),
    // Oxirida — mavjud tablarning tezkor raqamlari (1–4) o'zgarmasin
    ...(canSeeLeadTime && booksOn ? [{ key: 'leadtime', label: 'Muddatlar', icon: Timer }] as const : []),
    // CRM nazorati (jarima, ta'til) — faqat admin
    ...(isAdmin ? [{ key: 'crm', label: 'CRM nazorati', icon: ShieldCheck }] as const : []),
    // Diagnostika — butun sayt ishlaşi (qotiş, sekin so'rov) vaqt bo'yiça çiziq; faqat admin (Profildan köçdi, 14.12)
    ...(isAdmin ? [{ key: 'diag', label: 'Diagnostika', icon: Activity }] as const : []),
  ].filter((t) => {
    const mod = TAB_MODULE[t.key]
    if (!mod) return true
    if (!isModuleOn(company, mod)) return false
    return scope === 'all' || scope === mod
  })
  // Telefonda yorliqlar bitta qatorga siğişi uçun qisqa nomlar (surilmaydi, ikkinçi qatorga tuşmaydi)
  const TAB_SHORT: Record<string, string> = { agency: 'Kompaniya', pin: 'PIN kod', kpi: 'KPI', mapping: 'Mapping', leadtime: 'Muddat', crm: 'CRM nazorati', diag: 'Diagnostika' }
  const tabLabel = (t: { key: string; label: string }) => {
    const mod = TAB_MODULE[t.key]
    return scope === 'all' && mod ? `${MODULES.find((x) => x.id === mod)?.short}: ${t.label}` : t.label
  }
  const scopeModule = scope && scope !== 'all' ? MODULES.find((x) => x.id === scope) : null
  // Tanlangan tab bu bo'limda yo'q bo'lsa — birinchisiga
  useEffect(() => {
    if (scope && !TABS.some((t) => t.key === activeTab)) setActiveTab('agency')
  }, [scope]) // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <MotionProvider>
    <m.div className="px-4 sm:px-6 py-5" variants={sectionParent} initial="hidden" animate="show">
      <m.header variants={sectionItem} className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <span className="max-lg:hidden w-11 h-11 rounded-xl bg-slate-900 text-white flex items-center justify-center" aria-hidden="true">
            <Settings className="w-5 h-5" />
          </span>
          <div>
            <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Sozlamalar</h1>
            <p className="mt-0.5 text-sm text-slate-500">{scopeModule ? `${scopeModule.name} (${scopeModule.short}) bölimi va umumiy sozlamalar` : 'Barça bölimlar sozlamalari'}</p>
          </div>
        </div>
        <Link href="/profile" className={BTN_SECONDARY}>
          <User className="w-4 h-4 text-slate-400" aria-hidden="true" />
          <span>Mening profilim</span>
        </Link>
      </m.header>

      {/* Tabs */}
      <m.div variants={sectionItem} className="mt-3 border-b border-slate-200">
        <div role="tablist" aria-label="Sozlamalar bölimlari" data-hotkey-tabs="" className="flex -mb-px max-sm:justify-between max-sm:gap-x-1 sm:flex-wrap sm:gap-x-6">
          {TABS.map(tab => {
            const Icon = tab.icon
            const on = activeTab === tab.key
            return (
              <button
                key={tab.key}
                type="button"
                role="tab"
                aria-selected={on}
                onClick={() => setActiveTab(tab.key as typeof activeTab)}
                className={cn(
                  'relative h-10 min-w-0 inline-flex items-center gap-1 sm:gap-2 text-xs sm:text-sm whitespace-nowrap transition-colors outline-none focus-visible:text-slate-900',
                  on ? 'text-slate-900 font-medium' : 'text-slate-500 hover:text-slate-800'
                )}
              >
                <Icon className={cn('w-4 h-4', TABS.length > 3 && 'max-sm:hidden')} aria-hidden="true" />
                {/* Telefonda bitta qatorda (egasi, 2026-12-12): "Kompaniya maʼlumotlari" — qisqa */}
                <span className="sm:hidden">{TAB_SHORT[tab.key] || tab.label}</span><span className="max-sm:hidden">{tabLabel(tab)}</span>
                {on && <m.span layoutId="settings-tab-underline" className="absolute inset-x-0 -bottom-px h-0.5 bg-slate-900 rounded-full" />}
              </button>
            )
          })}
        </div>
      </m.div>

      <m.div variants={sectionItem} className="mt-3">
        {/* Mapping */}
        {activeTab === 'mapping' && isAdmin && booksOn && <FactoryFloorMap />}

        {/* KPI — faqat admin */}
        {activeTab === 'kpi' && isAdmin && booksOn && <KpiPanel />}
        {activeTab === 'pin' && <PinSettings />}
        {activeTab === 'diag' && isAdmin && <SiteHealth />}
        {activeTab === 'leadtime' && canSeeLeadTime && booksOn && <LeadTimePanel />}
        {activeTab === 'crm' && isAdmin && (
          <div className="space-y-4">
            <StagesEditor />
            <ReasonsEditor />
            <LeadFormEditor />
            <IntegrationsPanel />
            <CrmControlPanel />
          </div>
        )}

        {/* Agency Info */}
        {activeTab === 'agency' && (
          <section className={cn(BLOCK, 'max-w-2xl overflow-hidden')}>
            <BlockHeader title="Kompaniya maʼlumotlari" />
            <div className="p-6 space-y-5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="sm:col-span-2">
                  <label htmlFor="agency-name" className={LABEL}>Nomi *</label>
                  <input
                    id="agency-name"
                    type="text"
                    value={agency.name}
                    onChange={e => setAgency({ ...agency, name: e.target.value })}
                    className={INPUT}
                  />
                </div>
                <div className="sm:col-span-2">
                  <label htmlFor="agency-address" className={LABEL}>Manzil</label>
                  <input
                    id="agency-address"
                    type="text"
                    value={agency.address}
                    onChange={e => setAgency({ ...agency, address: e.target.value })}
                    className={INPUT}
                    placeholder="Toşkent, Yunusobod tumani..."
                  />
                </div>
                <div>
                  <label htmlFor="agency-phone" className={LABEL}>Telefon</label>
                  <PhoneInput
                    id="agency-phone"
                    value={agency.phone}
                    onValueChange={(v) => setAgency({ ...agency, phone: v })}
                    className={INPUT}
                  />
                </div>
                <div>
                  <label htmlFor="agency-email" className={LABEL}>Email</label>
                  <input
                    id="agency-email"
                    type="email"
                    value={agency.email}
                    onChange={e => setAgency({ ...agency, email: e.target.value })}
                    className={INPUT}
                  />
                </div>
                <div className="sm:col-span-2">
                  <label htmlFor="agency-website" className={LABEL}>Veb-sayt</label>
                  <input
                    id="agency-website"
                    type="url"
                    value={agency.website}
                    onChange={e => setAgency({ ...agency, website: e.target.value })}
                    className={INPUT}
                    placeholder="https://kompaniya.uz"
                  />
                </div>
              </div>
              <SaveButton onClick={saveAgency} saving={savingAgency} saved={agencySaved} disabled={savingAgency} />
            </div>
          </section>
        )}

      </m.div>
    </m.div>
    </MotionProvider>
  )
}
