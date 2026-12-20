// ExpatHub — Cloudflare Worker: reverse proxy to the ZCode origin (expathub-swpu.zai-ai.site)
// Serves the custom domain (expathub.app / www.expathub.app) and strips the "Made in Z.ai"
// badge script so it is never injected into pages served from the custom domain.

const ORIGIN_HOST = 'expathub-swpu.zai-ai.site';

export default {
  async fetch(request) {
    const incoming = new URL(request.url);
    const origin = new URL(request.url);
    origin.hostname = ORIGIN_HOST;
    origin.protocol = 'https:';
    origin.port = '';

    const headers = new Headers(request.headers);
    headers.set('X-Forwarded-Host', incoming.hostname);
    headers.set('X-Forwarded-Proto', incoming.protocol.replace(':', ''));

    let resp;
    try {
      resp = await fetch(new Request(origin.toString(), {
        method: request.method,
        headers,
        body: request.body,
        redirect: 'follow'
      }));
    } catch (err) {
      return new Response('Bad gateway: origin unreachable', { status: 502 });
    }

    const ct = resp.headers.get('content-type') || '';
    if (ct.includes('text/html')) {
      return new HTMLRewriter()
        .on('script[src="/.__zcode/zcode-site.js"]', {
          element(el) { el.remove(); }
        })
        .transform(resp);
    }
    return resp;
  }
};
