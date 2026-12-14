'use client'

// Chat tugmasining yon paneli. Alohida faylda: CrmChatDock uni faqat tugma bosilganda yuklaydi (next/dynamic) —
// aks holda Yozişmalar, lidlar taxtasi va chat kodi saytning HAR sahifasiga qöşilib yuklanardi (2026-12-14).

import { m } from 'motion/react'
import { Modal } from '@/components/ui/modal'
import { MotionProvider } from '@/components/motion/MotionProvider'
import { ENTER_T, EXIT_T, useSplitClose } from '@/components/crm/SplitWindow'
import { Inbox } from '@/components/crm/Inbox'

export default function CrmChatDrawer({ nonce, onClose }: { nonce: number; onClose: () => void }) {
  const { closing, close } = useSplitClose(onClose)
  return (
    <MotionProvider>
      <Modal isOpen onClose={close}
        contentClassName="fixed inset-y-0 right-0 w-[min(100vw,max(30rem,34vw))] max-w-none max-h-none h-full rounded-none shadow-none bg-transparent overflow-visible !animate-none">
        <m.div className="h-full bg-white border-l border-slate-200"
          initial={{ x: '100%' }} animate={{ x: closing ? '100%' : '0%' }} transition={closing ? EXIT_T : ENTER_T}>
          <Inbox key={nonce} dock onClose={close} />
        </m.div>
      </Modal>
    </MotionProvider>
  )
}
