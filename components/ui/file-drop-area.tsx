'use client'

import { cn } from '@/lib/utils'
import { useFileDrop } from '@/lib/hooks/useFileDrop'

/**
 * Fayl sudrab tashlanadigan maydon (bosilganda odatdagidek fayl tanlash ham ishlaydi — onClick'ni o'zingiz bering).
 *   <FileDropArea accept=".jpg,.png" multiple={false} onFiles={(fs) => …} className="…">…</FileDropArea>
 */
export function FileDropArea({
  onFiles,
  accept,
  multiple = true,
  disabled,
  className,
  activeClassName = 'border-blue-500 bg-blue-50 ring-2 ring-blue-200',
  onClick,
  children,
}: {
  onFiles: (files: File[]) => void
  accept?: string
  multiple?: boolean
  disabled?: boolean
  className?: string
  activeClassName?: string
  onClick?: () => void
  children: React.ReactNode
}) {
  const { dragging, dropProps } = useFileDrop(onFiles, { accept, multiple, disabled })
  return (
    <div {...dropProps} onClick={onClick} data-dragging={dragging || undefined} className={cn(className, dragging && activeClassName)}>
      {children}
    </div>
  )
}
