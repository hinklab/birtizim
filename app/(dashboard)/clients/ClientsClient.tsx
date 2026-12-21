'use client'

import { downloadCsv, toCsv } from '@/lib/csv'
import { selectAll } from '@/lib/supabase/fetchAll'
import { hasFeature } from '@/lib/company/features'

import { ChatPanel, type ChannelSpec, type ChatMsg } from '@/components/crm/ChatPanel'
import { fetchClientChat, getCachedClientChat, prefetchClientChat } from '@/lib/crm/clientChatCache'
import { SplitWindow, SPLIT_FOOT_H, SPLIT_HEAD_H, useSplitClose, useWide } from '@/components/crm/SplitWindow'
import { MobileLeadShell } from '@/components/crm/MobileLeadSections'
import { usePersistentState } from '@/lib/hooks/usePersistentState'
import { PhoneInput } from '@/components/ui/phone-input'
import { alertDialog, choiceDialog, confirmDialog } from '@/components/ui/app-dialog'
import { showToast } from '@/components/ui/undo-toast'
import { LoadError } from '@/components/ui/load-error'
import { useState, useEffect, useRef, useMemo, useDeferredValue, useCallback } from 'react'
import { cn } from '@/lib/utils'
import { Search, Plus, X, Crown, Users, AlertCircle, Ban, Building2, User, Phone, Loader2, Check, ChevronDown, ArrowUpDown, ArrowDown, ArrowUp, MapPin, Send, FilePlus2, Pencil, Trash2, ShoppingBag, Wallet, type LucideIcon, Download } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import Link from 'next/link'
import { m } from 'motion/react'
import { MotionProvider } from '@/components/motion/MotionProvider'
import { SelectMenu } from '@/components/ui/select-menu'
import type { Client } from '@/lib/types'
import { getClientIdNumber, matchExpenseToClient } from '@/lib/finance-client-matcher'
import { escapeIlikePattern } from '@/lib/clients/codeMatch'
import { Modal } from '@/components/ui/modal'
import {
  UZ_REGIONS, phoneProblem, telegramProblem, slugifyNameForCode, nameFromCode, isRetailClient,
  calculateNextRetailSequence, calculateNextSequence, validateClientCode, clientHasNoPhone,
} from '@/lib/clients/rules'
import { TWO_MONTHS_MS } from '@/lib/clients/activitySync'
import { ORDER_MONEY_COLUMNS, createOrderMoneyFilter } from '@/lib/realtime/orderMoneyFilter'
import { VipPaymentModal } from '@/components/clients/VipPaymentModal'
import { ClientSalesHistory } from '@/components/clients/ClientSalesHistory'
import { useDashboardUser } from '@/components/layout/dashboard-shell'
import { isStaleData } from '@/lib/perf/freshness'
import { useChatSignal } from '@/lib/crm/chatLive'
import { formatCurrency, formatDate, formatDayShort } from '@/lib/utils/format'

type ClientFinance = { orders: number; ordersSum: number; debt: number; paid: number; spent: number; credit: number; lastActivity: string | null; openingSum?: number }

/**
 * VIP (2026-11-26, "C" qoidasi): qölda VIP qilingan mijoz + eng köp pul tölagan TOP-N mijoz (total_spent böyiça).
 * Asosiy va çakana mijozlar alohida sanaladi (har biridan TOP-N). Qora röyxatdagilar TOP-N ga kirmaydi.
 * "VIP" filtri ham, belgi rangi ham şu bitta qoidaga qaraydi.
 */
const VIP_TOP_N = 20
function topSpenderIds(list: Client[], n = VIP_TOP_N): Set<string> {
  return new Set(
    list
      .filter((c) => (c.total_spent || 0) > 0 && c.status !== 'blacklist')
      .sort((a, b) => (b.total_spent || 0) - (a.total_spent || 0))
      .slice(0, n)
      .map((c) => c.id),
  )
}
const isVipClient = (c: Client, top: Set<string>) => c.status === 'vip' || (c.status !== 'blacklist' && top.has(c.id))
/** Ekranda körsatiladigan holat: qora röyxat > VIP > faol/nofaol */
const shownStatus = (c: Client, top: Set<string>): string => (c.status === 'blacklist' ? 'blacklist' : isVipClient(c, top) ? 'vip' : (c.status || 'active'))

/** Faol / nofaol: oxirgi buyurtma yoki to'lov 2 oy ichida bo'lsa — faol (VIP va qora ro'yxat o'zgarmaydi) */
function activityStatus(client: Client, lastIso: string | null | undefined, now: number): Client['status'] {
  const st = (client.status || 'active') as Client['status']
  if (st === 'blacklist' || st === 'vip') return st
  const t = lastIso ? new Date(lastIso).getTime() : 0
  if (t && now - t <= TWO_MONTHS_MS) return 'active'
  if (t) return 'inactive'
  if (client.created_at && now - new Date(client.created_at).getTime() > TWO_MONTHS_MS) return 'inactive'
  return st === 'inactive' ? 'inactive' : 'active'
}


/**
 * Mijoz balansi — qarz va oldindan to'lov bitta raqamda: minus (qizil) — mijoz qarzi,
 * plyus (yashil) — buyurtmaga bog'lanmagan oldindan to'lovi. Ikkalasi ham bo'lsa — farqi; tafsiloti — sichqonchada.
 */
/** Saralanadigan ustun sarlavhasi: bosilsa — şu ustun böyiça, yana bosilsa — teskari */
function SortHead({ label, on, dir, onClick, right }: { label: string; on: boolean; dir: 'asc' | 'desc'; onClick: () => void; right?: boolean }) {
  const Icon = !on ? ArrowUpDown : dir === 'asc' ? ArrowUp : ArrowDown
  return (
    <button type="button" onClick={onClick}
      className={`group/sh inline-flex items-center gap-1 h-8 -mx-1 px-1 rounded-md hover:text-slate-900 ${right ? 'flex-row-reverse' : ''} ${on ? 'text-slate-900' : ''}`}>
      {label}
      <Icon className={`w-3.5 h-3.5 ${on ? 'text-slate-700' : 'text-slate-300 group-hover/sh:text-slate-500'}`} aria-hidden="true" />
    </button>
  )
}

function BalanceValue({ debt, credit, zero = '—' }: { debt: number; credit: number; zero?: string }) {
  const net = credit - debt
  const detail = debt > 0 && credit > 0
    ? `Qarz ${formatCurrency(debt)}, oldindan tölov ${formatCurrency(credit)}`
    : net < 0 ? 'Mijoz qarzi' : net > 0 ? "Oldindan tölov — hali buyurtmaga bog'lanmagan" : undefined
  if (net === 0 && debt === 0) return <span className="text-slate-300 font-normal">{zero}</span>
  return (
    <span className={net < 0 ? 'text-rose-600' : net > 0 ? 'text-emerald-700' : 'text-slate-900'} title={detail}>
      {net < 0 ? '−' : net > 0 ? '+' : ''}{formatCurrency(Math.abs(net))}
      {detail && <span className="sr-only"> ({detail})</span>}
    </span>
  )
}

function StatusBadge({ status }: { status: string }) {
  const styles: Record<string, { bg: string; text: string; label: string; icon: LucideIcon | null }> = {
    active: { bg: 'bg-green-100 border border-green-200/50', text: 'text-green-800', label: 'Faol', icon: null },
    vip: { bg: 'bg-amber-100 border border-amber-200/50', text: 'text-amber-800', label: 'VIP', icon: Crown },
    inactive: { bg: 'bg-gray-100 border border-gray-200/50', text: 'text-gray-700', label: 'Nofaol', icon: AlertCircle },
    blacklist: { bg: 'bg-red-100 border border-red-200/50', text: 'text-red-800', label: 'Blacklist', icon: Ban },
  }
  const style = styles[status] || styles.active
  const Icon = style.icon
  return (
    <span className={`px-2 py-0.5 rounded-full text-2xs font-semibold inline-flex items-center gap-1 border whitespace-nowrap ${style.bg} ${style.text}`}>
      {Icon && <Icon className="w-2.5 h-2.5" />}
      {style.label}
    </span>
  )
}

function formatDisplayPhone(phone?: string | null): string {
  if (!phone || phone === '—') return '—'
  const digits = phone.replace(/\D/g, '')
  if (digits.length === 12 && digits.startsWith('998')) {
    return `+998 ${digits.slice(3, 5)} ${digits.slice(5, 8)} ${digits.slice(8, 10)} ${digits.slice(10, 12)}`
  }
  if (digits.length === 9) {
    return `+998 ${digits.slice(0, 2)} ${digits.slice(2, 5)} ${digits.slice(5, 7)} ${digits.slice(7, 9)}`
  }
  return phone
}

// ── Mijoz formasi: umumiy uslub va yordamçi komponentlar ─────────────────────
const clientInputBase =
  'w-full h-11 px-3.5 rounded-lg border bg-white text-[length:calc(15*var(--px))] text-slate-900 placeholder:text-slate-400 outline-none transition-colors'

function clientInputCls(invalid?: boolean, extra = ''): string {
  return `${clientInputBase} ${invalid ? 'border-rose-400 focus:border-rose-500 focus:ring-rose-100' : 'border-slate-200'} ${extra}`.trim()
}

const clientLabelCls = 'block text-[length:calc(13*var(--px))] font-medium text-slate-600 mb-1.5'

type ClientFormErrors = {
  name?: string
  contact?: string
  address?: string
  code?: string
  segment?: string
}

type Segment = 'b2b' | 'b2c'
const SEGMENT_META: Record<Segment, { label: string; hint: string }> = {
  b2b: { label: 'B2B', hint: "Taşkilot, dökon, korxona" },
  b2c: { label: 'B2C', hint: 'Şaxsiy xaridor' },
}

/** Mijoz turi: B2B (biznes) yoki B2C (şaxsiy xaridor). Buyurtma formasida şu mijoz tanlansa — turi özi qöyiladi */
function ClientSegmentPicker({ idPrefix, value, onChange, error }: {
  idPrefix: string
  value: Segment | '' | null | undefined
  onChange: (v: Segment) => void
  error?: string
}) {
  const labelId = `${idPrefix}-segment-label`
  const errId = `${idPrefix}-segment-err`
  return (
    <div>
      {/* Bo'lim sarlavhasi ("Mijoz turi") ko'rinib turadi — bu yorliq faqat ekran o'quvchi uchun */}
      <p id={labelId} className="sr-only">Mijoz turi</p>
      <div role="radiogroup" aria-labelledby={labelId} aria-describedby={error ? errId : undefined} className="grid grid-cols-2 gap-3">
        {(Object.keys(SEGMENT_META) as Segment[]).map((s) => {
          const selected = value === s
          return (
            <button
              key={s}
              type="button"
              role="radio"
              aria-checked={selected}
              onClick={() => onChange(s)}
              className={`px-4 py-2.5 rounded-xl border text-left transition-colors outline-none focus-visible:ring-2 focus-visible:ring-blue-300 ${
                selected ? 'border-slate-900 bg-slate-900 text-white' : error ? 'border-rose-300 text-slate-700 hover:bg-slate-50' : 'border-slate-200 text-slate-700 hover:bg-slate-50'
              }`}
            >
              <span className="block text-sm font-semibold">{SEGMENT_META[s].label}</span>
              <span className={`block text-xs ${selected ? 'text-slate-300' : 'text-slate-500'}`}>{SEGMENT_META[s].hint}</span>
            </button>
          )
        })}
      </div>
      {error && <p id={errId} role="alert" className="mt-1.5 text-xs text-rose-600">{error}</p>}
    </div>
  )
}

// Holat tanlovi — avvalgi (ikonkali, rangli) ko'rinish: tanlangani o'z rangida yonadi, VIP — toj, Blacklist — taqiq belgisi
const CLIENT_STATUS_META: Record<string, { label: string; dot: string; icon?: LucideIcon; iconCls?: string; on: string }> = {
  active: { label: 'Faol (Doimiy)', dot: 'bg-emerald-500', on: 'border-emerald-500 bg-emerald-50 text-emerald-800' },
  vip: { label: 'VIP mijoz', dot: 'bg-amber-500', icon: Crown, iconCls: 'text-amber-500', on: 'border-amber-500 bg-amber-50 text-amber-800' },
  inactive: { label: 'Nofaol', dot: 'bg-gray-400', on: 'border-gray-400 bg-gray-100 text-gray-800' },
  blacklist: { label: 'Blacklist', dot: 'bg-rose-500', icon: Ban, iconCls: 'text-rose-500', on: 'border-rose-500 bg-rose-50 text-rose-800' },
}

/** Mijoz ID formatini tekşiradi. Xato bölsa matn qaytaradi. */

function clientInitials(name: string): string {
  const parts = name
    .replace(/[^A-Za-z0-9À-ɏЀ-ӿ\s]/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean)
  return parts.slice(0, 2).map((p) => p[0]).join('').toUpperCase()
}

function ClientFormSection({ title, children, required }: { title: string; children: React.ReactNode; required?: boolean }) {
  return (
    <section className="py-6 first:pt-0 last:pb-0 space-y-4">
      <h3 className="text-base font-bold tracking-tight text-slate-900">
        {title}
        {/* Majburiy bo'lim (juftlikda kamida bittasi) — qizil yulduzcha */}
        {required && <span className="ml-0.5 text-rose-600" aria-hidden="true">*</span>}
        {required && <span className="sr-only"> (majburiy)</span>}
      </h3>
      {children}
    </section>
  )
}

function ClientNameFields({
  idPrefix,
  person,
  org,
  onPerson,
  onOrg,
  error,
  autoFocus,
}: {
  idPrefix: string
  person: string
  org: string
  onPerson: (v: string) => void
  onOrg: (v: string) => void
  error?: string
  autoFocus?: boolean
}) {
  const errId = `${idPrefix}-name-err`
  const hintId = `${idPrefix}-name-hint`
  const describedBy = error ? errId : hintId
  return (
    <div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor={`${idPrefix}-person`} className={clientLabelCls}>Mijoz ismi</label>
          <input
            id={`${idPrefix}-person`}
            type="text"
            value={person}
            onChange={(e) => onPerson(e.target.value)}
            placeholder="Ism Familiya"
            autoComplete="off"
            autoFocus={autoFocus}
            aria-invalid={Boolean(error)}
            aria-describedby={describedBy}
            className={clientInputCls(Boolean(error))}
          />
        </div>
        <div>
          <label htmlFor={`${idPrefix}-org`} className={clientLabelCls}>Taşkilot nomi</label>
          <input
            id={`${idPrefix}-org`}
            type="text"
            value={org}
            onChange={(e) => onOrg(e.target.value)}
            placeholder="Baraka Savdo MChJ"
            autoComplete="off"
            aria-invalid={Boolean(error)}
            aria-describedby={describedBy}
            className={clientInputCls(Boolean(error))}
          />
        </div>
      </div>
      {error ? (
        <p id={errId} role="alert" className="mt-1.5 text-xs text-rose-600">{error}</p>
      ) : (
        <p id={hintId} className="mt-1.5 text-xs text-slate-500">
          Kamida bittasini kiriting. Taşkilot nomi bölsa, mijoz taşkilot sifatida saqlanadi.
        </p>
      )}
    </div>
  )
}

function ClientContactFields({
  idPrefix,
  phone,
  onPhoneChange,
  telegram,
  onTelegram,
  error,
}: {
  idPrefix: string
  phone: string
  onPhoneChange: (v: string) => void
  telegram: string
  onTelegram: (v: string) => void
  error?: string
}) {
  const errId = `${idPrefix}-contact-err`
  const hintId = `${idPrefix}-contact-hint`
  const describedBy = error ? errId : hintId
  return (
    <div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          {/* Raqam +998 XX XXX XX XX ko'rinishiga avtomatik keltiriladi */}
          <label htmlFor={`${idPrefix}-phone`} className="block text-sm font-medium text-slate-800 mb-1.5">Telefon <span className="text-rose-600" aria-hidden="true">*</span></label>
          <PhoneInput
            id={`${idPrefix}-phone`}
            value={phone}
            onValueChange={onPhoneChange}
            aria-invalid={Boolean(error)}
            aria-describedby={describedBy}
            className={clientInputCls(Boolean(error), 'tabular-nums')}
          />
        </div>
        <div>
          <label htmlFor={`${idPrefix}-telegram`} className={clientLabelCls}>Telegram <span className="font-normal text-slate-500">(ixtiyoriy)</span></label>
          <div className="relative">
            <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 text-sm pointer-events-none" aria-hidden="true">@</span>
            <input
              id={`${idPrefix}-telegram`}
              type="text"
              value={telegram}
              onChange={(e) => onTelegram(e.target.value.replace(/^@/, ''))}
              placeholder="username"
              autoComplete="off"
              spellCheck={false}
              aria-invalid={Boolean(error)}
              aria-describedby={describedBy}
              className={clientInputCls(Boolean(error), 'pl-8')}
            />
          </div>
        </div>
      </div>
      {error ? (
        <p id={errId} role="alert" className="mt-1.5 text-xs text-rose-600">{error}</p>
      ) : (
        <p id={hintId} className="mt-1.5 text-xs text-slate-500">Telefon majburiy, Telegram — ixtiyoriy.</p>
      )}
    </div>
  )
}

function ClientAddressField({
  idPrefix,
  value,
  onChange,
  error,
}: {
  idPrefix: string
  value: string
  onChange: (v: string) => void
  error?: string
}) {
  const errId = `${idPrefix}-address-err`
  return (
    <div>
      <label htmlFor={`${idPrefix}-address`} className={clientLabelCls}>
        Viloyat / şahar
      </label>
      <RegionSelect
        id={`${idPrefix}-address`}
        value={value}
        onChange={onChange}
        invalid={Boolean(error)}
        describedBy={error ? errId : undefined}
      />
      {error && <p id={errId} role="alert" className="mt-1.5 text-xs text-rose-600">{error}</p>}
    </div>
  )
}

function ClientStatusPicker({
  idPrefix,
  value,
  onChange,
  options,
}: {
  idPrefix: string
  value: string
  onChange: (v: string) => void
  options: string[]
}) {
  const labelId = `${idPrefix}-status-label`
  return (
    <div>
      <p id={labelId} className={clientLabelCls}>Holat</p>
      <div role="radiogroup" aria-labelledby={labelId}
        className={`grid gap-3 ${options.length > 3 ? 'grid-cols-2 sm:grid-cols-4' : 'grid-cols-3'}`}>
        {options.map((opt) => {
          const meta = CLIENT_STATUS_META[opt] || CLIENT_STATUS_META.active
          const selected = value === opt
          const Icon = meta.icon
          return (
            <button
              key={opt}
              type="button"
              role="radio"
              aria-checked={selected}
              onClick={() => onChange(opt)}
              className={`py-2.5 sm:py-3 px-4 rounded-xl border text-xs sm:text-sm font-semibold transition-all flex items-center justify-center gap-2 outline-none focus-visible:ring-2 focus-visible:ring-blue-300 ${
                selected ? meta.on : 'border-gray-200 text-gray-600 hover:bg-gray-50'
              }`}
            >
              {Icon
                ? <Icon className={`w-3.5 h-3.5 ${meta.iconCls}`} aria-hidden="true" />
                : <span className={`w-2 h-2 rounded-full ${meta.dot}`} aria-hidden="true" />}
              {meta.label}
            </button>
          )
        })}
      </div>
    </div>
  )
}

function RegionSelect({
  value,
  onChange,
  id,
  invalid,
  describedBy,
}: {
  value: string
  onChange: (region: string) => void
  id?: string
  invalid?: boolean
  describedBy?: string
}) {
  const [isOpen, setIsOpen] = useState(false)
  const dropdownRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setIsOpen(false)
      }
    }
    if (isOpen) {
      document.addEventListener('mousedown', handleClickOutside)
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside)
    }
  }, [isOpen])

  return (
    <div className="relative" ref={dropdownRef}>
      <button
        id={id}
        type="button"
        onClick={() => setIsOpen(!isOpen)}
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        aria-invalid={invalid || undefined}
        aria-required="true"
        aria-describedby={describedBy}
        className={`w-full h-11 px-3.5 text-left rounded-lg border bg-white text-sm flex items-center justify-between outline-none transition-colors ${
          isOpen
            ? 'border-blue-500 ring-2 ring-blue-100'
            : invalid
              ? 'border-rose-400 focus:border-rose-500 focus:ring-2 focus:ring-rose-100'
              : 'border-slate-200 hover:border-slate-300 focus:border-blue-500 focus:ring-2 focus:ring-blue-100'
        }`}
      >
        <span className="flex items-center gap-2 min-w-0">
          <MapPin className="w-4 h-4 shrink-0 text-slate-400" aria-hidden="true" />
          <span className={`truncate ${value ? 'text-slate-900' : 'text-slate-400'}`}>
            {value || "Viloyat / şahar tanlang"}
          </span>
        </span>
        <span className="flex items-center gap-1 shrink-0 ml-1.5">
          {value && (
            <span
              role="button"
              tabIndex={0}
              aria-label="Tozalaş"
              onClick={(e) => {
                e.stopPropagation()
                onChange('')
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault()
                  e.stopPropagation()
                  onChange('')
                }
              }}
              className="p-0.5 rounded-md text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors"
              title="Tozalaş"
            >
              <X className="w-3.5 h-3.5" />
            </span>
          )}
          <ChevronDown
            className={`w-4 h-4 text-slate-400 transition-transform duration-200 ${isOpen ? 'rotate-180' : ''}`}
            aria-hidden="true"
          />
        </span>
      </button>

      {isOpen && (
        <div
          role="listbox"
          aria-label="Özbekiston hududlari"
          className="absolute z-50 left-0 right-0 mt-1.5 bg-white rounded-lg border border-slate-200 p-1 max-h-60 overflow-y-auto"
        >
          {UZ_REGIONS.map((r) => {
            const isSelected = value === r
            return (
              <button
                key={r}
                type="button"
                role="option"
                aria-selected={isSelected}
                onClick={() => {
                  onChange(r)
                  setIsOpen(false)
                }}
                className={`w-full px-2.5 py-2 text-sm rounded-md text-left flex items-center justify-between transition-colors ${
                  isSelected ? 'bg-slate-100 text-slate-900 font-medium' : 'text-slate-700 hover:bg-slate-50'
                }`}
              >
                <span className="truncate">{r}</span>
                {isSelected && <Check className="w-4 h-4 text-slate-900 shrink-0 ml-2" aria-hidden="true" />}
              </button>
            )
          })}
        </div>
      )}
    </div>
  )
}

interface AddClientModalProps {
  isOpen: boolean
  onClose: () => void
  onSuccess: () => void
  existingClients?: Client[]
  /** Donalik mijoz: kod #Ism_001D shaklida */
  retail?: boolean
  /** Oldindan to'ldiriladigan qiymatlar (masalan lid kartasidan: telefon, Telegram) */
  initial?: { phone?: string | null; telegram?: string | null }
  /** Saqlangan mijoz — çaqiruvçiga (lidni yangi mijozga boğlaş uçun) */
  onCreated?: (client: Client) => void
}

export function AddClientModal({ isOpen, onClose, onSuccess, existingClients, retail = false, initial, onCreated }: AddClientModalProps) {
  // Tartib raqami: asosiy — umumiy 4 xonali; donalik — alohida 3 xonali
  const nextSeqOf = retail ? calculateNextRetailSequence : calculateNextSequence
  const blankCode = (seq: string) => (retail ? `#Client_${seq}D` : `#Client${seq}`)
  const [loading, setLoading] = useState(false)
  const [formError, setFormError] = useState<{ title: string; detail?: string } | null>(null)
  const [errors, setErrors] = useState<ClientFormErrors>({})
  const [savedClient, setSavedClient] = useState<{
    code: string
    name: string
    phone: string
    telegram: string
    address: string
  } | null>(null)

  // Maydonlar
  const [personName, setPersonName] = useState('')
  const [orgName, setOrgName] = useState('')
  const [phone, setPhone] = useState('')
  const [telegram, setTelegram] = useState('')
  const [region, setRegion] = useState('')
  const [status, setStatus] = useState<'active' | 'vip' | 'inactive'>('active')
  // Donalik mijoz — odatda şaxsiy xaridor (B2C); asosiy bazada — menejer özi tanlaydi
  const [segment, setSegment] = useState<Segment | ''>(retail ? 'b2c' : '')

  // Avtomatik raqam va ID
  const [nextNum, setNextNum] = useState(1)
  const [nextSequence, setNextSequence] = useState('0001')
  const [clientCode, setClientCode] = useState('#Client0001')

  const wasOpenRef = useRef(false)
  const supabase = createClient()

  function resetFields() {
    setPersonName('')
    setOrgName('')
    setPhone('')
    setTelegram('')
    setRegion('')
    setStatus('active')
    setSegment(retail ? 'b2c' : '')
    setFormError(null)
    setErrors({})
    setSavedClient(null)
  }

  useEffect(() => {
    if (isOpen && !wasOpenRef.current) {
      resetFields()
      if (initial?.phone) setPhone(initial.phone)
      if (initial?.telegram) setTelegram(initial.telegram.replace(/^@/, ''))

      let initialSeq = retail ? '001' : '0001'
      let initialNum = 1
      if (existingClients && existingClients.length > 0) {
        const res = nextSeqOf(existingClients)
        initialSeq = res.nextSeqStr
        initialNum = res.nextNum
      }
      setNextNum(initialNum)
      setNextSequence(initialSeq)
      setClientCode(blankCode(initialSeq))

      // Hamma mijoz kerak: keyingi ID raqami şu röyxatdan olinadi (1000 tada kesilsa — takror ID çiqardi)
      selectAll<any>((a, b) => supabase.from('clients').select('client_code, notes').order('id').range(a, b))
        .then(({ data }) => {
          if (data && data.length > 0) {
            const res = nextSeqOf(data)
            if (res.nextNum >= initialNum) {
              setNextNum(res.nextNum)
              setNextSequence(res.nextSeqStr)
              setClientCode(blankCode(res.nextSeqStr))
            }
          }
        })
    }
    wasOpenRef.current = isOpen
  }, [isOpen])

  /** ID uçun asos: taşkilot nomi bölsa — u, aks holda mijoz ismi */
  function autoCodeFor(person: string, org: string, seq = nextSequence): string {
    const slug = slugifyNameForCode(org.trim() || person)
    if (retail) return slug ? `#${slug}_${seq}D` : blankCode(seq)
    return slug ? `#${slug}${seq}` : blankCode(seq)
  }

  const handlePersonChange = (val: string) => {
    setPersonName(val)
    if (errors.name) setErrors((p) => ({ ...p, name: undefined }))
    setClientCode(autoCodeFor(val, orgName))
  }

  const handleOrgChange = (val: string) => {
    setOrgName(val)
    if (errors.name) setErrors((p) => ({ ...p, name: undefined }))
    setClientCode(autoCodeFor(personName, val))
  }

  const handlePhoneChange = (v: string) => {
    if (errors.contact) setErrors((p) => ({ ...p, contact: undefined }))
    setPhone(v)
  }

  const handleResetForNext = async () => {
    resetFields()

    try {
      const { data } = await selectAll<any>((a, b) => supabase.from('clients').select('client_code, notes').order('id').range(a, b))
      if (data && data.length > 0) {
        const res = nextSeqOf(data)
        setNextNum(res.nextNum)
        setNextSequence(res.nextSeqStr)
        setClientCode(blankCode(res.nextSeqStr))
        return
      }
    } catch {}

    const newNextNum = nextNum + 1
    const newSeq = String(newNextNum).padStart(retail ? 3 : 4, '0')
    setNextNum(newNextNum)
    setNextSequence(newSeq)
    setClientCode(blankCode(newSeq))
  }

  if (!isOpen) return null

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()

    const person = personName.trim()
    const org = orgName.trim()
    const cleanPhone = phone.trim()
    const cleanTg = telegram.trim().replace(/^@/, '')
    const fullAddress = region.trim()

    let code = clientCode.trim()
    if (!code) code = autoCodeFor(person, org)
    if (!code.startsWith('#')) code = '#' + code

    const nextErrors: ClientFormErrors = {}
    if (!person && !org) nextErrors.name = "Mijoz ismi yoki taşkilot nomidan kamida bittasini kiriting"
    if (!cleanPhone.replace(/\D/g, '')) nextErrors.contact = 'Telefon raqamini kiriting'
    else {
      // Majburiylikni "1234" kabi chala raqam bilan chetlab o'tib bo'lmaydi
      const contactProblem = phoneProblem(cleanPhone) || telegramProblem(cleanTg)
      if (contactProblem) nextErrors.contact = contactProblem
    }
    if (!fullAddress) nextErrors.address = "Viloyat yoki şaharni tanlang"
    if (!segment) nextErrors.segment = 'B2B yoki B2C ni tanlang'
    const codeErr = validateClientCode(code)
    if (codeErr) nextErrors.code = codeErr

    setErrors(nextErrors)
    if (Object.keys(nextErrors).length > 0) return

    setLoading(true)
    setFormError(null)

    try {
      const { data: existingClient } = await supabase
        .from('clients')
        .select('id')
        .ilike('client_code', escapeIlikePattern(code))
        .maybeSingle()

      if (existingClient) {
        // ID nomdan avtomatik yasaladi — takrorlansa, nomni biroz özgartiriş kerak
        setErrors({ code: `"${code}" kodi bilan mijoz allaqaçon mavjud. Ism yoki taşkilot nomini aniqroq yozing.` })
        setLoading(false)
        return
      }

      const clientType: 'individual' | 'company' = org ? 'company' : 'individual'

      const newClientPayload = {
        client_code: code,
        type: clientType,
        first_name: person || org,
        company_name: org || person || null,
        phone_primary: cleanPhone || '—',
        telegram_username: cleanTg || null,
        address: fullAddress,
        notes: code,
        status: status,
        customer_segment: segment || null,
        total_orders: 0,
        total_spent: 0,
      }

      const { data, error } = await supabase.from('clients').insert([newClientPayload]).select('*').single()
      if (error) throw error

      onSuccess()
      if (onCreated && data) onCreated(data as Client)

      setSavedClient({
        code: code,
        name: org || person,
        phone: cleanPhone || '—',
        telegram: cleanTg || '',
        address: fullAddress,
      })
    } catch (error: any) {
      console.error('Error adding client:', error)
      setFormError({
        title: 'Mijoz saqlanmadi',
        detail: error.message || 'Kutilmagan xatolik yuz berdi.',
      })
    } finally {
      setLoading(false)
    }
  }

  return (
    <Modal
      isOpen={isOpen}
      onClose={loading ? () => {} : onClose}
      // z-[120]: lid oynasi (z-[101]) va undan oçilgan "Mijozga boğlaş" oynasi (z-[110]) ustida oçiladi
      className="z-[120]"
      contentClassName="bg-white rounded-2xl w-full max-w-2xl shadow-2xl max-h-[92dvh] flex flex-col overflow-hidden"
    >
      {savedClient ? (
        /* ── Saqlandi ── */
        <div className="flex-1 min-h-0 overflow-y-auto p-6 sm:p-7">
          <div className="flex flex-col items-center text-center">
            <span className="w-12 h-12 rounded-full bg-emerald-100 text-emerald-600 flex items-center justify-center" aria-hidden="true">
              <Check className="w-6 h-6" strokeWidth={2.5} />
            </span>
            <h2 className="mt-4 text-lg font-semibold text-slate-900">{savedClient.name} saqlandi</h2>
            <p className="mt-1 text-sm text-slate-500 max-w-sm">Mijoz bazaga qöşildi.</p>
          </div>

          <dl className="mt-6 rounded-xl border border-slate-200 divide-y divide-slate-100 text-sm">
            <div className="flex items-center justify-between gap-4 px-4 py-3">
              <dt className="font-medium text-slate-600">Mijoz ID</dt>
              <dd className="font-bold tabular-nums text-slate-900 truncate">{savedClient.code}</dd>
            </div>
            <div className="flex items-center justify-between gap-4 px-4 py-3">
              <dt className="font-medium text-slate-600">Telefon</dt>
              <dd className="text-slate-900 tabular-nums">{savedClient.phone}</dd>
            </div>
            {savedClient.telegram && (
              <div className="flex items-center justify-between gap-4 px-4 py-3">
                <dt className="font-medium text-slate-600">Telegram</dt>
                <dd className="text-slate-900">@{savedClient.telegram.replace(/^@/, '')}</dd>
              </div>
            )}
            <div className="flex items-center justify-between gap-4 px-4 py-3">
              <dt className="font-medium text-slate-600">Manzil</dt>
              <dd className="text-slate-900 truncate">{savedClient.address}</dd>
            </div>
          </dl>

          <div className="mt-6 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={handleResetForNext}
              className="h-10 px-4 rounded-lg text-sm font-medium text-slate-700 hover:bg-slate-100 inline-flex items-center gap-1.5 focus-visible:ring-2 focus-visible:ring-blue-300 outline-none"
            >
              <Plus className="w-4 h-4" aria-hidden="true" /> Yana bitta mijoz
            </button>
            <button
              type="button"
              onClick={onClose}
              autoFocus
              className="h-10 px-4 rounded-lg bg-slate-900 hover:bg-slate-700 text-white text-sm font-medium transition-colors focus-visible:ring-2 focus-visible:ring-blue-300 focus-visible:ring-offset-2 outline-none"
            >
              Tayyor
            </button>
          </div>
        </div>
      ) : (
        /* ── Forma ── */
        <form onSubmit={handleSubmit} noValidate className="flex-1 flex flex-col min-h-0">
          <div className="flex items-start justify-between gap-4 px-6 pt-6 pb-4">
            <div>
              <h2 className="text-2xl font-bold tracking-tight text-slate-900">{retail ? 'Yangi donalik mijoz' : 'Yangi mijoz'}</h2>
              <p className="mt-0.5 text-sm text-slate-500">{retail ? 'Kod: ism + tartib raqami + D (masalan #Ali_001D)' : 'Mijoz maʼlumotlarini kiriting'}</p>
            </div>
            <button
              type="button"
              onClick={onClose}
              disabled={loading}
              aria-label="Oynani yopiş"
              className="-mr-2 -mt-1 w-10 h-10 rounded-lg flex items-center justify-center text-slate-400 hover:text-slate-700 hover:bg-slate-100 focus-visible:ring-2 focus-visible:ring-blue-300 outline-none"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <div className="flex-1 min-h-0 overflow-y-auto px-6 pb-6">
            {formError && (
              <div role="alert" className="mb-5 text-sm text-rose-600">
                <p className="font-medium">{formError.title}</p>
                {formError.detail && <p className="mt-0.5 text-xs">{formError.detail}</p>}
              </div>
            )}

            <div className="divide-y divide-slate-100">
              <ClientFormSection title="Ism / Taşkilot" required>
                <ClientNameFields
                  idPrefix="add-client"
                  person={personName}
                  org={orgName}
                  onPerson={handlePersonChange}
                  onOrg={handleOrgChange}
                  error={errors.name}
                  autoFocus
                />
              </ClientFormSection>

              <ClientFormSection title="Telefon" required>
                <ClientContactFields
                  idPrefix="add-client"
                  phone={phone}
                  onPhoneChange={handlePhoneChange}
                  telegram={telegram}
                  onTelegram={(v) => {
                    setTelegram(v)
                    if (errors.contact) setErrors((p) => ({ ...p, contact: undefined }))
                  }}
                  error={errors.contact}
                />
              </ClientFormSection>

              <ClientFormSection title="Manzil" required>
                <ClientAddressField
                  idPrefix="add-client"
                  value={region}
                  onChange={(v) => {
                    setRegion(v)
                    if (errors.address) setErrors((p) => ({ ...p, address: undefined }))
                  }}
                  error={errors.address}
                />
              </ClientFormSection>

              <ClientFormSection title="Mijoz turi" required>
                <ClientSegmentPicker
                  idPrefix="add-client"
                  value={segment}
                  onChange={(v) => {
                    setSegment(v)
                    if (errors.segment) setErrors((p) => ({ ...p, segment: undefined }))
                  }}
                  error={errors.segment}
                />
              </ClientFormSection>

              <ClientFormSection title="Holat / ID">
                <ClientStatusPicker
                  idPrefix="add-client"
                  value={status}
                  onChange={(v) => setStatus(v as 'active' | 'vip' | 'inactive')}
                  options={['active', 'vip', 'inactive']}
                />

                {/* Mijoz ID — faqat nomdan avtomatik yasaladi (qo'lda o'zgartirish olib tashlangan) */}
                <div className="min-w-0">
                  <p className="text-sm font-medium text-slate-800">Mijoz ID</p>
                  <p className="mt-0.5 font-mono text-sm text-slate-900 truncate">
                    {clientCode || blankCode(nextSequence)}
                  </p>
                  <p className="mt-0.5 text-xs text-slate-500">
                    Navbatdagi raqam №{nextNum}. Nomdan avtomatik yasaladi.
                  </p>
                  {errors.code && (
                    <p role="alert" className="mt-1.5 text-xs text-rose-600">{errors.code}</p>
                  )}
                </div>
              </ClientFormSection>
            </div>
          </div>

          <div className="flex-shrink-0 flex items-center justify-end gap-2 px-6 py-4 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              disabled={loading}
              className="h-11 px-4 rounded-lg text-[length:calc(15*var(--px))] font-semibold text-slate-800 hover:bg-slate-100 focus-visible:ring-2 focus-visible:ring-slate-400 outline-none disabled:opacity-50"
            >
              Bekor qiliş
            </button>
            <button
              type="submit"
              disabled={loading}
              className="h-10 px-4 rounded-lg bg-slate-900 hover:bg-slate-700 disabled:bg-slate-200 disabled:text-slate-400 text-white text-sm font-medium inline-flex items-center gap-1.5 transition-colors focus-visible:ring-2 focus-visible:ring-blue-300 focus-visible:ring-offset-2 outline-none"
            >
              {loading && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
              {loading ? 'Saqlanmoqda...' : 'Saqlaş'}
            </button>
          </div>
        </form>
      )}
    </Modal>
  )
}

interface ClientDetailModalProps {
  client: Client | null
  isOpen: boolean
  onClose: () => void
  onSuccess: () => void
}

/** Tahrirlaş formasi uçun boşlanğiç qiymatlar */
function clientToForm(c: Client) {
  const isCompany = c.type === 'company'
  const fn = c.first_name || ''
  const cn = c.company_name || ''
  return {
    client_code: c.client_code || c.notes || '',
    type: c.type || 'individual',
    // Eski yozuvlarda company_name köpinça first_name bilan bir xil (jismoniy şaxs uçun) —
    // bunday holda taşkilot maydoni böş körsatiladi.
    first_name: isCompany && fn === cn ? '' : fn,
    last_name: c.last_name || '',
    company_name: !isCompany && cn === fn ? '' : cn,
    phone_primary: c.phone_primary && c.phone_primary !== '—' ? c.phone_primary : '',
    phone_secondary: c.phone_secondary || '',
    email: c.email || '',
    telegram_username: (c.telegram_username || '').replace(/^@/, ''),
    address: c.address || '',
    birthday: c.birthday || '',
    source: c.source || '',
    notes: c.notes || '',
    status: c.status || 'active',
    customer_segment: c.customer_segment || null,
  }
}

/** Mijoz oynasi qobig'i: yozişma ruxsati bo'lsa — SplitWindow (chap — karta, o'ng — suhbat), bo'lmasa — oddiy oyna */
function ClientWindowShell({ split, isOpen, closing, onClose, chat, children }: {
  split: boolean; isOpen: boolean; closing: boolean; onClose: () => void; chat: React.ReactNode; children: React.ReactNode
}) {
  if (split && isOpen) {
    return <SplitWindow left={<div className="flex-1 flex flex-col min-h-0">{children}</div>} right={chat} onClose={onClose} closing={closing} narrowWidth="max-w-2xl" />
  }
  return (
    <Modal isOpen={isOpen} onClose={onClose}
      contentClassName="bg-white rounded-2xl w-full max-w-2xl shadow-2xl max-h-[92dvh] flex flex-col overflow-hidden">
      {children}
    </Modal>
  )
}

type ClientChatData = {
  messages: ChatMsg[]
  telegram: { chat_id: number; username: string | null; name: string | null } | null
  instagram: { contact_id: string; username: string | null; name: string | null; lead_id: string | null } | null
  telegram_handle: string | null
  lead_ids?: string[]
}

/** Mijoz bilan yozişma (/api/clients/chat): Telegram (kompaniya akkaunti) va Instagram (mijozning lidi orqali).
 *  Keş (lib/crm/clientChatCache.ts): qayta ochilganda oxirgi nusxa darhol, yangisi orqada yuklanadi. */
function ClientChatPanel({ clientId }: { clientId: string }) {
  const [data, setData] = useState<ClientChatData | null>(() => getCachedClientChat(clientId) as ClientChatData | null)
  const [err, setErr] = useState('')
  const alive = useRef(true)
  useEffect(() => { alive.current = true; return () => { alive.current = false } }, [])
  // Boshqa mijozga o'tilsa — avval uning keşdagi nusxasi
  useEffect(() => { setData(getCachedClientChat(clientId) as ClientChatData | null); setErr('') }, [clientId])
  const load = useCallback(async () => {
    try {
      const j = await fetchClientChat(clientId)
      if (alive.current) { setData(j as ClientChatData); setErr('') }
    } catch (e: any) {
      // Keşdagi nusxa bo'lsa — u qoladi, xato faqat bo'sh holatda ko'rsatiladi
      if (alive.current) setErr(e?.message || 'Yuklanmadi')
    }
  }, [clientId])
  useEffect(() => { void load() }, [load])

  // Yangi xabar kelsa — yangilanadi. Faqat SHU mijozning lidlari (oldin butun `leads` jadvali kuzatilardi —
  // istalgan lid o'zgarsa ochiq chat qayta yuklanardi). Telegram/Instagram chatlari realtime'da yo'q —
  // ular uchun 30 s da bir so'rov, faqat vkladka ko'rinib turganda.
  const leadKey = (data?.lead_ids || []).slice(0, 90).join(',')
  useEffect(() => {
    const supabase = createClient()
    let t: ReturnType<typeof setTimeout> | null = null
    const again = () => { if (t) clearTimeout(t); t = setTimeout(() => void load(), 800) }
    let ch = supabase.channel(`client_chat_${clientId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'leads', filter: `client_id=eq.${clientId}` }, again)
    if (leadKey) ch = ch.on('postgres_changes', { event: '*', schema: 'public', table: 'leads', filter: `id=in.(${leadKey})` }, again)
    ch.subscribe()
    let lastPoll = Date.now()
    const poll = () => { lastPoll = Date.now(); void load() }
    // Zaxira so'rov — 2 daqiqada bir (avval 30 s): Telegram/Instagram xabari signali darhol keladi (useChatSignal, 2026-12-14)
    const i = setInterval(() => { if (document.visibilityState === 'visible') poll() }, 120_000)
    const onVis = () => { if (document.visibilityState === 'visible' && Date.now() - lastPoll > 30_000) poll() }
    document.addEventListener('visibilitychange', onVis)
    return () => { if (t) clearTimeout(t); clearInterval(i); document.removeEventListener('visibilitychange', onVis); supabase.removeChannel(ch) }
  }, [clientId, load, leadKey])

  useChatSignal(() => void load())

  const tgHandle = data?.telegram?.username || data?.telegram_handle || null
  const channels: ChannelSpec[] = []
  if (!data || data.telegram || tgHandle || !data.instagram) {
    channels.push({
      id: 'telegram', name: data?.telegram?.name, handle: tgHandle,
      openHref: tgHandle ? `https://t.me/${tgHandle}` : null,
      canWrite: Boolean(data?.telegram),
      composeHref: tgHandle ? (t: string) => `https://t.me/${tgHandle}?text=${encodeURIComponent(t)}` : undefined,
      cantWriteNote: err || (tgHandle
        ? "Mijoz kompaniyaning Telegram akkauntiga yozgaç, suhbat şu yerda körinadi va saytdan javob yozsa böladi."
        : "Mijozning Telegram username'i kiritilmagan. Tahrirlaş orqali qöşing."),
      hint: "Kompaniya akkaunti nomidan Telegram'da boradi.",
    })
  }
  if (data?.instagram) {
    channels.push({
      id: 'instagram', name: data.instagram.name, handle: data.instagram.username,
      openHref: data.instagram.username ? `https://instagram.com/${data.instagram.username}` : `https://app.manychat.com/fb584419868088718/chat/${data.instagram.contact_id}`,
      canWrite: true, hint: "Instagram'da boradi; bot shu mijozga 12 soat jim turadi.",
    })
  }
  return (
    <ChatPanel messages={data?.messages || []} channels={channels} loading={!data && !err} onSent={() => void load()} forward={{ clientId }}
      onSend={async (ch, text) => {
        const r = await fetch('/api/clients/chat', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: clientId, channel: ch, text }) })
        if (r.ok) return null
        const j = await r.json().catch(() => null)
        return j?.error || `HTTP ${r.status}`
      }}
      emptyText={(label) => `Bu mijoz bilan ${label}'da yozişma yöq`} />
  )
}

function ClientDetailModal({ client, isOpen, onClose: closeNow, onSuccess, canChat = false }: ClientDetailModalProps & { canChat?: boolean }) {
  // CRM xodimi (admin, menejer): ekran teng ikkiga — chapda mijoz kartasi, o'ngda u bilan yozişma (CRM lid oynasi uslubida)
  const split = canChat && Boolean(client?.id)
  const wide = useWide()
  const { closing, close: closeSplit } = useSplitClose(closeNow)
  const onClose = split ? closeSplit : closeNow
  const [isEditing, setIsEditing] = useState(false)
  const [loading, setLoading] = useState(false)
  const [errors, setErrors] = useState<ClientFormErrors>({})
  const [formError, setFormError] = useState<string | null>(null)
  const [savedRow, setSavedRow] = useState<Client | null>(null)
  const [saveNotice, setSaveNotice] = useState(false)
  const [formData, setFormData] = useState<any>({
    client_code: '',
    type: 'individual',
    first_name: '',
    last_name: '',
    company_name: '',
    phone_primary: '',
    phone_secondary: '',
    email: '',
    telegram_username: '',
    address: '',
    birthday: '',
    source: '',
    notes: '',
    status: 'active',
  })
  const supabase = createClient()
  // Moliya tafsiloti: qarzli buyurtmalar va to'lovlar tarixi (karta ochilganda serverdan)
  const [fin, setFin] = useState<{
    summary: ClientFinance
    debtOrders: { id: string; label: string; name: string; createdAt: string; total: number; debt: number }[]
    payments: { id: string; date: string | null; amount: number; method: 'card' | 'cash'; allocated: number }[]
  } | null>(null)
  const [finLoading, setFinLoading] = useState(false)
  useEffect(() => {
    if (!isOpen || !client?.id) return
    let alive = true
    setFin(null)
    setFinLoading(true)
    fetch(`/api/finance/clients-summary?clientId=${client.id}`, { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => { if (alive) setFin(j && j.summary ? j : null) })
      .catch(() => {})
      .finally(() => { if (alive) setFinLoading(false) })
    return () => { alive = false }
  }, [isOpen, client?.id])

  useEffect(() => {
    if (client) {
      setFormData(clientToForm(client))
      setIsEditing(false)
      setErrors({})
      setFormError(null)
      setSavedRow(null)
      setSaveNotice(false)
    }
  }, [client, isOpen])

  if (!isOpen || !client) return null

  // Saqlangandan keyin yangilangan qatorni körsatamiz (ota sahifa tanlangan mijozni yangilamaydi)
  const shown: Client = savedRow && savedRow.id === client.id ? savedRow : client
  const clientName = shown.company_name || `${shown.first_name || ''} ${shown.last_name || ''}`.trim() || 'Mijoz'
  const idCode = shown.client_code || shown.notes || null
  const extraNotes = shown.notes && !shown.notes.startsWith('#') && !shown.notes.startsWith('ID') ? shown.notes : null
  const statusMeta = CLIENT_STATUS_META[shown.status] || CLIENT_STATUS_META.active
  const initials = clientInitials(clientName)
  const contactPerson =
    shown.type === 'company' && shown.first_name && shown.first_name !== shown.company_name
      ? `${shown.first_name} ${shown.last_name || ''}`.trim()
      : null

  function startEditing() {
    setFormData(clientToForm(shown))
    setErrors({})
    setFormError(null)
    setSaveNotice(false)
    setIsEditing(true)
  }

  function setField(key: string, value: string) {
    setFormData((prev: any) => ({ ...prev, [key]: value }))
  }

  async function handleSaveEdit(e: React.FormEvent) {
    e.preventDefault()
    if (!client) return

    const person = String(formData.first_name || '').trim()
    const org = String(formData.company_name || '').trim()
    const cleanPhone = String(formData.phone_primary || '').trim()
    const cleanTg = String(formData.telegram_username || '').trim().replace(/^@/, '')
    const address = String(formData.address || '').trim()

    let code = String(formData.client_code || '').trim()
    if (code && !code.startsWith('#')) code = '#' + code

    const nextErrors: ClientFormErrors = {}
    if (!person && !org) nextErrors.name = "Mijoz ismi yoki taşkilot nomidan kamida bittasini kiriting"
    if (!cleanPhone.replace(/\D/g, '')) nextErrors.contact = 'Telefon raqamini kiriting'
    else {
      // "—" (eski bo'sh qiymat) raqam emas — phoneProblem uni bo'sh deb qabul qiladi
      const contactProblem = phoneProblem(cleanPhone) || telegramProblem(cleanTg)
      if (contactProblem) nextErrors.contact = contactProblem
    }
    if (!address) nextErrors.address = "Viloyat yoki şaharni tanlang"
    if (!code) nextErrors.code = "Mijoz ID kiritilişi şart"
    else {
      const codeErr = validateClientCode(code)
      if (codeErr) nextErrors.code = codeErr
    }
    setErrors(nextErrors)
    if (Object.keys(nextErrors).length > 0) return

    setLoading(true)
    setFormError(null)
    try {
      if (code.toLowerCase() !== (client.client_code || '').toLowerCase()) {
        const { data: dup } = await supabase
          .from('clients')
          .select('id')
          .ilike('client_code', escapeIlikePattern(code))
          .neq('id', client.id)
          .maybeSingle()

        if (dup) {
          setErrors({ code: `"${code}" kodi boşqa mijozda allaqaçon mavjud` })
          setLoading(false)
          return
        }
      }

      const updatePayload = {
        ...formData,
        type: org ? 'company' : 'individual',
        first_name: person || org,
        company_name: org || person || null,
        phone_primary: cleanPhone || '—',
        telegram_username: cleanTg || null,
        address,
        client_code: code,
        notes: formData.notes || null,
        birthday: formData.birthday || null,
        updated_at: new Date().toISOString()
      }

      const { data, error } = await supabase.from('clients').update(updatePayload).eq('id', client.id).select('*').single()
      if (error) throw error

      setSavedRow((data as Client) || ({ ...shown, ...updatePayload } as Client))
      setSaveNotice(true)
      setIsEditing(false)
      onSuccess()
    } catch (err: any) {
      console.error('Error updating client:', err)
      setFormError("Mijozni tahrirlaşda xatolik yuz berdi" + (err?.message ? `: ${err.message}` : ''))
    } finally {
      setLoading(false)
    }
  }

  async function handleDeleteClient() {
    if (!client) return
    const current = shown
    setLoading(true)
    try {
      // Fetch authenticated user
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) {
        await alertDialog({ title: 'Öçiriş rad etildi', message: 'Foydalanuvçi autentifikatsiyadan ötmagan. Qayta kiring.', tone: 'error' })
        setLoading(false)
        return
      }

      // Fetch employee role from employees table strictly
      const { data: emp } = await supabase
        .from('employees')
        .select('role')
        .or(`id.eq.${user.id},email.eq.${user.email}`)
        .maybeSingle()

      const userRole = emp?.role
      if (!userRole || !['admin', 'manager'].includes(userRole)) {
        await alertDialog({ title: 'Öçiriş rad etildi', message: 'Mijozni faqat admin yoki menejer öçira oladi.', tone: 'error' })
        setLoading(false)
        return
      }

      if (!(await confirmDialog({ title: `"${clientName}" mijozi öçirilsinmi?`, tone: 'danger', confirmLabel: 'Öçiriş', cancelLabel: 'Bekor qiliş' }))) {
        setLoading(false)
        return
      }

      const [{ count: orderCount }, { count: reminderCount }] = await Promise.all([
        supabase.from('orders').select('id', { count: 'exact', head: true }).eq('client_id', current.id),
        supabase.from('client_reminders').select('id', { count: 'exact', head: true }).eq('client_id', current.id)
      ])

      const hasRelations = (orderCount || 0) > 0 || (reminderCount || 0) > 0

      if (hasRelations) {
        // Uch yo'l: butunlay o'chirish / faqat arxivlash / hech narsa qilmaslik (Esc yoki "Bekor qilish")
        const choice = await choiceDialog({
          title: `Mijozda ${orderCount || 0} ta buyurtma bor`,
          message: 'Butunlay öçirilsa — mijoz bazadan öçadi, buyurtmalar mijozsiz (mehmon) bölib saqlanadi.\nArxivlansa — mijoz nofaol bölib qoladi, hammasi joyida turadi.',
          tone: 'warning',
          options: [
            { value: 'cancel', label: 'Bekor qiliş', tone: 'neutral' },
            { value: 'archive', label: 'Faqat arxivlaş', tone: 'neutral' },
            { value: 'delete', label: 'Butunlay öçiriş', tone: 'danger' },
          ],
          focusIndex: 1,
        })
        if (!choice || choice === 'cancel') {
          setLoading(false)
          return
        }
        const forceDelete = choice === 'delete'

        if (forceDelete) {
          // Unlink orders: set client_id to null and preserve client_code in hashtags
          const { data: clientOrders } = await supabase
            .from('orders')
            .select('id, hashtags')
            .eq('client_id', current.id)

          if (clientOrders && clientOrders.length > 0) {
            for (const o of clientOrders) {
              const currentTags = Array.isArray(o.hashtags) ? o.hashtags : []
              const codeTag = current.client_code ? (current.client_code.startsWith('#') ? current.client_code : `#${current.client_code}`) : null
              const updatedTags = codeTag && !currentTags.includes(codeTag) ? [...currentTags, codeTag] : currentTags

              await supabase
                .from('orders')
                .update({ client_id: null, hashtags: updatedTags })
                .eq('id', o.id)
            }
          }

          // Delete reminders and aliases
          await supabase.from('client_reminders').delete().eq('client_id', current.id)
          await supabase.from('client_hashtag_aliases').delete().eq('client_id', current.id)

          // Delete the client completely
          const { error: delErr } = await supabase.from('clients').delete().eq('id', current.id)
          if (delErr) throw delErr

          // Muvaffaqiyat — bloklovçi oyna emas, qisqa xabar (HOLAT.md I6)
          showToast('Mijoz öçirildi, uning buyurtmalari saqlab qolindi')
        } else {
          const { error: archiveErr } = await supabase.from('clients').update({ status: 'inactive' }).eq('id', current.id)
          if (archiveErr) throw archiveErr

          showToast('Mijoz arxivlandi (nofaol)')
        }
      } else {
        await supabase.from('client_hashtag_aliases').delete().eq('client_id', current.id)
        const { error: delErr } = await supabase.from('clients').delete().eq('id', current.id)
        if (delErr) throw delErr

        showToast('Mijoz öçirildi')
      }

      onSuccess()
      onClose()
    } catch (err: any) {
      console.error('Error deleting client:', err)
      await alertDialog({ title: 'Mijozni öçirib bölmadi', message: err?.message, tone: 'error' })
    } finally {
      setLoading(false)
    }
  }

  const closeButton = (
    <button
      type="button"
      onClick={onClose}
      disabled={loading}
      aria-label="Oynani yopiş"
      className="-mr-2 -mt-1 w-10 h-10 shrink-0 rounded-lg flex items-center justify-center text-slate-400 hover:text-slate-700 hover:bg-slate-100 focus-visible:ring-2 focus-visible:ring-blue-300 outline-none"
    >
      <X className="w-5 h-5" />
    </button>
  )

  // Körsatiş qismlari — kompyuterda bitta ustun, telefonda 3 bölim (Yozişma, Mijoz, Tarix) içida
  const infoPart = !shown ? null : (
    <>
            {saveNotice && (
              <div role="status" className="text-sm">
                <p className="flex items-center gap-1.5 text-emerald-700">
                  <Check className="w-4 h-4" aria-hidden="true" />
                  Özgarişlar saqlandi.
                </p>
              </div>
            )}

            <dl className="rounded-lg border border-slate-200 divide-y divide-slate-200 text-[length:calc(15*var(--px))]">
              <div className="flex items-center justify-between gap-4 px-4 py-3">
                <dt className="font-medium text-slate-600">Mijoz ID</dt>
                <dd className="font-bold tabular-nums text-slate-900 truncate">{idCode || '—'}</dd>
              </div>
              {contactPerson && (
                <div className="flex items-center justify-between gap-4 px-4 py-3">
                  <dt className="font-medium text-slate-600">Mijoz ismi</dt>
                  <dd className="text-slate-900 truncate">{contactPerson}</dd>
                </div>
              )}
              <div className="flex items-center justify-between gap-4 px-4 py-3">
                <dt className="font-medium text-slate-600">Telefon</dt>
                <dd className="text-slate-900 tabular-nums">{formatDisplayPhone(shown.phone_primary)}</dd>
              </div>
              {shown.phone_secondary && (
                <div className="flex items-center justify-between gap-4 px-4 py-3">
                  <dt className="font-medium text-slate-600">Qöşimça telefon</dt>
                  <dd className="text-slate-900 tabular-nums">{formatDisplayPhone(shown.phone_secondary)}</dd>
                </div>
              )}
              <div className="flex items-center justify-between gap-4 px-4 py-3">
                <dt className="font-medium text-slate-600">Telegram</dt>
                <dd className="text-slate-900 truncate">
                  {shown.telegram_username ? (
                    <a
                      href={`https://t.me/${shown.telegram_username.replace(/^@/, '')}`}
                      target="_blank"
                      rel="noreferrer"
                      className="text-blue-600 hover:underline"
                    >
                      @{shown.telegram_username.replace(/^@/, '')}
                    </a>
                  ) : '—'}
                </dd>
              </div>
              {shown.email && (
                <div className="flex items-center justify-between gap-4 px-4 py-3">
                  <dt className="font-medium text-slate-600">Email</dt>
                  <dd className="text-slate-900 truncate" title={shown.email}>{shown.email}</dd>
                </div>
              )}
              <div className="flex items-center justify-between gap-4 px-4 py-3">
                <dt className="font-medium text-slate-600">Manzil</dt>
                <dd className="text-slate-900 text-right">{shown.address || '—'}</dd>
              </div>
            </dl>

            <dl className="grid grid-cols-3 rounded-lg border border-slate-200 divide-x divide-slate-200">
              <div className="px-4 py-3">
                <dt className="text-[length:calc(13*var(--px))] font-medium text-slate-600">Buyurtmalar</dt>
                <dd className="mt-1 text-xl font-bold tracking-tight text-slate-900 tabular-nums">{shown.total_orders || 0} ta</dd>
              </div>
              <div className="px-4 py-3">
                <dt className="text-[length:calc(13*var(--px))] font-medium text-slate-600">Oxirgi buyurtma</dt>
                <dd className="mt-1 text-xl font-bold tracking-tight text-slate-900 tabular-nums">
                  {shown.last_order_date ? formatDate(shown.last_order_date) : '—'}
                </dd>
              </div>
              <div className="px-4 py-3 min-w-0">
                <dt className="text-[length:calc(13*var(--px))] font-medium text-slate-600">Jami xarid</dt>
                <dd className="mt-1 text-xl font-bold tracking-tight text-slate-900 tabular-nums truncate">
                  {formatCurrency(shown.total_spent || 0)}
                </dd>
              </div>
            </dl>
    </>
  )
  const finPart = !shown ? null : (
    <>
            {/* Moliya: qarz, to'langan, avans; qarzli buyurtmalar va to'lovlar tarixi */}
            {finLoading ? (
              <p className="flex items-center gap-2 text-xs text-slate-500"><Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" /> Tölovlar yuklanmoqda…</p>
            ) : fin && (fin.summary.orders > 0 || fin.summary.spent > 0) ? (
              <section aria-label="Mijoz moliyasi" className="space-y-3">
                {/* Balans: minus — qarz, plyus — oldindan to'lov (qarz va avans bitta raqamda) */}
                <dl className="grid grid-cols-2 rounded-xl border border-slate-200 divide-x divide-slate-200">
                  <div className="px-4 py-3 min-w-0">
                    <dt className="text-[length:calc(13*var(--px))] font-medium text-slate-600">Balans</dt>
                    <dd className="mt-1 text-base font-semibold tabular-nums truncate">
                      <BalanceValue debt={fin.summary.debt} credit={fin.summary.credit} zero="0 söm" />
                    </dd>
                  </div>
                  <div className="px-4 py-3 min-w-0">
                    <dt className="text-[length:calc(13*var(--px))] font-medium text-slate-600">Tölangan</dt>
                    <dd className="mt-1 text-xl font-bold tracking-tight text-slate-900 tabular-nums truncate">{formatCurrency(fin.summary.paid)}</dd>
                  </div>
                </dl>
                {fin.debtOrders.length > 0 && (
                  <div>
                    <p className="text-xs font-medium text-slate-500 mb-1.5">Qarzli buyurtmalar</p>
                    <ul className="rounded-xl border border-slate-200 divide-y divide-slate-100 max-h-40 overflow-y-auto">
                      {fin.debtOrders.map((o) => (
                        <li key={o.id} className="flex items-center justify-between gap-3 px-3 py-2 text-sm">
                          <span className="min-w-0 truncate"><span className="font-semibold tabular-nums text-slate-900">{o.label}</span>{o.name ? <span className="text-slate-600"> · {o.name}</span> : null}</span>
                          <span className="shrink-0 tabular-nums text-rose-600 font-medium">{formatCurrency(o.debt)}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
                {fin.payments.length > 0 && (
                  <div>
                    <p className="text-xs font-medium text-slate-500 mb-1.5">Tölovlar tarixi</p>
                    <ul className="rounded-xl border border-slate-200 divide-y divide-slate-100 max-h-40 overflow-y-auto">
                      {fin.payments.map((p) => (
                        <li key={p.id} className="flex items-center justify-between gap-3 px-3 py-2 text-sm">
                          <span className="text-slate-600 tabular-nums">{p.date ? p.date.split('-').reverse().join('.') : '—'} · {p.method === 'cash' ? 'Naqd' : 'Karta'}</span>
                          <span className="shrink-0 tabular-nums font-medium text-slate-900">{formatCurrency(p.amount)}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </section>
            ) : null}
    </>
  )
  const notesPart = (
    <>
            {extraNotes && (
              <div>
                <p className="text-base font-bold tracking-tight text-slate-900">Izoh</p>
                <p className="mt-1 text-sm text-slate-700 leading-relaxed whitespace-pre-wrap">{extraNotes}</p>
              </div>
            )}
    </>
  )
  const historyPart = shown ? <ClientSalesHistory clientId={shown.id} /> : null
  const deleteButton = (
            <button
              type="button"
              onClick={handleDeleteClient}
              disabled={loading}
              className="h-10 px-3 -ml-3 rounded-lg text-sm font-medium text-rose-600 hover:bg-rose-50 inline-flex items-center gap-1.5 focus-visible:ring-2 focus-visible:ring-rose-200 outline-none disabled:opacity-50"
            >
              {loading ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" /> : <Trash2 className="w-4 h-4" aria-hidden="true" />}
              Öçiriş
            </button>
  )
  const editButton = (
              <button
                type="button"
                onClick={startEditing}
                disabled={loading}
                className="h-11 px-5 rounded-lg bg-[#373435] hover:bg-[#4a4748] text-white text-[length:calc(15*var(--px))] font-bold inline-flex items-center gap-2 transition-colors focus-visible:ring-2 focus-visible:ring-slate-400 focus-visible:ring-offset-2 outline-none disabled:opacity-50"
              >
                <Pencil className="w-4 h-4" aria-hidden="true" />
                Tahrirlaş
              </button>
  )
  const chatPanel = client?.id ? <ClientChatPanel clientId={client.id} /> : null

  // Telefon (egasi, 2026-12-12): lid oynasidagidek 3 ta katta bölim; tahrirlaş — odatdagi oynada
  if (!wide && isOpen && shown && !isEditing) {
    return (
      <MobileLeadShell title={clientName} onClose={loading ? () => {} : onClose}
        subtitle={<span className="inline-flex items-center gap-1.5">{idCode ? <b className="tabular-nums">{idCode}</b> : null}<span className={`w-2 h-2 rounded-full ${statusMeta.dot}`} aria-hidden="true" />{statusMeta.label}</span>}
        sections={[
          ...(split ? [{ id: 'chat', label: 'Yozişma', icon: Send, fill: true, hint: 'Mijoz bilan suhbat', content: chatPanel }] : []),
          { id: 'client', label: 'Mijoz', icon: User, hint: `${formatDisplayPhone(shown.phone_primary)} · balans, tölovlar`,
            content: <div className="space-y-5">{infoPart}{finPart}{notesPart}<div className="flex items-center justify-between gap-2 pt-1">{deleteButton}{editButton}</div></div> },
          { id: 'history', label: 'Tarix', icon: ShoppingBag, hint: `${shown.total_orders || 0} ta buyurtma${shown.last_order_date ? ` · oxirgisi ${formatDate(shown.last_order_date)}` : ''}`,
            content: <div className="space-y-5">{historyPart}</div> },
        ]} />
    )
  }

  return (
    <ClientWindowShell split={split} isOpen={isOpen} closing={closing} onClose={loading ? () => {} : onClose}
      chat={chatPanel}>
      {isEditing ? (
        <form onSubmit={handleSaveEdit} noValidate className="flex-1 flex flex-col min-h-0">
          <div className={cn('flex justify-between gap-4 px-6', split ? cn(SPLIT_HEAD_H, 'shrink-0 items-center border-b border-slate-100') : 'items-start pt-6 pb-4')}>
            <div className="min-w-0">
              <h2 className="text-2xl font-bold tracking-tight text-slate-900">Mijozni tahrirlaş</h2>
              <p className="mt-0.5 text-sm text-slate-500 truncate">{clientName}</p>
            </div>
            {closeButton}
          </div>

          <div className="flex-1 min-h-0 overflow-y-auto px-6 pb-6">
            {formError && (
              <p role="alert" className="mb-5 text-sm text-rose-600">{formError}</p>
            )}

            <div className="divide-y divide-slate-100">
              <ClientFormSection title="Ism / Taşkilot" required>
                <ClientNameFields
                  idPrefix="edit-client"
                  person={formData.first_name}
                  org={formData.company_name}
                  onPerson={(v) => {
                    setField('first_name', v)
                    if (errors.name) setErrors((p) => ({ ...p, name: undefined }))
                  }}
                  onOrg={(v) => {
                    setField('company_name', v)
                    if (errors.name) setErrors((p) => ({ ...p, name: undefined }))
                  }}
                  error={errors.name}
                />
              </ClientFormSection>

              <ClientFormSection title="Telefon" required>
                <ClientContactFields
                  idPrefix="edit-client"
                  phone={formData.phone_primary}
                  onPhoneChange={(v) => {
                    setField('phone_primary', v)
                    if (errors.contact) setErrors((p) => ({ ...p, contact: undefined }))
                  }}
                  telegram={formData.telegram_username}
                  onTelegram={(v) => {
                    setField('telegram_username', v)
                    if (errors.contact) setErrors((p) => ({ ...p, contact: undefined }))
                  }}
                  error={errors.contact}
                />
                <div>
                  <label htmlFor="edit-client-phone2" className={clientLabelCls}>
                    Qöşimça telefon <span className="font-normal text-slate-400">(ixtiyoriy)</span>
                  </label>
                  <PhoneInput
                    id="edit-client-phone2"
                    value={formData.phone_secondary}
                    onValueChange={(v) => setField('phone_secondary', v)}
                    className={clientInputCls(false, 'tabular-nums')}
                  />
                </div>
              </ClientFormSection>

              <ClientFormSection title="Manzil" required>
                <ClientAddressField
                  idPrefix="edit-client"
                  value={formData.address}
                  onChange={(v) => {
                    setField('address', v)
                    if (errors.address) setErrors((p) => ({ ...p, address: undefined }))
                  }}
                  error={errors.address}
                />
              </ClientFormSection>

              <ClientFormSection title="Mijoz turi">
                <ClientSegmentPicker
                  idPrefix="edit-client"
                  value={formData.customer_segment}
                  onChange={(v) => setField('customer_segment', v)}
                />
              </ClientFormSection>

              <ClientFormSection title="Holat / ID">
                <ClientStatusPicker
                  idPrefix="edit-client"
                  value={formData.status}
                  onChange={(v) => setField('status', v)}
                  options={['active', 'vip', 'inactive', 'blacklist']}
                />
                <div>
                  <label htmlFor="edit-client-code" className={clientLabelCls}>Mijoz ID</label>
                  <input
                    id="edit-client-code"
                    type="text"
                    value={formData.client_code}
                    onChange={(e) => {
                      setField('client_code', e.target.value)
                      if (errors.code) setErrors((p) => ({ ...p, code: undefined }))
                    }}
                    spellCheck={false}
                    autoComplete="off"
                    aria-invalid={Boolean(errors.code)}
                    aria-describedby={errors.code ? 'edit-client-code-err' : 'edit-client-code-hint'}
                    className={clientInputCls(Boolean(errors.code), 'font-mono')}
                  />
                  {errors.code ? (
                    <p id="edit-client-code-err" role="alert" className="mt-1.5 text-xs text-rose-600">{errors.code}</p>
                  ) : (
                    <p id="edit-client-code-hint" className="mt-1.5 text-xs text-slate-500">#hashtag, probel va belgilarsiz</p>
                  )}
                </div>
              </ClientFormSection>

              <ClientFormSection title="Izoh">
                <div>
                  <label htmlFor="edit-client-notes" className="sr-only">Izoh</label>
                  <textarea
                    id="edit-client-notes"
                    value={formData.notes}
                    onChange={(e) => setField('notes', e.target.value)}
                    rows={2}
                    className="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 bg-white text-sm text-slate-900 placeholder:text-slate-400 outline-none transition-colors focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                  />
                </div>
              </ClientFormSection>
            </div>
          </div>

          <div className={cn('flex-shrink-0 flex items-center justify-end gap-2 px-6 border-t border-slate-100', split ? SPLIT_FOOT_H : 'py-4')}>
            <button
              type="button"
              onClick={() => {
                setIsEditing(false)
                setErrors({})
                setFormError(null)
              }}
              disabled={loading}
              className="h-11 px-4 rounded-lg text-[length:calc(15*var(--px))] font-semibold text-slate-800 hover:bg-slate-100 focus-visible:ring-2 focus-visible:ring-slate-400 outline-none disabled:opacity-50"
            >
              Bekor qiliş
            </button>
            <button
              type="submit"
              disabled={loading}
              className="h-10 px-4 rounded-lg bg-slate-900 hover:bg-slate-700 disabled:bg-slate-200 disabled:text-slate-400 text-white text-sm font-medium inline-flex items-center gap-1.5 transition-colors focus-visible:ring-2 focus-visible:ring-blue-300 focus-visible:ring-offset-2 outline-none"
            >
              {loading && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
              {loading ? 'Saqlanmoqda...' : 'Saqlaş'}
            </button>
          </div>
        </form>
      ) : (
        <div className="flex-1 flex flex-col min-h-0">
          {/* ── Sarlavha ── (yozişma yonida — suhbat sarlavhasi bilan bir balandlikda) */}
          <div className={cn('flex justify-between gap-4 px-6', split ? cn(SPLIT_HEAD_H, 'shrink-0 items-center border-b border-slate-100 mb-4') : 'items-start pt-6 pb-4')}>
            <div className="flex items-center gap-3 min-w-0">
              <span
                className="w-11 h-11 shrink-0 rounded-full bg-slate-100 text-slate-700 flex items-center justify-center text-sm font-semibold"
                aria-hidden="true"
              >
                {initials || <User className="w-5 h-5 text-slate-400" />}
              </span>
              <div className="min-w-0">
                <h2 className="text-2xl font-bold tracking-tight text-slate-900 truncate">{clientName}</h2>
                <p className="mt-0.5 text-sm text-slate-500 flex items-center gap-2 flex-wrap">
                  <span>{shown.type === 'company' ? 'Taşkilot' : 'Jismoniy şaxs'}</span>
                  {shown.customer_segment && (
                    <span className="rounded-md bg-slate-100 px-1.5 py-px text-xs font-semibold text-slate-700">
                      {SEGMENT_META[shown.customer_segment].label}
                    </span>
                  )}
                  <span className="text-slate-300" aria-hidden="true">·</span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className={`w-2 h-2 rounded-full ${statusMeta.dot}`} aria-hidden="true" />
                    {statusMeta.label}
                  </span>
                </p>
              </div>
            </div>
            {closeButton}
          </div>

          <div className="flex-1 min-h-0 overflow-y-auto px-6 pb-6 space-y-5">
            {infoPart}

            {finPart}

            {/* Sotuv tarixi: murojaatlar (lidlar) va buyurtmalar */}
            {historyPart}

            {notesPart}
          </div>

          <div className={cn('flex-shrink-0 flex items-center justify-between gap-2 px-6 border-t border-slate-100', split ? SPLIT_FOOT_H : 'py-4')}>
            {deleteButton}
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                disabled={loading}
                className="h-11 px-4 rounded-lg text-[length:calc(15*var(--px))] font-semibold text-slate-800 hover:bg-slate-100 focus-visible:ring-2 focus-visible:ring-slate-400 outline-none disabled:opacity-50"
              >
                Yopiş
              </button>
              {editButton}
            </div>
          </div>
        </div>
      )}
    </ClientWindowShell>
  )
}

/** Serverda tayyorlangan birinchi ma'lumot: mijozlar va ularning moliyasi (sahifa ochilishi bilan ko'rinadi) */
export type ClientsInitial = { clients: Client[]; fin: Record<string, ClientFinance> | null; generatedAt?: number }

export function ClientsClient({ initial, canChat = false }: { initial?: ClientsInitial; canChat?: boolean } = {}) {
  const [clients, setClients] = useState<Client[]>([])
  const [loading, setLoading] = useState(!initial)
  // Yuklash xatosi — "Mijoz topilmadi" o'rniga aniq xabar (aks holda menejer takroriy mijoz ochib yuborardi)
  const [loadErr, setLoadErr] = useState('')
  // Sichqoncha qatorda 150 ms tursa — mijoz chati oldindan yuklanadi (oyna ochilganda tayyor bo'lsin).
  // Ro'yxat ustidan tez o'tib ketganda so'rov ketmaydi. Faqat chatni ko'radiganlar uchun (admin, menejer).
  const hoverTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const rowHoverCancel = () => { if (hoverTimerRef.current) clearTimeout(hoverTimerRef.current); hoverTimerRef.current = null }
  const rowHoverPrefetch = (id: string) => {
    if (!canChat) return
    rowHoverCancel()
    hoverTimerRef.current = setTimeout(() => prefetchClientChat(id), 150)
  }
  useEffect(() => rowHoverCancel, [])
  const [searchQuery, setSearchQuery] = useState('')
  // Asosiy mijozlar (#Ism0262) yoki donalik mijozlar (#Ism_001D)
  // VIP (2026-11-27) — alohida bo'lim: BARCHA mijozlar umumiy summa bo'yicha ko'pdan kamga, qatordan to'lov qabul qilinadi
  const [kindRaw, setKind] = usePersistentState<'main' | 'retail' | 'vip'>('clients.kind', 'main')
  // Asosiy/donalik ajratiş öçiq bölsa (lib/crm/fields.ts) — bitta röyxat; eski saqlangan 'retail' → 'main'
  const kind: 'main' | 'retail' | 'vip' = !hasFeature('clients_retail') && kindRaw === 'retail' ? 'main' : kindRaw
  // Holat filtri har bir turda alohida (tab almashganda yo'qolmaydi, ro'yxat qayta tuzilmaydi).
  // "VIP" filtrdan olib tashlandi — eski saqlangan 'vip' qiymati "Hammasi" bo'lib ochiladi
  const [statusByKind, setStatusByKind] = usePersistentState<Record<'main' | 'retail', string>>('clients.status', { main: 'all', retail: 'all' })
  const statusOf = (k: 'main' | 'retail') => (statusByKind[k] === 'vip' ? 'all' : statusByKind[k] || 'all')
  const statusFilter = kind === 'vip' ? 'all' : statusOf(kind)
  const setStatusFilter = (v: string) => { if (kind !== 'vip') setStatusByKind((p) => ({ ...p, [kind]: v })) }
  // To'lov qabul qilish — Moliya huquqi bor rollar (admin, menejer)
  const dashUser = useDashboardUser()
  const canTakePayment = ['admin', 'manager', 'accountant'].includes(String(dashUser?.role || '').toLowerCase())
  const [payClient, setPayClient] = useState<{ id: string; name: string; code: string | null; debt: number } | null>(null)
  const [sortOrder, setSortOrder] = usePersistentState<'asc' | 'desc'>('clients.sort', 'asc')
  // Jadval sarlavhasini bosib saralaş (2026-11-26): ID (standart) / buyurtmalar soni / balans
  const [sortKey, setSortKey] = usePersistentState<'id' | 'orders' | 'balance'>('clients.sortKey', 'id')
  const sortBy = (k: 'id' | 'orders' | 'balance') => {
    if (sortKey === k) setSortOrder((p) => (p === 'asc' ? 'desc' : 'asc'))
    else { setSortKey(k); setSortOrder(k === 'orders' ? 'desc' : 'asc') }
  }
  const [isAddModalOpen, setIsAddModalOpen] = useState(false)
  const [selectedClient, setSelectedClient] = useState<Client | null>(null)
  const [isDetailModalOpen, setIsDetailModalOpen] = useState(false)
  // Klaviatura: "+" (asosiy qator yoki raqamlar paneli) — yangi mijoz. Matn yozilayotganda,
  // ochiq oyna/menyu bo'lsa yoki Ctrl/Alt bilan (masshtab) bosilsa — ishlamaydi.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== '+' || e.ctrlKey || e.metaKey || e.altKey || e.repeat || e.defaultPrevented) return
      const t = e.target instanceof HTMLElement ? e.target : null
      if (t?.closest('input, textarea, select, [contenteditable=""], [contenteditable="true"]')) return
      if (document.querySelector('[role="dialog"], [role="alertdialog"], [role="menu"]')) return
      e.preventDefault()
      setIsAddModalOpen(true)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])


  const supabase = createClient()

  // Birinchi yuklashda spinner; keyingi (realtime) yangilanishlar — jimgina, jadval almashib miltillamaydi
  const firstLoadRef = useRef(true)
  async function fetchClients(pre?: ClientsInitial) {
    if (firstLoadRef.current && !pre) setLoading(true)
    try {
      // Birinchi ochilishda ma'lumot serverdan tayyor keladi (pre) — brauzer bazaga so'rov yubormaydi.
      // Keyingi (realtime) yangilanishlarda — bu yerda so'raladi.
      // Moliya (buyurtmalar, qarz, kirimlar, avans) — serverda bitta hisob; brauzer barcha kirim va buyurtmalarni yuklamaydi
      const [{ data: clientsData, error: clientsErr }, finRes] = pre
        ? [{ data: pre.clients, error: null }, pre.fin ? { clients: pre.fin } : null]
        : await Promise.all([
          selectAll<any>((a, b) => supabase.from('clients').select('*').order('id').range(a, b)),
          fetch('/api/finance/clients-summary', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).catch(() => null),
        ])

      if (clientsErr) throw clientsErr

      const fin = (finRes?.clients || {}) as Record<string, ClientFinance>
      const now = Date.now()

      const list = ((clientsData || []) as Client[]).map(client => {
        const f = fin[client.id]
        // Moliya javobi kelmasa — bazadagi qiymatlar o'zgarmaydi
        if (!finRes) return client
        const last = [f?.lastActivity, client.last_order_date].filter(Boolean).sort().pop() || undefined
        return {
          ...client,
          status: activityStatus(client, last, now),
          last_order_date: last,
          total_spent: f?.spent || 0,
          total_orders: f?.orders || 0,
          // Umumiy summa: buyurtmalar narxi + boshlang'ich qoldiq (tizimdan oldingi qarzlar)
          orders_sum: (f?.ordersSum || 0) + (f?.openingSum || 0),
          debt: f?.debt || 0,
          credit: f?.credit || 0,
        }
      })

      setClients(list)
      setLoadErr(finRes ? '' : "Balans va buyurtma sonlari yuklanmadi")

      // Hisoblangan holat (faollik, oxirgi faollik sanasi, jami summa, buyurtmalar soni) bazaga QAYTA YOZILMAYDI (2026-12-02).
      // Oldin har ochilishda farq bo'lsa brauzer bazaga yozardi: har yozuv realtime orqali boshqa xodimlarning ochiq Mijozlar
      // sahifasini to'liq qayta yuklatardi, buyurtma yoki to'lovdan keyin esa farq doim chiqardi (ta'riflari server API'larinikidan
      // farq qiladi). Ekranda baribir shu yerda hisoblangan qiymat ko'rinadi — bazadagi ustunlar faqat zaxira.
    } catch (error) {
      console.error('Error fetching clients:', error)
      setLoadErr('Mijozlar röyxati yuklanmadi. Internetni tekşiring.')
    } finally {
      firstLoadRef.current = false
      setLoading(false)
    }
  }

  // Kanbandagi pulga aloqasi yöq özgarişlar (Bajarildi, sudraş, "Bosilmoqda") butun jadvalni qayta yuklatmasin
  const orderMoneyRef = useRef(createOrderMoneyFilter())

  useEffect(() => {
    fetchClients(initial)
    // Fonda oldindan yuklangan (eski) nusxa — avval u ko'rinadi, keyin jimgina yangilanadi (HOLAT.md N2)
    if (initial && isStaleData(initial.generatedAt)) void fetchClients()
    // Taqqoslaş uçun boşlang'iç holat — bitta yengil so'rov. Sahifa chizilib bo'lgach (2 s keyin, bo'sh paytda):
    // ochilishdagi asosiy so'rovlar bilan tarmoq uchun bellashmasin. Seed bo'lmaguncha kelgan hodisa — ehtiyot uchun qayta yuklash
    const seedTimer = setTimeout(() => {
      const run = () => selectAll<any>((a, b) => supabase.from('orders').select(ORDER_MONEY_COLUMNS).order('id').range(a, b))
        .then(({ data }: { data: any[] | null }) => orderMoneyRef.current.seed(data))
      if ('requestIdleCallback' in window) (window as any).requestIdleCallback(run, { timeout: 3000 }); else run()
    }, 2000)

    // Realtime: bir nechta o'zgarish ketma-ket kelsa — bitta qayta yuklash (1 s kutib)
    let timer: ReturnType<typeof setTimeout> | null = null
    const scheduleReload = () => {
      if (timer) clearTimeout(timer)
      timer = setTimeout(fetchClients, 1000)
    }
    const channel = supabase
      .channel('realtime_clients_expenses_channel')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'clients' },
        () => scheduleReload()
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'expenses' },
        () => scheduleReload()
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'orders' },
        (payload: any) => { if (orderMoneyRef.current.changed(payload)) scheduleReload() }
      )
      .subscribe()

    return () => {
      clearTimeout(seedTimer)
      if (timer) clearTimeout(timer)
      supabase.removeChannel(channel)
    }
    // Holat tabini almashtirish qayta yuklamaydi (filtr brauzerda) — oldin har tab bosilganda hammasi qayta yuklanardi
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [supabase])

  // Qidiruv kechiktirilgan qiymat bilan: harf darhol yoziladi, jadval esa bo'sh vaqtda filtrlanadi.
  // Filtr va saralash faqat ma'lumot/filtr o'zgarganda qayta hisoblanadi (oldin har renderda)
  const deferredSearch = useDeferredValue(searchQuery)
  const kindClients = useMemo(() => (kind === 'vip' || !hasFeature('clients_retail') ? clients : clients.filter((c) => (kind === 'retail') === isRetailClient(c))), [clients, kind])
  const retailCount = useMemo(() => (hasFeature('clients_retail') ? clients.filter(isRetailClient).length : 0), [clients])
  const mainClients = useMemo(() => (hasFeature('clients_retail') ? clients.filter((c) => !isRetailClient(c)) : clients), [clients])
  const retailClients = useMemo(() => clients.filter(isRetailClient), [clients])
  // VIP TOP-N: asosiy va çakana mijozlar uçun alohida
  const topVipIds = useMemo(() => {
    const s = topSpenderIds(mainClients)
    topSpenderIds(retailClients).forEach((id) => s.add(id))
    return s
  }, [mainClients, retailClients])
  const filterSortClients = (list: Client[], statusFilter: string) => list
    .filter(client => {
      const searchLower = deferredSearch.toLowerCase()
      const nameMatch = `${client.first_name || ''} ${client.last_name || ''}`.toLowerCase().includes(searchLower)
      const companyMatch = (client.company_name || '').toLowerCase().includes(searchLower)
      const phoneMatch = (client.phone_primary || '').includes(deferredSearch)
      const notesMatch = (client.notes || '').toLowerCase().includes(searchLower)
      const codeMatch = (client.client_code || '').toLowerCase().includes(searchLower)
      const matchesSearch = nameMatch || companyMatch || phoneMatch || notesMatch || codeMatch

      if (!matchesSearch) return false

      if (statusFilter === 'active') {
        return client.status === 'active'
      }
      if (statusFilter === 'inactive') {
        return client.status === 'inactive'
      }
      return true
    })
    .sort((a, b) => {
      // Sarlavhadan tanlangan saralaş — holat tartibidan ustun
      if (sortKey === 'orders') {
        const d = (a.total_orders || 0) - (b.total_orders || 0)
        if (d) return sortOrder === 'asc' ? d : -d
      } else if (sortKey === 'balance') {
        // ösiş: eng katta qarz (minus) tepada
        const d = ((a.credit || 0) - (a.debt || 0)) - ((b.credit || 0) - (b.debt || 0))
        if (d) return sortOrder === 'asc' ? d : -d
      }
      if (statusFilter === 'active') {
        // Faollar ichida: eng oxirgi buyurtma bergan mijoz eng yuqorida!
        const timeA = a.last_order_date ? new Date(a.last_order_date).getTime() : 0
        const timeB = b.last_order_date ? new Date(b.last_order_date).getTime() : 0
        if (timeA !== timeB) {
          return timeB - timeA
        }
        // Agar ikkalasida ham buyurtma bo'lmasa, eng yangi qo'shilganlar oldinroq
        const createdA = new Date(a.created_at || 0).getTime()
        const createdB = new Date(b.created_at || 0).getTime()
        if (createdA !== createdB) {
          return createdB - createdA
        }
        return getClientIdNumber(a) - getClientIdNumber(b)
      }
      if (statusFilter === 'inactive') {
        // Nofaollar ichida: oxirgi buyurtma sanasi (yoki ro'yxatdan o'tganlik) bo'yicha
        const timeA = a.last_order_date ? new Date(a.last_order_date).getTime() : 0
        const timeB = b.last_order_date ? new Date(b.last_order_date).getTime() : 0
        if (timeA !== timeB) {
          return timeB - timeA
        }
        const createdA = new Date(a.created_at || 0).getTime()
        const createdB = new Date(b.created_at || 0).getTime()
        if (createdA !== createdB) {
          return createdB - createdA
        }
        return getClientIdNumber(a) - getClientIdNumber(b)
      }
      // Barcha statuslarda: tanlangan ID tartibi bo'yicha
      const numA = getClientIdNumber(a)
      const numB = getClientIdNumber(b)
      if (numA !== numB) {
        return sortOrder === 'asc' ? numA - numB : numB - numA
      }
      return new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime()
    })
  const mainFiltered = useMemo(() => filterSortClients(mainClients, statusOf('main')),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [mainClients, statusByKind.main, deferredSearch, sortOrder, sortKey, topVipIds])
  const retailFiltered = useMemo(() => filterSortClients(retailClients, statusOf('retail')),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [retailClients, statusByKind.retail, deferredSearch, sortOrder, sortKey, topVipIds])
  // VIP: hamma mijozlar (asosiy + donalik), umumiy summa (buyurtmalar narxi jami) bo'yicha ko'pdan kamga;
  // teng bo'lsa — kassaga to'lagani ko'pi oldinda. Qidiruv ishlaydi, holat filtri yo'q.
  // Faqat pullik buyurtma qilganlar (egasi, 2026-11-28): buyurtmasi yo'q mijoz ham, faqat bepul namuna olgan
  // (buyurtmalar summasi 0) mijoz ham VIP ro'yxatiga kirmaydi
  // 2026-12-01: boshlang'ich qoldiqi bor mijoz ham (buyurtmasi tizimdan oldin bo'lgan) — orders_sum unga qo'shilgan
  const vipClients = useMemo(() => clients.filter((c) => (c.orders_sum || 0) > 0), [clients])
  const vipFiltered = useMemo(() => filterSortClients(vipClients, 'all')
    .sort((a, b) => ((b.orders_sum || 0) - (a.orders_sum || 0)) || ((b.total_spent || 0) - (a.total_spent || 0))),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [vipClients, deferredSearch, topVipIds])
  const filteredClients = kind === 'retail' ? retailFiltered : kind === 'vip' ? vipFiltered : mainFiltered

  function openClientDetail(client: Client) {
    setSelectedClient(client)
    setIsDetailModalOpen(true)
  }
  // ?client=<id> (Qöng'iroqlar sahifasidan, 2026-12-14): mijozlar yuklangaç şu mijoz kartasi oçiladi, havola tozalanadi
  const urlClientDone = useRef(false)
  useEffect(() => {
    if (urlClientDone.current || !clients.length) return
    const id = new URLSearchParams(window.location.search).get('client')
    if (!id) { urlClientDone.current = true; return }
    const found = clients.find((c) => c.id === id)
    urlClientDone.current = true
    if (found) openClientDetail(found)
    const u = new URL(window.location.href); u.searchParams.delete('client')
    window.history.replaceState(window.history.state, '', u.pathname + u.search + u.hash)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clients])

  // Holat filtrlari — tagi chizilgan tablar (Xodimlar sahifasi uslubida)
  const statusTabs: { key: typeof statusFilter; label: string; count: number; dot?: string }[] = useMemo(() => [
    { key: 'all', label: 'Hammasi', count: kindClients.length },
    { key: 'active', label: 'Faol', count: kindClients.filter(c => c.status === 'active').length, dot: 'bg-emerald-500' },
    { key: 'inactive', label: 'Nofaol', count: kindClients.filter(c => c.status === 'inactive').length, dot: 'bg-slate-400' },
  ], [kindClients])

  // Jadval qatorlari faqat ro'yxat yoki filtr o'zgarganda qayta yaratiladi — qidiruvga yozilgan har harf
  // (yoki oyna ochilishi) 290+ animatsiyali qatorni qayta chizmaydi
  const renderRows = (list: Client[]) => list.map((client) => {
                  // Mijoz ID — client_code; eski yozuvlarda faqat izohda (notes) bo'lishi mumkin. Izoh oddiy matn bo'lsa — ID emas
                  const idCode = client.client_code || (client.notes && (client.notes.startsWith('#') || client.notes.startsWith('ID')) ? client.notes : null)
                  // Ism o'rniga ID yozilgan (alohida ism kiritilmagan) — ko'rsatish uchun ID'dan o'qiladigan nom: #AIM_Squad0286 → AIM Squad
                  const rawName = client.company_name || `${client.first_name || ''} ${client.last_name || ''}`.trim()
                  const nameIsCode = !rawName || rawName.startsWith('#') || rawName.toLowerCase() === (idCode || '').toLowerCase()
                  const clientName = (nameIsCode ? nameFromCode(idCode || rawName) : rawName) || 'Mijoz'
                  // Holat alohida ustunda emas — mijoz belgisining (tashkilot/shaxs) rangida: jadval sig'adi
                  const st = ({
                    active: { icon: 'bg-emerald-100 text-emerald-700 ring-1 ring-emerald-300', label: 'Faol' },
                    vip: { icon: 'bg-amber-100 text-amber-700 ring-2 ring-amber-400', label: 'VIP' },
                    inactive: { icon: 'bg-slate-100 text-slate-400 ring-1 ring-slate-200', label: 'Nofaol' },
                    blacklist: { icon: 'bg-rose-100 text-rose-700 ring-1 ring-rose-300', label: 'Blacklist' },
                  } as Record<string, { icon: string; label: string }>)[shownStatus(client, topVipIds)] || { icon: 'bg-emerald-100 text-emerald-700 ring-1 ring-emerald-300', label: 'Faol' }
                  const tg = client.telegram_username ? `@${client.telegram_username.replace(/^@/, '')}` : ''
                  // Telefon raqami yöq — qizil qator; buyurtma yozişdan oldin raqam kiritiladi
                  const noContact = clientHasNoPhone(client)

                  return (
                    <tr
                      key={client.id}
                      onClick={() => openClientDetail(client)}
                      onKeyDown={(e) => { if (e.key === 'Enter') openClientDetail(client) }}
                      onMouseEnter={() => rowHoverPrefetch(client.id)}
                      onMouseLeave={rowHoverCancel}
                      tabIndex={0}
                      title={noContact ? 'Telefon raqami kiritilmagan — buyurtma yozişdan oldin raqam kiriting' : undefined}
                      className={cn('group outline-none cursor-pointer transition-colors',
                        noContact ? 'bg-rose-50 hover:bg-rose-100/70 focus-visible:bg-rose-100/70 shadow-[inset_3px_0_0_0_rgb(244_63_94)]' : 'hover:bg-slate-50 focus-visible:bg-slate-50')}
                    >
                      <td className="pl-5 pr-3 py-3">
                        <div className="flex items-center gap-3 min-w-0">
                          <span className={`relative w-9 h-9 shrink-0 rounded-full flex items-center justify-center ${st.icon}`} title={`Holat: ${st.label}`}>
                            {client.type === 'company' ? <Building2 className="w-4 h-4" aria-hidden="true" /> : <User className="w-4 h-4" aria-hidden="true" />}
                            {/* VIP va Blacklist — rang bilan birga kichik belgi (rangni ajrata olmaydiganlar uchun ham) */}
                            {shownStatus(client, topVipIds) === 'vip' && <Crown className="absolute -top-1.5 -right-1 w-3.5 h-3.5 text-amber-500" aria-hidden="true" />}
                            {client.status === 'blacklist' && <Ban className="absolute -top-1 -right-1 w-3.5 h-3.5 text-rose-500 bg-white rounded-full" aria-hidden="true" />}
                            <span className="sr-only">Holat: {st.label}</span>
                          </span>
                          <div className="min-w-0">
                            <p className="text-[length:calc(15*var(--px))] font-bold text-slate-900 truncate max-w-[calc(260*var(--px))]" title={clientName}>{clientName}</p>
                            {idCode && idCode !== clientName && <p className="text-xs text-slate-400 truncate">{idCode}</p>}
                          </div>
                        </div>
                      </td>
                      <td className="px-3 py-3 whitespace-nowrap">
                        {(() => {
                          const phone = formatDisplayPhone(client.phone_primary)
                          return phone && phone !== '—'
                            ? <span className="inline-flex items-center gap-2 text-slate-600 tabular-nums"><Phone className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />{phone}</span>
                            : noContact
                              ? <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-rose-600"><Phone className="w-3.5 h-3.5" aria-hidden="true" />Raqam yöq</span>
                              : <span className="text-slate-300">—</span>
                        })()}
                      </td>
                      <td className="px-3 py-3 whitespace-nowrap hidden 2xl:table-cell max-w-[calc(160*var(--px))]" title={tg}>
                        {tg
                          ? <span className="inline-flex items-center gap-2 text-slate-600 truncate max-w-full"><Send className="w-3.5 h-3.5 text-slate-400 shrink-0" aria-hidden="true" /><span className="truncate">{tg}</span></span>
                          : <span className="text-slate-300">—</span>}
                      </td>
                      <td className="px-3 py-3 hidden xl:table-cell max-w-[calc(200*var(--px))]" title={client.address || ''}>
                        {client.address
                          ? <span className="inline-flex items-center gap-2 text-slate-600 truncate max-w-full"><MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0" aria-hidden="true" /><span className="truncate">{client.address}</span></span>
                          : <span className="text-slate-300">—</span>}
                      </td>
                      <td className="px-3 py-3 text-right whitespace-nowrap tabular-nums">
                        <span className="font-medium text-slate-900">{client.total_orders || 0}</span>
                        {client.last_order_date && (
                          <span className="block text-xs text-slate-400">
                            {formatDayShort(client.last_order_date)}
                          </span>
                        )}
                      </td>
                      <td className="pl-3 pr-2 py-3 text-right whitespace-nowrap tabular-nums font-medium">
                        <BalanceValue debt={client.debt || 0} credit={client.credit || 0} />
                      </td>
                      {/* Tezkor amallar — qator ustiga kelganda (yoki klaviatura bilan) körinadi */}
                      <td className="pl-1 pr-3 py-2 w-[calc(84*var(--px))]">
                        <div className="flex justify-end gap-0.5 opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 focus-within:opacity-100 [@media(hover:none)]:opacity-100 transition-opacity">
                          {tg && (
                            <a href={`https://t.me/${tg.slice(1)}`} target="_blank" rel="noopener noreferrer" onClick={(e) => e.stopPropagation()}
                              title={`Telegramda yoziş: ${tg}`} aria-label={`${clientName}ga Telegramda yoziş`}
                              className="h-9 w-9 inline-flex items-center justify-center rounded-lg text-slate-500 hover:bg-sky-50 hover:text-sky-600">
                              <Send className="w-4 h-4" aria-hidden="true" />
                            </a>
                          )}
                          <Link href={`/orders/new?client=${client.id}`} prefetch={false} onClick={(e) => e.stopPropagation()}
                            title="Buyurtma yoziş" aria-label={`${clientName} uçun buyurtma yoziş`}
                            className="h-9 w-9 inline-flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-200/70 hover:text-slate-900">
                            <FilePlus2 className="w-4 h-4" aria-hidden="true" />
                          </Link>
                        </div>
                      </td>
                    </tr>
                  )
                })
  // eslint-disable-next-line react-hooks/exhaustive-deps
  // Qatorlar bo'laklab chiziladi (HOLAT.md T8): avval 60 ta, pastga yetganda (yoki tugma bilan) yana 60 ta.
  // Oldin 300+ qator (12 500 element) birdaniga chizilardi — sahifa sekin ochilardi va aylanardi.
  // Qidiruv, saralash va filtr baribir BARCHA mijozlar bo'yicha; ular o'zgarsa — yana boshidan 60 ta
  const ROWS_STEP = 60
  const [rowLimit, setRowLimit] = useState(ROWS_STEP)
  useEffect(() => { setRowLimit(ROWS_STEP) }, [kind, deferredSearch, sortKey, sortOrder, statusByKind])
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const mainRows = useMemo(() => renderRows(mainFiltered.slice(0, rowLimit)), [mainFiltered, rowLimit])
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const retailRows = useMemo(() => renderRows(retailFiltered.slice(0, rowLimit)), [retailFiltered, rowLimit])
  const vipRows = useMemo(() => vipFiltered.slice(0, rowLimit).map((client, i) => {
    const idCode = client.client_code || (client.notes && (client.notes.startsWith('#') || client.notes.startsWith('ID')) ? client.notes : null)
    const rawName = client.company_name || `${client.first_name || ''} ${client.last_name || ''}`.trim()
    const nameIsCode = !rawName || rawName.startsWith('#') || rawName.toLowerCase() === (idCode || '').toLowerCase()
    const clientName = (nameIsCode ? nameFromCode(idCode || rawName) : rawName) || 'Mijoz'
    const rank = i + 1
    // Toj — eng katta summali 20 talik (qidiruvsiz tartibdagi o'rni bo'yicha emas, ko'rinayotgan ro'yxatda)
    const top = rank <= 20 && (client.orders_sum || 0) > 0
    return (
      <tr key={client.id} onClick={() => openClientDetail(client)}
        onKeyDown={(e) => { if (e.key === 'Enter' && e.target === e.currentTarget) openClientDetail(client) }}
        onMouseEnter={() => rowHoverPrefetch(client.id)}
        onMouseLeave={rowHoverCancel}
        tabIndex={0}
        className="group hover:bg-slate-50 focus-visible:bg-slate-50 outline-none cursor-pointer transition-colors">
        <td className="pl-5 pr-2 py-3 w-12 text-right tabular-nums">
          <span className={rank <= 3 ? 'inline-flex w-7 h-7 items-center justify-center rounded-full bg-amber-100 text-amber-800 text-xs font-bold' : 'text-xs font-medium text-slate-400'}>{rank}</span>
        </td>
        <td className="px-3 py-3">
          <div className="flex items-center gap-3 min-w-0">
            <span className={`relative w-9 h-9 shrink-0 rounded-full flex items-center justify-center ${top ? 'bg-amber-100 text-amber-700 ring-2 ring-amber-400' : 'bg-slate-100 text-slate-500 ring-1 ring-slate-200'}`}>
              {client.type === 'company' ? <Building2 className="w-4 h-4" aria-hidden="true" /> : <User className="w-4 h-4" aria-hidden="true" />}
              {top && <Crown className="absolute -top-1.5 -right-1 w-3.5 h-3.5 text-amber-500" aria-hidden="true" />}
            </span>
            <div className="min-w-0">
              <p className="text-[length:calc(15*var(--px))] font-bold text-slate-900 truncate max-w-[calc(260*var(--px))]" title={clientName}>{clientName}</p>
              <p className="text-xs text-slate-400 truncate">
                {hasFeature('clients_retail') ? `${idCode && idCode !== clientName ? `${idCode} · ` : ''}${isRetailClient(client) ? 'donalik' : 'asosiy'}` : (idCode && idCode !== clientName ? idCode : '')}
              </p>
            </div>
          </div>
        </td>
        <td className="px-3 py-3 text-right whitespace-nowrap tabular-nums">
          <span className="font-medium text-slate-900">{client.total_orders || 0}</span>
          {client.last_order_date && <span className="block text-xs text-slate-400">{formatDayShort(client.last_order_date)}</span>}
        </td>
        <td className="px-3 py-3 text-right whitespace-nowrap tabular-nums font-medium">
          <BalanceValue debt={client.debt || 0} credit={client.credit || 0} />
        </td>
        <td className="px-3 py-3 text-right whitespace-nowrap tabular-nums text-slate-700" title="Kassaga kirimlar jami (karta + naqd)">
          {(client.total_spent || 0) > 0 ? formatCurrency(client.total_spent || 0) : <span className="text-slate-300">—</span>}
        </td>
        <td className="pl-3 pr-2 py-3 text-right whitespace-nowrap tabular-nums font-semibold text-slate-900">
          {(client.orders_sum || 0) > 0 ? formatCurrency(client.orders_sum || 0) : <span className="font-normal text-slate-300">—</span>}
        </td>
        <td className="pl-1 pr-4 py-2 text-right">
          {canTakePayment && (
            <button type="button"
              onClick={(e) => { e.stopPropagation(); setPayClient({ id: client.id, name: clientName, code: idCode, debt: client.debt || 0 }) }}
              aria-label={`${clientName}: tölov qabul qiliş`}
              className="h-8 px-3 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-900 hover:text-white hover:border-slate-900 inline-flex items-center gap-1.5 transition-colors">
              <Wallet className="w-3.5 h-3.5" aria-hidden="true" /> Tölov
            </button>
          )}
        </td>
      </tr>
    )
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [vipFiltered, rowLimit, canTakePayment])
  const hiddenRows = Math.max(0, filteredClients.length - rowLimit)
  const moreRowsRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = moreRowsRef.current
    if (!el || !hiddenRows) return
    const io = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) setRowLimit((n) => n + ROWS_STEP)
    }, { rootMargin: '600px 0px' })
    io.observe(el)
    return () => io.disconnect()
  }, [hiddenRows])

  return (
    <MotionProvider>
    <div className="px-4 sm:px-6 py-5">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <span className="max-lg:hidden w-11 h-11 rounded-xl bg-slate-900 text-white flex items-center justify-center" aria-hidden="true">
            <Users className="w-5 h-5" />
          </span>
          <div>
            <h1 className="text-3xl font-bold tracking-tight text-slate-900">Mijozlar</h1>
            <p className="mt-0.5 text-sm text-slate-500">{hasFeature('clients_retail') ? `${clients.length - retailCount} ta asosiy, ${retailCount} ta donalik mijoz` : `${clients.length} ta mijoz`}</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
        <button type="button" disabled={!filteredClients.length} title="Körinib turgan mijozlarni Excel uçun yuklab oliş"
          onClick={() => downloadCsv(`mijozlar-${new Date().toISOString().slice(0, 10)}.csv`, toCsv(
            ['Kod', 'Ism', 'Taşkilot', 'Telefon', 'Qöşimça telefon', 'Telegram', 'Manzil', 'Turi', 'Holat', 'Izoh'],
            filteredClients.map((c) => [c.client_code || '', [c.first_name, c.last_name].filter(Boolean).join(' '), c.company_name || '', c.phone_primary || '', c.phone_secondary || '', c.telegram_username || '', c.address || '', c.customer_segment || '', c.status || '', c.notes || ''])))}
          className="max-sm:hidden h-11 px-4 rounded-lg border border-slate-200 bg-white text-[length:calc(15*var(--px))] font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-40 inline-flex items-center gap-2 transition-colors">
          <Download className="w-4 h-4" aria-hidden="true" /> Eksport
        </button>
        <button
          onClick={() => setIsAddModalOpen(true)}
          aria-keyshortcuts="+"
          className="h-11 px-5 rounded-lg bg-[#373435] hover:bg-[#4a4748] text-white text-[length:calc(15*var(--px))] font-bold inline-flex items-center gap-2 transition-colors focus-visible:ring-2 focus-visible:ring-slate-400 focus-visible:ring-offset-2 outline-none"
        >
          <Plus className="w-4 h-4" aria-hidden="true" /> {kind === 'retail' ? 'Yangi donalik mijoz' : 'Yangi mijoz'}
        </button>
        </div>
      </header>

      {/* Bitta panel: chapda mijoz turi (1, 2 raqamlari bilan ham), o'ngda holat, qidiruv va tartib */}
      <div className="mt-3 flex flex-wrap items-end justify-between gap-x-6 gap-y-3 border-b border-slate-200">
        <div role="tablist" aria-label="Mijoz turi" data-hotkey-tabs="" className="flex flex-wrap gap-x-6 -mb-px">
          {([['main', hasFeature('clients_retail') ? 'Asosiy mijozlar' : 'Hamma mijozlar', clients.length - retailCount, Users], ['retail', 'Donalik mijozlar', retailCount, ShoppingBag], ['vip', 'VIP', vipClients.length, Crown]] as const).filter(([k]) => hasFeature('clients_retail') || k !== 'retail').map(([k, label, count, Icon]) => {
            const on = kind === k
            return (
              <button key={k} type="button" role="tab" aria-selected={on} onClick={() => setKind(k)}
                className={`relative h-10 inline-flex items-center gap-2 text-sm transition-colors outline-none focus-visible:text-slate-900 ${
                  on ? 'text-slate-900 font-medium' : 'text-slate-500 hover:text-slate-800'}`}>
                <Icon className="w-4 h-4" aria-hidden="true" />
                {/* Tanlanganda qalin bo'ladi — eni o'zgarmasin (qo'shni tablar siljimasin) */}
                <span className="inline-grid">
                  <span className="col-start-1 row-start-1 invisible font-medium" aria-hidden="true">{label}</span>
                  <span className="col-start-1 row-start-1">{label}</span>
                </span>
                <span className="text-slate-400 tabular-nums">{count}</span>
                {/* Tanlangan tab chizig'i — tablar orasida sirpanib o'tadi */}
                {on && <m.span layoutId="clients-tab-underline" className="absolute inset-x-0 -bottom-px h-0.5 bg-slate-900 rounded-full" />}
              </button>
            )
          })}
        </div>
        <div className="flex items-center gap-3 mb-1.5">
          {/* VIP da ko'rinmaydi, lekin joyi qoladi — tab almashganda panel sakramaydi */}
          <div className={kind === 'vip' ? 'invisible' : undefined} aria-hidden={kind === 'vip' || undefined}>
          <SelectMenu
            value={statusFilter}
            options={statusTabs.map((t) => ({ value: t.key, label: `${t.label} · ${t.count}` }))}
            onChange={setStatusFilter}
            ariaLabel="Mijoz holati"
            className="min-w-[calc(150*var(--px))]"
          />
          </div>
          <label className="relative min-w-0 flex-1 sm:flex-none">
            <span className="sr-only">Mijozni qidiriş</span>
            <Search className="absolute left-0 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" aria-hidden="true" />
            <input
              type="text"
              placeholder="Ism, ID, telefon"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="search-underline h-8 w-full sm:w-56 pl-6 pr-1 bg-transparent text-sm text-slate-900"
            />
          </label>
          <button
            type="button"
            onClick={() => setSortOrder(prev => prev === 'asc' ? 'desc' : 'asc')}
            aria-hidden={kind === 'vip' || undefined}
            className={`${kind === 'vip' ? 'invisible ' : ''}w-8 h-8 rounded-lg flex items-center justify-center text-slate-500 hover:bg-slate-100 hover:text-slate-900 outline-none focus-visible:ring-2 focus-visible:ring-blue-300`}
            title={sortOrder === 'asc' ? "Tartib: ösiş böyiça (1-N)" : "Tartib: kamayiş böyiça (N-1)"}
            aria-label="Tartibni özgartiriş"
          >
            <ArrowUpDown className="w-4 h-4" />
          </button>
        </div>
      </div>

      <div className="mt-3 rounded-xl border border-slate-200 bg-white overflow-hidden">
        {loading ? (
          <div className="p-12 flex items-center justify-center" role="status" aria-label="Yuklanmoqda">
            <Loader2 className="w-6 h-6 animate-spin text-slate-400" />
          </div>
        ) : (
          <>
          {loadErr && <LoadError className="m-3" message={loadErr} stale={clients.length > 0} onRetry={() => { firstLoadRef.current = clients.length === 0; void fetchClients() }} />}
          {filteredClients.length === 0 && !(loadErr && clients.length === 0) && (
          <div className="py-14 text-center">
            <Users className="w-9 h-9 mx-auto mb-3 text-slate-300" aria-hidden="true" />
            <p className="font-medium text-slate-900">Mijoz topilmadi</p>
            <p className="mt-1 text-sm text-slate-500">Qidiruvni özgartiring yoki yangi mijoz qöşing.</p>
            <button
              onClick={() => setIsAddModalOpen(true)}
              className="mt-5 h-10 px-4 rounded-lg bg-slate-900 hover:bg-slate-700 text-white text-sm font-medium inline-flex items-center gap-1.5"
            >
              <Plus className="w-4 h-4" aria-hidden="true" /> {kind === 'retail' ? 'Yangi donalik mijoz' : 'Yangi mijoz'}
            </button>
          </div>
          )}
          {kind === 'vip' && filteredClients.length > 0 && (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="bg-slate-50/80 border-b border-slate-200 text-xs font-medium text-slate-500">
                  <th scope="col" className="pl-5 pr-2 h-10 font-medium text-right">#</th>
                  <th scope="col" className="px-3 h-10 font-medium">Mijoz</th>
                  <th scope="col" className="px-3 h-10 font-medium text-right whitespace-nowrap">Buyurtmalar</th>
                  <th scope="col" className="px-3 h-10 font-medium text-right whitespace-nowrap" title="Minus — mijoz qarzi, plyus — oldindan to'lagan puli">Balans</th>
                  <th scope="col" className="px-3 h-10 font-medium text-right whitespace-nowrap" title="Kassaga kirimlar jami (karta + naqd)">Tölagan</th>
                  <th scope="col" className="pl-3 pr-2 h-10 font-medium text-right whitespace-nowrap" aria-sort="descending" title="Bekor qilinmagan buyurtmalar narxi jami">
                    <span className="inline-flex items-center gap-1 text-slate-900">Umumiy summa <ArrowDown className="w-3 h-3" aria-hidden="true" /></span>
                  </th>
                  <th scope="col" className="pr-4 h-10"><span className="sr-only">Tölov</span></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">{vipRows}</tbody>
            </table>
          </div>
          )}
          <div className="overflow-x-auto" hidden={filteredClients.length === 0 || kind === 'vip'}>
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="bg-slate-50/80 border-b border-slate-200 text-xs font-medium text-slate-500">
                  <th scope="col" className="pl-5 pr-3 h-10 font-medium" aria-sort={sortKey === 'id' ? (sortOrder === 'asc' ? 'ascending' : 'descending') : undefined}>
                    <SortHead label="Mijoz" on={sortKey === 'id'} dir={sortOrder} onClick={() => sortBy('id')} />
                  </th>
                  <th scope="col" className="px-3 h-10 font-medium whitespace-nowrap">Telefon</th>
                  <th scope="col" className="px-3 h-10 font-medium whitespace-nowrap hidden 2xl:table-cell">Telegram</th>
                  <th scope="col" className="px-3 h-10 font-medium hidden xl:table-cell">Manzil</th>
                  <th scope="col" className="px-3 h-10 font-medium text-right whitespace-nowrap" aria-sort={sortKey === 'orders' ? (sortOrder === 'asc' ? 'ascending' : 'descending') : undefined}>
                    <SortHead label="Buyurtmalar" right on={sortKey === 'orders'} dir={sortOrder} onClick={() => sortBy('orders')} />
                  </th>
                  <th scope="col" className="pl-3 pr-2 h-10 font-medium text-right whitespace-nowrap" title="Minus — mijoz qarzi, plyus — oldindan to'lagan puli" aria-sort={sortKey === 'balance' ? (sortOrder === 'asc' ? 'ascending' : 'descending') : undefined}>
                    <SortHead label="Balans" right on={sortKey === 'balance'} dir={sortOrder} onClick={() => sortBy('balance')} />
                  </th>
                  <th scope="col" className="pr-3 h-10"><span className="sr-only">Amallar</span></th>
                </tr>
              </thead>
              {/* Ikkala ro'yxat ham tayyor turadi — tab almashishi darhol (291 qator qayta yaratilmaydi) */}
              <tbody className="divide-y divide-slate-100" hidden={kind !== 'main'}>{mainRows}</tbody>
              <tbody className="divide-y divide-slate-100" hidden={kind !== 'retail'}>{retailRows}</tbody>
            </table>
          </div>
          {hiddenRows > 0 && (
            <div ref={moreRowsRef} className="border-t border-slate-100 p-3 flex justify-center">
              <button type="button" onClick={() => setRowLimit((n) => n + ROWS_STEP)}
                className="h-9 px-4 rounded-lg text-sm font-medium text-slate-600 hover:bg-slate-100">
                Yana {Math.min(ROWS_STEP, hiddenRows)} ta körsatiş ({hiddenRows} ta qoldi)
              </button>
            </div>
          )}
          </>
        )}
      </div>

      {/* Oynalar faqat ochilganda yaratiladi — qidiruvda har harf yozilganda yopiq oynalar qayta chizilmaydi */}
      {isAddModalOpen && (
        <AddClientModal
          isOpen={isAddModalOpen}
          onClose={() => setIsAddModalOpen(false)}
          onSuccess={fetchClients}
          existingClients={clients}
          retail={kind === 'retail'}
        />
      )}

      {payClient && (
        <VipPaymentModal
          clientId={payClient.id}
          clientName={payClient.name}
          clientCode={payClient.code}
          debt={payClient.debt}
          onClose={() => setPayClient(null)}
          onSaved={(amount) => {
            setPayClient(null)
            showToast(`${payClient.name}: ${formatCurrency(amount)} tölov qabul qilindi`)
            void fetchClients()
          }}
        />
      )}

      {isDetailModalOpen && (
        <ClientDetailModal
          client={selectedClient}
          isOpen={isDetailModalOpen}
          onClose={() => {
            setIsDetailModalOpen(false)
            setSelectedClient(null)
          }}
          onSuccess={fetchClients}
          canChat={canChat}
        />
      )}
    </div>
    </MotionProvider>
  )
}
