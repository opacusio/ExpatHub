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
    en: { title: "Visas & e-visa", price: "from $5–15 service fee", note: "E-visa: $25 (single) / $50 (multiple) fee, 90 days. Document check and submission for you." },
    vi: { title: "Thị thực & e-visa", price: "phí dịch vụ từ $5–15", note: "E-visa: phí $25 (một lần) / $50 (nhiều lần), 90 ngày. Kiểm tra hồ sơ và nộp hộ bạn." },
    zh: { title: "签证与电子签", price: "服务费 $5–15 起", note: "电子签：$25（单次）/ $50（多次），90 天。代您审核材料并递交。" },
    ko: { title: "비자 및 전자비자", price: "서비스 수수료 $5–15부터", note: "전자비자: 수수료 $25(단수) / $50(복수), 90일. 서류 확인 및 대신 접수." } },
  { id: "visarun", icon: "🚌", title: "Визараны", price: "$57–114", note: "Лаос или Камбоджа, ночной слипбас, выезд вечером — возврат на следующий день. Транспорт и сборы включены.",
    en: { title: "Visa runs", price: "$57–114", note: "Laos or Cambodia, night sleeper bus, evening departure — back next day. Transport and fees included." },
    vi: { title: "Visa run (borders)", price: "$57–114", note: "Lào hoặc Campuchia, xe giường nằm đêm, đi chiều tối — về ngày hôm sau. Đã gồm xe và phí." },
    zh: { title: "出境续签 (Visa run)", price: "$57–114", note: "老挝或柬埔寨，夜间卧铺大巴，傍晚出发次日返回。含车费与口岸费用。" },
    ko: { title: "비자런", price: "$57–114", note: "라오스 또는 캄보디아, 야간 슬리퍼버스, 저녁 출발 — 다음 날 복귀. 교통비와 수수료 포함." } },
  { id: "translate", icon: "📄", title: "Переводы документов", price: "от $15", note: "Паспорта, свидетельства, договоры аренды. Нотариальное заверение через партнёров.",
    en: { title: "Document translation", price: "from $15", note: "Passports, certificates, rental contracts. Notarized certification via partners." },
    vi: { title: "Dịch tài liệu", price: "từ $15", note: "Hộ chiếu, giấy tờ, hợp đồng thuê nhà. Công chứng qua đối tác." },
    zh: { title: "文件翻译", price: "$15 起", note: "护照、证明、租房合同。合作伙伴提供公证认证。" },
    ko: { title: "문서 번역", price: "$15부터", note: "여권, 증명서, 임대 계약. 파트너를 통해 공증." } },
  { id: "lawyer", icon: "⚖️", title: "Юристы и консультации", price: "от $40", note: "Аренда, трудовые и миграционные вопросы, бизнес. Лицензированные специалисты.",
    en: { title: "Lawyers & consulting", price: "from $40", note: "Rent, labor and migration issues, business. Licensed specialists." },
    vi: { title: "Luật sư & tư vấn", price: "từ $40", note: "Thuê nhà, lao động, cư trú, kinh doanh. Luật sư có chứng chỉ." },
    zh: { title: "律师与咨询", price: "$40 起", note: "租房、劳务与移民问题、经商。持证专业人士。" },
    ko: { title: "변호사·법률 상담", price: "$40부터", note: "임대, 노동·이민 문제, 사업. 면허 전문가." } },
  { id: "tours", icon: "🏝️", title: "Экскурсии", price: "$30–100", note: "Обзорная $30, южные острова $40, Далат и дальние маршруты. Русскоязычные гиды.",
    en: { title: "Tours & excursions", price: "$30–100", note: "City tour $30, south islands $40, Dalat and far routes. Russian-speaking guides." },
    vi: { title: "Tour tham quan", price: "$30–100", note: "Tour thành phố $30, đảo phía nam $40, Đà Lạt và tuyến xa. Hướng dẫn viên tiếng Nga." },
    zh: { title: "观光游览", price: "$30–100", note: "市区游 $30，南部岛屿 $40，大叻及远程线路。俄语导游。" },
    ko: { title: "투어·관광", price: "$30–100", note: "시내 투어 $30, 남부 섬 $40, 달랏 및 장거리 노선. 러시아어 가이드." } },
  { id: "exchange", icon: "💱", title: "Обмен валют", price: "курс дня", note: "Только лицензированные пункты и банки. Сравнение курсов, заявка на обмен у партнёра.",
    en: { title: "Currency exchange", price: "daily rate", note: "Licensed exchange offices and banks only. Rate comparison, exchange request via partner." },
    vi: { title: "Đổi tiền", price: "tỷ giá trong ngày", note: "Chỉ điểm và ngân hàng có giấy phép. So sánh tỷ giá, gửi yêu cầu qua đối tác." },
    zh: { title: "货币兑换", price: "当日汇率", note: "仅限持牌兑换点与银行。汇率对比，向合作方提交兑换申请。" },
    ko: { title: "환전", price: "당일 환율", note: "면허 환전소·은행만. 환율 비교, 파트너를 통해 신청." } },
  { id: "housing", icon: "🏠", title: "Жильё и транспорт", price: "по запросу", note: "Аренда на месяц, байки, трансфер из Камрани. Проверенные объекты и владельцы.",
    en: { title: "Housing & transport", price: "on request", note: "Monthly rent, bikes, Cam Ranh airport transfer. Verified places and owners." },
    vi: { title: "Nhà ở & phương tiện", price: "theo yêu cầu", note: "Thuê theo tháng, xe máy, đón sân bay Cam Ranh. Nhà và chủ nhà đã xác minh." },
    zh: { title: "住宿与交通", price: "按需询价", note: "月租、摩托车、金兰机场接送。房源与房东已核实。" },
    ko: { title: "숙소·교통", price: "문의", note: "월세, 오토바이, 깜란 공항 픽업. 검증된 숙소와 호스트." } },
  { id: "help", icon: "🆘", title: "Помощь 24/7", price: "бесплатно", note: "Запись к врачу, переводчик на приёме, потеря документов, сопровождение.",
    en: { title: "Help 24/7", price: "free", note: "Doctor appointment, interpreter at appointments, lost documents, assistance." },
    vi: { title: "Hỗ trợ 24/7", price: "miễn phí", note: "Đặt lịch khám, phiên dịch khi đi khám, mất giấy tờ, hỗ trợ tận nơi." },
    zh: { title: "全天候协助", price: "免费", note: "预约医生、陪同翻译、证件遗失、全程协助。" },
    ko: { title: "24시간 도움", price: "무료", note: "병원 예약, 진료 통역, 분실 서류, 동행 지원." } },
];

// ---------- утилиты ----------
const VN_OFFSET = 7 * 3600 * 1000;
const vnNow = () => new Date(Date.now() + VN_OFFSET).toISOString().replace("Z", "");
const vnMonth = () => new Date(Date.now() + VN_OFFSET).toISOString().slice(0, 7);
const money2 = (v) => Math.round(v * 100) / 100;
const moneyStr = (v) => "$" + (Math.round(v * 100) / 100).toFixed(2).replace(/\.00$/, "");
function parseInvoiceAmount(s) {
  const v = parseFloat(String(s ?? "").replace(/\s/g, "").replace(",", "."));
  return isFinite(v) && v > 0 && v < 1e10 ? money2(v) : null;
}
function invoiceAmountStr(inv) {
  if (!inv) return "";
  const v = Math.round(inv.amount * 100) / 100;
  return inv.currency === "vnd" ? Math.round(v).toLocaleString("ru-RU") + " ₫" : "$" + v.toFixed(2).replace(/\.00$/, "");
}
function amountUsdOf(inv) {
  return inv.currency === "vnd" ? money2(inv.amount / VND_PER_USD) : money2(inv.amount);
}
function parseAmount(s) {
  const v = parseFloat(String(s ?? "").replace("$", "").replace(",", "."));
  return isFinite(v) && v > 0 ? money2(v) : null;
}
function clampStr(v, n) { return String(v ?? "").slice(0, n); }

// ---------- статусы заявок ----------
// Поток: new -> invoiced (счёт партнёра: наличные/QR) -> done (клиент подтвердил) ->
//        комиссия партнёра начислена; issue = клиент отметил «не выполнено» с причиной.
const STATUSES = { new: "новая", invoiced: "счёт выставлен", in_progress: "в работе", done: "выполнена",
  issue: "не выполнена", paid: "оплачена", cancelled: "отменена" };
const PAY_METHODS = { stars: "Telegram Stars", usdt: "USDT (крипто)", cash: "наличные", card: "перевод/карта" };
const INVOICE_METHODS = { cash: "наличные", qr: "QR-код" };
const CURRENCIES = { usd: "$", vnd: "₫" };
const VND_PER_USD = 26000; // фиксированный курс для учёта комиссии (счёт может быть в донгах)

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
// Комиссия партнёра перед ExpatHub: 3–5% (по умолчанию 4%), задаётся админом /partner_rate КОД 3..5
function partnerRate(p) { return p && p.rate != null ? Number(p.rate) : 4; }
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
  // комиссия начисляется на выполненные (done — подтвердил клиент) и оплаченные (paid — отметил админ)
  const mine = orders.filter((o) => o.ref === p.code && (o.status === "done" || o.status === "paid"));
  const accrued = money2(mine.reduce((s, o) => s + (o.commission || 0), 0));
  const settled = money2(p.settled || 0);
  return {
    accrued, settled, owed: money2(accrued - settled),
    paidOrders: mine.length,
    ordersCount: orders.filter((o) => o.ref === p.code).length,
  };
}
const SERVICE_KEYS = ["visa", "visarun", "translate", "lawyer", "tours", "exchange", "housing", "help"];
function parseServiceList(v) {
  if (!Array.isArray(v)) return null;
  return SERVICE_KEYS.filter((k) => v.includes(k)); // пусто = все услуги (совместимость)
}
function partnerRating(p) {
  const rs = (p.reviews || []).filter((r) => r && r.rating >= 1 && r.rating <= 5);
  if (!rs.length) return { rating: null, reviewsCount: 0 };
  return { rating: Math.round(rs.reduce((s, r) => s + r.rating, 0) / rs.length * 10) / 10, reviewsCount: rs.length };
}
function partnerView(p, orders) {
  const r = partnerRating(p);
  return { code: p.code, name: p.name, contact: p.contact || "", rate: partnerRate(p),
    paymentInfo: p.paymentInfo || "", qrData: p.qrData || "", createdAt: p.createdAt || "",
    desc: p.desc || "", priceNote: p.priceNote || "", services: p.services || [],
    rating: r.rating, reviewsCount: r.reviewsCount, reviews: (p.reviews || []).slice(-10).reverse(),
    ...partnerTotals(p, orders) };
}
// публичная карточка партнёра (каталог для выбора исполнителя) — без реквизитов и внутренней кухни
function partnerPublicView(p) {
  const r = partnerRating(p);
  return { code: p.code, name: p.name, contact: p.contact || "",
    desc: p.desc || "", priceNote: p.priceNote || "", services: p.services || [],
    rating: r.rating, reviewsCount: r.reviewsCount,
    reviews: (p.reviews || []).slice(-3).reverse().map((rv) =>
      ({ name: rv.name || "", rating: rv.rating, text: rv.text || "", at: rv.at || "" })) };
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
    ref: o.ref || "", refSource: o.refSource || "", reviewed: !!o.reviewed, chatId: o.chatId ?? null,
    amount: o.amount ?? null, currency: o.currency || "usd",
    invoice: o.invoice || null, result: o.result || "", reason: o.reason || "",
    doneAt: o.doneAt || "", commission: o.commission ?? null,
    createdAt: o.createdAt, updatedAt: o.updatedAt || o.createdAt,
  };
  if (withPayment && o.ref) {
    const p = partners().find((x) => x.code === o.ref);
    if (p) { const r = partnerRating(p);
      base.partner = { name: p.name, rating: r.rating, reviewsCount: r.reviewsCount,
        paymentInfo: p.paymentInfo || "", qrData: p.qrData || "" }; }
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
  // Исполнитель заявки: явный выбор клиента в форме (partnerCode) > ссылка партнёра (start_param)
  // > закреплённый ref клиента. Закреплённый ref не перезаписывается.
  let ref = "", refSource = "auto";
  if (adminOk && data.ref) { ref = normalizeRef(data.ref); refSource = "admin"; }
  else {
    const chosen = normalizeRef(data.partnerCode);
    if (chosen && partners().some((x) => x.code === chosen)) { ref = chosen; refSource = "chosen"; }
    else ref = startRef || "";
  }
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
    refSource,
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
      (p ? `🔗 Партнёр: ${p.name} (${p.code})${order.refSource === "chosen" ? " — выбран клиентом" : ""}\n` : "") +
      (order.comment ? `Комментарий: ${order.comment}\n` : "") +
      `Связь: ${order.contact}\nВремя: ${order.createdAt.slice(0, 16).replace("T", " ")} (Нячанг)`);
  }
  return order;
}

// начисление комиссии партнёра по заявке (вызывается при done/paid)
function accrueCommission(o) {
  const p = o.ref ? partners().find((x) => x.code === o.ref) : null;
  if (p && o.amount) {
    o.commission = money2(o.amount * (partnerRate(p) / 100));
    o.commissionRate = partnerRate(p);
    return p;
  }
  o.commission = 0;
  return null;
}

// проверка, что заявку изменяет её владелец (Telegram-клиент или анонимный uid)
function clientOwnsOrder(o, body) {
  if (body.initData) {
    const v = verifyInitData(body.initData);
    if (v && (o.chatId === v.user.id || o.uid === "tg" + v.user.id)) return v;
  }
  if (body.uid && o.uid && String(o.uid) === String(body.uid) && !String(o.uid).startsWith("tg")) return { anon: true };
  return null;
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
  if ((newStatus === "paid" || newStatus === "done") && !o.amount) return { error: "Сначала укажите сумму заявки." };
  if (newStatus && newStatus !== o.status) { o.status = newStatus; changed = true; }
  if (body.method) { o.method = clampStr(body.method, 10); changed = true; }

  let partnerInfo = null;
  if ((newStatus === "paid" || newStatus === "done") && changed) {
    if (newStatus === "paid") { o.paidAt = vnNow(); if (!o.method) o.method = "cash"; }
    if (newStatus === "done") o.doneAt = vnNow();
    const p = accrueCommission(o);
    if (p) partnerInfo = { code: p.code, name: p.name, rate: partnerRate(p), commission: o.commission };
  }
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
  const paid = list.filter((o) => (o.status === "done" || o.status === "paid") &&
    String(o.paidAt || o.doneAt || "").slice(0, 7) === ym);
  return {
    ok: true,
    orders: list,
    partners: ps,
    clients: clients(),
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
    // ---- услуги (ru/en/vi/zh/ko) ----
    if (p === "/api/services" && req.method === "GET") {
      const q = url.searchParams.get("lang") || "ru";
      const lang = ["ru", "en", "vi", "zh", "ko"].includes(q) ? q : "ru";
      const out = SERVICES.map((s) => {
        const t = lang !== "ru" && s[lang] ? s[lang] : s;
        return { id: s.id, icon: s.icon, title: t.title, price: t.price, note: t.note };
      });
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
        qrData: clampStr(body.qrData, 300),
        services: parseServiceList(body.services) || [],
        desc: clampStr(body.desc, 200),
        priceNote: clampStr(body.priceNote, 200),
        reviews: [],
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
      if (body.qrData !== undefined) p.qrData = clampStr(body.qrData, 300);
      if (body.services !== undefined) p.services = parseServiceList(body.services) || [];
      if (body.desc !== undefined) p.desc = clampStr(body.desc, 200);
      if (body.priceNote !== undefined) p.priceNote = clampStr(body.priceNote, 200);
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

    // ---- админ: восстановление данных из резервной копии (после перезапуска облачного инстанса) ----
    if (p === "/api/admin/restore" && req.method === "POST") {
      if (!adminOk(req)) return json(res, 403, { ok: false, error: "forbidden" });
      let body = {};
      try { body = JSON.parse((await readBody(req)) || "{}"); } catch (_) {}
      const ord = Array.isArray(body.orders) ? body.orders.filter((o) => o && o.id) : null;
      const prs = Array.isArray(body.partners) ? body.partners.filter((x) => x && x.code) : null;
      const cls = (body.clients && typeof body.clients === "object" && !Array.isArray(body.clients)) ? body.clients : null;
      if (ord) saveOrders(ord);
      if (prs) savePartners(prs);
      if (cls) saveClients(cls);
      return json(res, 200, { ok: true, orders: ord ? ord.length : null, partners: prs ? prs.length : null, clients: cls ? Object.keys(cls).length : null });
    }

    // ---- публичный каталог партнёров (выбор исполнителя в форме заявки) ----
    // пустой services у партнёра = оказывает все услуги (совместимость со старыми записями)
    if (p === "/api/partners/public" && req.method === "GET") {
      const svc = clampStr(url.searchParams.get("service"), 20);
      const list = partners()
        .filter((x) => !svc || !Array.isArray(x.services) || !x.services.length || x.services.includes(svc));
      return json(res, 200, list.map(partnerPublicView));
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
          statusRu: STATUSES[o.status] || o.status, name: o.name || "", contact: o.contact || "",
          comment: o.comment || "", amount: o.amount ?? null, currency: o.currency || "usd",
          invoice: o.invoice || null, reason: o.reason || "",
          commission: o.commission ?? null, createdAt: o.createdAt })),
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
      if (body.qrData !== undefined) p.qrData = clampStr(body.qrData, 300);
      if (body.contact !== undefined) p.contact = clampStr(body.contact, 60);
      if (body.desc !== undefined) p.desc = clampStr(body.desc, 200);
      if (body.priceNote !== undefined) p.priceNote = clampStr(body.priceNote, 200);
      savePartners(list);
      return json(res, 200, { ok: true });
    }

    // ---- партнёр выставляет счёт (наличные / QR / оба) ----
    if (p === "/api/partner/invoice" && req.method === "POST") {
      let body = {};
      try { body = JSON.parse((await readBody(req)) || "{}"); } catch (_) {}
      const code = normalizeRef(body.code);
      const plist = partners();
      const p = plist.find((x) => x.code === code);
      if (!p) return json(res, 404, { ok: false, error: "Код не найден." });
      const list = orders();
      const o = list.find((x) => String(x.id) === String(body.orderId || ""));
      if (!o) return json(res, 404, { ok: false, error: "Заявка не найдена." });
      if (o.ref !== code) return json(res, 403, { ok: false, error: "Заявка не привязана к этому партнёру." });
      // issue тоже разрешён: клиент ответил «не выполнено» — партнёр исправил и перевыставляет счёт
      if (!["new", "in_progress", "invoiced", "issue"].includes(o.status))
        return json(res, 400, { ok: false, error: "Счёт нельзя изменить: заявка уже " + (STATUSES[o.status] || o.status) + "." });
      const invAmount = parseInvoiceAmount(body.amount);
      if (invAmount === null) return json(res, 400, { ok: false, error: "Сумма не распознана (только число)." });
      const currency = body.currency === "vnd" ? "vnd" : "usd";
      const methodsRaw = Array.isArray(body.methods) ? body.methods : ["cash", "qr"];
      const methods = ["cash", "qr"].filter((m) => methodsRaw.includes(m));
      if (!methods.length) methods.push("cash", "qr");
      const qrData = clampStr(body.qrData !== undefined && String(body.qrData).trim() !== "" ? body.qrData : (p.qrData || p.paymentInfo), 300);
      o.invoice = {
        amount: invAmount, currency, methods,
        note: clampStr(body.note, 300),
        qrData,
        issuedAt: vnNow(),
      };
      o.currency = currency;
      o.amount = amountUsdOf(o.invoice);       // для комиссии и учёта — в USD
      o.status = "invoiced";
      o.updatedAt = vnNow();
      saveOrders(list);

      const mStr = methods.map((m) => INVOICE_METHODS[m]).join(" или ");
      const comPreview = money2(o.amount * (partnerRate(p) / 100));
      await notifyAdmin(
        "🧾 Счёт по заявке " + o.id + " («" + o.service + "»)\n" +
        "Партнёр: " + p.name + " (" + p.code + ")\n" +
        "Сумма: " + invoiceAmountStr(o.invoice) + (currency === "vnd" ? " (≈ " + moneyStr(o.amount) + ")" : "") + "\n" +
        "Оплата: " + mStr + "\n" +
        "Комиссия при выполнении (" + partnerRate(p) + "%): " + moneyStr(comPreview));
      if (o.chatId) await tgSend(o.chatId,
        "💰 По заявке " + o.id + " (" + o.service + ") выставлен счёт: " + invoiceAmountStr(o.invoice) + "\n" +
        "Оплата: " + mStr + ".\n" +
        "Откройте приложение ExpatHub → «Заявки»: там счёт, QR и кнопка подтверждения.\n\n" +
        "💰 Invoice for order " + o.id + ": " + invoiceAmountStr(o.invoice) + " (" + mStr + "). Open the app → “Orders”.");
      return json(res, 200, { ok: true, order: orderView(o, true), amountUsd: o.amount });
    }

    // ---- клиент отмечает результат: выполнено / не выполнено (с причиной) ----
    if (p === "/api/orders/result" && req.method === "POST") {
      let body = {};
      try { body = JSON.parse((await readBody(req)) || "{}"); } catch (_) {}
      const list = orders();
      const o = list.find((x) => String(x.id) === String(body.orderId || ""));
      if (!o) return json(res, 404, { ok: false, error: "Заявка не найдена." });
      if (!clientOwnsOrder(o, body)) return json(res, 403, { ok: false, error: "Это не ваша заявка." });
      if (!["new", "in_progress", "invoiced"].includes(o.status))
        return json(res, 400, { ok: false, error: "Статус уже: " + (STATUSES[o.status] || o.status) + "." });
      const result = body.result === "done" ? "done" : body.result === "issue" ? "issue" : null;
      if (!result) return json(res, 400, { ok: false, error: "result: done | issue" });
      const reason = clampStr(body.reason, 300).trim();
      if (result === "issue" && !reason) return json(res, 400, { ok: false, error: "Укажите причину." });

      let partner = o.ref ? partners().find((x) => x.code === o.ref) : null;
      if (result === "done") {
        if (o.invoice && !o.amount) o.amount = amountUsdOf(o.invoice);
        o.status = "done";
        o.result = "ok";
        o.doneAt = vnNow();
        const p = accrueCommission(o);
        partner = p || partner;
        await notifyAdmin(
          "✅ Клиент подтвердил: заявка " + o.id + " выполнена и оплачена\n" +
          "Услуга: " + o.service + " · Клиент: " + o.name + (o.username ? " @" + o.username : "") + "\n" +
          (o.invoice ? "Счёт: " + invoiceAmountStr(o.invoice) + (o.currency === "vnd" ? " (≈ " + moneyStr(o.amount) + ")" : "") + "\n" : (o.amount ? "Сумма: " + moneyStr(o.amount) + "\n" : "Сумма не указана — задайте вручную: /paid " + o.id + " СУММА\n")) +
          (p ? "💵 Комиссия " + p.name + " (" + p.code + "): +" + moneyStr(o.commission) + " (" + partnerRate(p) + "%)" : "Партнёра нет — комиссия 0"));
        if (o.chatId && partner) await tgSend(o.chatId,
          "⭐️ Спасибо! Оцените работу «" + partner.name + "»: приложение ExpatHub → Заявки → «Оставить отзыв».");
      } else {
        o.status = "issue";
        o.result = "fail";
        o.reason = reason;
        o.updatedAt = vnNow();
        saveOrders(list);
        await notifyAdmin(
          "⚠️ Клиент отметил: заявка " + o.id + " НЕ выполнена\n" +
          "Услуга: " + o.service + " · Клиент: " + o.name + (o.username ? " @" + o.username : "") + "\n" +
          (partner ? "Партнёр: " + partner.name + " (" + partner.code + ")\n" : "") +
          "❗️ Причина: " + reason);
      }
      if (result === "done") { o.updatedAt = vnNow(); saveOrders(list); }
      return json(res, 200, { ok: true, order: orderView(o, true) });
    }

    // ---- отзыв клиента о партнёре: только по выполненной заявке, один на заявку ----
    if (p === "/api/reviews" && req.method === "POST") {
      let body = {};
      try { body = JSON.parse((await readBody(req)) || "{}"); } catch (_) {}
      const list = orders();
      const o = list.find((x) => String(x.id) === String(body.orderId || ""));
      if (!o) return json(res, 404, { ok: false, error: "Заявка не найдена." });
      if (!clientOwnsOrder(o, body)) return json(res, 403, { ok: false, error: "Это не ваша заявка." });
      if (o.status !== "done") return json(res, 400, { ok: false, error: "Отзыв — только по выполненной заявке." });
      const rating = Math.round(Number(body.rating));
      if (!(rating >= 1 && rating <= 5)) return json(res, 400, { ok: false, error: "Оценка: 1–5 звёзд." });
      const plist = partners();
      const p = plist.find((x) => x.code === normalizeRef(o.ref));
      if (!p) return json(res, 404, { ok: false, error: "У этой заявки нет партнёра." });
      p.reviews = p.reviews || [];
      if (p.reviews.some((r) => String(r.orderId) === String(o.id)))
        return json(res, 400, { ok: false, error: "Отзыв по этой заявке уже оставлен." });
      const v = verifyInitData(body.initData);
      const who = v && v.user && v.user.first_name ? v.user.first_name : (o.name || "");
      p.reviews.push({ orderId: o.id, tgId: v && v.user ? v.user.id : null,
        name: clampStr(who, 40), rating, text: clampStr(body.text, 300), at: vnNow() });
      savePartners(plist);
      o.reviewed = true; o.updatedAt = vnNow();
      saveOrders(list);
      await notifyAdmin("⭐️ Отзыв о партнёре " + p.name + " (" + p.code + "): " + rating + "/5" +
        " · заявка " + o.id + (String(body.text || "").trim() ? "\n" + clampStr(body.text, 200) : ""));
      if (o.chatId) await tgSend(o.chatId, "Спасибо! Отзыв опубликован — партнёр его видит.");
      return json(res, 200, { ok: true, ...partnerRating(p) });
    }

    // ---- админ: удалить отзыв ----
    if (p === "/api/admin/reviews/delete" && req.method === "POST") {
      if (!adminOk(req)) return json(res, 403, { ok: false, error: "forbidden" });
      let body = {};
      try { body = JSON.parse((await readBody(req)) || "{}"); } catch (_) {}
      const plist = partners();
      const p = plist.find((x) => x.code === String(body.code || "").toUpperCase());
      if (!p) return json(res, 404, { ok: false, error: "Партнёр не найден." });
      const before = (p.reviews || []).length;
      p.reviews = (p.reviews || []).filter((r) => String(r.orderId) !== String(body.orderId || ""));
      savePartners(plist);
      const list = orders();
      const o = list.find((x) => String(x.id) === String(body.orderId || ""));
      if (o && before !== p.reviews.length) { o.reviewed = false; o.updatedAt = vnNow(); saveOrders(list); }
      return json(res, 200, { ok: true, removed: before - p.reviews.length, ...partnerRating(p) });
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
