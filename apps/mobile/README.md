# birtizim — telefon app (Android va iOS)

App ichida jonli **https://www.1tzm.com** ochiladi. Saytdagi har bir yangilanish app'ga darhol keladi.
Do'konga qayta chiqarish faqat shu papkadagi narsa o'zgarsa kerak bo'ladi: belgi, nom, ruxsatlar, plaginlar.

| Fayl | Nima |
|---|---|
| `capacitor.config.json` | App nomi va Android ID (`com.onetizim.app`; iOS'da hozircha `com.birtizim.app`), ochiladigan sayt, internetsiz ekran, ekran chetlari |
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

**Android Studio'siz (shu kompyuterda shunday yig'iladi):** JDK 21 va Android SDK `D:\android-tools` papkasida turadi (Capacitor 9 JDK 21 ni talab qiladi).

```powershell
$env:JAVA_HOME = 'D:\android-tools\jdk\jdk-21.0.13.1+2'; $env:ANDROID_HOME = 'D:\android-tools\sdk'
.\android\gradlew.bat -p android assembleDebug   # → android/app/build/outputs/apk/debug/app-debug.apk
```

Sinov APK'sini telefonga Play Market'siz o'rnatish mumkin: faylni telefonga yuborib, "Noma'lum manbalardan o'rnatish"ga ruxsat beriladi.

**Play Market uchun imzolangan AAB:**

1. Kalit — bir marta. Kalit `D:\android-tools\keys\1tizim-upload.jks` da yaratiladi (repodan tashqarida). Parolni `keytool` so'raydi, uni faqat egasi yozadi.
   Skript `android/keystore.properties` ga faqat kalit yo'li va nomini yozadi (git'ga tushmaydi).
   ```powershell
   powershell -ExecutionPolicy Bypass -File apps\mobile\scripts\make-keystore.ps1
   ```
   Kalit fayli va parolni ikki joyda zaxiralang. Play App Signing yoqilgani uchun yo'qolsa Google orqali tiklash mumkin, lekin bir necha kun oladi.
2. AAB — har chiqarishda. Skript parolni so'raydi (diskka yozilmaydi) va `apps/mobile/store/1tizim-v<versionCode>.aab` ni yasaydi.
   ```powershell
   powershell -ExecutionPolicy Bypass -File apps\mobile\scripts\build-aab.ps1
   ```
   Keyingi yuklashdan oldin `android/app/build.gradle` dagi `versionCode` bittaga oshiriladi.

**Android Studio bilan:**
1. [Android Studio](https://developer.android.com/studio) o'rnatiladi. U Android SDK'ni ham o'rnatadi.
2. `npx cap sync android`, so'ng `npx cap open android`.
3. Sinov uchun telefonni ulab Run ▶ bosiladi.
4. Do'kon uchun: yuqoridagi `build-aab.ps1` (yoki **Build → Generate Signed App Bundle**, o'sha kalit bilan).
   Imzo kaliti (`.jks`) va uning paroli **faqat egasida** saqlanadi va git'ga qo'shilmaydi.

## iOS

Mac yo'q: iOS loyihasi har push'da GitHub Actions'ning bepul Mac'ida yig'ilib tekshiriladi (`.github/workflows/ios.yml`, hozircha imzosiz).
App Store uchun imzoli yig'ish Apple Developer hisobi ochilgach shu workflow'ga qo'shiladi (sertifikat GitHub Secrets'ga, egasi kiritadi).

Mac bo'lsa:

1. Xcode o'rnatiladi.
2. `npx cap sync ios`, so'ng `npx cap open ios`.
   Windows'da `sync ios` ning oxirgi qadami (Swift paketlari symlink'i) ishlamaydi, shuning uchun bu qadam Mac'da bajariladi.
3. Signing & Capabilities → Apple Developer jamoasi tanlanadi.
4. **Product → Archive** → TestFlight → App Store.

## Belgini o'zgartirish

`assets/` dagi rasmlar almashtiriladi, keyin `npm run assets` ishga tushiriladi.
Manba rasmlar `public/brand/birtizim-logo*.svg` dan chizilgan.

## Push bildirishnoma (telefonga)

Ishlash tartibi:
1. Xodim app'ga kiradi, app ruxsat so'raydi va telefon tokenini saqlaydi (`push_devices` jadvali).
2. Bildirishnoma yozilganda bazadagi trigger `/api/push/dispatch` ni chaqiradi.
3. Bildirishnoma telefonga boradi. Bosilganda kerakli sahifa ochiladi.

Tizimdan chiqilganda telefon push'dan ajratiladi.

Server kalitlari kiritilmaguncha push o'chiq turadi va app ruxsat ham so'ramaydi.

**Egasi bir marta qiladi:**

1. **Baza:** `supabase/migrations/20270101_push_devices.sql` ni Supabase SQL Editor'da ishga tushirish.
2. **Android (Firebase):**
   - [console.firebase.google.com](https://console.firebase.google.com) da loyiha ochiladi.
   - Unga Android app qo'shiladi, paket nomi `com.onetizim.app`.
   - `google-services.json` yuklab olinib, `apps/mobile/android/app/` ga qo'yiladi. Bu fayl git'ga tushmaydi.
   - Project settings → Service accounts → **Generate new private key**.
   - JSON fayl matni to'liq Vercel'ga `FCM_SERVICE_ACCOUNT` sifatida kiritiladi.
3. **iPhone (Apple):**
   - Apple Developer → Keys → yangi kalit yaratiladi, unda **Apple Push Notifications service** belgilanadi.
   - Vercel'ga kiritiladi: `.p8` fayl matni — `APNS_KEY`, kalit ID — `APNS_KEY_ID`, Team ID — `APNS_TEAM_ID`.
   - Xcode'da: Signing & Capabilities → **+ Capability → Push Notifications** va **Background Modes → Remote notifications**.
   - Xcode'dan to'g'ridan-to'g'ri o'rnatib sinalganda Vercel'ga `APNS_SANDBOX=1` qo'yiladi. TestFlight va App Store uchun bu o'chiriladi.
4. Vercel'da **Redeploy**.

Kalitlar faqat Vercel'da turadi, chatga yoki git'ga yozilmaydi.
