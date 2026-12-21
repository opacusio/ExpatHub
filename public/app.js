/* ExpatHub Mini App — клиентская логика (i18n, услуги, заявки, счёт, подтверждение) */
const I18N = window.I18N;
const LANGS = ["ru", "en", "vi", "zh", "ko"];

const TG = window.Telegram && window.Telegram.WebApp;
const INIT_DATA = TG && TG.initData ? TG.initData : "";
const START_PARAM = (TG && TG.initDataUnsafe && TG.initDataUnsafe.start_param) || "";
const TG_USER = (TG && TG.initDataUnsafe && TG.initDataUnsafe.user) || null;

const escAttr = (s) => String(s || "").replace(/[&"]/g, (c) => ({ "&": "&amp;", '"': "&quot;" }[c]));
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

// ---------- язык ----------
function detectLang() {
  try { const s = localStorage.getItem("eh_lang"); if (s && I18N[s]) return s; } catch (e) {}
  const tl = String((TG_USER && TG_USER.language_code) || (navigator.language || "")).toLowerCase();
  if (tl.startsWith("ru") || tl.startsWith("uk") || tl.startsWith("be")) return "ru";
  if (tl.startsWith("vi")) return "vi";
  if (tl.startsWith("zh")) return "zh";
  if (tl.startsWith("ko")) return "ko";
  if (tl.startsWith("en")) return "en";
  return tl ? "en" : "ru"; // в браузере без данных — русский (основная аудитория)
}
let LANG = detectLang();
let D = I18N[LANG];
const t = (k) => (D && D[k] != null ? D[k] : (I18N.ru[k] != null ? I18N.ru[k] : k));

function applyStatic() {
  document.querySelectorAll("[data-i18n]").forEach((el) => {
    const v = t(el.dataset.i18n);
    if (typeof v === "string") el.innerHTML = v;
  });
  document.documentElement.lang = LANG;
}

async function loadServices() {
  try {
    const r = await fetch("/api/services?lang=" + LANG);
    if (r.ok) {
      const j = await r.json();
      if (Array.isArray(j) && j.length) SERVICES = j;
    }
  } catch (e) {}
  renderServices();
}

// ---------- данные услуг ----------
const SERVICES_FALLBACK = [];
let SERVICES = SERVICES_FALLBACK;
const CHIPS_FALLBACK = {
  visa: ["🛂"], visarun: ["🚌"], translate: ["📄"], lawyer: ["⚖️"],
  tours: ["🏝️"], exchange: ["💱"], housing: ["🏠"], help: ["🆘"],
};
const IMG = { visa: "/img/visa.jpg", visarun: "/img/visarun.jpg", translate: "/img/translate.jpg",
  lawyer: "/img/lawyer.jpg", tours: "/img/tours.jpg", exchange: "/img/exchange.jpg",
  housing: "/img/housing.jpg", help: "/img/help.jpg", hero: "/img/hero.jpg" };
const PSHORT = { visa: "$25 / 50", visarun: "$57–114", translate: "от $15", lawyer: "от $40",
  tours: "$30–100", exchange: "курс дня", housing: "по запросу", help: "0 $" };
let currentService = null;

// Telegram WebApp: чёрная шапка, весь экран
try {
  if (TG) { if (TG.ready) TG.ready(); if (TG.expand) TG.expand();
    if (TG.setHeaderColor) TG.setHeaderColor("#000000");
    if (TG.setBackgroundColor) TG.setBackgroundColor("#000000"); }
} catch (e) {}

// uid заявителя: telegram id из Mini App, иначе анонимный id из localStorage
const UID = (function () {
  try {
    if (TG_USER && TG_USER.id) return "tg" + TG_USER.id;
  } catch (e) {}
  try {
    let v = localStorage.getItem("eh_uid");
    if (!v) { v = "an" + Date.now().toString(36) + Math.random().toString(36).slice(2, 8); localStorage.setItem("eh_uid", v); }
    return v;
  } catch (e) { return "an0"; }
})();

function thumbHTML(s, cls) {
  const src = IMG[s.id] || "";
  return '<div class="' + (cls || "thumb") + '"><span>' + s.icon + '</span>' +
    (src ? '<img src="' + src + '" loading="lazy" onerror="this.remove()">' : "") + '</div>';
}

function renderServices() {
  const g = document.getElementById("services-grid");
  g.innerHTML = SERVICES.map((s) => {
    const price = PSHORT[s.id] || s.price;
    const sub = (D && D.psub && D.psub[s.id]) || "подробнее";
    return '<div class="svc" data-id="' + s.id + '">' +
      thumbHTML(s) +
      '<div class="svc-mid"><b>' + esc(s.title) + '</b><span>' + esc(s.note) + '</span></div>' +
      '<div class="svc-right"><b>' + esc(price) + '</b><small>' + esc(sub) + '</small></div>' +
      '<span class="svc-chev">›</span></div>';
  }).join("");
  g.querySelectorAll(".svc").forEach((el) => {
    el.onclick = () => {
      const s = SERVICES.find((x) => x.id === el.dataset.id);
      if (s) openService(s);
    };
  });
}

document.getElementById("hero-card").onclick = () => {
  const s = SERVICES.find((x) => x.id === "visarun");
  if (s) openService(s);
};

/* ---------- детали услуги (sheet) ---------- */
function openService(s) {
  currentService = s;
  const chipsAll = (D && D.chips && D.chips[s.id]) || CHIPS_FALLBACK[s.id] || [s.icon];
  const chips = chipsAll.length > 1 ? chipsAll : [s.icon, s.note];
  const icon = chips[0] || s.icon;
  const amen = chips.slice(1).map((c) =>
    '<div class="amenrow"><span class="ai">' + icon + '</span><span>' + esc(c) + '</span><span class="ck">✓</span></div>'
  ).join("");
  const price = PSHORT[s.id] || s.price;
  document.getElementById("modal-body").innerHTML =
    '<div class="d-photo"><img src="' + (IMG[s.id] || "") + '" onerror="this.remove()"></div>' +
    '<h2 class="d-title">' + esc(s.title) + '</h2>' +
    '<p class="d-sub">' + esc(s.note) + '</p>' +
    '<div class="pricerows">' +
      '<div class="prow"><span>' + t("svc_partner") + '</span><b>' + esc(price) + '</b></div>' +
      '<div class="prow"><span>' + t("svc_platform") + '</span><b>' + t("svc_incl") + '</b></div>' +
      '<div class="prow"><span>' + t("svc_prepay") + '</span><b>' + t("svc_prepay_no") + '</b></div>' +
      '<div class="prow total"><span>' + t("svc_total") + '</span><b>' + t("svc_total_val") + '</b></div>' +
    '</div>' +
    '<div class="sec">' + t("sec_included") + '</div>' +
    '<div class="pricerows" style="margin-top:0">' + amen + '</div>' +
    '<button class="btn" id="to-checkout" type="button">' + t("btn_order") + '</button>' +
    '<button class="btn dark" onclick="closeModal()" type="button">' + t("btn_close") + '</button>';
  document.getElementById("to-checkout").onclick = () => openCheckout(s);
  document.getElementById("modal-bg").classList.add("on");
  document.querySelector(".sheet").scrollTop = 0;
}

/* ---------- checkout: форма заявки ---------- */
function openCheckout(s) {
  const price = PSHORT[s.id] || s.price;
  document.getElementById("modal-body").innerHTML =
    '<div class="sec" style="margin-top:10px">' + t("co_title") + '</div>' +
    '<div class="ckcard">' + thumbHTML(s) +
      '<div style="flex:1;min-width:0"><b>' + esc(s.title) + '</b><small>' + esc(price) + ' · ' + t("co_free") + '</small></div>' +
      '<span class="svc-chev">›</span>' +
    '</div>' +
    '<div id="exec"></div>' +
    '<div class="sec">' + t("co_data") + '</div>' +
    '<form id="order-form" novalidate>' +
      '<input class="inp" name="name" placeholder="' + escAttr(t("co_name")) + '" autocomplete="name" value="' + escAttr(TG_USER && TG_USER.first_name) + '" required>' +
      '<input class="inp" name="contact" placeholder="' + escAttr(t("co_contact")) + '" autocomplete="tel" value="' + (TG_USER && TG_USER.username ? "@" + escAttr(TG_USER.username) : "") + '" required>' +
      '<input class="inp" name="date" type="date" aria-label="date">' +
      '<textarea class="inp" name="comment" rows="2" placeholder="' + escAttr(t("co_comment")) + '"></textarea>' +
      '<div class="pricerows">' +
        '<div class="prow"><span>' + t("co_row") + '</span><b>' + t("co_free") + '</b></div>' +
        '<div class="prow total"><span>' + t("co_pay_now") + '</span><b>' + t("co_zero") + '</b></div>' +
      '</div>' +
      '<div class="msg">' + t("co_msg") + '</div>' +
      '<button class="btn" type="submit" id="send-btn">' + t("co_send") + '</button>' +
      '<div class="backrow"><button type="button" id="back-detail">' + t("co_back") + '</button></div>' +
    '</form>';
  document.getElementById("back-detail").onclick = () => openService(s);
  document.getElementById("order-form").onsubmit = submitOrder;
  window._chosenPartner = "";
  renderExec(s);
  document.querySelector(".sheet").scrollTop = 0;
}

/* ---------- выбор исполнителя: каталог партнёров по услуге ---------- */
async function renderExec(s) {
  const box = document.getElementById("exec");
  if (!box) return;
  let list = [];
  try {
    const r = await fetch("/api/partners/public?service=" + encodeURIComponent(s.id));
    if (r.ok) list = await r.json();
  } catch (e) {}
  if (!box.isConnected) return;
  if (!Array.isArray(list) || !list.length) { box.innerHTML = ""; window._chosenPartner = ""; return; }
  // партнёр из ссылки клиента — первым и предвыбранным
  const myCode = ((START_PARAM || "").match(/ref_([A-Za-z0-9]{3,12})/) || [])[1] || "";
  const i0 = list.findIndex((x) => String(x.code).toUpperCase() === myCode.toUpperCase());
  if (i0 > 0) { const mine = list.splice(i0, 1)[0]; list.unshift(mine); }
  const pre = i0 >= 0 ? list[0].code : "";
  window._chosenPartner = pre;
  box.innerHTML =
    '<div class="sec">' + t("exec_title") + '</div>' +
    '<div class="pgrid">' +
      '<div class="pcard' + (pre ? "" : " on") + '" data-p=""><div class="pr"><b>' + t("exec_auto") + '</b></div>' +
        '<small>' + t("exec_auto_hint") + '</small></div>' +
      list.map((x) => pcardHTML(x, String(x.code) === String(pre))).join("") +
    '</div>';
  box.querySelectorAll(".pcard").forEach((el) => {
    el.onclick = (ev) => {
      if (ev.target.closest(".revs-toggle")) { el.classList.toggle("open"); return; }
      box.querySelectorAll(".pcard").forEach((x) => x.classList.remove("on"));
      el.classList.add("on");
      window._chosenPartner = el.dataset.p || "";
    };
  });
}
function pcardHTML(x, sel) {
  const cnt = x.reviewsCount || 0;
  const revs = (x.reviews || []).map((rv) =>
    '<div class="rev"><b>' + "★".repeat(Math.max(1, Math.min(5, rv.rating || 0))) +
    '<span class="rev-n">' + esc(rv.name || "—") + '</span></b>' +
    (rv.text ? '<p>' + esc(rv.text) + '</p>' : "") + '</div>').join("");
  return '<div class="pcard' + (sel ? " on" : "") + '" data-p="' + escAttr(x.code) + '">' +
    '<div class="pr"><b>' + esc(x.name) + '</b>' +
      (x.rating ? '<span class="pstars">★ ' + x.rating + ' (' + cnt + ')</span>'
                : '<span class="pstars dim">' + t("exec_no_reviews") + '</span>') + '</div>' +
    (x.priceNote ? '<small class="pprice">' + esc(x.priceNote) + '</small>' : "") +
    (x.desc ? '<small>' + esc(x.desc) + '</small>' : "") +
    (x.contact ? '<small class="pct">' + t("exec_contact") + ' ' + esc(x.contact) + '</small>' : "") +
    (cnt ? '<button type="button" class="revs-toggle">' + t("exec_reviews") + ' (' + cnt + ')</button>' +
           '<div class="revs">' + (revs || '<small>' + t("exec_no_reviews") + '</small>') + '</div>' : "") +
  '</div>';
}

async function submitOrder(e) {
  e.preventDefault();
  const f = e.target;
  if (!f.name.value.trim() || !f.contact.value.trim()) {
    f.name.style.borderColor = f.name.value.trim() ? "" : "var(--bad)";
    f.contact.style.borderColor = f.contact.value.trim() ? "" : "var(--bad)";
    return;
  }
  const btn = document.getElementById("send-btn");
  btn.disabled = true; btn.textContent = t("co_sending");
  const data = {
    service: currentService ? currentService.title : "",
    name: f.name.value, contact: f.contact.value,
    date: f.date.value, comment: f.comment.value,
    uid: UID,
    initData: INIT_DATA,
    startParam: START_PARAM,
    partnerCode: window._chosenPartner || ""
  };
  try {
    const r = await fetch("/api/orders", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data) });
    const j = await r.json();
    if (j.ok) { showOk(data.service); renderOrders(); return; }
  } catch (err) {}
  document.getElementById("modal-body").innerHTML =
    '<div class="okwrap"><div class="okbig err">!</div><b>' + t("err_t") + '</b>' +
    '<p>' + t("err_p") + '</p>' +
    '<button class="btn dark" onclick="closeModal()">' + t("btn_close") + '</button></div>';
}
function showOk(svc) {
  document.getElementById("modal-body").innerHTML =
    '<div class="okwrap"><div class="okbig">✓</div><b>' + t("ok_t") + '</b>' +
    '<p>' + esc(svc) + '<br>' + t("ok_p") + '</p>' +
    '<button class="btn" id="close-ok">' + t("ok_btn") + '</button></div>';
  document.getElementById("close-ok").onclick = closeModal;
}
function closeModal() { document.getElementById("modal-bg").classList.remove("on"); }
document.getElementById("modal-bg").onclick = (e) => { if (e.target.id === "modal-bg") closeModal(); };

/* ---------- заявки: список, счёт, подтверждение ---------- */
const ACTIVEForResult = ["invoiced", "in_progress", "new"];

function statusLabel(o) { return t("st_" + o.status) || o.status; }

function fmtVnd(n) { return Math.round(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ".") + " ₫"; }
function fmtInvoiceAmount(inv) {
  if (!inv) return "";
  return inv.currency === "vnd" ? fmtVnd(inv.amount)
    : "$" + (Math.round(inv.amount * 100) / 100).toFixed(2).replace(/\.00$/, "");
}
function fmtUsd(v) { return "$" + (Math.round(v * 100) / 100).toFixed(2).replace(/\.00$/, ""); }

// QR из данных партнёра: ссылка на картинку | "BANK|СЧЁТ|ИМЯ" (VietQR) | любой текст
function qrSrcFor(inv, orderId) {
  const d = String((inv && inv.qrData) || "").trim();
  if (!d) return "";
  if (/^https?:\/\/\S+\.(png|jpe?g|webp|gif)(\?\S*)?$/i.test(d)) return d;
  const m = d.match(/^(?:vietqr:)?([A-Za-z0-9]{3,12})\s*\|\s*([A-Za-z0-9]{4,25})\s*\|\s*(.+)$/);
  if (m) {
    const vnd = inv.currency === "vnd" ? Math.round(inv.amount) : Math.round(inv.amount * 26000);
    return "https://img.vietqr.io/image/" + encodeURIComponent(m[1].toUpperCase()) + "-" + encodeURIComponent(m[2]) +
      "-compact2.png?amount=" + vnd + "&addInfo=" + encodeURIComponent(orderId) +
      "&accountName=" + encodeURIComponent(m[3].trim().slice(0, 40));
  }
  return "https://api.qrserver.com/v1/create-qr-code/?size=260x260&margin=8&data=" + encodeURIComponent(d.slice(0, 300));
}

async function fetchMyOrders() {
  if (INIT_DATA) {
    try {
      const r = await fetch("/api/my/orders", { headers: { "X-Init-Data": INIT_DATA } });
      if (r.ok) return await r.json();
    } catch (e) {}
  }
  try {
    const r = await fetch("/api/orders?uid=" + encodeURIComponent(UID));
    if (r.ok) return await r.json();
  } catch (e) {}
  return [];
}

function orderCard(o) {
  const dtStr = (o.createdAt || "").replace("T", " ").slice(0, 16).replace("Z", "");
  let inner = '<b>' + esc(o.service) + '</b><div class="dt">' + dtStr + '</div>' +
    '<div class="who">' + esc(o.name) + (o.contact ? " · " + esc(o.contact) : "") + '</div>';

  if (o.invoice && o.status !== "cancelled") {
    const inv = o.invoice;
    const methods = (inv.methods && inv.methods.length) ? inv.methods : ["cash", "qr"];
    const mLabel = methods.length === 2 ? t("inv_both") : (methods[0] === "qr" ? t("inv_qr") : t("inv_cash"));
    inner += '<div class="inv">' +
      '<div class="lbl">' + t("inv_from").replace("{s}", esc(o.partner ? o.partner.name : "ExpatHub")) + '</div>' +
      '<div class="inv-amt">' + fmtInvoiceAmount(inv) + '</div>' +
      '<div class="inv-m">' + mLabel + '</div>';
    if (inv.note) inner += '<div class="inv-note">' + esc(inv.note) + '</div>';
    if (methods.includes("qr")) {
      const src = qrSrcFor(inv, o.id);
      if (src) inner += '<div class="inv-qr"><img src="' + escAttr(src) + '" alt="QR" onerror="this.parentNode.remove()">' +
        '<div class="h">' + t("qr_hint") + '</div></div>';
    }
    if (methods.includes("cash") && !inv.note && o.partner && o.partner.paymentInfo)
      inner += '<div class="inv-note">' + esc(o.partner.paymentInfo) + '</div>';
    inner += '</div>';
  } else if (o.amount) {
    inner += '<div class="who" style="color:var(--text)">' + t("sum_label") + ' ' + fmtUsd(o.amount) + '</div>';
  }

  if (o.status === "issue" && o.reason)
    inner += '<div class="reason"><b>' + t("reason_label") + '</b> ' + esc(o.reason) + '</div>';
  if (o.status === "done") inner += '<div class="greenline">' + t("done_ok") + '</div>';
  if (o.status === "done" && !o.reviewed && o.ref)
    inner += '<div class="acts"><button class="btn good" data-review="' + escAttr(o.id) + '">⭐ ' + t("rev_btn") + '</button></div>';
  if (o.status === "paid") inner += '<div class="greenline">' + t("paid_ok") + '</div>';

  if (o.invoice && ACTIVEForResult.includes(o.status)) {
    inner += '<div class="acts">' +
      '<button class="btn good" data-done="' + escAttr(o.id) + '">' + t("act_done") + '</button>' +
      '<button class="btn bad2" data-issue="' + escAttr(o.id) + '">' + t("act_issue") + '</button></div>';
  }

  inner += '<div class="pill s-' + esc(o.status) + '">' + t("status_label") + ' ' + statusLabel(o) + '</div>';
  return '<div class="ord">' + inner + '</div>';
}

async function renderOrders() {
  let list = [];
  try { list = await fetchMyOrders(); } catch (e) {}
  const box = document.getElementById("orders-list");
  if (!list.length) {
    box.innerHTML = '<div class="empty card"><div class="ei">📭</div><b>' + t("ord_empty_t") + '</b>' +
      '<p>' + t("ord_empty_p") + '</p></div>';
    return;
  }
  box.innerHTML = list.slice().reverse().map(orderCard).join("");
  box.querySelectorAll("[data-done]").forEach((b) => { b.onclick = () => confirmDone(b.dataset.done); });
  box.querySelectorAll("[data-issue]").forEach((b) => { b.onclick = () => openIssueForm(b.dataset.issue); });
  box.querySelectorAll("[data-review]").forEach((b) => { b.onclick = () => openReviewForm(b.dataset.review); });
}

/* клиент подтверждает: выполнено */
function confirmDone(orderId) {
  document.getElementById("modal-body").innerHTML =
    '<div class="okwrap"><div class="okbig">✓</div><b>' + t("done_title") + '</b>' +
    '<p>' + t("done_text") + '</p>' +
    '<button class="btn" id="res-yes">' + t("confirm") + '</button>' +
    '<button class="btn dark" id="res-no">' + t("cancel") + '</button></div>';
  document.getElementById("res-yes").onclick = () => sendResult(orderId, "done", "");
  document.getElementById("res-no").onclick = closeModal;
  document.getElementById("modal-bg").classList.add("on");
  document.querySelector(".sheet").scrollTop = 0;
}

/* клиент отмечает: не выполнено + причина */
function openIssueForm(orderId) {
  document.getElementById("modal-body").innerHTML =
    '<div class="sec" style="margin-top:12px">' + t("issue_title") + '</div>' +
    '<textarea class="inp" id="issue-reason" rows="3" placeholder="' + escAttr(t("issue_ph")) + '"></textarea>' +
    '<button class="btn" id="issue-send" type="button">' + t("issue_send") + '</button>' +
    '<button class="btn ghost" id="issue-cancel" type="button">' + t("cancel") + '</button>';
  document.getElementById("issue-cancel").onclick = closeModal;
  document.getElementById("issue-send").onclick = () => {
    const reason = document.getElementById("issue-reason").value.trim();
    if (!reason) { document.getElementById("issue-reason").style.borderColor = "var(--bad)"; return; }
    sendResult(orderId, "issue", reason);
  };
  document.getElementById("modal-bg").classList.add("on");
  document.querySelector(".sheet").scrollTop = 0;
}

async function sendResult(orderId, result, reason) {
  const btn = document.getElementById(result === "done" ? "res-yes" : "issue-send");
  if (btn) { btn.disabled = true; }
  try {
    const r = await fetch("/api/orders/result", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ orderId, result, reason, initData: INIT_DATA, uid: UID }),
    });
    const j = await r.json();
    if (j.ok) {
      document.getElementById("modal-body").innerHTML =
        '<div class="okwrap"><div class="okbig">✓</div><b>' + (result === "done" ? t("ok_done") : t("ok_issue")) + '</b>' +
        '<button class="btn" id="close-res">' + t("ok_btn") + '</button></div>';
      document.getElementById("close-res").onclick = closeModal;
      renderOrders();
      return;
    }
    document.getElementById("modal-body").innerHTML =
      '<div class="okwrap"><div class="okbig err">!</div><b>' + esc(j.error || t("err_t")) + '</b>' +
      '<button class="btn dark" onclick="closeModal()">' + t("btn_close") + '</button></div>';
    return;
  } catch (e) {}
  document.getElementById("modal-body").innerHTML =
    '<div class="okwrap"><div class="okbig err">!</div><b>' + t("err_t") + '</b><p>' + t("err_p") + '</p>' +
    '<button class="btn dark" onclick="closeModal()">' + t("btn_close") + '</button></div>';
}

/* клиент оставляет отзыв о партнёре (после выполнения) */
function openReviewForm(orderId) {
  let stars = 0;
  document.getElementById("modal-body").innerHTML =
    '<div class="sec" style="margin-top:12px">' + t("rev_title") + '</div>' +
    '<div class="starrow" id="starrow">' +
      [1, 2, 3, 4, 5].map((v) => '<button type="button" class="star" data-v="' + v + '">★</button>').join("") +
    '</div>' +
    '<textarea class="inp" id="rev-text" rows="3" placeholder="' + escAttr(t("rev_ph")) + '"></textarea>' +
    '<button class="btn" id="rev-send" type="button">' + t("rev_send") + '</button>' +
    '<button class="btn ghost" id="rev-cancel" type="button">' + t("cancel") + '</button>';
  const paint = () => document.querySelectorAll("#starrow .star").forEach((b) =>
    b.classList.toggle("on", Number(b.dataset.v) <= stars));
  document.querySelectorAll("#starrow .star").forEach((b) => { b.onclick = () => { stars = Number(b.dataset.v); paint(); }; });
  document.getElementById("rev-cancel").onclick = closeModal;
  document.getElementById("rev-send").onclick = async () => {
    if (!stars) { document.getElementById("starrow").style.borderColor = "var(--bad)"; return; }
    await sendReview(orderId, stars, document.getElementById("rev-text").value.trim());
  };
  document.getElementById("modal-bg").classList.add("on");
  document.querySelector(".sheet").scrollTop = 0;
}

async function sendReview(orderId, rating, text) {
  const btn = document.getElementById("rev-send");
  if (btn) btn.disabled = true;
  try {
    const r = await fetch("/api/reviews", { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ orderId, rating, text, initData: INIT_DATA, uid: UID }) });
    const j = await r.json();
    if (j.ok) {
      document.getElementById("modal-body").innerHTML =
        '<div class="okwrap"><div class="okbig">✓</div><b>' + t("rev_ok") + '</b>' +
        '<button class="btn" id="close-rev">' + t("ok_btn") + '</button></div>';
      document.getElementById("close-rev").onclick = closeModal;
      renderOrders();
      return;
    }
    document.getElementById("modal-body").innerHTML =
      '<div class="okwrap"><div class="okbig err">!</div><b>' + esc(j.error || t("err_t")) + '</b>' +
      '<button class="btn dark" onclick="closeModal()">' + t("btn_close") + '</button></div>';
    return;
  } catch (e) {}
  document.getElementById("modal-body").innerHTML =
    '<div class="okwrap"><div class="okbig err">!</div><b>' + t("err_t") + '</b><p>' + t("err_p") + '</p>' +
    '<button class="btn dark" onclick="closeModal()">' + t("btn_close") + '</button></div>';
}

// вкладки
document.querySelectorAll("nav button").forEach((b) => {
  b.onclick = () => {
    document.querySelectorAll("nav button").forEach((x) => x.classList.remove("on"));
    document.querySelectorAll("section").forEach((x) => x.classList.remove("on"));
    b.classList.add("on");
    document.getElementById(b.dataset.tab).classList.add("on");
    window.scrollTo({ top: 0 });
    if (b.dataset.tab === "tab-orders") renderOrders();
  };
});

// виза-калькулятор
function calcVisa(v) {
  const d = new Date(v);
  const now = new Date();
  const days = Math.ceil((d - now) / 86400000);
  const res = document.getElementById("visa-result");
  const bar = document.getElementById("visa-bar");
  const msg = document.getElementById("visa-msg");
  const num = document.getElementById("visa-days");
  const word = document.getElementById("visa-word");
  const hint = document.getElementById("visa-hint");
  if (!v || isNaN(days)) return;
  try { localStorage.setItem("eh_visa_date", v); } catch (e) {}
  hint.style.display = "none";
  res.classList.add("on");
  num.textContent = days > 0 ? days : 0;
  word.textContent = days > 0 ? t("visa_word") : t("visa_word_exp");
  bar.style.width = Math.max(2, Math.min(100, (days / 90) * 100)) + "%";
  if (days > 14) {
    bar.className = ""; msg.className = "msg";
    msg.textContent = t("visa_msg_ok");
  } else if (days > 0) {
    bar.className = "warn"; msg.className = "msg warn";
    msg.textContent = t("visa_msg_soon");
  } else {
    bar.className = "bad"; msg.className = "msg bad";
    num.textContent = "0"; word.textContent = t("visa_word_exp");
    msg.textContent = t("visa_msg_over");
  }
}
document.getElementById("visa-date").onchange = (e) => calcVisa(e.target.value);
document.getElementById("visa-btn").onclick = () => calcVisa(document.getElementById("visa-date").value);
try {
  const saved = localStorage.getItem("eh_visa_date");
  if (saved) { document.getElementById("visa-date").value = saved; calcVisa(saved); }
} catch (e) {}

// ---------- переключатель языка ----------
const langSel = document.getElementById("lang-sel");
langSel.value = LANG;
langSel.onchange = async () => {
  LANG = langSel.value; D = I18N[LANG];
  try { localStorage.setItem("eh_lang", LANG); } catch (e) {}
  applyStatic();
  await loadServices();
  const saved = localStorage.getItem("eh_visa_date");
  if (saved && document.getElementById("visa-result").classList.contains("on")) calcVisa(saved);
  renderOrders();
};

// старт
applyStatic();
loadServices();
renderOrders();
