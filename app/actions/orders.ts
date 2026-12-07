'use server'

// Server amallari — brauzerdan to'g'ridan-to'g'ri chaqiriladi, shuning uchun HAR BIRI o'zi ruxsatni tekshiradi.
// Oldin bu yerda Telegram/narx sinxronlash amallari ham bor edi (service-role, login tekshiruvisiz) —
// ishlatilmagani va xavfli bo'lgani uchun olib tashlandi. 5 kunlik avto-arxiv ham olib tashlandi (2026-11-26).

// Bosqich o'zgartirish: /api/orders/* yo'llari (advanceOrderAction faqat eski panellarda ishlatilgan — olib tashlandi).

import { getFileActor, serviceClient } from '@/lib/storage/access'
import { logActivity, orderSnapshot } from '@/lib/activity/log'
import { deleteObject } from '@/lib/storage/r2'

/**
 * Buyurtmani butunlay o'chirish (arxivdan). FAQAT admin (Asoschi ham admin ruxsatida).
 * Avval bazadan o'chiriladi (foydalanuvchi uchun shu yetarli), keyin R2'dagi fayllar parallel o'chiriladi.
 */
export async function deleteOrderAction(orderId: string): Promise<{ success: boolean; error?: string }> {
  try {
    const actor = await getFileActor()
    if (!actor) return { success: false, error: 'Tizimga kiring' }
    if ((actor.role || '').toLowerCase() !== 'admin') return { success: false, error: "Buyurtmani faqat admin öçira oladi" }
    if (!orderId) return { success: false, error: 'Buyurtma ID kiritilmadi' }

    const db = serviceClient()
    const { data: order } = await db.from('orders').select('id').eq('id', orderId).maybeSingle()
    if (!order) return { success: false, error: 'Buyurtma topilmadi' }

    // Tarix uchun nusxa — o'chirilgandan keyin ham raqami, mijozi, kitobi ko'rinadi
    const snap = await orderSnapshot(orderId)

    // Fayllar ro'yxati oldindan olinadi (yozuvlar buyurtma bilan birga cascade o'chadi), R2 obyektlari — oxirida
    const { data: files } = await db.from('order_files').select('r2_key').eq('order_id', orderId)

    // Eski Telegram jadvallaridagi havolalar (tarix sifatida qoladi) buyurtmaga bog'lanib turmasin
    await Promise.all([
      db.from('telegram_messages').update({ linked_order_id: null, import_status: 'ignored' }).eq('linked_order_id', orderId),
      db.from('telegram_event_log').delete().eq('order_id', orderId),
      db.from('order_stage_history').delete().eq('order_id', orderId),
    ])

    const { error: delErr } = await db.from('orders').delete().eq('id', orderId)
    if (delErr) {
      // Moliya yozuvlari (to'lovlar) bog'langan buyurtma o'chirilmaydi — real ma'lumot
      if (/payments/.test(delErr.message)) return { success: false, error: "Bu buyurtmaga to'lov yozuvlari bog'langan — öçirib bölmaydi" }
      return { success: false, error: delErr.message }
    }

    await Promise.all((files || []).map((f) => (f.r2_key ? deleteObject(f.r2_key).catch(() => {}) : null)))
    await logActivity({ actor, action: 'order_delete', orderId, order: snap, details: { files: (files || []).length } })
    return { success: true }
  } catch (err: any) {
    console.error('deleteOrderAction exception:', err)
    return { success: false, error: err.message || 'Xatolik yuz berdi' }
  }
}
