// Maxfiylik siyosati — ochiq sahifa (Play Market va App Store talabi, 2026-12-15).
// Matn tizim haqiqatda nima yig'ishiga mos: yangi ma'lumot turi yoki tashqi xizmat qo'shilsa — shu yerga ham yoziladi.

import type { Metadata } from 'next'
import { LegalPage, List, Section } from '@/components/legal/LegalPage'
import { APP_NAME, CONTACT_EMAIL, OWNER_NAME, SITE } from '@/lib/legal'

export const metadata: Metadata = { title: `Maxfiylik siyosati — ${APP_NAME}` }

export default function PrivacyPage() {
  const owner = OWNER_NAME || APP_NAME
  const contact = CONTACT_EMAIL
    ? <a href={`mailto:${CONTACT_EMAIL}`} className="font-medium text-[#373435] underline underline-offset-4">{CONTACT_EMAIL}</a>
    : 'kompaniyangiz rahbari orqali'
  return (
    <LegalPage title="Maxfiylik siyosati">
      <Section title="Bu hujjat nima haqida">
        <p>
          {APP_NAME} — kompaniyalar uçun iş tizimi: mijozlar va lidlar, buyurtmalar, moliya, xodimlar va öqitiş. Tizim {SITE} saytida
          va telefon ilovasida işlaydi; ilova şu saytning özini oçadi. Tizim egasi — {owner}.
        </p>
        <p>
          Tizimdan kompaniyalar öz xodimlari bilan foydalanadi. Kompaniya kiritgan ma'lumotlar şu kompaniyaga tegişli:
          kompaniya ularni boşqaradi, biz esa saqlaymiz va işlatiş imkonini beramiz. Har kompaniya ma'lumoti boşqa kompaniyalardan ajratilgan.
        </p>
      </Section>

      <Section title="Qanday ma'lumot yiğiladi">
        <List items={[
          <><b>Hisob:</b> ism, telefon, kiriş logini, lavozim va rol. Parol va PIN kod faqat şifrlangan (xeş) körinişda saqlanadi.</>,
          <><b>Iş ma'lumotlari:</b> mijozlar, lidlar, buyurtmalar, tölovlar, xarajatlar, vazifalar, izohlar va yuklangan fayllar (rasm, hujjat, video).</>,
          <><b>Yozişmalar va qöng'iroqlar</b> (kompaniya ulagan bölsa): Telegram biznes yozişmalari, Instagram/Facebook reklama formasidan kelgan lidlar, telefoniya orqali qöng'iroqlar röyxati va yozuvlari.</>,
          <><b>Onlayn vaqt</b> (faqat xodimlar uçun): tizim oçiq paytda faol, harakatsiz yoki boşqa oynada bölgan vaqt oraliqlari. Boşqa saytlar va dasturlar nomi yozilmaydi.</>,
          <><b>Öqitiş:</b> darslik videosi qayergaça körilgani va test javoblari.</>,
          <><b>Qurilma va texnik ma'lumot:</b> push bildiriş uçun telefon tokeni va platformasi (Android/iOS), sahifa tezligi diagnostikasi (yuklaniş vaqti, internet turi), server jurnallaridagi IP manzil.</>,
        ]} />
        <p>Joylaşuv, kontaktlar röyxati, mikrofon va kamera foydalanuvçi özi fayl tanlamagunça olinmaydi. Reklama uçun ma'lumot yiğilmaydi.</p>
      </Section>

      <Section title="Ma'lumot nima uçun işlatiladi">
        <List items={[
          'tizimga kiriş va rolga qarab ruxsat beriş;',
          'kompaniyaning kundalik işi: buyurtma, mijoz, moliya va xodimlar hisobi;',
          'xodimga kerakli bildirişlarni yuboriş (saytda va telefonga push);',
          'rahbarga xodimlarning iş vaqti va öqiş natijasini körsatiş;',
          'tizim xatolari va sekinligini topiş va tuzatiş.',
        ]} />
        <p>Ma'lumot sotilmaydi va reklama uçun boşqalarga berilmaydi.</p>
      </Section>

      <Section title="Kimlar bilan ulaşiladi">
        <p>Tizim işlaşi uçun quyidagi xizmatlardan foydalaniladi. Ular ma'lumotni faqat şu vazifa uçun işlatadi:</p>
        <List items={[
          'Supabase — ma\'lumotlar bazasi va kiriş;',
          'Vercel — sayt serveri;',
          'Cloudflare R2 — fayl va videolarni saqlaş;',
          'Google Firebase va Apple — telefonga push bildiriş yuboriş;',
          'ElevenLabs — darslik videosini matnga aylantiriş (admin buyurganda);',
          'Telegram, Meta (Instagram/Facebook) va telefoniya xizmati — kompaniya özi ulagan bölsa, yozişma, lid va qöng\'iroqlarni olib keliş.',
        ]} />
        <p>Qonun talab qilgan hollarda ma'lumot vakolatli davlat organlariga berilişi mumkin.</p>
      </Section>

      <Section title="Saqlaş va himoya">
        <p>
          Ma'lumot şifrlangan ulaniş (HTTPS) orqali uzatiladi. Har xodim faqat öz roliga ruxsat berilgan bölimlarni köradi.
          Ma'lumot kompaniya tizimdan foydalanayotgan muddat davomida saqlanadi.
        </p>
      </Section>

      <Section title="Sizning huquqlaringiz">
        <p>
          Öz ma'lumotingizni köriş, tuzatiş yoki hisobingizni öçirişni söraşingiz mumkin. Tartibi{' '}
          <a href="/hisobni-ochirish" className="font-medium text-[#373435] underline underline-offset-4">Hisobni öçiriş</a> sahifasida.
        </p>
      </Section>

      <Section title="Bolalar">
        <p>Tizim iş uçun möljallangan va 16 yoşgaça bolalarga möljallanmagan.</p>
      </Section>

      <Section title="Özgarişlar va aloqa">
        <p>Siyosat özgarsa, şu sahifa yangilanadi va yuqoridagi sana almaşadi.</p>
        <p>Savollar uçun: {contact}.</p>
      </Section>
    </LegalPage>
  )
}
