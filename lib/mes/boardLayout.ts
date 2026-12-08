// Ishlab chiqarish taxtasining ko'rinishi: katta bo'limlar (guruhlar), ustunlar tartibi, nomlari va yashirilgan ustunlar.
// Admin taxtaning o'zida, sichqonchaning o'ng tugmasi bilan o'zgartiradi (app/(dashboard)/orders/page.tsx).
// Brauzer va server uchun umumiy.
//
// Bu yerda faqat KO'RINISH: ustunning ish qoidasi (qaysi buyurtma tushadi, "Bajarildi", ballar) kodda qoladi va
// ustun kalitiga bog'langan — nomi yoki joyi o'zgarsa ham ishlayveradi. Yashirilgan ustundagi buyurtmalar taxtada
// ko'rinmaydi (o'chmaydi) — ustun qaytarilsa yana chiqadi.

export interface BoardLayout {
  groups: { id: string; title: string; columns: string[] }[]
  /** O'zgartirilgan ustun nomlari: kalit → nom */
  titles: Record<string, string>
  /** Yashirilgan ustunlar */
  hidden: string[]
}

type DefaultGroup<C> = { title: string; columns: C[] }
type Col = { key: string; title: string }

const GROUP_ID_RE = /^(g\d{1,2}|n_[a-z0-9]{4,10})$/
const COL_KEY_RE = /^[a-z0-9_-]{1,40}$/
export const MAX_GROUPS = 12
const cleanTitle = (v: unknown) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, 40)
export const newGroupId = () => 'n_' + Math.random().toString(36).slice(2, 10).padEnd(6, '0')

/** Standart ko'rinish: koddagi guruhlar, kalitlari g0, g1 ... */
export function defaultLayout<C extends Col>(defaults: DefaultGroup<C>[]): BoardLayout {
  return { groups: defaults.map((g, i) => ({ id: `g${i}`, title: g.title, columns: g.columns.map((c) => c.key) })), titles: {}, hidden: [] }
}

/** Bazadan (yoki brauzer xotirasidan) kelgan qiymatni tekshiradi. Yaroqsiz yoki bo'sh — null (standart ko'rinish) */
export function normalizeBoardLayout(raw: unknown): BoardLayout | null {
  const v = (raw && typeof raw === 'object' ? raw : null) as { groups?: unknown; titles?: unknown; hidden?: unknown } | null
  if (!v || !Array.isArray(v.groups) || v.groups.length === 0) return null
  const seenGroups = new Set<string>()
  const seenCols = new Set<string>()
  const groups: BoardLayout['groups'] = []
  for (const g of v.groups as { id?: unknown; title?: unknown; columns?: unknown }[]) {
    const id = String(g?.id || '')
    const title = cleanTitle(g?.title)
    if (!GROUP_ID_RE.test(id) || !title || seenGroups.has(id) || groups.length >= MAX_GROUPS) continue
    seenGroups.add(id)
    const columns = (Array.isArray(g.columns) ? g.columns.map(String) : []).filter((k) => COL_KEY_RE.test(k) && !seenCols.has(k))
    columns.forEach((k) => seenCols.add(k))
    groups.push({ id, title, columns })
  }
  if (groups.length === 0) return null
  const titles: Record<string, string> = {}
  for (const [k, t] of Object.entries((v.titles && typeof v.titles === 'object' ? v.titles : {}) as Record<string, unknown>)) {
    const title = cleanTitle(t)
    if (COL_KEY_RE.test(k) && title) titles[k] = title
  }
  const hidden = Array.from(new Set((Array.isArray(v.hidden) ? v.hidden.map(String) : []).filter((k) => COL_KEY_RE.test(k) && !seenCols.has(k))))
  return { groups, titles, hidden }
}

export interface ResolvedBoard<C> {
  /** To'liq ko'rinish: koddagi har ustun yo bir guruhda, yo yashirilganlar ro'yxatida */
  layout: BoardLayout
  groups: { id: string; title: string; columns: C[] }[]
  hidden: C[]
}

/**
 * Saqlangan ko'rinishni koddagi ustunlar bilan birlashtiradi: noma'lum kalitlar tashlanadi; ko'rinishda yo'q
 * (keyin kodga qo'shilgan) ustun o'zining standart guruhiga, u bo'lmasa oxirgi guruhga tushadi.
 */
export function resolveBoard<C extends Col>(defaults: DefaultGroup<C>[], saved: BoardLayout | null): ResolvedBoard<C> {
  const base = saved ?? defaultLayout(defaults)
  const byKey = new Map<string, C>()
  const homeOf = new Map<string, string>()
  defaults.forEach((g, i) => g.columns.forEach((c) => { byKey.set(c.key, c); homeOf.set(c.key, `g${i}`) }))

  const hiddenKeys = base.hidden.filter((k) => byKey.has(k))
  const placed = new Set<string>(hiddenKeys)
  const groups = base.groups.map((g) => ({
    id: g.id, title: g.title,
    columns: g.columns.filter((k) => byKey.has(k) && !placed.has(k) && (placed.add(k), true)),
  }))
  for (const k of Array.from(byKey.keys())) {
    if (placed.has(k)) continue
    const home = groups.find((g) => g.id === homeOf.get(k)) || groups[groups.length - 1]
    home.columns.push(k)
  }
  const titles: Record<string, string> = {}
  for (const [k, t] of Object.entries(base.titles)) if (byKey.has(k) && t !== byKey.get(k)!.title) titles[k] = t
  const named = (k: string): C => (titles[k] ? { ...byKey.get(k)!, title: titles[k] } : byKey.get(k)!)
  return {
    layout: { groups, titles, hidden: hiddenKeys },
    groups: groups.map((g) => ({ id: g.id, title: g.title, columns: g.columns.map(named) })),
    hidden: hiddenKeys.map(named),
  }
}

// ── Tahrirlash amallari: har biri yangi ko'rinish qaytaradi (to'liq ko'rinish ustida ishlaydi — resolveBoard().layout) ──

const mapGroups = (l: BoardLayout, fn: (g: BoardLayout['groups'][number]) => BoardLayout['groups'][number]): BoardLayout => ({ ...l, groups: l.groups.map(fn) })
const swap = <T,>(arr: T[], i: number, j: number) => { const a = [...arr]; if (i < 0 || j < 0 || i >= a.length || j >= a.length) return arr; [a[i], a[j]] = [a[j], a[i]]; return a }

export function renameGroup(l: BoardLayout, id: string, title: string): BoardLayout {
  const t = cleanTitle(title)
  return t ? mapGroups(l, (g) => (g.id === id ? { ...g, title: t } : g)) : l
}
export function moveGroup(l: BoardLayout, id: string, by: -1 | 1): BoardLayout {
  const i = l.groups.findIndex((g) => g.id === id)
  return { ...l, groups: swap(l.groups, i, i + by) }
}
export function addGroup(l: BoardLayout, title: string): BoardLayout {
  const t = cleanTitle(title)
  if (!t || l.groups.length >= MAX_GROUPS) return l
  return { ...l, groups: [...l.groups, { id: newGroupId(), title: t, columns: [] }] }
}
/** Bo'limni o'chirish: ichidagi ustunlar yashirilganlar ro'yxatiga o'tadi. Oxirgi bo'lim o'chirilmaydi */
export function removeGroup(l: BoardLayout, id: string): BoardLayout {
  const g = l.groups.find((x) => x.id === id)
  if (!g || l.groups.length <= 1) return l
  return { ...l, groups: l.groups.filter((x) => x.id !== id), hidden: [...l.hidden, ...g.columns] }
}
export function renameColumn(l: BoardLayout, key: string, title: string): BoardLayout {
  const t = cleanTitle(title)
  const titles = { ...l.titles }
  if (t) titles[key] = t; else delete titles[key]
  return { ...l, titles }
}
export function moveColumn(l: BoardLayout, key: string, by: -1 | 1): BoardLayout {
  return mapGroups(l, (g) => { const i = g.columns.indexOf(key); return i < 0 ? g : { ...g, columns: swap(g.columns, i, i + by) } })
}
export function moveColumnTo(l: BoardLayout, key: string, groupId: string): BoardLayout {
  if (!l.groups.some((g) => g.id === groupId)) return l
  return mapGroups({ ...l, hidden: l.hidden.filter((k) => k !== key) }, (g) => {
    const rest = g.columns.filter((k) => k !== key)
    return g.id === groupId ? { ...g, columns: [...rest, key] } : { ...g, columns: rest }
  })
}
export function hideColumn(l: BoardLayout, key: string): BoardLayout {
  return { ...mapGroups(l, (g) => ({ ...g, columns: g.columns.filter((k) => k !== key) })), hidden: l.hidden.includes(key) ? l.hidden : [...l.hidden, key] }
}
