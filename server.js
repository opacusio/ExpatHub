// Экспат Хаб — прототип Telegram Mini App (демо-каталог услуг)
// Node http server без внешних зависимостей: статика + /api/orders.
const http = require("http");
const fs = require("fs");
const path = require("path");

const PORT = process.env.PORT || 3000;
const PUBLIC = path.join(__dirname, "public");
// В облаке (ZCode Sites) записи идут в $DATA_DIR, локально — в orders.json рядом с server.js
const DATA_DIR = process.env.DATA_DIR || "";
if (DATA_DIR) { try { fs.mkdirSync(DATA_DIR, { recursive: true }); } catch {} }
const ORDERS_FILE = DATA_DIR ? path.join(DATA_DIR, "orders.json") : path.join(__dirname, "orders.json");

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

function readOrders() {
  try { return JSON.parse(fs.readFileSync(ORDERS_FILE, "utf8")); } catch { return []; }
}
function writeOrders(list) { fs.writeFileSync(ORDERS_FILE, JSON.stringify(list, null, 2)); }

const server = http.createServer((req, res) => {
  const url = new URL(req.url, "http://localhost");
  if (url.pathname === "/api/services") {
    const lang = url.searchParams.get("lang") === "en" ? "en" : "ru";
    const out = SERVICES.map((s) =>
      lang === "en" && s.en ? { ...s, title: s.en.title, price: s.en.price, note: s.en.note } : s
    ).map(({ en, ...rest }) => rest);
    res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
    res.end(JSON.stringify(out));
    return;
  }
  if (url.pathname === "/api/orders" && req.method === "GET") {
    // Публичный апп: без uid не отдаём ничего, чтобы не раскрывать заявки других людей.
    const uid = url.searchParams.get("uid");
    const list = readOrders();
    res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
    res.end(JSON.stringify(uid ? list.filter((o) => o.uid === uid) : []));
    return;
  }
  if (url.pathname === "/api/orders" && req.method === "POST") {
    let body = "";
    req.on("data", (c) => { body += c; if (body.length > 1e6) req.destroy(); });
    req.on("end", () => {
      try {
        const data = JSON.parse(body || "{}");
        const order = {
          id: Date.now(),
          service: String(data.service || "").slice(0, 60),
          name: String(data.name || "").slice(0, 60),
          contact: String(data.contact || "").slice(0, 80),
          date: String(data.date || "").slice(0, 20),
          comment: String(data.comment || "").slice(0, 300),
          uid: String(data.uid || "").slice(0, 40),
          createdAt: new Date().toISOString(),
          status: "новая",
        };
        const list = readOrders();
        list.push(order);
        writeOrders(list);
        res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
        res.end(JSON.stringify({ ok: true, order }));
      } catch (e) {
        res.writeHead(400, { "Content-Type": "application/json; charset=utf-8" });
        res.end(JSON.stringify({ ok: false, error: "bad_request" }));
      }
    });
    return;
  }
  // статика (/en и /en/ отдают EN-версию прототипа)
  let p = url.pathname === "/" ? "/index.html" : url.pathname;
  if (url.pathname === "/en" || url.pathname === "/en/") p = "/en/index.html";
  const file = path.join(PUBLIC, path.normalize(p).replace(/^(\.\.[/\\])+/, ""));
  if (!file.startsWith(PUBLIC) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
    res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("Not found");
    return;
  }
  const ext = path.extname(file).toLowerCase();
  const types = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".svg": "image/svg+xml", ".png": "image/png" };
  res.writeHead(200, { "Content-Type": types[ext] || "application/octet-stream" });
  res.end(fs.readFileSync(file));
});

server.listen(PORT, "0.0.0.0", () => console.log("Expat Hub demo on http://0.0.0.0:" + PORT));
