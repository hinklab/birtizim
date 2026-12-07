'use client'

import { createContext, useContext } from 'react'

/** Serverda tayyorlangan birinchi Kanban ma'lumoti — sahifa ochilishi bilan kartalar darhol chiqadi */
export type InitialBoard = { orders: any[]; generatedAt?: number } | null

const InitialBoardContext = createContext<InitialBoard>(null)
export const InitialBoardProvider = InitialBoardContext.Provider
export function useInitialBoard() {
  return useContext(InitialBoardContext)
}

// ── Brauzer xotirasidagi (router cache) eski nusxa ──────────────────────────────────────────
// Kartaga kirib "orqaga" qaytilganda Next.js taxtani serverdan qayta so'ramay, avvalgi HTML/ma'lumotni
// qayta ko'rsatadi. Bir xil nusxa ikkinchi marta ko'rsatilsa — u eskirgan, taxta qayta so'raladi.
const seenBoards = new Set<number>()
/** true — bu server nusxasi avval ham ko'rsatilgan (ya'ni eskirgan bo'lishi mumkin) */
export function isReplayedBoard(board: InitialBoard): boolean {
  const at = board?.generatedAt
  if (!at) return false
  if (seenBoards.has(at)) return true
  seenBoards.add(at)
  return false
}

// ── Yaqinda drag bilan ko'chirilgan kartalar ────────────────────────────────────────────────
// Karta ko'chirilib, darhol uning ichiga kirilsa: saqlash so'rovi hali tugamagan yoki qaytishda eski nusxa
// ko'rsatilgan bo'lishi mumkin. Shu kartalarning yangi bosqichi bir daqiqa eslab qolinadi va eski ma'lumot
// ularni orqaga qaytarmaydi. Server yangi bosqichni qaytarishi bilan yozuv o'chadi.
const PENDING_TTL_MS = 60_000
const HIDDEN_STAGES = new Set(['delivered', 'cancelled'])
const pendingMoves = new Map<string, { stage: string; at: number }>()

export function rememberStageMove(orderId: string, stage: string) {
  pendingMoves.set(orderId, { stage, at: Date.now() })
}
export function forgetStageMove(orderId: string) {
  pendingMoves.delete(orderId)
}
export function applyPendingMoves<T extends { id: string; stage?: any }>(orders: T[]): T[] {
  if (pendingMoves.size === 0) return orders
  const now = Date.now()
  const out: T[] = []
  for (const o of orders) {
    const p = pendingMoves.get(o.id)
    if (!p) { out.push(o); continue }
    if (now - p.at > PENDING_TTL_MS || o.stage === p.stage) {
      pendingMoves.delete(o.id) // server yetib oldi (yoki muddat o'tdi)
      out.push(o)
      continue
    }
    if (HIDDEN_STAGES.has(p.stage)) continue // topshirilgan/bekor — taxtada ko'rinmaydi
    out.push({ ...o, stage: p.stage })
  }
  return out
}
