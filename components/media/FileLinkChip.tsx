'use client'

import { useState } from 'react'
import { Download, FileText, Mic, Play, Video, X } from 'lucide-react'
import { MediaPlayer, mediaKindOf } from './MediaPlayer'
import { PdfViewer } from './PdfViewer'

/**
 * Fayllar ro'yxatidagi chip (bosilsa yuklab oladi). Audio/video bo'lsa — "Eşitiş/Köriş" tugmasi bilan,
 * pleyer chip ostida butun qator kengligida ochiladi. flex-wrap ro'yxat ichida ishlatiladi.
 */
export function FileLinkChip({ name, url, contentType }: { name: string; url: string; contentType?: string | null }) {
  const media = mediaKindOf(name, contentType)
  const [open, setOpen] = useState(false)
  const isPdf = contentType === 'application/pdf' || /\.pdf$/i.test(name)

  // PDF — sayt ichidagi ko'ruvchida ochiladi (yuklab olish — ko'ruvchi ichidagi tugma)
  if (!media && isPdf) {
    return (
      <>
        <button type="button" onClick={() => setOpen(true)} aria-label={`${name} — köriş`}
          className="flex items-center gap-2 px-3 py-2 bg-blue-50 text-blue-700 rounded-lg text-sm hover:bg-blue-100 transition-colors">
          <FileText className="w-4 h-4 flex-shrink-0" />
          <span className="truncate max-w-[calc(200*var(--px))]">{name}</span>
          <Play className="w-3.5 h-3.5 ml-1 flex-shrink-0 opacity-70" fill="currentColor" />
        </button>
        {open && <PdfViewer src={url} title={name} downloadUrl={url} onClose={() => setOpen(false)} />}
      </>
    )
  }

  if (!media) {
    return (
      <a href={url} download={name} target="_blank" rel="noopener noreferrer"
        className="flex items-center gap-2 px-3 py-2 bg-blue-50 text-blue-700 rounded-lg text-sm hover:bg-blue-100 transition-colors">
        <FileText className="w-4 h-4 flex-shrink-0" />
        <span className="truncate max-w-[calc(200*var(--px))]">{name}</span>
        <Download className="w-4 h-4 ml-1 flex-shrink-0" />
      </a>
    )
  }

  const Icon = media === 'audio' ? Mic : Video
  return (
    <div className={open ? 'basis-full space-y-2' : undefined}>
      {/* Audio/video — faqat pleyerda ochiladi (yuklab olish tugmasi kerak emas) */}
      <div className="inline-flex items-center rounded-lg bg-violet-50 text-violet-700 text-sm">
        <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open}
          aria-label={`${name} — ${media === 'audio' ? 'eşitiş' : 'köriş'}`}
          className="flex items-center gap-2 px-3 py-2 rounded-lg hover:bg-violet-100 transition-colors">
          {open ? <X className="w-4 h-4 flex-shrink-0" /> : <Play className="w-4 h-4 flex-shrink-0" fill="currentColor" />}
          <Icon className="w-4 h-4 flex-shrink-0 opacity-70" />
          <span className="truncate max-w-[calc(200*var(--px))]">{name}</span>
        </button>
      </div>
      {open && <MediaPlayer src={url} kind={media} title={name} autoPlay />}
    </div>
  )
}
