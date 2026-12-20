# ExpatHub Bot (Telegram, MVP v1)

Бот для услуг экспатов в Нячанге: напоминания о сроке визы, приём заявок,
пересылка сообщений владельцу. Синхронизирован с Mini App (POST /api/orders).

## Функции
- `/start` — меню: срок визы, заявка, услуги и цены
- Напоминания: за 30, 14, 7, 3, 1 день и в день окончания визы (проверка каждые 15 мин, часовой пояс Нячанга UTC+7)
- Заявки: услуга → детали → сохранение в `data/orders.json` + дублирование в API Mini App + уведомление владельцу
- Свободные сообщения пересылаются владельцу (бот как канал поддержки)
- Автопривязка владельца: первый `/start` при пустом `ADMIN_CHAT_ID` становится админом

## Команды пользователя
`/start /visa ДД.ММ.ГГГГ /myvisa /order /services /help /cancel`

## Команды владельца
`/orders` — последние заявки, `/reminders` — все напоминания, `/users` — пользователи

## Партнёры (реферальная система)

- Партнёр получает ссылку `https://t.me/<бот>?start=ref_КОД` и QR (генерация: `scripts/partner_qr.py`).
- Клиент открывает бота по ссылке — источник фиксируется при первом контакте и не перезаписывается (`users.json` → `ref`).
- Заявки приглашённых клиентов тегируются партнёром (`orders.json` → `ref`), уведомление владельцу приходит с пометкой «🔗 Партнёр».
- Команды владельца:
  - `/partner_add Название [@контакт]` — подключить партнёра, получить ссылку
  - `/partners` — список: приглашено / заявок по каждому
  - `/partner_del КОД` — отключить партнёра
- Бизнес подаёт заявку сам командой `/partner` — она приходит владельцу.
- Хранение: `data/partners.json` (коды, названия), статистика считается из `users.json` + `orders.json`.

## Запуск
```bash
cd expat-hub-app/bot
cp .env.example .env   # затем вписать BOT_TOKEN
node bot.js
```

## Конфиг (.env)
```
BOT_TOKEN=<токен из BotFather>
APP_API=http://127.0.0.1:3000/api/orders
ADMIN_CHAT_ID=<заполнится автоматически по первому /start>
```

## Безопасность
- `.env` в `.gitignore` — токен не попадает в репозиторий.
- При утечке токена: BotFather → /revoke → новый токен → обновить `.env` → перезапуск.

## Продакшн (24/7)
Песочница/сессия разработчика не даёт uptime-гарантий. Для 24/7 — любой VPS ($5/мес):

```ini
# /etc/systemd/system/expathub-bot.service
[Unit]
Description=ExpatHub Telegram bot
After=network.target

[Service]
WorkingDirectory=/opt/expathub/bot
ExecStart=/usr/bin/node bot.js
Restart=always
RestartSec=5
Environment=NODE_ENV=production

[Install]
WantedBy=multi-user.target
```
```bash
sudo systemctl enable --now expathub-bot
journalctl -u expathub-bot -f
```

## Данные
`data/reminders.json`, `data/orders.json`, `data/users.json` — плоские JSON,
для роста объёма переезжают в SQLite/Postgres без изменения логики.
