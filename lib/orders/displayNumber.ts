/**
 * Helper utilities for formatting order numbers and client labels for display.
 * 
 * Orders display `telegram_card_no` (e.g. "8-BUYURTMA") with fallback to `order_number` (ORD-xxx).
 * If created_at is NOT today in Asia/Tashkent timezone, prefixes with "DD/MM" (e.g. "05/10 · 7-BUYURTMA").
 * Clients display `client_code` (e.g. "#Asilbek0043") with fallback to company name / full name.
 */

export interface OrderDisplayInput {
  created_at?: string | null
  telegram_card_no?: string | null
  order_number?: string | null
}

export interface ClientDisplayInput {
  client_code?: string | null
  company_name?: string | null
  first_name?: string | null
  last_name?: string | null
  name?: string | null
  type?: string | null
}

/**
 * Returns { date: string | null, label: string }
 * - label: orders.telegram_card_no or orders.order_number
 * - date: "DD/MM" in Asia/Tashkent if created_at is NOT today in Asia/Tashkent; null if today or missing.
 */
export function formatOrderLabel(
  order?: OrderDisplayInput | null
): { date: string | null; label: string } {
  const label =
    (order?.telegram_card_no && String(order.telegram_card_no).trim()) ||
    (order?.order_number && String(order.order_number).trim()) ||
    '—'

  if (!order?.created_at) {
    return { date: null, label }
  }

  try {
    const orderDate = new Date(order.created_at)
    if (isNaN(orderDate.getTime())) {
      return { date: null, label }
    }

    const tashkentFullFormatter = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Tashkent',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    })

    const now = new Date()
    const todayStr = tashkentFullFormatter.format(now)
    const orderDayStr = tashkentFullFormatter.format(orderDate)

    // Today in Asia/Tashkent -> no date prefix
    if (todayStr === orderDayStr) {
      return { date: null, label }
    }

    // Not today -> return "DD/MM" (e.g. "05/10")
    const tashkentShortFormatter = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Tashkent',
      day: '2-digit',
      month: '2-digit',
    })

    const date = tashkentShortFormatter.format(orderDate)
    return { date, label }
  } catch {
    return { date: null, label }
  }
}

/**
 * Plain string version: "05/10 · 7-BUYURTMA" or "8-BUYURTMA"
 */
export function formatOrderLabelText(order?: OrderDisplayInput | null): string {
  const { date, label } = formatOrderLabel(order)
  return date ? `${date} · ${label}` : label
}

/**
 * Returns client_code (e.g. "#Asilbek0043") if present,
 * otherwise falls back to company name, full name, or "Mijoz".
 */
export function formatClientLabel(
  client?: ClientDisplayInput | ClientDisplayInput[] | null,
  fallback: string = '—'
): string {
  if (!client) return fallback
  const c = Array.isArray(client) ? client[0] : client
  if (!c) return fallback

  if (c.client_code && String(c.client_code).trim()) {
    return String(c.client_code).trim()
  }

  if (c.company_name && String(c.company_name).trim()) {
    return String(c.company_name).trim()
  }

  const fullName = `${c.first_name || ''} ${c.last_name || ''}`.trim()
  if (fullName) return fullName

  if (c.name && String(c.name).trim()) {
    return String(c.name).trim()
  }

  return fallback !== '—' ? fallback : 'Mijoz'
}

/**
 * Cleans legacy or redundant "Karta: ..." text from order descriptions.
 */
export function cleanOrderDescription(desc?: string | null): string {
  if (!desc) return ''
  return desc
    .replace(/\s*\|\s*Karta:\s*[^|]+/gi, '')
    .replace(/^Karta:\s*[^|]+(\s*\|\s*)?/gi, '')
    .trim()
}

export interface ClientOptionInput {
  id?: string
  client_code?: string | null
  type?: 'individual' | 'company' | string | null
  first_name?: string | null
  last_name?: string | null
  company_name?: string | null
  name?: string | null
  phone_primary?: string | null
  telegram_username?: string | null
}

/**
 * Formats client options for dropdowns/selects:
 * E.g.: "#Elshod0234 — +998903418050" or "#Aisha0233 — @UmmuAli_1"
 * Avoids displaying generic "shaxsiy".
 */
export function formatClientOptionLabel(client?: ClientOptionInput | null): string {
  if (!client) return 'Mijoz'

  const clientCode = client.client_code?.trim() || ''
  const formattedCode = clientCode ? (clientCode.startsWith('#') ? clientCode : `#${clientCode}`) : ''

  let rawName = ''
  if (client.type === 'company' && client.company_name) {
    rawName = client.company_name.trim()
  } else {
    rawName = `${client.first_name || ''} ${client.last_name || ''}`.trim()
    if (!rawName && client.name) rawName = String(client.name).trim()
    if (!rawName && client.company_name) rawName = client.company_name.trim()
  }

  // If the name is literally "shaxsiy" or matches client code, omit it
  const isGenericShaxsiy = rawName.toLowerCase() === 'shaxsiy'
  const cleanName = isGenericShaxsiy || (formattedCode && rawName.toLowerCase() === formattedCode.toLowerCase()) ? '' : rawName

  let label = ''
  if (formattedCode && cleanName) {
    label = `${formattedCode} (${cleanName})`
  } else if (formattedCode) {
    label = formattedCode
  } else if (cleanName) {
    label = cleanName
  } else {
    label = 'Mijoz'
  }

  const phone = client.phone_primary && client.phone_primary !== '—' && client.phone_primary !== 'Tel yo\'q' && client.phone_primary.trim() ? client.phone_primary.trim() : ''
  const tg = client.telegram_username ? (client.telegram_username.startsWith('@') ? client.telegram_username.trim() : `@${client.telegram_username.trim()}`) : ''

  const contact = phone || tg

  return contact ? `${label} — ${contact}` : label
}


