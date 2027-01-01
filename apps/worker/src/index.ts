import { buildApp } from './app.ts';
import { fetchLiveCctvFeeds, proxyCctvFrame } from './cctv.ts';
import { Core, type Env } from './core.ts';
import { APK_BASE64 } from '../../../functions/downloads/apkBase64.ts';

/** Static files get their headers from apps/web/public/_headers; this covers the API. */
function harden(res: Response): Response {
  const r = new Response(res.body, res), h = r.headers;
  h.set('X-Content-Type-Options', 'nosniff'); h.set('Referrer-Policy', 'no-referrer'); h.set('X-Frame-Options', 'DENY');
  h.set('Strict-Transport-Security', 'max-age=31536000'); h.set('Content-Security-Policy', "default-src 'none'; frame-ancestors 'none'"); h.set('Cross-Origin-Resource-Policy', 'same-origin');
  if (!h.has('Cache-Control')) h.set('Cache-Control', 'no-store'); return r;
}

/** Reads the whole body first, up to the limit, so a slow or endless upload never reaches the database. */
async function readBody(req: Request): Promise<Uint8Array | null> {
  const parts: Uint8Array[] = []; let n = 0;
  if (req.body) for await (const p of req.body as unknown as AsyncIterable<Uint8Array>) { n += p.length; if (n > LIMIT) return null; parts.push(p); }
  const all = new Uint8Array(n); let at = 0; for (const p of parts) { all.set(p, at); at += p.length; } return all;
}
const LIMIT = 2_000_000, tooLarge = () => harden(Response.json({ error: 'That upload is too large. The limit is 1.5 MB.' }, { status: 413 }));

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const url = new URL(req.url);
    if (url.pathname === '/downloads/make-india-safe.apk') {
      const bytes = Uint8Array.from(atob(APK_BASE64), (c) => c.charCodeAt(0));
      return new Response(bytes, { headers: {
        'Content-Type': 'application/vnd.android.package-archive',
        'Content-Disposition': 'attachment; filename="make-india-safe.apk"',
        'Cache-Control': 'public, max-age=3600',
      } });
    }
    if (!url.pathname.startsWith('/api/')) return env.ASSETS.fetch(req);
    if (req.method === 'GET' && url.pathname === '/api/v1/cctv/live') {
      return harden(Response.json(await fetchLiveCctvFeeds(), { headers: { 'Cache-Control': 'public, max-age=15' } }));
    }
    if (req.method === 'GET' && url.pathname === '/api/v1/cctv/frame') {
      return proxyCctvFrame(url.searchParams.get('url'));
    }
    if (Number(req.headers.get('content-length') ?? 0) > LIMIT) return tooLarge();
    const has = !['GET', 'HEAD'].includes(req.method), data = has ? await readBody(req).catch(() => null) : undefined; if (data === null) return tooLarge();
    const inner = new Request(req.url, { method: req.method, headers: req.headers, ...(has ? { body: data as BodyInit } : {}) }); inner.headers.set('x-client-ip', req.headers.get('cf-connecting-ip') ?? 'local');
    try {
      const core = new Core(env);
      await core.init();
      return harden(await buildApp(core).fetch(inner));
    } catch (e) {
      console.error(JSON.stringify({ level: 'error', path: url.pathname, message: String(e) }));
      return harden(Response.json({ error: 'Something went wrong on our side. Try again in a moment.' }, { status: 500 }));
    }
  },
  async scheduled(_controller: ScheduledController, env: Env, ctx: ExecutionContext): Promise<void> {
    const core = new Core(env);
    ctx.waitUntil(core.sweep(Date.now()));
  },
} satisfies ExportedHandler<Env>;
