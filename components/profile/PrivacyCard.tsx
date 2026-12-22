// Profil → «Maxfiylik va hisob» (Play Market talabi, 2026-12-15): ilova ichidan maxfiylik siyosati va hisobni o'chirish
// so'roviga yo'l. Sahifalarning o'zi ochiq: /maxfiylik, /hisobni-ochirish.

import Link from 'next/link'
import { ChevronRight, FileText, ShieldCheck, UserX } from 'lucide-react'

const ROWS = [
  { href: '/maxfiylik', icon: FileText, title: 'Maxfiylik siyosati', text: 'Qanday ma\'lumot yiğiladi va nima uçun' },
  { href: '/hisobni-ochirish', icon: UserX, title: 'Hisobni öçiriş', text: 'Hisob va ma\'lumotlarni öçirişni söraş' },
]

export function PrivacyCard() {
  return (
    <section className="rounded-xl border border-slate-200 bg-white overflow-hidden">
      <div className="px-6 py-5 flex items-start gap-3 border-b border-slate-100">
        <span className="w-9 h-9 shrink-0 rounded-lg bg-slate-100 text-slate-600 flex items-center justify-center" aria-hidden="true"><ShieldCheck className="w-[calc(18*var(--px))] h-[calc(18*var(--px))]" /></span>
        <div>
          <h2 className="text-base font-semibold text-slate-900">Maxfiylik va hisob</h2>
          <p className="mt-0.5 text-sm text-slate-500">Ma'lumotlaringiz qanday saqlanişi va hisobni öçiriş tartibi.</p>
        </div>
      </div>
      <ul className="divide-y divide-slate-100">
        {ROWS.map(({ href, icon: Icon, title, text }) => (
          <li key={href}>
            <Link href={href} prefetch={false} className="flex items-center gap-3 px-6 py-3.5 hover:bg-slate-50 outline-none focus-visible:bg-slate-50">
              <Icon className="w-4 h-4 shrink-0 text-slate-500" aria-hidden="true" />
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-medium text-slate-900">{title}</span>
                <span className="block text-xs text-slate-500">{text}</span>
              </span>
              <ChevronRight className="w-4 h-4 shrink-0 text-slate-400" aria-hidden="true" />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  )
}
