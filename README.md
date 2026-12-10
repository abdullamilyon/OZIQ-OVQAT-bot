# Oziq-ovqat do'koni (Telegram Mini App)

## Ishga tushirish
1. `cp .env.example .env` va qiymatlarni to'ldiring.
2. `npm install`
3. `npx prisma db push` (jadvallarni yaratadi)
4. `npm run dev`
5. Telegram'da BotFather orqali bot uchun Mini App URL'ini `WEBAPP_URL` ga moslang.

## Hozir bor
- Mijoz ilovasi: kategoriyalar, qidiruv, savat, buyurtma (narx serverda hisoblanadi).
- Buyurtma kelganda adminlarga Telegram xabari yuboriladi.
- Admin API: buyurtmalar, holat o'zgartirish, mijozlar, mahsulot narxi/chegirma/qoldiq.
- Mijozlar telefon raqami orqali aniqlanadi (takror yaratilmaydi).

## Hali yo'q (keyingi bosqich)
- Admin paneli interfeysi (hozir faqat API).
- Xodimlar, rollar va harakatlar tarixi (Activity_Logs).
- Bonus hisoblash, Excel eksport, statistika grafiklari.
- Mahsulot rasmini yuklash (hozir rasm URL orqali).
- Sevimlilar va Payments jadvali.
