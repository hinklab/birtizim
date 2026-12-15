# Google Play — «App content» javoblari (1tizim, com.onetizim.app)

Play Console → **Policy → App content**. Har bo'lim alohida to'ldiriladi.
Javoblar 15.12.2026 holatidagi kodga mos: ilova ichida www.1tzm.com ochiladi; Android ruxsatlari — faqat
`INTERNET` va `POST_NOTIFICATIONS`. Yangi ma'lumot turi yoki tashqi xizmat qo'shilsa — shu fayl va `/maxfiylik` yangilanadi.

Quyida variantlar Play Console'dagi inglizcha nomi bilan yozilgan (qavsda — ma'nosi).

---

## 1. Privacy policy (Maxfiylik siyosati)

- URL: **https://www.1tzm.com/maxfiylik**

## 2. App access (Kirish)

- **All or some functionality in my app is restricted** (kirish uchun login kerak).
- «Add instructions» → Name: `Demo account`
  - Username, Password va «Any other information» matni — `D:\1tzm\.env.play-demo.md` faylida
    (git'ga tushmaydi). Egasi shu fayldan Play Console'ga ko'chiradi.
- Demo login alohida **«Demo kompaniya»** ichida (kirish kodi `demo`, 15.12 da yaratilgan).
  - Ichida faqat soxta ma'lumot bor: 8 mijoz, 12 lid, 8 buyurtma, kassa yozuvlari va 3 namuna xodim.
  - Hisob kompaniya admini huquqida, platforma admini emas. Boshqa kompaniyalarni ko'rmaydi (RLS bilan tekshirilgan).
  - Qayta yaratish skripti repoda yo'q (unda parol yasaladi). Kerak bo'lsa, parol Supabase'da almashtiriladi.

## 3. Ads (Reklama)

- **No, my app does not contain ads.**

## 4. Content rating (Yosh reytingi — IARC so'rovnomasi)

- Email: ozoodnur@gmail.com
- Category: **All Other App Types** (yoki «Utility, Productivity, Communication, or Other»)
- Savollar:
  - Violence, Sexuality, Language, Controlled substances, Gambling, Crude humor, Fear → **No**
  - Does the app allow users to interact or exchange content with other users? → **Yes**
    (xodimlar ilova ichida chat va izoh yozadi; mijoz yozishmalari ko'rinadi)
  - Does the app share the user's current physical location with other users? → **No**
  - Does the app allow users to purchase digital goods? → **No**
  - Is the app a web browser or search engine? → **No**
- Kutiladigan natija: **3+ / Everyone**, «Users Interact» belgisi bilan.

## 5. Target audience (Maqsadli auditoriya)

- Age groups: **18 and over** (faqat shu).
- Ilova bolalarni jalb qilmaydi → «Appeal to children»: **No**.

## 6. News app (Yangiliklar)

- **No**

## 7. Data safety (Ma'lumotlar xavfsizligi)

### Umumiy savollar

| Savol | Javob |
|---|---|
| Does your app collect or share any of the required user data types? | **Yes** |
| Is all of the user data collected by your app encrypted in transit? | **Yes** (HTTPS) |
| Do you provide a way for users to request that their data is deleted? | **Yes** |
| Delete account URL | **https://www.1tzm.com/hisobni-ochirish** |

«Shared» (uchinchi tomonga berish): **hech biri belgilanmaydi.**
Supabase, Vercel, Cloudflare, Firebase, ElevenLabs — bizning nomimizdan ishlaydigan xizmat ko'rsatuvchilar.
Google qoidasida bu «sharing» hisoblanmaydi.

### Ma'lumot turlari

Barchasi uchun: **Collected = Yes, Shared = No, Processed ephemerally = No.**
«Required or optional» — jadvalda.

| Bo'lim → tur | Majburiy? | Maqsad (Purposes) | Izoh |
|---|---|---|---|
| Personal info → **Name** | Required | App functionality, Account management | xodim va mijoz ismi |
| Personal info → **Email address** | Optional | App functionality | mijoz kartasidagi ixtiyoriy email |
| Personal info → **User IDs** | Required | App functionality, Account management | login, xodim ID |
| Personal info → **Address** | Optional | App functionality | mijoz manzili (yetkazib berish) |
| Personal info → **Phone number** | Required | App functionality, Account management | xodim, mijoz, lid telefoni |
| Financial info → **Other financial info** | Optional | App functionality | kompaniya kassasi: kirim, chiqim, qarzlar |
| Messages → **Other in-app messages** | Optional | App functionality | chat, izohlar, mijoz yozishmalari |
| Photos and videos → **Photos** | Optional | App functionality | yuklangan rasm va dizayn fayllari |
| Photos and videos → **Videos** | Optional | App functionality | darslik videolari |
| Audio → **Voice or sound recordings** | Optional | App functionality | qo'ng'iroq yozuvlari (telefoniya ulangan bo'lsa) |
| Files and docs → **Files and docs** | Optional | App functionality | yuklangan hujjatlar (PDF va h.k.) |
| App activity → **App interactions** | Required | App functionality, Analytics | onlayn vaqt: faol, harakatsiz, boshqa oynada |
| App activity → **Other user-generated content** | Optional | App functionality | buyurtma, lid, vazifa matnlari |
| App info and performance → **Diagnostics** | Required | Analytics, App functionality | sahifa tezligi (yuklanish vaqti, internet turi) |
| Device or other IDs → **Device or other IDs** | Optional | App functionality | push tokeni (bildirishnoma uchun) |

**Belgilanmaydigan** (yig'ilmaydi): Location, Contacts (telefon kontaktlari), Calendar, Health and fitness,
Web browsing history, Emails, SMS or MMS, Music files, Race/ethnicity/religion/political, Credit score,
Payment info, Purchase history, Crash logs, In-app search history, Installed apps.

## 8. Government apps

- **No**

## 9. Financial features (Moliyaviy funksiyalar)

- **My app doesn't provide any financial features.**
  (Ilova kompaniyaning ichki hisobini yuritadi; bank, kredit, to'lov yoki kripto xizmati emas.)

## 10. Health apps

- **No** (sog'liq funksiyasi yo'q).

## 11. Ruxsatlar (Permissions)

Alohida deklaratsiya kerak emas:
- `INTERNET` — oddiy ruxsat.
- `POST_NOTIFICATIONS` — bildirishnoma.

Joylashuv, kamera, mikrofon, kontaktlar, fon xizmati yoki SMS ruxsatlari yo'q.

---

## Egasi uchun tartib

1. Ilovani Play Console'da yaratish (Play 2 dan keyin).
2. Shu fayl bo'yicha 1–11 bo'limlarni to'ldirish.
3. App access uchun demo login kiritish.
4. Store listing — `listing.md` va `play/` papkasidagi rasmlar.
