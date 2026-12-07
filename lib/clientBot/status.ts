// Mijozga ko'rinadigan buyurtma holati (batafsil): har bir jarayon ✅ bajarildi / 🔄 hozir / ⏳ navbatda.
// Ichki nomlar (Dizayn TB, Bosma PDF ...) mijozga tushunarli nomlarga almashtiriladi.

import {
  boardPostpress, expectedPostpress, expectedPrintTracks, postpressReady,
  type PostpressOp, type PrintTrack,
} from '@/lib/orders/workflow'

export type ClientOrder = {
  id: string
  order_number: string | null
  order_name?: string | null
  stage: string | null
  intake_type?: string | null
  tracks_expected?: string[] | null
  tracks_done?: string[] | null
  postpress_expected?: string[] | null
  postpress_done?: string[] | null
  quantity?: number | null
  deadline?: string | null
  order_items?: { name: string | null; quantity: number | null }[] | null
}

const TRACK_NAMES: Record<PrintTrack, string> = { pechat: 'Içki blok bosmasi', muqova: 'Muqova bosmasi' }
const OP_NAMES: Record<PostpressOp, string> = {
  rezka1: 'Qirqiş',
  tikish: 'Tikiş',
  laminatsiya: 'Laminatsiya',
  begovka: 'Bukiş çizig\'i (begovka)',
  termokley: 'Yelimlaş (termokley)',
  prujina: 'Prujina',
  rezka: 'Yakuniy qirqiş',
  tashqi: "Qattiq muqova yiğiş (tashqi seh)",
  qadoqlash: 'Qadoqlaş',
}

const DONE = '✅'
const NOW = '🔄'
const WAIT = '⏳'

type Phase = 'files' | 'print' | 'post' | 'ready' | 'delivered' | 'cancelled'

function phaseOf(o: ClientOrder): Phase {
  switch (o.stage || 'reception') {
    case 'print': return 'print'
    case 'cutting': return 'post'
    case 'ready': return 'ready'
    case 'delivered': return 'delivered'
    case 'cancelled': return 'cancelled'
    default: return 'files'
  }
}

/** Qisqa holat (ro'yxat sarlavhasi uchun) */
export function shortStatus(o: ClientOrder): string {
  switch (phaseOf(o)) {
    case 'files': return o.stage === 'design_ready' ? '🖨 Bosmaga tayyorlanmoqda' : o.intake_type === 'design' ? '🎨 Dizayn tayyorlanmoqda' : '📄 Fayl tekşirilmoqda'
    case 'print': return '🖨 Bosmada'
    case 'post': return '🛠 Işlov berilmoqda'
    case 'ready': return '🎉 Tayyor — olib ketişingiz mumkin'
    case 'delivered': return '📦 Topşirilgan'
    case 'cancelled': return '❌ Bekor qilingan'
  }
}

export function bookName(o: ClientOrder): string {
  return o.order_items?.[0]?.name || o.order_name || 'Buyurtma'
}

function qty(o: ClientOrder): number | null {
  return o.order_items?.[0]?.quantity || o.quantity || null
}

/** Batafsil jarayonlar ro'yxati (HTML'siz oddiy matn — chaqiruvchi esc() qiladi) */
export function timelineLines(o: ClientOrder): string[] {
  const phase = phaseOf(o)
  if (phase === 'cancelled') return ['❌ Buyurtma bekor qilingan']
  const order: Phase[] = ['files', 'print', 'post', 'ready']
  const idx = phase === 'delivered' ? order.length : order.indexOf(phase)
  const mark = (p: Phase) => {
    const i = order.indexOf(p)
    return i < idx ? DONE : i === idx ? NOW : WAIT
  }
  const tracksDone = new Set(o.tracks_done || [])
  const postDone = new Set(o.postpress_done || [])
  const tracks = expectedPrintTracks(o)
  const ops = phase === 'post' ? boardPostpress(o) : expectedPostpress(o)

  const lines: string[] = [`${DONE} Buyurtma qabul qilindi`]
  lines.push(`${mark('files')} ${o.intake_type === 'design' ? 'Dizayn tayyorlaş' : 'Fayllarni tekşiriş va tayyorlaş'}`)

  lines.push(`${mark('print')} Bosma`)
  for (const t of tracks) {
    const m = idx > order.indexOf('print') || tracksDone.has(t) ? DONE : phase === 'print' ? NOW : WAIT
    lines.push(`      ${m} ${TRACK_NAMES[t]}`)
  }

  if (ops.length) {
    // Bosma tugamasdan ham ba'zi işlar (masalan laminatsiya) boşlanişi mumkin — shunda bu bosqich ham "hozir"
    const anyPostStarted = ops.some((op) => postDone.has(op) || postpressReady(o, op))
    const postMark = phase === 'print' && anyPostStarted ? NOW : mark('post')
    lines.push(`${postMark} Bosmadan keyingi işlov`)
    for (const op of ops) {
      const m = idx > order.indexOf('post') || postDone.has(op) ? DONE
        : (phase === 'print' || phase === 'post') && postpressReady(o, op) ? NOW : WAIT
      lines.push(`      ${m} ${OP_NAMES[op]}`)
    }
  }

  lines.push(`${phase === 'ready' ? '🎉' : mark('ready')} Tayyor`)
  if (phase === 'delivered') lines.push(`${DONE} Topşirildi`)
  return lines
}

/** Holat kaliti: o'zgarmasa mijozga qayta xabar yuborilmaydi */
export function statusKey(o: ClientOrder): string {
  const done = [...(o.tracks_done || []), ...(o.postpress_done || [])].sort().join(',')
  return `${o.stage || 'reception'}|${done}`
}

/** Bitta buyurtma kartasi (Telegram HTML) */
export function orderCardHtml(o: ClientOrder, esc: (s: unknown) => string): string {
  const q = qty(o)
  const head = `📘 <b>${esc(bookName(o))}</b>`
  const meta = [o.order_number ? `№ ${esc(o.order_number)}` : null, q ? `${q} dona` : null].filter(Boolean).join(' · ')
  return [head, meta, '', ...timelineLines(o).map(esc)].filter((l, i) => !(i === 1 && !l)).join('\n')
}

/** Bitta işning mijozga tushunarli nomi (pechat, muqova, laminatsiya ...) */
export function stepName(k: string): string {
  return (TRACK_NAMES as Record<string, string>)[k] || (OP_NAMES as Record<string, string>)[k] || k
}

/** Buyurtma sarlavhasi (bitta qator): kitob nomi · № · dona */
export function orderHeadHtml(o: ClientOrder, esc: (s: unknown) => string): string {
  const q = qty(o)
  const meta = [o.order_number ? `№ ${esc(o.order_number)}` : null, q ? `${q} dona` : null].filter(Boolean).join(' · ')
  return `📘 <b>${esc(bookName(o))}</b>${meta ? `\n${meta}` : ''}`
}

/**
 * Oldingi holat kalitidan yangisiga o'tişda — har bir hodisa uçun ALOHIDA qisqa xabar.
 * prevKey yo'q bo'lsa — "qabul qilindi" xabari. Hodisa topilmasa — bo'ş ro'yxat.
 */
export function stepMessagesHtml(o: ClientOrder, prevKey: string | null, esc: (s: unknown) => string): string[] {
  const head = orderHeadHtml(o, esc)
  if (!prevKey) return [`🆕 <b>Buyurtmangiz qabul qilindi</b>\n\n${head}\n\nHozirgi holat: ${esc(shortStatus(o))}`]

  const [prevStage, prevDoneRaw = ''] = prevKey.split('|')
  const prevDone = new Set(prevDoneRaw.split(',').filter(Boolean))
  const out: string[] = []

  // Bajarilgan işlar — har biri alohida, buyurtmadagi tartibda
  const order = [...expectedPrintTracks(o), ...expectedPostpress(o)] as string[]
  const nowDone = [...(o.tracks_done || []), ...(o.postpress_done || [])]
  const fresh = nowDone.filter((k) => !prevDone.has(k))
  fresh.sort((a, b) => (order.indexOf(a) + 1 || 99) - (order.indexOf(b) + 1 || 99))
  for (const k of fresh) out.push(`✅ <b>${esc(stepName(k))}</b> bajarildi\n\n${head}`)

  // Bosqiç o'zgarişi
  const stage = o.stage || 'reception'
  if (stage !== (prevStage || 'reception')) {
    const prevShort = shortStatus({ ...o, stage: prevStage || 'reception' })
    const nowShort = shortStatus(o)
    if (stage === 'ready') out.push(`🎉 <b>Buyurtmangiz tayyor!</b> Olib ketişingiz mumkin.\n\n${head}`)
    else if (nowShort !== prevShort) out.push(`🔔 <b>Yangi bosqiç:</b> ${esc(nowShort)}\n\n${head}`)
  }
  return out
}
