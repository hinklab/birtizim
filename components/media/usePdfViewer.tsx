'use client'

import { useCallback, useState, type MouseEvent } from 'react'
import { PdfViewer } from './PdfViewer'

/** Fayl PDF'mi (turi yoki nomi bo'yicha) */
export function isPdfFile(name?: string | null, contentType?: string | null) {
  return contentType === 'application/pdf' || /\.pdf$/i.test(name || '')
}

type Open = { src: string; title: string; downloadUrl?: string }

/**
 * PDF havolalari uchun: oddiy bosish — sayt ichidagi ko'ruvchi (pdf.js), Ctrl/Cmd/Shift yoki o'rta tugma —
 * brauzerning odatiy xatti-harakati (yangi oyna). `viewer` ni komponent JSX'iga bir marta qo'ying.
 */
export function usePdfViewer() {
  const [open, setOpen] = useState<Open | null>(null)
  const openPdf = useCallback((src: string, title: string, downloadUrl?: string) => setOpen({ src, title, downloadUrl }), [])
  const onPdfClick = useCallback((src: string, title: string, downloadUrl?: string) => (e: MouseEvent) => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
    e.preventDefault()
    setOpen({ src, title, downloadUrl })
  }, [])
  const close = useCallback(() => setOpen(null), [])
  const viewer = open
    ? <PdfViewer src={open.src} title={open.title} downloadUrl={open.downloadUrl} onClose={close} />
    : null
  return { openPdf, onPdfClick, viewer }
}
