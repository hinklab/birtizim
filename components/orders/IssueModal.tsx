'use client'

// "… : muammo bor" — nima noto'g'ri ekanini yozish oynasi. Bosma (PDF/Muqova) muammosida buyurtma
// "Dizayn TY" bosqichiga qaytadi va dizayner izohni o'z kartasida ko'radi.

import { useEffect, useRef, useState } from 'react'
import { AlertTriangle, Loader2, Undo2, X } from 'lucide-react'
import { Modal } from '@/components/ui/modal'

export function IssueModal({ orderLabel, trackLabel, backToDesign, onClose, onSubmit }: {
  orderLabel: string
  trackLabel: string
  /** true — saqlangach buyurtma Dizayn TY ga qaytadi (oynada aytiladi) */
  backToDesign: boolean
  onClose: () => void
  onSubmit: (note: string) => Promise<string | null>
}) {
  const [note, setNote] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const ref = useRef<HTMLTextAreaElement>(null)
  // Modal o'zi fokusni oynaga qo'yadi — undan keyin izoh maydoniga o'tkazamiz
  useEffect(() => { const t = setTimeout(() => ref.current?.focus(), 60); return () => clearTimeout(t) }, [])

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    if (note.trim().length < 3) { setError('Muammoni qisqaça yozing'); return }
    setSaving(true)
    setError('')
    const err = await onSubmit(note.trim())
    if (err) { setError(err); setSaving(false) }
  }

  return (
    <Modal isOpen onClose={saving ? () => {} : onClose} contentClassName="bg-white rounded-2xl w-full max-w-md shadow-2xl">
      <form onSubmit={submit}>
        <div className="p-5 border-b border-slate-100 flex items-start gap-3">
          <span className="w-10 h-10 shrink-0 rounded-full bg-red-100 text-red-600 flex items-center justify-center" aria-hidden="true">
            <AlertTriangle className="w-5 h-5" />
          </span>
          <div className="min-w-0 flex-1">
            <h2 className="font-semibold text-slate-900">{trackLabel}: muammo bor</h2>
            <p className="text-sm text-slate-500 truncate">{orderLabel}</p>
          </div>
          <button type="button" onClick={onClose} disabled={saving} aria-label="Yopiş" className="p-1.5 rounded-lg hover:bg-slate-100">
            <X className="w-4 h-4 text-slate-500" />
          </button>
        </div>
        <div className="p-5 space-y-3">
          <label className="block">
            <span className="text-sm font-semibold text-slate-800">Nima muammo? <span className="text-red-600" aria-hidden="true">*</span></span>
            <textarea ref={ref} value={note} onChange={(e) => setNote(e.target.value)} rows={4} maxLength={2000} required
              placeholder="Masalan: PDF dagi 12–14-betlar xira çiqdi, rasm sifati past"
              className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 text-sm resize-none focus:border-red-400 focus:ring-2 focus:ring-red-100 outline-none" />
          </label>
          {backToDesign && (
            <p className="flex items-start gap-2 text-xs text-violet-800 bg-violet-50 border border-violet-200 rounded-lg px-3 py-2">
              <Undo2 className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>Jönatilgaç buyurtma <b className="font-semibold">Dizayn TY</b> bosqiçiga qaytadi — dizayner izohni körib, faylni tuzatadi.</span>
            </p>
          )}
          {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
        </div>
        <div className="px-5 pb-5 flex justify-end gap-2">
          <button type="button" onClick={onClose} disabled={saving}
            className="h-10 px-4 rounded-xl bg-white ring-1 ring-slate-300 hover:bg-slate-50 text-sm font-semibold text-slate-800">Bekor qiliş</button>
          <button type="submit" disabled={saving || note.trim().length < 3}
            className="h-10 px-4 rounded-xl bg-red-600 hover:bg-red-700 disabled:opacity-50 text-white text-sm font-semibold inline-flex items-center gap-2">
            {saving && <Loader2 className="w-4 h-4 animate-spin" />} Jönatiş
          </button>
        </div>
      </form>
    </Modal>
  )
}
