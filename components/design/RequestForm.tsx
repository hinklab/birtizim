'use client'

// Yangi dizayn so'rovi (A + B, 2026-12-02): buyurtma yozilmasdan dizayn qildirish.
//  • "Dizayn" bo'limidan (B) — mijoz bazadan tanlanadi yoki ism/telefon yoziladi
//  • CRM lid oynasidan (A) — lid va uning mijozi oldindan beriladi
//  • Fayllar shu yerning o'zida: rasm, ovozli xabar, video, PDF, Corel (tanlash, sudrab tashlash, Ctrl+V) va ovoz yozib olish.
//    So'rov saqlangach ular chatga birinchi xabarlar bo'lib tushadi.

import { useEffect, useMemo, useRef, useState } from 'react'
import { selectAll } from '@/lib/supabase/fetchAll'
import { useRouter } from 'next/navigation'
import { Circle, FileText, Image as ImageIcon, Loader2, Mic, Music, Paperclip, Search, Square, Video, X } from 'lucide-react'
import { Modal } from '@/components/ui/modal'
import { DateInput } from '@/components/ui/date-input'
import { uploadRequestFile, useRecorder } from '@/components/design/DesignChat'
import { createClient } from '@/lib/supabase/client'
import { cn } from '@/lib/utils'

const INPUT = 'w-full h-11 px-3.5 rounded-lg border border-slate-200 bg-white text-sm text-slate-900 placeholder:text-slate-400 outline-none focus:border-slate-400 transition-colors'
const LABEL = 'block text-sm font-medium text-slate-800 mb-1.5'
type ClientOpt = { id: string; label: string; phone: string | null }
const mb = (n: number) => `${(n / 1024 / 1024).toFixed(n < 10 * 1024 * 1024 ? 1 : 0)} MB`
const iconOf = (f: File) => (f.type.startsWith('image/') ? ImageIcon : f.type.startsWith('audio/') ? Music : f.type.startsWith('video/') ? Video : FileText)

/** Tahrirlash rejimi uchun mavjud so'rov (Dizayn bo'limidagi kartaning o'ng tugma menyusi) */
export type RequestEditValue = {
  id: string; title: string; brief: string | null; deadline: string | null
  clientId: string | null; leadId: string | null; contactName: string | null; contactPhone: string | null
}

export function RequestForm({ onClose, leadId: presetLead, clientId: presetClient, presetTitle, contactLabel, edit, onSaved }: {
  onClose: () => void
  /** Berilsa — yangi so'rov emas, shu so'rov tahrirlanadi (yangi fayllar uning chatiga tushadi) */
  edit?: RequestEditValue | null
  onSaved?: () => void
  /** CRM lidi (A) — berilsa mijoz tanlovi ko'rsatilmaydi */
  leadId?: string | null
  clientId?: string | null
  presetTitle?: string
  /** Lid/mijoz nomi — sarlavhada ko'rsatish uchun */
  contactLabel?: string | null
}) {
  const router = useRouter()
  const leadId = edit ? edit.leadId : presetLead
  const [title, setTitle] = useState(edit?.title ?? presetTitle ?? '')
  const [brief, setBrief] = useState(edit?.brief ?? '')
  const [deadline, setDeadline] = useState(edit?.deadline ?? '')
  const [clientId, setClientId] = useState<string | null>(edit ? edit.clientId : presetClient || null)
  const [contactName, setContactName] = useState(edit?.contactName ?? '')
  const [contactPhone, setContactPhone] = useState(edit?.contactPhone ?? '')
  const [q, setQ] = useState('')
  const [clients, setClients] = useState<ClientOpt[] | null>(null)
  const [files, setFiles] = useState<File[]>([])
  const [dragOver, setDragOver] = useState(false)
  const [saving, setSaving] = useState<string | null>(null)
  const [error, setError] = useState('')
  const fileRef = useRef<HTMLInputElement>(null)
  const fromLead = Boolean(leadId)
  const addFiles = (fs: File[]) => { if (fs.length) setFiles((prev) => [...prev, ...fs]) }
  const recorder = useRecorder((f) => addFiles([f]))

  useEffect(() => {
    if (fromLead) return
    const sb = createClient()
    selectAll<any>((a, b) => sb.from('clients').select('id, client_code, first_name, last_name, company_name, phone_primary').order('created_at', { ascending: false }).order('id').range(a, b))
      .then(({ data }) => setClients(((data || []) as any[]).map((c) => ({
        id: c.id, phone: c.phone_primary,
        label: [c.client_code, c.company_name || [c.first_name, c.last_name].filter(Boolean).join(' ')].filter(Boolean).join(' · '),
      }))))
  }, [fromLead])
  const shown = useMemo(() => {
    const s = q.trim().toLowerCase()
    if (!s || !clients) return []
    return clients.filter((c) => c.label.toLowerCase().includes(s) || (c.phone || '').replace(/\D/g, '').includes(s.replace(/\D/g, '') || '§')).slice(0, 8)
  }, [q, clients])
  const picked = clients?.find((c) => c.id === clientId)

  async function save() {
    setError('')
    if (title.trim().length < 2) { setError('Nima dizayn qilinadi — nomini yozing'); return }
    if (!fromLead && !clientId && !contactName.trim() && !contactPhone.trim()) { setError('Mijozni tanlang yoki ism/telefon yozing'); return }
    if (recorder.mode) { setError("Avval ovoz yozişni tugating"); return }
    setSaving('Saqlanmoqda…')
    let id = ''
    try {
      const r = await fetch('/api/design/requests', {
        method: edit ? 'PATCH' : 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(edit
          ? { id: edit.id, title, brief, deadline: deadline || null, ...(fromLead ? {} : { clientId, contactName, contactPhone }) }
          : { title, brief, deadline: deadline || null, leadId: leadId || null, clientId, contactName, contactPhone }),
      })
      const j = await r.json().catch(() => ({}))
      if (!r.ok) throw new Error(j?.error || `HTTP ${r.status}`)
      id = edit ? edit.id : j.id
    } catch (e: any) {
      setError(e?.message || 'Saqlanmadi')
      setSaving(null)
      return
    }
    // Fayllar — so'rov chatiga birinchi xabarlar (biri yuklanmasa ham qolganlari va so'rov saqlanadi)
    const failed: string[] = []
    for (let i = 0; i < files.length; i++) {
      const f = files[i]
      try {
        setSaving(`Fayllar: ${i + 1}/${files.length} — ${f.name}`)
        const media = await uploadRequestFile(id, f, (p) => setSaving(`Fayllar: ${i + 1}/${files.length} — ${f.name} ${p}%`))
        const r = await fetch('/api/design/messages', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ requestId: id, media }) })
        if (!r.ok) throw new Error()
      } catch { failed.push(f.name) }
    }
    if (failed.length) window.alert(`Sörov saqlandi, lekin bu fayllar yuklanmadi — chatdan qayta yuboring:\n${failed.join('\n')}`)
    onSaved?.()
    if (!edit) router.push(`/design/${id}`)
    onClose()
  }

  return (
    // z-[110]: lid oynasidan ochilsa uning suhbat yarmi (z-[101]) ustida tursin
    <Modal isOpen onClose={saving ? () => {} : onClose} className="z-[110]" contentClassName="bg-white rounded-2xl w-full max-w-3xl shadow-2xl max-h-[94dvh]">
      <div className="px-6 pt-5 pb-4 border-b border-slate-100 flex items-start justify-between gap-3">
        <div>
          <h3 className="text-lg font-semibold text-slate-900">{edit ? 'Dizayn sörovini tahrirlaş' : 'Yangi dizayn sörovi'}</h3>
          <p className="mt-0.5 text-sm text-slate-500">
            {fromLead ? `${contactLabel || 'Lid'} — buyurtma yozilmasdan dizayn` : 'Buyurtma yozilmasdan dizayn: mijoz rozi bölsa — buyurtmaga aylantiriladi'}
          </p>
        </div>
        <button type="button" onClick={onClose} disabled={Boolean(saving)} className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100" aria-label="Yopiş">
          <X className="w-4 h-4" />
        </button>
      </div>
      <form autoComplete="off" className="px-6 py-5 space-y-5" onSubmit={(e) => { e.preventDefault(); void save() }}
        onDragOver={(e) => { if (e.dataTransfer.types.includes('Files')) { e.preventDefault(); setDragOver(true) } }}
        onDragLeave={(e) => { if (e.currentTarget === e.target) setDragOver(false) }}
        onDrop={(e) => { e.preventDefault(); setDragOver(false); addFiles(Array.from(e.dataTransfer.files || [])) }}
        onPaste={(e) => { const fs = Array.from(e.clipboardData.files || []); if (fs.length) { e.preventDefault(); addFiles(fs) } }}>
        {/* 1-qator: nima va muddat (kalendar pastga ochiladi — forma ichida joyi yetarli) */}
        <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_290px]">
          <div>
            <label className={LABEL} htmlFor="dr-title">Nima dizayn qilinadi</label>
            <input autoComplete="off" id="dr-title" autoFocus className={INPUT} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Masalan: kitob muqovasi, A5, 120 bet" maxLength={200} />
          </div>
          <div>
            <label className={LABEL} htmlFor="dr-deadline">Muddat <span className="font-normal text-slate-400">(ixtiyoriy)</span></label>
            <DateInput id="dr-deadline" value={deadline} onChange={setDeadline} />
          </div>
        </div>

        {!fromLead && (
          <div>
            <label className={LABEL} htmlFor="dr-client">Mijoz</label>
            {picked ? (
              <div className="flex items-center gap-2 h-11 px-3.5 rounded-lg border border-slate-200 bg-slate-50 text-sm">
                <span className="truncate flex-1">{picked.label}{picked.phone ? <span className="text-slate-400"> · {picked.phone}</span> : null}</span>
                <button type="button" onClick={() => setClientId(null)} className="text-slate-400 hover:text-slate-700" aria-label="Olib taşlaş"><X className="w-4 h-4" /></button>
              </div>
            ) : (
              <div className="grid gap-2 sm:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_minmax(0,1fr)]">
                <div className="relative">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" aria-hidden="true" />
                  <input autoComplete="off" id="dr-client" className={cn(INPUT, 'pl-9')} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Bazadan: ism, kod, telefon" />
                  {shown.length > 0 && (
                    <ul className="absolute z-10 mt-1 w-[min(520px,85vw)] max-h-60 overflow-y-auto rounded-lg border border-slate-200 bg-white shadow-lg">
                      {shown.map((c) => (
                        <li key={c.id}>
                          <button type="button" onClick={() => { setClientId(c.id); setQ('') }} className="w-full text-left px-3 py-2 text-sm hover:bg-slate-50">
                            {c.label}{c.phone ? <span className="text-slate-400"> · {c.phone}</span> : null}
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
                <input autoComplete="off" className={INPUT} value={contactName} onChange={(e) => setContactName(e.target.value)} placeholder="Yoki ism (bazada yöq)" maxLength={200} aria-label="Ism" />
                <input autoComplete="off" className={INPUT} value={contactPhone} onChange={(e) => setContactPhone(e.target.value)} placeholder="Telefon" inputMode="tel" maxLength={40} aria-label="Telefon" />
              </div>
            )}
          </div>
        )}

        <div>
          <label className={LABEL} htmlFor="dr-brief">Qisqa TZ <span className="font-normal text-slate-400">(ixtiyoriy)</span></label>
          <textarea autoComplete="off" id="dr-brief" rows={4} className={cn(INPUT, "h-auto py-2.5 resize-y min-h-[calc(96*var(--px))]")} value={brief} onChange={(e) => setBrief(e.target.value)} maxLength={4000}
            placeholder="Mijoz nima istaydi: ranglar, matnlar, namunalar…" />
        </div>

        {/* Fayllar: rasm, ovozli xabar, video, PDF, Corel — tanlash, sudrab tashlash, Ctrl+V yoki ovoz yozib olish */}
        <div>
          <p className={LABEL}>Fayllar <span className="font-normal text-slate-400">(ixtiyoriy — rasm, ovozli xabar, video, PDF, Corel)</span></p>
          <div className={cn('rounded-xl border-2 border-dashed px-4 py-3 transition-colors', dragOver ? 'border-slate-500 bg-slate-50' : 'border-slate-200')}>
            <div className="flex flex-wrap items-center gap-2">
              <input ref={fileRef} type="file" multiple className="hidden" onChange={(e) => { const fs = Array.from(e.target.files || []); e.target.value = ''; addFiles(fs) }} />
              <button type="button" onClick={() => fileRef.current?.click()} disabled={Boolean(saving)}
                className="h-9 px-3 rounded-lg ring-1 ring-slate-200 bg-white hover:bg-slate-50 text-sm font-medium text-slate-700 inline-flex items-center gap-1.5">
                <Paperclip className="w-4 h-4" /> Fayl tanlaş
              </button>
              {recorder.mode ? (
                <span className="inline-flex items-center gap-2 h-9 px-3 rounded-lg bg-rose-50 text-sm text-rose-700">
                  <Circle className="w-3 h-3 fill-current animate-pulse" /> Ovoz yozilmoqda · {Math.floor(recorder.secs / 60)}:{String(recorder.secs % 60).padStart(2, '0')}
                  <button type="button" onClick={recorder.stop} className="ml-1 h-7 px-2 rounded-md bg-slate-900 text-white text-xs inline-flex items-center gap-1"><Square className="w-3 h-3 fill-current" /> Tugatiş</button>
                  <button type="button" onClick={recorder.cancel} className="h-7 w-7 rounded-md hover:bg-white inline-flex items-center justify-center" aria-label="Bekor qiliş"><X className="w-3.5 h-3.5" /></button>
                </span>
              ) : (
                <button type="button" onClick={() => void recorder.start('audio')} disabled={Boolean(saving)}
                  className="h-9 px-3 rounded-lg ring-1 ring-slate-200 bg-white hover:bg-slate-50 text-sm font-medium text-slate-700 inline-flex items-center gap-1.5">
                  <Mic className="w-4 h-4" /> Ovoz yoziş
                </button>
              )}
              <span className="text-xs text-slate-400">yoki şu yerga sudrab taşlang / Ctrl+V</span>
            </div>
            {files.length > 0 && (
              <ul className="mt-3 flex flex-wrap gap-2">
                {files.map((f, i) => {
                  const Icon = iconOf(f)
                  return (
                    <li key={`${f.name}-${i}`} className="inline-flex items-center gap-1.5 max-w-full rounded-lg bg-slate-100 pl-2.5 pr-1 h-8 text-xs text-slate-700">
                      <Icon className="w-3.5 h-3.5 shrink-0 text-slate-500" />
                      <span className="truncate max-w-[calc(220*var(--px))]" title={f.name}>{f.name}</span>
                      <span className="text-slate-400 shrink-0">{mb(f.size)}</span>
                      <button type="button" onClick={() => setFiles((p) => p.filter((_, j) => j !== i))} disabled={Boolean(saving)}
                        className="h-6 w-6 rounded-md hover:bg-white inline-flex items-center justify-center text-slate-500" aria-label={`${f.name} — olib taşlaş`}><X className="w-3.5 h-3.5" /></button>
                    </li>
                  )
                })}
              </ul>
            )}
          </div>
        </div>

        {error && <p className="text-sm text-rose-600" role="alert">{error}</p>}
        <div className="flex items-center justify-end gap-2 pt-1">
          {saving && <span className="mr-auto text-xs text-slate-500 inline-flex items-center gap-1.5 truncate"><Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" /> {saving}</span>}
          <button type="button" onClick={onClose} disabled={Boolean(saving)} className="h-10 px-4 rounded-lg ring-1 ring-slate-200 bg-white hover:bg-slate-50 text-sm font-medium text-slate-700">Bekor qiliş</button>
          <button type="submit" disabled={Boolean(saving)} className="h-10 px-4 rounded-lg bg-slate-900 hover:bg-slate-700 text-white text-sm font-medium inline-flex items-center gap-1.5 disabled:opacity-50">
            {saving && <Loader2 className="w-4 h-4 animate-spin" />} {edit ? 'Saqlaş' : 'Dizaynerga yuboriş'}
          </button>
        </div>
      </form>
    </Modal>
  )
}
