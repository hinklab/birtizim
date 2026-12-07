'use client'

// Lavozim va ruxsat darajasini tanlash — oddiy <select> o'rniga ikonkali kartochkalar.
// Ichida haqiqiy radio inputlar (ko'zga ko'rinmas): klaviaturada strelkalar bilan tanlash, ekran o'quvchisi ishlaydi.

import { Briefcase, Calculator, Check, Palette, Printer, ShieldCheck, ShoppingBag, Wrench, type LucideIcon } from 'lucide-react'
import { cn } from '@/lib/utils'
import { ROLE_HINTS, ROLE_LABELS } from '@/lib/employees/shared'

/** Har bir ruxsat darajasi — o'z ikonkasi va rangi */
export const ROLE_STYLE: Record<string, { icon: LucideIcon; tile: string; on: string; iconBox: string; dot: string }> = {
  admin:    { icon: ShieldCheck, tile: 'hover:border-rose-300',    on: 'border-rose-500 bg-rose-50/70 ring-rose-200',       iconBox: 'bg-rose-100 text-rose-700',       dot: 'bg-rose-500' },
  manager:  { icon: Briefcase,   tile: 'hover:border-blue-300',    on: 'border-blue-500 bg-blue-50/70 ring-blue-200',       iconBox: 'bg-blue-100 text-blue-700',       dot: 'bg-blue-500' },
  sales:    { icon: ShoppingBag, tile: 'hover:border-emerald-300', on: 'border-emerald-500 bg-emerald-50/70 ring-emerald-200', iconBox: 'bg-emerald-100 text-emerald-700', dot: 'bg-emerald-500' },
  designer: { icon: Palette,     tile: 'hover:border-violet-300',  on: 'border-violet-500 bg-violet-50/70 ring-violet-200', iconBox: 'bg-violet-100 text-violet-700',   dot: 'bg-violet-500' },
  printer:  { icon: Printer,     tile: 'hover:border-orange-300',  on: 'border-orange-500 bg-orange-50/70 ring-orange-200', iconBox: 'bg-orange-100 text-orange-700',   dot: 'bg-orange-500' },
  worker:   { icon: Wrench,      tile: 'hover:border-slate-400',   on: 'border-slate-700 bg-slate-50 ring-slate-200',       iconBox: 'bg-slate-200 text-slate-700',     dot: 'bg-slate-500' },
  accountant: { icon: Calculator, tile: 'hover:border-teal-300', on: 'border-teal-500 bg-teal-50/70 ring-teal-200', iconBox: 'bg-teal-100 text-teal-700', dot: 'bg-teal-500' },
}
const styleOf = (role: string) => ROLE_STYLE[role] || ROLE_STYLE.worker

type Option = { value: string; title: string; subtitle: string; role: string }

function TileGroup({ name, label, options, value, onChange, columns = 2 }: {
  name: string; label: string; options: Option[]; value: string; onChange: (v: string) => void; columns?: 2 | 3
}) {
  return (
    <div role="radiogroup" aria-label={label} className={cn('grid gap-2', columns === 3 ? 'grid-cols-2 sm:grid-cols-3' : 'grid-cols-1 sm:grid-cols-2')}>
      {options.map((o) => {
        const s = styleOf(o.role)
        const Icon = s.icon
        const on = value === o.value
        return (
          <label key={o.value}
            className={cn('relative flex items-start gap-2.5 rounded-xl border-2 bg-white p-2.5 cursor-pointer transition-colors',
              'focus-within:ring-2 focus-within:ring-blue-300',
              on ? cn(s.on, 'ring-1') : cn('border-slate-200', s.tile))}>
            <input type="radio" name={name} value={o.value} checked={on} onChange={() => onChange(o.value)} className="sr-only" />
            <span className={cn('w-8 h-8 shrink-0 rounded-lg flex items-center justify-center', s.iconBox)} aria-hidden="true">
              <Icon className="w-4 h-4" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-semibold text-slate-900 leading-tight truncate">{o.title}</span>
              <span className="block text-2xs text-slate-500 leading-snug mt-0.5">{o.subtitle}</span>
            </span>
            {on && (
              <span className="absolute top-1.5 right-1.5 w-4 h-4 rounded-full bg-slate-900 text-white flex items-center justify-center" aria-hidden="true">
                <Check className="w-3 h-3" />
              </span>
            )}
          </label>
        )
      })}
    </div>
  )
}

/** Mavjud lavozimlardan birini tanlash */
export function PositionPicker({ positions, value, onChange }: {
  positions: { id: string; name: string; access_role: string }[]; value: string; onChange: (id: string) => void
}) {
  return (
    <TileGroup name="position" label="Lavozim" value={value} onChange={onChange}
      options={positions.map((p) => ({ value: p.id, title: p.name, subtitle: `Ruxsat: ${ROLE_LABELS[p.access_role] || p.access_role}`, role: p.access_role }))} />
  )
}

/** Ixcham variant: tugmachalar (pill) — rangli nuqta + nom. Minimal oynalar uchun */
export function RolePills({ name, label, options, value, onChange, children }: {
  name: string; label: string
  options: { value: string; title: string; role: string }[]
  value: string; onChange: (v: string) => void
  /** Ro'yxat oxiriga qo'shimcha tugma (masalan, "+ Yangi lavozim") */
  children?: React.ReactNode
}) {
  return (
    <div role="radiogroup" aria-label={label} className="flex flex-wrap gap-2">
      {options.map((o) => {
        const s = styleOf(o.role)
        const on = value === o.value
        return (
          <label key={o.value}
            className={cn('inline-flex items-center gap-2 h-9 px-3.5 rounded-full border text-sm cursor-pointer transition-colors select-none',
              'focus-within:ring-2 focus-within:ring-blue-300 focus-within:ring-offset-1',
              on ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-200 bg-white text-slate-700 hover:border-slate-400')}>
            <input type="radio" name={name} value={o.value} checked={on} onChange={() => onChange(o.value)} className="sr-only" />
            <span aria-hidden="true" className={cn('w-2 h-2 rounded-full', on ? 'bg-white' : s.dot)} />
            {o.title}
          </label>
        )
      })}
      {children}
    </div>
  )
}

const ACCESS_ORDER = ['worker', 'uv', 'printer', 'designer', 'sales', 'accountant', 'manager', 'admin'] as const
export const ACCESS_OPTIONS = ACCESS_ORDER.map((r) => ({ value: r, title: ROLE_LABELS[r], role: r }))

/** Yangi lavozim uchun ruxsat darajasini tanlash */
export function AccessPicker({ value, onChange }: { value: string; onChange: (r: string) => void }) {
  return (
    <TileGroup name="access" label="Ruxsat darajasi" value={value} onChange={onChange}
      options={ACCESS_ORDER.map((r) => ({ value: r, title: ROLE_LABELS[r], subtitle: ROLE_HINTS[r], role: r }))} />
  )
}
