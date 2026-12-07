// Admin Kanban'da kartani ISTALGAN USTUNGA sudrab ko'chiradi (2026-12-03, egasi talabi).
// Ustun bosqichdan aniqroq: "Bosmadan keyingi" ning hamma ustunlari bitta 'cutting' bosqichida, ular orasida
// buyurtmaning qayerda turishi tracks_done / postpress_done dan hisoblanadi (lib/orders/workflow.ts).
// Bu fayl ustun kalitidan buyurtmaning yangi holatini hisoblaydi — server ham, brauzer ham (optimistik) ishlatadi.
//
// Qoida (N — maqsad ustunning işi):
//  • N ning oldingi işlari (POSTPRESS_DEPS, buyurtmada bor bölganlari) "bajarildi" bo'ladi — ballsiz;
//  • N va undan keyin keladigan (unga bog'liq) işlar "bajarilmagan" bo'ladi — ular uçun berilgan ballar bekor qilinadi;
//  • parallel işlar (masalan Tikiş ga köçirilganda Laminatsiya) özgarmaydi.

import type { OrderStage } from '@/lib/types'
import {
  POSTPRESS_DEPS,
  POSTPRESS_OPS,
  PRINT_TRACKS,
  expectedPostpress,
  expectedPrintTracks,
  isPostpressOp,
  isPrintTrack,
  type PostpressOp,
  type PrintTrack,
  type WorkflowOrder,
} from '@/lib/orders/workflow'

export const ADMIN_PLAIN_COLUMNS = ['reception', 'design_ready', 'ready'] as const

/** Ustun kaliti: 'reception' | 'design_ready' | 'ready' | 'print-<trek>' | 'post-<iş>' */
export function parseAdminColumn(key: string): { stage: OrderStage; node: PrintTrack | PostpressOp | null } | null {
  if ((ADMIN_PLAIN_COLUMNS as readonly string[]).includes(key)) return { stage: key as OrderStage, node: null }
  if (key.startsWith('print-')) {
    const t = key.slice(6)
    return isPrintTrack(t) ? { stage: 'print', node: t } : null
  }
  if (key.startsWith('post-')) {
    const op = key.slice(5)
    return isPostpressOp(op) ? { stage: 'cutting', node: op } : null
  }
  return null
}

/** N dan keyin keladigan (unga tranzitiv bog'liq) bosmadan keyingi işlar */
function dependentsOf(node: string): Set<PostpressOp> {
  const out = new Set<PostpressOp>()
  let grew = true
  while (grew) {
    grew = false
    for (const op of POSTPRESS_OPS) {
      if (out.has(op)) continue
      const deps = POSTPRESS_DEPS[op] as string[]
      if (deps.includes(node) || deps.some((d) => out.has(d as PostpressOp))) { out.add(op); grew = true }
    }
  }
  return out
}

export type AdminMovePlan = {
  stage: OrderStage
  tracks_expected: string[]
  tracks_done: string[]
  postpress_expected: string[]
  postpress_done: string[]
  /** Endi "bajarilmagan" bo'lgan işlar — ular uçun berilgan ballar bekor qilinadi */
  reopened: string[]
}

export function adminMovePlan(o: WorkflowOrder, columnKey: string): AdminMovePlan | null {
  const col = parseAdminColumn(columnKey)
  if (!col) return null
  const oldTracks = new Set(o.tracks_done || [])
  const oldPost = new Set(o.postpress_done || [])
  let tracksExpected = [...(o.tracks_expected || [])]
  let postExpected = [...(o.postpress_expected || [])]
  let tracks = new Set<string>(oldTracks)
  let post = new Set<string>(oldPost)
  let stage: OrderStage = col.stage

  if (col.stage === 'reception' || col.stage === 'design_ready') {
    // Dizaynga qaytdi — kitob qayta bosiladi, hamma iş yana belgilanadi
    tracks = new Set()
    post = new Set()
  } else if (col.stage === 'ready') {
    // Tayyor — barcha işlar bajarilgan hisoblanadi (bajarilmaganlari ballsiz)
    for (const t of expectedPrintTracks(o)) tracks.add(t)
    for (const op of expectedPostpress(o)) post.add(op)
  } else if (col.node && isPrintTrack(col.node)) {
    const t = col.node
    if (!expectedPrintTracks(o).includes(t)) tracksExpected = Array.from(new Set([...expectedPrintTracks(o), t]))
    tracks.delete(t)
    for (const op of Array.from(dependentsOf(t))) post.delete(op)
    stage = 'print'
  } else if (col.node && isPostpressOp(col.node)) {
    const op = col.node
    if (!postExpected.includes(op)) postExpected = [...postExpected, op]
    const printExp = expectedPrintTracks({ ...o, tracks_expected: tracksExpected })
    for (const d of POSTPRESS_DEPS[op]) {
      if (isPrintTrack(d)) { if (printExp.includes(d)) tracks.add(d) }
      else if (postExpected.includes(d)) post.add(d)
    }
    post.delete(op)
    for (const dep of Array.from(dependentsOf(op))) post.delete(dep)
    // Bosma treklari hammasi bajarilgan bo'lsa — "Bosmadan keyingi"; aks holda bosma davom etadi (parallel)
    stage = printExp.every((t) => tracks.has(t)) ? 'cutting' : 'print'
  } else {
    return null
  }

  const reopened = [
    ...Array.from(oldTracks).filter((t) => !tracks.has(t)),
    ...Array.from(oldPost).filter((t) => !post.has(t)),
  ]
  return {
    stage,
    tracks_expected: tracksExpected,
    tracks_done: (PRINT_TRACKS.filter((t) => tracks.has(t)) as string[]).concat(Array.from(tracks).filter((t) => !isPrintTrack(t))),
    postpress_expected: postExpected,
    postpress_done: (POSTPRESS_OPS.filter((p) => post.has(p)) as string[]).concat(Array.from(post).filter((p) => !isPostpressOp(p))),
    reopened,
  }
}
