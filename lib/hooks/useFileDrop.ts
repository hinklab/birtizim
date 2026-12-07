'use client'

import { alertDialog } from '@/components/ui/app-dialog'
import { useCallback, useEffect, useRef, useState } from 'react'

/**
 * Fayllarni sudrab tashlash (drag & drop) uchun umumiy hook.
 *   const { dragging, dropProps } = useFileDrop((files) => upload(files), { accept: '.pdf', multiple: false })
 *   <div {...dropProps} className={dragging ? '…' : '…'}>
 * `accept` — <input accept> bilan bir xil format (".pdf,image/*,audio/*"). Mos kelmaganlari tashlanadi
 * va `onReject` ga beriladi.
 */
export function useFileDrop(
  onFiles: (files: File[]) => void,
  opts: { accept?: string; multiple?: boolean; disabled?: boolean; onReject?: (files: File[]) => void } = {}
) {
  const { accept, multiple = true, disabled = false, onReject } = opts
  const [dragging, setDragging] = useState(false)
  const depth = useRef(0) // ichki elementlar ustidan o'tganda "miltillamasin"

  // Sudrash paytida brauzer faylning o'zini bermaydi, faqat turlar ro'yxatini. Explorer — 'Files'.
  // Ba'zi dasturlar (Telegram Desktop, boshqa brauzer, arxivatorlar) 'Files' o'rniga boshqa tur yoki bo'sh
  // ro'yxat beradi — ularni ham qabul qilamiz; oddiy matn/havola sudrash (text/plain, text/html) esa tegmaydi.
  const hasFiles = (e: React.DragEvent) => {
    const types = Array.from(e.dataTransfer?.types || [])
    if (types.includes('Files') || types.includes('application/x-moz-file')) return true
    if (types.length === 0) return true
    return types.some((t) => t === 'DownloadURL' || t === 'text/uri-list') && !types.includes('text/html')
  }

  const onDragEnter = useCallback((e: React.DragEvent) => {
    if (disabled || !hasFiles(e)) return
    e.preventDefault()
    depth.current += 1
    setDragging(true)
  }, [disabled])

  const onDragOver = useCallback((e: React.DragEvent) => {
    if (disabled || !hasFiles(e)) return
    e.preventDefault()
    e.dataTransfer.dropEffect = 'copy'
  }, [disabled])

  const onDragLeave = useCallback((e: React.DragEvent) => {
    if (disabled || !hasFiles(e)) return
    depth.current = Math.max(0, depth.current - 1)
    if (depth.current === 0) setDragging(false)
  }, [disabled])

  const deliver = useCallback((all: File[]) => {
    const ok = all.filter((f) => matchesAccept(f, accept))
    const bad = all.filter((f) => !ok.includes(f))
    if (bad.length) onReject?.(bad)
    const take = multiple ? ok : ok.slice(0, 1)
    if (take.length) onFiles(take)
  }, [accept, multiple, onFiles, onReject])

  const onDrop = useCallback((e: React.DragEvent) => {
    const dt = e.dataTransfer
    const types = Array.from(dt?.types || [])
    depth.current = 0
    setDragging(false)

    // 1) Oddiy holat: fayllar keldi (Explorer, ish stoli)
    let all = Array.from(dt?.files || [])
    if (!all.length && dt?.items) {
      all = Array.from(dt.items).filter((it) => it.kind === 'file').map((it) => it.getAsFile()).filter(Boolean) as File[]
    }
    if (all.length) {
      e.preventDefault()
      e.stopPropagation()
      if (!disabled) deliver(all)
      return
    }

    // Faqat matn sudralgan bo'lsa — brauzerning odatiy xatti-harakati (matn maydonga qo'yiladi)
    if (!hasFiles(e)) return
    e.preventDefault()
    e.stopPropagation()
    if (disabled) return

    // 2) Fayl o'rniga havola keldi (boshqa sayt/oyna, saytimizdagi fayl): yuklab olishga harakat qilamiz
    const downloadUrl = dt.getData('DownloadURL') // "mime:nom:url"
    const uri = (dt.getData('text/uri-list') || '').split(/\r?\n/).find((l) => l && !l.startsWith('#')) || ''
    let url = '', name = '', mime = ''
    if (downloadUrl) {
      const m = downloadUrl.match(/^([^:]*):([^:]*):(.+)$/)
      if (m) { mime = m[1]; name = m[2]; url = m[3] }
    } else if (uri) url = uri

    if (/^(https?|blob):/i.test(url)) {
      void fetch(url, { credentials: 'include' })
        .then(async (r) => {
          if (!r.ok) throw new Error(`HTTP ${r.status}`)
          const blob = await r.blob()
          const fromHeader = /filename\*?=(?:UTF-8'')?"?([^";]+)"?/i.exec(r.headers.get('content-disposition') || '')?.[1]
          const fname = name || (fromHeader ? decodeURIComponent(fromHeader) : '') ||
            decodeURIComponent(new URL(url, location.href).pathname.split('/').pop() || 'fayl')
          deliver([new File([blob], fname, { type: mime || blob.type })])
        })
        .catch(() => notifyNoFile(url, types))
      return
    }

    // 3) Fayl ham, yuklab bo'ladigan havola ham kelmadi (masalan, Telegram Desktop faqat kompyuterdagi
    //    manzilni beradi — brauzer xavfsizlik sababli uni o'qiy olmaydi)
    notifyNoFile(url, types)
  }, [deliver, disabled])

  return { dragging, dropProps: { onDragEnter, onDragOver, onDragLeave, onDrop } }
}

/** Tashlangan narsadan fayl olib bo'lmadi — foydalanuvchiga nima qilishni aytamiz (manba turlari bilan) */
function notifyNoFile(url: string, types: string[]) {
  const local = /^file:/i.test(url)
  void alertDialog({
    title: local ? 'Faylni öqib bölmadi' : 'Taşlangan narsadan fayl olib bölmadi',
    message:
      (local ? "Bu dastur faylning özini emas, faqat kompyuterdagi manzilini berdi — brauzer uni öqiy olmaydi.\n\n" : '') +
      "Faylni avval kompyuterga (masalan, Ish stoliga) saqlang va u yerdan sudrang, yoki «Fayl tanlaş» tugmasini bosing." +
      `\n\nTexnik maʼlumot: ${types.join(', ') || 'turlar yöq'}${url ? ` · ${url.slice(0, 80)}` : ''}`,
    tone: 'warning',
  })
}

/** <input accept="…"> qoidasi bo'yicha tekshiradi: ".pdf", "image/*", "application/pdf" */
export function matchesAccept(file: File, accept?: string) {
  if (!accept) return true
  const name = file.name.toLowerCase()
  const type = (file.type || '').toLowerCase()
  return accept
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean)
    .some((rule) => {
      if (rule.startsWith('.')) return name.endsWith(rule)
      if (rule.endsWith('/*')) return type.startsWith(rule.slice(0, -1))
      return type === rule
    })
}

/**
 * Sahifa darajasida: fayl tashlash zonasidan tashqariga tushsa brauzer uni ochib yubormasin
 * (aks holda ish sahifasi yopilib, kiritilgan ma'lumot yo'qoladi). Dashboard layout'ida bir marta chaqiriladi.
 */
export function usePreventWindowFileDrop() {
  useEffect(() => {
    const stop = (e: DragEvent) => {
      const types = Array.from(e.dataTransfer?.types || [])
      if (types.includes('Files') || (e.type === 'drop' && (e.dataTransfer?.files?.length || 0) > 0)) e.preventDefault()
    }
    window.addEventListener('dragover', stop)
    window.addEventListener('drop', stop)
    return () => {
      window.removeEventListener('dragover', stop)
      window.removeEventListener('drop', stop)
    }
  }, [])
}
