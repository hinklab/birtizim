'use client'

import { useState } from 'react'
import { LogOut } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { clearUnlocked } from '@/lib/auth/pinSession'

/** Bosh ekrandagi "Çiqiş" tugmasi — yon paneldagi chiqish bilan bir xil tartib */
export function HubLogout() {
  const [busy, setBusy] = useState(false)
  async function logout() {
    if (busy) return
    setBusy(true)
    clearUnlocked()
    try { await fetch('/api/auth/logout', { method: 'POST' }) } catch { /* tarmoq xatosi — baribir davom etamiz */ }
    try { await createClient().auth.signOut({ scope: 'local' }) } catch { /* ignore */ }
    window.location.href = '/login'
  }
  return (
    <button
      type="button"
      onClick={logout}
      disabled={busy}
      title="Çiqiş"
      aria-label="Tizimdan çiqiş"
      className="p-2.5 rounded-md text-[#8A8887] hover:text-[#373435] hover:bg-[#F5F5F4] transition-colors flex-shrink-0 disabled:opacity-50"
    >
      <LogOut className="w-4 h-4" aria-hidden="true" />
    </button>
  )
}
