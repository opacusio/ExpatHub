# ExpatHub Nha Trang

Сервис для экспатов в Нячанге (Вьетнам): Telegram-бот **@Exspathub_bot** + Telegram Mini App.

## Состав

| Компонент | Файлы | Назначение |
|---|---|---|
| Mini App | `server.js`, `public/` | Node-сервер (порт 3000): SPA (`/`), EN (`/en/`), админ-панель (`/admin`), кабинет партнёра (`/partner`), API заявок/партнёров/клиентов |
| Telegram-бот | `bot/bot.js` | Напоминания о сроке визы, приём заявок, пересылка сообщений владельцу, админ-команды (через API Mini App) |
| Админ-панель | `public/admin.html` | Заявки (статусы, суммы), партнёры (ставки, комиссия), сводка за месяц |
| Кабинет партнёра | `public/partner.html` | Вход по коду: заявки партнёра, статусы, учёт комиссии, реквизиты для клиентов |

## Запуск

```bash
# 1) Mini App
node server.js                    # http://localhost:3000

# 2) Бот
cd bot
cp .env.example .env              # вписать BOT_TOKEN из BotFather
node bot.js
```

Зависимостей нет: Node >= 18 (встроенный `fetch`), данные — плоские JSON.

## Mini App

- Тёмная тема в стиле Telegram, адаптив под мобильные.
- Клиент автоматически «регистрируется» через Telegram: initData подписан ботом,
  сервер проверяет HMAC и сохраняет клиента в `clients.json` (имя, username, ref).
- «Мои заявки» (`GET /api/my/orders`) отдаются только по верифицированному initData;
  анонимные посетители видят свои заявки по локальному `uid`.
- Заявка из партнёрской ссылки `t.me/…?startapp=ref_КОД` атрибуцируется партнёру
  (`start_param` в initData; первый источник фиксируется в clients.json).
- Каталог услуг (8 направлений) синхронизирован с меню бота.

## Безопасность

- `.env`, `bot/data/`, `orders.json` в `.gitignore` — токены и персональные данные в репозиторий не попадают.
- При утечке токена бота: BotFather → `/revoke` → новый токен → обновить `.env` → перезапуск.

## Продакшен: VPS (Debian 13, netcup)

Актуальный прод: VPS `v2202612485935583149.megasrv.de` (188.68.38.50), каталог `/opt/expathub`.

- `expathub-bot.service` — бот (`/opt/expathub/bot`, `node bot.js`), `Restart=always`;
- `expathub-server.service` — Mini App API (`node server.js`, порт 3000);
- nginx: `/etc/nginx/sites-available/expathub` → proxy 127.0.0.1:3000, сертификат Let's Encrypt (certbot, автопродление);
- DNS: `expathub.app` и `www` → proxied через Cloudflare, SSL/TLS режим **strict**;
- бэкапы: `/usr/local/bin/expathub-backup.sh` — ежедневно в 04:00 UTC (systemd timer `expathub-backup.timer`),
  `bot/data` + `orders.json` в `/opt/backups`, хранение 14 дней.

Проверка/логи: `systemctl status expathub-bot`, `journalctl -u expathub-bot -f`.
Обновление кода на VPS: `cd /opt/expathub && bash deploy/vps-update.sh`
(скрипт делает `git pull`, проверяет переменные окружения и перезапускает сервисы).

Историческая схема (ZCode + Worker-прокси) — ниже; Worker-маршруты отключены, DNS больше не смотрит на ZCode.

## Кастомный домен (Cloudflare Worker-прокси, архив)

Продакшен: **https://expathub.app** (и www) → Cloudflare Worker `expathub-proxy`
→ origin `https://expathub-swpu.zai-ai.site` (ZCode Sites).

`deploy/cloudflare-worker.js` — прокси без зависимостей:
- перенаправляет все запросы на origin (страницы + `/api/orders` работают как раньше);
- убирает скрипт бейджа `.__zcode/zcode-site.js`, поэтому «Made in Z.ai» не показывается.

Настройка в Cloudflare (нужен токен с правами Zone:Read, DNS:Edit, Workers Scripts:Edit):

```bash
# 1. DNS: proxied-записи на домен
A     expathub.app      192.0.2.1  (Proxied)
AAAA  expathub.app      100::      (Proxied)
AAAA  www.expathub.app  100::      (Proxied)

# 2. Worker Route
expathub.app/*     -> expathub-proxy
www.expathub.app/* -> expathub-proxy

# 3. Задеплоить скрипт
curl -X PUT "https://api.cloudflare.com/client/v4/accounts/$ACCOUNT_ID/workers/scripts/expathub-proxy" \
  -H "Authorization: Bearer $CF_TOKEN" \
  -F 'metadata={"main_module":"worker.js","compatibility_date":"2025-01-01"};type=application/json' \
  -F 'worker.js=@deploy/cloudflare-worker.js;type=application/javascript+module;filename=worker.js'
```

Бот читает адрес Mini App из `bot/.env` (`MINIAPP_URL=https://expathub.app`) —
кнопка «Открыть приложение» и кнопка меню берут его при старте.

## Учёт оплат: модель и инструменты

**Модель денег:** клиент платит партнёру напрямую; платформа деньги не держит.
Партнёр выставляет счёт по заявке — наличными, по QR (VietQR) или обоими способами.
После выполнения клиент подтверждает «выполнено» (или «не выполнено» с причиной).
На подтверждении партнёру начисляется комиссия **3–5%** (по умолчанию 4%, задаётся
`/partner_rate КОД 3..5`) — это долг партнёра перед ExpatHub, погашается по договорённости
(кнопка «Комиссия получена» в админ-панели / `/money` показывает остаток).

**Конвейер заявки:** `new` (новая) → `invoiced` (счёт партнёра: сумма + наличные/QR/оба,
клиент видит счёт и QR в мини-аппе) → `done` (клиент подтвердил выполнение и оплату →
комиссия начислена) | `issue` (клиент отметил «не выполнено» + причина → админ получает
уведомление, комиссия не начисляется). Ручные статусы админа: `in_progress`, `paid`,
`cancelled` (смена статуса уведомляет клиента в боте).

**QR-код оплаты** строится из данных партнёра в кабинете (`p.qrData`):
`БАНК|СЧЁТ|ИМЯ` (например `VCB|0123456789|NGUYEN VAN A`) → VietQR с суммой и номером заявки;
ссылка на картинку → показ как есть; любой текст → QR через qrserver.
Сумма счёта — в USD или ₫ (VND конвертируется в USD по курсу 26000 для комиссии).

**Каталог партнёров и выбор исполнителя:** у партнёра есть услуги (из 8 направлений,
задаёт админ в панели — пусто = все), описание и ориентир цен (партнёр правит в кабинете).
В форме заявки клиент видит карточки партнёров этой услуги (рейтинг ★, число отзывов,
цены, контакт) и пункт «Менеджер ExpatHub подберёт сам» (по умолчанию). Если клиент пришёл
по ссылке партнёра — его карточка первая и предвыбрана, но клиент может выбрать другого
для этой заявки: комиссия начисляется исполнителю, а не приведшему.

**Отзывы:** после подтверждения «выполнено» клиент может оценить партнёра 1–5 ★ + текст
(кнопка в разделе «Заявки», уведомление приходит в Telegram). Отзыв привязан к заявке —
один на заявку, только по `done`, публикуется сразу; админ может удалить его в панели
(раздел «Отзывы»). Рейтинг и последние отзывы видны в каталоге и в кабинете партнёра.

**Языки Mini App:** RU / EN / **VI (Tiếng Việt)** / 中文 / 한국어 — переключатель в шапке,
язык подхватывается из Telegram-профиля; услуги переводятся на сервере (`/api/services?lang=`),
интерфейс — в `public/i18n.js`. Кабинет партнёра дополнительно переведён на вьетнамский.

**Админ-панель `https://expathub.app/admin`** (пароль = `ADMIN_TOKEN` из `bot/.env`):
- заявки: статус, сумма, счёт (кто/сколько/как), причина отказа; фильтры; удаление;
- партнёры: ставка, реквизиты и QR-данные, ссылка, «комиссия получена» (settle);
- сводка за месяц: суммы заказов, комиссия начислена/получена, долг, клиенты.

**Кабинет партнёра `https://expathub.app/partner`** (вход по коду, RU/VI): заявки с контактами
клиентов, кнопка «💰 Выставить счёт» (сумма, USD/₫, наличные/QR/оба, комментарий, QR-данные),
комиссия (начислено/выплачено/остаток), реквизиты для клиентов.

**Команды бота (работают через API Mini App — единое хранилище с панелью):**
- `/admin` — открыть админ-панель кнопкой;
- `/orders` — последние заявки (статусы, суммы, партнёр);
- `/paid ID сумма [stars|usdt|cash|card]` — отметить оплату вручную (суммы в USD);
- `/money [ГГГГ-ММ]` — сводка: суммы, комиссия, долги партнёров;
- `/partner_add Название [@контакт]` — подключить партнёра (код + ссылка);
- `/partner_rate КОД 4` — ставка комиссии (3–5%); `/partners` — статистика и долги;
- `/partner_del КОД` — отключить.

**API Mini App** (все JSON; админ-эндпоинты — заголовок `X-Admin-Token`):
`POST /api/orders` (initData/uid, ref), `GET /api/my/orders` (X-Init-Data),
`GET /api/orders?uid=`, `PATCH /api/orders` (статус/сумма),
`POST /api/partner/invoice` (счёт: сумма, валюта, методы, QR),
`POST /api/orders/result` (клиент: done/issue + причина),
`GET /api/admin/state`, `POST /api/admin/restore` (восстановление из копии),
`POST/PATCH /api/admin/partners`, `POST /api/admin/partners/delete`,
`POST /api/admin/settle`, `POST /api/admin/orders/delete`,
`GET/PATCH /api/partner/cabinet`, `GET /api/services?lang=ru|en|vi|zh|ko`.

Уведомления по новому флоу шлёт сервер Mini App (у него BOT_TOKEN): клиенту —
«счёт выставлен», админу — «счёт выставлен партнёром», «клиент подтвердил выполнение
(комиссия +X)», «клиент отметил НЕ выполнено (причина)».

Хранилище (сервер, прод: `/opt/expathub`): `orders.json` (заявки из бота и из
мини-аппа — единый список), `partners.json`, `clients.json`. Бот хранит только
своё (`bot/data/`: users, reminders). При недоступности API бот пишет заявки
и партнёров локально как резерв.

Заявкам через бота партнёр проставляется автоматически (deep-link `ref_КОД`);
заявки из Mini App — через `start_param` ссылки `?startapp=ref_КОД`.
