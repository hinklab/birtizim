import { NextResponse, type NextRequest } from 'next/server'
import { UUID_RE, getFileActor, serviceClient } from '@/lib/storage/access'
import { logActivity } from '@/lib/activity/log'

export const dynamic = 'force-dynamic'

/** Faylning yangi versiyasini yuklab, eskisini o'chira oladiganlar */
const CAN_REPLACE = new Set(['admin', 'manager', 'designer'])

/** Bir guruhdagi fayllar bir-birining versiyasi hisoblanadi */
const COVER_KINDS = new Set(['cover', 'approval', 'design'])
const isCorel = (n: string) => /\.cdr$/i.test(n)
/** Muqova guruhida 'design' faqat .cdr bo'lsa (audio/video texnik buyruq o'chirilmasin) */
function groupOf(kind: string, name: string): 'pdf' | 'cover' | null {
  if (kind === 'pdf') return 'pdf'
  if (COVER_KINDS.has(kind) && (kind !== 'design' || isCorel(name))) return 'cover'
  return null
}

/**
 * POST { newFileId, oldFileIds: string[] }
 * Yangi versiya yuklangach, eskilarini serverdan (R2) va bazadan o'chiradi:
 *   • ichki blok PDF — dizayner mijoz PDF'ini bosmaga tayyorlab qayta yuklaganda
 *   • muqova — dizayner yangi versiyani yuklaganda (eski versiyaning kichik rasmlari ham o'chadi)
 *   • "Dizayn fayllari"dagi eski versiya bilan BIR XIL NOMLI nusxa — dizayner belgini qoldirsa
 * Faqat: shu buyurtmaning, shu guruhdagi, yangisidan eski fayllar.
 */
export async function POST(req: NextRequest) {
  const actor = await getFileActor()
  if (!actor) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (!actor.canDelete && !CAN_REPLACE.has(String(actor.role || '').toLowerCase())) {
    return NextResponse.json({ error: "Ruxsat yöq" }, { status: 403 })
  }

  let body: any
  try { body = await req.json() } catch { return NextResponse.json({ error: 'Notöğri JSON' }, { status: 400 }) }
  const newFileId = String(body?.newFileId ?? '')
  const oldFileIds: string[] = Array.isArray(body?.oldFileIds) ? body.oldFileIds.map(String) : []
  if (!UUID_RE.test(newFileId) || oldFileIds.length === 0 || oldFileIds.length > 30 || !oldFileIds.every((id) => UUID_RE.test(id))) {
    return NextResponse.json({ error: "id notöğri" }, { status: 400 })
  }
  if (oldFileIds.includes(newFileId)) return NextResponse.json({ error: "Yangi fayl öçirilmaydi" }, { status: 400 })

  const db = serviceClient()
  const { data: fresh } = await db
    .from('order_files')
    .select('id, order_id, kind, file_name, uploaded_at')
    .eq('id', newFileId)
    .eq('status', 'uploaded')
    .is('deleted_at', null)
    .maybeSingle()
  const group = fresh ? groupOf(fresh.kind, fresh.file_name) : null
  if (!fresh || !group) return NextResponse.json({ error: 'Yangi fayl topilmadi' }, { status: 404 })

  const { data: olds } = await db
    .from('order_files')
    .select('id, kind, file_name, r2_key, uploaded_at')
    .in('id', oldFileIds)
    .eq('order_id', fresh.order_id)
    .is('deleted_at', null)
  const notNewer = (f: { uploaded_at: string | null }) => !fresh.uploaded_at || !f.uploaded_at || f.uploaded_at <= fresh.uploaded_at
  const versions = (olds || []).filter((f) => groupOf(f.kind, f.file_name) === group && notNewer(f))
  // Menejer xuddi shu faylni "Dizayn fayllari"ga ham biriktirgan bo'lsa (bir xil nom) — dizayner tasdiqlasa, u ham o'chadi
  const names = new Set(versions.map((f) => f.file_name.toLowerCase()))
  const copies = (olds || []).filter((f) =>
    f.kind === 'design' && !isCorel(f.file_name) && names.has(f.file_name.toLowerCase()) && notNewer(f))
  const targets = [...versions, ...copies]
  if (targets.length !== oldFileIds.length) {
    return NextResponse.json({ error: "Faqat şu buyurtmaning eski versiyalarini öçiriş mumkin" }, { status: 400 })
  }

  // Muqova: eski versiyadan yasalgan kichik rasmlar ham (nomi "<asl nom>-preview(-hd).jpg")
  let extra: { id: string; r2_key: string }[] = []
  {
    // Muqova — kichik va tiniq rasm; ichki blok PDF — 1-bet rasmi
    const names = targets.flatMap((f) => {
      const base = f.file_name.replace(/\.[^.]+$/, '')
      return group === 'cover' ? [`${base}-preview.jpg`, `${base}-preview-hd.jpg`] : [`${base}-page1.jpg`]
    })
    const { data: prevs } = await db
      .from('order_files')
      .select('id, r2_key, file_name, uploaded_at')
      .eq('order_id', fresh.order_id)
      .eq('kind', 'preview')
      .in('file_name', names)
      .is('deleted_at', null)
    // Yangi versiya xuddi shu nom bilan yuklangan bo'lsa — uning rasmlari qolsin
    const freshBase = fresh.file_name.replace(/\.[^.]+$/, '')
    extra = (prevs || []).filter((p) =>
      !((p.file_name.startsWith(`${freshBase}-preview`) || p.file_name === `${freshBase}-page1.jpg`) && fresh.uploaded_at && p.uploaded_at && p.uploaded_at >= fresh.uploaded_at))
  }

  // Eski fayl(lar) bazada bir so'rov bilan "o'chirilgan" belgilanadi — hamma joydan darhol yo'qoladi
  const all = [...targets, ...extra]
  const ids = all.map((f) => f.id)
  const { error } = await db.from('order_files').update({ deleted_at: new Date().toISOString() }).in('id', ids)
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })

  // Eski versiya R2 da qoladi (faqat bazada "öçirilgan" belgisi) — fayllar abadiy saqlanadi (2026-11-23 qarori)
  // Tarix: eski fayl(lar) yangisi bilan almashtirildi
  await logActivity({ actor, action: 'file_replace', orderId: fresh.order_id, details: { file: fresh.file_name, kind: fresh.kind, replaced: targets.map((t) => t.file_name) } })
  return NextResponse.json({ ok: true, deleted: ids })
}
