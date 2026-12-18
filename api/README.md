# MediScan API: хмарне демо

Копія `apps/api` основного репозиторію, перенесена в безкоштовну хмару. Логіка для користувача та сама: ролі, робочий
список і сортування за ризиком, рівні та ієрархія станів, картка, оцінки «згоден / не згоден», висновок і підтвердження,
PDF (зокрема PDF системи), динаміка, статистика, журнал дій, uk / en, мобільне завантаження. Swagger: `/api/docs`.

Не є медичним виробом: рішення приймає лікар.

## Архітектура

```
Vercel (web, проксі /api) ──► Render free (цей сервіс, Docker, 512 МБ)
                                 ├─► Neon Postgres   дані, сесії, лічильники лімітів
                                 ├─► Backblaze B2    знімки, теплові карти, PDF (приватний бакет)
                                 └─► HF Space        модель run_062 (Gradio, ZeroGPU, /analyze)
```

| У лікарні (основний репозиторій) | У демо |
|---|---|
| Orthanc, DICOM, DICOMweb, повернення результатів у PACS | `StorageService` поверх S3 (B2): інтерфейс `ObjectStorage` у `storage/storage.ts` |
| Redis + BullMQ | черга в процесі (`analysis/analysis.runner.ts`), стан у Postgres |
| SSE `/api/events` | опитування `GET /api/changes?since=` кожні 3 с |
| сесії й лічильники в Redis | таблиці `sessions` і `rate_counters` |
| inference-сервіс `/v1/analyze` | HF Space через `@gradio/client`, відповідь у тих самих структурах |

### Потік

1. `POST /api/uploads` (лише PNG / JPEG до 10 МБ, тип за вмістом): знімок іде в B2 (`studies/{id}/image.png|jpg`), у БД
   лише ключ, розмір, sha256 і тип. Одне завантаження дає одне дослідження.
   Один запит несе файл і метадані: пацієнт (`patientCode` П-0042 або `patientName`), `sex` F / M, `birthYear`,
   `view` PA / AP / auto, `studyDate` (YYYY-MM-DD), `note` до 500 символів. Пацієнт обов'язковий
   (`UPLOAD_PATIENT_REQUIRED`); невідомий код дає 404 `UPLOAD_PATIENT_NOT_FOUND`, а за ПІБ пацієнта знаходить або створює.
   Пошук пацієнта йде за HMAC з `PATIENT_ID_SECRET` у `patients.id_hash` (регістр і пробіли не важать). Введене лаборантом
   ім'я зберігається в `patients.display_name` і показується лікарю разом з внутрішнім номером. У засіяних демо-знімків його
   немає, там лишаються коди. Пошук у робочому списку працює й за ім'ям.
   Точний пошук за ПІБ: `POST /api/patients/lookup` з тілом `{ name }` (ім'я не потрапляє в URL і логи). Стать і рік
   дописуються пацієнту, лише якщо їх ще немає. Аналіз ставиться в чергу тільки цим запитом: веб тримає чернетки в
   браузері й надсилає їх після «Відправити». Журнал `study_uploaded`: хто, скільки файлів, пацієнт, новий чи ні,
   проєкція. Міграція `20261216000000_upload_metadata` додає `patients.sex`, `patients.birth_year`, `studies.note`.
2. `AnalysisRunner` одразу ставить його в чергу (паралельність `ANALYSIS_CONCURRENCY`, 1–4). Статуси ті самі: `received` →
   `analyzing` → `done` / `unreliable` / `failed`. Збій повторюється до `ANALYSIS_ATTEMPTS` разів з наростаючою паузою,
   відмова через вхідний файл не повторюється. Після рестарту дослідження в `received` / `analyzing` аналізуються знову.
3. `InferenceClient` викликає Space `/analyze` (тайм-аут `MODEL_TIMEOUT_MS`, `MODEL_RETRIES` повтори). Маска Grad-CAM з
   відповіді (`heatmap.mask_png_base64`) іде в B2. Якщо модель повернула карту не того стану, що буде виділений у картці
   за замовчуванням (перший у видимому списку), карту цього стану рахують одразу, ще в межах аналізу. Маски інших станів
   рахуються за кліком і кешуються в B2 на (аналіз, стан): повторний запит Space не кличе. Засіяним дослідженням без
   карти за замовчуванням її дораховує `HeatmapsBackfill` у фоні після старту: по одному, з паузою
   `HEATMAP_BACKFILL_PAUSE_SEC` (30 с), після 3 помилок Space поспіль зупиняється до наступного рестарту.
4. Знімок і теплова карта: `GET /api/studies/:id/image` і `/heatmap?class=N` відповідають 302 на підписане посилання B2
   (5 хв). Бакет приватний, без підпису 401.
5. PDF генерує pdfmake (без Chromium), копія лягає в B2 (`studies/{id}/reports/…`).
6. Фронтенд опитує `GET /api/changes?since=<now з минулої відповіді>`. Відповідь: змінені дослідження (статус, ризик, `critical`
   для сигналу лікарю) і `removed`, якщо дослідження видалялись.
7. `GET /api/health` швидкий, без БД (для Render). `GET /api/health/deep` будить Space і перевіряє БД і B2.

### Захист демо

- файл ≤ `MAX_UPLOAD_MB` (10), лише PNG / JPEG, ≤ 5 файлів за запит;
- ліміт на годину: `UPLOADS_PER_USER_HOUR` (20) на користувача, `UPLOADS_PER_IP_HOUR` (40) на IP, 429 `UPLOAD_RATE_LIMITED`;
- усього досліджень ≤ `MAX_STUDIES` (300), 429 `DEMO_FULL`;
- завантажені дослідження (не засів) видаляються разом з об'єктами B2 через `RETENTION_DAYS` (7) днів, у журналі
  `study_expired`.

### Засів

На першому старті (`SEED_ON_START=true`) і на кожному наступному, ідемпотентно:

- користувачі `doctor` (лікар), `lab` (лаборант), `admin` (адміністратор) з паролями з `DEMO_*_PASSWORD`, лише якщо
  такого користувача ще немає. Пароль існуючого користувача засів не чіпає, тож змінений пароль переживає рестарт. Без
  змінної користувач не створюється;
- 20 знімків NIH ChestX-ray14 з `seed/` (10 пацієнтів по два знімки, той самий набір, що `pnpm demo` в основному
  репозиторії). Дослідження впізнаються за `studyInstanceUid`, тож повторно не створюються. Мітки NIH (`seed/nih_truth.jsonl`)
  показуються лікарю для порівняння, якщо `DEMO_SHOW_TRUTH=true`.

Окремо: `pnpm seed` (після `pnpm build`) засіває й чекає, поки все проаналізується.

Повернути паролі демо-користувачів до значень з env (сесії цих користувачів закриваються):

```bash
pnpm build && node scripts/with-env.mjs node scripts/reset-demo-passwords.mjs
```

`DEMO_LOCK_PASSWORDS=true`: `doctor` і `lab` не можуть змінити свій пароль (403 `PASSWORD_CHANGE_LOCKED`, у меню
«Недоступно в демо»), адміністратор змінює пароль будь-кому в адмін-панелі (`POST /api/users/:id/reset-password` з
`{ password }` або без тіла для тимчасового). `false` (типово): змінювати пароль можуть усі.

## Змінні середовища

Повний список: `.env.example`. Обов'язкові позначено *.

| Змінна | Що це |
|---|---|
| `DATABASE_URL`* | Neon, pooled-рядок (хост з `-pooler`), для застосунку |
| `DIRECT_URL` | Neon, прямий рядок, для `prisma migrate deploy`; без нього береться `DATABASE_URL` |
| `PATIENT_ID_SECRET`* | ключ HMAC для псевдонімів пацієнтів (32+ байти, напр. `openssl rand -hex 32`) |
| `S3_ENDPOINT`*, `S3_REGION`*, `S3_BUCKET`*, `S3_ACCESS_KEY_ID`*, `S3_SECRET_ACCESS_KEY`* | B2 S3 API, ключ лише на цей бакет |
| `SIGNED_URL_TTL_SEC` | строк підписаних посилань, 300 |
| `HF_SPACE`*, `HF_TOKEN`* | `owner/name` Space і токен з доступом на читання (Space приватний) |
| `MODEL_TIMEOUT_MS`, `MODEL_RETRIES` | 120000, 2 |
| `ANALYSIS_CONCURRENCY`, `ANALYSIS_ATTEMPTS`, `ANALYSIS_BACKOFF_MS` | 1, 3, 5000 |
| `PUBLIC_URL`* | адреса фронтенду на Vercel (`https://<проєкт>.vercel.app`), не Render: перевірка Origin і `mobileUrl` у `/api/uploads/config`. Якщо вказує на сам API (`RENDER_EXTERNAL_HOSTNAME`), на старті попередження в лог |
| `PROXY_SECRET`* | у production обов'язковий, 32+ випадкових символи, **той самий, що у Vercel**. Без нього API не стартує (див. «IP клієнта») |
| `COOKIE_SECURE` | `auto` (Secure у production), `true`, `false`. Cookie завжди `SameSite=Lax`, httpOnly |
| `DEMO_DOCTOR_PASSWORD`, `DEMO_LAB_PASSWORD`, `DEMO_ADMIN_PASSWORD` | паролі демо-користувачів, ≥ 10 символів (лише для створення) |
| `DEMO_LOCK_PASSWORDS` | `false`; `true` забороняє лікарю й лаборанту змінювати свій пароль |
| `HEATMAP_BACKFILL`, `HEATMAP_BACKFILL_PAUSE_SEC` | `true`, 30 |
| `MAX_UPLOAD_MB`, `UPLOADS_PER_USER_HOUR`, `UPLOADS_PER_IP_HOUR`, `MAX_STUDIES`, `RETENTION_DAYS`, `CLEANUP_INTERVAL_MIN` | захист демо |
| `SEED_ON_START`, `SEED_DIR` | `true`, `seed` |
| `NODE_OPTIONS` | `--max-old-space-size=384` (вже в Dockerfile) |

Решта (сесії, вхід, `CRITICAL_CLASSES`, `HIGH_RISK_PROBABILITY`) з тими самими значеннями, що в основному репозиторії.

## Локально

Node ≥ 22.18, pnpm 12. Секрети читаються з `~/mediscan-demo.env` (або `$MEDISCAN_ENV_FILE`) скриптом `scripts/with-env.mjs`,
без `source`.

```bash
pnpm install
```

```bash
node scripts/with-env.mjs npx prisma migrate deploy
```

```bash
pnpm build && PORT=3300 node scripts/with-env.mjs node dist/main.js
```

```bash
node scripts/with-env.mjs node scripts/smoke.mjs http://localhost:3300
```

`smoke.mjs` проходить увесь шлях: health, вхід трьома ролями, завантаження, аналіз через опитування, картка, підписані
посилання, теплова карта, обидва PDF, підтвердження, журнал, статистика. `SMOKE_BURST=1` додає пакет з 5 файлів.

Docker з обмеженням Render:

```bash
docker build -t mediscan-demo-api .
```

```bash
docker run --rm --memory=512m -p 3300:10000 --env-file <файл без лапок> -e PUBLIC_URL=http://localhost:3300 mediscan-demo-api
```

Тести: `pnpm test` (jest), `pnpm lint` (eslint + tsc).

## Деплой на Render

1. Neon: створіть проєкт (регіон Frankfurt), візьміть pooled і direct рядки підключення. Міграції застосовує сам контейнер
   під час старту (`prisma migrate deploy`), окремий крок не потрібен.
2. B2: приватний бакет, Application Key лише на нього (Read and Write). Endpoint виду `https://s3.<region>.backblazeb2.com`,
   region: частина `<region>`.
3. HF Space `mediscan-inference` має бути розгорнутий з версією, що повертає `heatmap.mask_png_base64`. Токен: fine-grained,
   read на цей Space.
4. Render → New → Blueprint, репозиторій `mediscan-demo`, шлях до blueprint: `api/render.yaml`. Сервіс: Docker, free,
   Frankfurt, `healthCheckPath: /api/health`. Якщо Render не знайде Dockerfile, перевірте в налаштуваннях сервісу, що
   Root Directory = `api`, а Dockerfile Path = `./Dockerfile`.
5. Задайте змінні з `sync: false` (Render попросить їх під час створення): усі з * вище, `DIRECT_URL` і три паролі.
6. Перший деплой: міграції, засів 20 знімків (кілька секунд) і їх аналіз у фоні (~10–30 с на знімок через ZeroGPU, разом
   4–6 хв). Перевірка: `https://<service>.onrender.com/api/health/deep`.
7. Vercel: `/api/*` проксіює `web/middleware.ts` на `https://<service>.onrender.com/api/*` (cookie лишаються first-party)
   і підписує запит `PROXY_SECRET`. `PUBLIC_URL` на Render = адреса Vercel.

Free-сервіс засинає після 15 хв без запитів. Перший запит його будить (~30–60 с), незавершені аналізи підхоплюються після
старту. Space на ZeroGPU теж може спати: `/api/health/deep` будить обидва.

## IP клієнта

Ланцюжок: браузер → Vercel → Cloudflare (стоїть перед усіма сервісами Render: у відповідях Render `server: cloudflare`,
`cf-ray`) → Render → API. Раніше API брав IP з `X-Forwarded-For` з `trust proxy = 2`, і в журналі та лімітах
опинялися адреси Cloudflare (104.22/23.x, 172.70/71.x, 162.158.x): скільки проксі між Vercel і Render, і що кожен із них
дописує, від нас не залежить і може змінюватися.

Тепер `X-Forwarded-For` не читається зовсім:

- `web/middleware.ts` (Vercel Routing Middleware, edge) для `/api/*` бере IP, який ставить сам Vercel (`x-real-ip`,
  через `ipAddress()` з `@vercel/functions`; Vercel перезаписує ці заголовки, підробити їх з браузера не можна),
  видаляє браузерні `X-Client-IP` / `X-Proxy-Auth`, ставить свої `X-Client-IP` і `X-Proxy-Auth = PROXY_SECRET` і
  робить rewrite на Render. Тіло, метод, cookie і відповідь (з `Set-Cookie`, потоком) проксіює сам Vercel, middleware
  їх не читає;
- API (`src/common/proxy-gate.ts`, перед усіма маршрутами): якщо `X-Proxy-Auth` збігається з `PROXY_SECRET`
  (`timingSafeEqual` по SHA-256 обох значень), `req.ip` = `X-Client-IP` (лише валідна IPv4 / IPv6, інакше без IP).
  Інакше в production 403 `PROXY_REQUIRED` для всього, крім `GET /api/health` і `/api/health/deep` (health check
  Render і cron). У розробці без підпису `req.ip` = адреса з'єднання, `X-Client-IP` ігнорується.

Цей `req.ip` використовують ліміти входу за IP, ліміт завантажень за IP, сесії й журнал дій. `trust proxy` не
налаштовується: `req.secure` потрібен лише поза production, а в production cookie `Secure` і так (`COOKIE_SECURE=auto`).

### Змінні

`PROXY_SECRET`: однаковий у Vercel (Project → Settings → Environment Variables, для Production і Preview) і на Render.
Згенерувати:

```bash
openssl rand -base64 48
```

Порядок: спершу задати на Render і Vercel, потім деплой обох. Без `PROXY_SECRET` у production API не стартує, а
middleware відповідає 503 `PROXY_MISCONFIGURED`. `TRUST_PROXY` / `TRUST_PROXY_HOSTS` більше не читаються, з Render
їх можна видалити.

### Перевірка після деплою

```bash
curl -s -o /dev/null -w "%{http_code}\n" https://<service>.onrender.com/api/health
```

200: health відкритий.

```bash
curl -s -w "\n%{http_code}\n" https://<service>.onrender.com/api/uploads/config
```

403 `PROXY_REQUIRED`: напряму на Render не пускає. Те саме з `-H "X-Proxy-Auth: abc" -H "X-Client-IP: 1.2.3.4"`.

```bash
curl -s -w "\n%{http_code}\n" -H "X-Client-IP: 1.2.3.4" -H "X-Proxy-Auth: abc" https://<проєкт>.vercel.app/api/uploads/config
```

401 (не 403): запит пройшов через middleware, підроблені заголовки замінено.

Далі увійти в застосунок і відкрити «Адміністрування → Журнал дій»: у рядку входу має бути ваш IP (порівняйте з
https://ifconfig.me), а не 104.22.x / 172.70.x / 162.158.x. Завантажити файл 5–10 МБ (тіло понад 4 МБ іде через
rewrite middleware; якщо Vercel відповість 413, напишіть, це межа платформи).

## Що змінити у фронтенді (`apps/web`)

- `EventSource('/api/events')` замінити на опитування `GET /api/changes?since=` кожні 3 с. Події `study.*` відповідають
  елементам `changes`, сигнал лікарю дає поле `critical`, а `removed: true` означає, що список треба перезавантажити.
- `/image`, `/heatmap`, `/uploads/:id/image` відповідають 302 на B2. `<img src>` і `fetch` ідуть за редиректом самі; для
  накладання маски на canvas у B2 потрібен CORS на `GET` з домену Vercel.
- Знімок віддається як завантажений (PNG / JPEG), а не 8-бітний PNG після обробки.
- Прибрати OHIF, PACS і DICOM з інтерфейсу; `pacsExports` завжди `[]`.
- 429 при завантаженні: коди `UPLOAD_RATE_LIMITED` (`params.max`, `params.left`) і `DEMO_FULL`.
