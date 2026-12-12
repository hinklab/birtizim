'use client'

import { useState, useEffect } from 'react'
import {
  X,
  Package,
  User,
  Phone,
  Send,
  Calendar,
  CreditCard,
  FileText,
  Clock,
  CheckCircle2,
  XCircle,
  Copy,
  Check,
  ExternalLink,
  BookOpen,
  MapPin,
  AlertTriangle,
  Loader2,
  Tag,
  Paperclip
} from 'lucide-react'
import { Modal } from '@/components/ui/modal'
import { formatCurrency, formatDate } from '@/lib/utils/format'
import { formatOrderLabelText, formatClientLabel, cleanOrderDescription } from '@/lib/orders/displayNumber'
import DesignFilesSection from '@/components/DesignFilesSection'
import ArchivePrintFiles from '@/components/archive/ArchivePrintFiles'
import { createClient } from '@/lib/supabase/client'
import { cn } from '@/lib/utils'

export interface ArchiveOrder {
  id: string
  order_number: string
  quantity?: number
  order_items?: Array<{ id?: string; name: string; quantity: number }>
  telegram_card_no?: string | null
  created_at: string
  order_name?: string
  hashtags?: string[]
  description: string
  total_amount: number
  prepayment_amount?: number
  prepayment_paid?: boolean
  remaining_amount?: number
  remaining_paid?: boolean
  payment_method?: string
  deadline?: string
  is_urgent?: boolean
  delivery_type?: string
  delivery_address?: string
  delivery_cost?: number
  tracking_code?: string
  internal_notes?: string
  updated_at: string
  status: string
  stage?: string
  client?: {
    client_code?: string
    company_name?: string
    first_name?: string
    last_name?: string
    name?: string
    phone_primary?: string
    phone_secondary?: string
    telegram_username?: string
    address?: string
  }
  manager?: { full_name?: string }
  designer?: { full_name?: string }
}

interface ArchiveOrderDetailModalProps {
  order: ArchiveOrder | null
  isOpen: boolean
  onClose: () => void
}

export function ArchiveOrderDetailModal({
  order,
  isOpen,
  onClose
}: ArchiveOrderDetailModalProps) {
  const [activeTab, setActiveTab] = useState<'details' | 'files'>('details')
  const [copied, setCopied] = useState(false)
  useEffect(() => {
    if (!order || !isOpen) return
    setActiveTab('details')
    setCopied(false)
  }, [order, isOpen])

  if (!order || !isOpen) return null

  const isCancelled = order.status === 'cancelled'
  const clientName = formatClientLabel(order.client, order.hashtags?.[0] || '—')
  const orderTitle = formatOrderLabelText(order)
  const hasMultipleBooks = Boolean(order.order_items && order.order_items.length > 1)

  const copyTracking = () => {
    const code = order.tracking_code || order.order_number
    navigator.clipboard.writeText(code)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      contentClassName="bg-white rounded-2xl w-full max-w-3xl shadow-2xl border border-gray-100 flex flex-col max-h-[92dvh] overflow-hidden"
    >
      {/* Modal Header */}
      <div className="p-5 border-b border-gray-100 flex items-start justify-between gap-4 bg-gray-50/70 shrink-0">
        <div className="min-w-0 space-y-1">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="font-bold text-lg text-gray-900 tracking-tight">
              {orderTitle}
            </span>
            {order.order_name && (
              <span className="text-base text-gray-700 font-semibold truncate">
                — {order.order_name}
              </span>
            )}
            {isCancelled ? (
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-red-100 text-red-700 border border-red-200">
                <XCircle className="w-3.5 h-3.5" /> Bekor qilingan
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-100 text-emerald-700 border border-emerald-200">
                <CheckCircle2 className="w-3.5 h-3.5" /> Yetkazilgan / Arxivda
              </span>
            )}
            {order.is_urgent && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold bg-amber-100 text-amber-800 border border-amber-300">
                <AlertTriangle className="w-3.5 h-3.5 text-amber-600" /> Şoşilinç
              </span>
            )}
          </div>
          <div className="flex items-center gap-2 text-xs text-gray-500 flex-wrap">
            <span>ID: <code className="font-mono font-medium text-gray-700">{order.order_number}</code></span>
            {order.tracking_code && (
              <>
                <span>•</span>
                <button
                  type="button"
                  onClick={copyTracking}
                  className="inline-flex items-center gap-1 text-blue-600 hover:text-blue-800 font-medium cursor-pointer"
                  title="Tracking kodini nusxalaş"
                >
                  <Tag className="w-3 h-3" />
                  <span>#{order.tracking_code}</span>
                  {copied ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3" />}
                </button>
              </>
            )}
          </div>
        </div>

        <button
          onClick={onClose}
          className="p-1.5 hover:bg-gray-200/80 rounded-xl text-gray-400 hover:text-gray-700 transition-colors shrink-0"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* Tabs navigation */}
      <div className="px-5 pt-3 border-b border-gray-100 flex items-center gap-2 bg-white shrink-0">
        <button
          type="button"
          onClick={() => setActiveTab('details')}
          className={cn(
            "flex items-center gap-2 px-3.5 py-2 text-xs font-semibold border-b-2 transition-all cursor-pointer",
            activeTab === 'details'
              ? "border-blue-600 text-blue-600"
              : "border-transparent text-gray-500 hover:text-gray-900"
          )}
        >
          <Package className="w-4 h-4" />
          <span>Tafsilotlar va Parametrlar</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('files')}
          className={cn(
            "flex items-center gap-2 px-3.5 py-2 text-xs font-semibold border-b-2 transition-all cursor-pointer",
            activeTab === 'files'
              ? "border-blue-600 text-blue-600"
              : "border-transparent text-gray-500 hover:text-gray-900"
          )}
        >
          <Paperclip className="w-4 h-4" />
          <span>Fayllar</span>
        </button>
      </div>

      {/* Modal Body */}
      <div className="p-5 overflow-y-auto space-y-5 flex-1 text-xs">
        {activeTab === 'details' ? (
          <>
            {/* Quick Metrics Strip */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="p-3 bg-blue-50/70 border border-blue-100 rounded-xl space-y-1">
                <span className="text-2xs font-medium text-blue-700 flex items-center gap-1">
                  <CreditCard className="w-3.5 h-3.5" /> Jami Summa
                </span>
                <p className="text-sm font-bold text-gray-900">
                  {formatCurrency(order.total_amount || 0)}
                </p>
                <p className="text-2xs text-gray-600">
                  {order.remaining_paid
                    ? "✓ Töliq tölangan"
                    : order.prepayment_paid && order.remaining_amount
                    ? `Qarz: ${formatCurrency(order.remaining_amount)}`
                    : "Tölanmagan"}
                </p>
              </div>

              <div className="p-3 bg-purple-50/70 border border-purple-100 rounded-xl space-y-1">
                <span className="text-2xs font-medium text-purple-700 flex items-center gap-1">
                  <BookOpen className="w-3.5 h-3.5" /> Miqdor
                </span>
                <p className="text-sm font-bold text-gray-900">
                  {order.quantity ? `${order.quantity} ta` : '—'}
                </p>
                <p className="text-2xs text-gray-600">
                  {order.order_items && order.order_items.length > 1
                    ? `${order.order_items.length} xil kitob`
                    : '1 xil mahsulot'}
                </p>
              </div>

              <div className="p-3 bg-emerald-50/70 border border-emerald-100 rounded-xl space-y-1">
                <span className="text-2xs font-medium text-emerald-700 flex items-center gap-1">
                  <Calendar className="w-3.5 h-3.5" /> Qabul qilingan
                </span>
                <p className="text-sm font-bold text-gray-900">
                  {formatDate(order.created_at)}
                </p>
                <p className="text-2xs text-gray-600">
                  {new Date(order.created_at).toLocaleTimeString('uz-UZ', { hour: '2-digit', minute: '2-digit' })}
                </p>
              </div>

              <div className="p-3 bg-slate-50 border border-slate-200/80 rounded-xl space-y-1">
                <span className="text-2xs font-medium text-slate-700 flex items-center gap-1">
                  <Clock className="w-3.5 h-3.5" /> Yakunlangan
                </span>
                <p className="text-sm font-bold text-gray-900">
                  {formatDate(order.updated_at)}
                </p>
                <p className="text-2xs text-gray-600">
                  {new Date(order.updated_at).toLocaleTimeString('uz-UZ', { hour: '2-digit', minute: '2-digit' })}
                </p>
              </div>
            </div>

            {/* Client Info Card */}
            <div className="p-4 bg-gray-50/80 border border-gray-200/80 rounded-xl space-y-2.5">
              <div className="flex items-center justify-between border-b border-gray-200/60 pb-2">
                <span className="font-semibold text-gray-900 flex items-center gap-1.5 text-xs">
                  <User className="w-4 h-4 text-blue-600" /> Mijoz ma&apos;lumotlari
                </span>
                <span className="font-medium text-blue-700 bg-blue-100/70 px-2 py-0.5 rounded text-2xs">
                  {order.client?.client_code || order.hashtags?.[0] || '—'}
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div>
                  <span className="text-gray-500">Ism / Kompaniya:</span>
                  <p className="font-medium text-gray-900 mt-0.5">{clientName}</p>
                </div>
                {order.client?.phone_primary && (
                  <div>
                    <span className="text-gray-500">Telefon:</span>
                    <p className="mt-0.5">
                      <a
                        href={`tel:${order.client.phone_primary}`}
                        className="font-medium text-blue-600 hover:underline flex items-center gap-1"
                      >
                        <Phone className="w-3 h-3 text-gray-400" />
                        <span>{order.client.phone_primary}</span>
                      </a>
                    </p>
                  </div>
                )}
                {order.client?.telegram_username && (
                  <div>
                    <span className="text-gray-500">Telegram:</span>
                    <p className="mt-0.5">
                      <a
                        href={`https://t.me/${order.client.telegram_username.replace(/^@/, '')}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="font-medium text-blue-600 hover:underline flex items-center gap-1"
                      >
                        <Send className="w-3 h-3 text-blue-500" />
                        <span>@{order.client.telegram_username.replace(/^@/, '')}</span>
                        <ExternalLink className="w-2.5 h-2.5 text-gray-400" />
                      </a>
                    </p>
                  </div>
                )}
                {(order.delivery_address || order.client?.address) && (
                  <div>
                    <span className="text-gray-500">Manzil:</span>
                    <p className="font-medium text-gray-900 mt-0.5 flex items-start gap-1">
                      <MapPin className="w-3 h-3 text-gray-400 shrink-0 mt-0.5" />
                      <span>{order.delivery_address || order.client?.address}</span>
                    </p>
                  </div>
                )}
              </div>
            </div>

            {/* Multiple Books or Single Product Breakdown */}
            {hasMultipleBooks && order.order_items && (
              <div className="border border-indigo-100 rounded-xl overflow-hidden bg-indigo-50/20">
                <div className="p-3 bg-indigo-50/60 border-b border-indigo-100 flex items-center justify-between">
                  <span className="font-semibold text-indigo-950 flex items-center gap-1.5 text-xs">
                    <BookOpen className="w-4 h-4 text-indigo-600" />
                    Kitoblar röyxati ({order.order_items.length} xil)
                  </span>
                  <span className="text-2xs font-bold text-indigo-700 bg-indigo-100 px-2 py-0.5 rounded-full">
                    Jami: {order.quantity || order.order_items.reduce((s, it) => s + (it.quantity || 1), 0)} ta nusxa
                  </span>
                </div>
                <div className="divide-y divide-indigo-100/60">
                  {order.order_items.map((it, idx) => (
                    <div key={it.id || idx} className="p-3 flex items-center justify-between hover:bg-white/80 transition-colors">
                      <div className="flex items-center gap-2">
                        <span className="w-5 h-5 rounded-full bg-indigo-100 text-indigo-700 font-bold flex items-center justify-center text-2xs">
                          {idx + 1}
                        </span>
                        <span className="font-medium text-gray-900 text-xs">{it.name}</span>
                      </div>
                      <span className="font-bold text-indigo-700 text-xs bg-indigo-50 px-2 py-0.5 rounded border border-indigo-200">
                        {it.quantity} ta
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Description / Parameters */}
            <div className="p-4 bg-gray-50/80 border border-gray-200/80 rounded-xl space-y-2">
              <span className="font-semibold text-gray-900 flex items-center gap-1.5 text-xs">
                <FileText className="w-4 h-4 text-gray-600" /> Parametrlar va qöşimça izoh
              </span>
              <div className="p-3 bg-white rounded-lg border border-gray-200/60 text-gray-800 whitespace-pre-wrap leading-relaxed text-xs">
                {order.description ? cleanOrderDescription(order.description) : "Izoh mavjud emas"}
              </div>
              {order.internal_notes && (
                <div className="pt-2 text-xs text-amber-900 bg-amber-50 p-2.5 rounded-lg border border-amber-200/60">
                  <span className="font-semibold">Içki eslatma: </span>
                  <span>{order.internal_notes}</span>
                </div>
              )}
            </div>

            {/* Financial Details */}
            <div className="p-4 bg-gray-50/80 border border-gray-200/80 rounded-xl space-y-2">
              <span className="font-semibold text-gray-900 flex items-center gap-1.5 text-xs">
                <CreditCard className="w-4 h-4 text-emerald-600" /> Tölov holati
              </span>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-white p-3 rounded-lg border border-gray-200/60 text-xs">
                <div>
                  <span className="text-gray-500">Umumiy qiymat:</span>
                  <p className="font-bold text-gray-900 mt-0.5">{formatCurrency(order.total_amount || 0)}</p>
                </div>
                <div>
                  <span className="text-gray-500">Oldindan tölov:</span>
                  <p className="font-bold text-gray-900 mt-0.5">
                    {formatCurrency(order.prepayment_amount || 0)}
                    <span className="text-2xs ml-1 font-normal text-gray-500">
                      {order.prepayment_paid ? '(Tölangan)' : ''}
                    </span>
                  </p>
                </div>
                <div>
                  <span className="text-gray-500">Qoldiq tölov:</span>
                  <p className={cn("font-bold mt-0.5", order.remaining_paid ? "text-emerald-700" : "text-amber-700")}>
                    {formatCurrency(order.remaining_amount || 0)}
                    <span className="text-2xs ml-1 font-normal">
                      {order.remaining_paid ? '✓ Tölangan' : '(Kutilmoqda)'}
                    </span>
                  </p>
                </div>
                <div>
                  <span className="text-gray-500">Tölov usuli:</span>
                  <p className="font-semibold text-gray-800 mt-0.5">{order.payment_method || 'Naqd / Karta'}</p>
                </div>
              </div>
            </div>

            {/* Responsible Staff */}
            {(order.manager || order.designer) && (
              <div className="flex items-center gap-6 p-3 bg-gray-50/60 border border-gray-200/60 rounded-xl text-xs text-gray-600">
                {order.manager?.full_name && (
                  <div>
                    <span className="text-gray-400">Menejer: </span>
                    <span className="font-semibold text-gray-800">{order.manager.full_name}</span>
                  </div>
                )}
                {order.designer?.full_name && (
                  <div>
                    <span className="text-gray-400">Dizayner: </span>
                    <span className="font-semibold text-gray-800">{order.designer.full_name}</span>
                  </div>
                )}
              </div>
            )}
          </>
        ) : (
          <>
            {/* Design Files Section (Database + Storage) */}
            <div className="space-y-2">
              <span className="font-semibold text-gray-900 flex items-center gap-1.5 text-xs">
                <Paperclip className="w-4 h-4 text-blue-600" /> Dizayn va Çop etiş fayllari
              </span>
              <ArchivePrintFiles orderId={order.id} />
              <DesignFilesSection
                orderId={order.id}
                orderNumber={orderTitle}
                clientName={clientName}
              />
            </div>
          </>
        )}
      </div>

      {/* Modal Footer */}
      <div className="p-4 border-t border-gray-100 flex items-center justify-between bg-gray-50/70 shrink-0">
        <span className="text-xs text-gray-500">
          Status: <span className="font-semibold text-gray-800">{isCancelled ? "Bekor qilingan" : "Yetkazilgan / Arxivda"}</span>
        </span>
        <button
          type="button"
          onClick={onClose}
          className="px-5 py-2 bg-gray-800 hover:bg-gray-900 text-white rounded-xl text-xs font-semibold transition-colors shadow-xs cursor-pointer"
        >
          Yopiş
        </button>
      </div>
    </Modal>
  )
}
