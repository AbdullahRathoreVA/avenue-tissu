// FIXER ROUND 4 of the release of 10 Dec 2026 (11 Dec 2026), check « the price shown is the price charged »: a Déstockage
// baked into the pages and removed in the admin since (or one added since) changed the bill at once while the product page,
// its structured data and the page's own data kept the baked price. Now the Worker rewrites the product page's prices as the
// shop charges them today (worker/live-page.ts), and the page's data carries the baked Déstockage so the page script can give
// its prices back (views/site.ts). A fixture build (synthetic, tests/fixtures/real) in its own folder, the real Worker routes
// and an in-memory D1 (node:sqlite). Never .dev.vars, never the live D1.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join, resolve } from 'node:path';
import { d1 } from '../scripts/d1-local.ts';
import { addDays, parisDay } from '../src/core/pricing.ts';
import { effective } from '../src/core/offers.ts';
import { clearanceAsOffers } from '../src/core/clearance.ts';
import { DICTS } from '../src/data/load.ts';

const ROOT = resolve('.real-test/price-now'), REAL = join(ROOT, 'real'), OUT = join(ROOT, 'dist'), BASE = 'https://shop.test', KEY = 'price-now-owner-key-0123456789abcdef';
type Snap = { id: string; ref: string; priceMinor: number; colours: { id: string; sku: string; name: string }[] };
const fixture = JSON.parse(readFileSync('tests/fixtures/real/catalogue.json', 'utf8')) as { version: number; designs: Snap[] };
const [A, B] = fixture.designs;
const pid = (s: Snap) => s.ref.toLowerCase(), vid = (s: Snap, i: number) => s.colours[i].sku.toLowerCase();
let worker: { fetch(req: Request, env: unknown, ctx: unknown): Promise<Response> };
let forgetLive: () => void, forgetShop: () => void;
const DB = d1();
const ASSETS = { fetch: async (r: Request | string | URL) => { const p = decodeURIComponent(new URL(String(r instanceof Request ? r.url : r), BASE).pathname); const f = join(OUT, p.endsWith('/') ? p + 'index.html' : p); return existsSync(f) ? new Response(readFileSync(f), { headers: { 'content-type': f.endsWith('.html') ? 'text/html; charset=utf-8' : 'application/json' } }) : new Response('not found', { status: 404 }); } };
const env = { DB, ASSETS, ADMIN_TOKEN: KEY, SITE_MODE: 'demo' }; // demo: orders come in through the workshop's POST /api/orders
const call = async (path: string, o: { method?: string; body?: unknown; auth?: boolean } = {}) => {
  const r = await worker.fetch(new Request(BASE + path, { method: o.method || 'GET', headers: { ...(o.body !== undefined ? { 'content-type': 'application/json' } : {}), ...(o.auth ? { authorization: `Bearer ${KEY}` } : {}) }, ...(o.body !== undefined ? { body: JSON.stringify(o.body) } : {}) }), env, { waitUntil: (p: Promise<unknown>) => { p.catch(() => null); } });
  const type = r.headers.get('content-type') || '';
  return { status: r.status, json: type.includes('json') ? await r.json() as any : null, text: type.includes('json') ? '' : await r.text() };
};
const draftOf = (s: Snap) => ({ name: s.ref, type: 'peach', material: 'cotton', composition: '', widthCm: 110, description: '', priceMinor: s.priceMinor, costMinor: 90, buyUnit: 'm', sellUnit: 'm', pieceCm: null, designNo: '', seasons: [], care: '', source: '', sources: [],
  colours: s.colours.map(c => ({ id: c.id, name: c.name, colourNo: '', group: '', source: '', original: '', hex: '#808080', sku: c.sku, stock: { mode: 'untracked' } })) });
const order = (v: string) => ({ number: 'LN-2612-0043', method: 'home', country: 'FR', city: 'Lyon', postcode: '69003', first: 'Camille', last: 'T', name: 'Camille Testeuse', address: '5 rue du Tissu', phone: '0611223344', key: crypto.randomUUID(), lines: [{ v, q: 200 }] });
/** The unit price the server bills for 2 m of this colour (the order is accepted, then its bill is read back). */
const billed = async (v: string) => {
  const r = await call('/api/orders', { method: 'POST', body: order(v) });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  return (JSON.parse(((await DB.prepare('SELECT bill FROM shipments ORDER BY rowid DESC LIMIT 1').first()) as { bill: string }).bill) as { lines: { unitPriceMinor: number }[] }).lines[0].unitPriceMinor;
};
/** The price of the day the 30-day history records for a fabric. */
const recorded = async (id: string) => {
  const { recordPrices } = await import('../src/worker/prices.ts');
  await recordPrices(DB as never, env as never, undefined, parisDay(), false, 'test');
  return ((await DB.prepare('SELECT minor FROM price_history WHERE product_id = ? AND day = ?').bind(id, parisDay()).first()) as { minor: number }).minor;
};
let catalog: { paths: Record<string, string>; fabricSeg: Record<string, string> };
const page = (lang: string, s: Snap) => `/${lang}/${catalog.fabricSeg[lang]}/${catalog.paths[`${lang}:${pid(s)}`]}/`;
const unesc = (s: string) => s.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
/** What a product page says about its price: each colour's structured-data offer (and its unit price), the price under the
 * title, the amounts of 1 m (button, ticket, phone bar), the Déstockage label and the page script's data. */
function prices(html: string) {
  const ld: Record<string, [number, number | null]> = {};
  for (const m of html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)) {
    const walk = (x: unknown) => { if (Array.isArray(x)) x.forEach(walk); else if (x && typeof x === 'object') { const o = x as Record<string, any>; if (o['@type'] === 'Offer' && typeof o.url === 'string') { const v = /[?&]v=([^&#]+)/.exec(o.url)?.[1]; if (v) ld[v] = [Math.round(Number(o.price) * 100), o.priceSpecification ? Math.round(Number(o.priceSpecification.price) * 100) : null]; } Object.values(o).forEach(walk); } };
    walk(JSON.parse(m[1]));
  }
  const after = (marker: string) => { const i = html.indexOf(marker); return i < 0 ? null : Number(/data-eur="(\d+)"/.exec(html.slice(i, i + 300))?.[1]); };
  const data = JSON.parse(unesc(/data-product='([^']*)'/.exec(html)![1]));
  return { ld, shown: after('<p class="buy-price">'), add: after('data-add-amt>'), total: after('<strong data-total>'), bar: after('<span data-bb-amt>'),
    text: /<p class="buy-price"><bdi><span class="price" data-eur="\d+" data-unit="m">([^<]*)<\/span>/.exec(html)?.[1] || '', dst: /<p class="buy-dst">([\s\S]*?)<\/p>/.exec(html)?.[1] || '', data };
}

before(async () => {
  // the fixture shop as scripts/pull-real.ts bakes it on a day AT/LSV-900001 is in Déstockage at 3,00 € (whole fabric)
  rmSync(ROOT, { recursive: true, force: true });
  cpSync('tests/fixtures/real', REAL, { recursive: true });
  const cat = JSON.parse(readFileSync(join(REAL, 'catalogue.json'), 'utf8'));
  writeFileSync(join(REAL, 'catalogue.json'), JSON.stringify({ ...cat, clearance: [{ id: pid(A), minor: 300 }] }));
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

test('the page data carries the baked Déstockage, so the page script gives its prices back (views/site.ts)', () => {
  const h = readFileSync(join(OUT, page('fr', A).slice(1), 'index.html'), 'utf8'), p = prices(h);
  assert.equal(p.shown, 300, 'baked on a Déstockage day: 3,00 €');
  assert.ok(p.data.clearance, 'data-product says the price is a baked Déstockage');
  const day = parisDay();
  assert.equal(effective(p.data, [], day).priceMinor, 375, 'without it: 3,00 € entered + 25 %');
  assert.equal(effective(p.data, [], day).variants.find((v: { id: string }) => v.id === vid(A, 1)).priceMinor, 438, 'and the colour with its own price gets it back');
  assert.equal(effective(p.data, clearanceAsOffers([{ id: pid(A), minor: 300 }]), day).priceMinor, 300, 'still in it: unchanged');
});

test('a Déstockage baked into the pages and removed in the admin since: the server page, its structured data, the page data, the bill and the 30-day history all say 3,75 €, and no Déstockage label', async () => {
  // the shop settings in D1 have no Déstockage (the owner emptied it after the deploy)
  for (const l of ['fr', 'en', 'es', 'de', 'it', 'ar']) {
    const r = await call(page(l, A));
    assert.equal(r.status, 200);
    const p = prices(r.text);
    assert.deepEqual(p.ld, { [vid(A, 0)]: [375, 375], [vid(A, 1)]: [438, 438] }, `${l}: the structured data says the price billed`);
    assert.equal(p.shown, 375, `${l}: the price under the title`);
    assert.equal(p.add, 375, `${l}: the button's amount for 1 m`); assert.equal(p.total, 375, `${l}: the ticket`); assert.equal(p.bar, 375, `${l}: the phone bar`);
    assert.equal(p.dst, '', `${l}: no Déstockage label`);
    assert.equal(p.data.priceMinor, 375, `${l}: the page script's data`);
    assert.equal(effective(p.data, [], parisDay()).priceMinor, 375, `${l}: and it stays 3,75 € in the page script`);
    if (l === 'fr') assert.match(p.text, /^3,75\s€$/, 'written as the page writes a price');
  }
  assert.equal(await billed(vid(A, 0)), 375, 'the bill');
  assert.equal(await billed(vid(A, 1)), 438, 'the bill of the colour with its own price');
  assert.equal(await recorded(pid(A)), 375, 'the 30-day history');
  // a fabric whose prices did not move is served as baked, byte for byte
  const b = await call(page('fr', B)), baked = readFileSync(join(OUT, page('fr', B).slice(1), 'index.html'), 'utf8');
  assert.equal(b.text, baked, 'B untouched');
});

test('a Déstockage added in the admin since the deploy: the server page, its structured data, the bill and the history say 4,70 €, with the Déstockage label in the page language', async () => {
  const today = parisDay(), s0 = await call('/api/admin/shop-settings', { auth: true });
  assert.equal(s0.status, 200);
  const settings = { ...s0.json.settings, costChecked: { [pid(B)]: { day: addDays(today, -3), costMinor: 90 } }, clearance: [{ id: pid(B), minor: 470, since: addDays(today, -1) }] };
  await DB.prepare('INSERT INTO shop_settings (id, json, updated) VALUES (1, ?, ?) ON CONFLICT (id) DO UPDATE SET json = excluded.json, updated = excluded.updated').bind(JSON.stringify(settings), new Date().toISOString()).run();
  forgetLive(); forgetShop();
  const st = await call('/api/shop-state');
  assert.deepEqual(st.json.clearance?.map((e: { id: string; minor: number }) => [e.id, e.minor]), [[pid(B), 470]], 'the server applies it');
  for (const l of ['fr', 'en', 'ar']) {
    const p = prices((await call(page(l, B))).text);
    assert.deepEqual(p.ld, { [vid(B, 0)]: [470, 470], [vid(B, 1)]: [470, 470] }, `${l}: structured data`);
    assert.equal(p.shown, 470, `${l}: under the title`); assert.equal(p.add, 470); assert.equal(p.total, 470); assert.equal(p.bar, 470);
    assert.ok(p.dst.includes(DICTS[l as 'fr']['dst.name']) && p.dst.includes(DICTS[l as 'fr']['dst.pdp']), `${l}: the Déstockage label: ${p.dst}`);
    assert.equal(effective(p.data, clearanceAsOffers([{ id: pid(B), minor: 470 }]), today).priceMinor, 470, `${l}: the page script finds nothing to change`);
    assert.equal(effective(p.data, [], today).priceMinor, 563, `${l}: and gives 5,63 € back once it ends`);
  }
  assert.equal(await billed(vid(B, 0)), 470, 'the bill');
  assert.equal(await recorded(pid(B)), 470, 'the 30-day history');
  // A's baked Déstockage is still gone
  assert.equal(prices((await call(page('fr', A))).text).shown, 375);
});
