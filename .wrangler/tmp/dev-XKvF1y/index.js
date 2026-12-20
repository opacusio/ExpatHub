var __defProp = Object.defineProperty;
var __name = (target, value) => __defProp(target, "name", { value, configurable: true });

// worker/index.js
var SERVICES = [
  {
    id: "visa",
    icon: "\u{1F6C2}",
    title: "\u0412\u0438\u0437\u044B \u0438 e-visa",
    price: "\u043E\u0442 $5\u201315 \u0441\u0435\u0440\u0432\u0438\u0441\u043D\u044B\u0439 \u0441\u0431\u043E\u0440",
    note: "E-visa: \u0441\u0431\u043E\u0440 $25 (\u043E\u0434\u043D\u043E\u043A\u0440\u0430\u0442\u043D\u0430\u044F) / $50 (\u043C\u043D\u043E\u0433\u043E\u043A\u0440\u0430\u0442\u043D\u0430\u044F), 90 \u0434\u043D\u0435\u0439. \u041F\u0440\u043E\u0432\u0435\u0440\u043A\u0430 \u0434\u043E\u043A\u0443\u043C\u0435\u043D\u0442\u043E\u0432 \u0438 \u043F\u043E\u0434\u0430\u0447\u0430.",
    en: { title: "Visas & e-visa", price: "from $5\u201315 service fee", note: "E-visa: $25 (single) / $50 (multiple) fee, 90 days. Document check and submission for you." }
  },
  {
    id: "visarun",
    icon: "\u{1F68C}",
    title: "\u0412\u0438\u0437\u0430\u0440\u0430\u043D\u044B",
    price: "$57\u2013114",
    note: "\u041B\u0430\u043E\u0441 \u0438\u043B\u0438 \u041A\u0430\u043C\u0431\u043E\u0434\u0436\u0430, \u043D\u043E\u0447\u043D\u043E\u0439 \u0441\u043B\u0438\u043F\u0431\u0430\u0441, \u0432\u044B\u0435\u0437\u0434 \u0432\u0435\u0447\u0435\u0440\u043E\u043C \u2014 \u0432\u043E\u0437\u0432\u0440\u0430\u0442 \u043D\u0430 \u0441\u043B\u0435\u0434\u0443\u044E\u0449\u0438\u0439 \u0434\u0435\u043D\u044C. \u0422\u0440\u0430\u043D\u0441\u043F\u043E\u0440\u0442 \u0438 \u0441\u0431\u043E\u0440\u044B \u0432\u043A\u043B\u044E\u0447\u0435\u043D\u044B.",
    en: { title: "Visa runs", price: "$57\u2013114", note: "Laos or Cambodia, night sleeper bus, evening departure \u2014 back next day. Transport and fees included." }
  },
  {
    id: "translate",
    icon: "\u{1F4C4}",
    title: "\u041F\u0435\u0440\u0435\u0432\u043E\u0434\u044B \u0434\u043E\u043A\u0443\u043C\u0435\u043D\u0442\u043E\u0432",
    price: "\u043E\u0442 $15",
    note: "\u041F\u0430\u0441\u043F\u043E\u0440\u0442\u0430, \u0441\u0432\u0438\u0434\u0435\u0442\u0435\u043B\u044C\u0441\u0442\u0432\u0430, \u0434\u043E\u0433\u043E\u0432\u043E\u0440\u044B \u0430\u0440\u0435\u043D\u0434\u044B. \u041D\u043E\u0442\u0430\u0440\u0438\u0430\u043B\u044C\u043D\u043E\u0435 \u0437\u0430\u0432\u0435\u0440\u0435\u043D\u0438\u0435 \u0447\u0435\u0440\u0435\u0437 \u043F\u0430\u0440\u0442\u043D\u0451\u0440\u043E\u0432.",
    en: { title: "Document translation", price: "from $15", note: "Passports, certificates, rental contracts. Notarized certification via partners." }
  },
  {
    id: "lawyer",
    icon: "\u2696\uFE0F",
    title: "\u042E\u0440\u0438\u0441\u0442\u044B \u0438 \u043A\u043E\u043D\u0441\u0443\u043B\u044C\u0442\u0430\u0446\u0438\u0438",
    price: "\u043E\u0442 $40",
    note: "\u0410\u0440\u0435\u043D\u0434\u0430, \u0442\u0440\u0443\u0434\u043E\u0432\u044B\u0435 \u0438 \u043C\u0438\u0433\u0440\u0430\u0446\u0438\u043E\u043D\u043D\u044B\u0435 \u0432\u043E\u043F\u0440\u043E\u0441\u044B, \u0431\u0438\u0437\u043D\u0435\u0441. \u041B\u0438\u0446\u0435\u043D\u0437\u0438\u0440\u043E\u0432\u0430\u043D\u043D\u044B\u0435 \u0441\u043F\u0435\u0446\u0438\u0430\u043B\u0438\u0441\u0442\u044B.",
    en: { title: "Lawyers & consulting", price: "from $40", note: "Rent, labor and migration issues, business. Licensed specialists." }
  },
  {
    id: "tours",
    icon: "\u{1F3DD}\uFE0F",
    title: "\u042D\u043A\u0441\u043A\u0443\u0440\u0441\u0438\u0438",
    price: "$30\u2013100",
    note: "\u041E\u0431\u0437\u043E\u0440\u043D\u0430\u044F $30, \u044E\u0436\u043D\u044B\u0435 \u043E\u0441\u0442\u0440\u043E\u0432\u0430 $40, \u0414\u0430\u043B\u0430\u0442 \u0438 \u0434\u0430\u043B\u044C\u043D\u0438\u0435 \u043C\u0430\u0440\u0448\u0440\u0443\u0442\u044B. \u0420\u0443\u0441\u0441\u043A\u043E\u044F\u0437\u044B\u0447\u043D\u044B\u0435 \u0433\u0438\u0434\u044B.",
    en: { title: "Tours & excursions", price: "$30\u2013100", note: "City tour $30, south islands $40, Dalat and far routes. Russian-speaking guides." }
  },
  {
    id: "exchange",
    icon: "\u{1F4B1}",
    title: "\u041E\u0431\u043C\u0435\u043D \u0432\u0430\u043B\u044E\u0442",
    price: "\u043A\u0443\u0440\u0441 \u0434\u043D\u044F",
    note: "\u0422\u043E\u043B\u044C\u043A\u043E \u043B\u0438\u0446\u0435\u043D\u0437\u0438\u0440\u043E\u0432\u0430\u043D\u043D\u044B\u0435 \u043F\u0443\u043D\u043A\u0442\u044B \u0438 \u0431\u0430\u043D\u043A\u0438. \u0421\u0440\u0430\u0432\u043D\u0435\u043D\u0438\u0435 \u043A\u0443\u0440\u0441\u043E\u0432, \u0437\u0430\u044F\u0432\u043A\u0430 \u043D\u0430 \u043E\u0431\u043C\u0435\u043D \u0443 \u043F\u0430\u0440\u0442\u043D\u0451\u0440\u0430.",
    en: { title: "Currency exchange", price: "daily rate", note: "Licensed exchange offices and banks only. Rate comparison, exchange request via partner." }
  },
  {
    id: "housing",
    icon: "\u{1F3E0}",
    title: "\u0416\u0438\u043B\u044C\u0451 \u0438 \u0442\u0440\u0430\u043D\u0441\u043F\u043E\u0440\u0442",
    price: "\u043F\u043E \u0437\u0430\u043F\u0440\u043E\u0441\u0443",
    note: "\u0410\u0440\u0435\u043D\u0434\u0430 \u043D\u0430 \u043C\u0435\u0441\u044F\u0446, \u0431\u0430\u0439\u043A\u0438, \u0442\u0440\u0430\u043D\u0441\u0444\u0435\u0440 \u0438\u0437 \u041A\u0430\u043C\u0440\u0430\u043D\u0438. \u041F\u0440\u043E\u0432\u0435\u0440\u0435\u043D\u043D\u044B\u0435 \u043E\u0431\u044A\u0435\u043A\u0442\u044B \u0438 \u0432\u043B\u0430\u0434\u0435\u043B\u044C\u0446\u044B.",
    en: { title: "Housing & transport", price: "on request", note: "Monthly rent, bikes, Cam Ranh airport transfer. Verified places and owners." }
  },
  {
    id: "help",
    icon: "\u{1F198}",
    title: "\u041F\u043E\u043C\u043E\u0449\u044C 24/7",
    price: "\u0431\u0435\u0441\u043F\u043B\u0430\u0442\u043D\u043E",
    note: "\u0417\u0430\u043F\u0438\u0441\u044C \u043A \u0432\u0440\u0430\u0447\u0443, \u043F\u0435\u0440\u0435\u0432\u043E\u0434\u0447\u0438\u043A \u043D\u0430 \u043F\u0440\u0438\u0451\u043C\u0435, \u043F\u043E\u0442\u0435\u0440\u044F \u0434\u043E\u043A\u0443\u043C\u0435\u043D\u0442\u043E\u0432, \u0441\u043E\u043F\u0440\u043E\u0432\u043E\u0436\u0434\u0435\u043D\u0438\u0435.",
    en: { title: "Help 24/7", price: "free", note: "Doctor appointment, interpreter at appointments, lost documents, assistance." }
  }
];
var json = /* @__PURE__ */ __name((obj, status = 200) => new Response(JSON.stringify(obj), {
  status,
  headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" }
}), "json");
var worker_default = {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === "/api/services") {
      const lang = url.searchParams.get("lang") === "en" ? "en" : "ru";
      const out = SERVICES.map(
        (s) => lang === "en" && s.en ? { ...s, title: s.en.title, price: s.en.price, note: s.en.note } : s
      ).map(({ en, ...rest }) => rest);
      return json(out);
    }
    if (url.pathname === "/api/orders" && request.method === "GET") {
      const uid = url.searchParams.get("uid");
      if (!uid) return json([]);
      const raw = await env.ORDERS.get("u:" + uid);
      return json(raw ? JSON.parse(raw) : []);
    }
    if (url.pathname === "/api/orders" && request.method === "POST") {
      let data;
      try {
        data = await request.json();
      } catch {
        data = null;
      }
      if (!data || typeof data !== "object") return json({ ok: false, error: "bad_request" }, 400);
      const order = {
        id: Date.now(),
        service: String(data.service || "").slice(0, 60),
        name: String(data.name || "").slice(0, 60),
        contact: String(data.contact || "").slice(0, 80),
        date: String(data.date || "").slice(0, 20),
        comment: String(data.comment || "").slice(0, 300),
        uid: String(data.uid || "").slice(0, 40),
        createdAt: (/* @__PURE__ */ new Date()).toISOString(),
        status: "\u043D\u043E\u0432\u0430\u044F"
      };
      const key = "u:" + (order.uid || "anon");
      const list = JSON.parse(await env.ORDERS.get(key) || "[]");
      list.push(order);
      await env.ORDERS.put(key, JSON.stringify(list));
      return json({ ok: true, order });
    }
    if (url.pathname === "/en" || url.pathname === "/en/") {
      return env.ASSETS.fetch(new Request(new URL("/en/index.html", url), request));
    }
    return env.ASSETS.fetch(request);
  }
};

// ../../.npm/_npx/d77349f55c2be1c0/node_modules/wrangler/templates/middleware/middleware-ensure-req-body-drained.ts
var drainBody = /* @__PURE__ */ __name(async (request, env, _ctx, middlewareCtx) => {
  try {
    return await middlewareCtx.next(request, env);
  } finally {
    try {
      if (request.body !== null && !request.bodyUsed) {
        const reader = request.body.getReader();
        while (!(await reader.read()).done) {
        }
      }
    } catch (e) {
      console.error("Failed to drain the unused request body.", e);
    }
  }
}, "drainBody");
var middleware_ensure_req_body_drained_default = drainBody;

// ../../.npm/_npx/d77349f55c2be1c0/node_modules/wrangler/templates/middleware/middleware-miniflare3-json-error.ts
function reduceError(e) {
  return {
    name: e?.name,
    message: e?.message ?? String(e),
    stack: e?.stack,
    cause: e?.cause === void 0 ? void 0 : reduceError(e.cause)
  };
}
__name(reduceError, "reduceError");
var jsonError = /* @__PURE__ */ __name(async (request, env, _ctx, middlewareCtx) => {
  try {
    return await middlewareCtx.next(request, env);
  } catch (e) {
    const error = reduceError(e);
    const body = JSON.stringify(error);
    const headers = {
      "Content-Type": "application/json",
      "MF-Experimental-Error-Stack": "true"
    };
    const encoded = encodeURIComponent(body);
    if (encoded.length <= 8192) {
      headers["MF-Experimental-Error-Stack-Payload"] = encoded;
    }
    return new Response(body, { status: 500, headers });
  }
}, "jsonError");
var middleware_miniflare3_json_error_default = jsonError;

// .wrangler/tmp/bundle-AbaY43/middleware-insertion-facade.js
var __INTERNAL_WRANGLER_MIDDLEWARE__ = [
  middleware_ensure_req_body_drained_default,
  middleware_miniflare3_json_error_default
];
var middleware_insertion_facade_default = worker_default;

// ../../.npm/_npx/d77349f55c2be1c0/node_modules/wrangler/templates/middleware/common.ts
var __facade_middleware__ = [];
function __facade_register__(...args) {
  __facade_middleware__.push(...args.flat());
}
__name(__facade_register__, "__facade_register__");
function __facade_invokeChain__(request, env, ctx, dispatch, middlewareChain) {
  const [head, ...tail] = middlewareChain;
  const middlewareCtx = {
    dispatch,
    next(newRequest, newEnv) {
      return __facade_invokeChain__(newRequest, newEnv, ctx, dispatch, tail);
    }
  };
  return head(request, env, ctx, middlewareCtx);
}
__name(__facade_invokeChain__, "__facade_invokeChain__");
function __facade_invoke__(request, env, ctx, dispatch, finalMiddleware) {
  return __facade_invokeChain__(request, env, ctx, dispatch, [
    ...__facade_middleware__,
    finalMiddleware
  ]);
}
__name(__facade_invoke__, "__facade_invoke__");

// .wrangler/tmp/bundle-AbaY43/middleware-loader.entry.ts
var __Facade_ScheduledController__ = class ___Facade_ScheduledController__ {
  constructor(scheduledTime, cron, noRetry) {
    this.scheduledTime = scheduledTime;
    this.cron = cron;
    this.#noRetry = noRetry;
  }
  scheduledTime;
  cron;
  static {
    __name(this, "__Facade_ScheduledController__");
  }
  #noRetry;
  noRetry() {
    if (!(this instanceof ___Facade_ScheduledController__)) {
      throw new TypeError("Illegal invocation");
    }
    this.#noRetry();
  }
};
function wrapExportedHandler(worker) {
  if (__INTERNAL_WRANGLER_MIDDLEWARE__ === void 0 || __INTERNAL_WRANGLER_MIDDLEWARE__.length === 0) {
    return worker;
  }
  for (const middleware of __INTERNAL_WRANGLER_MIDDLEWARE__) {
    __facade_register__(middleware);
  }
  const fetchDispatcher = /* @__PURE__ */ __name(function(request, env, ctx) {
    if (worker.fetch === void 0) {
      throw new Error("Handler does not export a fetch() function.");
    }
    return worker.fetch(request, env, ctx);
  }, "fetchDispatcher");
  return {
    ...worker,
    fetch(request, env, ctx) {
      const dispatcher = /* @__PURE__ */ __name(function(type, init) {
        if (type === "scheduled" && worker.scheduled !== void 0) {
          const controller = new __Facade_ScheduledController__(
            Date.now(),
            init.cron ?? "",
            () => {
            }
          );
          return worker.scheduled(controller, env, ctx);
        }
      }, "dispatcher");
      return __facade_invoke__(request, env, ctx, dispatcher, fetchDispatcher);
    }
  };
}
__name(wrapExportedHandler, "wrapExportedHandler");
function wrapWorkerEntrypoint(klass) {
  if (__INTERNAL_WRANGLER_MIDDLEWARE__ === void 0 || __INTERNAL_WRANGLER_MIDDLEWARE__.length === 0) {
    return klass;
  }
  for (const middleware of __INTERNAL_WRANGLER_MIDDLEWARE__) {
    __facade_register__(middleware);
  }
  return class extends klass {
    #fetchDispatcher = /* @__PURE__ */ __name((request, env, ctx) => {
      this.env = env;
      this.ctx = ctx;
      if (super.fetch === void 0) {
        throw new Error("Entrypoint class does not define a fetch() function.");
      }
      return super.fetch(request);
    }, "#fetchDispatcher");
    #dispatcher = /* @__PURE__ */ __name((type, init) => {
      if (type === "scheduled" && super.scheduled !== void 0) {
        const controller = new __Facade_ScheduledController__(
          Date.now(),
          init.cron ?? "",
          () => {
          }
        );
        return super.scheduled(controller);
      }
    }, "#dispatcher");
    fetch(request) {
      return __facade_invoke__(
        request,
        this.env,
        this.ctx,
        this.#dispatcher,
        this.#fetchDispatcher
      );
    }
  };
}
__name(wrapWorkerEntrypoint, "wrapWorkerEntrypoint");
var WRAPPED_ENTRY;
if (typeof middleware_insertion_facade_default === "object") {
  WRAPPED_ENTRY = wrapExportedHandler(middleware_insertion_facade_default);
} else if (typeof middleware_insertion_facade_default === "function") {
  WRAPPED_ENTRY = wrapWorkerEntrypoint(middleware_insertion_facade_default);
}
var middleware_loader_entry_default = WRAPPED_ENTRY;
export {
  __INTERNAL_WRANGLER_MIDDLEWARE__,
  middleware_loader_entry_default as default
};
//# sourceMappingURL=index.js.map
