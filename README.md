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
