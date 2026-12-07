import { SupabaseClient } from '@supabase/supabase-js'
import type { Client } from '@/lib/types'

export function getClientIdNumber(c: Partial<Client> | { notes?: string | null; company_name?: string | null; first_name?: string | null }): number {
  const str = c.notes || c.company_name || c.first_name || ''
  const match = str.match(/(\d+)\s*$/)
  if (match) {
    return parseInt(match[1], 10)
  }
  const hashMatch = str.match(/#\D*(\d+)/)
  if (hashMatch) {
    return parseInt(hashMatch[1], 10)
  }
  return 0
}

export function matchExpenseToClient(expDesc: string, client: Partial<Client>): boolean {
  if (!expDesc) return false
  const descLower = expDesc.trim().toLowerCase()
  
  // 1. Extract hashtags from expense description (e.g. #Jahongir0113)
  const hashMatches = descLower.match(/#[a-z0-9_]+/gi)
  if (hashMatches) {
    for (const hash of hashMatches) {
      const cNotes = (client.notes || '').toLowerCase()
      const cComp = (client.company_name || '').toLowerCase()
      const cName = `${client.first_name || ''} ${client.last_name || ''}`.toLowerCase()
      
      if (cNotes.includes(hash) || cComp.includes(hash) || cName.includes(hash)) {
        return true
      }
    }
  }

  // 2. Extract sequence number from expense description (e.g. 0113 -> 113)
  const expNumMatch = descLower.match(/(\d+)\s*$/) || descLower.match(/#\D*(\d+)/)
  if (expNumMatch) {
    const expNum = parseInt(expNumMatch[1], 10)
    if (expNum > 0) {
      const cNum = getClientIdNumber(client)
      if (cNum === expNum) {
        return true
      }
    }
  }

  // 3. Direct substring match for notes without '#'
  const cNotesRaw = (client.notes || '').replace(/^#/, '').toLowerCase()
  if (cNotesRaw && cNotesRaw.length > 3 && descLower.includes(cNotesRaw)) {
    return true
  }

  return false
}

/**
 * Recalculates total_spent and total_orders for all clients by matching finance income entries from expenses table.
 */
export async function syncClientTotalsFromExpenses(supabase: SupabaseClient) {
  try {
    const [{ data: clients, error: clientsErr }, { data: expenses, error: expErr }] = await Promise.all([
      supabase.from('clients').select('id, first_name, last_name, company_name, notes, total_spent, total_orders, status'),
      supabase.from('expenses').select('*').or('category.eq.income,category.eq.income_cash,amount.gt.0')
    ])

    if (clientsErr || expErr || !clients) {
      console.error('Error fetching data for client totals sync:', clientsErr || expErr)
      return
    }

    const incomeExpenses = expenses || []

    for (const client of clients) {
      // Kirimga mijoz biriktirilgan bo'lsa (client_id) — aniq shu mijoz; eski yozuvlarda — nom bo'yicha
      const matched = incomeExpenses.filter(e => (e.client_id ? e.client_id === client.id : matchExpenseToClient(e.description || '', client)))
      const totalSpent = matched.reduce((sum, e) => sum + Math.abs(e.amount || 0), 0)
      const totalOrders = matched.length

      // Update client if total_spent or total_orders differs
      if (totalSpent !== client.total_spent || totalOrders !== client.total_orders) {
        await supabase
          .from('clients')
          .update({
            total_spent: totalSpent,
            total_orders: totalOrders,
            updated_at: new Date().toISOString()
          })
          .eq('id', client.id)
      }
    }
  } catch (err) {
    console.error('syncClientTotalsFromExpenses error:', err)
  }
}
