#!/usr/bin/env bash
# ExpatHub — обновление VPS до последней версии из GitHub (opacusio/ExpatHub).
# Запуск на сервере от root:  bash deploy/vps-update.sh
set -u

RED='\033[0;31m'; GRN='\033[0;32m'; YLW='\033[1;33m'; NC='\033[0m'
ok()   { echo -e "${GRN}✓${NC} $1"; }
warn() { echo -e "${YLW}⚠${NC} $1"; }
fail() { echo -e "${RED}✗${NC} $1"; }

# ---------- 1. найти каталог проекта ----------
APP_DIR=""
for d in /opt/expathub /opt/ExpatHub /root/ExpatHub /root/expathub /srv/expathub; do
  [ -f "$d/server.js" ] && APP_DIR="$d" && break
done
if [ -z "$APP_DIR" ]; then
  APP_DIR="$(dirname "$(find /opt /root /srv /var/www -maxdepth 4 -name server.js -path '*xpat*' 2>/dev/null | head -1)")"
fi
if [ ! -f "$APP_DIR/server.js" ]; then
  fail "Каталог ExpatHub не найден. Скрипт ищет server.js в /opt, /root, /srv, /var/www."
  exit 1
fi
ok "Проект: $APP_DIR"
cd "$APP_DIR" || exit 1

# ---------- 2. git pull ----------
if [ -d .git ]; then
  OLD="$(git rev-parse --short HEAD 2>/dev/null)"
  if git pull --ff-only 2>&1 | tail -2; then
    NEW="$(git rev-parse --short HEAD 2>/dev/null)"
    ok "Код обновлён: $OLD → $NEW"
  else
    warn "git pull не прошёл — проверьте remote (локальные изменения мешают?)"
  fi
else
  fail "Это не git-репозиторий — обновите файлы вручную и перезапустите сервис."
fi

# ---------- 3. проверить переменные окружения ----------
ENV_FILES=(server.env server/.env bot/.env)
NEEDED_SERVER=(BOT_TOKEN ADMIN_CHAT_ID ADMIN_TOKEN)
FOUND_ENV=""
for f in server.env .env; do [ -f "$APP_DIR/$f" ] && FOUND_ENV="$APP_DIR/$f" && break; done
if [ -z "$FOUND_ENV" ] && [ -f "$APP_DIR/bot/.env" ]; then
  grep -q "^BOT_TOKEN=" "$APP_DIR/bot/.env" 2>/dev/null && FOUND_ENV="$APP_DIR/bot/.env"
fi
if [ -n "$FOUND_ENV" ]; then
  ok "Конфиг сервера: $FOUND_ENV"
  for k in "${NEEDED_SERVER[@]}"; do
    grep -q "^$k=.\+" "$FOUND_ENV" && ok "  $k задан" || warn "  $k ОТСУТСТВУЕТ в $FOUND_ENV — добавьте строку $k=..."
  done
else
  warn "Не найден server.env/.env — создайте: BOT_TOKEN, ADMIN_CHAT_ID, ADMIN_TOKEN"
fi
if [ -f "$APP_DIR/bot/.env" ]; then
  grep -q "^BOT_TOKEN=.\+" "$APP_DIR/bot/.env" && ok "bot/.env: BOT_TOKEN задан" || warn "bot/.env: нет BOT_TOKEN"
fi

# ---------- 4. перезапуск сервисов ----------
RESTARTED=0
if systemctl list-units --type=service 2>/dev/null | grep -q expathub-server; then
  systemctl restart expathub-server && ok "systemd: expathub-server перезапущен" && RESTARTED=1
fi
if systemctl list-units --type=service 2>/dev/null | grep -q expathub-bot; then
  systemctl restart expathub-bot && ok "systemd: expathub-bot перезапущен" && RESTARTED=1
fi
if [ "$RESTARTED" = "0" ]; then
  warn "systemd-юниты не найдены — перезапуск процессов вручную"
  pkill -f "node server.js" 2>/dev/null; pkill -f "node bot.js" 2>/dev/null; sleep 1
  ( cd "$APP_DIR" && nohup node server.js >> logs/server.log 2>&1 & echo "server.pid $!" >> logs/updater.log )
  ( cd "$APP_DIR/bot" 2>/dev/null && [ -f bot.js ] && nohup node bot.js >> logs/bot.log 2>&1 & echo "bot.pid $!" >> "$APP_DIR/logs/updater.log" )
  ok "Процессы запущены через nohup (для постоянной работы рекомендую systemd: см. README.md)"
fi

# ---------- 5. проверка ----------
sleep 2
if curl -sf -m 6 http://127.0.0.1:3000/api/services >/dev/null; then
  ok "API отвечает на http://127.0.0.1:3000"
  curl -s -m 6 "http://127.0.0.1:3000/api/services?lang=vi" 2>/dev/null | grep -q "Thị thực" \
    && ok "Новая версия активна (вьетнамский сервис отвечает)" \
    || warn "Похоже, работает старая версия — проверьте, что git pull обновил файлы и сервис перезапущен"
else
  fail "API на :3000 не отвечает — смотрите journalctl -u expathub-server или logs/server.log"
fi

echo ""
echo "Готово. Проверьте сайт: https://expathub.app (переключатель языков RU/EN/VI/中文/한국어 в шапке)."
