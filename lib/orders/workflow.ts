// Kanban v2 ish jarayoni qoidalari — server va brauzer ikkalasi ham shu fayldan foydalanadi.
//
// Buyurtmalar:              PDF buyurtma (reception) | Dizayn TB (design)
// Bosma jarayoni:           Dizayn TY (design_ready) | Bosma PDF | Bosma Muqova (print)
// Bosmadan keyingi jarayon: 1-qirqiş | Tikiş | Laminatsiya | Begovka | Termokley | Prujina | 2-qirqiş | Tashqi seh | Qadoqlaş (cutting)
//   (Qattiq muqova: bosma → Laminatsiya (A4 dan boshqa, tanlansa) → Tashqi seh (yig'ish tashqarida) → Qadoqlaş)
//   (ketma-ketlik: POSTPRESS_DEPS — har bir ish o'zidan oldingilari tugagach ochiladi)
//   (qaysilari kerakligi kitob texnik ko'rsatkichidan aniqlanadi — lib/orders/bookSpec.ts)
// Tayyor (ready) → menejer Arxivga (delivered) o'tkazadi.

import type { OrderStage } from '@/lib/types'
import { hasFeature } from '@/lib/company/features'

export const PRINT_TRACKS = ['pechat', 'muqova'] as const
export type PrintTrack = (typeof PRINT_TRACKS)[number]
export const PRINT_TRACK_LABELS: Record<PrintTrack, string> = { pechat: 'Bosma PDF', muqova: 'Bosma Muqova' }

// Tartib — Kanban ustunlari tartibi. "rezka" — 2-qirqiş (kitob tayyor bo'lgach), "rezka1" — 1-qirqiş (bosmadan keyin: A5, B5; A4 — Prujinada)
export const POSTPRESS_OPS = ['rezka1', 'tikish', 'laminatsiya', 'begovka', 'termokley', 'prujina', 'rezka', 'tashqi', 'qadoqlash'] as const
export type PostpressOp = (typeof POSTPRESS_OPS)[number]
export const POSTPRESS_LABELS: Record<PostpressOp, string> = {
  rezka1: '1-qirqiş',
  tikish: 'Tikiş',
  laminatsiya: 'Laminatsiya',
  begovka: 'Begovka',
  termokley: 'Termokley',
  prujina: 'Prujina',
  rezka: '2-qirqiş',
  tashqi: 'Tashqi seh',
  qadoqlash: 'Qadoqlaş',
}
/** Yangi kitob buyurtmasida oldindan belgilanadigan jarayonlar */
export const DEFAULT_BOOK_POSTPRESS: PostpressOp[] = ['termokley', 'rezka', 'qadoqlash']

export type IntakeType = 'pdf' | 'design'
export type CustomerSegment = 'b2b' | 'b2c'

export type WorkflowOrder = {
  stage?: string | null
  /** 'main' (asosiy yönaliş; 2026-12-10 gacha 'factory') | 'uv' (UV pechat, 2026-12-07) */
  line?: string | null
  intake_type?: string | null
  tracks_expected?: string[] | null
  tracks_done?: string[] | null
  postpress_expected?: string[] | null
  postpress_done?: string[] | null
  customer_segment?: string | null
  client?: { type?: string | null } | null
}

export function isPrintTrack(v: string): v is PrintTrack {
  return (PRINT_TRACKS as readonly string[]).includes(v)
}
export function isPostpressOp(v: string): v is PostpressOp {
  return (POSTPRESS_OPS as readonly string[]).includes(v)
}

/** Bosma treklari (bo'sh bo'lsa — faqat ichki blok) */
export function expectedPrintTracks(o: WorkflowOrder): PrintTrack[] {
  const t = (o.tracks_expected || []).filter(isPrintTrack)
  return t.length ? t : ['pechat']
}
export function pendingPrintTracks(o: WorkflowOrder): PrintTrack[] {
  const done = new Set(o.tracks_done || [])
  return expectedPrintTracks(o).filter((t) => !done.has(t))
}

/** Bosmadan keyingi jarayonlar ro'yxati (kitob bo'lmasa — bo'sh) */
export function expectedPostpress(o: WorkflowOrder): PostpressOp[] {
  return (o.postpress_expected || []).filter(isPostpressOp)
}
/**
 * Kanban'da ko'rsatish uchun: "cutting" bosqichidagi, lekin jarayonlari belgilanmagan eski buyurtmalar
 * "Qadoqlash" ustunida turadi.
 */
export function boardPostpress(o: WorkflowOrder): PostpressOp[] {
  const e = expectedPostpress(o)
  return e.length ? e : ['qadoqlash']
}
export function pendingPostpress(o: WorkflowOrder): PostpressOp[] {
  const done = new Set(o.postpress_done || [])
  return boardPostpress(o).filter((op) => !done.has(op))
}

/**
 * Har bir bosmadan keyingi ish nimadan keyin keladi (bosma ishlari va boshqa ishlar).
 * Buyurtmada YO'Q ishlar hisobga olinmaydi (masalan A4 da 1-qirqiş yo'q — Tikiş to'g'ridan-to'g'ri bosmadan keyin).
 *   Ichki blok: Bosma PDF → 1-qirqiş (A5/B5) → Tikiş
 *   Muqova:     Bosma Muqova → Laminatsiya → Begovka
 *   Termokley / Prujina — ikkala yo'l tugagach; Termokley → 2-qirqiş → Qadoqlaş; Prujina → Qadoqlaş
 */
export const POSTPRESS_DEPS: Record<PostpressOp, (PrintTrack | PostpressOp)[]> = {
  rezka1: ['pechat'],
  tikish: ['pechat', 'rezka1'],
  laminatsiya: ['muqova'],
  begovka: ['muqova', 'laminatsiya'],
  termokley: ['pechat', 'muqova', 'rezka1', 'tikish', 'laminatsiya', 'begovka'],
  prujina: ['pechat', 'muqova', 'rezka1', 'tikish', 'laminatsiya', 'begovka'],
  rezka: ['pechat', 'muqova', 'termokley', 'prujina', 'tikish', 'laminatsiya', 'begovka', 'rezka1'],
  // Qattiq muqova: ichki qism va muqova (laminatsiyadan keyin) tashqi sehga yig'ishga beriladi
  tashqi: ['pechat', 'muqova', 'laminatsiya'],
  qadoqlash: ['pechat', 'muqova', 'rezka1', 'tikish', 'laminatsiya', 'begovka', 'termokley', 'prujina', 'rezka', 'tashqi'],
}

/** Shu ish uchun hali bajarilmagan oldingi ishlar (buyurtmada bor bo'lganlaridan) */
export function postpressBlockers(o: WorkflowOrder, op: PostpressOp): (PrintTrack | PostpressOp)[] {
  const printExpected = expectedPrintTracks(o)
  const postExpected = expectedPostpress(o)
  const done = new Set([...(o.tracks_done || []), ...(o.postpress_done || [])])
  // "Bosmadan keyingi" bosqichiga o'tgan buyurtmada bosma o'tilgan hisoblanadi (qo'lda surilgan bo'lsa ham) —
  // aks holda karta hech qaysi ustunga tushmay yo'qolib qolardi
  const printPassed = (o.stage || 'design') === 'cutting'
  return POSTPRESS_DEPS[op].filter((d) => {
    const inOrder = isPrintTrack(d) ? !printPassed && printExpected.includes(d) : postExpected.includes(d as PostpressOp)
    return inOrder && !done.has(d)
  })
}

/** Ishni boshlasa bo'ladimi: "print" yoki "cutting" bosqichida va oldingi ishlari tugagan */
export function postpressReady(o: WorkflowOrder, op: PostpressOp): boolean {
  const stage = o.stage || 'design'
  if (stage !== 'print' && stage !== 'cutting') return false
  return postpressBlockers(o, op).length === 0
}

/** "Avval Laminatsiya bajarilishi kerak" kabi xabar */
export function postpressBlockedMessage(o: WorkflowOrder, op: PostpressOp): string {
  const names = postpressBlockers(o, op).map((d) =>
    isPrintTrack(d) ? PRINT_TRACK_LABELS[d] : POSTPRESS_LABELS[d as PostpressOp])
  return names.length ? `Avval ${names.join(', ')} bajarilişi kerak` : ''
}

/** Buyurtmaning keyingi bosqichi (oddiy xodim uchun yagona ruxsat etilgan oldinga o'tish) */
export function nextStageFor(o: WorkflowOrder): OrderStage | null {
  // Oddiy oqim (kitob qo'shimchasi yo'q kompaniya, UV emas): bosma va seh yo'q — har qanday ish bosqichidan Tayyorga.
  // Oraliq qadamlar admin qo'shgan erkin ustunlarda (bosqich o'zgarmaydi — orders.board_column)
  if (isSimpleFlow(o)) {
    const st = o.stage || 'reception'
    if (st === 'ready') return 'delivered'
    return st === 'delivered' || st === 'cancelled' ? null : 'ready'
  }
  switch (o.stage || 'design') {
    case 'reception':
      // "Dizayn TB" ustuni olib tashlangan — dizayn ishi Dizayn TY'da
      return 'design_ready'
    case 'design':
      return 'design_ready'
    case 'design_ready':
      return 'print'
    case 'print':
      return expectedPostpress(o).length ? 'cutting' : 'ready'
    case 'cutting':
      return 'ready'
    case 'ready':
      return 'delivered'
    default:
      return null
  }
}

/** Oddiy oqim: kompaniyada kitob qo'shimchasi (mes_books) yo'q va buyurtma UV emas. Serverda — syncCompanyFeatures() dan keyin */
export function isSimpleFlow(o: { line?: string | null } | null | undefined): boolean {
  return !hasFeature('mes_books') && o?.line !== 'uv'
}

/** UV pechat buyurtmasi (2026-12-07): kitob emas — PDF buyurtma / Dizayn → UV → Tayyor; bosma treklari va sehi yöq */
export const isUvOrder = (o: { line?: string | null } | null | undefined) => o?.line === 'uv'
export const UV_LABEL = 'UV pechat'

/** B2B / B2C: buyurtmadagi belgi, bo'lmasa mijoz turidan (kompaniya → B2B) */
export function segmentOf(o: WorkflowOrder): CustomerSegment | null {
  if (o.customer_segment === 'b2b' || o.customer_segment === 'b2c') return o.customer_segment
  if (!o.client) return null
  return o.client.type === 'company' ? 'b2b' : 'b2c'
}

export const STAGE_LABELS: Record<OrderStage, string> = {
  reception: 'PDF buyurtma',
  design: 'Dizayn TB',
  design_ready: 'Dizayn TY',
  print: 'Bosma',
  cutting: 'Bosmadan keyingi jarayon',
  ready: 'Tayyor',
  delivered: 'Arxiv',
  cancelled: 'Bekor qilingan',
}
