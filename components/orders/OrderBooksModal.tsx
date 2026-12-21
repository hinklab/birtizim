'use client'

import React from 'react'
import { Modal } from '@/components/ui/modal'
import { BookOpen, X, Layers, Copy } from 'lucide-react'
import { Order } from '@/lib/types'
import { formatOrderLabelText, formatClientLabel } from '@/lib/orders/displayNumber'

interface OrderBooksModalProps {
  isOpen: boolean
  onClose: () => void
  order: Order | null
}

export function OrderBooksModal({ isOpen, onClose, order }: OrderBooksModalProps) {
  if (!order) return null

  const items = order.order_items || []
  const totalCount = items.length > 0
    ? items.reduce((sum, item) => sum + (Number(item.quantity) || 1), 0)
    : (order.quantity || 1)

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      contentClassName="max-w-xl w-full max-h-[88dvh] flex flex-col bg-white border border-gray-200 p-0 overflow-hidden rounded-2xl shadow-2xl"
    >
      {/* Header */}
      <div className="flex items-center justify-between px-6 sm:px-7 py-6 border-b border-gray-100 bg-gray-50/70 shrink-0">
        <div className="flex items-center gap-3.5 min-w-0">
          <div className="w-11 h-11 rounded-xl bg-indigo-100 flex items-center justify-center text-indigo-600 shrink-0 shadow-xs">
            <BookOpen className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h3 className="font-semibold text-base text-gray-900 truncate">
                Kitoblar röyxati
              </h3>
              <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-indigo-50 text-indigo-600 border border-indigo-200">
                {items.length} xil
              </span>
            </div>
            <p className="text-xs text-gray-500 truncate mt-1">
              <span className="font-medium text-gray-700">{formatOrderLabelText(order)}</span>
              {' · '}
              <span>{formatClientLabel(order.client, order.hashtags?.[0] || '—')}</span>
            </p>
          </div>
        </div>
        <button
          onClick={onClose}
          type="button"
          className="p-2 rounded-xl text-gray-400 hover:text-gray-600 hover:bg-gray-100 transition-colors shrink-0"
          title="Yopiş"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* Book list */}
      <div className="p-6 flex-1 min-h-[calc(420*var(--px))] max-h-[72dvh] overflow-y-auto space-y-3">
        {items.length === 0 ? (
          <div className="text-center py-8 text-gray-400 text-sm">
            Kitoblar röyxati topilmadi
          </div>
        ) : (
          items.map((item, idx) => (
            <div
              key={item.id || idx}
              className="flex items-center justify-between p-3.5 rounded-xl bg-gray-50/80 border border-gray-100 hover:border-indigo-200 transition-all hover:shadow-xs group"
            >
              <div className="flex items-start gap-3 min-w-0 mr-3">
                <span className="flex items-center justify-center w-6 h-6 rounded-lg bg-white text-xs font-bold text-gray-600 border border-gray-200 shrink-0 mt-0.5 group-hover:border-indigo-300 group-hover:text-indigo-600 transition-colors">
                  {idx + 1}
                </span>
                <div className="min-w-0">
                  <span className="text-sm font-semibold text-gray-800 break-words leading-snug">
                    {item.name}
                  </span>
                  {item.notes && (
                    <p className="text-xs text-gray-400 mt-0.5">
                      {item.notes}
                    </p>
                  )}
                </div>
              </div>
              <div className="shrink-0 flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-50 border border-indigo-100 text-indigo-700 font-bold text-xs shadow-2xs whitespace-nowrap">
                <Copy className="w-3 h-3 text-indigo-500 opacity-70" />
                <span>{item.quantity} ta</span>
              </div>
            </div>
          ))
        )}
      </div>

      {/* Footer */}
      <div className="flex items-center justify-between px-6 py-4 border-t border-gray-100 bg-gray-50/60 shrink-0">
        <div className="flex items-center gap-4 text-xs text-gray-600">
          <div className="flex items-center gap-1.5">
            <Layers className="w-4 h-4 text-gray-400" />
            <span>Turlar: <strong className="text-gray-900 font-semibold">{items.length} xil</strong></span>
          </div>
          <div className="flex items-center gap-1.5">
            <BookOpen className="w-4 h-4 text-indigo-500" />
            <span>Jami nusxa: <strong className="text-indigo-600 font-bold text-sm">{totalCount} ta</strong></span>
          </div>
        </div>

        <button
          onClick={onClose}
          type="button"
          className="px-4 py-2 rounded-xl bg-gray-100 hover:bg-gray-200 text-gray-700 text-xs font-semibold transition-colors"
        >
          Yopiş
        </button>
      </div>
    </Modal>
  )
}
