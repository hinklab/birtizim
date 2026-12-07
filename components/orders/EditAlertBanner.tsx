'use client'

// Dizayn kartasi tepasida: buyurtma dizayn bosqichida tahrirlangan — nima o'zgargani, kim va qachon.
// Dizayner "Ko'rdim" bosguncha turadi (Kanban kartasida ham "Tahrirlandi" belgisi).

import { useEffect, useState } from 'react'
import { AlertTriangle, Check, Loader2 } from 'lucide-react'

type EditAlert = { at: string; by: string | null; changes: string[] }

const when = (iso: string) => {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Tashkent', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false })
    .formatToParts(new Date(iso)).map((x) => [x.type, x.value]))
  return `${p.day}.${p.month} ${p.hour}:${p.minute}`
}

export function EditAlertBanner({ orderId, canAck }: { orderId: string; canAck: boolean }) {
  const [edits, setEdits] = useState<EditAlert[]>([])
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    let off = false
    fetch(`/api/orders/${orderId}/edits`, { cache: 'no-store' })
      .then((r) => r.json())
      .then((j) => { if (!off) setEdits(j.edits || []) })
      .catch(() => {})
    return () => { off = true }
  }, [orderId])

  if (!edits.length) return null
  const changes = Array.from(new Set(edits.flatMap((e) => e.changes)))
  const last = edits[edits.length - 1]

  async function ack() {
    setBusy(true)
    try {
      const r = await fetch(`/api/orders/${orderId}/edits`, { method: 'POST' })
      if (r.ok) {
        setEdits([])
        window.dispatchEvent(new Event('pf-board-refresh'))
      }
    } finally {
      setBusy(false)
    }
  }

  return (
    <div role="alert" className="rounded-2xl border border-amber-300 bg-amber-50 px-5 py-4 flex items-start gap-3">
      <AlertTriangle className="w-5 h-5 mt-0.5 shrink-0 text-amber-600" aria-hidden="true" />
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold text-amber-900">
          Buyurtma tahrirlandi — {last.by || 'menejer'}, {when(last.at)}{edits.length > 1 ? ` (${edits.length} marta)` : ''}
        </p>
        <ul className="mt-1.5 space-y-0.5 text-sm text-amber-900/90 list-disc pl-5">
          {changes.map((c) => <li key={c}>{c}</li>)}
        </ul>
      </div>
      {canAck && (
        <button type="button" onClick={ack} disabled={busy}
          className="shrink-0 h-9 px-3.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-sm font-medium inline-flex items-center gap-1.5 outline-none focus-visible:ring-2 focus-visible:ring-amber-300 disabled:opacity-60">
          {busy ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" /> : <Check className="w-4 h-4" aria-hidden="true" />} Kördim
        </button>
      )}
    </div>
  )
}
