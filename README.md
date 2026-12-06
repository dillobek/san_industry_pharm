# San Industry Pharm — ERP, CRM, Telegram WebApp va API

Hamma qism JavaScript'da yozilgan: backend Node.js + Express, frontend React + Vite. Ma'lumotlar bazasi PostgreSQL.

```
farm_project/
├─ apps/
│  ├─ api/       Node.js + Express + PostgreSQL (REST API, OTP, Click/Payme, webhooklar)
│  ├─ erp/       ERP paneli (React)          → http://localhost:5173
│  ├─ crm/       CRM paneli (React)          → http://localhost:5174/crm/
│  └─ webapp/    Telegram WebApp (React)     → http://localhost:5175/tg/
├─ packages/
│  └─ shared/    Umumiy: API mijoz, OTP login, UI komponentlar, uslublar
├─ docker-compose.yml   PostgreSQL 16
└─ .env.example
```

## 1. Ishga tushirish (Windows)

Kerak bo'ladi: **Node.js 20+** va **PostgreSQL 16**. PostgreSQL'ni Docker Desktop orqali yoki oddiy o'rnatuvchi bilan qo'yish mumkin.

```powershell
cd C:\Users\user\Desktop\farm_project

# 1) PostgreSQL (Docker bilan)
docker compose up -d

# 2) .env fayl
copy .env.example .env
node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
#   ↑ chiqqan qiymatni .env ichidagi APP_MASTER_KEY= ga yozing

# 3) Kutubxonalar, migratsiya, boshlang'ich ma'lumot
npm install
npm run migrate
npm run seed -- --demo                # --demo: namuna mahsulot, xomashyo va retseptlar
npm run cli -- admin:create admin "Ismingiz"     # parol so'raladi (kamida 8 belgi, harf + raqam)

# 4) Ishga tushirish (har biri alohida terminalda)
npm run dev:api
npm run dev:erp
npm run dev:crm
npm run dev:webapp
```

ERP'ni oching: http://localhost:5173 va `admin` login hamda o'zingiz kiritgan parol bilan kiring. CRM'ga ham xuddi shu login bilan kirasiz: http://localhost:5174/crm/

Boshqa xodimlarga login va parolni **ERP → Foydalanuvchilar** bo'limida berasiz. Parolni unutsangiz, server terminalida tiklanadi: `npm run cli -- admin:password admin`

## 2. Maxfiy ma'lumotlar qanday saqlanadi

`.env` faylida faqat bitta sir saqlanadi: **`APP_MASTER_KEY`**. Qolgan hammasi **ERP → Sozlamalar → Integratsiyalar** sahifasida kiritiladi va bazada saqlanadi:

| Nima | Qanday saqlanadi | Nega shunday |
|---|---|---|
| Admin panel parollari | **scrypt xesh** (har bir parolga alohida tuz) | Faqat solishtiriladi, asl parol hech qayerda saqlanmaydi |
| OTP kodlar | **HMAC-SHA256 xesh** (`otp_codes.code_hash`) | Faqat solishtiriladi, asl kod kerak emas |
| Refresh tokenlar | **SHA-256 xesh** (`refresh_tokens.token_hash`) | Baza o'g'irlansa ham sessiyani tiklab bo'lmaydi |
| Eskiz (SMS/OTP) email, parol, token | **AES-256-GCM shifr** (`secrets`) | SMS yuborish uchun asl qiymat kerak, xeshdan uni qaytarib bo'lmaydi |
| Click, Payme kalitlari | **AES-256-GCM** | To'lov imzosini tekshirish uchun asl kalit kerak |
| Telegram bot token, Meta tokenlari | **AES-256-GCM** | API chaqiruvlari uchun asl kalit kerak |
| JWT imzo kaliti | **AES-256-GCM**, birinchi ishga tushishda avtomatik yaratiladi | — |

**Muhim:** tashqi xizmat kalitlarini (Click, Payme, Eskiz, bot token) *xeshlab bo'lmaydi*. Xesh bir tomonlama, undan asl qiymatni olib bo'lmaydi, kalit esa ishlatish uchun kerak. Shuning uchun ular shifrlanadi. Shifrlash kaliti `APP_MASTER_KEY` bazadan alohida (`.env`'da) turadi. Baza nusxasi tashqariga chiqib ketsa ham, bu kalitsiz sirlarni o'qib bo'lmaydi.

- Panelda kalit qiymati **hech qachon qayta ko'rsatilmaydi**. Faqat "o'rnatilgan/yo'q" holati va barmoq izining (fingerprint) 8 belgisi ko'rinadi.
- Kalitni o'zgartirish audit jurnaliga yoziladi, qiymatning o'zi yozilmaydi.
- Kalitni server terminalidan ham kiritish mumkin. Bunda qiymat ekranda ko'rinmaydi: `npm run cli -- secret:set payme.key`
- ⚠️ `APP_MASTER_KEY` yo'qolsa, shifrlangan sirlarni ochib bo'lmaydi. Uning zaxira nusxasini xavfsiz joyda saqlang.

## 3. Kirish usullari

**Admin panel (ERP va CRM): login + parol.**
- Login katta-kichik harfni farqlamaydi.
- Parol kamida 8 belgi bo'lishi kerak, ichida harf va raqam bo'lsin.
- 5 marta noto'g'ri kiritilsa, akkaunt 15 daqiqaga qulflanadi.
- Login bor-yo'qligi javobdan bilinmaydi: ikkala holatda ham "Login yoki parol noto'g'ri" chiqadi.
- Parolni o'zgartirish uchun chap pastdagi `***` tugmasini bosing. Parol o'zgarganda boshqa qurilmalardagi sessiyalar yopiladi.
- Admin xodimning parolini o'zgartirsa ham, o'sha xodimning barcha sessiyalari yopiladi.
- Panelga faqat xodim rollari kira oladi. Agent, haydovchi va mijoz panelga kira olmaydi.

**SMS-OTP faqat mobil ilova uchun.** Sayt va Telegram SMS ishlatmaydi.
- **Mobil ilova / sayt:** yangi raqam avtomatik "Mijoz" bo'lib ro'yxatdan o'tadi.
- **Telegram WebApp:** `initData` imzosi bot tokeni bilan tekshiriladi. Birinchi marta kirganda "Raqamni ulashish" tugmasi chiqadi: raqamni Telegram o'zi tasdiqlaydi (imzolangan kontakt), Telegram akkaunt shu raqamga bog'lanadi. SMS yuborilmaydi.
- **Sayt:** buyurtma SMS tasdiqsiz qabul qilinadi (`POST /api/public/orders`), menejer qo'ng'iroq qilib tasdiqlaydi.
- **Mobil ilova:** telefon + SMS-OTP (`/api/auth/otp/*`).
- OTP cheklovlari (ilova): kod 120 soniya amal qiladi, 5 ta urinish beriladi, qayta yuborish 60 soniyadan keyin, bir raqamga soatiga 5 ta SMS. Hammasini **Sozlamalar → OTP** bo'limida o'zgartirish mumkin.
- Yuborish usuli: **Eskiz.uz SMS** yoki **Telegram bot** (raqam botga bog'langan bo'lsa).
- Access token 15 daqiqa amal qiladi, refresh token 30 kun. Refresh token har ishlatilganda yangisiga almashtiriladi (rotatsiya). Foydalanuvchi bloklansa, uning barcha sessiyalari yopiladi.

## 4. To'lov tizimlari

**Click** (Shop API). Click kabinetida quyidagilarni ko'rsating:
- Prepare URL: `https://SIZNING-DOMEN/api/payments/click/prepare`
- Complete URL: `https://SIZNING-DOMEN/api/payments/click/complete`
- `merchant_trans_id` = buyurtma ID. Imzo MD5 bilan tekshiriladi.

**Payme** (Merchant API, JSON-RPC). Endpoint: `https://SIZNING-DOMEN/api/payments/payme`
- Hisob maydoni: `order_id`.
- `CheckPerformTransaction`, `CreateTransaction`, `PerformTransaction`, `CancelTransaction`, `CheckTransaction` va `GetStatement` metodlari yozilgan.
- 12 soatlik timeout va qayta so'rovlarga xavfsiz javob (idempotentlik) ham bor.
- Test uchun `payme.test_key` ni kiriting. Production kaliti (`payme.key`) kiritilgach, to'lov havolasi avtomatik `checkout.paycom.uz` ga o'tadi.

Onlayn to'lov kelganda buyurtma "to'langan" holatiga o'tadi va pul Click/Payme kassa hisobiga avtomatik tushadi.

## 5. Telegram bot va WebApp

1. ERP → Sozlamalar → Integratsiyalar bo'limida `telegram.bot_token` va `telegram.webhook_secret` ni kiriting.
2. WebApp'ni build qiling (`npm run build`) va `https://SIZNING-DOMEN/tg/` manziliga joylang.
3. Webhook'ni o'rnating:
   `npm run cli -- telegram:set-webhook https://SIZNING-DOMEN https://SIZNING-DOMEN/tg/`
4. Botga yozilgan xabarlar CRM → Chatlar bo'limiga tushadi va har bir yangi suhbat avtomatik lidga aylanadi.

WebApp foydalanuvchi roliga qarab o'zgaradi:
- **Mijoz/dorixona:** katalog (dona yoki blok), savat, Click/Payme bilan to'lov, buyurtmalar tarixi.
- **Sotuv agenti:** balans, dorixonaga sotish, to'lov qabul qilish, kassaga topshirish, ombordan tovar so'rash.
- **Glavni admin:** bugungi hisobot va agent so'rovlarini tasdiqlash.

## 6. Meta (Instagram/Facebook) lidlari

- Webhook: `https://SIZNING-DOMEN/api/webhooks/meta`. Integratsiyalarga `meta.verify_token`, `meta.app_secret` va `meta.page_access_token` ni kiriting.
- Lead Ads formalari CRM lidiga aylanadi. CRM → Reklama manbalari bo'limida kampaniyaga `meta_form_id` yozilsa, lid shu kampaniyaga bog'lanadi.
- Messenger/Instagram Direct xabarlari Chatlar bo'limiga tushadi.
- Saytdagi forma `POST /api/public/leads` ga yuboriladi. `utm_campaign` kampaniyaga bog'lanadi.

## 7. Biznes jarayonlar (qisqacha)

- **Ishlab chiqarish:** partiya → retsept bo'yicha xomashyo FEFO tartibida ombordan yechiladi (tannarx shu yerda hisoblanadi) → ishlab chiqarish → qadoqlash → QC. QC'gacha tayyor mahsulot karantinda turadi va sotilmaydi.
- **QC:** natijalar kiritiladi. Barcha ko'rsatkichlar muvofiq bo'lmaguncha tasdiqlab bo'lmaydi. Tasdiqlangach partiya sotuvga ochiladi, rad etilsa bloklanadi. Kiruvchi xomashyo ham shu tekshiruvdan o'tadi.
- **Sotuv:** buyurtma holatlari: yangi → tasdiqlandi → yig'ilmoqda (tovar ombordan FEFO bo'yicha yechiladi) → yo'lda → yetkazildi.
- **Agentlar:** agent balansi = qo'lidagi tovar + mijozlar qarzi + qo'lidagi naqd. Ombordan tovar olish, qaytarish va kassaga topshirish admin tasdig'idan o'tadi. Dorixonaning kredit limiti tekshiriladi. Akt sverka istalgan davr uchun olinadi.
- **Moliya:** kassalar, kirim-chiqim, foyda va zarar. Hisobotlar Excel uchun CSV ko'rinishida yuklanadi.

## 8. Productionga chiqarish

`deploy/` papkasida ushbu server uchun production sozlamalari bor. Serverda
`/opt/san_industry_pharm` manziliga repository klonlanadi va `.env` fayli
`deploy/.env.production.example` asosida yaratiladi. `.env` Git'ga qo'shilmaydi.
`deploy/update.sh` GitHub `main` branch'ini tekshiradi, yangi commit bo'lsa
`git reset --hard` qiladi, Node 20 Docker image orqali to'rtta frontendni build
qiladi va PostgreSQL hamda API containerlarini yangilaydi. Systemd timer bu
tekshiruvni har daqiqada ishga tushiradi. Ma'lumotlar bazasi Docker volume'da
saqlanadi. Nginx konfiguratsiyasi `deploy/nginx.conf` faylida; HTTPS sertifikatni
DNS server IP'siga yo'nalgach Certbot o'rnatadi.

Production manzillari:
- `miss.sanindustrypharm.uz` — asosiy ERP paneli
- `my.sanindustrypharm.uz` — xodimlar ERP paneli, CRM `/crm/` da
- `web.sanindustrypharm.uz/tg/` — Telegram WebApp
- `api.sanindustrypharm.uz/api/` — API
- `sanindustrypharm.uz` va `www` — asosiy landing sayt

Frontendlarning har bir domenidagi `/api/` yo'li ichki API'ga proksi qilinadi.
Bu frontend kodi ishlatadigan nisbiy API manzilini saqlaydi.

Eski 301 redirect brauzer keshida qolgan bo'lsa,
`https://sanindustrypharm.uz/refresh-landing` manzilini bir marta oching.
Bu faqat shu domenning brauzer keshini tozalab, landingga qaytaradi.

Productionda birinchi admin (yoki eski, telefon bilan yaratilgan admin'ga login/parol berish) serverda shunday yaratiladi:

```
cd /opt/san_industry_pharm
docker compose --env-file .env -f deploy/docker-compose.prod.yml -p sanindustrypharm exec api node apps/api/src/cli/index.js admin:create admin "Ism Familiya"
```

Parolni tiklash: shu buyruqda `admin:create admin "Ism Familiya"` o'rniga `admin:password admin` yozing.

```
npm run build                 # apps/erp/dist, apps/crm/dist, apps/webapp/dist
NODE_ENV=production OTP_DEV_CONSOLE=false TRUST_PROXY=true npm start
```

nginx sozlamasi:
- `/api` → `http://127.0.0.1:4000`
- `/` → `apps/erp/dist`
- `/crm/` → `apps/crm/dist`
- `/tg/` → `apps/webapp/dist`

SPA bo'lgani uchun har birida `try_files $uri /index.html` kerak. HTTPS (SSL) majburiy: Telegram, Click va Payme faqat https bilan ishlaydi.

## 9. Hozircha qo'lda bajariladigan qismlar

- **E-faktura:** holati qo'lda belgilanadi (qoralama/yuborildi/imzolandi). EDO operatori (Didox, Faktura.uz va h.k.) API'si tanlangach ulanadi.
- **Instagram/Facebook'ga javob:** CRM'dan Telegram'ga javob yuboriladi. Instagram/Facebook'ga javob uchun Meta Send API ulanishi kerak.
- **PDF hisobotlar va partiya pasporti:** hozircha CSV ko'rinishida chiqadi.
- **Mobil ilova (React Native/Flutter):** shu API'dan foydalanadi (`/api/auth/otp/*`, `/api/shop/*`, `/api/agent/*`). Ekranlari dizaynda tayyor.

## Asosiy sayt (landing) — apps/site

`sanindustrypharm.uz` — katalog, savat (dona/blok), SMS'siz buyurtma (menejer qo'ng'iroq qilib tasdiqlaydi), Click/Payme to'lov, aloqa formasi (CRM'ga lead bo'lib tushadi, UTM bilan).

- Lokal: `npm run dev:site` → http://localhost:5176
- Rasmlar: `apps/site/public/images/` ga `hero.jpg`, `factory.jpg`, `cert-1.jpg`, `cert-2.jpg`, `cert-3.jpg` qo'ying (bo'lmasa naqshli joy ko'rinadi). Mahsulot rasmlari ERP → Mahsulotlar → rasm URL orqali.

## Telegram bot

Token ERP → Sozlamalar → Integratsiyalar → `telegram.bot_token` ga kiritiladi. Saqlangan zahoti bot ulanadi (getMe, menyu tugmasi, /start).
Standart rejim — **polling** (webhook/domen shart emas). "Telegram bot" kartasida holat va xatolar ko'rinadi.
WebApp tugmasi uchun: Sozlamalar → OTP va umumiy → Telegram WebApp manzili = `https://web.sanindustrypharm.uz/tg/`.
Webhook kerak bo'lsa: rejim = webhook va API ochiq manzili = `https://api.sanindustrypharm.uz`.
CLI: `node apps/api/src/cli/index.js telegram:status`

## Telegram WebApp — bo'limlar

Pastki menyu: **Mahsulotlar · Savat · Profil** (agent va admin uchun qo'shimcha "Agent" / "Admin").
- **Mahsulotlar:** qidiruv, shakl bo'yicha saralash, mahsulot kartasi, donalab savatga qo'shish.
- **Savat:** donalab va ulgurji savat alohida; rasmiylashtirish (manzil, Click/Payme/naqd/bank).
- **Profil:** buyurtmalarim; **katta miqdorda xarid** (blok narxlari, pog'onalar, ulgurji savat, maxsus narx so'rovi — CRM'ga lid);
  **agent bo'lish** arizasi (CRM'ga lid; ERP → Foydalanuvchilar'da rolini "agent" qilsangiz ariza tasdiqlanadi va Telegram'ga xabar boradi);
  **til:** O'zbekcha / Ўзбекча / Русский (tanlov profilda saqlanadi).
