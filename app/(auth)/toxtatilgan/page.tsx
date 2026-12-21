'use client'

// Kompaniya to'xtatilgan (bosh admin, /kompaniyalar → Boshqarish): middleware kirgan xodimni shu yerga yo'naltiradi.
// Ma'lumotlar o'chmagan — kompaniya qayta yoqilganda hammasi joyida bo'ladi.

import { useState } from 'react'
import { Loader2, LogOut } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { clearUnlocked } from '@/lib/auth/pinSession'

export default function PausedPage() {
  const [busy, setBusy] = useState(false)
  async function logout() {
    if (busy) return
    setBusy(true)
    clearUnlocked()
    try { await fetch('/api/auth/logout', { method: 'POST' }) } catch { /* baribir davom etamiz */ }
    try { await createClient().auth.signOut({ scope: 'local' }) } catch { /* ignore */ }
    window.location.href = '/login'
  }
  return (
    <main className="flex min-h-screen items-center justify-center bg-white px-6 text-[#373435]">
      <div className="max-w-md">
        <h1 className="text-3xl font-bold tracking-tight">Tizim vaqtinça töxtatilgan</h1>
        <p className="mt-3 text-[length:calc(15*var(--px))] text-[#6B6968]">
          Kompaniyangiz tizimi hozir yopiq. Ma'lumotlaringiz saqlanadi. Savol bölsa, kompaniya rahbariga murojaat qiling.
        </p>
        <button type="button" onClick={logout} disabled={busy}
          className="mt-8 inline-flex h-12 items-center gap-2 rounded-lg bg-[#373435] px-6 text-[length:calc(15*var(--px))] font-bold text-white hover:bg-[#4a4748] disabled:opacity-60 outline-none focus-visible:ring-2 focus-visible:ring-[#373435] focus-visible:ring-offset-2">
          {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <LogOut className="h-4 w-4" aria-hidden="true" />}
          Çiqiş
        </button>
      </div>
    </main>
  )
}
