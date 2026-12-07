import 'server-only'
import { NextResponse } from 'next/server'
import { serviceClient } from '@/lib/storage/access'

// Oyni qulflash (2026-12-01): qulflangan oyning kassa yozuvlarini (qo'shish, tahrirlash, o'chirish) faqat admin
// o'zgartira oladi. Qulfni admin yoki hisobçi qo'yadi, faqat admin ochadi. Jadval: finance_month_locks.

export const monthOf = (date: string | null | undefined) => (date && /^\d{4}-\d{2}/.test(date) ? date.slice(0, 7) : null)

/** Jadval hali yaratilmagan bo'lsa — qulf yo'q deb hisoblanadi (asosiy ish to'xtamasin) */
export async function lockedMonths(months: (string | null)[]): Promise<string[]> {
  const list = Array.from(new Set(months.filter(Boolean) as string[]))
  if (!list.length) return []
  const { data, error } = await serviceClient().from('finance_month_locks').select('month').in('month', list)
  if (error) return []
  return (data || []).map((r: any) => String(r.month))
}

/**
 * Yozuv sanalari (yangi va eski) qulflangan oyga tushsa va amal qiluvchi admin bo'lmasa — 423 javob.
 * Hammasi ochiq bo'lsa — null.
 */
export async function monthLockError(role: string | null | undefined, dates: (string | null | undefined)[]) {
  if (String(role || '').toLowerCase() === 'admin') return null
  const locked = await lockedMonths(dates.map(monthOf))
  if (!locked.length) return null
  return NextResponse.json(
    { error: `${locked.sort().join(', ')} oyi yopilgan — özgartiriş uçun adminga murojaat qiling`, locked },
    { status: 423 },
  )
}
