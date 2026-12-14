import 'server-only'
import { NextResponse } from 'next/server'
import { getFileActor, serviceClient, requestCompanyId, type FileActor } from '@/lib/storage/access'

// HR → Darsliklar (2026-12-14, egasi tasdiqlagan reja — Trello «Darslik 1–5»).
// Darslik lavozimlarga biriktiriladi (positions bo'sh — hammaga). Admin yuklaydi va hammasini ko'radi.
// Video R2 da (lessons/...), fayl hech qachon o'chirilmaydi — darslik faqat arxivlanadi.

export type LessonActor = FileActor & { employeeId: string | null; positionId: string | null; isAdmin: boolean }

export const LESSON_COLS =
  'id, title, description, positions, video_key, video_size, video_type, duration_s, transcript, quiz_size, pass_score, quiz_published, position, created_at, updated_at, archived_at'

export async function lessonActor(): Promise<{ actor: LessonActor } | { error: NextResponse }> {
  const a = await getFileActor()
  if (!a) return { error: NextResponse.json({ error: 'Unauthorized' }, { status: 401 }) }
  let positionId: string | null = null
  if (a.employeeId) {
    const { data } = await serviceClient().from('employees').select('position_id').eq('id', a.employeeId).maybeSingle()
    positionId = ((data as { position_id?: string | null } | null)?.position_id) ?? null
  }
  return { actor: { ...a, positionId, isAdmin: (a.role || '').toLowerCase() === 'admin' } }
}

export const forbidden = (msg = 'Faqat admin uçun') => NextResponse.json({ error: msg }, { status: 403 })

/** Xodim shu darslikni ko'ra oladimi: admin — hammasini; boshqalar — lavozimiga biriktirilgan yoki hammaga ochiq */
export function canSeeLesson(actor: LessonActor, lesson: { positions: string[] | null; archived_at: string | null }) {
  if (actor.isAdmin) return true
  if (lesson.archived_at) return false
  const p = lesson.positions || []
  return p.length === 0 || (actor.positionId != null && p.includes(actor.positionId))
}

/** Video kaliti: lessons/<kompaniya>/<darslik>/<vaqt>-<fayl> — har yuklash yangi kalit (eski video R2 da qoladi) */
export function lessonVideoKey(lessonId: string, safeName: string) {
  const company = requestCompanyId() || 'default'
  return `lessons/${company}/${lessonId}/${Date.now()}-${safeName}`
}

/** Massivdan tasodifiy n ta (Fisher–Yates) */
export function pickRandom<T>(arr: T[], n: number): T[] {
  const a = [...arr]
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a.slice(0, n)
}

/** Darslikka biriktirilgan faol xodimlar (bildirishnoma va «kim ko'rmadi» ro'yxati uchun) */
export async function lessonAudience(positions: string[] | null) {
  let q = serviceClient().from('employees').select('id, full_name, role, position_id').eq('is_active', true)
  if (positions && positions.length) q = q.in('position_id', positions)
  const { data } = await q
  return (data || []) as { id: string; full_name: string; role: string; position_id: string | null }[]
}
