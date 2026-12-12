# birtizim — Windows dasturi (.exe)

Electron dasturi. Ichida jonli **https://www.1tzm.com** ochiladi, shuning uchun saytdagi har bir yangilanish dasturga darhol keladi.

Imkoniyatlari:
- Kirish (login) dastur yopilsa ham saqlanadi.
- Faqat 1tzm.com dastur ichida ochiladi. Telegram, Instagram va boshqa havolalar Windows brauzerida ochiladi.
- Fayllarni yuklab olishda "Saqlash" oynasi chiqadi.
- Internet yo'q bo'lsa, o'zimizning ekran chiqadi. Internet qaytsa, sayt o'zi qayta ochiladi.
- Oyna fonda turganda yangi bildirishnoma kelsa, **Windows bildirishnomasi** chiqadi. Bosilsa, dastur oldinga chiqib kerakli sahifani ochadi.
- Dastur ikkinchi marta ochilsa, yangi oyna emas, mavjud oyna oldinga chiqadi.

## Yig'ish

```bash
cd apps/desktop
npm install
npm run dist      # → dist/birtizim-setup-<versiya>.exe
```

`npm start` buyrug'i dasturni yig'masdan ishga tushiradi (sinash uchun).

## Yangi versiya chiqarish (o'zi yangilanadi)

O'rnatilgan dastur har ochilganda GitHub Releases'dan (`hinklab/birtizim`) yangi versiyani tekshiradi. Yangisi bo'lsa, o'zi yuklab olib o'rnatadi.

1. `package.json` dagi `version` oshiriladi, masalan `1.0.1`.
2. `GH_TOKEN=<egasining GitHub tokeni> npm run release`.
   Bu buyruq .exe'ni yig'adi va GitHub'da release ochadi.
   Tokenni egasi o'zi kiritadi, u chatga va git'ga yozilmaydi.

Bu faqat dasturning o'zi (belgi, oyna, bildirishnoma) o'zgarganda kerak. Sayt o'zgarishlari uchun yangi versiya chiqarish shart emas.

## Imzo

Kod imzolash sertifikati yo'q. Shuning uchun birinchi o'rnatishda Windows "Noma'lum nashriyotchi" (SmartScreen) deb ogohlantiradi.
O'tish uchun: **Batafsil → Baribir ishga tushirish**.
Sertifikat olinsa, `package.json` → `build.win` ga qo'shiladi va ogohlantirish yo'qoladi.
