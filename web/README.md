# MediScan web: хмарне демо

Копія `apps/web` основного репозиторію (React 19, Mantine, Vite, i18next uk / en) під API з `../api`. Інтерфейс той самий:
робочий список, картка з переглядачем і тепловою картою, оцінки й висновок, PDF, динаміка, статистика, адміністрування,
мобільне завантаження. Фронт звертається лише до відносного `/api`, секретів у ньому немає.

## Що змінено щодо `apps/web`

| Було | Стало |
|---|---|
| SSE `EventSource('/api/events')` | `src/api/events.ts`: опитування `GET /api/changes?since=` раз на 3 с; у фоновій вкладці пауза, після повернення одразу запит. Сигнал критичного випадку з поля `critical` |
| OHIF, повернення в PACS, DICOM-вузол, DICOM-завантаження й конфлікт пацієнтів | прибрано; лишився власний переглядач. Завантаження: лише JPEG / PNG |
| теплова карта: маска малюється в canvas і фарбується через `getImageData` | маска — звичайний `<img>`, палітра — SVG-фільтр (`feColorMatrix` + `feComponentTransfer`) з тими самими 256 значеннями, що `colorize`. Пікселі не читаються, тож CORS на B2 не потрібен |
| `/api/health/details` (Orthanc, Redis, модель) | `/api/health/deep` (БД, B2, HF Space), раз на 60 с |
| — | екран «Запуск системи…» на старті: опитує `/api/health/deep`, поки сервер, сховище й сервіс аналізу не відповідять |
| сторінка «Про систему», банер демо, дисклеймери в інтерфейсі | прибрано. Застереження «Не є медичним виробом.» лишилось одним рядком у футері PDF. Назва й версія моделі та пороги в інтерфейс і PDF не потрапляють |
| — | пацієнт: показується те, що ввів лаборант (ПІБ або код), внутрішній номер дрібно поруч. Пошук у робочому списку і за ім'ям |
| — | 429 `UPLOAD_RATE_LIMITED` і `DEMO_FULL`: зрозумілі повідомлення; на сторінці завантаження видно, скільки знімків лишилось цієї години |
| QR на `/m` з адреси, яку віддавав API (`PUBLIC_URL`) | `src/lib/device.ts`: усі посилання й QR будуються з `window.location.origin`. На сторінці завантаження кнопка «Сфотографувати телефоном» відкриває вікно з QR на `<origin>/m` (бібліотека `qrcode`, без зовнішніх сервісів) |
| мобільний режим лише за шириною вікна | телефон = `(pointer: coarse) and (max-width: 768px)`. Після входу лаборант іде на `/m`, лікар на компактний робочий список; звужене вікно на десктопі нічого не перемикає. Унизу «Повна версія» / «Мобільна версія», вибір у `localStorage` (`ms-view`). `/m` відкривається й з десктопа |
| вибрав файл → одразу аналіз | двоетапно: файли стають чернетками в браузері (`src/lib/draft.ts`, `components/uploads/useDrafts.ts`, `DraftCard.tsx`): мініатюра, пацієнт (код з автопідказкою або ПІБ з точним пошуком), стать, рік, проєкція, дата, примітка; поворот, видалення, «Заповнити для всіх». «Відправити на аналіз (N)» перевіряє поля, шле картки по одній зі станом кожної й веде на `/uploads?batch=…` (`SentPage`). На `/m`: фото → прев'ю з поворотом і рамкою → пацієнт і проєкція → «Відправити» / «Перезняти». Біля поля пацієнта попередження не вводити справжні дані |
| вхід: «локальний сервер лікарні» | демо-облікові записи `doctor` / `lab` / `admin` з ролями (клік підставляє логін), паролів на сторінці немає |

### Чому без CORS на B2

`/api/studies/:id/image` і `/heatmap` відповідають 302 на підписане посилання B2. Браузер показує таке зображення в `<img>` без
CORS, але canvas після `drawImage` стає «забрудненим», і `getImageData` кидає помилку. Варіантів два:
`crossOrigin="anonymous"` + правило CORS на бакеті (з окремим списком дозволених доменів, де треба тримати і продакшн,
і прев'ю-домени Vercel, і localhost) або не читати пікселі. Друге простіше: палітру накладає SVG-фільтр на GPU, а
результат збігається з `colorize` до 1–2 рівнів на канал (перевірено в Chrome на всіх 256 рівнях; тест `src/demo/demo.test.tsx`
перевіряє таблиці фільтра проти `buildLut`). Конфігурація бакета не змінюється.

## Локально проти Render API

Node ≥ 22.18, pnpm 12.

```bash
pnpm install
```

```bash
pnpm dev
```

Відкрийте http://localhost:5173. Vite проксіює `/api` на адресу з `deploy.config.json` (`apiOrigin`), передаючи
`X-Forwarded-Host`, тож перевірка Origin в API проходить. Продакшн-API без підпису відповідає 403, тому для нього
задайте той самий `PROXY_SECRET` у середовищі (`PROXY_SECRET=… pnpm dev`; у файли репозиторію не записувати).
Локальний API: `API_URL=http://localhost:3000 pnpm dev`, підпис не потрібен.
Cookie сесії в API має `Secure`; браузери приймають його на `http://localhost`, але не на `127.0.0.1` в Safari, тому
відкривайте саме `localhost`.

Перевірки:

```bash
pnpm test
```

```bash
pnpm lint
```

```bash
pnpm build
```

`pnpm lint` = eslint + tsc + `i18n:check`. `pnpm build` спершу перевіряє, що `vercel.json` відповідає `deploy.config.json`.

## Адреса API і `vercel.json`

Адреса Render задається в одному місці, `deploy.config.json`:

```json
{ "apiOrigin": "https://mediscan-demo-api.onrender.com", "imageOrigins": ["https://*.backblazeb2.com"] }
```

`vercel.json` генерується з нього (Vercel читає лише статичний файл):

```bash
pnpm vercel:config
```

Що в ньому:

- SPA-fallback на `index.html` для всього, крім `/api/` і `/assets/`: прямий захід і оновлення `/m`, `/studies/…`,
  `/upload` віддають застосунок;
- заголовки: `X-Content-Type-Options`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, `Permissions-Policy`,
  HSTS, CSP (`connect-src 'self'`; `img-src` дозволяє B2 для підписаних посилань); довгий кеш для `/assets/`.

## `/api/*`: `middleware.ts`

Не rewrite у `vercel.json`, а Vercel Routing Middleware (edge) у корені `web`: rewrite на `<apiOrigin>/api/…` з
`X-Client-IP` (IP від самого Vercel) і `X-Proxy-Auth = PROXY_SECRET`; браузерні значення цих заголовків
відкидаються. Чому і як перевірити: `../api/README.md`, розділ «IP клієнта».

## Деплой на Vercel

1. New Project → імпорт репозиторію `mediscan-demo`.
2. Root Directory: `web`. Framework Preset: Vite (решту бере з `vercel.json`: `pnpm build`, `dist`).
3. Environment Variables: `ENABLE_EXPERIMENTAL_COREPACK=1`, щоб Vercel узяв pnpm з `packageManager` (12.x). Node.js
   Version у налаштуваннях проєкту: 22.x або новіша. `PROXY_SECRET` (Production і Preview): той самий, що на Render,
   його читає лише middleware на сервері Vercel, у бандл фронту він не потрапляє.
4. Deploy. `PUBLIC_URL` сервісу на Render = адреса Vercel (`https://<проєкт>.vercel.app`), не адреса Render; перезапустіть
   сервіс. Від неї залежить перевірка Origin для POST-запитів. Фронт будує QR і посилання сам з адреси сторінки, а API,
   якщо `PUBLIC_URL` вказує на Render, пише попередження в лог (саме так QR вів на «Cannot GET /m»).
5. Перевірка: на `https://<проєкт>.vercel.app` спершу може з'явитися «Запуск системи…», далі вхід.

Прев'ю-деплої Vercel мають інші домени. Запити через middleware приходять на Render з `X-Forwarded-Host` домену Vercel, тож
перевірка Origin проходить, якщо Vercel цей заголовок передає; якщо ні, POST з прев'ю отримають 403 `BAD_ORIGIN`, а
продакшн-домен працює через `PUBLIC_URL`.
