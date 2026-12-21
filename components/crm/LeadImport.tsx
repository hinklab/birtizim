'use client'

// Lidlarni Excel'dan (CSV) import qiliş. Boşqa CRM yoki jadvaldan köçişda: fayl tanlanadi, ustunlar sarlavhasi böyiça
// özi tanib olinadi, nima kirişi oldindan körsatiladi, keyin qatorma-qator qöşiladi.
// Takror: şu telefon/username bilan faol lid bölsa — server yangi karta oçmaydi (mavjud lid "qayta yozdi" böladi).

import { useRef, useState } from 'react'
import { FileUp, X } from 'lucide-react'
import { Modal } from '@/components/ui/modal'
import { downloadCsv, parseCsv, toCsv } from '@/lib/csv'

type Field = 'phone' | 'instagram' | 'telegram' | 'source' | 'message' | 'amount' | 'product'

/** Ustun sarlavhasi qaysi maydon ekanini aniqlaydi (özbek, rus, ingliz nomlari) */
const MATCH: [Field, RegExp][] = [
  ['phone', /tel|phone|raqam|номер|телефон/i],
  ['instagram', /insta/i],
  ['telegram', /telegram|tg/i],
  ['source', /manba|source|источник|qayerdan/i],
  ['amount', /summa|amount|сумма|narx|price|бюджет/i],
  ['product', /mahsulot|xizmat|product|товар|услуг/i],
  ['message', /xabar|izoh|message|comment|коммент|сообщ|note/i],
]
const LABEL: Record<Field, string> = { phone: 'Telefon', instagram: 'Instagram', telegram: 'Telegram', source: 'Manba', message: 'Xabar', amount: 'Summa', product: 'Mahsulot yoki xizmat' }

interface Parsed { map: Partial<Record<Field, number>>; rows: string[][]; skipped: number }

function analyse(text: string): Parsed | string {
  const all = parseCsv(text)
  if (all.length < 2) return 'Faylda sarlavha qatori va kamida bitta lid bölişi kerak.'
  const head = all[0]
  const map: Partial<Record<Field, number>> = {}
  head.forEach((h, i) => {
    const hit = MATCH.find(([f, re]) => map[f] === undefined && re.test(h))
    if (hit) map[hit[0]] = i
  })
  if (map.phone === undefined && map.instagram === undefined && map.telegram === undefined) {
    return 'Telefon, Instagram yoki Telegram ustuni topilmadi. Ustun sarlavhasini namunadagidek nomlang.'
  }
  const has = (r: string[]) => [map.phone, map.instagram, map.telegram].some((i) => i !== undefined && (r[i] || '').trim())
  const body = all.slice(1)
  const rows = body.filter(has)
  return { map, rows, skipped: body.length - rows.length }
}

export function LeadImport({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const file = useRef<HTMLInputElement>(null)
  const [name, setName] = useState('')
  const [parsed, setParsed] = useState<Parsed | null>(null)
  const [err, setErr] = useState('')
  const [progress, setProgress] = useState<{ done: number; failed: string[] } | null>(null)
  const [running, setRunning] = useState(false)
  const stop = useRef(false)

  async function pick(f: File | undefined) {
    setErr(''); setParsed(null); setProgress(null)
    if (!f) return
    if (f.size > 2_000_000) { setErr('Fayl 2 MB dan katta. Uni bölib yuklang.'); return }
    setName(f.name)
    const res = analyse(await f.text())
    if (typeof res === 'string') { setErr(res); return }
    if (res.rows.length > 2000) { setErr(`Faylda ${res.rows.length} ta lid bor. Bir martada köpi bilan 2000 ta.`); return }
    setParsed(res)
  }

  async function run() {
    if (!parsed || running) return
    setRunning(true); stop.current = false
    const failed: string[] = []
    const at = (r: string[], f: Field) => (parsed.map[f] !== undefined ? (r[parsed.map[f]!] || '').trim() : '')
    for (let i = 0; i < parsed.rows.length; i++) {
      if (stop.current) break
      const r = parsed.rows[i]
      const amount = Number(at(r, 'amount').replace(/[^\d.,]/g, '').replace(',', '.')) || undefined
      try {
        const res = await fetch('/api/leads', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'create', phone: at(r, 'phone') || undefined, instagram: at(r, 'instagram') || undefined, telegram: at(r, 'telegram') || undefined,
            source: at(r, 'source') || 'Import', message: at(r, 'message') || undefined,
            request: { ...(amount ? { amount } : {}), ...(at(r, 'product') ? { product: at(r, 'product') } : {}) },
          }),
        })
        if (!res.ok) {
          const j = await res.json().catch(() => ({}))
          failed.push(`${i + 2}-qator: ${j?.error || `xato ${res.status}`}`)
        }
      } catch {
        failed.push(`${i + 2}-qator: tarmoq xatosi`)
      }
      setProgress({ done: i + 1, failed: [...failed] })
    }
    setRunning(false)
    onDone()
  }

  const sample = () => downloadCsv('lidlar-namuna.csv', toCsv(
    ['Telefon', 'Instagram', 'Telegram', 'Manba', 'Mahsulot yoki xizmat', 'Summa', 'Xabar'],
    [['+998 90 123 45 67', '', '', 'Qönğiroq', 'Namuna mahsulot', 1500000, 'Narxini söradi'], ['', 'username', '', 'Instagram DM', '', '', 'Katalog söradi']],
  ))

  const finished = progress && !running
  const found = parsed ? (Object.keys(parsed.map) as Field[]) : []

  return (
    <Modal isOpen onClose={running ? () => {} : onClose} contentClassName="w-full max-w-xl bg-white">
      <div className="p-6">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 className="text-2xl font-bold tracking-tight text-slate-900">Lidlarni import qiliş</h2>
            <p className="mt-1 text-[length:calc(15*var(--px))] text-slate-600">Excel’da faylni “CSV” qilib saqlang va şu yerga yuklang.</p>
          </div>
          <button type="button" onClick={onClose} disabled={running} aria-label="Yopiş" className="h-10 w-10 shrink-0 rounded-lg inline-flex items-center justify-center text-slate-500 hover:bg-slate-100 disabled:opacity-40">
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        {!progress && (
          <>
            <input ref={file} type="file" accept=".csv,text/csv,.txt" className="sr-only" onChange={(e) => void pick(e.target.files?.[0])} />
            <button type="button" onClick={() => file.current?.click()}
              className="mt-5 flex w-full items-center gap-3 rounded-lg border border-dashed border-slate-300 px-4 py-5 text-left hover:bg-slate-50 transition-colors">
              <FileUp className="w-6 h-6 shrink-0 text-slate-500" aria-hidden="true" />
              <span className="min-w-0">
                <span className="block truncate text-[length:calc(15*var(--px))] font-bold text-slate-900">{name || 'Fayl tanlaş'}</span>
                <span className="block text-sm text-slate-600">Birinçi qator — ustun nomlari. Telefon, Instagram yoki Telegram’dan kamida bittasi kerak.</span>
              </span>
            </button>
            <button type="button" onClick={sample} className="mt-2 text-sm font-semibold text-slate-700 underline underline-offset-2 hover:text-slate-900">Namuna faylni yuklab oliş</button>
          </>
        )}

        {err && <p role="alert" className="mt-4 text-sm text-rose-700">{err}</p>}

        {parsed && !progress && (
          <div className="mt-5 rounded-lg border border-slate-200 p-4">
            <p className="text-lg font-bold tracking-tight text-slate-900">{parsed.rows.length} ta lid qöşiladi</p>
            <p className="mt-1 text-sm text-slate-600">Tanilgan ustunlar: {found.map((f) => LABEL[f]).join(', ')}.</p>
            {parsed.skipped > 0 && <p className="mt-1 text-sm text-slate-600">{parsed.skipped} ta qatorda kontakt yöq — ular ötkazib yuboriladi.</p>}
            <p className="mt-1 text-sm text-slate-600">Bazada şu kontakt bilan faol lid bölsa, yangi karta oçilmaydi.</p>
          </div>
        )}

        {progress && (
          <div className="mt-5" role="status" aria-live="polite">
            <p className="text-lg font-bold tracking-tight text-slate-900 tabular-nums">
              {finished ? `Tayyor: ${progress.done - progress.failed.length} ta lid qöşildi` : `${progress.done} / ${parsed?.rows.length ?? 0}`}
            </p>
            <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-slate-100">
              <div className="h-full origin-left rounded-full bg-[#373435] transition-transform duration-200" style={{ transform: `scaleX(${parsed ? progress.done / parsed.rows.length : 0})` }} />
            </div>
            {progress.failed.length > 0 && (
              <div className="mt-3">
                <p className="text-sm font-bold text-rose-700">{progress.failed.length} ta qator qöşilmadi:</p>
                <ul className="mt-1 max-h-32 overflow-y-auto text-sm text-slate-700">
                  {progress.failed.slice(0, 50).map((f) => <li key={f}>{f}</li>)}
                </ul>
              </div>
            )}
          </div>
        )}

        <div className="mt-6 flex justify-end gap-2">
          {running
            ? <button type="button" onClick={() => { stop.current = true }} className="h-11 px-4 rounded-lg border border-slate-200 text-[length:calc(15*var(--px))] font-semibold text-slate-800 hover:bg-slate-50">Töxtatiş</button>
            : <button type="button" onClick={onClose} className="h-11 px-4 rounded-lg border border-slate-200 text-[length:calc(15*var(--px))] font-semibold text-slate-800 hover:bg-slate-50">{finished ? 'Yopiş' : 'Bekor qiliş'}</button>}
          {!progress && (
            <button type="button" onClick={() => void run()} disabled={!parsed}
              className="h-11 px-5 rounded-lg bg-[#373435] text-[length:calc(15*var(--px))] font-bold text-white hover:bg-[#4a4748] disabled:opacity-40 transition-colors">
              Import qiliş
            </button>
          )}
        </div>
      </div>
    </Modal>
  )
}
