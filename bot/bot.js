#!/usr/bin/env node
/* ============================================================
 * ExpatHub Nha Trang — Telegram-бот (MVP v1)
 *
 * Функции:
 *  1) Меню /start, услуги (8 направлений, синхронны с Mini App)
 *  2) Напоминания о сроке визы: за 30/14/7/3/1 день и в день окончания
 *  3) Приём заявок: кнопка -> услуга -> детали -> сохранение + POST в /api/orders Mini App
 *  4) Пересылка свободных сообщений владельцу (админу), команды админа /orders /reminders
 *  5) Автопривязка владельца: первый /start при пустом ADMIN_CHAT_ID становится админом
 *
 * Зависимости: нет (Node >= 18, встроенный fetch).
 * Конфиг: .env  (BOT_TOKEN=..., APP_API=..., ADMIN_CHAT_ID=... — заполняется сам)
 * Хранилище: data/*.json (reminders, orders, users)
 * Запуск: node bot.js   (перезапуск — scripts/bot_keepalive.sh)
 * ============================================================ */
'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

// ---------- .env ----------
const ENV_PATH = path.join(__dirname, '.env');
(function loadEnv() {
  try {
    for (const line of fs.readFileSync(ENV_PATH, 'utf8').split('\n')) {
      const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
      if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].trim();
    }
  } catch (_) { /* .env отсутствует — берём из process.env */ }
})();

const TOKEN = (process.env.BOT_TOKEN || '').trim();
const APP_API = (process.env.APP_API || 'http://127.0.0.1:3000/api/orders').trim();
const APP_BASE = APP_API.replace(/\/api\/orders\/?$/, '');
const ADMIN_TOKEN = (process.env.ADMIN_TOKEN || '').trim();
if (!/^\d+:[A-Za-z0-9_-]+$/.test(TOKEN)) {
  console.error('[bot] BOT_TOKEN отсутствует или неверен (.env)');
  process.exit(1);
}
const API = 'https://api.telegram.org/bot' + TOKEN;

function adminId() {
  return process.env.ADMIN_CHAT_ID ? Number(process.env.ADMIN_CHAT_ID) : null;
}

// ---------- utils ----------
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = (...a) => console.log(new Date().toISOString(), '[bot]', ...a);

// ---------- хранилище ----------
const DATA_DIR = path.join(__dirname, 'data');
fs.mkdirSync(DATA_DIR, { recursive: true });
const readJson = (name, fb) => {
  try { return JSON.parse(fs.readFileSync(path.join(DATA_DIR, name), 'utf8')); }
  catch (_) { return fb; }
};
const writeJson = (name, obj) => {
  const p = path.join(DATA_DIR, name), t = p + '.tmp';
  fs.writeFileSync(t, JSON.stringify(obj, null, 2));
  fs.renameSync(t, p);
};
const reminders = readJson('reminders.json', []); // {chatId,name,username,expiry,notified[],expiredNotified}
const orders = readJson('orders.json', []);       // {id,chatId,name,username,serviceKey,service,details,createdAt,status,ref?}
const users = readJson('users.json', {});         // { [chatId]: {name,username,firstSeen,lastSeen,ref?,refAt?} }
const partners = readJson('partners.json', []);   // [{code,name,contact,createdAt}]
let BOT_USERNAME = (process.env.BOT_USERNAME || 'Exspathub_bot');

// ---------- Telegram ----------
async function tg(method, payload = {}, retries = 3) {
  for (let i = 0; i <= retries; i++) {
    try {
      const res = await fetch(API + '/' + method, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(45000),
      });
      const data = await res.json();
      if (data.ok) return data;
      if (data.error_code === 429 && data.parameters && data.parameters.retry_after) {
        await sleep((data.parameters.retry_after + 1) * 1000);
        continue;
      }
      log('tg error:', method, JSON.stringify(data).slice(0, 240));
      return data;
    } catch (e) {
      if (i < retries) { await sleep(1500 * (i + 1)); continue; }
      log('tg network error:', method, e.message);
      return { ok: false };
    }
  }
  return { ok: false };
}

async function send(chatId, text, keyboard) {
  const payload = { chat_id: chatId, text, disable_web_page_preview: true };
  if (keyboard) payload.reply_markup = { inline_keyboard: keyboard };
  const r = await tg('sendMessage', payload);
  if (r.ok) log(`-> chat ${chatId}: sent message_id ${r.result.message_id}`);
  else log(`-> chat ${chatId}: SEND FAILED ${JSON.stringify(r).slice(0, 160)}`);
  return r;
}

async function notifyAdmin(text) {
  const a = adminId();
  if (!a) { log('notifyAdmin: ADMIN_CHAT_ID ещё не назначен'); return; }
  await send(a, text);
}

// ---------- контент ----------
const SERVICES = [
  { key: 'visa',     label: '🛂 Визы и e-visa' },
  { key: 'visarun',  label: '🚌 Визаран' },
  { key: 'translate', label: '📄 Переводы документов' },
  { key: 'lawyer',   label: '⚖️ Юрист' },
  { key: 'tours',    label: '🏝️ Экскурсии' },
  { key: 'exchange', label: '💱 Обмен валют' },
  { key: 'housing',  label: '🏠 Жильё и транспорт' },
  { key: 'help',     label: '🆘 Помощь 24/7' },
];
const SERVICE_NAMES = {
  visa: 'Визы и e-visa', visarun: 'Визаран', translate: 'Переводы документов',
  lawyer: 'Юрист', tours: 'Экскурсии', exchange: 'Обмен валют',
  housing: 'Жильё и транспорт', help: 'Помощь 24/7',
};

const APP_URL = (process.env.MINIAPP_URL || 'https://expathub-swpu.zai-ai.site').trim();

const MENU_MAIN = [
  [{ text: '📱 Открыть приложение', web_app: { url: APP_URL } }],
  [{ text: '🛂 Срок визы и напоминания', callback_data: 'visa_menu' }],
  [{ text: '📝 Оставить заявку', callback_data: 'order_menu' }],
  [{ text: '🧰 Услуги и цены', callback_data: 'services' }],
];
const MENU_SERVICES = SERVICES.map((s) => [{ text: s.label, callback_data: 'svc:' + s.key }]);
MENU_SERVICES.push([{ text: '⬅️ Назад', callback_data: 'main' }]);

const TXT_START =
  '👋 Привет! Это ExpatHub Нячанг — помощник с визами и бытовыми вопросами во Вьетнаме.\n\n' +
  'Что умею:\n' +
  '🛂 — следить за сроком вашей визы и напоминать заранее (за 30, 14, 7, 3 и 1 день)\n' +
  '📝 — принимать заявку: e-visa, визаран, переводы, юрист, туры, жильё\n' +
  '💬 — пересылать ваше сообщение менеджеру\n\n' +
  'Выберите действие ↓';

const TXT_SERVICES =
  '🧰 Услуги и ориентиры по ценам:\n\n' +
  '🛂 Визы и e-visa — госпошлина $25 (однократная) / $50 (многократная), 90 дней; наш сервисный сбор от $5–15\n' +
  '🚌 Визаран — $57–114 (Лаос/Камбоджа, ночной слипбас, транспорт и сборы включены)\n' +
  '📄 Переводы — рус↔вьет с нотариальным заверением, от $15\n' +
  '⚖️ Юрист — аренда, миграционные вопросы, бизнес, от $40\n' +
  '🏝️ Экскурсии — обзорная $30, южные острова $40, Далат и далее\n' +
  '💱 Обмен валют — только лицензированные пункты и банки\n' +
  '🏠 Жильё и транспорт — аренда на месяц, байки, трансфер из Камрани\n' +
  '🆘 Помощь 24/7 — врач, потеря документов, переводчик на приёме\n\n' +
  'Точную смету дадим по вашей заявке: /order';

const TXT_ORDER_MENU = 'Какая услуга нужна? Выберите из списка ↓';
const TXT_ASK_DETAILS =
  'Опишите задачу одним сообщением: что нужно, когда, и контакт для связи (телефон или @username).\n\n' +
  'Например: «E-visa на 90 дней, нужна до 5 января, +7 900 123-45-67»\n\nОтмена: /cancel';
const TXT_ASK_DATE =
  'Пришлите дату окончания текущей визы в формате ДД.ММ.ГГГГ (например, 15.03.2027).\n\n' +
  'Я запомню её и напомню заранее: за 30, 14, 7, 3 и 1 день, а также в день окончания.\n\nОтмена: /cancel';

// ---------- FSM ----------
const session = new Map(); // chatId -> {action, service}

// ---------- даты / Вьетнам (UTC+7) ----------
const VN_OFFSET = 7 * 3600 * 1000;
function daysLeftTo(iso) {
  const expMs = Date.parse(iso + 'T00:00:00.000Z'); // полночь указанной календарной даты
  if (Number.isNaN(expMs)) return null;
  return Math.ceil((expMs - (Date.now() + VN_OFFSET)) / 86400000);
}
function parseDateInput(text) {
  const t = (text || '').trim();
  let d, mo, y;
  let m = t.match(/^(\d{1,2})[.\-/](\d{1,2})[.\-/](\d{4})$/);
  if (m) { d = +m[1]; mo = +m[2]; y = +m[3]; }
  else {
    m = t.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
    if (!m) return null;
    y = +m[1]; mo = +m[2]; d = +m[3];
  }
  const dt = new Date(Date.UTC(y, mo - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) return null;
  if (y < 2024 || y > 2100) return null;
  return { iso: `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`,
           pretty: `${String(d).padStart(2, '0')}.${String(mo).padStart(2, '0')}.${y}` };
}
const fmtDate = (iso) => { const [y, m, d] = iso.split('-'); return `${d}.${m}.${y}`; };
const vnNowString = () =>
  new Date(Date.now() + VN_OFFSET).toISOString().replace('T', ' ').slice(0, 16) + ' (Нячанг)';

// ---------- пользователи ----------
function touchUser(m, ref) {
  const id = String(m.from.id);
  const isNew = !users[id];
  const prev = users[id] || {};
  users[id] = {
    name: m.from.first_name || '',
    username: m.from.username || '',
    firstSeen: prev.firstSeen || new Date().toISOString(),
    lastSeen: new Date().toISOString(),
  };
  // Партнёрский источник фиксируем только при первом контакте и не перезаписываем
  if (ref && !prev.ref) { users[id].ref = ref.code; users[id].refAt = new Date().toISOString(); }
  writeJson('users.json', users);
  return isNew;
}

// ---------- партнёры ----------
function savePartners() { writeJson('partners.json', partners); }
function findPartnerByPayload(p) {
  if (!p) return null;
  let code = String(p).trim().toUpperCase();
  if (code.startsWith('REF_')) code = code.slice(4);
  if (!/^[A-Z0-9]{3,12}$/.test(code)) return null;
  return partners.find((x) => x.code === code) || null;
}
function partnerName(code) {
  const p = partners.find((x) => x.code === code);
  return p ? p.name : code;
}
function partnerStats(code) {
  const invited = Object.values(users).filter((u) => u.ref === code).length;
  const ordersN = orders.filter((o) => o.ref === code).length;
  return { invited, orders: ordersN };
}

// ---------- API Mini App: единое хранилище заявок и партнёров ----------
// server.js ведёт orders.json/partners.json (админ-панель и кабинет партнёра
// читают то же самое). При недоступности API — локальные файлы как резерв.
async function appFetch(pathname, opts = {}) {
  if (!APP_BASE) return null;
  try {
    const headers = { 'Content-Type': 'application/json' };
    if (ADMIN_TOKEN) headers['X-Admin-Token'] = ADMIN_TOKEN;
    const res = await fetch(APP_BASE + pathname, {
      method: opts.method || 'GET',
      headers,
      body: opts.body ? JSON.stringify(opts.body) : undefined,
      signal: AbortSignal.timeout(6000),
    });
    if (!res.ok) return null;
    return await res.json();
  } catch (_) { return null; }
}

// ---------- единственный экземпляр (heartbeat: песочницы/крон могут стартовать параллельно) ----------
const HB_PATH = path.join(DATA_DIR, 'bot_instance.json');
const MY_BOOT = crypto.randomBytes(6).toString('hex');
function readHb() { try { return JSON.parse(fs.readFileSync(HB_PATH, 'utf8')); } catch (_) { return null; } }
function hbFresh(hb, ms) { return !!(hb && hb.bootId && (Date.now() - (hb.ts || 0) < ms)); }
function writeHb() { try { fs.writeFileSync(HB_PATH, JSON.stringify({ bootId: MY_BOOT, ts: Date.now(), at: new Date().toISOString() })); } catch (_) {} }
function claimSingleInstance() {
  const hb0 = readHb();
  if (hbFresh(hb0, 45000) && hb0.bootId !== MY_BOOT) {
    log('другой живой экземпляр бота (' + hb0.bootId + ') уже работает — выхожу');
    process.exit(0);
  }
  writeHb();
  // живые heartbeat + лидер-запись: обновляются каждые 10с, протухают если процесс умер
  setInterval(() => {
    writeHb();
    try {
      const cur = JSON.parse(fs.readFileSync(LEADER_PATH, 'utf8'));
      if (cur && cur.bootId === MY_BOOT) fs.writeFileSync(LEADER_PATH, JSON.stringify({ bootId: MY_BOOT, ts: Date.now() }));
    } catch (_) {}
  }, 10 * 1000);
  // повторная проверка через 5с: при одновременном старте побеждает более новый bootId
  setTimeout(() => {
    const hb = readHb();
    if (hb && hb.bootId !== MY_BOOT && hbFresh(hb, 45000) && (hb.ts || 0) > (hb0 ? hb0.ts || 0 : 0)) {
      log('конфликт одновременного старта: остаётся более новый экземпляр (' + hb.bootId + ') — выхожу');
      process.exit(0);
    }
  }, 5000);
}

// ---------- выборы лидера polling (атомарный wx-файл: побеждает ровно один) ----------
const LEADER_PATH = path.join(DATA_DIR, 'bot_leader.json');
function tryClaimLeader() {
  let cur = null;
  try { cur = JSON.parse(fs.readFileSync(LEADER_PATH, 'utf8')); } catch (_) {}
  if (cur && cur.bootId && cur.bootId !== MY_BOOT && Date.now() - (cur.ts || 0) < 60000) return false; // живой чужой лидер
  try {
    if (cur) fs.unlinkSync(LEADER_PATH);
    fs.writeFileSync(LEADER_PATH, JSON.stringify({ bootId: MY_BOOT, ts: Date.now() }), { flag: 'wx' });
    return true;
  } catch (_) {
    try { cur = JSON.parse(fs.readFileSync(LEADER_PATH, 'utf8')); } catch (_) { return false; }
    return !!(cur && cur.bootId === MY_BOOT);
  }
}

// ---------- резервное копирование облачного хранилища (orders/partners/clients в облаке временные) ----------
const CLOUD_STATE_PATH = path.join(DATA_DIR, 'cloud_state.json');
let restoredOnce = false;
async function cloudWatchdog() {
  if (!ADMIN_TOKEN || !APP_BASE) return;
  const st = await appFetch('/api/admin/state');
  if (!st || !st.ok) return;
  const n = (st.orders || []).length + (st.partners || []).length;
  if (n > 0) {
    try { fs.writeFileSync(CLOUD_STATE_PATH, JSON.stringify({
      savedAt: new Date().toISOString(),
      orders: st.orders || [], partners: st.partners || [], clients: st.clients || {},
    })); } catch (_) {}
    return;
  }
  // облако пустое (перезапуск инстанса) — восстановить из последней копии
  let snap = null;
  try { snap = JSON.parse(fs.readFileSync(CLOUD_STATE_PATH, 'utf8')); } catch (_) { return; }
  const snapN = ((snap.orders || []).length) + ((snap.partners || []).length);
  if (snapN > 0 && !restoredOnce) {
    const r = await appFetch('/api/admin/restore', { method: 'POST', body: {
      orders: snap.orders || [], partners: snap.partners || [], clients: snap.clients || {} } });
    if (r && r.ok) {
      restoredOnce = true;
      log('cloud restore: orders ' + (snap.orders || []).length + ', partners ' + (snap.partners || []).length);
      await notifyAdmin('♻️ Хранилище облака оказалось пустым (перезапуск инстанса) — восстановил из резервной копии: заявок ' + (snap.orders || []).length + ', партнёров ' + (snap.partners || []).length + '.');
    }
  }
}

// ---------- виза ----------
async function setVisa(m, parsed) {
  const chatId = m.chat.id;
  const dl = daysLeftTo(parsed.iso);
  if (dl === null) return send(chatId, 'Не смог разобрать дату. Формат: ДД.ММ.ГГГГ');
  if (dl < 0) return send(chatId, 'Эта дата уже прошла. Пришлите актуальную дату окончания визы (ДД.ММ.ГГГГ) или /cancel.');
  let r = reminders.find((x) => x.chatId === chatId);
  if (!r) {
    r = { chatId, name: m.from.first_name || '', username: m.from.username || '' };
    reminders.push(r);
  }
  r.expiry = parsed.iso;
  r.notified = [];
  r.expiredNotified = false;
  r.updatedAt = new Date().toISOString();
  writeJson('reminders.json', reminders);
  session.delete(chatId);
  log(`visa set: chat ${chatId} -> ${parsed.iso} (${dl} d left)`);
  await send(chatId,
    `✅ Записал: виза до ${parsed.pretty}.\n` +
    `Осталось: ${dl} дн.\n\n` +
    `Напомню: за 30, 14, 7, 3 и 1 день и в день окончания.\n\n` +
    `Изменить: /visa • Проверить: /myvisa • Продлить: /order`);
}

async function cmdVisa(m, argText) {
  const chatId = m.chat.id;
  const arg = (argText || '').split(/\s+/).slice(1).join(' ').trim();
  if (arg) {
    const parsed = parseDateInput(arg);
    if (!parsed) return send(chatId, 'Не понял дату. Формат: ДД.ММ.ГГГГ (например /visa 15.03.2027)');
    return setVisa(m, parsed);
  }
  const r = reminders.find((x) => x.chatId === chatId);
  if (r && r.expiry) {
    const dl = daysLeftTo(r.expiry);
    const state = dl < 0 ? 'уже истекла' : `осталось ${dl} дн.`;
    return send(chatId,
      `🛂 Ваша виза записана до ${fmtDate(r.expiry)} — ${state}.\n\n` +
      `Хотите обновить дату? Напишите новую в формате ДД.ММ.ГГГГ.`,
      [[{ text: '🔄 Обновить дату', callback_data: 'visa_set' }],
       [{ text: '🗑 Удалить напоминание', callback_data: 'visa_del' }]]);
  }
  session.set(chatId, { action: 'visa_date' });
  return send(chatId, TXT_ASK_DATE);
}

async function handleVisaDate(m, text) {
  const parsed = parseDateInput(text);
  if (!parsed) {
    return send(m.chat.id, 'Не понял дату 🤔 Пришлите её в формате ДД.ММ.ГГГГ (например, 15.03.2027) или /cancel.');
  }
  return setVisa(m, parsed);
}

// ---------- заявки ----------
async function handleOrderDetails(m, text) {
  const s = session.get(m.chat.id) || {};
  session.delete(m.chat.id);
  const u0 = users[String(m.chat.id)];
  const order = {
    id: 'EXH-' + Date.now().toString(36).toUpperCase(),
    chatId: m.chat.id,
    name: m.from.first_name || '',
    username: m.from.username || '',
    serviceKey: s.service || 'other',
    service: SERVICE_NAMES[s.service] || 'Другое',
    details: String(text).slice(0, 2000),
    status: 'new',
    createdAt: new Date().toISOString(),
  };
  if (u0 && u0.ref) order.ref = u0.ref;
  // Единое хранилище: server.js ведёт orders.json (админ-панель видит эту заявку сразу)
  let savedToApp = false;
  try {
    const res = await fetch(APP_API, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(ADMIN_TOKEN ? { 'X-Admin-Token': ADMIN_TOKEN } : {}) },
      body: JSON.stringify({
        source: 'bot',
        service: order.service,
        serviceKey: order.serviceKey,
        name: order.name,
        username: order.username,
        contact: order.username ? '@' + order.username : 'chat ' + order.chatId,
        date: vnNowString().slice(0, 10),
        comment: order.details.slice(0, 300),
        details: order.details,
        chatId: order.chatId,
        ref: order.ref || '',
        uid: 'tg' + order.chatId,
      }),
      signal: AbortSignal.timeout(6000),
    });
    if (res.ok) {
      const j = await res.json();
      if (j && j.ok && j.order && j.order.id) { order.id = j.order.id; savedToApp = true; }
      log('order -> app api:', res.status, order.id);
    }
  } catch (e) {
    log('order -> app api skipped:', e.message);
  }
  if (!savedToApp) {
    // API недоступен — локальный резерв, чтобы заявка не потерялась
    orders.push(order);
    writeJson('orders.json', orders);
  }
  log(`order ${order.id} from chat ${m.chat.id} (${order.service})`);
  await send(m.chat.id,
    `✅ Заявка ${order.id} принята!\n\n` +
    `Услуга: ${order.service}\n` +
    `Менеджер свяжется с вами в течение рабочего дня (9:00–19:00, Нячанг).\n\n` +
    `Что-то добавить? Просто напишите сюда — сообщение дойдёт до менеджера.`);
  await notifyAdmin(
    `🆕 Новая заявка ${order.id}\n` +
    `От: ${order.name}${order.username ? ' @' + order.username : ''} (chat ${order.chatId})\n` +
    `Услуга: ${order.service}\n` +
    (order.ref ? `🔗 Партнёр: ${partnerName(order.ref)} (${order.ref})\n` : '') +
    `Детали: ${order.details}\n` +
    `Время: ${vnNowString()}`);
}

// ---------- напоминания ----------
const THRESHOLDS = [30, 14, 7, 3, 1, 0];
async function checkReminders() {
  let changed = false;
  for (const r of reminders) {
    if (!r.expiry) continue;
    const dl = daysLeftTo(r.expiry);
    if (dl === null) continue;
    if (dl < 0 && !r.expiredNotified) {
      r.expiredNotified = true; changed = true;
      await send(r.chatId,
        `🚨 По нашим данным, ваша виза истекла ${fmtDate(r.expiry)}.\n\n` +
        `Если уже продлили — обновите дату: /visa`);
      log(`reminder expired -> chat ${r.chatId}`);
      continue;
    }
    if (dl >= 0 && THRESHOLDS.includes(dl) && !(r.notified || []).includes(dl)) {
      r.notified = r.notified || [];
      r.notified.push(dl); changed = true;
      const txt = dl === 0
        ? `🚨 Сегодня последний день вашей визы (до ${fmtDate(r.expiry)}).\n\nПродлите e-visa или сделайте визаран сегодня: /order`
        : `⏰ До окончания визы (${fmtDate(r.expiry)}) осталось ${dl} дн.\n\n` +
          `Варианты:\n• продление e-visa — госпошлина $25/50 + наш сбор\n` +
          `• визаран — $57–114 (Лаос/Камбоджа)\n\nОставить заявку: /order`;
      await send(r.chatId, txt);
      log(`reminder ${dl}d -> chat ${r.chatId}`);
    }
  }
  if (changed) writeJson('reminders.json', reminders);
}

// ---------- команды ----------
async function cmdStart(m) {
  await ensureAdmin(m);
  return send(m.chat.id, TXT_START, MENU_MAIN);
}

async function ensureAdmin(m) {
  if (adminId()) return;
  // Бот новый, пользователей нет: первый /start становится владельцем.
  process.env.ADMIN_CHAT_ID = String(m.chat.id);
  try {
    let env = fs.existsSync(ENV_PATH) ? fs.readFileSync(ENV_PATH, 'utf8') : '';
    env = env.replace(/^\s*ADMIN_CHAT_ID\s*=.*$/m, '').replace(/\n{3,}/g, '\n\n');
    env += (env.endsWith('\n') ? '' : '\n') + `ADMIN_CHAT_ID=${m.chat.id}\n`;
    fs.writeFileSync(ENV_PATH, env);
  } catch (e) { log('env write failed:', e.message); }
  log(`ADMIN assigned: chat ${m.chat.id} (${m.from.username || m.from.first_name})`);
  await send(m.chat.id, '🔑 Вы назначены владельцем бота.\nАдмин-панель: /admin — заявки, оплаты, комиссия партнёров.\nКоманды: /orders /money /partners /reminders /users.');
}

async function handleCommand(m, text) {
  const chatId = m.chat.id;
  const cmd = text.split(/\s+/)[0].toLowerCase().replace(/@\w+$/, '');
  switch (cmd) {
    case '/start': return cmdStart(m);
    case '/help':
      return send(chatId,
        'ℹ️ Команды:\n/start — меню\n/visa ДД.ММ.ГГГГ — записать срок визы\n/myvisa — сколько дней осталось\n/order — оставить заявку\n/services — услуги и цены\n/partner — стать партнёром\n/cancel — отменить ввод\n\nЛюбое сообщение без команды пересылается менеджеру.');
    case '/visa': return cmdVisa(m, text);
    case '/myvisa': {
      const r = reminders.find((x) => x.chatId === chatId);
      if (!r || !r.expiry) return send(chatId, 'Срок визы ещё не записан. /visa — записать дату.');
      const dl = daysLeftTo(r.expiry);
      return send(chatId, dl < 0
        ? `🛂 Виза до ${fmtDate(r.expiry)} — уже истекла. Обновите дату: /visa`
        : `🛂 Виза до ${fmtDate(r.expiry)} — осталось ${dl} дн.`);
    }
    case '/order': {
      session.set(chatId, { action: 'order_service' });
      return send(chatId, TXT_ORDER_MENU, MENU_SERVICES);
    }
    case '/services': return send(chatId, TXT_SERVICES);
    case '/cancel':
      session.delete(chatId);
      return send(chatId, 'Ок, отменил. /start — меню.');
    case '/orders': return adminOrders(m);
    case '/admin': return adminPanel(m);
    case '/paid': return adminPaid(m, text);
    case '/money': return adminMoney(m, text);
    case '/reminders': return adminReminders(m);
    case '/users': return adminUsers(m);
    case '/partners': return adminPartners(m);
    case '/partner_add': return adminPartnerAdd(m, text);
    case '/partner_rate': return adminPartnerRate(m, text);
    case '/partner_del': return adminPartnerDel(m, text);
    case '/partner': {
      session.set(chatId, { action: 'partner_request' });
      return send(chatId,
        '🤝 Партнёрство с ExpatHub.\n\n' +
        'Напишите одним сообщением: название бизнеса, чем занимаетесь и контакт.\n' +
        'Мы свяжемся, обсудим условия и выдадим персональную ссылку и QR — вы получаете вознаграждение за заявки клиентов.\n\n' +
        '/cancel — отменить.');
    }
    default:
      return send(chatId, 'Не знаю такую команду. /help — список команд.');
  }
}

// ---------- админ ----------
function isAdmin(m) { return adminId() !== null && m.chat.id === adminId(); }
const STATUS_RU = { new: 'новая', invoiced: 'счёт выставлен', in_progress: 'в работе', done: 'выполнена', issue: 'не выполнена', paid: 'оплачена', cancelled: 'отменена' };
async function adminPanel(m) {
  if (!isAdmin(m)) return;
  return send(m.chat.id,
    '🛠 Админ-панель ExpatHub — заявки, статусы, суммы и комиссия партнёров.\n\n' +
    'Пароль — ADMIN_TOKEN из bot/.env.\nКоманды здесь: /orders — заявки, /paid ID сумма — оплата, /money — сводка, /partners — партнёры.',
    [[{ text: '🛠 Открыть админ-панель', web_app: { url: APP_URL + '/admin' } }],
     [{ text: '📱 Приложение', web_app: { url: APP_URL } }]]);
}
async function adminOrders(m) {
  if (!isAdmin(m)) return;
  let list = null;
  const st = await appFetch('/api/admin/state');
  if (st && st.ok) list = st.orders;
  else list = orders.concat(readAppOrders());
  if (!list.length) return send(m.chat.id, 'Заявок пока нет.');
  const last = list.slice(-10).reverse();
  return send(m.chat.id, '📋 Последние заявки:\n\n' + last.map((o) =>
    `${o.id} • ${o.service}\n` +
    `От: ${o.name || '—'}${o.username ? ' @' + o.username : ''}\n` +
    `Статус: ${STATUS_RU[o.status] || o.status}${o.amount ? ' • ' + moneyStr(o.amount) : ''}${o.ref ? ' • ' + partnerName(o.ref) : ''}\n` +
    `${String(o.details || o.comment || '').slice(0, 100)}\n` +
    `${String(o.createdAt).replace('T', ' ').slice(5, 16)} (Нячанг)`
  ).join('\n\n') + '\n\n💰 Оплата: /paid ID сумма\n🛠 Панель: /admin');
}
async function adminReminders(m) {
  if (!isAdmin(m)) return;
  if (!reminders.length) return send(m.chat.id, 'Напоминаний пока нет.');
  return send(m.chat.id, '🛂 Напоминания:\n\n' + reminders.map((r) => {
    const dl = daysLeftTo(r.expiry);
    return `${fmtDate(r.expiry)} • ${dl < 0 ? 'истекла' : dl + ' дн.'} • ${r.name || ''} @${r.username || ''} (chat ${r.chatId})`;
  }).join('\n') + `\n\nВсего: ${reminders.length}`);
}
async function adminUsers(m) {
  if (!isAdmin(m)) return;
  const list = Object.entries(users);
  return send(m.chat.id, `👤 Пользователей: ${list.length}\n\n` + list.slice(-20).map(([id, u]) =>
    `${id} • ${u.name || ''} @${u.username || ''} • был ${String(u.lastSeen).slice(0, 10)}${u.ref ? ' • от ' + u.ref : ''}`).join('\n'));
}

// ---------- партнёры: админ ----------
async function adminPartners(m) {
  if (!isAdmin(m)) return;
  const st = await appFetch('/api/admin/state');
  let list, ordersList;
  if (st && st.ok) { list = st.partners; ordersList = st.orders; }
  else { list = partners; ordersList = orders; }
  if (!list.length) {
    return send(m.chat.id,
      '🤝 Партнёров пока нет.\n\n' +
      'Подключить: /partner_add Название [@контакт]\n' +
      'Заявки от бизнеса приходят командой /partner.');
  }
  const rows = list.map((p) => {
    const invited = Object.values(users).filter((u) => u.ref === p.code).length;
    const accrued = ordersList.filter((o) => o.ref === p.code && o.status === 'paid')
      .reduce((s, o) => s + (o.commission != null ? o.commission : (o.amount || 0) * ((p.rate == null ? 4 : p.rate) / 100)), 0);
    const owed = accrued - (p.settled || 0);
    const n = ordersList.filter((o) => o.ref === p.code).length;
    const paidN = ordersList.filter((o) => o.ref === p.code && o.status === 'paid').length;
    return `🔗 ${p.code} • ${p.name}${p.contact ? ' ' + p.contact : ''}\n` +
      `    приглашено: ${invited} • заявок: ${n} • оплачено: ${paidN} • ставка: ${p.rate == null ? 4 : p.rate}%\n` +
      `    комиссия: начислено ${moneyStr(accrued)} • получено ${moneyStr(p.settled || 0)} • долг ${moneyStr(owed)}`;
  });
  return send(m.chat.id,
    '🤝 Партнёры:\n\n' + rows.join('\n') +
    '\n\nДобавить: /partner_add Название [@контакт]\nСтавка: /partner_rate КОД 15\nУдалить: /partner_del КОД\nКабинет партнёра: ' + APP_URL + '/partner\nПанель: ' + APP_URL + '/admin');
}
async function adminPartnerAdd(m, text) {
  if (!isAdmin(m)) return;
  const parts = text.split(/\s+/).slice(1).join(' ').trim().split(/\s+/);
  if (!parts[0]) {
    return send(m.chat.id, 'Формат: /partner_add Название [@контакт]\nПример: /partner_add Отель Sunbird @sunbird_hotel');
  }
  let contact = '';
  if (parts.length > 1 && /^[@+]\w/.test(parts[parts.length - 1])) contact = parts.pop();
  const name = parts.join(' ').slice(0, 60);
  const api = await appFetch('/api/admin/partners', { method: 'POST', body: { name, contact } });
  if (api && api.ok) {
    const p = api.partner;
    log(`partner added: ${p.code} (${p.name})`);
    return send(m.chat.id,
      `✅ Партнёр «${p.name}» подключён.\n\n` +
      `Код: ${p.code}\nСсылка для клиентов:\n${api.link}\n\n` +
      `Кабинет партнёра: ${APP_URL}/partner (вход по коду ${p.code})\n` +
      `Ставка комиссии: /partner_rate ${p.code} 15\nУдалить: /partner_del ${p.code}`);
  }
  // локальный резерв (API недоступен)
  let code;
  do {
    code = Math.random().toString(36).toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
    if (code.length < 5) code = (code + 'X'.repeat(5)).slice(0, 5);
  } while (partners.some((p) => p.code === code));
  partners.push({ code, name, contact, createdAt: new Date().toISOString() });
  savePartners();
  const link = `https://t.me/${BOT_USERNAME}?start=ref_${code}`;
  log(`partner added (local): ${code} (${name})`);
  return send(m.chat.id,
    `✅ Партнёр «${name}» подключён (локально).\n\n` +
    `Код: ${code}\nСсылка для клиентов:\n${link}\n\n` +
    `⚠️ API недоступен — партнёр сохранён в bot/data/partners.json.`);
}
async function adminPartnerDel(m, text) {
  if (!isAdmin(m)) return;
  const code = (text.split(/\s+/)[1] || '').toUpperCase();
  const api = await appFetch('/api/admin/partners/delete', { method: 'POST', body: { code } });
  if (api && api.ok) return send(m.chat.id, `🗑 Партнёр «${api.removed}» (${code}) отключён — новые переходы по его ссылке больше не учитываются.`);
  const i = partners.findIndex((p) => p.code === code);
  if (i < 0) return send(m.chat.id, 'Код не найден. /partners — список.');
  const p = partners.splice(i, 1)[0];
  savePartners();
  return send(m.chat.id, `🗑 Партнёр «${p.name}» (${p.code}) отключён (локально).`);
}

// ---------- оплаты: админ ----------
const PAY_METHODS = { stars: 'Telegram Stars', usdt: 'USDT (крипто)', cash: 'Наличные', card: 'Перевод/карта' };
const APP_ORDERS_FILE = path.join(__dirname, '..', 'orders.json'); // заявки из Mini App (пишет server.js)
const moneyStr = (v) => '$' + (Math.round(v * 100) / 100).toFixed(2).replace(/\.00$/, '');
function parseMoney(s) {
  const v = parseFloat(String(s || '').replace('$', '').replace(',', '.'));
  return isFinite(v) && v > 0 ? Math.round(v * 100) / 100 : null;
}
function normMethod(s) {
  s = String(s || '').toLowerCase();
  if (!s) return 'card';
  if (/^(stars|звёзд|звезд|star)/.test(s)) return 'stars';
  if (/^(usdt|crypto|крипт|trc)/.test(s)) return 'usdt';
  if (/^(cash|нал)/.test(s)) return 'cash';
  if (/^(card|карт|перевод|bank|банк)/.test(s)) return 'card';
  return PAY_METHODS[s] ? s : null;
}
function readAppOrders() {
  try { const l = JSON.parse(fs.readFileSync(APP_ORDERS_FILE, 'utf8')); return Array.isArray(l) ? l : []; }
  catch { return []; }
}
function allOrders() { return orders.concat(readAppOrders()); }
function findOrder(qRaw) {
  const q = String(qRaw || '').trim().toLowerCase();
  if (!q) return null;
  const b = orders.find((o) => String(o.id).toLowerCase() === q);
  if (b) return { o: b, save: () => writeJson('orders.json', orders) };
  const app = readAppOrders();
  const a = app.find((o) => String(o.id) === q || String(o.id).toLowerCase() === q);
  if (a) return { o: a, save: () => { const l = readAppOrders(); const i = l.findIndex((x) => String(x.id) === String(a.id)); if (i >= 0) l[i] = a; fs.writeFileSync(APP_ORDERS_FILE, JSON.stringify(l, null, 2)); } };
  return null;
}
async function adminPaid(m, text) {
  if (!isAdmin(m)) return;
  const parts = text.split(/\s+/).slice(1).filter(Boolean);
  if (!parts.length) {
    let unpaid;
    const st = await appFetch('/api/admin/state');
    if (st && st.ok) unpaid = st.orders.filter((o) => o.status !== 'paid' && o.status !== 'cancelled');
    else unpaid = allOrders().filter((o) => !o.paid);
    if (!unpaid.length) return send(m.chat.id, 'Неоплаченных заявок нет.\n\nФормат: /paid ID сумма [stars|usdt|cash|card]');
    return send(m.chat.id, '💸 Без оплаты (последние 10):\n\n' + unpaid.slice(-10).reverse().map((o) =>
      `${o.id} • ${o.service}${o.ref ? ' • ' + partnerName(o.ref) : ''}`).join('\n') +
      '\n\nОтметить: /paid ID 25 cash');
  }
  const found = findOrder(parts[0]);
  if (!found) return send(m.chat.id, 'Заявка не найдена. /paid — список неоплаченных.');
  const amount = parseMoney(parts[1]);
  if (amount === null) return send(m.chat.id, 'Сумма не распознана. Пример: /paid EXH-ABC123 25 cash (сумма в USD).');
  const method = normMethod(parts[2]);
  if (parts[2] && !method) return send(m.chat.id, 'Метод: stars, usdt, cash, card.');
  // через API — тогда админ-панель и кабинет партнёра видят то же самое
  const api = await appFetch('/api/orders', { method: 'PATCH', body: { id: found.o.id, amount, status: 'paid', method: method || 'cash' } });
  if (api && api.ok) {
    const p = api.partner;
    log(`order ${found.o.id} paid ${amount} via api`);
    return send(m.chat.id, `✅ ${found.o.id} — ${found.o.service}: получено ${moneyStr(amount)} (${PAY_METHODS[api.order.method] || api.order.method})` +
      (p ? `\n🔗 Партнёр ${p.name} (${p.code}): комиссия ${moneyStr(p.commission)} (ставка ${p.rate}%)` : '') +
      (api.order.chatId ? '\n👤 Клиент уведомлён в чате' : '') + '\n\nСводка: /money');
  }
  // локальный резерв
  const o = found.o;
  o.paid = { amount, method: method || 'card', paidAt: vnNowString() };
  found.save();
  log(`order ${o.id} paid ${amount} ${o.paid.method} (local)`);
  let extra = '';
  const p = o.ref ? partners.find((x) => x.code === o.ref) : null;
  if (p) extra = `\n🔗 Партнёр ${p.name} (${p.code}): комиссия к выплате ${moneyStr(amount * ((p.rate == null ? 4 : p.rate) / 100))} (ставка ${p.rate == null ? 4 : p.rate}%)`;
  return send(m.chat.id, `✅ ${o.id} — ${o.service}: получено ${moneyStr(amount)} (${PAY_METHODS[o.paid.method]})${extra}\n\nСводка: /money`);
}
async function adminMoney(m, text) {
  if (!isAdmin(m)) return;
  const arg = (text.split(/\s+/)[1] || '').trim();
  const ym = /^\d{4}-\d{2}$/.test(arg) ? arg : vnNowString().slice(0, 7);
  let list, partnersList;
  const st = await appFetch('/api/admin/state');
  if (st && st.ok) { list = st.orders; partnersList = st.partners; }
  else { list = allOrders(); partnersList = partners; }
  const paid = list.filter((o) => {
    if (!o.amount) return false;
    const when = o.paidAt || o.doneAt || (o.paid && o.paid.paidAt) || '';
    return (o.status === 'paid' || o.status === 'done') && String(when).slice(0, 7) === ym;
  });
  const byMethod = {};
  for (const o of paid) { const k = o.method || (o.paid && o.paid.method) || 'cash'; byMethod[k] = (byMethod[k] || 0) + o.amount; }
  const total = paid.reduce((s, o) => s + o.amount, 0);
  const unpaidN = list.filter((o) => o.status !== 'paid' && o.status !== 'cancelled' && !o.paid).length;
  let out = `💰 Оплаты за ${ym}\n\nСумма заказов клиентов: ${moneyStr(total)} (${paid.length} заявок)\n`;
  const bm = Object.entries(byMethod);
  if (bm.length) out += bm.map(([k, v]) => `   ${PAY_METHODS[k] || k}: ${moneyStr(v)}`).join('\n') + '\n';
  out += `\nБез оплаты: ${unpaidN}`;
  const perPartner = {};
  for (const o of paid) {
    if (!o.ref) continue;
    const p = partnersList.find((x) => x.code === o.ref);
    const rate = p ? (p.rate == null ? 4 : p.rate) : 4;
    perPartner[o.ref] = (perPartner[o.ref] || 0) + (o.commission != null ? o.commission : o.amount * rate / 100);
  }
  const pk = Object.entries(perPartner);
  if (pk.length) out += '\n\nКомиссия партнёров за ' + ym + ':\n' + pk.map(([c, v]) => `   ${partnerName(c)} (${c}): ${moneyStr(v)}`).join('\n');
  const debts = partnersList.map((p) => {
    const accrued = list.filter((o) => o.ref === p.code && (o.status === 'paid' || o.status === 'done'))
      .reduce((s, o) => s + (o.commission != null ? o.commission : (o.amount || 0) * ((p.rate == null ? 4 : p.rate) / 100)), 0);
    return { name: p.name, code: p.code, owed: accrued - (p.settled || 0) };
  }).filter((x) => Math.abs(x.owed) > 0.004);
  if (debts.length) out += '\n\nДолг партнёров перед ExpatHub:\n' + debts.map((d) => `   ${d.name} (${d.code}): ${moneyStr(d.owed)}`).join('\n');
  out += '\n\nПолный учёт: ' + APP_URL + '/admin';
  return send(m.chat.id, out);
}
async function adminPartnerRate(m, text) {
  if (!isAdmin(m)) return;
  const [codeRaw, rateRaw] = text.split(/\s+/).slice(1);
  const code = String(codeRaw || '').toUpperCase();
  const api = await appFetch('/api/admin/partners', { method: 'PATCH', body: { code, rate: String(rateRaw || '') } });
  if (api && api.ok) return send(m.chat.id, `✅ Ставка для ${api.partner.name} (${api.partner.code}): ${api.partner.rate}%`);
  const p = partners.find((x) => x.code === code);
  if (!p) return send(m.chat.id, 'Формат: /partner_rate КОД 15 — задать процент комиссии партнёру.');
  const r = parseFloat(String(rateRaw || '').replace('%', '').replace(',', '.'));
  if (!isFinite(r) || r < 0 || r > 90) return send(m.chat.id, 'Ставка: число 0–90 (%).');
  p.rate = r;
  savePartners();
  return send(m.chat.id, `✅ Ставка для ${p.name} (${p.code}): ${r}% (локально)`);
}

// ---------- колбэки ----------
async function handleCallback(cq) {
  const chatId = cq.message ? cq.message.chat.id : cq.from.id;
  const data = cq.data || '';
  log(`callback chat ${chatId}: ${data}`);
  tg('answerCallbackQuery', { callback_query_id: cq.id }); // fire & forget
  if (data === 'main') return send(chatId, TXT_START, MENU_MAIN);
  if (data === 'services') return send(chatId, TXT_SERVICES);
  if (data === 'visa_menu') {
    const r = reminders.find((x) => x.chatId === chatId);
    if (r && r.expiry) return cmdVisa({ chat: { id: chatId }, from: cq.from }, '');
    session.set(chatId, { action: 'visa_date' });
    return send(chatId, TXT_ASK_DATE);
  }
  if (data === 'visa_set') {
    session.set(chatId, { action: 'visa_date' });
    return send(chatId, TXT_ASK_DATE);
  }
  if (data === 'visa_del') {
    const i = reminders.findIndex((x) => x.chatId === chatId);
    if (i >= 0) { reminders.splice(i, 1); writeJson('reminders.json', reminders); }
    return send(chatId, '🗑 Напоминание удалено. /visa — записать заново.');
  }
  if (data === 'order_menu' || data === 'order_menu_again') {
    session.set(chatId, { action: 'order_service' });
    return send(chatId, TXT_ORDER_MENU, MENU_SERVICES);
  }
  if (data.startsWith('svc:')) {
    const key = data.slice(4);
    session.set(chatId, { action: 'order_details', service: key });
    return send(chatId, `Услуга: ${SERVICE_NAMES[key] || key}\n\n` + TXT_ASK_DETAILS);
  }
  return send(chatId, TXT_START, MENU_MAIN);
}

// ---------- прочие сообщения ----------
async function handlePartnerRequest(m, text) {
  session.delete(m.chat.id);
  const who = `${m.from.first_name || ''}${m.from.username ? ' @' + m.from.username : ''} (chat ${m.chat.id})`;
  await notifyAdmin(`🤝 Заявка на партнёрство от ${who}:\n\n${String(text).slice(0, 1500)}\n\nПодключить: /partner_add <Название> <@контакт>`);
  return send(m.chat.id, '📨 Заявку получил менеджер. Если всё ок — выдаст персональную ссылку и QR. /start — меню.');
}
async function handleFreeText(m, text) {
  const who = `${m.from.first_name || ''}${m.from.username ? ' @' + m.from.username : ''}`;
  await notifyAdmin(`💬 Сообщение от ${who} (chat ${m.chat.id}):\n\n${String(text).slice(0, 3000)}`);
  await send(m.chat.id, '📨 Передал сообщение менеджеру. Ответим в рабочее время (9:00–19:00, Нячанг).');
}

// ---------- роутер апдейтов ----------
async function handleUpdate(u) {
  if (u.callback_query) return handleCallback(u.callback_query);
  const m = u.message;
  if (!m || !m.from || m.chat.type !== 'private') return;
  const text = (m.text || '').trim();
  log(`msg chat ${m.chat.id} (@${m.from.username || m.from.first_name}): ${text.slice(0, 80)}`);
  const isNew = touchUser(m, findPartnerByPayload(/^\/start\b/i.test(text) ? text.split(/\s+/)[1] : null));
  if (isNew) {
    const u0 = users[String(m.from.id)];
    await notifyAdmin(`👤 Новый пользователь: ${m.from.first_name || ''} @${m.from.username || ''} (chat ${m.chat.id})` +
      (u0 && u0.ref ? `\n🔗 Партнёр: ${partnerName(u0.ref)} (${u0.ref})` : ''));
  }
  if (text.startsWith('/')) return handleCommand(m, text);
  const s = session.get(m.chat.id);
  if (s && s.action === 'visa_date') return handleVisaDate(m, text);
  if (s && s.action === 'order_details') return handleOrderDetails(m, text);
  if (s && s.action === 'partner_request') return handlePartnerRequest(m, text);
  if (m.contact) {
    return handleFreeText(m, `[контакт] ${m.contact.first_name || ''} ${m.contact.phone_number}`);
  }
  return handleFreeText(m, text);
}

// ---------- boot notice ----------
const bootState = readJson('boot.json', { lastNoticeTs: 0 });
async function bootNotice() {
  const a = adminId();
  if (!a) return;
  const now = Date.now();
  if (now - (bootState.lastNoticeTs || 0) < 3600 * 1000) { log('boot notice skipped (recent)'); return; }
  bootState.lastNoticeTs = now;
  writeJson('boot.json', bootState);
  await send(a, '✅ ExpatHub-бот запущен: напоминания о визах и приём заявок работают.');
}

// ---------- polling ----------
let offset = 0;
let conflicts = 0;
async function poll() {
  for (;;) {
    const res = await tg('getUpdates', { offset, timeout: 25, limit: 50 }, 1);
    if (res.ok && Array.isArray(res.result)) {
      conflicts = 0;
      for (const u of res.result) {
        offset = u.update_id + 1;
        try { await handleUpdate(u); }
        catch (e) { log('handler error:', e.stack || e); }
      }
    } else if (res && (res.error_code === 409 || String(res.description || '').includes('Conflict'))) {
      // где-то работает вторая копия бота. Выборы лидера (атомарный файл): ровно один держит polling,
      // второй уступает и выходит. Если лидер умер (запись протухла >60с) — лидерство перезанимается.
      conflicts++;
      log('getUpdates conflict #' + conflicts);
      if (conflicts >= 4) {
        // выборы лидера: атомарно занимает polling ровно один экземпляр
        if (tryClaimLeader()) {
          log('я лидер polling (' + MY_BOOT + ') — жду, пока уйдёт соперник');
          conflicts = 0;
          await sleep(3000 + Math.floor(Math.random() * 2000));
        } else {
          log('polling занял лидер ' + (readHb() || {}).bootId + ' — уступаю и выхожу');
          process.exit(0);
        }
      } else {
        await sleep(2000);
      }
    } else {
      await sleep(3000);
    }
  }
}

// ---------- main ----------
async function main() {
  claimSingleInstance();
  log('boot: starting, node', process.version, 'boot', MY_BOOT);
  const me = await tg('getMe');
  if (!me.ok) { log('FATAL: getMe failed — проверьте BOT_TOKEN'); process.exit(1); }
  log('authorized as @' + me.result.username + ' (id ' + me.result.id + ')');
  BOT_USERNAME = me.result.username;
  await tg('deleteWebhook', { drop_pending_updates: false });
  await tg('setMyCommands', { commands: [
    { command: 'start', description: 'Главное меню' },
    { command: 'visa', description: 'Срок визы и напоминания' },
    { command: 'myvisa', description: 'Сколько дней до конца визы' },
    { command: 'order', description: 'Оставить заявку на услугу' },
    { command: 'services', description: 'Услуги и цены' },
    { command: 'partner', description: 'Стать партнёром' },
    { command: 'help', description: 'Помощь' },
  ] });
  await tg('setMyDescription', { description: 'Визы, визаран, переводы, юрист, туры и жильё в Нячанге. Напоминания о сроке визы и приём заявок 24/7.' });
  await tg('setChatMenuButton', { menu_button: { type: 'web_app', text: 'Приложение', web_app: { url: APP_URL } } })
    .then(() => log('chat menu button -> ' + APP_URL))
    .catch((e) => log('setChatMenuButton error:', e.message));
  checkReminders().catch((e) => log('reminders boot check error:', e.message));
  setInterval(() => checkReminders().catch((e) => log('reminders error:', e.message)), 15 * 60 * 1000);
  bootNotice().catch((e) => log('boot notice error:', e.message));
  // резервное копирование облачных данных: первая проверка через 20с, далее каждые 20с
  setTimeout(() => {
    cloudWatchdog().catch((e) => log('watchdog error:', e.message));
    setInterval(() => cloudWatchdog().catch((e) => log('watchdog error:', e.message)), 20 * 1000);
  }, 20 * 1000);
  poll();
}

process.on('unhandledRejection', (e) => log('unhandledRejection:', (e && e.stack) || e));
process.on('uncaughtException', (e) => { log('uncaughtException:', (e && e.stack) || e); process.exit(1); });
main();
