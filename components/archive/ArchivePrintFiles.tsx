'use client'

// Arxiv oynasi: bosma (çop etiş) fayllari — içki blok PDF, muqova, mijoz tasdiği, tayyor mahsulot rasmi, boşqa.
// Faqat körish va yuklab oliş (arxivdagi buyurtma faylini öçiriş/almaştiriş yöq). Dizayn fayllari — DesignFilesSection.

import { useEffect, useState } from 'react'
import { BadgeCheck, BookOpen, Camera, Download, Eye, FileText, Loader2, Paperclip } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { fileDownloadUrl, type UploadKind } from '@/lib/storage/uploadClient'
import { isPdfFile, usePdfViewer } from '@/components/media/usePdfViewer'

type PrintFile = { id: string; kind: UploadKind; file_name: string; content_type: string | null; size_bytes: number }

const KINDS: { kind: UploadKind; label: string; icon: LucideIcon }[] = [
  { kind: 'pdf', label: 'Içki blok (PDF)', icon: FileText },
  { kind: 'cover', label: 'Muqova', icon: BookOpen },
  { kind: 'approval', label: 'Mijoz tasdiği', icon: BadgeCheck },
  { kind: 'photo', label: 'Tayyor mahsulot rasmi', icon: Camera },
  { kind: 'other', label: 'Boşqa', icon: Paperclip },
]

function formatSize(b: number) {
  if (b < 1024 * 1024) return `${(b / 1024).toFixed(0)} KB`
  if (b < 1024 * 1024 * 1024) return `${(b / 1024 / 1024).toFixed(1)} MB`
  return `${(b / 1024 / 1024 / 1024).toFixed(2)} GB`
}
const canPreview = (f: PrintFile) => Boolean(f.content_type && (f.content_type === 'application/pdf' || f.content_type.startsWith('image/')))

export default function ArchivePrintFiles({ orderId }: { orderId: string }) {
  const [files, setFiles] = useState<PrintFile[] | null>(null)
  const [error, setError] = useState('')
  const pdf = usePdfViewer()

  useEffect(() => {
    let off = false
    setFiles(null); setError('')
    fetch(`/api/files?orderId=${orderId}`, { cache: 'no-store' })
      .then(async (r) => { const j = await r.json(); if (!r.ok) throw new Error(j?.error || `HTTP ${r.status}`); return j })
      .then((j) => { if (!off) setFiles(((j.files || []) as PrintFile[]).filter((f) => f.kind !== 'design')) })
      .catch((e) => { if (!off) setError(e?.message || 'Fayllar yuklanmadi') })
    return () => { off = true }
  }, [orderId])

  return (
    <div className="rounded-xl border border-gray-200 bg-white p-4 space-y-3">
      <h3 className="text-base font-bold text-gray-900">Çop etiş fayllari</h3>
      {error ? (
        <p role="alert" className="text-sm text-rose-700">{error}</p>
      ) : files === null ? (
        <div className="py-4 flex justify-center text-gray-400"><Loader2 className="w-5 h-5 animate-spin" aria-label="Yuklanmoqda" /></div>
      ) : files.length === 0 ? (
        <p className="text-sm text-gray-500">Bu buyurtmaga çop etiş fayli yuklanmagan.</p>
      ) : (
        KINDS.filter((k) => files.some((f) => f.kind === k.kind)).map(({ kind, label, icon: Icon }) => (
          <div key={kind} className="space-y-1.5">
            <p className="text-xs font-semibold text-gray-500 flex items-center gap-1.5"><Icon className="w-3.5 h-3.5" aria-hidden="true" /> {label}</p>
            <ul className="space-y-1.5">
              {files.filter((f) => f.kind === kind).map((f) => (
                <li key={f.id} className="flex items-center gap-2 rounded-lg border border-gray-100 bg-gray-50 px-3 py-2">
                  <span className="min-w-0 flex-1 truncate text-sm text-gray-800" title={f.file_name}>{f.file_name}</span>
                  <span className="shrink-0 text-xs text-gray-400 tabular-nums">{formatSize(f.size_bytes)}</span>
                  {canPreview(f) && (
                    <a href={fileDownloadUrl(f.id, true)} target="_blank" rel="noreferrer"
                      onClick={isPdfFile(f.file_name, f.content_type) ? pdf.onPdfClick(fileDownloadUrl(f.id, true), f.file_name, fileDownloadUrl(f.id)) : undefined} aria-label={`${f.file_name}: körish`} title="Körish"
                      className="shrink-0 p-1.5 rounded-md text-gray-500 hover:text-gray-900 hover:bg-white">
                      <Eye className="w-4 h-4" aria-hidden="true" />
                    </a>
                  )}
                  <a href={fileDownloadUrl(f.id)} aria-label={`${f.file_name}: yuklab oliş`} title="Yuklab oliş"
                    className="shrink-0 p-1.5 rounded-md text-gray-500 hover:text-gray-900 hover:bg-white">
                    <Download className="w-4 h-4" aria-hidden="true" />
                  </a>
                </li>
              ))}
            </ul>
          </div>
        ))
      )}
      {pdf.viewer}
    </div>
  )
}
