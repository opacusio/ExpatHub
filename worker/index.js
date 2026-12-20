// ExpatHub Mini App — Cloudflare Worker (статика из public/ + API на KV)
// Хранение заявок: env.ORDERS (KV), ключ "u:<uid>" — список заявок пользователя.
// Без uid GET отдаёт пустой список: чужие заявки не раскрываются.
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

const json = (obj, status = 200) =>
  new Response(JSON.stringify(obj), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
  });

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname === "/api/services") {
      const lang = url.searchParams.get("lang") === "en" ? "en" : "ru";
      const out = SERVICES.map((s) =>
        lang === "en" && s.en ? { ...s, title: s.en.title, price: s.en.price, note: s.en.note } : s
      ).map(({ en, ...rest }) => rest);
      return json(out);
    }

    if (url.pathname === "/api/orders" && request.method === "GET") {
      // Публичный апп: без uid не отдаём ничего, чтобы не раскрывать заявки других людей.
      const uid = url.searchParams.get("uid");
      if (!uid) return json([]);
      const raw = await env.ORDERS.get("u:" + uid);
      return json(raw ? JSON.parse(raw) : []);
    }

    if (url.pathname === "/api/orders" && request.method === "POST") {
      let data;
      try { data = await request.json(); } catch { data = null; }
      if (!data || typeof data !== "object") return json({ ok: false, error: "bad_request" }, 400);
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
      const key = "u:" + (order.uid || "anon");
      const list = JSON.parse((await env.ORDERS.get(key)) || "[]");
      list.push(order);
      await env.ORDERS.put(key, JSON.stringify(list));
      return json({ ok: true, order });
    }

    // Статика: /en и /en/ отдают EN-версию, остальное — как есть из public/
    if (url.pathname === "/en" || url.pathname === "/en/") {
      return env.ASSETS.fetch(new Request(new URL("/en/index.html", url), request));
    }
    return env.ASSETS.fetch(request);
  },
};
