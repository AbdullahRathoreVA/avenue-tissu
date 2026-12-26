// FIXER ROUND 3 of the release of 10 Dec 2026 (11 Dec 2026): what the second checks still found. One price everywhere
// until the next deploy (core/design.ts withLive): the owner's views, the sale and Déstockage checks and the pricing table
// all count the price the deploy charges, and show a price or markup waiting for the next deploy apart, labelled.
// The Worker over node:sqlite (scripts/d1-local.ts), a made-up deploy (catalog.json, shop-state.json) served as ASSETS.
// Never .dev.vars, never the live D1.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { d1 } from '../scripts/d1-local.ts';
import { addDays, parisDay, type Sale } from '../src/core/pricing.ts';
import { openPaymentGate } from './seller-gate.ts';
import { productViewHtml, productViewRows } from '../src/client/admin-product-view.ts';
import type { DesignRecord, PublishedDesign } from '../src/core/design.ts';

openPaymentGate();
const BASE = 'https://avenuetissu.com', TOKEN = 'fixer3-owner-test-token-0123456789';
const worker = (await import('../src/worker/index.ts')).default as { fetch(req: Request, env: unknown, ctx: { waitUntil(p: Promise<unknown>): void }): Promise<Response> };
const prices = await import('../src/worker/prices.ts');
const { forgetLive } = await import('../src/worker/live-catalogue.ts');
const { forgetShop } = await import('../src/worker/shop.ts');

/** A deploy that baked AT-000001 at 3,75 € (entered 3,00 € + 25 %), with the shop state it baked. */
const deploy = (o: { normal?: number; markupPct?: number; colourNormal?: number } = {}) => {
  const files: Record<string, unknown> = {
    '/data/catalog.json': { realVersion: 5, products: [{ id: 'at-000001', real: true, status: 'published', priceMinor: o.normal ?? 375, unit: 'm', name: { fr: 'Cerises' }, material: 'cotton', type: 'Popeline',
      variants: [{ id: 'at-000001-01', sku: 'AT-000001-01', colour: 'Rouge', stock: 'in', maxCm: 4000, totalCm: 4000, ...(o.colourNormal ? { priceMinor: o.colourNormal } : {}) }] }], paths: {}, fabricSeg: {} },
    '/data/shop-state.json': { v: 5, samplesOnShop: false, heroSeconds: 12, season: 'auto', star: [], panel: [], ...(o.markupPct !== undefined ? { markupPct: o.markupPct } : {}) },
  };
  return { fetch: async (r: Request | string | URL) => { const p = new URL(String(r instanceof Request ? r.url : r)).pathname; return p in files ? new Response(JSON.stringify(files[p]), { headers: { 'content-type': 'application/json' } }) : new Response('not found', { status: 404 }); } };
};
let stamp = 0;
/** D1 with AT-000001 published at `entered` (cost 2,40 €), `paid` days of real payment at 3,75 € before today, and settings. */
async function shopDb(entered: number, settings: object, paid = 0) {
  const db = d1(), today = parisDay();
  await db.exec('CREATE TABLE apparel_designs (id TEXT PRIMARY KEY, reference TEXT, published TEXT, draft TEXT, updated TEXT)');
  await db.prepare('INSERT INTO apparel_designs VALUES (?, ?, ?, ?, ?)').bind('d0', 'AT-000001', JSON.stringify({ id: 'd00000000', ref: 'AT-000001', name: 'Cerises', priceMinor: entered, sellUnit: 'm', colours: [{ id: 'c1', sku: 'AT-000001-01', name: 'Rouge' }] }), JSON.stringify({ costMinor: 240 }), '2026-12-01').run();
  await db.exec(prices.PRICE_HISTORY_DDL);
  if (paid) {
    for (let d = addDays(today, -paid); d < today; d = addDays(d, 1)) await db.prepare('INSERT INTO price_history VALUES (?, ?, 375, 1, 0)').bind('at-000001', d).run();
    await db.exec(prices.PAYMENT_DDL); await db.prepare('INSERT INTO payment_state VALUES (1, ?)').bind(addDays(today, -paid - 1) + 'T12:00:00.000Z').run();
  }
  await db.exec('CREATE TABLE shop_settings (id INTEGER PRIMARY KEY CHECK (id = 1), json TEXT NOT NULL, updated TEXT NOT NULL)');
  await db.prepare('INSERT INTO shop_settings VALUES (1, ?, ?)').bind(JSON.stringify({ samplesOnShop: false, heroSeconds: 12, season: 'auto', flags: {}, ...settings }), `2026-12-11T09:00:00.${String(stamp++).padStart(3, '0')}Z`).run();
  return db;
}
const call = async (path: string, env: object) => { forgetLive(); forgetShop(); return (await worker.fetch(new Request(BASE + path, { headers: { authorization: `Bearer ${TOKEN}` } }), { PAYMENT_LIVE: '1', ADMIN_TOKEN: TOKEN, ...env }, { waitUntil() {} })).json(); };
type PricingProduct = { id: string; entered: number; normal: number; sale: number; today?: number; todayKind?: string; next?: { entered: number; normal: number }; colours?: { id: string; normal: number }[] };

test('F3-A1: the price of a fabric now is the deploy’s for a baked fabric, the published one + markup for a fabric published after it', () => {
  const baked: prices.BakedPrices = { normals: new Map([['at-000001', { normal: 375, colours: new Map([['at-000001-01', 375], ['at-000001-02', 440]]) }]]), markup: 25 };
  const p = { id: 'at-000001', entered: 400, colours: [{ id: 'at-000001-01', entered: 400 }, { id: 'at-000001-02', entered: 400 }, { id: 'at-000001-03', entered: 400 }] };
  const n = prices.normalsNow(p, 25, baked);
  assert.equal(n.normal, 375, 'the deploy’s price, never the waiting 5,00 €');
  assert.deepEqual(n.colours, [{ id: 'at-000001-01', normal: 375 }, { id: 'at-000001-02', normal: 440 }], 'the colours the deploy sells, at its prices (a colour added since is not on the shop yet)');
  assert.ok(n.mixed && n.baked);
  const fresh = prices.normalsNow({ id: 'at-000009', entered: 400, colours: [{ id: 'at-000009-01', entered: 400 }] }, 25, baked);
  assert.deepEqual(fresh, { normal: 500, colours: [{ id: 'at-000009-01', normal: 500 }], mixed: false, baked: false }, 'published after the deploy: sold at once at its price + markup');
  assert.equal(prices.normalsNow(p, 25, null).normal, 500, 'without the deploy’s files (a test, a failed read): the published price');
});

test('F3-A2: the pricing table shows the price the shop charges now, the entered price it comes from, and a waiting price apart', async () => {
  const db = await shopDb(400, {});
  const r = await call('/api/admin/pricing', { DB: db, ASSETS: deploy() }) as { products: PricingProduct[]; shopMarkupPct?: number };
  const [p] = r.products;
  assert.equal(p.normal, 375, 'the normal price on the shop: the deploy’s');
  assert.equal(p.entered, 300, 'what the shop receives in a sale now');
  assert.equal(p.sale, 300, 'a sale is −20 % of the price shown');
  assert.equal(p.today, 375, 'charged today');
  assert.deepEqual(p.next, { entered: 400, normal: 500 }, 'the published price waits for the next deploy, labelled apart');
  assert.deepEqual(p.colours?.map(c => c.normal), [375]);
  // a markup changed in the admin: the shop keeps the deploy's price until the next deploy, and says what comes
  const mk = await call('/api/admin/pricing', { DB: await shopDb(300, { markupPct: 30 }), ASSETS: deploy() }) as { products: PricingProduct[]; markupPct: number; shopMarkupPct?: number };
  assert.equal(mk.products[0].normal, 375);
  assert.equal(mk.products[0].entered, 300);
  assert.deepEqual(mk.products[0].next, { entered: 300, normal: 390 });
  assert.equal(mk.markupPct, 30, 'the owner’s new markup');
  assert.equal(mk.shopMarkupPct, 25, 'the markup the shop charges until the next deploy');
  // nothing waits: no line
  const same = await call('/api/admin/pricing', { DB: await shopDb(300, {}), ASSETS: deploy() }) as { products: PricingProduct[]; shopMarkupPct?: number };
  assert.equal(same.products[0].next, undefined);
  assert.equal(same.shopMarkupPct, undefined, 'the same markup: nothing to say');
});

test('F3-A3: a running sale is checked against the price the shop shows, so a waiting price neither drops it nor fakes it', async () => {
  const today = parisDay(), running: Sale = { id: 'hiver', name: 'Hiver −20 %', from: today, to: addDays(today, 6), pct: 20, ids: ['at-000001'] };
  // 30 days of real payment at 3,75 €; the owner published 4,00 € since (it waits for the deploy)
  const db = await shopDb(400, { sales: [running] }, 31);
  const st = await call('/api/shop-state', { DB: db, ASSETS: deploy() }) as { sales?: Sale[] };
  assert.deepEqual(st.sales?.map(x => [x.id, x.ids]), [['hiver', ['at-000001']]], 'the shop shows 3,75 € crossed out: 30 days at that price hold');
  const r = await call('/api/admin/pricing', { DB: db, ASSETS: deploy() }) as { products: PricingProduct[]; held?: Record<string, string[]> };
  assert.deepEqual(r.held, {}, 'not held back');
  assert.equal(r.products[0].today, 300, 'charged today: 3,75 € − 20 %');
  assert.equal(r.products[0].todayKind, 'sale');
  assert.ok(r.products[0].next, 'and the waiting price is still said');
});

test('F3-A4: a Déstockage price at or above the price the shop shows is never applied, whatever price waits', async () => {
  const today = parisDay(), costChecked = { 'at-000001': { day: addDays(today, -3), costMinor: 240 } };
  // 4,50 € is below the waiting 5,00 € but above the 3,75 € every page shows: a raise under a clearance label
  const up = await shopDb(400, { costChecked, clearance: [{ id: 'at-000001', minor: 450, since: addDays(today, -1) }] });
  const st = await call('/api/shop-state', { DB: up, ASSETS: deploy() }) as { clearance?: { id: string }[] };
  assert.equal(st.clearance, undefined, 'refused against the price shown');
  // 3,00 € is below it: applied
  const down = await shopDb(400, { costChecked, clearance: [{ id: 'at-000001', minor: 300, since: addDays(today, -1) }] });
  const ok = await call('/api/shop-state', { DB: down, ASSETS: deploy() }) as { clearance?: { id: string; minor: number }[] };
  assert.deepEqual(ok.clearance?.map(e => [e.id, e.minor]), [['at-000001', 300]]);
  const r = await call('/api/admin/pricing', { DB: down, ASSETS: deploy() }) as { products: PricingProduct[] };
  assert.equal(r.products[0].today, 300);
  assert.equal(r.products[0].todayKind, 'clearance');
});

test('F3-A5: the product view shows the shop’s price from the server, today’s offer, and a waiting price on its own labelled line', () => {
  const rec = { id: 'd', reference: 'AT-000001', updated: '', published: true, draft: { name: 'Cerises', material: 'Coton', priceMinor: 400, costMinor: 240, sellUnit: 'm', colours: [{ id: 'c', name: 'Rouge', colourNo: '', original: '', sku: 'AT-000001-01' }] } } as unknown as DesignRecord;
  const pub = { id: 'd', ref: 'AT-000001', name: 'Cerises', priceMinor: 400, sellUnit: 'm', colours: [{ id: 'c', sku: 'AT-000001-01', name: 'Rouge', original: '', images: [] }] } as unknown as PublishedDesign;
  const [r] = productViewRows([rec], [pub], {}, 25, [], { pending: ['at-000001'], prices: { 'at-000001': { entered: 300, normal: 375, today: 300, todayKind: 'sale', next: { entered: 400, normal: 500 } } } });
  assert.equal(r.shownMinor, 375, 'the price the shop charges, never the waiting 5,00 €');
  assert.equal(r.enteredMinor, 300);
  assert.equal(r.todayMinor, 300);
  assert.deepEqual(r.next, { enteredMinor: 400, shownMinor: 500 });
  const html = productViewHtml([r]);
  const shop = /data-shop-price>([^<]*(?:<[^/][^<]*)*)<\/dd>/.exec(html)?.[1] || '';
  assert.match(shop, /3[.,]75/);
  assert.doesNotMatch(shop, /5[.,]00/, 'the waiting price is never the shop price');
  assert.match(shop, /3[.,]00/, 'today’s sale price');
  assert.match(html, /data-next>[^<]*4[.,]00[^<]*5[.,]00/, 'the waiting values, on their own line');
  assert.match(html, /Waiting for the next update of the site/);
  // no figures from the server (the call failed): nothing is guessed
  const [none] = productViewRows([rec], [pub], {}, 25, [], { prices: {} });
  assert.equal(none.shownMinor, null);
  assert.doesNotMatch(productViewHtml([none]), /data-shop-price>[^<]*\d/);
});

test('F3-A6: the pricing table labels a waiting price and a waiting markup, and shows the shop’s price as the price', async () => {
  const { pricingPanel } = await import('../src/client/admin-pricing.ts');
  const view = { today: '2026-12-11', markupPct: 30, shopMarkupPct: 25, salePct: 20, paymentLive: true, periods: [], sales: [],
    products: [{ id: 'at-000001', ref: 'AT-000001', name: 'Cerises', entered: 300, normal: 375, sale: 300, costMinor: 240, firstSaleDay: null, realDays: 3, today: 375, next: { entered: 300, normal: 390 } }] };
  const html = pricingPanel(view as never, true);
  assert.match(html, /<td[^>]*>€?3[.,]75\s*€?\s*<small data-next>[^<]*3[.,]90/, 'the shop’s price first, the waiting one apart and labelled');
  assert.match(html, /data-markup-waits>[^<]*25 %[^<]*30 %/, 'the markup the shop still charges, and the new one');
  const same = pricingPanel({ ...view, shopMarkupPct: undefined, products: [{ ...view.products[0], next: undefined }] } as never, true);
  assert.doesNotMatch(same, /data-next|data-markup-waits/);
});

test('F3-A7: the deploy’s normal price takes off every reduction baked into it (Déstockage, Christmas price, sale), fabric and colours', async () => {
  // three fabrics entered at 10,00 € (12,50 € shown), baked while a reduction ran: a Déstockage at 9,00 €, the Christmas price
  // at 3,75 €, a sale at 10,00 € with 12,50 € crossed out. The normal price of this deploy is 12,50 € for each, and for each
  // colour, so a day outside the reduction is recorded at 12,50 € (the price the pages show once it ends)
  const variant = (id: string, o: object = {}) => ({ id, sku: id.toUpperCase(), colour: 'Rouge', stock: 'in', maxCm: 4000, totalCm: 4000, ...o });
  const base = { real: true, status: 'published', unit: 'm', material: 'cotton', type: 'Popeline' };
  const products = [
    { ...base, id: 'at-000001', name: { fr: 'Cerises' }, priceMinor: 900, clearance: { minor: 900, regular: 1250 }, variants: [variant('at-000001-01'), variant('at-000001-02')] },
    { ...base, id: 'at-000002', name: { fr: 'Fraises' }, priceMinor: 375, normalMinor: 1250, priceUntil: '2026-12-26', variants: [variant('at-000002-01', { priceMinor: 375, normalMinor: 1250 }), variant('at-000002-02')] },
    { ...base, id: 'at-000003', name: { fr: 'Pois' }, priceMinor: 1000, compareAtMinor: 1250, lowest30Minor: 1250, offer: { id: 'sale-hiver', pct: 20 }, variants: [variant('at-000003-01')] },
  ];
  const files: Record<string, unknown> = { '/data/catalog.json': { realVersion: 5, products, paths: {}, fabricSeg: {} }, '/data/shop-state.json': { v: 5, samplesOnShop: false, heroSeconds: 12, season: 'auto', star: [], panel: [] } };
  const ASSETS = { fetch: async (r: Request | string | URL) => { const p = new URL(String(r instanceof Request ? r.url : r)).pathname; return p in files ? new Response(JSON.stringify(files[p]), { headers: { 'content-type': 'application/json' } }) : new Response('not found', { status: 404 }); } };
  forgetLive();
  const b = await prices.bakedPrices({ ASSETS });
  assert.ok(b);
  for (const p of products) {
    const n = b.normals.get(p.id);
    assert.equal(n?.normal, 1250, `${p.id}: the normal price of the deploy`);
    assert.deepEqual([...n.colours.values()], p.variants.map(() => 1250), `${p.id}: each colour’s normal price`);
  }
  // recorded outside the reduction (it ended, or was taken off since the deploy): the normal price, never the baked one
  const db = d1();
  await db.exec('CREATE TABLE apparel_designs (id TEXT PRIMARY KEY, reference TEXT, published TEXT, draft TEXT, updated TEXT)');
  for (const p of products) await db.prepare('INSERT INTO apparel_designs VALUES (?, ?, ?, ?, ?)').bind(p.id, p.id.toUpperCase(), JSON.stringify({ id: `d-${p.id}`, ref: p.id.toUpperCase(), name: p.name.fr, priceMinor: 1000, sellUnit: 'm', colours: p.variants.map(v => ({ id: v.id, sku: v.sku, name: 'Rouge' })) }), JSON.stringify({ costMinor: 500 }), '2026-12-11').run();
  const day = parisDay();
  assert.equal(await prices.recordPrices(db, { ASSETS }, { samplesOnShop: false, heroSeconds: 12, season: 'auto', flags: {} }, day, false, 'test'), 3);
  const rows = (await db.prepare('SELECT product_id, minor FROM price_history WHERE day = ? ORDER BY product_id').bind(day).all()).results as { product_id: string; minor: number }[];
  assert.deepEqual(rows.map(r => [r.product_id, r.minor]), [['at-000001', 1250], ['at-000002', 1250], ['at-000003', 1250]]);
  forgetLive();
});

// ---------- 2c: a colour marked « Épuisé » after the visitor's page was built ----------
const LANGS6 = ['fr', 'en', 'es', 'de', 'it', 'ar'] as const;
/** D1 where the owner marked AT-000001's only colour « Épuisé » after the deploy (catalogue version 6 > baked 5). */
async function soldOutDb(out: boolean) {
  const db = d1();
  await db.exec('CREATE TABLE apparel_designs (id TEXT PRIMARY KEY, reference TEXT, published TEXT, draft TEXT, updated TEXT)');
  await db.exec('CREATE TABLE apparel_seq (name TEXT PRIMARY KEY, value INTEGER NOT NULL)');
  await db.prepare("INSERT INTO apparel_seq VALUES ('published', 6)").bind().run();
  // a whole published snapshot (the test fixture's first design), as AT-000001 « Cerises » with one colour « Rouge »
  const f = (JSON.parse(readFileSync('tests/fixtures/real/catalogue.json', 'utf8')) as { designs: PublishedDesign[] }).designs[0];
  const snap = { ...f, id: 'd0000000-0000-4000-8000-000000000001', ref: 'AT-000001', name: 'Cerises', nameI18n: undefined, priceMinor: 300, sellUnit: 'm',
    colours: [{ ...f.colours[0], sku: 'AT-000001-01', name: 'Rouge', nameI18n: undefined, ...(out ? { stock: { mode: 'untracked', status: 'out' } } : { stock: undefined }) }] };
  await db.prepare('INSERT INTO apparel_designs VALUES (?, ?, ?, ?, ?)').bind('d0000000-0000-4000-8000-000000000001', 'AT-000001', JSON.stringify(snap), JSON.stringify({}), '2026-12-11T09:00:00.000Z').run();
  return db;
}
const order = async (db: object, body: object) => {
  forgetLive(); forgetShop();
  const r = await worker.fetch(new Request(BASE + '/api/orders', { method: 'POST', headers: { 'content-type': 'application/json', origin: BASE }, body: JSON.stringify(body) }), { DB: db, ASSETS: deploy(), SITE_MODE: 'demo' }, { waitUntil() {} });
  return { status: r.status, json: await r.json() as { error?: string; variants?: string[]; message?: Record<string, string> } };
};
const orderBody = { number: 'LN-2026-0901', method: 'home', country: 'FR', city: 'Lyon', postcode: '69003', first: 'Camille', last: 'T', lines: [{ v: 'at-000001-01', q: 200 }] };

test('F3-C1: an order for a colour marked « Épuisé » since the page was built is refused with the line named, in the six languages, never « nothing to prepare »', async () => {
  const { soldOutLines } = await import('../src/worker/workshop.ts');
  const r = await order(await soldOutDb(true), orderBody);
  assert.equal(r.status, 409);
  assert.equal(r.json.error, 'sold_out');
  assert.deepEqual(r.json.variants, ['at-000001-01'], 'the refused line, so the checkout can flag it');
  assert.deepEqual(Object.keys(r.json.message || {}).sort(), [...LANGS6].sort(), 'one sentence per language of the shop');
  for (const l of LANGS6) assert.match(r.json.message![l], /Cerises/, `${l}: the fabric is named`);
  assert.doesNotMatch(JSON.stringify(r.json), /nothing to prepare/);
  // the same colour still on sale: not refused for being sold out (the control)
  const ok = await order(await soldOutDb(false), orderBody);
  assert.notEqual(ok.json.error, 'sold_out');
  assert.deepEqual(soldOutLines({ lines: [{ v: 'x-01' }, { v: 'x-02' }, { v: 'x-02' }, { v: 'gone-01' }] }, new Map([['x-01', { v: { stock: 'in' } }], ['x-02', { v: { stock: 'out' } }]]) as never), ['x-02'], 'each sold-out line once; an unknown line is left to the usual checks');
});

test('F3-C2: the checkout and the server say it with the same words: co.soldOut1 and co.soldOutN in the six dictionaries', async () => {
  const { soldOutMessage } = await import('../src/worker/workshop.ts');
  for (const l of LANGS6) {
    const dict = (await import(`../src/i18n/${l}.ts`)).default as Record<string, string>;
    for (const k of ['co.soldOut1', 'co.soldOutN']) assert.match(dict[k] || '', /\{names\}/, `${l} ${k}`);
  }
  const one = soldOutMessage(['a-01'], new Map([['a-01', { p: { name: { fr: 'Cerises', en: 'Cherries' } }, v: { colour: 'Rouge', colourName: { fr: 'Rouge', en: 'Red' } } }]]) as never);
  assert.equal(one.en, 'This colour has just sold out: Cherries – Red. Remove it from your basket to place your order.');
  assert.match(one.fr, /^Ce coloris vient d’être épuisé : Cerises – Rouge\./);
  const two = soldOutMessage(['a-01', 'a-02'], new Map([['a-01', { p: { name: { fr: 'Cerises' } }, v: { colour: 'Rouge' } }], ['a-02', { p: { name: { fr: 'Cerises' } }, v: { colour: 'Bleu' } }]]) as never);
  assert.match(two.fr, /^Ces coloris viennent d’être épuisés : Cerises – Rouge, Cerises – Bleu\./);
  assert.match(two.ar, /Cerises – Rouge، Cerises – Bleu/, 'the Arabic comma between names');
});

test('F3-C3: every reader of the live catalogue asks for the version the live shop state names (no older copy kept in the tab)', () => {
  const bare: string[] = [];
  for (const f of readdirSync('src/client')) if (f.endsWith('.ts')) {
    const src = readFileSync(`src/client/${f}`, 'utf8');
    if (/liveDesigns\(\s*\)/.test(src)) bare.push(f);
  }
  assert.deepEqual(bare, [], 'liveDesigns() without a version');
});
