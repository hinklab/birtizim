'use client'

// Telefonda lid oynasi (egasi, 2026-12-12): bitta uzun oyna örniga — avval 3 ta katta bölim (Yozişma, Lid, Tarix),
// bosilganda öşa bölim butun ekranda oçiladi, ← bilan bölimlarga qaytiladi. Kompyuterda — odatdagi SplitWindow.

import { useState } from 'react'
import { m } from 'motion/react'
import { ArrowLeft, ChevronRight, X, type LucideIcon } from 'lucide-react'
import { Modal } from '@/components/ui/modal'
import { MotionProvider } from '@/components/motion/MotionProvider'
import { ENTER_T } from '@/components/crm/SplitWindow'
import { cn } from '@/lib/utils'

export type MobileSection = {
  id: string
  label: string
  icon: LucideIcon
  /** Kartadagi qisqa izoh (oxirgi xabar, bosqiç…) */
  hint?: React.ReactNode
  content: React.ReactNode
  /** Mazmun özi butun balandlikni egallaydi (suhbat: öz sarlavhasi va yozish maydoni bor) */
  fill?: boolean
}

export function MobileLeadShell({ title, subtitle, top, sections, onClose }: {
  title: string; subtitle?: React.ReactNode
  /** Bölimlar ustida: tezkor tugmalar (qönğiroq, Instagram, Telegram), aloqa natijasi sörovi */
  top?: React.ReactNode
  sections: MobileSection[]
  onClose: () => void
}) {
  const [openId, setOpenId] = useState<string | null>(null)
  const cur = sections.find((s) => s.id === openId) || null
  return (
    <MotionProvider>
      <Modal isOpen onClose={onClose}
        contentClassName="fixed inset-0 w-full max-w-none max-h-none h-[100dvh] rounded-none shadow-none bg-white overflow-hidden !animate-none">
        <div className="h-full flex flex-col bg-white">
          <header className="shrink-0 flex items-center gap-2 px-3 pt-[max(0.5rem,env(safe-area-inset-top))] pb-2 min-h-[calc(64*var(--px))] border-b border-slate-100">
            <button type="button" onClick={cur ? () => setOpenId(null) : onClose} aria-label={cur ? 'Bölimlarga qaytiş' : 'Yopiş'}
              className="h-11 w-11 shrink-0 inline-flex items-center justify-center rounded-xl text-slate-600 hover:bg-slate-100 active:bg-slate-200">
              {cur ? <ArrowLeft className="w-5 h-5" aria-hidden="true" /> : <X className="w-5 h-5" aria-hidden="true" />}
            </button>
            <div className="min-w-0 flex-1">
              <h2 className="text-lg font-bold tracking-tight text-slate-900 truncate tabular-nums">{title}</h2>
              {cur
                ? <p className="text-sm text-slate-500">{cur.label}</p>
                : subtitle && <div className="text-sm text-slate-600">{subtitle}</div>}
            </div>
          </header>
          <div className="relative flex-1 min-h-0">
            {!cur && (
              <div className="h-full overflow-y-auto px-4 py-4 space-y-3 pb-[max(1rem,env(safe-area-inset-bottom))]">
                {top}
                <nav aria-label="Lid bölimlari" className="space-y-3">
                  {sections.map((s) => (
                    <button key={s.id} type="button" onClick={() => setOpenId(s.id)}
                      className="w-full min-h-[calc(84*var(--px))] flex items-center gap-4 rounded-2xl border border-slate-200 bg-white px-4 py-3 text-left active:bg-slate-50">
                      <span className="h-12 w-12 shrink-0 inline-flex items-center justify-center rounded-xl bg-slate-100 text-[#373435]">
                        <s.icon className="w-6 h-6" aria-hidden="true" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-base font-bold text-slate-900">{s.label}</span>
                        {s.hint && <span className="mt-0.5 block text-sm text-slate-500 line-clamp-2 break-words">{s.hint}</span>}
                      </span>
                      <ChevronRight className="w-5 h-5 shrink-0 text-slate-400" aria-hidden="true" />
                    </button>
                  ))}
                </nav>
              </div>
            )}
            {cur && (
              <m.div key={cur.id} initial={{ x: '100%' }} animate={{ x: '0%' }} transition={ENTER_T}
                className={cn('absolute inset-0 bg-white',
                  cur.fill
                    ? 'flex flex-col [&>aside]:flex-1 [&>aside]:h-full [&>aside]:min-h-0 [&>aside]:max-h-none [&>aside]:rounded-none [&>aside]:shadow-none [&>aside]:pb-[env(safe-area-inset-bottom)]'
                    : 'overflow-y-auto px-4 py-4 pb-[max(1rem,env(safe-area-inset-bottom))]')}>
                {cur.content}
              </m.div>
            )}
          </div>
        </div>
      </Modal>
    </MotionProvider>
  )
}
