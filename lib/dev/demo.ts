// Bazasiz ko'rish (demo) rejimi. birtizim'ning o'z Supabase loyihasi ochilmaguncha interfeysni
// (bosh ekran, yon menyu, bo'limlar) login'siz ko'rsatish uchun. Ma'lumotli sahifalar bo'sh ochiladi.
//
// Yoqilishi:
//   - lokalda (`next dev`): DEV_DEMO=1
//   - jonli demo saytda: DEV_DEMO=1 va DEMO_PUBLIC=1 (amplify.yml yozadi)
// Himoya: jonli saytda faqat haqiqiy baza ULANMAGAN bo'lsa ishlaydi (manzil bo'sh yoki lokal). Haqiqiy
// Supabase manzili qo'yilgan zahoti demo o'zi o'chadi — login'siz kirish haqiqiy ma'lumotga hech qachon ochilmaydi.
export function isDemo() {
  if (process.env.DEV_DEMO !== '1') return false
  if (process.env.NODE_ENV !== 'production') return true
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL || ''
  const noRealDb = !url || /^https?:\/\/(127\.0\.0\.1|localhost)(:|\/|$)/.test(url)
  return process.env.DEMO_PUBLIC === '1' && noRealDb
}

export const DEMO_USER = {
  user: { id: 'demo', email: 'demo@birtizim.com', user_metadata: { full_name: 'Demo foydalanuvçi' } } as any,
  employee: null as any,
  role: 'admin',
  positionName: '',
  isDirector: false,
}
