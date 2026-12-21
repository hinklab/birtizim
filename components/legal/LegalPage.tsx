// Ochiq hujjat sahifalari (maxfiylik, hisobni o'chirish) uchun umumiy ko'rinish: kirishsiz ochiladi, oddiy matn.

import Link from 'next/link'
import type { ReactNode } from 'react'
import { APP_NAME, LEGAL_UPDATED } from '@/lib/legal'

export function LegalPage({ title, children }: { title: string; children: ReactNode }) {
  return (
    <main className="min-h-screen bg-white text-[#373435]">
      <div className="mx-auto max-w-2xl px-5 py-10 sm:py-14">
        <Link href="/" className="text-sm font-semibold text-[#6B6968] hover:text-[#373435]">{APP_NAME}</Link>
        <h1 className="mt-4 text-3xl font-bold tracking-tight">{title}</h1>
        <p className="mt-2 text-sm text-[#6B6968]">Oxirgi özgariş: {LEGAL_UPDATED}</p>
        <div className="mt-8 space-y-8 text-[length:calc(15*var(--px))] leading-relaxed">{children}</div>
        <nav className="mt-12 flex flex-wrap gap-x-5 gap-y-2 border-t border-slate-200 pt-6 text-sm text-[#6B6968]">
          <Link href="/maxfiylik" className="hover:text-[#373435] underline-offset-4 hover:underline">Maxfiylik siyosati</Link>
          <Link href="/hisobni-ochirish" className="hover:text-[#373435] underline-offset-4 hover:underline">Hisobni öçiriş</Link>
          <Link href="/login" className="hover:text-[#373435] underline-offset-4 hover:underline">Kiriş</Link>
        </nav>
      </div>
    </main>
  )
}

export function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <h2 className="text-lg font-semibold text-[#373435]">{title}</h2>
      <div className="mt-2 space-y-3 text-[#4a4748]">{children}</div>
    </section>
  )
}

export function List({ items }: { items: ReactNode[] }) {
  return (
    <ul className="list-disc space-y-1.5 pl-5 marker:text-slate-400">
      {items.map((x, i) => <li key={i}>{x}</li>)}
    </ul>
  )
}
