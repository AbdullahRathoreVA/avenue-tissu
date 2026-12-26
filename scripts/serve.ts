// Tiny static server for dist/ (clean URLs like the production host). Usage: node scripts/serve.ts [port] [dir]
// /api/* and the TV page /display/* run the real Worker (src/worker/index.ts), so local journeys exercise the same code
// as Cloudflare:
// - a node:sqlite database stands in for D1 (in memory, or the file named by SERVE_DB);
// - there is no AI binding (Lina and the admin Help fall back to the rules and the guide);
// - the owner code is SERVE_OWNER_CODE when set (tests pass a throwaway one; never .dev.vars), otherwise owner
//   sign-in is unavailable, as on a Worker without its secret; SERVE_OWNER_PIN plays OWNER_PIN, and
//   SERVE_VAPID_PUBLIC / SERVE_VAPID_PRIVATE a throwaway VAPID pair (staff phone alerts);
// - SERVE_OSM_OVERPASS / SERVE_OSM_NOMINATIM point the lead finder at local stand-ins of the map services;
// - the request header x-test-geo: "FR/Paris" plays Cloudflare's visitor location (local tests only);
// - SERVE_STRIPE_KEY_FILE names a file holding a Stripe sandbox key (sk_test_…, written there by its owner, never in the
//   repository; a live key is refused here) and SERVE_PAYMENT_LIVE=1 opens the card checkout with it (worker/stripe.ts);
//   SERVE_STRIPE_API points it at a stand-in of Stripe's API instead;
// - a demonstration build (the default build) is served as a demonstration server (SITE_MODE=demo: its simulated
//   checkout hands its orders to POST /api/orders, and the test-order buttons work), a production build as the real
//   shop; SERVE_SITE_MODE=demo or SERVE_SITE_MODE=real chooses for any build.
// When the Worker cannot load here, the two optional public endpoints answer with their empty state, as before.
import { createServer, type IncomingMessage } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { join, extname, normalize } from 'node:path';
import { d1 } from './d1-local.ts';
import { readFileSync } from 'node:fs';

const stripeKey = (() => {
  const f = process.env.SERVE_STRIPE_KEY_FILE;
  if (!f) return undefined;
  const k = readFileSync(f, 'utf8').trim();
  if (!/^(?:sk|rk)_test_\w+$/.test(k)) throw new Error('SERVE_STRIPE_KEY_FILE: only a Stripe sandbox key (sk_test_…) runs on this computer');
  return k;
})();

const port = Number(process.argv[2] || process.env.PORT || 4173), dir = process.argv[3] || 'dist';
const TYPES: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.xml': 'application/xml', '.txt': 'text/plain; charset=utf-8', '.webmanifest': 'application/manifest+json', '.ico': 'image/x-icon', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg' };
const exists = async (p: string) => { try { return (await stat(p)).isFile(); } catch { return false; } };

/** The file a path serves (with the shop's 404 pages), or a redirect to the path with its trailing slash. */
async function resolve(pathname: string, search = ''): Promise<{ file: string; status: number } | { redirect: string }> {
  const p = normalize(decodeURIComponent(pathname)).replace(/^(\.\.[/\\])+/, '');
  let file = join(dir, p);
  if (p.endsWith('/') || p.endsWith('\\')) file = join(file, 'index.html');
  else if (!extname(p) && await exists(join(file, 'index.html'))) return { redirect: `${pathname}/${search}` };
  if (await exists(file)) return { file, status: 200 };
  const lang = p.split(/[/\\]/)[1];
  return { file: await exists(join(dir, lang || '', '404.html')) ? join(dir, lang, '404.html') : join(dir, '404.html'), status: 404 };
}

const ASSETS = {
  async fetch(r: Request | string | URL) {
    const u = new URL(typeof r === 'string' ? r : r instanceof URL ? r.href : r.url, 'http://localhost');
    const hit = await resolve(u.pathname, u.search);
    if ('redirect' in hit) return new Response(null, { status: 301, headers: { location: hit.redirect } });
    try { return new Response(await readFile(hit.file), { status: hit.status, headers: { 'content-type': TYPES[extname(hit.file)] || 'application/octet-stream' } }); }
    catch { return new Response('Rebuilding, try again in a moment.', { status: 503, headers: { 'retry-after': '2' } }); }
  },
};
type Worker = { fetch(req: Request, env: unknown, ctx: { waitUntil(p: Promise<unknown>): void }): Promise<Response> };
const worker = await import('../src/worker/index.ts').then(m => m.default as Worker).catch((e: Error) => { console.warn(`worker not loaded (${e.message}): /api/* answers with empty states`); return null; });
const productionBuild = (() => { try { return readFileSync(join(dir, 'admin', 'index.html'), 'utf8').includes('data-site="production"'); } catch { return false; } })();
const siteMode = process.env.SERVE_SITE_MODE ? (process.env.SERVE_SITE_MODE === 'demo' ? 'demo' : undefined) : productionBuild ? undefined : 'demo';
const env = { SITE_MODE: siteMode, ASSETS, DB: d1(process.env.SERVE_DB || ':memory:'), ADMIN_TOKEN: process.env.SERVE_OWNER_CODE || undefined, OWNER_PIN: process.env.SERVE_OWNER_PIN || undefined, REAL_CATALOGUE: process.env.SERVE_REAL || undefined,
  VAPID_PUBLIC_KEY: process.env.SERVE_VAPID_PUBLIC || undefined, VAPID_PRIVATE_KEY: process.env.SERVE_VAPID_PRIVATE || undefined,
  // CRM (WS4): a local stand-in for the OpenStreetMap services, so tests never reach the real map servers
  OSM_OVERPASS_URL: process.env.SERVE_OSM_OVERPASS || undefined, OSM_NOMINATIM_URL: process.env.SERVE_OSM_NOMINATIM || undefined,
  STRIPE_SECRET_KEY: stripeKey, PAYMENT_LIVE: process.env.SERVE_PAYMENT_LIVE || undefined, STRIPE_API: process.env.SERVE_STRIPE_API || undefined };
const read = (req: IncomingMessage) => new Promise<Buffer>((ok, no) => { const parts: Buffer[] = []; req.on('data', c => parts.push(c)); req.on('end', () => ok(Buffer.concat(parts))); req.on('error', no); });

createServer(async (req, res) => {
  const url = new URL(req.url || '/', 'http://x');
  // the owner's switches as baked, unless a database was given (the preview stands for a Worker where nothing changed
  // since the build; with SERVE_DB the Worker answers from that database)
  if (url.pathname === '/api/shop-state' && req.method === 'GET' && !process.env.SERVE_DB) {
    try { const body = await readFile(join(dir, 'data/shop-state.json')); res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' }); return res.end(body); }
    catch { res.writeHead(404, { 'content-type': 'application/json' }); return res.end('{"error":"not found"}'); }
  }
  if (url.pathname.startsWith('/api/') || url.pathname === '/display' || url.pathname.startsWith('/display/')) {
    if (worker) {
      try {
        const headers = new Headers();
        for (const [k, v] of Object.entries(req.headers)) if (v !== undefined && !k.startsWith(':')) headers.set(k, Array.isArray(v) ? v.join(', ') : v);
        const body = req.method === 'GET' || req.method === 'HEAD' ? undefined : await read(req);
        const request = new Request(`http://${req.headers.host || `localhost:${port}`}${req.url}`, { method: req.method, headers, body });
        const geo = req.headers['x-test-geo'];
        if (typeof geo === 'string') { const [country, city] = geo.split('/'); Object.defineProperty(request, 'cf', { value: { country, city: city ? decodeURIComponent(city) : undefined } }); }
        const out = await worker.fetch(request, env, { waitUntil: p => { p.catch(() => {}); } });
        const h: Record<string, string | string[]> = {};
        out.headers.forEach((v, k) => { if (k !== 'set-cookie') h[k] = v; });
        const cookies = out.headers.getSetCookie();
        if (cookies.length) h['set-cookie'] = cookies;
        res.writeHead(out.status, h);
        return res.end(Buffer.from(await out.arrayBuffer()));
      } catch (e) { res.writeHead(500, { 'content-type': 'application/json' }); return res.end(JSON.stringify({ error: String((e as Error).message || e) })); }
    }
    // no Worker: the static preview's empty states
    if (url.pathname === '/api/designs' && req.method === 'GET') { res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' }); return res.end('{"designs":[]}'); }
    if (url.pathname === '/api/analytics/visit' && req.method === 'POST') { res.writeHead(204); return res.end(); }
  }
  const hit = await resolve(url.pathname, url.search);
  if ('redirect' in hit) { res.writeHead(301, { location: hit.redirect }); return res.end(); }
  res.statusCode = hit.status;
  res.setHeader('content-type', TYPES[extname(hit.file)] || 'application/octet-stream');
  res.setHeader('cache-control', 'no-store');
  // a rebuild can delete dist/ under a running server: answer "try again" instead of crashing the process
  try { res.end(await readFile(hit.file)); } catch { if (!res.headersSent) res.writeHead(503, { 'retry-after': '2' }); res.end('Rebuilding, try again in a moment.'); }
}).listen(port, () => console.log(`serving ${dir} on http://localhost:${port}${worker ? ` (with the Worker for /api/*, ${siteMode === 'demo' ? 'demonstration server' : 'real shop'})` : ''}`));
