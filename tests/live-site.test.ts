// Release of 10 Dec 2026: every admin change that shoppers see reaches the website by itself, without a build or a deploy.
// A fixture build (tests/fixtures/real, synthetic, no live data) in its own folder, the real Worker routes, and an in-memory
// D1 (node:sqlite) holding the same published snapshots. Then, with no rebuild between steps:
// - a colour marked « Épuisé » in the admin cannot be ordered (server), its product page says so in each language, its
//   structured data says OutOfStock, the page's own data carries the mark; « Disponible » brings it back;
// - the whole product marked « Épuisé »: every offer OutOfStock, nothing orderable;
// - a fabric published after the bake can be ordered; a withdrawn one cannot, and leaves llms.txt and the advisor's list.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join, resolve } from 'node:path';
import { d1 } from '../scripts/d1-local.ts';
import { DICTS } from '../src/data/load.ts';

const OUT = resolve('.real-test/live-site/dist'), BASE = 'https://shop.test', KEY = 'test-owner-key-0123456789abcdef';
type Snap = { id: string; ref: string; sellUnit?: string; priceMinor: number; colours: { id: string; sku: string; name: string; stock?: unknown }[] };
const fixture = JSON.parse(readFileSync('tests/fixtures/real/catalogue.json', 'utf8')) as { version: number; designs: Snap[] };
const later = JSON.parse(readFileSync('tests/fixtures/real/live.json', 'utf8')) as { version: number; designs: Snap[] };
let worker: { fetch(req: Request, env: unknown, ctx: unknown): Promise<Response> };
let forgetLive: () => void;
const DB = d1();
const ASSETS = { fetch: async (r: Request | string | URL) => { const p = decodeURIComponent(new URL(String(r instanceof Request ? r.url : r), BASE).pathname); const f = join(OUT, p.endsWith('/') ? p + 'index.html' : p); return existsSync(f) ? new Response(readFileSync(f), { headers: { 'content-type': f.endsWith('.html') ? 'text/html; charset=utf-8' : f.endsWith('.json') ? 'application/json' : f.endsWith('.txt') ? 'text/plain; charset=utf-8' : 'application/octet-stream' } }) : new Response('not found', { status: 404 }); } };
const env = { DB, ASSETS, ADMIN_TOKEN: KEY, SITE_MODE: 'demo' }; // demo: orders come in through the workshop's POST /api/orders
const ctx = { waitUntil: (p: Promise<unknown>) => { p.catch(() => null); } };
const call = async (path: string, o: { method?: string; body?: unknown; auth?: boolean; lang?: string } = {}) => {
  const r = await worker.fetch(new Request(BASE + path, { method: o.method || 'GET', headers: { ...(o.body !== undefined ? { 'content-type': 'application/json' } : {}), ...(o.auth ? { authorization: `Bearer ${KEY}` } : {}), ...(o.lang ? { cookie: `linore_lang=${o.lang}` } : {}) }, ...(o.body !== undefined ? { body: JSON.stringify(o.body) } : {}) }), env, ctx);
  const type = r.headers.get('content-type') || '';
  return { status: r.status, json: type.includes('json') ? await r.json() as any : null, text: type.includes('json') ? '' : await r.text() };
};
const draftOf = (s: Snap) => ({ name: s.ref, type: 'peach', material: 'privmat', composition: '', widthCm: 110, description: '', priceMinor: s.priceMinor, costMinor: 90, buyUnit: 'm', sellUnit: 'm', pieceCm: null, designNo: '', seasons: [], care: '', source: '', sources: [],
  colours: s.colours.map(c => ({ id: c.id, name: c.name, colourNo: '', group: '', source: '', original: '', hex: '#808080', sku: c.sku, stock: { mode: 'untracked' } })) });
const order = (v: string) => ({ number: 'LN-2612-0042', method: 'home', country: 'FR', city: 'Lyon', postcode: '69003', first: 'Camille', last: 'T', name: 'Camille Testeuse', address: '5 rue du Tissu', phone: '0611223344', key: crypto.randomUUID(), lines: [{ v, q: 200 }] });
const orderStatus = async (v: string) => (await call('/api/orders', { method: 'POST', body: order(v) })).status;
/** An order for a colour marked « Épuisé » is refused as 409 sold_out with the line named and one sentence per language
 * (fixer round 3, 11 Dec 2026: it said only « nothing to prepare »). Returns the status for the assertion. */
const soldOutStatus = async (v: string) => {
  const r = await call('/api/orders', { method: 'POST', body: order(v) });
  if (r.status === 409) {
    assert.equal(r.json?.error, 'sold_out');
    assert.deepEqual(r.json?.variants, [v], 'the refused line is named');
    for (const l of ['fr', 'en', 'es', 'de', 'it', 'ar']) assert.ok(typeof r.json?.message?.[l] === 'string' && r.json.message[l].length > 10 && !r.json.message[l].includes('{names}'), l);
  }
  return r.status;
};
let catalog: { paths: Record<string, string>; fabricSeg: Record<string, string> };
const page = (lang: string, id: string) => `/${lang}/${catalog.fabricSeg[lang]}/${catalog.paths[`${lang}:${id}`]}/`;
const offerOf = (html: string, v: string) => {
  for (const m of html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)) {
    const found: Record<string, unknown>[] = [];
    const walk = (x: unknown) => { if (Array.isArray(x)) x.forEach(walk); else if (x && typeof x === 'object') { const o = x as Record<string, unknown>; if (o['@type'] === 'Offer' && String(o.url).endsWith(`?v=${v}`)) found.push(o); Object.values(o).forEach(walk); } };
    walk(JSON.parse(m[1]));
    if (found.length) return found[0];
  }
  return null;
};
const [A, B] = fixture.designs, C = later.designs.find(d => !fixture.designs.some(x => x.id === d.id))!;
const LANGS6 = ['fr', 'en', 'es', 'de', 'it', 'ar'] as const;
/** One colour's swatch on a product page: its tooltip, its screen-reader name and the colour name the page script reads. */
const swatchOf = (html: string, v: string) => {
  const m = new RegExp(`<label class="sw([^"]*)"><input type="radio" name="variant" value="${v}"([^>]*)><span style="[^"]*" title="([^"]*)"></span><span class="sr">([^<]*)</span></label>`).exec(html);
  const data = JSON.parse(/data-product='([^']*)'/.exec(html)![1].replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>'));
  const un = (s: string) => s.replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, '&');
  return m && { out: / sw-out\b/.test(m[1]), disabled: / disabled\b/.test(m[2]), title: un(m[3]), sr: un(m[4]), cn: data.variants.find((x: { id: string }) => x.id === v)?.cn as string };
};
/** « Gris : Épuisé » in French, « Grey: Sold out » elsewhere: a sold-out colour says so, not only its name (release check, 11 Dec 2026) */
const soldOutName = (l: string, cn: string) => `${cn}${l === 'fr' ? ' : ' : ': '}${DICTS[l as 'fr']['pdp.stock.out']}`;
const vid = (s: Snap, i: number) => s.colours[i].sku.toLowerCase(), pid = (s: Snap) => s.ref.toLowerCase();

before(async () => {
  execFileSync(process.execPath, ['--no-warnings', 'scripts/build.ts', '--real=tests/fixtures/real', `--out=${OUT}`], { stdio: 'pipe' });
  catalog = JSON.parse(readFileSync(join(OUT, 'data/catalog.json'), 'utf8'));
  worker = (await import('../src/worker/index.ts')).default as never;
  forgetLive = (await import('../src/worker/live-catalogue.ts')).forgetLive;
  assert.equal((await call('/api/designs')).status, 200, 'the catalogue tables exist');
  const ins = (s: Snap, published: boolean) => DB.prepare('INSERT INTO apparel_designs (id, reference, draft, updated, published) VALUES (?, ?, ?, ?, ?)').bind(s.id, s.ref, JSON.stringify(draftOf(s)), '2026-12-01T10:00:00.000Z', published ? JSON.stringify(s) : null).run();
  for (const s of [A, B]) await ins(s, true);
  await ins(C, false);
  await DB.prepare("INSERT INTO apparel_seq (name, value) VALUES ('published', ?) ON CONFLICT(name) DO UPDATE SET value = excluded.value").bind(fixture.version).run();
  forgetLive();
});

test('as baked: every colour orderable, the page says InStock and no « Épuisé »', async () => {
  assert.equal(await orderStatus(vid(A, 1)), 200);
  const h = (await call(page('fr', pid(A)), { lang: 'fr' })).text;
  assert.equal(offerOf(h, vid(A, 1))?.availability, 'https://schema.org/InStock');
  assert.doesNotMatch(h, /<p class="stock" data-stock>Épuisé/);
});

test('release check: a colour sold out when the shop was built says « Épuisé » on its swatch, to the eye and to a screen reader, in six languages', async () => {
  for (const l of LANGS6) {
    const h = (await call(page(l, pid(B)), { lang: l })).text;
    const out = swatchOf(h, vid(B, 1)), sells = swatchOf(h, vid(B, 0));
    assert.ok(out && sells, `${l}: both swatches found`);
    assert.ok(out.out && out.disabled, `${l}: greyed and not choosable`);
    assert.equal(out.title, soldOutName(l, out.cn), `${l}: the tooltip says it`);
    assert.equal(out.sr, soldOutName(l, out.cn), `${l}: the screen-reader name says it`);
    assert.ok(!sells.out && !sells.disabled && sells.title === sells.cn && sells.sr === sells.cn, `${l}: the colour on sale is named only`);
  }
});

test('a colour marked « Épuisé » in the admin: refused at checkout, OutOfStock and labelled in six languages, no rebuild', async () => {
  const r = await call(`/api/admin/designs/${A.id}/stock`, { method: 'POST', auth: true, body: { colour: A.colours[1].id, status: 'out' } });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.deepEqual(Object.values(r.json.stock), ['in', 'out']);
  assert.equal(await soldOutStatus(vid(A, 1)), 409, 'the server refuses the sold-out colour, named');
  assert.equal(await orderStatus(vid(A, 0)), 200, 'the other colour still sells');
  const labels: Record<string, string> = { fr: 'Épuisé', en: 'Sold out', es: 'Agotado', de: 'Ausverkauft', it: 'Esaurito', ar: 'نفد' };
  for (const [l, word] of Object.entries(labels)) {
    const h = (await call(page(l, pid(A)) + `?v=${vid(A, 1)}`, { lang: l })).text;
    assert.equal(offerOf(h, vid(A, 1))?.availability, 'https://schema.org/OutOfStock', l);
    assert.equal(offerOf(h, vid(A, 0))?.availability, 'https://schema.org/InStock', l);
    assert.match(h, new RegExp(`<label class="sw sw-out[^"]*"><input type="radio" name="variant" value="${vid(A, 1)}"[^>]* disabled>`), l);
    const data = JSON.parse(/data-product='([^']*)'/.exec(h)![1].replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>'));
    assert.deepEqual(data.variants.map((v: { stock: string }) => v.stock), ['in', 'out'], l);
    // the catalogue version these marks come from: the page script never undoes them with an older copy (fixer round)
    assert.match(h, /<form class="buy-form" data-buy data-live-v="\d+"/, l);
    // the stock line names the colour the page opens on (the first, still orderable): no « Épuisé » there yet
    assert.ok(!h.includes(`<p class="stock" data-stock>${word}</p>`), l);
    // release check of 11 Dec 2026: the sold-out swatch says « Épuisé » (tooltip and screen reader), not only its colour
    assert.equal(word, DICTS[l as 'fr']['pdp.stock.out'], `${l}: the Worker's word is the page script's word`);
    const out = swatchOf(h, vid(A, 1)), sells = swatchOf(h, vid(A, 0));
    assert.ok(out && sells, `${l}: both swatches found`);
    assert.equal(out.title, soldOutName(l, out.cn), `${l}: tooltip`);
    assert.equal(out.sr, soldOutName(l, out.cn), `${l}: screen-reader name`);
    assert.ok(sells.title === sells.cn && sells.sr === sells.cn, `${l}: the colour on sale is named only`);
  }
  // the private draft keeps the mark; the published snapshot carries only the status, never a quantity
  const row = await DB.prepare('SELECT draft, published FROM apparel_designs WHERE id = ?').bind(A.id).first() as { draft: string; published: string };
  assert.deepEqual(JSON.parse(row.published).colours.map((c: { stock: unknown }) => c.stock), [{ status: 'in', maxCm: 4000 }, { status: 'out', maxCm: 0 }]);
  assert.equal(JSON.parse(row.draft).colours[1].stock.status, 'out');
});

test('« Disponible » brings the colour back; the whole product marked « Épuisé » stops every colour', async () => {
  assert.equal((await call(`/api/admin/designs/${A.id}/stock`, { method: 'POST', auth: true, body: { colour: A.colours[1].id, status: 'in' } })).status, 200);
  assert.equal(await orderStatus(vid(A, 1)), 200);
  assert.equal(offerOf((await call(page('fr', pid(A)), { lang: 'fr' })).text, vid(A, 1))?.availability, 'https://schema.org/InStock');
  { // back on sale: the swatch is named only again (no « Épuisé » left behind by the patch)
    const back = swatchOf((await call(page('fr', pid(A)), { lang: 'fr' })).text, vid(A, 1));
    assert.ok(back && !back.out && !back.disabled && back.title === back.cn && back.sr === back.cn, JSON.stringify(back));
  }
  assert.equal((await call(`/api/admin/designs/${A.id}/stock`, { method: 'POST', auth: true, body: { colour: 'all', status: 'out' } })).status, 200);
  assert.equal(await soldOutStatus(vid(A, 0)), 409);
  assert.equal(await soldOutStatus(vid(A, 1)), 409);
  const h = (await call(page('en', pid(A)), { lang: 'en' })).text;
  for (const i of [0, 1]) assert.equal(offerOf(h, vid(A, i))?.availability, 'https://schema.org/OutOfStock');
  assert.ok(h.includes('<p class="stock" data-stock>Sold out</p>'), 'the colour the page opens on is labelled sold out');
  assert.ok((await call(page('ar', pid(A)), { lang: 'ar' })).text.includes('<p class="stock" data-stock>نفد</p>'));
  assert.equal((await call(`/api/admin/designs/${A.id}/stock`, { method: 'POST', auth: true, body: { colour: 'all', status: 'in' } })).status, 200);
  assert.equal(await orderStatus(vid(A, 0)), 200);
  // only the owner may do it; a colour of another product is refused
  assert.equal((await call(`/api/admin/designs/${A.id}/stock`, { method: 'POST', body: { colour: 'all', status: 'out' } })).status, 401);
  assert.equal((await call(`/api/admin/designs/${A.id}/stock`, { method: 'POST', auth: true, body: { colour: B.colours[0].id, status: 'out' } })).status, 404);
  assert.equal((await call(`/api/admin/designs/${A.id}/stock`, { method: 'POST', auth: true, body: { colour: 'all', status: 'maybe' } })).status, 400);
});

test('a fabric published after the bake sells at once; a withdrawn one is refused and leaves llms.txt', async () => {
  assert.equal(await orderStatus(vid(C, 0)), 400, 'not published yet');
  assert.equal((await call(`/api/admin/designs/${C.id}/publish`, { method: 'DELETE', auth: true })).status, 200);
  await DB.prepare('UPDATE apparel_designs SET published = ? WHERE id = ?').bind(JSON.stringify(C), C.id).run();
  await DB.prepare("UPDATE apparel_seq SET value = value + 1 WHERE name = 'published'").run();
  forgetLive();
  assert.equal(await orderStatus(vid(C, 0)), 200, 'published after the bake: orderable without a deploy');
  assert.equal(await orderStatus(vid(B, 0)), 200);
  assert.equal((await call(`/api/admin/designs/${B.id}/publish`, { method: 'DELETE', auth: true })).status, 200);
  assert.equal(await orderStatus(vid(B, 0)), 400, 'withdrawn: refused at once');
  const llms = (await call('/llms.txt')).text, bName = (B as unknown as { nameI18n?: { en?: string } }).nameI18n?.en || B.ref;
  assert.ok(!llms.includes(`[${bName}]`), 'the withdrawn fabric left llms.txt');
  const h = (await call(page('fr', pid(B)), { lang: 'fr' })).text;
  assert.equal(offerOf(h, vid(B, 0))?.availability, 'https://schema.org/OutOfStock', 'a withdrawn fabric is not offered');
});

// Fixer round (10 Dec 2026, legal): the price a shopper sees is the price charged. A baked fabric re-published with another
// price or name, or a new markup, keeps the baked price on its page, its structured data, the server's catalogue and the bill
// until the next deploy; the admin lists it as waiting for that deploy. Only availability (and withdrawal) applies at once.
const bill = async () => JSON.parse(((await DB.prepare('SELECT bill FROM shipments ORDER BY rowid DESC LIMIT 1').first()) as { bill: string }).bill) as { lines: { unitPriceMinor: number; name: string }[] };
const pagePrice = (h: string) => {
  const ld = offerOf(h, vid(A, 0)) as { price?: unknown } | null;
  const data = JSON.parse(/data-product='([^']*)'/.exec(h)![1].replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>'));
  return { ld: Number(ld?.price), data: data.priceMinor as number };
};
test('fixer round: a price or name re-published after the bake waits for the deploy everywhere, so the page, its data, the server and the bill agree', async () => {
  const before = pagePrice((await call(page('fr', pid(A)), { lang: 'fr' })).text);
  assert.equal(before.data, 375, 'baked: 3,00 € entered + 25 %');
  assert.equal(before.ld, 3.75);
  // the owner re-publishes A at 4,00 € with another name
  const row = await DB.prepare('SELECT published FROM apparel_designs WHERE id = ?').bind(A.id).first() as { published: string };
  const snap = { ...JSON.parse(row.published), priceMinor: 400, name: 'Alpha renommé' };
  await DB.prepare('UPDATE apparel_designs SET published = ? WHERE id = ?').bind(JSON.stringify(snap), A.id).run();
  await DB.prepare("UPDATE apparel_seq SET value = value + 1 WHERE name = 'published'").run();
  forgetLive();
  const h = (await call(page('fr', pid(A)), { lang: 'fr' })).text, now = pagePrice(h);
  assert.deepEqual(now, before, 'the page and its structured data keep the baked price');
  assert.equal(await orderStatus(vid(A, 0)), 200);
  const b = await bill();
  assert.equal(b.lines[0].unitPriceMinor, 375, 'the bill charges the price the page shows');
  assert.ok(!b.lines[0].name.includes('renommé'), 'the bill names the fabric as its page does');
  const { shopCatalogue } = await import('../src/worker/live-catalogue.ts');
  const cat = await shopCatalogue(env as never, BASE);
  assert.equal(cat.products.find(p => p.id === pid(A))?.priceMinor, 375, 'the server catalogue (advisor, llms.txt) too');
  assert.ok(cat.pending.includes(pid(A)), 'listed as waiting for the next deploy');
  assert.ok(!cat.changed.includes(pid(A)), 'no availability changed: the page is not patched');
  const admin = await call('/api/admin/designs', { auth: true });
  assert.ok(admin.json.pending.includes(pid(A)), 'the admin is told the shop shows it after the next update');
  // a fabric added after the bake has no baked page: it sells at its live price (its page is the product shell)
  assert.equal(await orderStatus(vid(C, 0)), 200);
  assert.equal((await bill()).lines[0].unitPriceMinor, 625, 'C: 5,00 € entered + 25 %');
  // a new markup: baked fabrics keep the baked price until the deploy
  const s0 = await call('/api/admin/shop-settings', { auth: true });
  const put = await call('/api/admin/shop-settings', { method: 'PUT', auth: true, body: { ...s0.json.settings, markupPct: 30, updated: s0.json.updated } });
  assert.equal(put.status, 200, JSON.stringify(put.json));
  forgetLive();
  assert.equal(await orderStatus(vid(A, 0)), 200);
  assert.equal((await bill()).lines[0].unitPriceMinor, 375, 'the markup reaches baked fabrics with the next deploy only');
  assert.equal(pagePrice((await call(page('fr', pid(A)), { lang: 'fr' })).text).data, 375);
  // the 30-day price history records the price charged (the baked one), never a price no shopper saw
  const { recordPrices } = await import('../src/worker/prices.ts');
  await recordPrices(DB as never, env as never, undefined, '2026-12-10', false, 'test');
  const hist = async (id: string) => ((await DB.prepare("SELECT minor FROM price_history WHERE product_id = ? AND day = '2026-12-10'").bind(id).first()) as { minor: number }).minor;
  assert.equal(await hist(pid(A)), 375, 'A: the baked price, as its page and the bill');
  assert.equal(await hist(pid(C)), 650, 'C (no baked page): 5,00 € + 30 %, as it is billed');
});

// Fixer round: what the independent checks found untested or wrong around sold out.
test('fixer round: the advisor never offers a sold-out colour and drops a fabric sold out in every colour', async () => {
  const { catalogue, system } = await import('../src/worker/chat.ts');
  const sys = async (here = false) => { const ps = await catalogue(env as never, BASE); const a = ps.find(p => p.id === pid(A))!; return system(ps, [], 'fr', 'FR', '2026-12-10', false, undefined, here ? { here: { p: a } } : {}); };
  const lineA = (t: string) => t.split('\n').find(x => x.startsWith(`${pid(A)} | `)) || '';
  assert.ok(lineA(await sys()) && !lineA(await sys()).includes('(sold out)'), 'nothing marked yet');
  assert.equal((await call(`/api/admin/designs/${A.id}/stock`, { method: 'POST', auth: true, body: { colour: A.colours[1].id, status: 'out' } })).status, 200);
  const one = await sys();
  assert.equal((lineA(one).match(/\(sold out\)/g) || []).length, 1, 'the one colour marked « Épuisé »');
  assert.ok(one.includes(`${pid(A)} | `), 'the fabric is still offered in its other colour');
  assert.equal((await call(`/api/admin/designs/${A.id}/stock`, { method: 'POST', auth: true, body: { colour: 'all', status: 'out' } })).status, 200);
  assert.ok(!(await sys()).includes(`${pid(A)} | `), 'sold out in every colour: not recommended');
  assert.ok((await sys(true)).includes(`${pid(A)} | `), 'still known while its page is on screen');
  assert.equal((await call(`/api/admin/designs/${A.id}/stock`, { method: 'POST', auth: true, body: { colour: 'all', status: 'in' } })).status, 200);
});

test('fixer round: reviews follow the live catalogue (withdrawn refused, published after the bake accepted)', async () => {
  const review = (product: string) => call('/api/reviews', { method: 'POST', body: { product, rating: 5, name: 'Camille', body: 'Très beau tissu, doux et facile à coudre.', lang: 'fr' } });
  assert.equal((await review(pid(B))).status, 400, 'B was withdrawn');
  assert.ok([200, 201].includes((await review(pid(C))).status), 'C was published after the bake');
});

test('fixer round: « Disponible » on a colour whose private draft counted its metres makes it orderable, and no quantity is ever published', async () => {
  const { colourStock } = await import('../src/core/design.ts');
  assert.deepEqual(colourStock({ stock: { mode: 'metres', qty: 1234 } } as never, 'm'), { status: 'in', maxCm: 4000 }, 'a counted quantity is never published');
  assert.deepEqual(colourStock({ stock: { mode: 'metres', qty: 0 } } as never, 'm'), { status: 'out', maxCm: 0 });
  const row = await DB.prepare('SELECT draft FROM apparel_designs WHERE id = ?').bind(A.id).first() as { draft: string };
  const d = JSON.parse(row.draft);
  d.colours[0].stock = { mode: 'metres', qty: 0, status: 'out' };
  await DB.prepare('UPDATE apparel_designs SET draft = ? WHERE id = ?').bind(JSON.stringify(d), A.id).run();
  assert.equal((await call(`/api/admin/designs/${A.id}/stock`, { method: 'POST', auth: true, body: { colour: A.colours[0].id, status: 'out' } })).status, 200);
  assert.equal(await soldOutStatus(vid(A, 0)), 409);
  const r = await call(`/api/admin/designs/${A.id}/stock`, { method: 'POST', auth: true, body: { colour: A.colours[0].id, status: 'in' } });
  assert.equal(r.json.stock[A.colours[0].id], 'in');
  const snap = JSON.parse(((await DB.prepare('SELECT published FROM apparel_designs WHERE id = ?').bind(A.id).first()) as { published: string }).published);
  assert.deepEqual(snap.colours[0].stock, { status: 'in', maxCm: 4000 });
  assert.equal(await orderStatus(vid(A, 0)), 200, 'the shop does what the admin said');
  const all = JSON.stringify((await call('/api/designs')).json);
  assert.ok(!/1234/.test(all) && !/"qty"/.test(all), 'no quantity in the public catalogue');
});
