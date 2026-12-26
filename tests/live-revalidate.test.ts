// A browser revalidating a fabric page (live check of 19 Dec 2026). The asset layer sends a page with its ETag and
// « max-age=0, must-revalidate », so the browser asks again on every visit with If-None-Match, and the asset layer answers
// « 304 Not Modified » without knowing the live stock or the prices of the day: the Worker passed that 304 through, so a
// fabric that sold out or changed price after the visitor's first look kept its old page in that browser. Now a 304 for a
// fabric page is checked like a full answer, and stays a 304 only when the page has nothing to change. A fixture build
// (synthetic, tests/fixtures/real) in its own folder, the real Worker routes, an in-memory D1 and an asset layer that
// answers conditional requests as Cloudflare's does. Never .dev.vars, never the live D1.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { cpSync, existsSync, readFileSync, rmSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join, resolve } from 'node:path';
import { d1 } from '../scripts/d1-local.ts';
import { addDays, parisDay } from '../src/core/pricing.ts';

const ROOT = resolve('.real-test/live-revalidate'), REAL = join(ROOT, 'real'), OUT = join(ROOT, 'dist'), BASE = 'https://shop.test', KEY = 'live-revalidate-owner-key-0123456789ab';
type Snap = { id: string; ref: string; priceMinor: number; colours: { id: string; sku: string; name: string }[] };
const fixture = JSON.parse(readFileSync('tests/fixtures/real/catalogue.json', 'utf8')) as { version: number; designs: Snap[] };
const [A, B] = fixture.designs;
const pid = (s: Snap) => s.ref.toLowerCase();
let worker: { fetch(req: Request, env: unknown, ctx: unknown): Promise<Response> };
let forgetLive: () => void, forgetShop: () => void;
const DB = d1();
/** The asset layer: each file with a strong ETag of its bytes, and « 304 » to a request whose If-None-Match names it. */
const ASSETS = {
  fetch: async (r: Request | string | URL) => {
    const req = r instanceof Request ? r : new Request(new URL(String(r), BASE));
    const p = decodeURIComponent(new URL(req.url).pathname), f = join(OUT, p.endsWith('/') ? p + 'index.html' : p);
    if (!existsSync(f)) return new Response('not found', { status: 404 });
    const body = readFileSync(f), etag = `"${createHash('sha1').update(body).digest('hex')}"`;
    const headers = { etag, 'cache-control': 'public, max-age=0, must-revalidate', 'content-type': p.endsWith('/') || p.endsWith('.html') ? 'text/html' : 'application/octet-stream' };
    if ((req.headers.get('if-none-match') || '').split(',').map(s => s.trim()).includes(etag)) return new Response(null, { status: 304, headers });
    return new Response(body, { headers });
  },
};
const env = { DB, ASSETS, ADMIN_TOKEN: KEY, SITE_MODE: 'demo' };
const get = (path: string, headers: Record<string, string> = {}) => worker.fetch(new Request(BASE + path, { headers }), env, { waitUntil() {} });
const call = async (path: string) => {
  const r = await worker.fetch(new Request(BASE + path, { headers: { authorization: `Bearer ${KEY}` } }), env, { waitUntil() {} });
  return { status: r.status, json: (r.headers.get('content-type') || '').includes('json') ? await r.json() as any : null };
};
const draftOf = (s: Snap) => ({ name: s.ref, type: 'peach', material: 'cotton', composition: '', widthCm: 110, description: '', priceMinor: s.priceMinor, costMinor: 90, buyUnit: 'm', sellUnit: 'm', pieceCm: null, designNo: '', seasons: [], care: '', source: '',
  colours: s.colours.map(c => ({ id: c.id, name: c.name, colourNo: '', group: '', source: '', original: '', hex: '#808080', sku: c.sku, stock: { mode: 'untracked' } })) });
let catalog: { paths: Record<string, string>; fabricSeg: Record<string, string> };
const page = (lang: string, s: Snap) => `/${lang}/${catalog.fabricSeg[lang]}/${catalog.paths[`${lang}:${pid(s)}`]}/`;
/** The price under the title, in cents. */
const shown = (html: string) => Number(/<p class="buy-price">[\s\S]{0,300}?data-eur="(\d+)"/.exec(html)?.[1]);

before(async () => {
  rmSync(ROOT, { recursive: true, force: true });
  cpSync('tests/fixtures/real', REAL, { recursive: true });
  execFileSync(process.execPath, ['--no-warnings', 'scripts/build.ts', `--real=${REAL}`, `--out=${OUT}`, '--sample-models=none'], { stdio: 'pipe' });
  catalog = JSON.parse(readFileSync(join(OUT, 'data/catalog.json'), 'utf8'));
  worker = (await import('../src/worker/index.ts')).default as never;
  forgetLive = (await import('../src/worker/live-catalogue.ts')).forgetLive;
  forgetShop = (await import('../src/worker/shop.ts')).forgetShop;
  assert.equal((await call('/api/designs')).status, 200, 'the catalogue tables exist');
  for (const s of [A, B]) await DB.prepare('INSERT INTO apparel_designs (id, reference, draft, updated, published) VALUES (?, ?, ?, ?, ?)').bind(s.id, s.ref, JSON.stringify(draftOf(s)), '2026-12-01T10:00:00.000Z', JSON.stringify(s)).run();
  await DB.prepare("INSERT INTO apparel_seq (name, value) VALUES ('published', ?) ON CONFLICT(name) DO UPDATE SET value = excluded.value").bind(fixture.version).run();
  forgetLive(); forgetShop();
});

test('a fabric page with nothing to change since the bake: the revalidation stays a « 304 Not Modified »', async () => {
  const first = await get(page('fr', B));
  assert.equal(first.status, 200);
  const etag = first.headers.get('etag');
  assert.ok(etag, 'the baked page goes out with the asset layer\'s validator');
  assert.equal(shown(await first.text()), 563, 'baked at 4,50 € + 25 %');
  const again = await get(page('fr', B), { 'if-none-match': etag! });
  assert.equal(again.status, 304, 'nothing changed: the browser keeps its copy');
});

test('a Déstockage added in the admin after the visitor\'s first look: the revalidation gets the page at the new price, not a « 304 »', async () => {
  const etag = (await get(page('fr', B))).headers.get('etag')!;
  const today = parisDay(), s0 = await call('/api/admin/shop-settings');
  assert.equal(s0.status, 200);
  const settings = { ...s0.json.settings, costChecked: { [pid(B)]: { day: addDays(today, -3), costMinor: 90 } }, clearance: [{ id: pid(B), minor: 470, since: addDays(today, -1) }] };
  await DB.prepare('INSERT INTO shop_settings (id, json, updated) VALUES (1, ?, ?) ON CONFLICT (id) DO UPDATE SET json = excluded.json, updated = excluded.updated').bind(JSON.stringify(settings), new Date().toISOString()).run();
  forgetLive(); forgetShop();
  for (const l of ['fr', 'en', 'ar']) {
    const held = l === 'fr' ? etag : ASSETS && (await ASSETS.fetch(new Request(BASE + page(l, B)))).headers.get('etag')!;
    const r = await get(page(l, B), { 'if-none-match': held });
    assert.equal(r.status, 200, `${l}: the page changed since the browser's copy`);
    assert.equal(r.headers.get('etag'), null, `${l}: a patched page carries no validator of the baked one`);
    assert.equal(shown(await r.text()), 470, `${l}: the Déstockage price`);
  }
  // a fabric whose page did not change keeps its 304
  const a = await get(page('fr', A)), aTag = a.headers.get('etag');
  if (aTag) assert.equal((await get(page('fr', A), { 'if-none-match': aTag })).status, 304, 'A untouched: still a 304');
});
