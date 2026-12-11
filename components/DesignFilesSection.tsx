'use client'

import { useCallback, useEffect, useState } from 'react'
import { Upload, FileText, Loader2, Image as ImageIcon, FileArchive, Download, Palette, Mic, Play, Video } from 'lucide-react'
import { MediaPlayer, mediaKindOf } from '@/components/media/MediaPlayer'
import { isPdfFile, usePdfViewer } from '@/components/media/usePdfViewer'
import { fileDownloadUrl, listR2OrderFiles, uploadOrderFile, type R2OrderFile } from '@/lib/storage/uploadClient'
import { useFileDrop } from '@/lib/hooks/useFileDrop'

interface DesignFilesSectionProps {
  orderId: string
  orderNumber: string
  clientName: string
}

// Dizayn fayllari Cloudflare R2 da saqlanadi (order_files, kind = 'design').
export default function DesignFilesSection({ orderId, orderNumber, clientName }: DesignFilesSectionProps) {
  const [files, setFiles] = useState<R2OrderFile[]>([])
  const [loading, setLoading] = useState(true)
  const [uploading, setUploading] = useState<{ name: string; pct: number } | null>(null)
  const [error, setError] = useState('')
  const [playingId, setPlayingId] = useState<string | null>(null) // ochiq audio/video pleyer
  const pdf = usePdfViewer()

  const fetchFiles = useCallback(async () => {
    setLoading(true)
    setFiles(await listR2OrderFiles(orderId, 'design'))
    setLoading(false)
  }, [orderId])

  useEffect(() => {
    fetchFiles()
  }, [fetchFiles])

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const input = e.currentTarget
    const list = Array.from(input.files || [])
    input.value = ''
    await uploadFiles(list)
  }

  const uploadFiles = async (fileList: File[]) => {
    if (fileList.length === 0) return
    setError('')
    for (const file of fileList) {
      setUploading({ name: file.name, pct: 0 })
      try {
        await uploadOrderFile(file, {
          orderId,
          kind: 'design',
          onProgress: (loaded, total) => setUploading({ name: file.name, pct: Math.round((loaded / total) * 100) }),
        })
      } catch (err: any) {
        setError(`${file.name}: ${err?.message || 'yuklanmadi'}`)
        break
      }
    }
    setUploading(null)
    fetchFiles()
  }

  const { dragging, dropProps } = useFileDrop((fs) => uploadFiles(fs), { disabled: Boolean(uploading) })

  const getFileIcon = (name: string) => {
    const ext = name.split('.').pop()?.toLowerCase() || ''
    if (['jpg', 'jpeg', 'png', 'gif', 'svg', 'webp'].includes(ext)) return <ImageIcon className="w-8 h-8 text-emerald-500" />
    if (['zip', 'rar', 'tar', 'gz', '7z'].includes(ext)) return <FileArchive className="w-8 h-8 text-amber-500" />
    return <FileText className="w-8 h-8 text-blue-500" />
  }

  return (
    <div {...dropProps} className="relative bg-white rounded-xl border border-gray-200 p-5 mt-6 shadow-sm space-y-4">
      {dragging && (
        <div className="pointer-events-none absolute inset-2 z-10 rounded-xl border-2 border-dashed border-purple-500 bg-purple-50/90 flex items-center justify-center gap-2">
          <Upload className="w-6 h-6 text-purple-600" />
          <p className="text-sm font-semibold text-purple-700">Dizayn faylini şu yerga taşlang</p>
        </div>
      )}
      <div className="flex justify-between items-center flex-wrap gap-2 pb-3 border-b">
        <div>
          <h3 className="text-lg font-bold text-gray-900 flex items-center gap-2">
            <Palette className="w-5 h-5 text-purple-600" />
            <span>Dizayn fayllari</span>
          </h3>
          <p className="text-xs text-gray-500 mt-0.5">
            Buyurtma: <span className="font-semibold">{orderNumber}</span> | Mijoz: <span className="font-semibold">{clientName}</span>
          </p>
        </div>

        <label className="flex items-center gap-1.5 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-sm font-semibold cursor-pointer transition-colors shadow-sm">
          {uploading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
          {uploading ? `${uploading.pct}%` : 'Fayl yuklaş'}
          <input type="file" multiple className="hidden" onChange={handleUpload} disabled={Boolean(uploading)} />
        </label>
      </div>

      {uploading && <p className="text-xs text-gray-500 truncate" role="status">Yuklanmoqda: {uploading.name}</p>}
      {error && <p className="text-sm text-red-600">{error}</p>}

      {loading ? (
        <div className="flex justify-center items-center py-8">
          <Loader2 className="w-8 h-8 animate-spin text-blue-500" />
        </div>
      ) : files.length === 0 ? (
        <div className="text-center py-8 border-2 border-dashed border-gray-200 rounded-lg">
          <FileText className="w-12 h-12 text-gray-300 mx-auto mb-2" />
          <p className="text-sm text-gray-500 font-medium">Hozirça dizayn fayllari yuklanmagan</p>
          <p className="text-xs text-gray-400 mt-1">Uşbu buyurtmaga tegişli dizayn fayllarini yuqoridagi tugma orqali yuklang yoki şu yerga sudrab taşlang.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {files.map((file) => {
            const media = mediaKindOf(file.name, file.contentType)
            const open = playingId === file.id
            return (
            <div key={file.id} className={open ? 'sm:col-span-2 space-y-2' : undefined}>
            <div
              className="flex items-center gap-3 p-3 bg-gray-50 hover:bg-gray-100 border border-gray-100 rounded-lg transition-colors"
            >
              <div className="p-1 rounded bg-white border border-gray-200">
                {media === 'audio' ? <Mic className="w-8 h-8 text-violet-500" /> : media === 'video' ? <Video className="w-8 h-8 text-violet-500" /> : getFileIcon(file.name)}
              </div>
              <a
                href={file.url}
                onClick={isPdfFile(file.name, file.contentType) ? pdf.onPdfClick(file.url, file.name, fileDownloadUrl(file.id)) : undefined}
                target="_blank"
                rel="noopener noreferrer"
                className="flex-1 min-w-0 text-sm font-semibold text-gray-900 truncate hover:text-blue-600"
                title={file.name}
              >
                {file.name}
              </a>
              {media && (
                <button
                  type="button"
                  onClick={() => setPlayingId(open ? null : file.id)}
                  aria-expanded={open}
                  title={media === 'audio' ? 'Eşitiş' : 'Köriş'}
                  aria-label={`${file.name} — ${media === 'audio' ? 'eşitiş' : 'köriş'}`}
                  className={`p-2 rounded-lg ${open ? 'text-blue-600 bg-blue-50' : 'text-gray-500 hover:text-blue-600 hover:bg-blue-50'}`}
                >
                  <Play className="w-4 h-4" />
                </button>
              )}
              <a
                href={fileDownloadUrl(file.id)}
                title="Yuklab oliş"
                aria-label={`${file.name} — yuklab oliş`}
                className="p-2 rounded-lg text-gray-500 hover:text-blue-600 hover:bg-blue-50"
              >
                <Download className="w-4 h-4" />
              </a>
            </div>
            {open && media && <MediaPlayer src={fileDownloadUrl(file.id, true)} kind={media} title={file.name} autoPlay />}
            </div>
            )
          })}
        </div>
      )}
      {pdf.viewer}
    </div>
  )
}
