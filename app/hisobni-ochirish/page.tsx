// Hisobni o'chirish — ochiq sahifa (Google Play «Data safety» talabi, 2026-12-15): qanday so'raladi, nima o'chadi, nima qoladi.
// Bu tartib 15.12 dagi haqiqiy o'chirishga mos: xodim yozuvi o'chganda bildirishnoma, PIN, push va onlayn vaqt ham o'chadi
// (on delete cascade), tarix va xabarlar esa muallifsiz qoladi.

import type { Metadata } from 'next'
import { LegalPage, List, Section } from '@/components/legal/LegalPage'
import { APP_NAME, CONTACT_EMAIL } from '@/lib/legal'

export const metadata: Metadata = { title: `Hisobni öçiriş — ${APP_NAME}` }

export default function DeleteAccountPage() {
  const subject = encodeURIComponent(`${APP_NAME}: hisobni öçiriş`)
  return (
    <LegalPage title="Hisobni öçiriş">
      <Section title="Qanday söraş mumkin">
        <p>{APP_NAME} hisobingizni va unga tegişli ma'lumotlarni öçirişni söraş uçun:</p>
        <List items={[
          <>
            <a href={`mailto:${CONTACT_EMAIL}?subject=${subject}`} className="font-medium text-[#373435] underline underline-offset-4">{CONTACT_EMAIL}</a>{' '}
            manziliga xat yozing;
          </>,
          'xatda kiriş loginingiz yoki telefon raqamingizni va kompaniyangiz nomini körsating;',
          'yoki kompaniyangiz rahbariga ayting — u sörovni bizga yuboradi.',
        ]} />
        <p>Sörov sizdan kelganini tekşiramiz va 30 kun içida bajaramiz. Bajarilgaç, xat bilan xabar beramiz.</p>
      </Section>

      <Section title="Nima öçiriladi">
        <List items={[
          'hisobingiz va kiriş logini;',
          'ism, telefon va lavozim;',
          'PIN kod, telefon push tokeni va bildirişlar;',
          'onlayn vaqt yozuvlari, darslik va test natijalari.',
        ]} />
      </Section>

      <Section title="Nima qoladi">
        <p>
          Kompaniya işi uçun kiritilgan yozuvlar — buyurtmalar, tölovlar, mijozlar, yozişmalar va harakatlar tarixi — kompaniyada qoladi,
          çunki ular kompaniyaga tegişli. Ularda sizning ismingiz endi körinmaydi.
        </p>
        <p>Qonun böyiça saqlanişi şart bölgan moliyaviy yozuvlar belgilangan muddat tugagunça saqlanadi.</p>
      </Section>

      <Section title="Hisobni öçirmasdan">
        <p>
          Faqat ayrim ma'lumotni tuzatiş yoki öçiriş kerak bölsa ham, şu manzilga yozing yoki kompaniyangiz rahbariga murojaat qiling.
          Kirişni vaqtinça töxtatiş kerak bölsa, rahbar hisobingizni bloklay oladi.
        </p>
      </Section>
    </LegalPage>
  )
}
