import type { Client } from '@/lib/types'
import { matchExpenseToClient } from '@/lib/finance-client-matcher'

export const TWO_MONTHS_MS = 60 * 24 * 60 * 60 * 1000 // 60 kun (2 oy)

export interface ClientActivityCalculation {
  status: 'active' | 'inactive' | 'vip' | 'blacklist'
  latestOrderDate: string | null
  totalSpent: number
  totalOrders: number
}

/**
 * Clean and normalize a client code or hashtag for comparison.
 */
export function normalizeClientCode(code?: string | null): string {
  if (!code) return ''
  return code.replace(/^#+/, '').trim().toLowerCase()
}

/**
 * Calculates a client's activity metrics, latest order date, and 2-month active/inactive status.
 */
export function calculateClientActivity(
  client: Partial<Client> & { id: string },
  allOrders: any[],
  allExpenses: any[],
  nowMs: number = Date.now()
): ClientActivityCalculation {
  const cleanCode = normalizeClientCode(client.client_code || client.notes)

  // 1. Match orders by client_id, hashtag, order_name, or description
  const matchedOrders = allOrders.filter(o => {
    if (o.client_id === client.id) return true
    if (cleanCode && Array.isArray(o.hashtags)) {
      const hasTag = o.hashtags.some((h: string) => normalizeClientCode(h) === cleanCode)
      if (hasTag) return true
    }
    if (cleanCode) {
      if (o.order_name && o.order_name.toLowerCase().includes(cleanCode)) return true
      if (o.description && o.description.toLowerCase().includes(cleanCode)) return true
    }
    return false
  })

  // 2. Match income expenses
  const matchedExpenses = allExpenses.filter(e => {
    // Kirimga mijoz biriktirilgan bo'lsa — aniq shu mijoz (nom bo'yicha taxmin qilinmaydi)
    if ((e as any).client_id) return (e as any).client_id === client.id
    if (matchExpenseToClient(e.description || '', client)) return true
    if (cleanCode && e.description && e.description.toLowerCase().includes(cleanCode)) return true
    return false
  })

  // 3. Find latest order/activity date
  let latestTime = 0
  let latestOrderDate: string | null = client.last_order_date || null
  if (latestOrderDate) {
    latestTime = Math.max(latestTime, new Date(latestOrderDate).getTime())
  }

  matchedOrders.forEach(o => {
    if (o.created_at) {
      const t = new Date(o.created_at).getTime()
      if (t > latestTime) {
        latestTime = t
        latestOrderDate = o.created_at
      }
    }
  })

  matchedExpenses.forEach(e => {
    const d = e.date || e.created_at
    if (d) {
      const t = new Date(d).getTime()
      if (t > latestTime) {
        latestTime = t
        latestOrderDate = d
      }
    }
  })

  // 4. Calculate total spent and total orders
  const expensesSpent = matchedExpenses.reduce((sum, e) => sum + Math.abs(Number(e.amount) || 0), 0)
  const ordersSpent = matchedOrders.reduce((sum, o) => sum + (Number(o.total_amount) || 0), 0)
  const totalSpent = Math.max(expensesSpent, ordersSpent, Number(client.total_spent) || 0)
  const totalOrders = Math.max(matchedOrders.length, matchedExpenses.length, Number(client.total_orders) || 0)

  // 5. Strict 2-month (60 days) activity rule:
  // - VIP clients stay VIP
  // - Blacklist clients stay blacklist
  // - If client ordered/paid within the last 60 days -> 'active' ("Faol")
  // - If client has not ordered/paid in > 60 days -> 'inactive' ("Nofaol")
  let computedStatus: 'active' | 'inactive' | 'vip' | 'blacklist' = (client.status as any) || 'active'
  if (computedStatus !== 'blacklist' && computedStatus !== 'vip') {
    const hasRecentActivity = latestTime > 0 && (nowMs - latestTime <= TWO_MONTHS_MS)
    const isActivityOlderThan2Months = latestTime > 0 && (nowMs - latestTime > TWO_MONTHS_MS)
    const isRegisteredOlderThan2Months = client.created_at && (nowMs - new Date(client.created_at).getTime() > TWO_MONTHS_MS)

    if (hasRecentActivity) {
      computedStatus = 'active'
    } else if (isActivityOlderThan2Months) {
      computedStatus = 'inactive'
    } else if (isRegisteredOlderThan2Months && !latestTime) {
      computedStatus = 'inactive'
    } else {
      // If no orders yet, preserve current status (or default to active if brand new)
      computedStatus = client.status === 'inactive' ? 'inactive' : 'active'
    }
  }

  return {
    status: computedStatus,
    latestOrderDate,
    totalSpent,
    totalOrders
  }
}
