import { SupabaseClient } from '@supabase/supabase-js'

export interface BillingMatchResult {
  matched: boolean
  totalPrice: number
  bookName: string
  billingIds: string[]
  matchType: 'exact_date_qty' | 'exact_qty' | 'group_sum_qty' | 'group_same_date' | 'single_client_row' | 'manual'
  quantity?: number
  unitPrice?: number
  date?: string
}

export interface MatchOrderOptions {
  consumedBillingIds?: Set<string>
  ordersOnSameDateCount?: number
}

export function normalizeClientCode(code?: string | null): string {
  if (!code) return ''
  return code
    .toLowerCase()
    .replace(/^#+/, '')
    .trim()
}

/**
 * Matches an individual order against a list of billing rows
 */
export function matchOrderWithBillings(
  order: {
    id: string
    quantity?: number | null
    created_at?: string | null
    order_name?: string | null
    description?: string | null
    client_id?: string | null
    client?: { client_code?: string | null; first_name?: string | null } | null
    hashtags?: string[] | null
  },
  billings: Array<{
    id: string
    date: string
    client_code: string | null
    client_id: string | null
    book_name: string
    quantity: number
    unit_price: number
    total_price: number
  }>,
  options?: MatchOrderOptions
): BillingMatchResult | null {
  const orderClientCode = normalizeClientCode(order.client?.client_code)
  const orderHashtags = (order.hashtags || []).map(normalizeClientCode).filter(Boolean)
  const orderDate = order.created_at ? order.created_at.slice(0, 10) : ''
  const orderQty = Math.max(1, order.quantity || 1)
  const consumedBillingIds = options?.consumedBillingIds
  const ordersOnSameDateCount = options?.ordersOnSameDateCount ?? 1

  // Filter billings belonging to this client and not already consumed
  const clientBillings = billings.filter(b => {
    if (consumedBillingIds && consumedBillingIds.has(b.id)) return false
    const bCode = normalizeClientCode(b.client_code)
    if (order.client_id && b.client_id && order.client_id === b.client_id) return true
    if (orderClientCode && bCode && orderClientCode === bCode) return true
    if (orderHashtags.some(h => bCode && h === bCode)) return true
    return false
  })

  if (clientBillings.length === 0) {
    return null
  }

  const sameDateRows = clientBillings.filter(b => b.date === orderDate)

  // 1. Multiple billing rows on the exact same date AND only 1 order on that date (or all remaining rows belong to this order)
  // Example: Client ordered "endo" (1 ta) and "bio" (2 ta) on 06.10, but only 1 telegram order was sent!
  if (sameDateRows.length > 1 && ordersOnSameDateCount <= 1) {
    const sumTotal = sameDateRows.reduce((sum, r) => sum + (Number(r.total_price) || 0), 0)
    const sumQty = sameDateRows.reduce((sum, r) => sum + (Number(r.quantity) || 0), 0)
    const combinedNames = sameDateRows.map(r => r.book_name).filter(Boolean).join(' + ')
    return {
      matched: true,
      totalPrice: sumTotal,
      bookName: combinedNames,
      billingIds: sameDateRows.map(r => r.id),
      matchType: 'group_same_date',
      quantity: sumQty,
      date: orderDate
    }
  }

  // 2. Exact match: same date AND exact quantity
  const exactDateQty = clientBillings.find(
    b => b.date === orderDate && Number(b.quantity) === orderQty
  )
  if (exactDateQty) {
    return {
      matched: true,
      totalPrice: Number(exactDateQty.total_price) || 0,
      bookName: exactDateQty.book_name,
      billingIds: [exactDateQty.id],
      matchType: 'exact_date_qty',
      quantity: exactDateQty.quantity,
      unitPrice: exactDateQty.unit_price,
      date: exactDateQty.date
    }
  }

  // 3. Multi-row sum match by date (grouping rows by date where sum(quantity) == orderQty)
  const dateGroups = new Map<string, typeof clientBillings>()
  for (const b of clientBillings) {
    const list = dateGroups.get(b.date) || []
    list.push(b)
    dateGroups.set(b.date, list)
  }

  // Check exact orderDate first, then closest dates within proximity
  const sortedDates = Array.from(dateGroups.keys()).sort((dA, dB) => {
    const distA = Math.abs(new Date(dA).getTime() - new Date(orderDate).getTime())
    const distB = Math.abs(new Date(dB).getTime() - new Date(orderDate).getTime())
    return distA - distB
  })

  for (const d of sortedDates) {
    const rows = dateGroups.get(d) || []
    if (rows.length > 1) {
      const sumQty = rows.reduce((sum, r) => sum + (Number(r.quantity) || 0), 0)
      if (sumQty === orderQty) {
        const sumTotal = rows.reduce((sum, r) => sum + (Number(r.total_price) || 0), 0)
        const combinedNames = rows.map(r => r.book_name).filter(Boolean).join(' + ')
        return {
          matched: true,
          totalPrice: sumTotal,
          bookName: combinedNames,
          billingIds: rows.map(r => r.id),
          matchType: 'group_sum_qty',
          quantity: sumQty,
          date: d
        }
      }
    }
  }

  // 4. Exact quantity match (prioritizing closest date)
  const sameQtyList = clientBillings.filter(b => Number(b.quantity) === orderQty)
  if (sameQtyList.length > 0) {
    // Sort by date proximity to orderDate
    sameQtyList.sort((a, b) => {
      const distA = Math.abs(new Date(a.date).getTime() - new Date(orderDate).getTime())
      const distB = Math.abs(new Date(b.date).getTime() - new Date(orderDate).getTime())
      return distA - distB
    })
    const best = sameQtyList[0]
    return {
      matched: true,
      totalPrice: Number(best.total_price) || 0,
      bookName: best.book_name,
      billingIds: [best.id],
      matchType: 'exact_qty',
      quantity: best.quantity,
      unitPrice: best.unit_price,
      date: best.date
    }
  }

  // 5. Single billing row on the exact order date
  if (sameDateRows.length === 1) {
    const single = sameDateRows[0]
    return {
      matched: true,
      totalPrice: Number(single.total_price) || 0,
      bookName: single.book_name,
      billingIds: [single.id],
      matchType: 'single_client_row',
      quantity: single.quantity,
      unitPrice: single.unit_price,
      date: single.date
    }
  }

  // 6. If the client has only 1 billing row in total in DB
  if (clientBillings.length === 1) {
    const single = clientBillings[0]
    return {
      matched: true,
      totalPrice: Number(single.total_price) || 0,
      bookName: single.book_name,
      billingIds: [single.id],
      matchType: 'single_client_row',
      quantity: single.quantity,
      unitPrice: single.unit_price,
      date: single.date
    }
  }

  return null
}

export interface SyncOrdersPricesResult {
  success: boolean
  totalChecked: number
  updatedCount: number
  error?: string
  matches: Array<{
    orderId: string
    orderNumber: string
    clientCode: string
    bookName: string
    totalAmount: number
    previousAmount: number
    matchType: string
  }>
}

/**
 * Synchronizes order prices from `daily_billings` into `orders`
 */
export async function syncOrdersPricesFromBillings(
  supabase: SupabaseClient,
  options: {
    orderIds?: string[]
    onlyZeroPrices?: boolean
  } = {}
): Promise<SyncOrdersPricesResult> {
  try {
    const { orderIds, onlyZeroPrices = false } = options

    // Fetch billings and income payments in parallel
    const [
      { data: billings, error: billingsErr },
      { data: expenses, error: expensesErr }
    ] = await Promise.all([
      supabase
        .from('daily_billings')
        .select('id, date, client_code, client_id, book_name, quantity, unit_price, total_price')
        .order('date', { ascending: false }),
      supabase
        .from('expenses')
        .select('id, amount, description, date')
        .or('category.eq.income,amount.gt.0')
    ])

    if (billingsErr) {
      console.error('syncOrdersPricesFromBillings billings error:', billingsErr)
      return { success: false, totalChecked: 0, updatedCount: 0, error: billingsErr.message, matches: [] }
    }

    if (!billings || billings.length === 0) {
      return { success: true, totalChecked: 0, updatedCount: 0, matches: [] }
    }

    // Aggregate Kirim-chiqim (incomes) by client hashtag/code
    const clientIncomes: Record<string, { total: number; items: any[] }> = {}
    expenses?.forEach(inc => {
      const code = normalizeClientCode(inc.description)
      if (!code) return
      if (!clientIncomes[code]) clientIncomes[code] = { total: 0, items: [] }
      const amt = Math.abs(Number(inc.amount) || 0)
      clientIncomes[code].total += amt
      clientIncomes[code].items.push(inc)
    })

    // Aggregate Hisob-kitob (billings) by client hashtag/code
    const clientBillingsTotal: Record<string, number> = {}
    billings?.forEach(b => {
      const code = normalizeClientCode(b.client_code)
      if (!code) return
      clientBillingsTotal[code] = (clientBillingsTotal[code] || 0) + (Number(b.total_price) || 0)
    })

    // Fetch orders
    let query = supabase
      .from('orders')
      .select('id, order_number, telegram_card_no, description, order_name, quantity, total_amount, prepayment_amount, prepayment_paid, remaining_amount, remaining_paid, stage, created_at, client_id, client:clients(id, client_code, first_name), hashtags')
      .not('stage', 'in', '("cancelled")')

    if (orderIds && orderIds.length > 0) {
      query = query.in('id', orderIds)
    }

    const { data: orders, error: ordersErr } = await query

    if (ordersErr) {
      console.error('syncOrdersPricesFromBillings orders error:', ordersErr)
      return { success: false, totalChecked: 0, updatedCount: 0, error: ordersErr.message, matches: [] }
    }

    if (!orders || orders.length === 0) {
      return { success: true, totalChecked: 0, updatedCount: 0, matches: [] }
    }

    const matches: SyncOrdersPricesResult['matches'] = []
    let updatedCount = 0
    const consumedBillingIds = new Set<string>()

    // Count active orders per client per date
    const clientDateOrderCounts: Record<string, number> = {}
    for (const order of orders) {
      const clientObj = Array.isArray(order.client) ? order.client[0] : order.client
      const clientCode = normalizeClientCode((clientObj as any)?.client_code) || normalizeClientCode(order.hashtags?.[0]) || ''
      const orderDate = order.created_at ? order.created_at.slice(0, 10) : ''
      const key = `${clientCode}_${orderDate}`
      clientDateOrderCounts[key] = (clientDateOrderCounts[key] || 0) + 1
    }

    // Sort orders chronologically so older orders match first
    const sortedOrders = [...orders].sort(
      (a, b) => new Date(a.created_at || 0).getTime() - new Date(b.created_at || 0).getTime()
    )

    for (const order of sortedOrders) {
      const clientObj = Array.isArray(order.client) ? order.client[0] : order.client
      const clientCode = normalizeClientCode((clientObj as any)?.client_code) || normalizeClientCode(order.hashtags?.[0]) || ''
      const orderDate = order.created_at ? order.created_at.slice(0, 10) : ''
      const key = `${clientCode}_${orderDate}`
      const ordersOnSameDateCount = clientDateOrderCounts[key] || 1

      const match = matchOrderWithBillings(order as any, billings, {
        consumedBillingIds,
        ordersOnSameDateCount
      })

      if (match?.billingIds) {
        match.billingIds.forEach(id => consumedBillingIds.add(id))
      }

      const effectiveTotal = (match && match.totalPrice > 0) ? match.totalPrice : (Number(order.total_amount) || 0)

      if (onlyZeroPrices && Number(order.total_amount) > 0 && !match) {
        continue
      }

      const clientPaid = clientIncomes[clientCode]?.total || 0
      const clientBilled = clientBillingsTotal[clientCode] || effectiveTotal

      // Calculate paid and remaining debt
      let newPrepayment = Number(order.prepayment_amount) || 0
      let newRemaining = Number(order.remaining_amount) || 0
      let newPrepaymentPaid = Boolean(order.prepayment_paid)
      let newRemainingPaid = Boolean(order.remaining_paid)

      if (effectiveTotal > 0) {
        if (clientBilled > 0 && clientPaid >= clientBilled) {
          // Mijozning barcha hisob-kitob summalari to'langan
          newPrepayment = effectiveTotal
          newRemaining = 0
          newPrepaymentPaid = true
          newRemainingPaid = true
        } else if (clientPaid >= effectiveTotal) {
          // Ushbu buyurtma to'liq to'langan
          newPrepayment = effectiveTotal
          newRemaining = 0
          newPrepaymentPaid = true
          newRemainingPaid = true
        } else if (clientPaid > 0) {
          // Qisman to'langan: Kirim-chiqimdan tushgan summa va qolgan qarz
          newPrepayment = clientPaid
          newRemaining = Math.max(0, effectiveTotal - clientPaid)
          newPrepaymentPaid = true
          newRemainingPaid = false
        } else {
          // To'lanmagan: jami summa qarz sifatida qoladi
          newPrepayment = 0
          newRemaining = effectiveTotal
          newPrepaymentPaid = false
          newRemainingPaid = false
        }
      }

      const isNameMismatch = match?.bookName && order.order_name !== match.bookName
      const isQtyMismatch = match?.quantity && Number(order.quantity) !== match.quantity

      // Check if anything changed
      const shouldUpdate =
        Number(order.total_amount) !== effectiveTotal ||
        Number(order.prepayment_amount) !== newPrepayment ||
        Number(order.remaining_amount) !== newRemaining ||
        Boolean(order.remaining_paid) !== newRemainingPaid ||
        Boolean(order.prepayment_paid) !== newPrepaymentPaid ||
        isNameMismatch ||
        isQtyMismatch

      if (shouldUpdate && effectiveTotal > 0) {
        const updatePayload: Record<string, any> = {
          total_amount: effectiveTotal,
          prepayment_amount: newPrepayment,
          remaining_amount: newRemaining,
          prepayment_paid: newPrepaymentPaid,
          remaining_paid: newRemainingPaid,
          updated_at: new Date().toISOString()
        }

        if (match?.quantity && Number(order.quantity) !== match.quantity) {
          updatePayload.quantity = match.quantity
        }

        if (match?.bookName && order.order_name !== match.bookName) {
          updatePayload.order_name = match.bookName
        }

        const { error: updErr } = await supabase
          .from('orders')
          .update(updatePayload)
          .eq('id', order.id)

        if (!updErr) {
          updatedCount++
          matches.push({
            orderId: order.id,
            orderNumber: order.order_number,
            clientCode: (clientObj as any)?.client_code || order.hashtags?.[0] || '—',
            bookName: match?.bookName || order.order_name || '—',
            totalAmount: effectiveTotal,
            previousAmount: Number(order.total_amount) || 0,
            matchType: match?.matchType || 'reconciled_payment'
          })
        }
      }
    }

    // Log the sync event to telegram_event_log
    if (updatedCount > 0) {
      await supabase.from('telegram_event_log').insert({
        kind: 'price_auto_sync',
        detail: `${updatedCount} ta buyurtma narxi va qarzi Hisob-kitob hamda Kirim-chiqim jadvallaridan yangilandi.`
      })
    }

    return {
      success: true,
      totalChecked: orders.length,
      updatedCount,
      matches
    }
  } catch (err: any) {
    console.error('syncOrdersPricesFromBillings exception:', err)
    return {
      success: false,
      totalChecked: 0,
      updatedCount: 0,
      error: err.message || 'Narxlarni sinxronlashda xatolik',
      matches: []
    }
  }
}
