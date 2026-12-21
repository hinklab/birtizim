import { NextRequest, NextResponse } from 'next/server'
import { timed } from '@/lib/perf/serverTiming'
import { createClient } from '@/lib/supabase/server'
import { advanceOrder } from '@/lib/orders/advanceOrder'
import { getFileActor, serviceClient, type FileActor } from '@/lib/storage/access'
import { adminMovePlan } from '@/lib/orders/adminMove'
import { afterResponse } from '@/lib/server/afterResponse'
import type { User } from '@supabase/supabase-js'
import { OrderStage } from '@/lib/types'
import { logActivity } from '@/lib/activity/log'
import { notifyNewWork } from '@/lib/notify/notify'
import { awardReadyBonus } from '@/lib/kpi/award'
import { notifyClient } from '@/lib/clientBot/notify'
import { BONUS_TRACK, DELIVERY_TRACK, awardDelivery, voidDelivery } from '@/lib/kpi/award'
import { allowedWorkers } from '@/lib/kpi/workers'

export const dynamic = 'force-dynamic'

/** "Qaytariş" tugmasi ishlaydigan vaqt (ekrandagi 10 soniyadan uzunroq — sekin tarmoq uçun zaxira) */
const UNDO_WINDOW_MS = 3 * 60_000
const strList = (v: unknown): string[] | null => (Array.isArray(v) ? v.map(String).slice(0, 30) : null)

/**
 * Qaytariş: faqat şu foydalanuvçi qilgan OXIRGI köçiriş, 3 daqiqa içida, buyurtma hali öşa bosqiçda bölsa.
 * Muvaffaqiyatli bölsa — köçiriş vaqti (bonusni bekor qiliş uçun)
 */
async function verifyUndo(orderId: string, fromStage: string, toStage: string, who: string) {
  const db = serviceClient()
  const since = new Date(Date.now() - UNDO_WINDOW_MS).toISOString()
  const [{ data: ord }, { data: hist }] = await Promise.all([
    db.from('orders').select('stage').eq('id', orderId).maybeSingle(),
    db.from('order_stage_history').select('stage, changed_by, changed_at').eq('order_id', orderId)
      .order('changed_at', { ascending: false }).limit(2),
  ])
  if (!ord || ord.stage !== fromStage) return { ok: false as const, error: 'Buyurtma allaqaçon boşqa bosqiçda. Sahifani yangilang.' }
  const [last, prev] = (hist || []) as { stage: string; changed_by: string | null; changed_at: string }[]
  if (!last || last.stage !== fromStage || last.changed_by !== who) {
    return { ok: false as const, error: 'Faqat özingiz qilgan oxirgi köçirişni qaytariş mumkin' }
  }
  // Vaqt bazaning özida soliştiriladi (ustun vaqt zonasiz bölişi mumkin — JS'da notöğri öqilardi)
  const { count } = await db.from('order_stage_history').select('id', { count: 'exact', head: true })
    .eq('order_id', orderId).eq('stage', fromStage).eq('changed_at', last.changed_at).gte('changed_at', since)
  if (!count) return { ok: false as const, error: 'Qaytariş vaqti ötib ketdi. Kerak bölsa, admin kartani qölda köçiradi.' }
  if (prev && prev.stage !== toStage) return { ok: false as const, error: 'Oldingi bosqiç mos kelmadi. Sahifani yangilang.' }
  return { ok: true as const, movedAt: last.changed_at }
}

/**
 * REST API endpoint to advance an order's stage.
 * Unlike Next.js Server Actions, calling a Route Handler returns pure JSON
 * and DOES NOT trigger a full-route React Server Component (RSC) revalidation,
 * preventing any full-screen re-render or layout blink during Kanban drag-and-drop.
 */
async function handlePOST(req: NextRequest) {
  try {
    const body = await req.json()
    const { orderId } = body
    let toStage: string = body?.toStage
    // Dizayn kartasidagi "Tayyor — bosmaga": dizayner faqat shu yo'l bilan bosmaga o'tkaza oladi
    const designDone = body?.designDone === true
    // "Qaytariş" — xato köçirişni bekor qiliş: { fromStage, tracksDone?, postpressDone? }
    const undo = body?.undo && typeof body.undo === 'object'
      ? { fromStage: String(body.undo.fromStage || ''), tracksDone: strList(body.undo.tracksDone), postpressDone: strList(body.undo.postpressDone) }
      : null
    // Arxivdan (yetkazilgan yoki bekor qilingan) buyurtmani taxtaga qaytariş — admin va menejer
    const restore = body?.restore === true
    // Arxivga yuboriş: kim yetkazib berdi — { workers: [id...] } yoki { self: true } (mijoz özi olib ketdi, ball yöq)
    const delivery = body?.delivery && typeof body.delivery === 'object'
      ? { workers: (strList(body.delivery.workers) || []).filter((x) => /^[0-9a-f-]{36}$/i.test(x)), self: body.delivery.self === true }
      : null

    // Admin ustun köçirişi (toColumn / adminUndo) toStage'siz keladi — bosqiç ustundan aniqlanadi
    const isAdminColumnMove = typeof body?.toColumn === 'string' || Boolean(body?.adminUndo && typeof body.adminUndo === 'object')
    if (!orderId || (!toStage && !restore && !isAdminColumnMove)) {
      return NextResponse.json(
        { success: false, error: "Buyurtma ID va bosqiç (toStage) körsatilişi şart" },
        { status: 400 }
      )
    }

    const supabase = await createClient()
    // Kim: tekşirilgan token → faol xodim (60 soniya xotirada — har köçirişda Auth'ga va xodimlar jadvaliga borilmaydi)
    const actor = await getFileActor()
    if (!actor) return NextResponse.json({ success: false, error: 'Avtorizatsiyadan ötilmagan' }, { status: 401 })
    const user = { id: actor.userId, email: actor.email ?? undefined, app_metadata: {}, user_metadata: {} } as unknown as User
    let role = String(actor.role || '').toLowerCase()

    // Admin: kartani istalgan USTUNGA (Tikiş, Termokley, Bosma PDF ...) köçiriş yoki shu köçirişni qaytariş
    if (isAdminColumnMove) {
      if (role !== 'admin') return NextResponse.json({ success: false, error: "Ustunlar orasida erkin köçiriş faqat admin uçun" }, { status: 403 })
      return adminColumnMove(supabase, user, actor, orderId, body)
    }
    let undoMovedAt: string | null = null
    if (undo) {
      const v = await verifyUndo(orderId, undo.fromStage, toStage, user.email || user.id)
      if (!v.ok) return NextResponse.json({ success: false, error: v.error }, { status: 409 })
      undoMovedAt = v.movedAt
    } else if (restore) {
      const db = serviceClient()
      const { data: ord } = await db.from('orders').select('stage').eq('id', orderId).maybeSingle()
      if (!['admin', 'manager'].includes(role)) {
        return NextResponse.json({ success: false, error: 'Arxivdan qaytariş faqat admin va menejer uçun' }, { status: 403 })
      }
      if (!ord || !['delivered', 'cancelled'].includes(ord.stage)) {
        return NextResponse.json({ success: false, error: 'Buyurtma arxivda emas. Sahifani yangilang.' }, { status: 409 })
      }
      // Yetkazilgan → Tayyor; bekor qilingan → bekor qilinişdan oldingi bosqiçi (tarixdan)
      if (ord.stage === 'delivered') toStage = 'ready'
      else {
        const { data: hist } = await db.from('order_stage_history').select('stage').eq('order_id', orderId)
          .order('changed_at', { ascending: false }).limit(20)
        const before = ((hist || []) as { stage: string }[]).map((h) => h.stage).find((st) => st !== 'cancelled' && st !== 'delivered')
        toStage = before || 'reception'
      }
    } else {
      // UV xodim: faqat UV buyurtmasini UV ustunidan "Tayyor"ga (peçat qilindi) — boşqa hech narsani (2026-12-07)
      if (role === 'uv') {
        const { data: cur } = await serviceClient().from('orders').select('stage, line').eq('id', orderId).maybeSingle()
        if (!(cur?.line === 'uv' && cur.stage === 'print' && toStage === 'ready')) {
          return NextResponse.json({ success: false, error: "UV xodim faqat UV ustunidagi buyurtmani «Tayyor»ga ötkaza oladi" }, { status: 403 })
        }
      }
      // Pechatnik va ishchi bosqichni qo'lda ko'chirmaydi — ish "Bajarildi" bilan yopiladi (u avtomatik o'tkazadi)
      if (['printer', 'worker'].includes(role)) {
        return NextResponse.json({ success: false, error: "Işni 'Bajarildi' tugmasi bilan yoping" }, { status: 403 })
      }
      // Dizayner buyurtmani faqat dizayn kartasidagi 'Tayyor' tugmasi bilan bosmaga o'tkazadi (qo'lda ko'chirmaydi)
      // Istisno: "PDF buyurtma" → "Dizayn TY" (dizayner ishni o'ziga oladi)
      if (role === 'designer' && !(designDone && toStage === 'print')) {
        const { data: cur } = toStage === 'design_ready'
          ? await serviceClient().from('orders').select('stage').eq('id', orderId).maybeSingle()
          : { data: null }
        if (!(toStage === 'design_ready' && cur?.stage === 'reception')) {
          return NextResponse.json({ success: false, error: "Dizayner kartani faqat «PDF buyurtma» dan «Dizayn TY» ga köçira oladi; bosmaga — «Tayyor» tugmasi bilan" }, { status: 403 })
        }
      }
    }
    // Yetkazib bergan xodimlar — shu işga biriktirilganlardan (Sozlamalar → KPI), bölmasa faol seh xodimlaridan
    let deliveryWorkers: string[] = []
    if (toStage === 'delivered' && !undo && !restore && delivery) {
      if (delivery.self && !['admin', 'manager'].includes(role)) {
        return NextResponse.json({ success: false, error: '«Mijoz özi olib ketdi» ni faqat admin va menejer tanlaydi' }, { status: 403 })
      }
      if (!delivery.self && delivery.workers.length) {
        const db = serviceClient()
        const only = await allowedWorkers(db, DELIVERY_TRACK)
        let q = db.from('employees').select('id').eq('is_active', true).in('id', delivery.workers)
        if (!only) q = q.in('role', ['printer', 'worker'])
        const { data: emps } = await q
        deliveryWorkers = ((emps || []) as { id: string }[]).map((e) => e.id).filter((id) => !only || only.includes(id))
        if (!deliveryWorkers.length) return NextResponse.json({ success: false, error: 'Yetkazib bergan xodim topilmadi. Sahifani yangilang.' }, { status: 400 })
      }
    }
    // Foydalanuvchi shu yerda aniqlangan — advanceOrder uni qayta so'ramaydi
    const result = await advanceOrder(supabase, orderId, toStage as OrderStage, {
      actor: { user: user ?? null, role: role || null },
      designToPrint: designDone,
      allowBackward: Boolean(undoMovedAt) || restore,
    })

    if (result.success && undo) {
      const db = serviceClient()
      // "Bajarildi" belgilari köçirişdan oldingi holatiga: faqat olib tashlanadi, hech qaçon qöşilmaydi
      // (Tayyor/Arxivga ötganda tizim bajarilmagan işlarni "bajarildi" deb belgilab qöyadi — şu qaytariladi)
      if (undo.tracksDone || undo.postpressDone) {
        const { data: cur } = await db.from('orders').select('tracks_done, postpress_done').eq('id', orderId).maybeSingle()
        const keep = (now: string[] | null | undefined, before: string[] | null) => (before ? (now || []).filter((t) => before.includes(t)) : (now || []))
        await db.from('orders').update({
          tracks_done: keep(cur?.tracks_done, undo.tracksDone),
          postpress_done: keep(cur?.postpress_done, undo.postpressDone),
          updated_at: new Date().toISOString(),
        }).eq('id', orderId)
      }
      // Arxivdan qaytarildi — yetkazib beriş ballari bekor
      if (undo.fromStage === 'delivered') await voidDelivery(orderId)
      // Tayyor'dan qaytarildi — şu köçirişda berilgan +1 bonus bekor
      if (undo.fromStage === 'ready' && undoMovedAt) {
        await db.from('work_logs').update({ voided_at: new Date().toISOString() })
          .eq('order_id', orderId).eq('track', BONUS_TRACK).is('voided_at', null).gte('created_at', undoMovedAt)
      }
    }

    // Arxivdan taxtaga qaytarildi — yetkazib beriş ballari bekor (qayta arxivlanganda yangidan beriladi)
    if (result.success && restore && toStage === 'ready') await voidDelivery(orderId)
    // Arxivga ötdi — yetkazib bergan xodim(lar)ga ball (javobdan oldin: "Qaytariş" darhol bosilsa ham ball topiladi)
    if (result.success && deliveryWorkers.length) await awardDelivery(orderId, deliveryWorkers, actor.employeeId)

    // Admin karta dizayn ustunlariga (PDF buyurtma / Dizayn TB / Dizayn TY) qaytarsa — bosma va bosmadan keyingi
    // "Bajarildi" belgilari tozalanadi (kitob qayta bosiladi, işlar yana belgilanadi).
    // Bajarilgan iş uçun yozilgan ballar SAQLANADI (2026-11-26): xodim işni qilgan, qaytaruv uning aybi emas.
    // Brak bölsa — ball "Yaroqsiz (brak)" orqali alohida qaytarib olinadi.
    if (result.success && !undo && !restore && role === 'admin' && ['reception', 'design', 'design_ready'].includes(toStage)) {
      await serviceClient().from('orders').update({ tracks_done: [], postpress_done: [], updated_at: new Date().toISOString() }).eq('id', orderId)
    }

    // Qolgani — javob ketgandan keyin, fonda (karta "band" turmaydi): Tayyor bonusi, xodimlarga bildirişnoma,
    // Tarix yozuvi, mijozga Telegram xabari. Biri xato bersa ham boşqalari bajariladi.
    if (result.success) {
      const prevStage = (result as any).previousStage as string | undefined
      await afterResponse('advance', () => Promise.allSettled([
        // Tayyor — buyurtmada ishlagan har bir xodimga +1 ball (bir marta)
        toStage === 'ready' && !undo && !restore ? awardReadyBonus(orderId) : null,
        // Bildirishnoma: buyurtma kimningdir ishiga keldi (bosma, bosmadan keyingi, tayyor, dizayn)
        prevStage && prevStage !== toStage && !undo ? notifyNewWork(orderId, { stage: prevStage, onlyStage: true }, actor.employeeId) : null,
        logActivity({
          actor: { userId: actor.userId, employeeId: actor.employeeId, role },
          action: toStage === 'cancelled' ? 'cancel' : toStage === 'delivered' ? 'archive' : designDone ? 'design_ready' : 'stage_move',
          orderId,
          fromStage: prevStage ?? null,
          toStage,
          ...(undo ? { details: { note: 'Xato köçiriş qaytarildi' } } : restore ? { details: { note: 'Arxivdan taxtaga qaytarildi' } }
            : toStage === 'delivered' && delivery ? { details: { note: delivery.self ? 'Mijoz özi olib ketdi — ball yozilmadi' : 'Yetkazib beriş', ...(deliveryWorkers.length ? { workerIds: deliveryWorkers } : {}) } } : {}),
        }),
        // Mijozga Telegram xabari (holat o'zgargan bo'lsa)
        notifyClient(orderId),
      ]))
    }

    return NextResponse.json({ ...result, ...(restore ? { toStage } : {}) })
  } catch (err: any) {
    console.error('POST /api/orders/advance error:', err)
    return NextResponse.json(
      { success: false, error: err.message || 'Server xatoligi yuz berdi' },
      { status: 500 }
    )
  }
}

const ADMIN_STAGES = ['reception', 'design', 'design_ready', 'print', 'cutting', 'ready', 'delivered']

/**
 * Admin köçirişi ustun bo'yiça (lib/orders/adminMove.ts). Orqaga köçirilganda qayta oçilgan işlar uçun
 * berilgan ballar bekor qilinadi (voided_at — bitta vaqt belgisi bilan, "Qaytariş" ularni aynan qaytara olsin);
 * Tayyor'dan çiqsa — Tayyor bonusi ham. Egasi qarori, 2026-12-03 (oldin dizaynga qaytarişda ballar saqlanardi).
 *   { orderId, toColumn }                — köçiriş
 *   { orderId, adminUndo: { stage, tracks_done, postpress_done, tracks_expected, postpress_expected, voidedAt } } — qaytariş
 */
async function adminColumnMove(
  supabase: Awaited<ReturnType<typeof createClient>>,
  user: User,
  actor: FileActor,
  orderId: string,
  body: any,
) {
  const db = serviceClient()
  const { data: order } = await db.from('orders')
    .select('id, stage, intake_type, tracks_expected, tracks_done, postpress_expected, postpress_done')
    .eq('id', orderId).maybeSingle()
  if (!order) return NextResponse.json({ success: false, error: 'Buyurtma topilmadi' }, { status: 404 })
  const fromStage = String(order.stage || 'reception')
  const before = {
    stage: fromStage,
    tracks_done: order.tracks_done || [],
    postpress_done: order.postpress_done || [],
    tracks_expected: order.tracks_expected || [],
    postpress_expected: order.postpress_expected || [],
  }

  const undo = body?.adminUndo && typeof body.adminUndo === 'object' ? body.adminUndo : null
  let target: { stage: string; tracks_done: string[]; postpress_done: string[]; tracks_expected: string[]; postpress_expected: string[] }
  let reopened: string[] = []
  if (undo) {
    const st = String(undo.stage || '')
    if (!ADMIN_STAGES.includes(st)) return NextResponse.json({ success: false, error: 'Bosqiç notöğri' }, { status: 400 })
    target = {
      stage: st,
      tracks_done: strList(undo.tracks_done) || [],
      postpress_done: strList(undo.postpress_done) || [],
      tracks_expected: strList(undo.tracks_expected) || [],
      postpress_expected: strList(undo.postpress_expected) || [],
    }
  } else {
    const plan = adminMovePlan(order, String(body.toColumn))
    if (!plan) return NextResponse.json({ success: false, error: 'Ustun notöğri' }, { status: 400 })
    target = plan
    reopened = plan.reopened
  }

  if (target.stage !== fromStage) {
    const res = await advanceOrder(supabase, orderId, target.stage as OrderStage, {
      actor: { user, role: 'admin' },
      allowBackward: true,
    })
    if (!res.success) return NextResponse.json(res)
  }
  const { error: upErr } = await db.from('orders').update({
    tracks_done: target.tracks_done,
    postpress_done: target.postpress_done,
    tracks_expected: target.tracks_expected,
    postpress_expected: target.postpress_expected,
    updated_at: new Date().toISOString(),
  }).eq('id', orderId)
  if (upErr) return NextResponse.json({ success: false, error: upErr.message }, { status: 500 })

  const now = new Date().toISOString()
  let voidedCount = 0
  if (undo) {
    // Şu köçirişda bekor qilingan ballar qaytadi; köçiriş bilan berilgan Tayyor bonusi bekor bo'ladi
    const voidedAt = typeof undo.voidedAt === 'string' ? undo.voidedAt : null
    if (voidedAt) {
      await db.from('work_logs').update({ voided_at: null }).eq('order_id', orderId).eq('voided_at', voidedAt)
      if (target.stage !== 'ready') {
        await db.from('work_logs').update({ voided_at: now }).eq('order_id', orderId).eq('track', BONUS_TRACK)
          .is('voided_at', null).gte('created_at', voidedAt)
      }
    }
  } else {
    if (reopened.length) {
      const { data: v } = await db.from('work_logs').update({ voided_at: now })
        .eq('order_id', orderId).in('track', reopened).is('voided_at', null).select('id')
      voidedCount += v?.length || 0
    }
    if (fromStage === 'ready' && target.stage !== 'ready') {
      const { data: v } = await db.from('work_logs').update({ voided_at: now })
        .eq('order_id', orderId).eq('track', BONUS_TRACK).is('voided_at', null).select('id')
      voidedCount += v?.length || 0
    }
  }

  await afterResponse('advance-admin', () => Promise.allSettled([
    !undo && target.stage === 'ready' && fromStage !== 'ready' ? awardReadyBonus(orderId) : null,
    !undo && target.stage !== fromStage ? notifyNewWork(orderId, { stage: fromStage, onlyStage: true }, actor.employeeId) : null,
    logActivity({
      actor: { userId: actor.userId, employeeId: actor.employeeId, role: 'admin' },
      action: 'stage_move',
      orderId,
      fromStage,
      toStage: target.stage,
      details: undo
        ? { note: 'Admin ko\'çirişi qaytarildi' }
        : { note: `Admin köçirdi: ${String(body.toColumn)}`, column: String(body.toColumn), reopened, voided: voidedCount },
    }),
    target.stage !== fromStage ? notifyClient(orderId) : null,
  ]))

  return NextResponse.json({
    success: true,
    previousStage: fromStage,
    newStage: target.stage,
    order: target,
    before,
    voidedAt: now,
    voided: voidedCount,
  })
}

// Javobga server vaqti (lib/perf/serverTiming.ts): app, actor, db, dbn
export const POST = timed(handlePOST)
