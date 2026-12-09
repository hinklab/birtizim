'use client'

// Profil → "Orqa fon": o'z orqa fon rasmini qo'yish yoki olib tashlash (rasmsiz — tekis fon).
// O'zgarish darhol saqlanadi va sahifa foni shu zahoti almashadi (DashboardShell 'pf-background' hodisasini tinglaydi).

import { useRef, useState } from 'react'
import { ImageIcon, ImageOff, Loader2, Upload } from 'lucide-react'
import { setLiveBackground } from '@/components/layout/dashboard-shell'

/**
 * Fon rasmi butun ekran orqasida turadi va ustidagi har bir "şişa" panel uni qayta-qayta xiralaştiradi —
 * katta rasm (masalan, telefondan 4000 px) har kadrda GPU'ni ortiqça yuklaydi. Yuklaşdan oldin uzun tomoni
 * 1920 px gaça kiçraytiriladi va JPEG qilinadi (odatda 300–600 KB). Kiçraytiriş imkoni bölmasa — asl fayl ketadi.
 */
const BG_MAX_SIDE = 1920
async function shrinkBackground(file: File): Promise<File> {
  try {
    if (typeof createImageBitmap !== 'function') return file
    const bmp = await createImageBitmap(file)
    const scale = Math.min(1, BG_MAX_SIDE / Math.max(bmp.width, bmp.height))
    const w = Math.round(bmp.width * scale), h = Math.round(bmp.height * scale)
    const canvas = document.createElement('canvas')
    canvas.width = w
    canvas.height = h
    const ctx = canvas.getContext('2d')
    if (!ctx) { bmp.close(); return file }
    ctx.fillStyle = '#ffffff' // PNG'ning şaffof joylari JPEG'da qora bölib qolmasin
    ctx.fillRect(0, 0, w, h)
    ctx.drawImage(bmp, 0, 0, w, h)
    bmp.close()
    const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, 'image/jpeg', 0.85))
    if (!blob) return file
    // Rasm allaqaçon kiçik va yengil bölsa — asl holiça qoladi
    if (scale === 1 && blob.size >= file.size) return file
    return new File([blob], file.name.replace(/\.[^.]+$/, '') + '.jpg', { type: 'image/jpeg' })
  } catch {
    return file
  }
}

export function BackgroundPicker({ initialUrl }: { initialUrl: string }) {
  const [url, setUrl] = useState(initialUrl)
  const [busy, setBusy] = useState<'upload' | 'reset' | null>(null)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const inputRef = useRef<HTMLInputElement>(null)

  async function upload(file: File) {
    setError('')
    setNotice('')
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) { setError('Faqat JPEG, PNG yoki WebP rasm'); return }
    // Asl rasm kattaroq bölişi mumkin — yuklaşdan oldin kiçraytiriladi (server 8 MB ni tekşiradi)
    if (file.size > 30 * 1024 * 1024) { setError('Rasm hajmi 30 MB dan oşmasligi kerak'); return }
    setBusy('upload')
    try {
      const small = await shrinkBackground(file)
      if (small.size > 8 * 1024 * 1024) throw new Error('Rasm juda katta — boşqa rasm tanlang')
      const fd = new FormData()
      fd.append('file', small)
      const r = await fetch('/api/user/background', { method: 'POST', body: fd })
      const j = await r.json().catch(() => ({}))
      if (!r.ok) throw new Error(j?.error || `HTTP ${r.status}`)
      setUrl(j.url)
      setLiveBackground(j.url)
      setNotice('Orqa fon almaşdi')
    } catch (e: any) {
      setError(e?.message || 'Saqlanmadi')
    } finally {
      setBusy(null)
    }
  }

  /** Rasmni olib taşlaş — fon tekis böladi (fayl ham öçiriladi) */
  async function remove() {
    setError('')
    setNotice('')
    setBusy('reset')
    try {
      const r = await fetch('/api/user/background', { method: 'DELETE' })
      const j = await r.json().catch(() => ({}))
      if (!r.ok) throw new Error(j?.error || `HTTP ${r.status}`)
      setUrl('')
      setLiveBackground('')
      setNotice('Rasm olib taşlandi — fon tekis')
    } catch (e: any) {
      setError(e?.message || 'Saqlanmadi')
    } finally {
      setBusy(null)
    }
  }

  // 'none' — eski "fonni öçiriş" holati: rasmsiz deb sanaladi
  const hasImage = Boolean(url) && url !== 'none'
  return (
    <section className="rounded-xl border border-slate-200 bg-white">
      <div className="px-6 py-4 bg-slate-50/80 border-b border-slate-200 rounded-t-xl">
        <h2 className="text-base font-semibold text-slate-900">Orqa fon</h2>
        <p className="mt-0.5 text-xs text-slate-500">Faqat sizda körinadi, oq va qorong'i rejimda ham. Rasm qöyilmasa — fon tekis.</p>
      </div>
      <div className="p-6 flex flex-col sm:flex-row gap-5 sm:items-center">
        <div className="relative w-full sm:w-56 aspect-video shrink-0 rounded-lg overflow-hidden border border-slate-200 bg-slate-100">
          {hasImage ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={url} alt="Joriy orqa fon" className="w-full h-full object-cover" />
          ) : (
            <span className="w-full h-full flex items-center justify-center text-slate-400">
              <ImageOff className="w-6 h-6" aria-hidden="true" />
            </span>
          )}
          {busy === 'upload' && (
            <span className="absolute inset-0 bg-white/60 flex items-center justify-center">
              <Loader2 className="w-5 h-5 animate-spin text-slate-600" aria-hidden="true" />
            </span>
          )}
        </div>
        <div className="min-w-0 space-y-3">
          <p className="text-sm text-slate-700">{hasImage ? 'Sizning rasmingiz' : 'Rasmsiz (tekis fon)'}</p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => inputRef.current?.click()}
              disabled={busy !== null}
              className="h-10 px-4 rounded-lg bg-slate-900 hover:bg-slate-700 text-white text-sm font-medium inline-flex items-center gap-1.5 transition-colors disabled:opacity-50"
            >
              {busy === 'upload' ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" /> : hasImage ? <ImageIcon className="w-4 h-4" aria-hidden="true" /> : <Upload className="w-4 h-4" aria-hidden="true" />}
              {hasImage ? 'Rasmni almaştiriş' : 'Rasm qöyiş'}
            </button>
            {hasImage && (
              <button
                type="button"
                onClick={remove}
                disabled={busy !== null}
                className="h-10 px-4 rounded-lg ring-1 ring-slate-200 bg-white hover:bg-slate-50 text-sm font-medium text-slate-700 inline-flex items-center gap-1.5 transition-colors disabled:opacity-50"
              >
                {busy === 'reset' ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" /> : <ImageOff className="w-4 h-4" aria-hidden="true" />}
                Rasmni olib taşlaş
              </button>
            )}
          </div>
          <p className="text-xs text-slate-500">JPEG, PNG yoki WebP, 8 MB gaça. Keng (gorizontal) rasm yaxşi körinadi.</p>
          {error && <p role="alert" className="text-sm text-rose-600">{error}</p>}
          {notice && !error && <p role="status" className="text-sm text-emerald-700">{notice}</p>}
        </div>
        <input
          ref={inputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0]
            e.target.value = ''
            if (f) void upload(f)
          }}
        />
      </div>
    </section>
  )
}
