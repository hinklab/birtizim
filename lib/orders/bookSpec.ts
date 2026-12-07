// Kitob texnik ko'rsatkichi (Excel: "Kitob_texnik_korsatkichi.xlsx") — variantlar, majburiylik qoidalari,
// va bosmadan keyingi jarayonlarni spetsifikatsiyadan aniqlash. Server ham, brauzer ham ishlatadi.

import type { PostpressOp } from '@/lib/orders/workflow'

type Opt<V extends string> = { value: V; label: string }

export const PRINTERS = [
  { value: 'riso_9150', label: 'Riso 9150' },
  { value: 'epson_5390', label: 'Epson 5390' },
] as const satisfies readonly Opt<string>[]

export const BOOK_TYPES = [
  { value: 'knijniy', label: 'Knijniy' },
  { value: 'albomniy', label: 'Albomniy' },
] as const satisfies readonly Opt<string>[]

export const FORMATS = [
  { value: 'A4', label: 'A4' },
  { value: 'B5', label: 'B5' },
  { value: 'A5', label: 'A5' },
] as const satisfies readonly Opt<string>[]

export const PAPERS = [
  { value: 'smartist_a4_70', label: 'Smartist A4 70 gr' },
  { value: 'ilm_a4_80', label: 'Ilm A4 80 gr' },
  { value: 'duble_a4_80', label: 'Duble A4 80 gr' },
  { value: 'paperone_a3_70', label: 'Paper One A3 70 gr' },
  { value: 'melovka_135', label: '135 gr Melovka' },
  { value: 'melovka_300', label: '300 gr Melovka' },
] as const satisfies readonly Opt<string>[]

export const COVER_PAPERS = [
  { value: 'a3_250', label: 'A3 250 gr' },
  { value: 'a3p_250', label: 'A3+ 250 gr' },
  { value: 'a3pp_250', label: 'A3++ 250 gr' },
  { value: 'a4_260', label: 'A4 260 gr' },
  { value: 'a3_135', label: 'A3 135 gr' },
  { value: 'a3p_135', label: 'A3+ 135 gr' },
] as const satisfies readonly Opt<string>[]

/** Muqova turi: yumshoq (Termokley/Prujina — bizda yig'iladi) yoki qattiq (tashqi sehda yig'iladi) */
export const COVER_TYPES = [
  { value: 'soft', label: 'Yumşoq muqova' },
  { value: 'hard', label: 'Qattiq muqova' },
  // Faqat ichki blok chiqadi (mijoz muqovani boshqa joyda qiladi): muqova bosmasi, laminatsiya, yig'ish yo'q
  { value: 'none', label: 'Muqovasiz' },
] as const satisfies readonly Opt<string>[]

/** Qattiq muqovada ichki qism — har doim Nitko şveyka (tashqi sehda; texnik kartada yoziladi) */
export const HARD_BINDINGS = [
  { value: 'nitko', label: 'Nitko şveyka' },
] as const satisfies readonly Opt<string>[]

export const COVER_SOURCES = [
  { value: 'in_pdf', label: 'PDF içida' },
  { value: 'design', label: 'Dizayn kerak' },
] as const satisfies readonly Opt<string>[]

export const LAMINATIONS = [
  { value: 'glyans', label: 'Glyans' },
  { value: 'matte', label: 'Matte' },
  // Faqat qattiq muqovada: laminatsiyasiz
  { value: 'none', label: "Yöq" },
] as const satisfies readonly Opt<string>[]

export const BINDINGS = [
  { value: 'termokley', label: 'Termokley' },
  { value: 'prujina', label: 'Prujina' },
] as const satisfies readonly Opt<string>[]

export const STITCHINGS = [
  { value: 'stepler', label: 'Stepler' },
  { value: 'nitko', label: 'Nitko şveyka' },
] as const satisfies readonly Opt<string>[]

/** Nitko shveyka: daftar necha sahifali */
export const SIGNATURES = [
  { value: '16', label: '16' },
  { value: '24', label: '24' },
] as const satisfies readonly Opt<string>[]

/** Stepler: qayeridan */
export const STAPLE_SIDES = [
  { value: 'ortadan', label: "Örtadan" },
  { value: 'yondan', label: 'Yondan' },
] as const satisfies readonly Opt<string>[]

export const CREASINGS = [
  { value: 'avtomat', label: 'Avtomat' },
  { value: 'ruchnoy', label: 'Ruchnoy' },
] as const satisfies readonly Opt<string>[]

export const READING_SIDES = [
  { value: 'ong', label: "Öng taraf (özbekça)" },
  { value: 'chap', label: 'Çap taraf (arabça)' },
] as const satisfies readonly Opt<string>[]

type V<T extends readonly { value: string }[]> = T[number]['value']

export type BookSpec = {
  title: string
  pages: number | null
  printer: V<typeof PRINTERS> | ''
  bookType: V<typeof BOOK_TYPES> | ''
  format: V<typeof FORMATS> | ''
  paper: V<typeof PAPERS> | ''
  /** Muqova turi (eski buyurtmalar — yumshoq) */
  coverType?: V<typeof COVER_TYPES> | ''
  /** Qattiq muqova: ichki qism yig'ilishi — har doim Nitko şveyka */
  hardBinding?: V<typeof HARD_BINDINGS> | ''
  coverSource: V<typeof COVER_SOURCES> | ''
  coverPaper: V<typeof COVER_PAPERS> | ''
  lamination: V<typeof LAMINATIONS> | ''
  binding: V<typeof BINDINGS> | ''
  /** faqat Termokley */
  stitching?: V<typeof STITCHINGS> | ''
  /** faqat Nitko shveyka */
  signature?: V<typeof SIGNATURES> | ''
  /** faqat Stepler */
  stapleSide?: V<typeof STAPLE_SIDES> | ''
  /** faqat Termokley */
  creasing?: V<typeof CREASINGS> | ''
  readingSide: V<typeof READING_SIDES> | ''
  /** Karishok (koreshok, mm) — dizayner kiritadi */
  spineMm?: number | null
  /** Muqova "Dizayn kerak" bo'lsa — dizayn texnik buyrug'i (majburiy) */
  coverBrief?: string
  /** Dizayn TB uchun audio/video izoh biriktirilgan (fayllar order_files'da, kind 'design') */
  coverBriefMedia?: boolean
  /**
   * "Fayl tayyor": ichki blok mijoz arxividan olingan — dizayner allaqachon booklet qilib tergan fayl.
   * Nitko şveyka / qattiq muqovada faqat shunda fayldagi har bet kitobda 2 sahifa hisoblanadi.
   * A5 esa har doim booklet (isBooklet ga qarang).
   */
  bookletFile?: boolean
  /** Bepul namuna — kitob tekin (narx 0), mijozga sinov uchun */
  freeSample?: boolean
}

export const COVER_BRIEF_MIN = 10

/** Karishok (koreshok, mm) jadvali: har 50 betga */
export const SPINE_TABLE: readonly [pages: number, mm: number][] = [
  [50, 3.5], [100, 6.0], [150, 8.0], [200, 11.2], [250, 13.2], [300, 17.7], [350, 20.2],
  [400, 22.7], [450, 25.2], [500, 28.2], [550, 31], [600, 33], [650, 36], [700, 39],
]

/**
 * Bet sonidan karishok (mm). Jadvaldagi qiymat bo'lmasa: pastki qatordagi qiymat olinadi, so'ng
 * keyingi qator bilan farqi 50 ga bo'linib (1 bet hissasi) ortiqcha betlar soniga ko'paytiriladi.
 * Masalan 217 bet: 11.2 + (13.2 − 11.2) / 50 × 17 = 11.88 → 11.9 mm.
 * 50 dan kam bo'lsa 3.5/50 × bet; 700 dan ko'p bo'lsa oxirgi oraliq (36→39) bo'yicha davom etadi.
 */
export function spineFromPages(pages: number | null | undefined): number | null {
  if (!pages || pages < 1) return null
  const T = SPINE_TABLE
  let mm: number
  if (pages <= T[0][0]) {
    mm = (T[0][1] / T[0][0]) * pages
  } else {
    let i = T.findIndex(([p]) => p > pages) - 1
    if (i < 0) i = T.length - 2 // 700 dan ko'p
    const [p0, m0] = T[i]
    const [p1, m1] = T[i + 1]
    mm = m0 + ((m1 - m0) / (p1 - p0)) * (pages - p0)
  }
  return Math.round(mm * 10) / 10
}

type BookletInput = Pick<BookSpec, 'format'> & { stitching?: BookSpec['stitching']; bookletFile?: boolean; coverType?: BookSpec['coverType'] }

/**
 * Booklet — "Sahifalar" (spec.pages) = PEÇAT betlari; kitob sahifalari (karişok, begovka, narx) = ×2.
 *  • A5 — HAR DOIM booklet (2026-11-26): dizayn jarayonida fayl booklet qilinadi, ikki bet bitta betga
 *    tuşadi va peçat fayli menejer yuklagan PDF dan 2 baravar kam betli böladi. Formada yangi PDF yuklansa
 *    sahifalar avtomatik ÷2 qilinadi (printPagesFromPdf), karişok esa ×2 dan hisoblanadi.
 *  • Nitko şveyka yoki qattiq muqova — faqat "Fayl tayyor" (arxivdagi fayl allaqaçon booklet qilib terilgan).
 */
export function isBooklet(s: BookletInput): boolean {
  if (s.format === 'A5') return true
  return Boolean(s.bookletFile) && (s.stitching === 'nitko' || s.coverType === 'hard')
}
/**
 * PDF dan aniqlangan bet sonidan "Sahifalar" (peçat betlari):
 * A5 va yangi (booklet qilinmagan) fayl — ÷2 (toq bölsa yuqoriga: 95 → 48); boşqa hollarda — özi.
 * Arxivdagi tayyor fayl (fileReady) allaqaçon booklet — bölinmaydi.
 */
export function printPagesFromPdf(pdfPages: number, s: Pick<BookSpec, 'format'>, fileReady: boolean): number {
  return s.format === 'A5' && !fileReady ? Math.ceil(pdfPages / 2) : pdfPages
}
/** Kitobdagi haqiqiy sahifalar soni (booklet bo'lsa ×2) */
export function bookPages(s: BookletInput & Pick<BookSpec, 'pages'>): number | null {
  if (!s.pages || s.pages < 1) return null
  return isBooklet(s) ? s.pages * 2 : s.pages
}
/** Karishok (mm) — kitobning haqiqiy sahifalaridan. Prujinali kitobda karishok yo'q (2026-12-02) — null */
export function spineFromSpec(s: BookletInput & Pick<BookSpec, 'pages'> & { binding?: BookSpec['binding'] }): number | null {
  if (s.binding === 'prujina') return null
  return spineFromPages(bookPages(s))
}

export const EMPTY_BOOK_SPEC: BookSpec = {
  title: '',
  pages: null,
  printer: '',
  bookType: '',
  format: '',
  paper: '',
  coverType: 'soft',
  hardBinding: '',
  coverSource: '',
  coverPaper: '',
  lamination: '',
  binding: '',
  stitching: '',
  signature: '',
  stapleSide: '',
  creasing: '',
  readingSide: '',
  spineMm: null,
  coverBrief: '',
  bookletFile: false,
}

const LISTS = {
  printer: PRINTERS,
  bookType: BOOK_TYPES,
  format: FORMATS,
  paper: PAPERS,
  coverType: COVER_TYPES,
  hardBinding: HARD_BINDINGS,
  coverSource: COVER_SOURCES,
  coverPaper: COVER_PAPERS,
  lamination: LAMINATIONS,
  binding: BINDINGS,
  stitching: STITCHINGS,
  signature: SIGNATURES,
  stapleSide: STAPLE_SIDES,
  creasing: CREASINGS,
  readingSide: READING_SIDES,
} as const
type ListKey = keyof typeof LISTS

export function optionLabel(key: ListKey, value: string | undefined | null): string {
  if (!value) return '—'
  return (LISTS[key] as readonly { value: string; label: string }[]).find((o) => o.value === value)?.label ?? value
}

/** Qattiq muqova — yig'ish tashqi sehda */
export function isHardCover(s: Pick<BookSpec, 'coverType'> | null | undefined) {
  return s?.coverType === 'hard'
}

/** Muqovasiz — faqat ichki blok: muqova bosmasi, laminatsiya, begovka va yig'ish yo'q */
export function isNoCover(s: Pick<BookSpec, 'coverType'> | null | undefined) {
  return s?.coverType === 'none'
}

/** Bosma treklari: muqovasizda faqat ichki blok (Bosma PDF) */
export function tracksFromSpec(s: Pick<BookSpec, 'coverType'> | null | undefined): ('pechat' | 'muqova')[] {
  return isNoCover(s) ? ['pechat'] : ['muqova', 'pechat']
}

/** Prujinada tikish, daftar va begovka bo'lmaydi; Termokleyda — majburiy (qattiq muqovada Termokley yo'q) */
export function usesTermokley(s: Pick<BookSpec, 'binding'> & Partial<Pick<BookSpec, 'coverType'>>) {
  return s.binding === 'termokley' && !isHardCover(s)
}

export type SpecStep = 'book' | 'inner' | 'cover' | 'binding'
export type SpecErrors = Partial<Record<keyof BookSpec, string>>

const REQUIRED = 'Tanlaş majburiy'

/** Bosqich bo'yicha tekshiruv (bo'sh obyekt — xato yo'q) */
export function validateSpecStep(step: SpecStep, s: BookSpec): SpecErrors {
  const e: SpecErrors = {}
  if (step === 'book') {
    if (!s.title.trim()) e.title = 'Kitob nomini kiriting'
    if (!s.pages || s.pages < 1) e.pages = 'Sahifalar sonini kiriting'
    if (!s.format) e.format = REQUIRED
    if (!s.bookType) e.bookType = REQUIRED
    if (!s.readingSide) e.readingSide = REQUIRED
  }
  if (step === 'inner') {
    if (!s.printer) e.printer = REQUIRED
    if (!s.paper) e.paper = REQUIRED
  }
  // Muqovasiz: muqova va yig'ish maydonlari so'ralmaydi
  if ((step === 'cover' || step === 'binding') && isNoCover(s)) return e
  if (step === 'cover') {
    if (!s.coverSource) e.coverSource = REQUIRED
    if (!s.coverPaper) e.coverPaper = REQUIRED
    if (!s.lamination) e.lamination = REQUIRED
    else if (s.lamination === 'none' && !isHardCover(s)) e.lamination = 'Yumşoq muqovada laminatsiya majburiy'
    // Matn (kamida 10 belgi) yoki audio/video izoh — bittasi bo'lishi shart
    if (s.coverSource === 'design' && !s.coverBriefMedia && (s.coverBrief || '').trim().length < COVER_BRIEF_MIN) {
      e.coverBrief = 'Muqova dizayni uçun texnik buyruq yozing (kamida 10 ta belgi) yoki audio/video izoh qöşing'
    }
  }
  if (step === 'binding' && isHardCover(s)) {
    // Qattiq muqova — har doim Nitko şveyka: faqat daftar (16/24) tanlanadi
    if (!s.signature) e.signature = REQUIRED
  } else if (step === 'binding') {
    if (!s.binding) e.binding = REQUIRED
    if (usesTermokley(s)) {
      if (!s.stitching) e.stitching = REQUIRED
      if (s.stitching === 'nitko' && !s.signature) e.signature = REQUIRED
      if (s.stitching === 'stepler' && !s.stapleSide) e.stapleSide = REQUIRED
    }
  }
  return e
}

export function validateSpec(s: BookSpec): SpecErrors {
  return {
    ...validateSpecStep('book', s),
    ...validateSpecStep('inner', s),
    ...validateSpecStep('cover', s),
    ...validateSpecStep('binding', s),
  }
}

/** Saqlashdan oldin: tanlangan muqovalash usuliga tegishli bo'lmagan maydonlarni tozalaydi */
export function normalizeSpec(s: BookSpec): BookSpec {
  const out: BookSpec = { ...s, title: s.title.trim() }
  out.coverBrief = s.coverSource === 'design' ? (s.coverBrief || '').trim() : ''
  out.coverBriefMedia = s.coverSource === 'design' ? Boolean(s.coverBriefMedia) : false
  // Begovka faqat ruchnoy — avtomat/ruchnoy tanlovi saqlanmaydi
  out.creasing = ''
  out.coverType = s.coverType === 'hard' || s.coverType === 'none' ? s.coverType : 'soft'
  if (isNoCover(out)) {
    // Faqat ichki blok: muqova va yig'ish ma'lumotlari saqlanmaydi
    out.coverSource = ''
    out.coverPaper = ''
    out.lamination = ''
    out.coverBrief = ''
    out.coverBriefMedia = false
    out.binding = ''
    out.stitching = ''
    out.signature = ''
    out.stapleSide = ''
    out.hardBinding = ''
    return out
  }
  if (isHardCover(out)) {
    // Qattiq muqova: Termokley/Prujina va yumshoq muqova tikishi yo'q; ichki qism — har doim Nitko şveyka
    out.binding = ''
    out.stitching = ''
    out.stapleSide = ''
    out.hardBinding = 'nitko'
    return out
  }
  out.hardBinding = ''
  if (out.lamination === 'none') out.lamination = ''
  if (!usesTermokley(s)) {
    out.stitching = ''
    out.signature = ''
    out.stapleSide = ''
  } else {
    if (s.stitching !== 'nitko') out.signature = ''
    if (s.stitching !== 'stepler') out.stapleSide = ''
  }
  return out
}

/**
 * Bosmadan keyingi jarayonlar spetsifikatsiyadan (ketma-ketligi — workflow.ts → POSTPRESS_DEPS):
 *  • 1-qirqiş — A5 va B5; A4 — faqat Prujinada (Termokley A4 qirqilmaydi);
 *  • Tikiş — Termokleyda tikiş usuli tanlangan bo'lsa;
 *  • Laminatsiya → Begovka (Begovka faqat Termokleyda);
 *  • Termokley → 2-qirqiş (barcha o'lchamlar);  Prujina — 2-qirqişsiz;
 *  • Qadoqlaş — har doim.
 */
/** Begovka shundan yupqa karishokda kerak emas (mm) */
export const BEGOVKA_MIN_SPINE_MM = 5

/**
 * Muqova qoğozining eni (mm) — begovka mashinasiga qöyiladigan tomoni.
 * A3++ hali aniqlanmagan (null): begovka "—" körinadi, qöldan hisoblanadi.
 */
export const COVER_PAPER_WIDTH_MM: Record<Exclude<BookSpec['coverPaper'], ''>, number | null> = {
  a3_250: 420,
  a3p_250: 440,
  a3pp_250: null,
  a4_260: 297,
  a3_135: 420,
  a3p_135: 440,
}
/** Begovka mashinasi suriluvi (mm) — natijaga doim qöşiladi */
export const BEGOVKA_OFFSET_MM = 8

/**
 * Begovka (mm) — mashinaga yoziladigan qiymat:
 *   qoğoz eni / 2  (qoğoz markazi)  +  karişok / 2  (karişok markazi)  +  8
 * Masalan A3+ (440), karişok 12 → 220 + 6 + 8 = 234 mm.
 * Qoğoz eni yoki karişok nomalum bölsa — null.
 */
export function begovkaMm(coverPaper: string | null | undefined, spineMm: number | null | undefined): number | null {
  const w = coverPaper ? COVER_PAPER_WIDTH_MM[coverPaper as keyof typeof COVER_PAPER_WIDTH_MM] : null
  if (w == null || spineMm == null || !Number.isFinite(spineMm)) return null
  return Math.round((w / 2 + spineMm / 2 + BEGOVKA_OFFSET_MM) * 10) / 10
}

/** Begovka kerakmi: har bir muqova o'tadi, faqat karishok 5 mm dan kichik bo'lsa — yo'q (karishok noma'lum bo'lsa — bor).
 *  Prujina — begovka YO'Q: old va orqa muqova alohida varaq, bukiladigan joy yo'q (egasi, 2026-11-30). */
export function needsBegovka(s: Pick<BookSpec, 'spineMm' | 'pages'> & Partial<BookSpec>): boolean {
  if (s.binding === 'prujina') return false
  const mm = s.spineMm ?? spineFromSpec(s as BookSpec)
  return mm == null || mm >= BEGOVKA_MIN_SPINE_MM
}

export function postpressFromSpec(s: BookSpec): PostpressOp[] {
  const ops: PostpressOp[] = []
  // Qattiq muqova: bizda faqat muqova laminatsiyasi (A4 dan boshqa, tanlangan bo'lsa), keyin Tashqi seh (yig'ish),
  // qaytgach — Qadoqlaş. Qirqish, tikish, begovka, termokley bizda emas
  // Muqovasiz: faqat ichki blok — A5/B5 qirqiladi (A4 qirqilmaydi), keyin qadoqlash
  if (isNoCover(s)) {
    if (s.format === 'A5' || s.format === 'B5') ops.push('rezka1')
    ops.push('qadoqlash')
    return ops
  }
  if (isHardCover(s)) {
    if (s.lamination && s.lamination !== 'none' && s.format !== 'A4') ops.push('laminatsiya')
    ops.push('tashqi', 'qadoqlash')
    return ops
  }
  // 1-qirqiş: A5, B5 — har doim; A4 — Prujina bo'lsa (ichki qism ham qirqiladi)
  if (s.format === 'A5' || s.format === 'B5' || (s.format === 'A4' && s.binding === 'prujina')) ops.push('rezka1')
  if (usesTermokley(s) && s.stitching) ops.push('tikish')
  if (s.lamination) ops.push('laminatsiya')
  if (needsBegovka(s)) ops.push('begovka')
  // Stepler o'rtadan (skrepka bilan o'rtadan tikilgan daftar) — yelimlanmaydi: Termokley bosqichi yo'q,
  // faqat 2-qirqish (egasi, 2026-11-27). Stepler yondan va Nitko shveyka — Termokley bor
  const saddleStitched = s.stitching === 'stepler' && s.stapleSide === 'ortadan'
  if (s.binding === 'termokley') ops.push(...(saddleStitched ? ['rezka' as const] : ['termokley' as const, 'rezka' as const]))
  if (s.binding === 'prujina') ops.push('prujina')
  ops.push('qadoqlash')
  return ops
}

/** Kanban kartasi uchun qisqa satr: "A5 · Riso 9150 · Termokley · Glyans" */
export function specChips(s: Partial<BookSpec> | null | undefined): string[] {
  if (!s) return []
  return [
    s.freeSample ? 'Bepul namuna' : '',
    isHardCover(s as BookSpec) ? 'Qattiq muqova' : '',
    isNoCover(s as BookSpec) ? 'Muqovasiz' : '',
    s.format || '',
    s.printer ? optionLabel('printer', s.printer) : '',
    s.binding ? optionLabel('binding', s.binding) : '',
    s.hardBinding ? optionLabel('hardBinding', s.hardBinding) : '',
    s.lamination && s.lamination !== 'none' ? optionLabel('lamination', s.lamination) : '',
  ].filter(Boolean)
}

/** Serverda kelgan JSON'ni xavfsiz BookSpec'ga aylantiradi (noma'lum qiymatlar tashlanadi) */
export function parseSpec(raw: unknown): BookSpec {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  const pick = <K extends ListKey>(key: K): string => {
    const v = typeof r[key] === 'string' ? (r[key] as string) : ''
    return (LISTS[key] as readonly { value: string }[]).some((o) => o.value === v) ? v : ''
  }
  const pages = Number(r.pages)
  const spine = r.spineMm === null || r.spineMm === undefined || r.spineMm === '' ? null : Number(r.spineMm)
  return normalizeSpec({
    title: typeof r.title === 'string' ? r.title.slice(0, 200) : '',
    pages: Number.isFinite(pages) && pages > 0 ? Math.floor(pages) : null,
    printer: pick('printer') as BookSpec['printer'],
    bookType: pick('bookType') as BookSpec['bookType'],
    format: pick('format') as BookSpec['format'],
    paper: pick('paper') as BookSpec['paper'],
    coverType: (pick('coverType') || 'soft') as BookSpec['coverType'],
    hardBinding: pick('hardBinding') as BookSpec['hardBinding'],
    coverSource: pick('coverSource') as BookSpec['coverSource'],
    coverPaper: pick('coverPaper') as BookSpec['coverPaper'],
    lamination: pick('lamination') as BookSpec['lamination'],
    binding: pick('binding') as BookSpec['binding'],
    stitching: pick('stitching') as BookSpec['stitching'],
    signature: pick('signature') as BookSpec['signature'],
    stapleSide: pick('stapleSide') as BookSpec['stapleSide'],
    creasing: pick('creasing') as BookSpec['creasing'],
    readingSide: pick('readingSide') as BookSpec['readingSide'],
    spineMm: spine !== null && Number.isFinite(spine) && spine > 0 && spine < 500 ? Math.round(spine * 10) / 10 : null,
    coverBrief: typeof r.coverBrief === 'string' ? r.coverBrief.slice(0, 4000) : '',
    coverBriefMedia: r.coverBriefMedia === true,
    bookletFile: r.bookletFile === true,
    freeSample: r.freeSample === true,
  })
}
