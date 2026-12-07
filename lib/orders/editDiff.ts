import { optionLabel, type BookSpec } from '@/lib/orders/bookSpec'
import { formatCurrency } from '@/lib/utils/format'

// Buyurtma tahrirlanganda — nima o'zgargani, odam o'qiydigan ko'rinishda ("Sahifa: 120 → 160").
// Dizaynerga ogohlantirish va Tarix uchun.

type Snapshot = {
  spec: Partial<BookSpec>
  copies?: number | null
  deadline?: string | null
  clientId?: string | null
  /** 1 kitob narxi (so'm) */
  unitPrice?: number | null
}

const LIST_FIELDS: [keyof BookSpec, string][] = [
  ['format', 'Format'],
  ['bookType', 'Kitob turi'],
  ['printer', 'Bosma usuli'],
  ['paper', 'Qoğoz'],
  ['coverType', 'Muqova turi'],
  ['hardBinding', 'Qattiq muqova yiğiliş'],
  ['coverSource', 'Muqova'],
  ['coverPaper', 'Muqova qoğozi'],
  ['lamination', 'Laminatsiya'],
  ['binding', 'Yiğiliş'],
  ['stitching', 'Tikiş'],
  ['signature', 'Daftar'],
  ['stapleSide', 'Stepler tomoni'],
  ['readingSide', 'Öqiş tomoni'],
]

const fmtDate = (d?: string | null) => (d ? `${d.slice(8, 10)}.${d.slice(5, 7)}.${d.slice(0, 4)}` : '—')
const fmtSum = (n?: number | null) => (n == null ? '—' : formatCurrency(n))

export function describeChanges(before: Snapshot, after: Snapshot): string[] {
  const out: string[] = []
  const a = before.spec || {}
  const b = after.spec || {}
  if ((a.title || '').trim() !== (b.title || '').trim()) out.push(`Nomi: «${a.title || '—'}» → «${b.title || '—'}»`)
  if ((a.pages ?? null) !== (b.pages ?? null)) out.push(`Sahifa: ${a.pages ?? '—'} → ${b.pages ?? '—'}`)
  for (const [key, label] of LIST_FIELDS) {
    const x = (a[key] as string | undefined) || ''
    const y = (b[key] as string | undefined) || ''
    if (x !== y) out.push(`${label}: ${optionLabel(key as any, x)} → ${optionLabel(key as any, y)}`)
  }
  if (Boolean(a.freeSample) !== Boolean(b.freeSample)) out.push(b.freeSample ? 'Bepul namuna qilindi (narx 0)' : 'Bepul namuna bekor qilindi')
  if ((a.coverBrief || '').trim() !== (b.coverBrief || '').trim()) out.push('Muqova dizayn topşiriği özgardi')
  if (before.copies != null && after.copies != null && before.copies !== after.copies) out.push(`Nusxa: ${before.copies} → ${after.copies}`)
  if ((before.deadline || null) !== (after.deadline || null)) out.push(`Muddat: ${fmtDate(before.deadline)} → ${fmtDate(after.deadline)}`)
  if ((before.clientId || null) !== (after.clientId || null)) out.push('Mijoz almaştirildi')
  if (after.unitPrice != null && before.unitPrice != null && Math.round(before.unitPrice) !== Math.round(after.unitPrice)) {
    out.push(`1 kitob narxi: ${fmtSum(before.unitPrice)} → ${fmtSum(after.unitPrice)}`)
  }
  return out
}
