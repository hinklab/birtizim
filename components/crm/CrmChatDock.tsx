'use client'

// Yozişmalar — o'ng pastdagi chat tugmasi (2026-12-12; oldin chap menyuda alohida sahifa edi).
// Tugma saytning hamma sahifasida turadi: javob kutayotgan suhbatlar soni bilan. Bosilsa — o'ngdan yon panel
// (harakati lid oynasidagi suhbat bilan bir xil): suhbatlar qatori → suhbat ichida yozişma (Instagram, Telegram), qöng‘iroq.
// Kimga: admin, menejer (faqat o'ziga biriktirilganlar), call center rahbari (hammasi, kim yozişayotgani bilan).

import { useCallback, useEffect, useRef, useState } from 'react'
import dynamic from 'next/dynamic'
import { usePathname } from 'next/navigation'
import { MessagesSquare } from 'lucide-react'
import { CHAT_OPEN_EVENT, SAVE_KEY } from '@/lib/crm/chatDock'
import { createClient } from '@/lib/supabase/client'
import { useChatSignal } from '@/lib/crm/chatLive'

// Panel kodi (Yozişmalar, lidlar, chat — yuzlab KB) faqat kerak bölganda yuklanadi: tugma ustiga kelinganda
// oldindan, bosilganda — oçiladi. Avval bu kod har sahifa bilan birga yuklanardi (2026-12-14, tezlik 1-bosqiç)
const loadDrawer = () => import('@/components/crm/CrmChatDrawer')
const ChatDrawer = dynamic(loadDrawer, { ssr: false })
const warmDrawer = () => { void loadDrawer().catch(() => {}) }

// Bu sahifalarda tugma ko'rinmaydi: Yozişmalar sahifasining o'zi va dizayn sahifalari (o'ng pastda o'z chati bor)
const HIDE = [/^\/leads\/yozishmalar/, /^\/design\//, /^\/orders\/[^/]+\/design/]

export function CrmChatDock() {
  const pathname = usePathname() || ''
  const [open, setOpen] = useState(false)
  const [waiting, setWaiting] = useState<number | null>(null)
  const [denied, setDenied] = useState(false)
  // Bildirişnomadan ochilganda panel qayta quriladi (saqlangan holatdan kerakli suhbatni ochadi)
  const [nonce, setNonce] = useState(0)

  const load = useCallback(async () => {
    try {
      const r = await fetch('/api/crm/chats', { cache: 'no-store' })
      if (r.status === 403) { setDenied(true); return }
      if (r.ok) setWaiting((await r.json()).waiting ?? 0)
    } catch { /* son körinmaydi */ }
  }, [])
  // Telegram/Instagram xabari signali (lidsiz suhbatlar ham) — son darhol yangilanadi
  const kickRef = useRef<(() => void) | null>(null)
  useChatSignal(() => kickRef.current?.())
  useEffect(() => {
    void load()
    // Son qaçon yangilanadi (2026-12-14, tezlik 1-bosqiç — avval har 30 soniyada so'ralardi, kun bo'yi har oçiq oynada):
    //  • lidlarda özgariş bölganda (Realtime) va yangi bildirişnoma kelganda — darhol, lekin 5 soniyada ko'pi bilan bir marta;
    //  • oynaga qaytilganda; zaxira — har 2 daqiqada (lidsiz Telegram suhbatlari uçun)
    let last = Date.now(), timer: number | null = null, dirty = false
    const kick = () => {
      if (document.visibilityState !== 'visible') { dirty = true; return }
      if (timer) return
      timer = window.setTimeout(() => { timer = null; last = Date.now(); dirty = false; void load() }, Math.max(600, 5000 - (Date.now() - last)))
    }
    const onBack = () => { if (document.visibilityState === 'visible' && (dirty || Date.now() - last > 30_000)) kick() }
    const i = window.setInterval(() => { if (document.visibilityState === 'visible' && Date.now() - last >= 110_000) kick() }, 120_000)
    const supabase = createClient()
    const ch = supabase.channel('crm_chat_dock')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'leads' }, kick)
      .subscribe()
    window.addEventListener('focus', onBack)
    document.addEventListener('visibilitychange', onBack)
    window.addEventListener('pf-notify', kick)
    kickRef.current = kick
    return () => {
      kickRef.current = null
      window.clearInterval(i)
      if (timer) window.clearTimeout(timer)
      void supabase.removeChannel(ch)
      window.removeEventListener('focus', onBack)
      document.removeEventListener('visibilitychange', onBack)
      window.removeEventListener('pf-notify', kick)
    }
  }, [load])

  // «Lid / mijoz yozdi» bildirişnomasi bosildi — lid kartasi emas, shu suhbatning o'zi ochiladi
  const hidden = denied || HIDE.some((r) => r.test(pathname))
  useEffect(() => {
    if (hidden) return
    const onOpen = (e: Event) => {
      const d = (e as CustomEvent).detail as { leadId?: string; tgId?: number; handled?: boolean } | undefined
      if (!d || (!d.leadId && !d.tgId)) return
      d.handled = true
      try {
        const cur = JSON.parse(sessionStorage.getItem(SAVE_KEY) || '{}')
        sessionStorage.setItem(SAVE_KEY, JSON.stringify({
          ...cur, q: '', onlyWaiting: false, manager: '', channel: '',
          ...(d.leadId ? { section: 'leads', openId: d.leadId, tgId: null } : { section: 'clients', tgId: d.tgId, openId: null }),
        }))
      } catch { /* saqlanmasa — panel ro'yxat bilan ochiladi */ }
      setNonce((n) => n + 1)
      setOpen(true)
    }
    window.addEventListener(CHAT_OPEN_EVENT, onOpen)
    return () => window.removeEventListener(CHAT_OPEN_EVENT, onOpen)
  }, [hidden])

  if (hidden) return null
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} onPointerEnter={warmDrawer} onPointerDown={warmDrawer} onFocus={warmDrawer} aria-haspopup="dialog"
        aria-label={waiting ? `Yozişmalar: ${waiting} ta suhbat javob kutyapti` : 'Yozişmalar'} title="Yozişmalar"
        className="crm-chat-dock fixed bottom-[max(1.25rem,env(safe-area-inset-bottom))] right-5 z-40 h-14 w-14 rounded-2xl bg-[#373435] text-white shadow-lg shadow-black/20 inline-flex items-center justify-center transition-transform duration-200 hover:scale-105 hover:bg-[#2b2829] active:scale-95 print:hidden">
        <MessagesSquare className="w-6 h-6" aria-hidden="true" />
        {waiting ? (
          <span className="absolute -top-1.5 -right-1.5 min-w-[calc(22*var(--px))] h-[calc(22*var(--px))] px-1.5 rounded-full bg-rose-600 text-xs font-bold tabular-nums inline-flex items-center justify-center ring-2 ring-white">
            {waiting > 99 ? '99+' : waiting}
          </span>
        ) : null}
      </button>
      {open && <ChatDrawer nonce={nonce} onClose={() => { setOpen(false); void load() }} />}
    </>
  )
}
