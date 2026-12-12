'use client'

// Tayyor javoblar (chat, 3-bosqich, 2026-12-12): narx, manzil, ish vaqti kabi tez-tez yoziladigan matnlar.
// Yozish maydoni yonidagi tugma ro'yxatni ochadi; javob bosilsa — matn yozish maydoniga qo'yiladi (yuborilmaydi,
// menejer tahrirlab yuboradi). Admin va call center rahbari ro'yxatni shu yerning o'zida o'zgartiradi.

import { useEffect, useRef, useState } from 'react'
import { Loader2, Plus, Settings2, Trash2, Zap } from 'lucide-react'
import { Modal } from '@/components/ui/modal'
import { cn } from '@/lib/utils'

type Item = { id: string; title: string; text: string }
type Loaded = { items: Item[]; canEdit: boolean }

// Bir marta yuklanadi (har chat oynasi uchun qayta so'ralmaydi); saqlanganda yangilanadi
let cache: Loaded | null = null
let pending: Promise<Loaded> | null = null
function loadTemplates(force = false): Promise<Loaded> {
  if (cache && !force) return Promise.resolve(cache)
  if (!pending || force) {
    pending = fetch('/api/crm/chats/templates', { cache: 'no-store' })
      .then(async (r) => (r.ok ? ((await r.json()) as Loaded) : { items: [], canEdit: false }))
      .catch(() => ({ items: [], canEdit: false }))
      .then((v) => { cache = v; pending = null; return v })
  }
  return pending
}

export function TemplatesButton({ onPick }: { onPick: (text: string) => void }) {
  const [open, setOpen] = useState(false)
  const [data, setData] = useState<Loaded | null>(cache)
  const [editing, setEditing] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    void loadTemplates().then(setData)
    const onDown = (e: MouseEvent) => { if (box.current && !box.current.contains(e.target as Node)) setOpen(false) }
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setOpen(false) } }
    document.addEventListener('mousedown', onDown)
    window.addEventListener('keydown', onKey, true)
    return () => { document.removeEventListener('mousedown', onDown); window.removeEventListener('keydown', onKey, true) }
  }, [open])

  return (
    <div ref={box} className="relative shrink-0">
      <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} aria-haspopup="menu" aria-label="Tayyor javoblar" title="Tayyor javoblar"
        className={cn('h-10 w-10 inline-flex items-center justify-center rounded-lg border transition-colors', open ? 'border-slate-400 bg-slate-100 text-slate-900' : 'border-slate-200 text-slate-600 hover:bg-slate-50')}>
        <Zap className="w-4 h-4" aria-hidden="true" />
      </button>
      {open && (
        <div role="menu" aria-label="Tayyor javoblar" className="absolute bottom-12 left-0 z-20 w-80 max-w-[80vw] rounded-xl border border-slate-200 bg-white shadow-xl">
          <div className="flex items-center justify-between gap-2 border-b border-slate-100 px-3 py-2">
            <p className="text-sm font-semibold text-slate-900">Tayyor javoblar</p>
            {data?.canEdit && (
              <button type="button" onClick={() => { setOpen(false); setEditing(true) }}
                className="h-8 rounded-md px-2 text-xs font-medium text-slate-600 inline-flex items-center gap-1.5 hover:bg-slate-100 hover:text-slate-900">
                <Settings2 className="w-3.5 h-3.5" aria-hidden="true" />Sozlaş
              </button>
            )}
          </div>
          {!data ? (
            <p className="px-3 py-4 text-sm text-slate-500 inline-flex items-center gap-2"><Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />Yuklanmoqda…</p>
          ) : data.items.length === 0 ? (
            <p className="px-3 py-4 text-sm text-slate-500">
              Hali tayyor javob yöq.{data.canEdit ? ' «Sozlaş»ni bosib qöşing: narx, manzil, iş vaqti.' : ' Ularni admin yoki rahbar qöşadi.'}
            </p>
          ) : (
            <ul className="max-h-72 overflow-y-auto py-1">
              {data.items.map((t) => (
                <li key={t.id}>
                  <button type="button" role="menuitem" onClick={() => { onPick(t.text); setOpen(false) }}
                    className="block w-full px-3 py-2 text-left hover:bg-slate-50">
                    <span className="block text-sm font-semibold text-slate-900">{t.title}</span>
                    <span className="block truncate text-xs text-slate-500">{t.text}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      {editing && data && <TemplatesEditor items={data.items} onClose={() => setEditing(false)} onSaved={(items) => { cache = { ...data, items }; setData(cache); setEditing(false) }} />}
    </div>
  )
}

function TemplatesEditor({ items, onClose, onSaved }: { items: Item[]; onClose: () => void; onSaved: (items: Item[]) => void }) {
  const [rows, setRows] = useState<Item[]>(items.length ? items : [{ id: 'new-1', title: '', text: '' }])
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const set = (i: number, patch: Partial<Item>) => setRows((r) => r.map((x, k) => (k === i ? { ...x, ...patch } : x)))
  // Yarim to'ldirilgan qator saqlanmaydi (sarlavha ham, matn ham kerak)
  const half = rows.some((r) => Boolean(r.title.trim()) !== Boolean(r.text.trim()))
  async function save() {
    setBusy(true); setErr('')
    try {
      const r = await fetch('/api/crm/chats/templates', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ items: rows.filter((x) => x.title.trim() && x.text.trim()) }) })
      const j = await r.json().catch(() => ({}))
      if (!r.ok) throw new Error(j?.error || 'Saqlanmadi')
      onSaved(j.items as Item[])
    } catch (e: any) { setErr(e.message) } finally { setBusy(false) }
  }
  return (
    <Modal isOpen onClose={onClose} className="z-[110]" contentClassName="max-w-2xl bg-white flex flex-col max-h-[86dvh] overflow-hidden">
      <div className="px-6 pt-5 pb-3 border-b border-slate-100">
        <h2 className="text-lg font-semibold tracking-tight text-slate-900">Tayyor javoblar</h2>
        <p className="mt-1 text-sm text-slate-600">Menejer javobni tanlasa, matn yoziş maydoniga qöyiladi — u tahrirlab yuboradi. Hamma menejerlarga bir xil röyxat.</p>
      </div>
      <ul className="min-h-0 flex-1 overflow-y-auto px-6 py-4 space-y-4">
        {rows.map((r, i) => (
          <li key={r.id} className="rounded-xl border border-slate-200 p-3">
            <div className="flex items-center gap-2">
              <input value={r.title} onChange={(e) => set(i, { title: e.target.value })} maxLength={60} placeholder="Nomi, masalan: Manzil" aria-label={`${i + 1}-javob nomi`}
                className="h-10 min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-3 text-sm font-semibold text-slate-900 placeholder:font-normal placeholder:text-slate-400 outline-none" />
              <button type="button" onClick={() => setRows((x) => x.filter((_, k) => k !== i))} aria-label={`${r.title || `${i + 1}-javob`}ni öçiriş`} title="Öçiriş"
                className="h-10 w-10 shrink-0 rounded-lg inline-flex items-center justify-center text-slate-400 hover:bg-rose-50 hover:text-rose-700">
                <Trash2 className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
            <textarea value={r.text} onChange={(e) => set(i, { text: e.target.value })} rows={3} maxLength={2000} placeholder="Mijozga yuboriladigan matn" aria-label={`${i + 1}-javob matni`}
              className="mt-2 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 outline-none" />
          </li>
        ))}
        <li>
          <button type="button" disabled={rows.length >= 40} onClick={() => setRows((x) => [...x, { id: `new-${Date.now()}`, title: '', text: '' }])}
            className="h-10 rounded-lg border border-dashed border-slate-300 px-4 text-sm font-semibold text-slate-700 inline-flex items-center gap-2 hover:bg-slate-50 disabled:opacity-40">
            <Plus className="w-4 h-4" aria-hidden="true" />Javob qöşiş
          </button>
        </li>
      </ul>
      <div className="flex items-center justify-between gap-3 border-t border-slate-100 px-6 py-3">
        <p role={err ? 'alert' : undefined} className={cn('text-sm', err ? 'text-rose-700' : 'text-slate-500')}>{err || (half ? 'Nomi ham, matni ham yozilgan javoblar saqlanadi.' : '')}</p>
        <div className="flex gap-2">
          <button type="button" onClick={onClose} className="h-10 px-4 rounded-lg text-sm font-medium text-slate-600 hover:bg-slate-100">Bekor</button>
          <button type="button" disabled={busy} onClick={() => void save()}
            className="h-10 px-4 rounded-lg bg-slate-900 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-40 inline-flex items-center gap-2">
            {busy && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}Saqlaş
          </button>
        </div>
      </div>
    </Modal>
  )
}
