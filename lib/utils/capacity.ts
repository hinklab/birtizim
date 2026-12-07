export interface OrderCapacityInput {
  pages: number        // sahifalar soni
  quantity: number     // nechta kitob
  bindingType: 'termokley' | 'prujina'
  coverPrinterCount?: number  // muqova printerlari soni (default: 3)
  innerPrinterCount?: number  // ichki pechat printerlari soni (default: 8)
  risoPrinterCount?: number   // riso (rizograf) printerlari soni (default: 1)
  innerPrintType?: 'standard' | 'riso' // ichki pechat texnologiyasi (default: standard)
}

export interface StageTime {
  stage: string
  assignedRole: string  
  minutes: number
}

export interface PrinterCounts {
  coverPrinterCount: number
  innerPrinterCount: number
  risoPrinterCount: number
}

let cachedPrinterCounts: PrinterCounts = {
  coverPrinterCount: 3,
  innerPrinterCount: 8,
  risoPrinterCount: 1,
}

export function getCachedPrinterCounts(): PrinterCounts {
  if (typeof window !== 'undefined') {
    try {
      const raw = localStorage.getItem('eduworks_printer_settings')
      if (raw) {
        const parsed = JSON.parse(raw)
        return {
          coverPrinterCount: Math.max(1, Number(parsed.coverPrinterCount) || cachedPrinterCounts.coverPrinterCount),
          innerPrinterCount: Math.max(1, Number(parsed.innerPrinterCount) || cachedPrinterCounts.innerPrinterCount),
          risoPrinterCount: Math.max(1, Number(parsed.risoPrinterCount) || cachedPrinterCounts.risoPrinterCount),
        }
      }
    } catch { /* ignore */ }
  }
  return cachedPrinterCounts
}

export function calculateKitobStages(input: OrderCapacityInput): StageTime[] {
  const { pages, quantity, bindingType } = input
  const coverPrinters = Math.max(1, input.coverPrinterCount ?? 3)
  const isRiso = input.innerPrintType === 'riso'
  
  // 1. Dizayn: 30 daqiqa
  const designTime = 30
  
  // 2. Mijoz tasdiqlovi: 60 daqiqa
  const approvalTime = 60
  
  // 3. Muqova pechat (cover_printer role):
  // 1 ta kitob = 1 ta muqova varog'i, 1 varoq = 10 sek = 0.167 daq
  // Boshqa printerlarga safe time qo'shilmaydi (to'g'ridan-to'g'ri chop etiladi)
  const coverPrintTimeRaw = Math.ceil(quantity * 0.167)
  const coverPrintTime = Math.max(1, Math.ceil(coverPrintTimeRaw / coverPrinters))
  
  // 4. Ichki pechat:
  // - Riso (rizograf): 1 varoq = 1.5 sek = 0.025 daq + 20 daqiqa safe time (master plyonka va sozlash buferi)
  // - Oddiy printer: 1 varoq = 1 daqiqa 10 sek = 1.167 daq (safe time / bufersiz)
  const innerSheets = Math.ceil(pages / 2)
  let innerPrintTime: number
  let innerAssignedRole = 'inner_printer'

  if (isRiso) {
    const risoPrinters = Math.max(1, input.risoPrinterCount ?? 1)
    const risoPrintTimeRaw = Math.ceil(innerSheets * 0.025 * quantity) + 20
    innerPrintTime = Math.ceil(risoPrintTimeRaw / risoPrinters)
    innerAssignedRole = 'riso_printer'
  } else {
    const innerPrinters = Math.max(1, input.innerPrinterCount ?? 8)
    const innerPrintTimeRaw = Math.ceil(innerSheets * 1.167 * quantity)
    innerPrintTime = Math.ceil(innerPrintTimeRaw / innerPrinters)
    innerAssignedRole = 'inner_printer'
  }
  
  // 5. Kesish: 1 kitob = 5 daqiqa + 15 umumiy
  const cuttingTime = (quantity * 5) + 15
  
  // 6. Biriktirish: 1 kitob = 5 daqiqa
  const bindingTime = quantity * 5
  const bindingRole = bindingType === 'prujina' ? 'inner_printer' : 'sales'
  
  // 7. Qadoqlash: 60 daqiqa
  const packagingTime = 60
  
  return [
    { stage: 'design',       assignedRole: 'designer',        minutes: designTime },
    { stage: 'approval',     assignedRole: 'client',          minutes: approvalTime },
    { stage: 'cover_print',  assignedRole: 'cover_printer',   minutes: coverPrintTime },
    { stage: 'inner_print',  assignedRole: innerAssignedRole, minutes: innerPrintTime },
    { stage: 'cutting',      assignedRole: 'inner_printer',   minutes: cuttingTime },
    { stage: 'binding',      assignedRole: bindingRole,       minutes: bindingTime },
    { stage: 'packaging',    assignedRole: 'sales',           minutes: packagingTime },
  ]
}

export async function loadPrinterCounts(supabase: any): Promise<PrinterCounts> {
  let localSettings: Partial<PrinterCounts> | null = null
  if (typeof window !== 'undefined') {
    try {
      const raw = localStorage.getItem('eduworks_printer_settings')
      if (raw) localSettings = JSON.parse(raw)
    } catch { /* ignore */ }
  }

  try {
    // Bitta so'rov: `*` — bazada riso_printer_count ustuni bo'lmasa ham xato bermaydi
    // (oldin avval riso bilan so'ralib, 400 xato olinib, keyin ikkinchi so'rov yuborilardi)
    const { data, error } = await supabase
      .from('agency_settings')
      .select('*')
      .limit(1)

    if (!error && data && data.length > 0) {
      const row = data[0]
      const counts: PrinterCounts = {
        coverPrinterCount: Math.max(1, Number(row.cover_printer_count) || localSettings?.coverPrinterCount || 3),
        innerPrinterCount: Math.max(1, Number(row.inner_printer_count) || localSettings?.innerPrinterCount || 8),
        risoPrinterCount: Math.max(1, Number(row.riso_printer_count) || localSettings?.risoPrinterCount || 1),
      }
      cachedPrinterCounts = counts
      return counts
    }
  } catch { /* use defaults */ }

  const fallback: PrinterCounts = {
    coverPrinterCount: localSettings?.coverPrinterCount || 3,
    innerPrinterCount: localSettings?.innerPrinterCount || 8,
    risoPrinterCount: localSettings?.risoPrinterCount || 1,
  }
  cachedPrinterCounts = fallback
  return fallback
}

export function parseOrderProductionParams(order: {
  description?: string | null
  quantity?: number | null
  order_items?: any[] | null
}): {
  pages: number
  quantity: number
  bindingType: 'termokley' | 'prujina'
  innerPrintType: 'standard' | 'riso'
} {
  const desc = (order.description || '').toLowerCase()
  const items = order.order_items || []

  // 1. Quantity
  let quantity = Number(order.quantity) || 0
  if (quantity <= 0 && items.length > 0) {
    quantity = items.reduce((sum, item) => sum + (Number(item.quantity) || 0), 0)
  }
  if (quantity <= 0) {
    const qtyMatch = desc.match(/miqdor[:\s]+(\d+)/i) || desc.match(/(\d+)\s*(?:ta|dona|nusxa)/i)
    if (qtyMatch) quantity = parseInt(qtyMatch[1], 10)
  }
  if (quantity <= 0) quantity = 1

  // 2. Pages
  let pages = 100 // standart o'rtacha kitob sahifalari
  const pageMatch = desc.match(/(\d+)\s*(?:sahifa|bet|pages?)/i)
  if (pageMatch) {
    const p = parseInt(pageMatch[1], 10)
    if (p > 0 && p < 2000) pages = p
  }

  // 3. Binding type
  const bindingType: 'termokley' | 'prujina' = /prujina/i.test(desc) ? 'prujina' : 'termokley'

  // 4. Inner print technology
  const isRiso = /riso|rizograf/i.test(desc) || items.some(it => /riso|rizograf/i.test(it.name || '') || /riso|rizograf/i.test(it.notes || ''))
  const innerPrintType: 'standard' | 'riso' = isRiso ? 'riso' : 'standard'

  return { pages, quantity, bindingType, innerPrintType }
}

/** Bosqichlar vaqtidan ish kunlari (1 ish kuni = 9 soat = 540 daqiqa) */
function daysFromStages(stages: StageTime[]): { workDaysRequired: number; totalMinutes: number } {
  const t = (k: string) => stages.find(s => s.stage === k)?.minutes || 0
  const totalMinutes = t('design') + t('approval') + Math.max(t('cover_print'), t('inner_print')) + t('cutting') + t('binding') + t('packaging')
  return { workDaysRequired: Math.max(1, Math.ceil(totalMinutes / 540)), totalMinutes }
}

/** Buyurtma formasi uchun: kitob ko'rsatkichlaridan kerakli ish kunlari */
export function requiredWorkDays(input: Omit<OrderCapacityInput, 'coverPrinterCount' | 'innerPrinterCount' | 'risoPrinterCount'>): number {
  const c = getCachedPrinterCounts()
  return daysFromStages(calculateKitobStages({ ...input, ...c })).workDaysRequired
}

/**
 * Muddat xavfi (Kanban kartasi rangi va buyurtma formasidagi kalendar — bir xil qoida):
 *  urgent  — bugun/ertaga yoki ishlab chiqarish vaqtidan qisqa;
 *  warning — ishlab chiqarish vaqti atrofida yoki 3 kundan kam;
 *  normal  — bemalol.
 */
export function urgencyForDaysLeft(daysLeft: number, workDaysRequired: number): Exclude<OrderUrgency, 'none'> {
  if (daysLeft <= 1 || daysLeft < workDaysRequired) return 'urgent'
  if (daysLeft <= workDaysRequired + 1 || daysLeft <= 3) return 'warning'
  return 'normal'
}

export function estimateOrderRequiredDays(
  order: {
    description?: string | null
    quantity?: number | null
    order_items?: any[] | null
  },
  counts?: Partial<PrinterCounts>
): {
  workDaysRequired: number
  totalMinutes: number
  innerPrintType: 'standard' | 'riso'
  stages: StageTime[]
} {
  const { pages, quantity, bindingType, innerPrintType } = parseOrderProductionParams(order)
  const effectiveCounts = {
    ...getCachedPrinterCounts(),
    ...counts,
  }

  const stages = calculateKitobStages({
    pages,
    quantity,
    bindingType,
    innerPrintType,
    coverPrinterCount: effectiveCounts.coverPrinterCount,
    innerPrinterCount: effectiveCounts.innerPrinterCount,
    risoPrinterCount: effectiveCounts.risoPrinterCount,
  })

  const { workDaysRequired, totalMinutes } = daysFromStages(stages)

  return {
    workDaysRequired,
    totalMinutes,
    innerPrintType,
    stages,
  }
}

export type OrderUrgency = 'urgent' | 'warning' | 'normal' | 'none'

export function getOrderUrgency(
  order: {
    deadline?: string | null
    is_urgent?: boolean
    description?: string | null
    quantity?: number | null
    order_items?: any[]
  },
  counts?: Partial<PrinterCounts>
): OrderUrgency {
  if (order.is_urgent) return 'urgent'

  if (order.deadline) {
    const d = new Date(order.deadline)
    if (!isNaN(d.getTime())) {
      const now = new Date()
      const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()
      const target = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()
      const daysLeft = Math.round((target - today) / (1000 * 60 * 60 * 24))

      const { workDaysRequired } = estimateOrderRequiredDays(order, counts)
      // Qizil — shoshilinch, sariq — o'z vaqti atrofida, yashil — bemalol (urgencyForDaysLeft)
      return urgencyForDaysLeft(daysLeft, workDaysRequired)
    }
  }

  return 'none'
}
