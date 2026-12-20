# ExpatHub Nha Trang

Сервис для экспатов в Нячанге (Вьетнам): Telegram-бот **@Exspathub_bot** + Telegram Mini App.

## Состав

| Компонент | Файлы | Назначение |
|---|---|---|
| Mini App | `server.js`, `public/` | Node-сервер (порт 3000): выдаёт SPA на русском (`/`) и английском (`/en/`), принимает заявки `POST /api/orders`, хранит их в JSON |
| Telegram-бот | `bot/bot.js` | Напоминания о сроке визы (30/14/7/3/1/0 дней, UTC+7), приём заявок, пересылка сообщений владельцу, команды админа |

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
- Заявки сохраняются с `uid` пользователя Telegram (`initDataUnsafe.user.id`);
  без `uid` список заявок не отдаётся — чужие заявки не видны.
- Каталог услуг (8 направлений) синхронизирован с меню бота.

## Безопасность

- `.env`, `bot/data/`, `orders.json` в `.gitignore` — токены и персональные данные в репозиторий не попадают.
- При утечке токена бота: BotFather → `/revoke` → новый токен → обновить `.env` → перезапуск.

## Развёртывание 24/7

См. `bot/README.md` (systemd-юнит для VPS). Mini App ставится рядом: `node server.js`,
перед ним — любой reverse-proxy с HTTPS (обязателен для Telegram Mini App).

## Кастомный домен (Cloudflare Worker-прокси)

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
В репозитории есть и альтернатива — полная Workers-версия на KV
(`worker/index.js`, `wrangler.jsonc`), можно переехать на неё позже без ZCode.
