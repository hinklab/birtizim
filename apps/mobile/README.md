# birtizim — telefon app (Android va iOS)

App ichida jonli **https://www.1tzm.com** ochiladi. Saytdagi har bir yangilanish app'ga darhol keladi.
Do'konga qayta chiqarish faqat shu papkadagi narsa o'zgarsa kerak bo'ladi: belgi, nom, ruxsatlar, plaginlar.

| Fayl | Nima |
|---|---|
| `capacitor.config.json` | App nomi va ID (`com.birtizim.app`), ochiladigan sayt, internetsiz ekran, ekran chetlari |
| `www/offline.html` | Internet yo'q bo'lganda chiqadigan ekran |
| `assets/` | Belgi va splash manbalari → `npm run assets` barcha o'lchamlarni yaratadi |
| `android/`, `ios/` | Native loyihalar |

Tashqi havolalar (Telegram, Instagram, boshqa saytlar) telefonning o'z brauzerida ochiladi.
Faqat `1tzm.com` app ichida qoladi.

## Bir martalik tayyorgarlik

```bash
cd apps/mobile
npm install
```

## Android

1. [Android Studio](https://developer.android.com/studio) o'rnatiladi. U Android SDK'ni ham o'rnatadi.
2. `npx cap sync android`, so'ng `npx cap open android`.
3. Sinov uchun telefonni ulab Run ▶ bosiladi.
4. Do'kon uchun: **Build → Generate Signed App Bundle** (AAB).
   Imzo kaliti (`.jks`) va uning paroli **faqat egasida** saqlanadi va git'ga qo'shilmaydi.
   Kalit yo'qolsa, app'ni yangilab bo'lmaydi.

## iOS (faqat Mac'da)

1. Xcode o'rnatiladi.
2. `npx cap sync ios`, so'ng `npx cap open ios`.
   Windows'da `sync ios` ning oxirgi qadami (Swift paketlari symlink'i) ishlamaydi, shuning uchun bu qadam Mac'da bajariladi.
3. Signing & Capabilities → Apple Developer jamoasi tanlanadi.
4. **Product → Archive** → TestFlight → App Store.

## Belgini o'zgartirish

`assets/` dagi rasmlar almashtiriladi, keyin `npm run assets` ishga tushiriladi.
Manba rasmlar `public/brand/birtizim-logo*.svg` dan chizilgan.
