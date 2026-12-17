import { hasFeature } from '@/lib/company/features'
import { syncCompanyFeatures } from '@/lib/company/configServer'
import 'server-only'
import { closeLeadOfOrder, reopenLeadOfOrder } from '@/lib/crm/wonLead'
import { requestCompanyId } from '@/lib/storage/access'
import { SupabaseClient, User, createClient as createSupabaseClient } from '@supabase/supabase-js'
import { OrderStage } from '@/lib/types'

import { isSimpleFlow, nextStageFor } from '@/lib/orders/workflow'
import { isNoCover, parseSpec } from '@/lib/orders/bookSpec'

export const ORDER_STAGE_SEQUENCE: OrderStage[] = [
  'reception',
  'design',
  'design_ready',
  'print',
  'cutting',
  'ready',
  'delivered'
]

export interface AdvanceOrderResult {
  success: boolean
  error?: string
  previousStage?: OrderStage
  newStage?: OrderStage
}

import fs from 'fs'
import path from 'path'

function getServiceRoleKey(): string {
  let key = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!key) {
    try {
      const envPath = path.resolve(process.cwd(), '.env.local')
      if (fs.existsSync(envPath)) {
        const content = fs.readFileSync(envPath, 'utf8')
        const match = content.match(/SUPABASE_SERVICE_ROLE_KEY\s*=\s*([^\r\n]+)/)
        if (match && match[1]) {
          key = match[1].trim().replace(/^['"]|['"]$/g, '')
        }
      }
    } catch {
      // ignore
    }
  }
  if (!key) throw new Error('SUPABASE_SERVICE_ROLE_KEY sozlanmagan')
  return key
}

/**
 * Creates a server-side service role client strictly scoped to this server module.
 */
function getServiceRoleClient(): SupabaseClient {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || ''
  const serviceRoleKey = getServiceRoleKey()

  return createSupabaseClient(supabaseUrl, serviceRoleKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false
    }
  })
}

/**
 * Order Stage Advancement Engine
 * 
 * Verifies active user auth session with caller authenticated client.
 * Verifies admin role using secure employees database lookup or app_metadata.
 * Invokes restricted RPC via service_role client.
 */
export async function advanceOrder(
  callerSupabase: SupabaseClient,
  orderId: string,
  toStage: OrderStage,
  /** 'defect' — "Yaroqsiz (brak)" oqimidan bekor qilish (brak belgilash huquqi o'zi tekshirilgan) */
  opts: {
    reason?: 'defect'
    /** Dizayn kartasidagi "Tayyor — bosmaga": dizayn bosqichlaridan Bosmaga bitta qadamda (Corel sharti saqlanadi) */
    designToPrint?: boolean
    /** Chaqiruvchi foydalanuvchini allaqachon aniqlagan bo'lsa — qayta so'ralmaydi (2 ta so'rov tejaladi) */
    actor?: { user: User | null; role: string | null }
    /**
     * Xato harakatni qaytariş ("Qaytariş" tugmasi) yoki Arxivdan taxtaga qaytariş: orqaga / bekor qilingandan
     * ötişga ruxsat. Chaqiruvchi huquqni özi tekşirgan bölişi şart (API: özi qilgan harakat, 3 daqiqa içida).
     */
    allowBackward?: boolean
  } = {}
): Promise<AdvanceOrderResult> {
  try {
    if (!orderId) {
      return { success: false, error: 'Buyurtma ID kiritilmagan' }
    }

    if (!ORDER_STAGE_SEQUENCE.includes(toStage) && toStage !== 'cancelled') {
      return { success: false, error: `Notöğri bosqiç nomi: ${toStage}` }
    }

    const serviceClient = getServiceRoleClient()

    // 1–3. Foydalanuvchi, buyurtma va Corel fayli — BIR VAQTDA so'raladi (ketma-ket bo'lsa har biri
    //      bazaga alohida borib-kelish — "Tayyor"/sudrash bir necha soniya kechikardi)
    // Corel sharti — faqat kitob buyurtmalari qo'shimchasi yoqilgan kompaniyada (lib/company/features.ts)
    await syncCompanyFeatures()
    const needsCorel = hasFeature('mes_books') && toStage !== 'cancelled' && ORDER_STAGE_SEQUENCE.indexOf(toStage) >= ORDER_STAGE_SEQUENCE.indexOf('print')
    const [actor, orderRes, corelRes] = await Promise.all([
      opts.actor
        ? Promise.resolve(opts.actor)
        : (async () => {
            const { data: { user } } = await callerSupabase.auth.getUser()
            if (!user) return { user: null, role: null }
            const { data: emp } = await serviceClient.from('employees').select('role').eq('auth_user_id', user.id).maybeSingle()
            return { user, role: (emp?.role as string | null) ?? null }
          })(),
      serviceClient.from('orders').select('id, order_number, stage, line, intake_type, postpress_expected, company_id, order_items(spec)').eq('id', orderId).single(),
      needsCorel
        // .cdr YOKI muqova rasm (muqova tashqarida chiqadi — lib/orders/externalCover.ts)
        ? serviceClient.from('order_files').select('id', { count: 'exact', head: true })
            .eq('order_id', orderId).eq('status', 'uploaded').is('deleted_at', null).neq('kind', 'chat')
            .or('file_name.ilike.*.cdr,and(kind.eq.cover,content_type.like.image/*)')
        : Promise.resolve({ count: null as number | null }),
    ])
    const user = actor.user

    let changedBy = 'local:admin'
    let isAdmin = true
    let canCancel = true // bekor qilish — faqat admin va menejer

    if (user) {
      changedBy = user.email || user.id
      const empRole = actor.role
      const isEmpAdmin = empRole === 'admin' || empRole === 'manager' || empRole === 'sales'
      const isAppAdmin = user.app_metadata?.role === 'admin'
      isAdmin = Boolean(isEmpAdmin || isAppAdmin)
      canCancel = Boolean(isAppAdmin || empRole === 'admin' || empRole === 'manager')
    } else {
      if (process.env.NODE_ENV === 'production') {
        return { success: false, error: 'Avtorizatsiyadan ötilmagan (Sessiya topilmadi)' }
      }
      changedBy = 'local:developer'
      isAdmin = true
    }

    // 2. Joriy bosqich (service client — RLS'siz)
    const { data: order, error: fetchErr } = orderRes

    // Bu klient kompaniya cheklovisiz ishlaydi — boshqa kompaniyaning buyurtmasi ko'chirilmasin (Tizim 3)
    const company = requestCompanyId()
    if (fetchErr || !order || (company && (order as { company_id?: string }).company_id !== company)) {
      return { success: false, error: `Buyurtma topilmadi (${orderId})` }
    }

    const currentStage: OrderStage = order.stage || 'reception'

    // 3. Corel majburiy: bosmaga (yoki undan keyingi bosqichga) faqat muqova dizayni CorelDRAW (.cdr) faylida
    //    yuklangandan keyin o'tadi — muqova "PDF ichida" bo'lsa ham dizayner uni ajratib .cdr qilib yuklaydi.
    //    Orqaga qaytarish va bekor qilish bunga bog'liq emas. Hamma uchun (admin ham) amal qiladi.
    const PRE_PRINT: OrderStage[] = ['reception', 'design', 'design_ready']
    // Muqovasiz kitob (faqat ichki blok) — muqova fayli kerak emas
    const items = ((order as { order_items?: { spec?: unknown }[] | null }).order_items || [])
    // UV pechat buyurtmasi — kitob emas, muqova Corel fayli talab qilinmaydi (2026-12-07)
    const noCover = (order as { line?: string | null }).line === 'uv' || (items.length > 0 && items.every((i) => isNoCover(parseSpec(i.spec))))
    if (needsCorel && !noCover && PRE_PRINT.includes(currentStage)) {
      if (!corelRes.count) {
        return {
          success: false,
          error: "Muqova dizayni Corel (.cdr) faylida yuklanmagan. Dizayner muqovani (PDF içida bölsa ham ajratib) .cdr qilib yuklagaç, bosmaga ötkaziş mumkin.",
        }
      }
    }

    const isAccidentalReadyCorrection = (currentStage === 'ready' && toStage === 'cutting')
    const isDesignToPrint = opts.designToPrint === true && toStage === 'print' && PRE_PRINT.includes(currentStage)
    const canProceedWithBackwardMove = isAdmin || isAccidentalReadyCorrection || isDesignToPrint || opts.allowBackward === true

    // 4. Early TypeScript Stage Transition Validation
    if (toStage === 'cancelled') {
      if (!isAdmin || (!canCancel && opts.reason !== 'defect')) {
        return { success: false, error: 'Buyurtmani bekor qiliş faqat admin va menejer uçun' }
      }
    } else if (currentStage === 'cancelled') {
      // Bekor qilingan buyurtmani taxtaga qaytariş — bekor qila oladiganlar (admin, menejer) yoki tekşirilgan qaytaruv
      if (!(canCancel || opts.allowBackward === true)) {
        return { success: false, error: 'Bekor qilingan buyurtmani faqat admin va menejer qaytara oladi' }
      }
    } else {
      const currentIndex = ORDER_STAGE_SEQUENCE.indexOf(currentStage)
      const targetIndex = ORDER_STAGE_SEQUENCE.indexOf(toStage)

      if (currentIndex === -1 || targetIndex === -1) {
        return { success: false, error: 'Noma\'lum bosqiç holati' }
      }

      // Oldinga: buyurtmaning o'z keyingi bosqichi (PDF buyurtma dizaynsiz, kitob bo'lmasa bosmadan to'g'ri Tayyorga)
      const isForwardOne = toStage === nextStageFor(order)
      const isBackwardOne = targetIndex === currentIndex - 1

      if (!isForwardOne) {
        if (!canProceedWithBackwardMove) {
          if (isBackwardOne) {
            return {
              success: false,
              error: `Bosqiçni orqaga qaytariş (${currentStage} -> ${toStage}) faqat Admin uçun ruxsat etilgan.`
            }
          } else {
            return {
              success: false,
              error: `Notöğri bosqiç ötişi (${currentStage} -> ${toStage}). Bosqiçlar tartibi: ${ORDER_STAGE_SEQUENCE.join(' -> ')}`
            }
          }
        }
      }
    }

    // 5. Secure RPC Execution using server-side service_role client
    const { data: rpcResult, error: rpcErr } = await serviceClient.rpc('advance_order_stage', {
      p_order_id: orderId,
      p_expected_stage: currentStage,
      p_to_stage: toStage,
      p_changed_by: changedBy,
      // Oddiy oqimda Yangi → Tayyor bitta qadam (bazadagi tartib bo'yicha esa sakrash) — ruxsatni shu yerda beramiz
      p_is_admin: canProceedWithBackwardMove || (isSimpleFlow(order) && toStage === nextStageFor(order)),
    })

    if (rpcErr) {
      console.error('MES advanceOrder RPC error:', rpcErr)
      return { success: false, error: `Tranzaksiya xatoligi: ${rpcErr.message}` }
    }

    if (rpcResult && rpcResult.success === false) {
      if (canProceedWithBackwardMove) {
        // Admin / Correction override for multi-step Kanban moves
        const legacyStatus = ({
          reception: 'new', design: 'design', design_ready: 'approval', print: 'printing',
          cutting: 'finishing', ready: 'ready', delivered: 'archived', cancelled: 'cancelled',
        } as Record<OrderStage, string>)[toStage] ?? 'new'
        const { error: directErr } = await serviceClient
          .from('orders')
          .update({
            stage: toStage,
            status: legacyStatus,
            updated_at: new Date().toISOString()
          })
          .eq('id', orderId)

        if (directErr) {
          return { success: false, error: directErr.message }
        }

        await serviceClient.from('order_stage_history').insert({
          order_id: orderId,
          stage: toStage,
          changed_by: changedBy,
          changed_at: new Date().toISOString()
        })
      } else {
        return { success: false, error: rpcResult.error || 'Tranzaksiya xatosi' }
      }
    }

    // 5b. Bekor qilinganda fayllarga tegilmaydi: R2 fayllari abadiy saqlanadi (2026-11-23 qarori).
    //     Brakdan keyin qayta bosiş yoki arxivdan qaytariş uçun ular joyida qolishi kerak.

    // 6. If moving to ready or delivered, ensure all expected tracks (pechat, muqova) are completed
    if (['ready', 'delivered'].includes(toStage)) {
      try {
        const { data: oData } = await serviceClient
          .from('orders')
          .select('tracks_expected, tracks_done')
          .eq('id', orderId)
          .single()

        if (oData && oData.tracks_expected && oData.tracks_expected.length > 0) {
          const mergedDone = Array.from(new Set([...(oData.tracks_done || []), ...oData.tracks_expected]))
          if (mergedDone.length !== (oData.tracks_done || []).length) {
            await serviceClient
              .from('orders')
              .update({ tracks_done: mergedDone, updated_at: new Date().toISOString() })
              .eq('id', orderId)
          }
        }
      } catch (trackErr) {
        console.error('advanceOrder sync tracks_done error:', trackErr)
      }
    }

    // 7. CRM: buyurtma topshirildi — lidi "sotildi"; topshirish qaytarildi — lid yana ochiq. Xato bo'lsa bosqich baribir ko'chgan
    const number = (order as { order_number?: string | null }).order_number ?? null
    if (toStage === 'delivered') await closeLeadOfOrder(orderId, number).catch((e) => console.error('lead won:', e?.message || e))
    else if (currentStage === 'delivered') await reopenLeadOfOrder(orderId, number).catch((e) => console.error('lead reopen:', e?.message || e))

    // (Telegram bilan sinxronlash 2026-11-19 da olib tashlandi — buyurtma oqimi to'liq saytda)

    return {
      success: true,
      previousStage: currentStage,
      newStage: toStage
    }
  } catch (err: any) {
    console.error('MES advanceOrder exception:', err)
    return { success: false, error: err.message || 'Server xatoligi' }
  }
}
