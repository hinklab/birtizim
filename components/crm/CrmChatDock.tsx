'use client'

// Yozişmalar — o'ng pastdagi chat tugmasi (2026-12-12; oldin chap menyuda alohida sahifa edi).
// Tugma saytning hamma sahifasida turadi: javob kutayotgan suhbatlar soni bilan. Bosilsa — o'ngdan yon panel
// (harakati lid oynasidagi suhbat bilan bir xil): suhbatlar qatori → suhbat ichida yozişma (Instagram, Telegram), qöng‘iroq.
// Kimga: admin, menejer (faqat o'ziga biriktirilganlar), call center rahbari (hammasi, kim yozişayotgani bilan).

import { useCallback, useEffect, useState } from 'react'
import { usePathname } from 'next/navigation'
import { m } from 'motion/react'
import { MessagesSquare } from 'lucide-react'
import { Modal } from '@/components/ui/modal'
import { MotionProvider } from '@/components/motion/MotionProvider'
import { ENTER_T, EXIT_T, useSplitClose } from '@/components/crm/SplitWindow'
import { Inbox } from '@/components/crm/Inbox'

// Bu sahifalarda tugma ko'rinmaydi: Yozişmalar sahifasining o'zi va dizayn sahifalari (o'ng pastda o'z chati bor)
const HIDE = [/^\/leads\/yozishmalar/, /^\/design\//, /^\/orders\/[^/]+\/design/]

export function CrmChatDock() {
  const pathname = usePathname() || ''
  const [open, setOpen] = useState(false)
  const [waiting, setWaiting] = useState<number | null>(null)
  const [denied, setDenied] = useState(false)

  const load = useCallback(async () => {
    try {
      const r = await fetch('/api/crm/chats', { cache: 'no-store' })
      if (r.status === 403) { setDenied(true); return }
      if (r.ok) setWaiting((await r.json()).waiting ?? 0)
    } catch { /* son körinmaydi */ }
  }, [])
  useEffect(() => {
    void load()
    const i = window.setInterval(() => { if (document.visibilityState === 'visible') void load() }, 60_000)
    return () => window.clearInterval(i)
  }, [load])

  if (denied || HIDE.some((r) => r.test(pathname))) return null
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} aria-haspopup="dialog"
        aria-label={waiting ? `Yozişmalar: ${waiting} ta suhbat javob kutyapti` : 'Yozişmalar'} title="Yozişmalar"
        className="crm-chat-dock fixed bottom-5 right-5 z-40 h-14 w-14 rounded-2xl bg-[#373435] text-white shadow-lg shadow-black/20 inline-flex items-center justify-center transition-transform duration-200 hover:scale-105 hover:bg-[#2b2829] active:scale-95 print:hidden">
        <MessagesSquare className="w-6 h-6" aria-hidden="true" />
        {waiting ? (
          <span className="absolute -top-1.5 -right-1.5 min-w-[22px] h-[22px] px-1.5 rounded-full bg-rose-600 text-xs font-bold tabular-nums inline-flex items-center justify-center ring-2 ring-white">
            {waiting > 99 ? '99+' : waiting}
          </span>
        ) : null}
      </button>
      {open && <ChatDrawer onClose={() => { setOpen(false); void load() }} />}
    </>
  )
}

function ChatDrawer({ onClose }: { onClose: () => void }) {
  const { closing, close } = useSplitClose(onClose)
  return (
    <MotionProvider>
      <Modal isOpen onClose={close}
        contentClassName="fixed inset-y-0 right-0 w-[min(100vw,max(30rem,34vw))] max-w-none max-h-none h-full rounded-none shadow-none bg-transparent overflow-visible !animate-none">
        <m.div className="h-full bg-white border-l border-slate-200"
          initial={{ x: '100%' }} animate={{ x: closing ? '100%' : '0%' }} transition={closing ? EXIT_T : ENTER_T}>
          <Inbox dock onClose={close} />
        </m.div>
      </Modal>
    </MotionProvider>
  )
}
