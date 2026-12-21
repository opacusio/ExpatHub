// ============================================================
// ExpatHub — Mini App сервер (Node без внешних зависимостей)
// Статика (/ и /en/) + API:
//   заявки:   POST/GET /api/orders, PATCH /api/orders (админ),
//             GET /api/my/orders (Telegram initData)
//   партнёры: POST/PATCH /api/admin/partners, /api/admin/settle,
//             GET/PATCH /api/partner/cabinet
//   сводка:   GET /api/admin/state
// Единое хранилище: orders.json, partners.json, clients.json.
// Бот (@Exspathub_bot) работает с тем же API (APP_API в bot/.env).
// Конфиг: server.env или bot/.env (BOT_TOKEN, ADMIN_CHAT_ID, ADMIN_TOKEN).
// ============================================================
const http = require("http");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const PORT = process.env.PORT || 3000;
const ROOT = __dirname;
const PUBLIC = path.join(ROOT, "public");

// ---------- конфиг ----------
(function loadEnv() {
  for (const p of [path.join(ROOT, "server.env"), path.join(ROOT, "bot", ".env")]) {
    try {
      for (const line of fs.readFileSync(p, "utf8").split("\n")) {
        const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
        if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].trim();
      }
    } catch (_) {}
  }
})();
const BOT_TOKEN = (process.env.BOT_TOKEN || "").trim();
const ADMIN_CHAT_ID = (process.env.ADMIN_CHAT_ID || "").trim();
const ADMIN_TOKEN = (process.env.ADMIN_TOKEN || "").trim();

// ---------- хранилище ----------
// DATA_DIR (облако) либо каталог приложения (VPS: /opt/expathub) —
// тот же orders.json читает бот (bot/../orders.json)
const DATA_DIR = process.env.DATA_DIR || ROOT;
if (DATA_DIR && DATA_DIR !== ROOT) { try { fs.mkdirSync(DATA_DIR, { recursive: true }); } catch {} }
const f = (name) => (DATA_DIR ? path.join(DATA_DIR, name) : path.join(ROOT, name));
function readJson(name, fb) {
  try { return JSON.parse(fs.readFileSync(f(name), "utf8")); } catch { return fb; }
}
function writeJson(name, obj) {
  const t = f(name) + ".tmp";
  fs.writeFileSync(t, JSON.stringify(obj, null, 2));
  fs.renameSync(t, f(name));
}

// ---------- услуги ----------
const SERVICES = [
  { id: "visa", icon: "🛂", title: "Визы и e-visa", price: "от $5–15 сервисный сбор", note: "E-visa: сбор $25 (однократная) / $50 (многократная), 90 дней. Проверка документов и подача.",
    en: { title: "Visas & e-visa", price: "from $5–15 service fee", note: "E-visa: $25 (single) / $50 (multiple) fee, 90 days. Document check and submission for you." } },
  { id: "visarun", icon: "🚌", title: "Визараны", price: "$57–114", note: "Лаос или Камбоджа, ночной слипбас, выезд вечером — возврат на следующий день. Транспорт и сборы включены.",
    en: { title: "Visa runs", price: "$57–114", note: "Laos or Cambodia, night sleeper bus, evening departure — back next day. Transport and fees included." } },
  { id: "translate", icon: "📄", title: "Переводы документов", price: "от $15", note: "Паспорта, свидетельства, договоры аренды. Нотариальное заверение через партнёров.",
    en: { title: "Document translation", price: "from $15", note: "Passports, certificates, rental contracts. Notarized certification via partners." } },
  { id: "lawyer", icon: "⚖️", title: "Юристы и консультации", price: "от $40", note: "Аренда, трудовые и миграционные вопросы, бизнес. Лицензированные специалисты.",
    en: { title: "Lawyers & consulting", price: "from $40", note: "Rent, labor and migration issues, business. Licensed specialists." } },
  { id: "tours", icon: "🏝️", title: "Экскурсии", price: "$30–100", note: "Обзорная $30, южные острова $40, Далат и дальние маршруты. Русскоязычные гиды.",
    en: { title: "Tours & excursions", price: "$30–100", note: "City tour $30, south islands $40, Dalat and far routes. Russian-speaking guides." } },
  { id: "exchange", icon: "💱", title: "Обмен валют", price: "курс дня", note: "Только лицензированные пункты и банки. Сравнение курсов, заявка на обмен у партнёра.",
    en: { title: "Currency exchange", price: "daily rate", note: "Licensed exchange offices and banks only. Rate comparison, exchange request via partner." } },
  { id: "housing", icon: "🏠", title: "Жильё и транспорт", price: "по запросу", note: "Аренда на месяц, байки, трансфер из Камрани. Проверенные объекты и владельцы.",
    en: { title: "Housing & transport", price: "on request", note: "Monthly rent, bikes, Cam Ranh airport transfer. Verified places and owners." } },
  { id: "help", icon: "🆘", title: "Помощь 24/7", price: "бесплатно", note: "Запись к врачу, переводчик на приёме, потеря документов, сопровождение.",
    en: { title: "Help 24/7", price: "free", note: "Doctor appointment, interpreter at appointments, lost documents, assistance." } },
];

// ---------- утилиты ----------
const VN_OFFSET = 7 * 3600 * 1000;
const vnNow = () => new Date(Date.now() + VN_OFFSET).toISOString().replace("Z", "");
const vnMonth = () => new Date(Date.now() + VN_OFFSET).toISOString().slice(0, 7);
const money2 = (v) => Math.round(v * 100) / 100;
const moneyStr = (v) => "$" + (Math.round(v * 100) / 100).toFixed(2).replace(/\.00$/, "");
function parseAmount(s) {
  const v = parseFloat(String(s ?? "").replace("$", "").replace(",", "."));
  return isFinite(v) && v > 0 ? money2(v) : null;
}
function clampStr(v, n) { return String(v ?? "").slice(0, n); }

// ---------- статусы заявок ----------
const STATUSES = { new: "новая", in_progress: "в работе", done: "выполнена", paid: "оплачена", cancelled: "отменена" };
const PAY_METHODS = { stars: "Telegram Stars", usdt: "USDT (крипто)", cash: "наличные", card: "перевод/карта" };

// ---------- Telegram ----------
async function tgSend(chatId, text) {
  if (!BOT_TOKEN || !chatId) return;
  try {
    await fetch("https://api.telegram.org/bot" + BOT_TOKEN + "/sendMessage", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ chat_id: chatId, text, disable_web_page_preview: true }),
      signal: AbortSignal.timeout(8000),
    });
  } catch (_) {}
}
async function notifyAdmin(text) { if (ADMIN_CHAT_ID) await tgSend(ADMIN_CHAT_ID, text); }

// ---------- Telegram initData (верификация клиента) ----------
function verifyInitData(initData) {
  if (!initData || !BOT_TOKEN) return null;
  const params = new URLSearchParams(String(initData));
  const hash = params.get("hash");
  if (!hash) return null;
  params.delete("hash"); params.delete("signature");
  const check = [...params.entries()].sort().map(([k, v]) => k + "=" + v).join("\n");
  const secret = crypto.createHmac("sha256", "WebAppData").update(BOT_TOKEN).digest();
  const calc = crypto.createHmac("sha256", secret).update(check).digest("hex");
  if (calc !== hash) return null;
  const authDate = Number(params.get("auth_date") || 0);
  if (!authDate || Date.now() / 1000 - authDate > 86400) return null;
  let user = null;
  try { user = JSON.parse(params.get("user") || "null"); } catch (_) {}
  if (!user || !user.id) return null;
  return { user, startParam: params.get("start_param") || "" };
}

// ---------- партнёры ----------
function partners() { return readJson("partners.json", []); }
function savePartners(list) { writeJson("partners.json", list); }
function partnerRate(p) { return p && p.rate != null ? Number(p.rate) : 10; }
function genPartnerCode(list) {
  let code;
  do {
    code = crypto.randomBytes(4).toString("hex").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 5);
    if (code.length < 5) code = (code + "X9K2M").slice(0, 5);
  } while (list.some((p) => p.code === code));
  return code;
}
function normalizeRef(raw) {
  let code = String(raw || "").trim().toUpperCase();
  if (code.startsWith("REF_")) code = code.slice(4);
  return /^[A-Z0-9]{3,12}$/.test(code) ? code : "";
}
function partnerTotals(p, orders) {
  const mine = orders.filter((o) => o.ref === p.code && o.status === "paid");
  const accrued = money2(mine.reduce((s, o) => s + (o.commission || 0), 0));
  const settled = money2(p.settled || 0);
  return {
    accrued, settled, owed: money2(accrued - settled),
    paidOrders: mine.length,
    ordersCount: orders.filter((o) => o.ref === p.code).length,
  };
}
function partnerView(p, orders) {
  return { code: p.code, name: p.name, contact: p.contact || "", rate: partnerRate(p),
    paymentInfo: p.paymentInfo || "", createdAt: p.createdAt || "", ...partnerTotals(p, orders) };
}

// ---------- клиенты ----------
function clients() { return readJson("clients.json", {}); }
function saveClients(c) { writeJson("clients.json", c); }
function upsertClient(tgUser, ref) {
  const c = clients();
  const id = String(tgUser.id);
  const prev = c[id] || {};
  c[id] = {
    tgId: tgUser.id,
    name: tgUser.first_name || prev.name || "",
    username: tgUser.username || prev.username || "",
    ref: prev.ref || ref || "",              // первый источник фиксируем, не перезаписываем
    refAt: prev.refAt || (ref ? vnNow() : undefined),
    firstSeen: prev.firstSeen || vnNow(),
    lastSeen: vnNow(),
  };
  saveClients(c);
  return c[id];
}

// ---------- заявки ----------
function orders() { return readJson("orders.json", []); }
function saveOrders(list) { writeJson("orders.json", list); }
function genOrderId(list) {
  let id;
  do { id = "EXH-" + Date.now().toString(36).toUpperCase().slice(-6) + crypto.randomBytes(1).toString("hex").toUpperCase(); }
  while (list.some((o) => o.id === id));
  return id;
}
function orderView(o, withPayment) {
  const base = {
    id: o.id, source: o.source || "app", service: o.service, serviceKey: o.serviceKey || "",
    status: o.status, name: o.name, contact: o.contact, date: o.date || "",
    comment: o.comment || "", username: o.username || "",
    ref: o.ref || "", chatId: o.chatId ?? null,
    amount: o.amount ?? null, commission: o.commission ?? null,
    createdAt: o.createdAt, updatedAt: o.updatedAt || o.createdAt,
  };
  if (withPayment && o.ref) {
    const p = partners().find((x) => x.code === o.ref);
    if (p) base.partner = { name: p.name, paymentInfo: p.paymentInfo || "" };
  }
  return base;
}

async function createOrder(data, meta) {
  const list = orders();
  const adminOk = !!(meta && meta.adminOk);
  // клиент из Telegram initData (Mini App) — проверенная подпись
  let tgUser = null, startRef = "";
  if (data.initData) {
    const v = verifyInitData(data.initData);
    if (v) { tgUser = v.user; startRef = normalizeRef(v.startParam); }
  }
  if (!startRef && data.startParam) startRef = normalizeRef(data.startParam); // резерв (Telegram кладёт start_param в initData)
  const ref = adminOk && data.ref ? normalizeRef(data.ref)
    : startRef || "";
  let clientRef = "";
  if (tgUser) clientRef = upsertClient(tgUser, ref).ref;
  const finalRef = ref || clientRef;

  const order = {
    id: adminOk && data.id ? clampStr(data.id, 20) : genOrderId(list),
    source: data.source === "bot" ? "bot" : "app",
    service: clampStr(data.service, 60),
    serviceKey: clampStr(data.serviceKey, 20),
    name: clampStr(data.name, 60),
    contact: clampStr(data.contact, 80),
    date: clampStr(data.date, 20),
    comment: clampStr(data.comment, 300),
    details: clampStr(data.details, 2000),
    uid: clampStr(data.uid, 40),
    chatId: tgUser ? tgUser.id : (adminOk && data.chatId ? Number(data.chatId) || null : null),
    username: tgUser ? (tgUser.username || "") : clampStr(data.username, 40),
    ref: finalRef || "",
    status: "new",
    createdAt: vnNow(),
    updatedAt: vnNow(),
  };
  list.push(order);
  saveOrders(list);

  if (order.source === "app") {
    const p = order.ref ? partners().find((x) => x.code === order.ref) : null;
    await notifyAdmin(
      `🆕 Заявка из приложения ${order.id}\n` +
      `От: ${order.name}${order.username ? " @" + order.username : ""}\n` +
      `Услуга: ${order.service}\n` +
      (p ? `🔗 Партнёр: ${p.name} (${p.code})\n` : "") +
      (order.comment ? `Комментарий: ${order.comment}\n` : "") +
      `Связь: ${order.contact}\nВремя: ${order.createdAt.slice(0, 16).replace("T", " ")} (Нячанг)`);
  }
  return order;
}

async function patchOrder(body) {
  const list = orders();
  const o = list.find((x) => String(x.id) === String(body.id));
  if (!o) return { error: "Заявка не найдена." };
  let changed = false;
  if (body.amount !== undefined && body.amount !== null && body.amount !== "") {
    const a = parseAmount(body.amount);
    if (a === null) return { error: "Сумма не распознана (число в USD)." };
    o.amount = a; changed = true;
  }
  let newStatus = null;
  if (body.status !== undefined && body.status !== "") {
    if (!STATUSES[body.status]) return { error: "Статус: new, in_progress, done, paid, cancelled." };
    newStatus = body.status;
  }
  if (newStatus === "paid") {
    if (!o.amount) return { error: "Перед оплатой укажите сумму заявки." };
  }
  if (newStatus && newStatus !== o.status) { o.status = newStatus; changed = true; }
  if (body.method) { o.method = clampStr(body.method, 10); changed = true; }

  let partnerInfo = null;
  if (newStatus === "paid") {
    o.commission = 0;
    o.paidAt = vnNow();
    const p = o.ref ? partners().find((x) => x.code === o.ref) : null;
    if (p) {
      o.commission = money2(o.amount * (partnerRate(p) / 100));
      partnerInfo = { code: p.code, name: p.name, rate: partnerRate(p), commission: o.commission };
    }
  }
  if (newStatus === "paid" && !o.method) o.method = "cash";
  o.updatedAt = vnNow();
  if (changed) saveOrders(list);

  // уведомление клиенту о смене статуса
  if (newStatus && o.chatId) {
    let msg = "";
    if (newStatus === "in_progress") msg = `🔧 Заявка ${o.id} (${o.service}) в работе. Менеджер напишет вам здесь.`;
    else if (newStatus === "done") {
      msg = `✅ Заявка ${o.id} (${o.service}) выполнена.\n`;
      const p = o.ref ? partners().find((x) => x.code === o.ref) : null;
      if (p) msg += `Оплата — напрямую партнёру «${p.name}»:\n${p.paymentInfo || "реквизиты менеджер пришлёт в чат"}\n`;
      if (o.amount) msg += `Сумма: ${moneyStr(o.amount)}\n`;
      msg += `\nПосле оплаты менеджер подтвердит её здесь.`;
    }
    else if (newStatus === "paid") msg = `💚 Оплата заявки ${o.id} подтверждена. Спасибо!`;
    else if (newStatus === "cancelled") msg = `Заявка ${o.id} отменена.`;
    if (msg) await tgSend(o.chatId, msg);
  }
  return { order: o, partner: partnerInfo };
}

// ---------- админ-API ----------
function adminOk(req) {
  if (!ADMIN_TOKEN) return false;
  return String(req.headers["x-admin-token"] || "") === ADMIN_TOKEN;
}
function adminState() {
  const list = orders();
  const ps = partners().map((p) => partnerView(p, list));
  const ym = vnMonth();
  const paid = list.filter((o) => o.status === "paid" && String(o.paidAt || "").slice(0, 7) === ym);
  return {
    ok: true,
    orders: list,
    partners: ps,
    clientsCount: Object.keys(clients()).length,
    month: {
      ym,
      paidCount: paid.length,
      paidSum: money2(paid.reduce((s, o) => s + (o.amount || 0), 0)),
      accrued: money2(paid.reduce((s, o) => s + (o.commission || 0), 0)),
      settled: money2(ps.reduce((s, p) => s + p.settled, 0)),
      owed: money2(ps.reduce((s, p) => s + p.owed, 0)),
    },
  };
}
function settleCommission(body) {
  const list = partners();
  const p = list.find((x) => x.code === String(body.code || "").toUpperCase());
  if (!p) return { error: "Партнёр не найден." };
  const a = parseAmount(body.amount);
  if (a === null) return { error: "Сумма не распознана (число в USD)." };
  p.settled = money2((p.settled || 0) + a);
  p.settledLog = p.settledLog || [];
  p.settledLog.push({ amount: a, at: vnNow(), note: clampStr(body.note, 100) });
  savePartners(list);
  return { partner: partnerView(p, orders()) };
}

// ---------- HTTP ----------
function json(res, code, obj) {
  res.writeHead(code, { "Content-Type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(obj));
}
function readBody(req) {
  return new Promise((resolve) => {
    let body = "";
    req.on("data", (c) => { body += c; if (body.length > 1e6) req.destroy(); });
    req.on("end", () => resolve(body));
  });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, "http://localhost");
  const p = url.pathname;

  try {
    // ---- услуги ----
    if (p === "/api/services" && req.method === "GET") {
      const lang = url.searchParams.get("lang") === "en" ? "en" : "ru";
      const out = SERVICES.map((s) =>
        lang === "en" && s.en ? { ...s, title: s.en.title, price: s.en.price, note: s.en.note } : s
      ).map(({ en, ...rest }) => rest);
      return json(res, 200, out);
    }

    // ---- заявки: список по uid (совместимость) ----
    if (p === "/api/orders" && req.method === "GET") {
      const uid = url.searchParams.get("uid");
      const list = orders();
      return json(res, 200, uid ? list.filter((o) => o.uid === uid).map((o) => orderView(o, true)) : []);
    }

    // ---- заявки: мои (verified initData) ----
    if (p === "/api/my/orders" && req.method === "GET") {
      const v = verifyInitData(req.headers["x-init-data"] || "");
      if (!v) return json(res, 401, { ok: false, error: "bad_initdata" });
      const tgId = v.user.id;
      const list = orders().filter((o) => o.chatId === tgId || o.uid === "tg" + tgId)
        .map((o) => orderView(o, true));
      return json(res, 200, list);
    }

    // ---- заявки: создать ----
    if (p === "/api/orders" && req.method === "POST") {
      let body = {};
      try { body = JSON.parse((await readBody(req)) || "{}"); } catch (_) {}
      const order = await createOrder(body, { adminOk: adminOk(req) });
      return json(res, 200, { ok: true, order: orderView(order, false) });
    }

    // ---- заявки: изменить (админ) ----
    if (p === "/api/orders" && req.method === "PATCH") {
      if (!adminOk(req)) return json(res, 403, { ok: false, error: "forbidden" });
      let body = {};
      try { body = JSON.parse((await readBody(req)) || "{}"); } catch (_) {}
      const r = await patchOrder(body);
      if (r.error) return json(res, 400, { ok: false, error: r.error });
      return json(res, 200, { ok: true, order: orderView(r.order, false), partner: r.partner });
    }

    // ---- заявки: удалить (админ) ----
    if (p === "/api/admin/orders/delete" && req.method === "POST") {
      if (!adminOk(req)) return json(res, 403, { ok: false, error: "forbidden" });
      let body = {};
      try { body = JSON.parse((await readBody(req)) || "{}"); } catch (_) {}
      const list = orders();
      const i = list.findIndex((x) => String(x.id) === String(body.id));
      if (i < 0) return json(res, 404, { ok: false, error: "not_found" });
      list.splice(i, 1);
      saveOrders(list);
      return json(res, 200, { ok: true });
    }

    // ---- админ: сводка ----
    if (p === "/api/admin/state" && req.method === "GET") {
      if (!adminOk(req)) return json(res, 403, { ok: false, error: "forbidden" });
      return json(res, 200, adminState());
    }

    // ---- админ: партнёры ----
    if (p === "/api/admin/partners" && req.method === "POST") {
      if (!adminOk(req)) return json(res, 403, { ok: false, error: "forbidden" });
      let body = {};
      try { body = JSON.parse((await readBody(req)) || "{}"); } catch (_) {}
      const name = clampStr(body.name, 60).trim();
      if (!name) return json(res, 400, { ok: false, error: "Укажите название партнёра." });
      const list = partners();
      const p = {
        code: genPartnerCode(list),
        name,
        contact: clampStr(body.contact, 60),
        rate: body.rate != null && isFinite(Number(body.rate)) ? Math.min(90, Math.max(0, Number(body.rate))) : null,
        paymentInfo: clampStr(body.paymentInfo, 200),
        createdAt: vnNow(),
        settled: 0,
        settledLog: [],
      };
      list.push(p);
      savePartners(list);
      return json(res, 200, { ok: true, partner: partnerView(p, orders()),
        link: "https://t.me/Exspathub_bot?start=ref_" + p.code });
    }

    if (p === "/api/admin/partners" && req.method === "PATCH") {
      if (!adminOk(req)) return json(res, 403, { ok: false, error: "forbidden" });
      let body = {};
      try { body = JSON.parse((await readBody(req)) || "{}"); } catch (_) {}
      const list = partners();
      const p = list.find((x) => x.code === String(body.code || "").toUpperCase());
      if (!p) return json(res, 404, { ok: false, error: "Партнёр не найден." });
      if (body.name) p.name = clampStr(body.name, 60);
      if (body.contact !== undefined) p.contact = clampStr(body.contact, 60);
      if (body.rate !== undefined && body.rate !== "") {
        const r = Number(String(body.rate).replace("%", "").replace(",", "."));
        if (!isFinite(r) || r < 0 || r > 90) return json(res, 400, { ok: false, error: "Ставка: число 0–90 (%)." });
        p.rate = r;
      }
      if (body.paymentInfo !== undefined) p.paymentInfo = clampStr(body.paymentInfo, 200);
      savePartners(list);
      return json(res, 200, { ok: true, partner: partnerView(p, orders()) });
    }

    if (p === "/api/admin/partners/delete" && req.method === "POST") {
      if (!adminOk(req)) return json(res, 403, { ok: false, error: "forbidden" });
      let body = {};
      try { body = JSON.parse((await readBody(req)) || "{}"); } catch (_) {}
      const list = partners();
      const i = list.findIndex((x) => x.code === String(body.code || "").toUpperCase());
      if (i < 0) return json(res, 404, { ok: false, error: "Партнёр не найден." });
      const removed = list.splice(i, 1)[0];
      savePartners(list);
      return json(res, 200, { ok: true, removed: removed.name });
    }

    // ---- админ: комиссия получена ----
    if (p === "/api/admin/settle" && req.method === "POST") {
      if (!adminOk(req)) return json(res, 403, { ok: false, error: "forbidden" });
      let body = {};
      try { body = JSON.parse((await readBody(req)) || "{}"); } catch (_) {}
      const r = settleCommission(body);
      if (r.error) return json(res, 400, { ok: false, error: r.error });
      return json(res, 200, { ok: true, partner: r.partner });
    }

    // ---- кабинет партнёра ----
    if (p === "/api/partner/cabinet" && req.method === "GET") {
      const code = normalizeRef(url.searchParams.get("code"));
      const list = partners();
      const p = list.find((x) => x.code === code);
      if (!p) return json(res, 404, { ok: false, error: "Код не найден." });
      const all = orders();
      const mine = all.filter((o) => o.ref === code).slice(-30).reverse();
      return json(res, 200, {
        ok: true,
        partner: { ...partnerView(p, all), link: "https://t.me/Exspathub_bot?start=ref_" + p.code },
        orders: mine.map((o) => ({ id: o.id, service: o.service, status: o.status,
          statusRu: STATUSES[o.status] || o.status, amount: o.amount ?? null,
          createdAt: o.createdAt, comment: o.comment || "" })),
      });
    }
    if (p === "/api/partner/cabinet" && req.method === "PATCH") {
      let body = {};
      try { body = JSON.parse((await readBody(req)) || "{}"); } catch (_) {}
      const code = normalizeRef(body.code);
      const list = partners();
      const p = list.find((x) => x.code === code);
      if (!p) return json(res, 404, { ok: false, error: "Код не найден." });
      if (body.paymentInfo !== undefined) p.paymentInfo = clampStr(body.paymentInfo, 200);
      if (body.contact !== undefined) p.contact = clampStr(body.contact, 60);
      savePartners(list);
      return json(res, 200, { ok: true });
    }

    // ---- статика ----
    let fp = p === "/" ? "/index.html" : p;
    if (p === "/en" || p === "/en/") fp = "/en/index.html";
    if (p === "/admin" || p === "/admin/") fp = "/admin.html";
    if (p === "/partner" || p === "/partner/") fp = "/partner.html";
    const file = path.join(PUBLIC, path.normalize(fp).replace(/^(\.\.[/\\])+/, ""));
    if (!file.startsWith(PUBLIC) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
      res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
      res.end("Not found");
      return;
    }
    const ext = path.extname(file).toLowerCase();
    const types = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8",
      ".css": "text/css; charset=utf-8", ".svg": "image/svg+xml", ".png": "image/png",
      ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp", ".ico": "image/x-icon",
      ".txt": "text/plain; charset=utf-8", ".json": "application/json; charset=utf-8" };
    res.writeHead(200, { "Content-Type": types[ext] || "application/octet-stream" });
    res.end(fs.readFileSync(file));
  } catch (e) {
    try { json(res, 500, { ok: false, error: "internal" }); } catch (_) {}
    console.error(new Date().toISOString(), "[server]", req.method, p, e.stack || e);
  }
});

server.listen(PORT, "0.0.0.0", () => {
  console.log(new Date().toISOString(), "[server] ExpatHub on http://0.0.0.0:" + PORT,
    "| admin API:", ADMIN_TOKEN ? "on" : "OFF (ADMIN_TOKEN пуст)",
    "| initData:", BOT_TOKEN ? "on" : "OFF (BOT_TOKEN пуст)");
});
