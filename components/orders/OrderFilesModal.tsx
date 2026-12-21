'use client'

import { confirmDialog } from '@/components/ui/app-dialog'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Modal } from '@/components/ui/modal'
import { BadgeCheck, BookOpen, Camera, Check, Download, Eye, FileText, Loader2, Mic, Palette, Paperclip, Play, Trash2, Upload, Video, X } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { cn } from '@/lib/utils'
import { MediaPlayer, mediaKindOf } from '@/components/media/MediaPlayer'
import { isPdfFile, usePdfViewer } from '@/components/media/usePdfViewer'
import { fileDownloadUrl, uploadOrderFile, type UploadKind } from '@/lib/storage/uploadClient'
import { useFileDrop } from '@/lib/hooks/useFileDrop'

type OrderFile = {
  id: string
  kind: UploadKind
  file_name: string
  content_type: string | null
  size_bytes: number
  uploaded_by_email: string | null
  uploaded_at: string
}

const KIND_LABELS: Record<UploadKind, string> = {
  pdf: 'Içki blok (PDF)',
  cover: 'Muqova',
  approval: 'Mijoz tasdiği',
  photo: 'Tayyor mahsulot rasmi',
  design: 'Dizayn fayllari',
  other: 'Boşqa',
  preview: 'Muqova rasmi',
  chat: 'Dizayn chati',
}
const KIND_ORDER: UploadKind[] = ['pdf', 'cover', 'design', 'approval', 'photo', 'other']
const KIND_ICONS: Partial<Record<UploadKind, LucideIcon>> = {
  pdf: FileText,
  cover: BookOpen,
  design: Palette,
  approval: BadgeCheck,
  photo: Camera,
  other: Paperclip,
}

function formatSize(b: number) {
  if (b < 1024 * 1024) return `${(b / 1024).toFixed(0)} KB`
  if (b < 1024 * 1024 * 1024) return `${(b / 1024 / 1024).toFixed(1)} MB`
  return `${(b / 1024 / 1024 / 1024).toFixed(2)} GB`
}

function canPreview(f: OrderFile) {
  return Boolean(f.content_type && (f.content_type === 'application/pdf' || f.content_type.startsWith('image/')))
}

export function OrderFilesModal({
  isOpen,
  onClose,
  orderId,
  orderLabel,
  canDelete,
}: {
  isOpen: boolean
  onClose: () => void
  orderId: string
  orderLabel: string
  canDelete?: boolean
}) {
  const [files, setFiles] = useState<OrderFile[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [kind, setKind] = useState<UploadKind>('pdf')
  const [uploading, setUploading] = useState<{ name: string; pct: number } | null>(null)
  const [playingId, setPlayingId] = useState<string | null>(null) // ochiq audio/video pleyer
  const pdf = usePdfViewer()
  const inputRef = useRef<HTMLInputElement>(null)
  const abortRef = useRef<AbortController | null>(null)

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const res = await fetch(`/api/files?orderId=${orderId}`, { cache: 'no-store' })
      const json = await res.json()
      if (!res.ok) throw new Error(json?.error || `HTTP ${res.status}`)
      setFiles(json.files || [])
    } catch (e: any) {
      setError(e?.message || 'Fayllarni yuklab bölmadi')
    } finally {
      setLoading(false)
    }
  }, [orderId])

  useEffect(() => {
    if (isOpen) load()
  }, [isOpen, load])

  async function handleUpload(list: FileList | File[] | null) {
    if (!list || list.length === 0) return
    setError('')
    for (const file of Array.from(list)) {
      const ctrl = new AbortController()
      abortRef.current = ctrl
      setUploading({ name: file.name, pct: 0 })
      try {
        await uploadOrderFile(file, {
          orderId,
          kind,
          signal: ctrl.signal,
          onProgress: (loaded, total) => setUploading({ name: file.name, pct: Math.round((loaded / total) * 100) }),
        })
      } catch (e: any) {
        setError(e?.name === 'AbortError' ? 'Yuklaş bekor qilindi' : `${file.name}: ${e?.message || 'xato'}`)
        break
      }
    }
    abortRef.current = null
    setUploading(null)
    if (inputRef.current) inputRef.current.value = ''
    load()
  }

  async function handleDelete(f: OrderFile) {
    if (!(await confirmDialog({ title: 'Fayl öçirilsinmi?', message: `"${f.file_name}" öçiriladi. Bu amalni qaytarib bölmaydi.`, tone: 'danger', confirmLabel: 'Öçiriş', cancelLabel: 'Bekor qiliş' }))) return
    const res = await fetch(`/api/files/${f.id}`, { method: 'DELETE' })
    const json = await res.json().catch(() => ({}))
    if (!res.ok) setError(json?.error || `HTTP ${res.status}`)
    load()
  }

  // Oynaning istalgan joyiga fayl tashlansa — tanlangan turda yuklanadi
  const { dragging, dropProps } = useFileDrop((fs) => handleUpload(fs), { disabled: Boolean(uploading) })

  const grouped = KIND_ORDER.map((k) => ({ kind: k, items: files.filter((f) => f.kind === k) })).filter(
    (g) => g.items.length > 0
  )

  return (
    <Modal
      isOpen={isOpen}
      onClose={() => {
        if (uploading) return
        onClose()
      }}
      contentClassName="max-w-xl w-full max-h-[88dvh] flex flex-col bg-white border border-gray-200 p-0 overflow-hidden rounded-2xl shadow-2xl"
    >
      <div {...dropProps} className="relative flex flex-col min-h-0 flex-1">
      {dragging && (
        <div className="pointer-events-none absolute inset-2 z-10 rounded-xl border-2 border-dashed border-blue-500 bg-blue-50/90 flex flex-col items-center justify-center gap-2">
          <Upload className="w-8 h-8 text-blue-600" />
          <p className="text-sm font-semibold text-blue-700">Faylni şu yerga taşlang</p>
          <p className="text-xs text-blue-600">Turi: {KIND_LABELS[kind]}</p>
        </div>
      )}
      <div className="flex items-center justify-between px-6 py-5 border-b border-gray-100 bg-gray-50/70 shrink-0">
        <div className="min-w-0">
          <h2 className="text-lg font-bold text-gray-900">Fayllar</h2>
          <p className="text-sm text-gray-500 truncate">{orderLabel}</p>
        </div>
        <button
          type="button"
          onClick={onClose}
          disabled={Boolean(uploading)}
          aria-label="Yopiş"
          className="p-2 rounded-lg text-gray-400 hover:text-gray-700 hover:bg-gray-100 disabled:opacity-40"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <div className="px-6 py-4 border-b border-gray-100 shrink-0">
        <div className="flex flex-wrap items-end gap-2">
          <div className="flex-1 min-w-[calc(180*var(--px))]">
            <span id="file-kind-label" className="block text-xs font-medium text-slate-600 mb-1.5">Fayl turi</span>
            {/* Tanlov tugmalari: hammasi bir qarashda ko'rinadi, tanlangani ko'k (o'q tugmalari bilan ham almashadi) */}
            <div
              role="radiogroup"
              aria-labelledby="file-kind-label"
              className="flex flex-wrap gap-1.5"
              onKeyDown={(e) => {
                if (!['ArrowRight', 'ArrowLeft', 'ArrowDown', 'ArrowUp'].includes(e.key)) return
                e.preventDefault()
                const i = KIND_ORDER.indexOf(kind)
                const next = KIND_ORDER[(i + (e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : KIND_ORDER.length - 1)) % KIND_ORDER.length]
                setKind(next)
                ;(e.currentTarget.querySelector(`[data-kind="${next}"]`) as HTMLElement | null)?.focus()
              }}
            >
              {KIND_ORDER.map((k) => {
                const on = kind === k
                const Icon = KIND_ICONS[k] || Paperclip
                return (
                  <button
                    key={k}
                    type="button"
                    role="radio"
                    aria-checked={on}
                    data-kind={k}
                    tabIndex={on ? 0 : -1}
                    disabled={Boolean(uploading)}
                    onClick={() => setKind(k)}
                    className={cn(
                      'h-9 px-3 rounded-lg border text-sm font-medium inline-flex items-center gap-1.5 transition-colors disabled:opacity-50',
                      on
                        ? 'bg-blue-600 border-blue-600 text-white shadow-sm'
                        : 'bg-white border-slate-200 text-slate-700 hover:border-slate-300 hover:bg-slate-50'
                    )}
                  >
                    {on ? <Check className="w-3.5 h-3.5" aria-hidden="true" /> : <Icon className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />}
                    {KIND_LABELS[k]}
                  </button>
                )
              })}
            </div>
          </div>
          <input
            ref={inputRef}
            type="file"
            multiple
            className="hidden"
            onChange={(e) => handleUpload(e.target.files)}
          />
          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            disabled={Boolean(uploading)}
            className="h-10 inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
          >
            <Upload className="w-4 h-4" />
            Fayl yuklaş
          </button>
        </div>

        {uploading && (
          <div className="mt-3">
            <div className="flex items-center justify-between text-xs text-gray-600 mb-1">
              <span className="min-w-0 truncate pr-2" title={uploading.name}>{uploading.name}</span>
              <span className="tabular-nums shrink-0">{uploading.pct}%</span>
            </div>
            <div className="h-2 rounded-full bg-gray-100 overflow-hidden">
              <div className="h-full bg-blue-600 transition-[width]" style={{ width: `${uploading.pct}%` }} />
            </div>
            <button
              type="button"
              onClick={() => abortRef.current?.abort()}
              className="mt-2 text-xs font-medium text-red-600 hover:underline"
            >
              Bekor qiliş
            </button>
          </div>
        )}
        {error && <p className="mt-3 text-sm text-red-600">{error}</p>}
      </div>

      <div className="flex-1 overflow-y-auto px-6 py-4">
        {loading ? (
          <div className="flex items-center justify-center py-10 text-gray-400">
            <Loader2 className="w-5 h-5 animate-spin" />
          </div>
        ) : grouped.length === 0 ? (
          <div className="py-10 text-center">
            <FileText className="w-8 h-8 mx-auto text-gray-300" />
            <p className="mt-2 text-sm font-medium text-gray-700">Hali fayl yuklanmagan</p>
            <p className="text-xs text-gray-500">Turini tanlab, &quot;Fayl yuklaş&quot; tugmasini bosing yoki faylni şu oynaga sudrab taşlang.</p>
          </div>
        ) : (
          <div className="space-y-5">
            {grouped.map((g) => (
              <section key={g.kind}>
                <h3 className="text-xs font-semibold uppercase tracking-wide text-gray-500 mb-2">{KIND_LABELS[g.kind]}</h3>
                <ul className="space-y-2">
                  {g.items.map((f) => {
                    const media = mediaKindOf(f.file_name, f.content_type)
                    const open = playingId === f.id
                    return (
                    <li key={f.id} className="rounded-lg border border-gray-200">
                    <div className="flex items-center gap-3 px-3 py-2">
                      {media === 'audio' ? <Mic className="w-5 h-5 text-violet-500 shrink-0" />
                        : media === 'video' ? <Video className="w-5 h-5 text-violet-500 shrink-0" />
                        : <FileText className="w-5 h-5 text-gray-400 shrink-0" />}
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-medium text-gray-900 truncate" title={f.file_name}>
                          {f.file_name}
                        </p>
                        <p className="text-xs text-gray-500">
                          {formatSize(f.size_bytes)} · {new Date(f.uploaded_at).toLocaleString('uz-UZ')}
                          {f.uploaded_by_email ? ` · ${f.uploaded_by_email}` : ''}
                        </p>
                      </div>
                      {media && (
                        <button
                          type="button"
                          onClick={() => setPlayingId(open ? null : f.id)}
                          aria-expanded={open}
                          title={media === 'audio' ? 'Eşitiş' : 'Köriş'}
                          aria-label={`${f.file_name} — ${media === 'audio' ? 'eşitiş' : 'köriş'}`}
                          className={`p-2 rounded-lg ${open ? 'text-blue-600 bg-blue-50' : 'text-gray-500 hover:text-blue-600 hover:bg-blue-50'}`}
                        >
                          <Play className="w-4 h-4" />
                        </button>
                      )}
                      {canPreview(f) && (
                        <a
                          href={fileDownloadUrl(f.id, true)}
                          onClick={isPdfFile(f.file_name, f.content_type) ? pdf.onPdfClick(fileDownloadUrl(f.id, true), f.file_name, fileDownloadUrl(f.id)) : undefined}
                          target="_blank"
                          rel="noopener noreferrer"
                          title="Köriş"
                          aria-label={`${f.file_name} — köriş`}
                          className="p-2 rounded-lg text-gray-500 hover:text-blue-600 hover:bg-blue-50"
                        >
                          <Eye className="w-4 h-4" />
                        </a>
                      )}
                      <a
                        href={fileDownloadUrl(f.id)}
                        title="Yuklab oliş"
                        aria-label={`${f.file_name} — yuklab oliş`}
                        className="p-2 rounded-lg text-gray-500 hover:text-blue-600 hover:bg-blue-50"
                      >
                        <Download className="w-4 h-4" />
                      </a>
                      {canDelete && (
                        <button
                          type="button"
                          onClick={() => handleDelete(f)}
                          title="Öçiriş"
                          aria-label={`${f.file_name} — öçiriş`}
                          className="p-2 rounded-lg text-gray-400 hover:text-red-600 hover:bg-red-50"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                    {open && media && (
                      <div className="px-3 pb-3">
                        <MediaPlayer src={fileDownloadUrl(f.id, true)} kind={media} title={f.file_name} autoPlay />
                      </div>
                    )}
                    </li>
                    )
                  })}
                </ul>
              </section>
            ))}
          </div>
        )}
      </div>
      </div>
      {pdf.viewer}
    </Modal>
  )
}
