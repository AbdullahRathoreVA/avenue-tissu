// The owner's shop switches (WS1b, requests of 2 Dec 2026): strict validation, the owner API and the public state on the
// Worker (Node's own SQLite through a tiny D1-shaped adapter, like tests/owner.test.ts), the rules that choose the model
// panel, "Our favourites", the star order and the season, the first scripts of every page (run in a fake DOM), the
// advisor, and a build from the synthetic fixture with the owner's settings baked in.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { familyLead, leadFirst } from '../src/core/fabric-family.ts';
import { parisDay } from '../src/core/pricing.ts';
// the in-season family of today (release 10 Dec 2026): velours in winter and at Christmas, nothing by default otherwise
const LEAD = (season = 'auto') => { const l = familyLead(parisDay(), undefined, season === 'christmas' ? 'christmas' : null); return l.length ? { lead: l } : {}; };
import { DatabaseSync } from 'node:sqlite';
import { execFileSync } from 'node:child_process';
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { SHOP_SETTINGS_MAX, eventFor, favouriteList, panelList, parseShopSettings, parseShopState, sameShop, seasonEvent, shopState, starFirst, validateShopSettings, type ShopItem } from '../src/core/shop-settings.ts';
import { shop, shopSettings } from '../src/worker/shop.ts';
import { ownerSession } from '../src/worker/owner.ts';
import { system, type D1, type Env } from '../src/worker/chat.ts';
import { FAV_JS, POSTER_JS, stateScript } from '../src/views/site.ts';
import type { ProductPublic } from '../src/core/types.ts';

// ---------- the Worker on Node's SQLite ----------
const sqlite = new DatabaseSync(':memory:');
const stmt = (q: string, v: unknown[]) => ({
  run: async () => sqlite.prepare(q).run(...(v as never[])),
  all: async () => ({ results: sqlite.prepare(q).all(...(v as never[])) as unknown[] }),
});
const DB: D1 = { prepare: (q: string) => ({ bind: (...v: unknown[]) => stmt(q, v) }), exec: async (q: string) => sqlite.exec(q), batch: async s => Promise.all(s.map(x => x.run())) };
const KEY = 'k'.repeat(48), ORIGIN = 'https://shop.test';
const env = { DB, ADMIN_TOKEN: KEY, OWNER_PIN: '4826' } as unknown as Env;
const call = (path: string, init: { method?: string; body?: unknown; raw?: string; auth?: string; cookie?: string; origin?: string; site?: string } = {}) => shop(new Request(ORIGIN + path, {
  method: init.method || 'GET',
  headers: { 'content-type': 'application/json', ...(init.auth ? { authorization: `Bearer ${init.auth}` } : {}), ...(init.cookie ? { cookie: init.cookie } : {}),
    ...(init.origin ? { origin: init.origin } : {}), ...(init.site ? { 'sec-fetch-site': init.site } : {}) },
  ...(init.raw !== undefined ? { body: init.raw } : init.body !== undefined ? { body: JSON.stringify(init.body) } : {}),
}), env, new URL(ORIGIN + path));
const GOOD = { samplesOnShop: false, heroSeconds: 7, season: 'christmas', flags: { 'lsv-000003': { star: true }, 'lsv-000001': { panel: true, star: false }, 'cot-prairie': { panel: true } } };

test('strict validation: the whole document, known keys, values in range, shop product ids', () => {
  const ok = validateShopSettings(GOOD);
  assert.ok(ok.ok);
  assert.deepEqual(ok.ok && ok.value, { samplesOnShop: false, heroSeconds: 7, season: 'christmas', flags: { 'lsv-000003': { star: true }, 'lsv-000001': { panel: true }, 'cot-prairie': { panel: true } } });
  const bad: [unknown, RegExp][] = [
    [null, /object/], [[], /object/], [{ ...GOOD, extra: 1 }, /unknown setting: extra/], [{ ...GOOD, samplesOnShop: 'no' }, /samplesOnShop/],
    [{ ...GOOD, heroSeconds: 4 }, /5 to 30/], [{ ...GOOD, heroSeconds: 31 }, /5 to 30/], [{ ...GOOD, heroSeconds: 10.5 }, /whole number/], [{ ...GOOD, heroSeconds: '10' }, /whole number/],
    [{ ...GOOD, season: 'xmas' }, /season must be one of/], [{ ...GOOD, flags: [] }, /flags must be an object/], [{ ...GOOD, flags: { 'Bad Id': { star: true } } }, /not a product id/],
    [{ ...GOOD, flags: { x: { star: 'yes' } } }, /star of x must be true or false/], [{ ...GOOD, flags: { x: { pinned: true } } }, /unknown flag pinned/],
    [{ ...GOOD, flags: Object.fromEntries(Array.from({ length: 601 }, (_, i) => [`p-${i}`, { star: true }])) }, /at most 600/], [{ ...GOOD, updated: 5 }, /updated/],
    [{ samplesOnShop: true, heroSeconds: 10, season: 'auto' }, /flags/],
  ];
  for (const [v, why] of bad) { const r = validateShopSettings(v); assert.ok(!r.ok && why.test(r.error), `${JSON.stringify(v).slice(0, 60)} -> ${!r.ok && r.error}`); }
  // the lenient reader (stored rows, baked files) clamps instead
  assert.deepEqual(parseShopSettings('{"heroSeconds":99,"season":"x","flags":{"A":{"star":true},"b":{"star":1}}}'), { samplesOnShop: true, heroSeconds: 30, season: 'auto', flags: {} });
  assert.equal(parseShopState({ samplesOnShop: true, star: ['ok-1', 'Bad', 3], heroSeconds: 2 })?.heroSeconds, 5);
  assert.deepEqual(parseShopState({ samplesOnShop: true, star: ['ok-1', 'Bad', 3] })?.star, ['ok-1']);
  assert.equal(parseShopState({ star: [] }), null);
});

test('GET /api/shop-state: defaults before the first save, tiny, public, cached a minute', async () => {
  const r = await call('/api/shop-state');
  assert.equal(r.status, 200);
  assert.equal(r.headers.get('cache-control'), 'public, max-age=60');
  assert.deepEqual(await r.json(), { v: 0, samplesOnShop: true, heroSeconds: 12, season: 'auto', star: [], panel: [], ...LEAD() });
  assert.equal((await call('/api/shop-state', { method: 'POST', body: {} })).status, 405);
});

test('the owner API: owner only, same origin, strict, 32 KB cap, a save made meanwhile wins', async () => {
  assert.equal((await call('/api/admin/shop-settings')).status, 401);
  assert.equal((await call('/api/admin/shop-settings', { method: 'PUT', body: GOOD })).status, 401);
  assert.equal((await call('/api/admin/shop-settings', { method: 'PUT', body: GOOD, auth: 'wrong' })).status, 401);
  assert.equal((await call('/api/admin/shop-settings', { method: 'PUT', body: GOOD, auth: KEY, origin: 'https://evil.test' })).status, 403);
  assert.equal((await call('/api/admin/shop-settings', { method: 'PUT', body: GOOD, auth: KEY, site: 'cross-site' })).status, 403);
  const first = await call('/api/admin/shop-settings', { auth: KEY });
  assert.deepEqual(await first.json(), { settings: { samplesOnShop: true, heroSeconds: 12, season: 'auto', flags: {} }, updated: '' });
  assert.equal((await call('/api/admin/shop-settings', { method: 'PUT', raw: '{bad', auth: KEY })).status, 400);
  const invalid = await call('/api/admin/shop-settings', { method: 'PUT', body: { ...GOOD, heroSeconds: 60 }, auth: KEY });
  assert.equal(invalid.status, 400);
  assert.match((await invalid.json()).error, /5 to 30/);
  const huge = { ...GOOD, flags: Object.fromEntries(Array.from({ length: 500 }, (_, i) => [`fabric-with-a-very-long-product-id-${i}`, { star: true, panel: true }])) };
  assert.ok(JSON.stringify(huge).length > SHOP_SETTINGS_MAX);
  assert.equal((await call('/api/admin/shop-settings', { method: 'PUT', body: huge, auth: KEY })).status, 413);
  // the admin says which version it edited ('' = none saved yet)
  const saved = await call('/api/admin/shop-settings', { method: 'PUT', body: { ...GOOD, updated: '' }, auth: KEY });
  assert.equal(saved.status, 200);
  const s1 = await saved.json() as { settings: unknown; updated: string };
  assert.match(s1.updated, /^\d{4}-\d\d-\d\dT/);
  const stale = await call('/api/admin/shop-settings', { method: 'PUT', body: { ...GOOD, heroSeconds: 12, updated: '' }, auth: KEY });
  assert.equal(stale.status, 409);
  await new Promise(r => setTimeout(r, 5));
  const next = await call('/api/admin/shop-settings', { method: 'PUT', body: { ...GOOD, heroSeconds: 12, updated: s1.updated }, auth: KEY });
  assert.equal(next.status, 200);
  // the public view: product ids only, the save time, the catalogue version
  sqlite.exec("INSERT INTO apparel_seq (name, value) VALUES ('published', 4) ON CONFLICT(name) DO UPDATE SET value = 4");
  const pub = await (await call('/api/shop-state')).json() as Record<string, unknown>;
  assert.deepEqual({ ...pub, u: typeof pub.u }, { v: 4, samplesOnShop: false, heroSeconds: 12, season: 'christmas', star: ['lsv-000003'], panel: ['lsv-000001', 'cot-prairie'], u: 'string', ...LEAD('christmas') });
  assert.doesNotMatch(JSON.stringify(pub), /flags|updated/);
  // the advisor reads the same switches (kept a minute in the isolate)
  assert.equal((await shopSettings(env)).heroSeconds, 12);
});

test('the owner signed in with the PIN saves from the admin (session cookie, same origin)', async () => {
  const signIn = await ownerSession(new Request(ORIGIN + '/api/admin/session', { method: 'POST', headers: { origin: ORIGIN, 'content-type': 'application/json' }, body: JSON.stringify({ pin: '4826' }) }), env);
  assert.equal(signIn.status, 200);
  const cookie = /linore_owner=[0-9a-f]{64}/.exec(signIn.headers.get('set-cookie') || '')![0];
  const got = await (await call('/api/admin/shop-settings', { cookie, origin: ORIGIN })).json() as { updated: string };
  const r = await call('/api/admin/shop-settings', { method: 'PUT', body: { ...GOOD, samplesOnShop: true, updated: got.updated }, cookie, origin: ORIGIN });
  assert.equal(r.status, 200);
  assert.equal((await call('/api/admin/shop-settings', { method: 'PUT', body: GOOD, cookie, origin: 'https://evil.test' })).status, 403);
  assert.equal((await call('/api/admin/shop-settings', { method: 'PUT', body: GOOD, cookie: 'linore_owner=' + '0'.repeat(64), origin: ORIGIN })).status, 401);
});

// ---------- the rules ----------
const item = (id: string, o: Partial<ShopItem> = {}): ShopItem => ({ id, seasons: ['spring', 'summer'], ...o });
const ITEMS = [item('r1', { real: true, model: true }), item('r2', { real: true, model: true, seasons: ['winter'] }), item('r3', { real: true }), item('r4', { real: true, model: true, seasons: ['autumn', 'winter'] }),
  item('s1', { sample: true, model: true }), item('s2', { sample: true, model: true, seasons: ['winter'] })];
const st = (o: Partial<{ samplesOnShop: boolean; star: string[]; panel: string[] }> = {}) => ({ samplesOnShop: true, star: [], panel: [], ...o });
const ids = (xs: { id: string }[]) => xs.map(x => x.id);

test('model panel rotation: ticked, else starred with a model, else the real fabrics with a model (season first), samples only without real fabrics', () => {
  assert.deepEqual(ids(panelList(ITEMS, st({ panel: ['s1', 'r3'] }), null)), ['r3', 's1'], 'ticked, shop order, even without a model');
  assert.deepEqual(ids(panelList(ITEMS, st({ panel: ['s1'], samplesOnShop: false }), null)), ['r1', 'r2', 'r4'], 'a ticked sample leaves with the samples');
  assert.deepEqual(ids(panelList(ITEMS, st({ star: ['r4', 'r3'] }), null)), ['r4'], 'starred ones that have a model');
  assert.deepEqual(ids(panelList(ITEMS, st(), 'christmas')), ['r2', 'r4', 'r1'], 'winter first at Christmas');
  assert.deepEqual(ids(panelList(ITEMS, st(), 'spring')), ['r1', 'r2', 'r4']);
  assert.deepEqual(ids(panelList(ITEMS, st(), null)), ['r1', 'r2', 'r4']);
  assert.deepEqual(ids(panelList(ITEMS.filter(x => !x.model || x.sample), st(), null)), ['r3'], 'real fabrics without a model: their photos');
  assert.deepEqual(ids(panelList(ITEMS.filter(x => x.sample), st(), 'christmas')), ['s2', 's1'], 'no real fabric: the samples');
});

test('"Our favourites": every starred product, filled to four by the season, then the other real fabrics', () => {
  assert.deepEqual(ids(favouriteList(ITEMS, st({ star: ['s1', 'r1', 'r3', 'r4', 's2'] }), 'christmas')), ['r1', 'r3', 'r4', 's1', 's2']);
  assert.deepEqual(ids(favouriteList(ITEMS, st({ star: ['r3'] }), 'christmas')), ['r3', 'r2', 'r4', 'r1']);
  assert.deepEqual(ids(favouriteList(ITEMS, st(), null)), ['r1', 'r2', 'r3', 'r4']);
  assert.deepEqual(ids(favouriteList(ITEMS, st({ star: ['s1'], samplesOnShop: false }), 'christmas')), ['r2', 'r4', 'r1', 'r3']);
  assert.deepEqual(ids(favouriteList(ITEMS.filter(x => x.sample), st(), 'christmas')), ['s2', 's1']);
  assert.deepEqual(ids(starFirst([{ id: 'a' }, { id: 'b' }, { id: 'c' }, { id: 'd' }], ['d', 'b'])), ['b', 'd', 'a', 'c'], 'stable: shop order inside each group');
});

test('the season: automatic by the calendar, a chosen one wins on any date, none shows none', () => {
  assert.equal(seasonEvent('auto', '2026-12-10'), 'christmas');
  assert.equal(seasonEvent('auto', '2026-08-10'), null);
  assert.equal(seasonEvent('spring', '2026-12-10'), 'spring');
  assert.equal(seasonEvent('none', '2026-12-10'), null);
  assert.deepEqual(eventFor('spring', '2026-12-10'), { id: 'spring', from: '2027-03-20', to: '2027-04-10' });
  assert.equal(eventFor('christmas', '2026-12-10')?.to, '2026-12-26');
  assert.ok(sameShop(shopState(parseShopSettings(GOOD), 1), shopState(parseShopSettings(GOOD), 9, undefined, 'x')));
});

// ---------- the first scripts of every page, in a fake DOM ----------
function fakePage(stored: unknown, season = 'auto') {
  const attrs: Record<string, string> = { 'data-season': season }, style = { textContent: 'baked' };
  const html = { className: '', setAttribute: (k: string, v: string) => { attrs[k] = v; }, getAttribute: (k: string) => attrs[k] ?? null };
  const g = globalThis as Record<string, unknown>;
  g.document = { documentElement: html, getElementById: (id: string) => id === 'ln-star' ? style : null, querySelectorAll: () => [], cookie: '', referrer: '' };
  g.localStorage = { getItem: () => stored === undefined ? null : JSON.stringify(stored) };
  g.window = g;
  return { html, attrs, style };
}
const BAKED = { v: 1, samplesOnShop: true, heroSeconds: 10, season: 'auto' as const, star: ['lsv-900001'], panel: [], u: '2026-12-02T10:00:00.000Z' };

test('the first script applies the remembered state before the first paint when it is newer than the baked one', () => {
  const run = (stored: unknown) => { const p = fakePage(stored); new Function(stateScript(BAKED))(); return { ...p, shop: (globalThis as Record<string, unknown>).lnShop as typeof BAKED }; };
  let p = run(undefined);
  assert.equal(p.html.className, '');
  assert.equal(p.attrs['data-season'], 'auto');
  assert.equal(p.style.textContent, '.results .grid:not(.dom-ordered)>[data-id="lsv-900001"]{order:-1}');
  p = run({ at: 1, s: { ...BAKED, samplesOnShop: false, season: 'none', star: ['b-2', 'a-1', 'bad id"]{'], u: '2026-12-02T11:00:00.000Z' } });
  assert.equal(p.html.className, ' no-samples');
  assert.equal(p.attrs['data-season'], 'none');
  assert.equal(p.style.textContent, '.results .grid:not(.dom-ordered)>[data-id="b-2"],.results .grid:not(.dom-ordered)>[data-id="a-1"]{order:-1}');
  // remembered before the owner's last save (older than the bake): the page keeps the baked state
  p = run({ at: 1, s: { ...BAKED, samplesOnShop: false, u: '2026-12-01T09:00:00.000Z' } });
  assert.equal(p.html.className, '');
  assert.equal(p.shop.samplesOnShop, true);
  p = run('not json at all');
  assert.equal(p.html.className, '');
});

test('the seasonal card script: the owner\'s season wins, none shows nothing, a chosen one shows on any date', () => {
  const wrap = (ev: string, from: string, to: string) => ({ hidden: true, className: 'at-fact at-fact-ev', getAttribute: (k: string) => ({ 'data-ev': ev, 'data-from': from, 'data-to': to } as Record<string, string>)[k] });
  const run = (season: string, wraps: ReturnType<typeof wrap>[]) => {
    const p = fakePage(undefined, season), g = globalThis as Record<string, unknown>;
    (g.document as Record<string, unknown>).querySelectorAll = () => wraps;
    g.location = { search: '', origin: ORIGIN }; g.performance = { getEntriesByType: () => [] };
    new Function(POSTER_JS)();
    return p.html.className;
  };
  const today = new Date(), iso = (d: Date) => d.toISOString().slice(0, 10), y = today.getFullYear();
  const on = wrap('christmas', iso(new Date(today.getTime() - 864e5)), iso(new Date(today.getTime() + 864e5))), spring = wrap('spring', `${y + 1}-03-20`, `${y + 1}-04-10`);
  assert.equal(run('auto', [on, spring]), ' ev-christmas');
  assert.ok(!on.hidden, 'the card of the day opens');
  on.hidden = true;
  assert.equal(run('none', [on, spring]), '');
  assert.ok(on.hidden);
  assert.equal(run('spring', [on, spring]), ' ev-spring');
  assert.ok(!spring.hidden && on.hidden);
  assert.equal(run('blackfriday', [on]), ' ev-blackfriday', 'the theme follows even when the page has no card for it');
});

test('a preview link of Black Friday or the sales shows them only with their line in the page (a real reduction)', () => {
  const wrap = (ev: string) => ({ hidden: true, className: 'at-fact at-fact-ev', getAttribute: (k: string) => ({ 'data-ev': ev, 'data-from': '2026-11-22', 'data-to': '2026-12-26' } as Record<string, string>)[k] });
  const run = (search: string, wraps: ReturnType<typeof wrap>[]) => {
    const p = fakePage(undefined, 'christmas'), g = globalThis as Record<string, unknown>;
    (g.document as Record<string, unknown>).querySelectorAll = () => wraps;
    g.location = { search, origin: ORIGIN }; g.performance = { getEntriesByType: () => [] };
    new Function(POSTER_JS)();
    return p.html.className;
  };
  const xmas = wrap('christmas'), bf = wrap('blackfriday');
  assert.equal(run('?event=blackfriday&day=2026-11-27', [xmas]), '', 'no price dropped, so no line: not even the Black Friday colours');
  assert.ok(xmas.hidden, 'and no other season takes the preview\'s place');
  for (const id of ['sales', 'summersales']) assert.equal(run(`?event=${id}&day=2026-11-27`, [xmas]), '', id);
  assert.equal(run('?event=blackfriday&day=2026-11-27', [xmas, bf]), ' ev-blackfriday', 'a real reduction: its line is in the page');
  assert.ok(!bf.hidden && xmas.hidden);
  bf.hidden = true;
  assert.equal(run('?event=spring&day=2026-11-27', [xmas]), ' ev-spring', 'a calendar season previews its look even when the owner switched it off (no line)');
  assert.equal(run('?event=christmas&day=2026-11-27', [xmas]), ' ev-christmas');
  assert.ok(!xmas.hidden);
});

test('the favourites script (before the first paint) follows exactly the rule of favouriteList', () => {
  const g = globalThis as Record<string, unknown>, SEAS = ['spring', 'summer', 'autumn', 'winter'], EVS = ['', 'christmas', 'blackfriday', 'sales', 'spring'];
  let seed = 7; const rnd = (n: number) => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed % n; };
  for (let run = 0; run < 300; run++) {
    const items = Array.from({ length: 3 + rnd(7) }, (_, i) => { const real = rnd(3) > 0; return { id: `p-${i}`, real: real || undefined, sample: !real || undefined, seasons: SEAS.filter(() => rnd(2) > 0), fam: ['velours', 'satin', 'peach', ''][rnd(4)] }; });
    const state = { samplesOnShop: rnd(4) > 0, star: items.filter(() => rnd(3) === 0).map(x => x.id).reverse(), panel: [] as string[], season: (['auto', 'none', 'christmas', 'spring', 'sales', 'blackfriday'] as const)[rnd(6)], lead: [[], ['velours'], ['satin', 'peach']][rnd(3)] };
    const baked = EVS[rnd(EVS.length)], ev = state.season === 'none' ? null : state.season !== 'auto' ? state.season : (baked || null);
    const cells = items.map((x, n) => ({ id: x.id, hidden: rnd(2) > 0, a: { 'data-fav': x.id, 'data-n': String(n), 'data-se': x.seasons.join(' '), 'data-fam': x.fam, ...(x.real ? { 'data-r': '1' } : {}), ...(x.sample ? { 'data-sample': '1' } : {}) } as Record<string, string>,
      getAttribute(k: string) { return this.a[k] ?? null; }, hasAttribute(k: string) { return k in this.a; } }));
    const children = [...cells].sort(() => rnd(3) - 1), list = { children, appendChild(c: typeof cells[0]) { children.splice(children.indexOf(c), 1); children.push(c); } };
    g.document = { currentScript: { previousElementSibling: { querySelector: () => list, getAttribute: (k: string) => k === 'data-ev' ? baked : null } } };
    g.window = g; g.lnShop = state;
    new Function(FAV_JS)();
    const want = favouriteList(items, state, ev as never).map(x => x.id);
    assert.deepEqual(children.filter(c => !c.hidden).map(c => c.id), want, JSON.stringify({ items, state, baked }));
    assert.deepEqual(children.slice(0, want.length).map(c => c.id), want, 'shown first, in order');
  }
});

// ---------- the advisor ----------
test('the advisor: starred fabrics first and marked, the owner\'s season, no sample once they are off', () => {
  const p = (id: string, o: Partial<ProductPublic> = {}) => ({ id, name: { fr: id }, material: 'cotton', type: 'poplin', composition: [], priceMinor: 900, unit: 'm', minCm: 50, widthCm: 140, uses: ['dress'], seasons: ['summer'], variants: [{ id: `${id}-1`, colour: 'bleu', stock: 'in' }], status: 'published', ...o }) as unknown as ProductPublic;
  const ps = [p('real-a', { real: true }), p('real-b', { real: true, seasons: ['winter'] }), p('sample-c', { sample: true })];
  const lines = (s: string) => s.split('\n').filter(x => /^[a-z-]+ \| /.test(x));
  const prompt = system(ps, [], 'fr', 'FR', '2026-08-10', false, { season: 'christmas', flags: { 'real-b': { star: true } } });
  assert.deepEqual(lines(prompt).map(x => x.split(' | ')[0]), ['real-b', 'real-a', 'sample-c']);
  assert.match(lines(prompt)[0], /\| OUR OWN FABRIC, FAVOURITE \|/);
  assert.match(prompt, /Current shop event: Christmas gifts and party fabrics; fabrics whose seasons include winter suit it best\./);
  assert.match(prompt, /Lines marked FAVOURITE are the owner's highlighted fabrics/);
  assert.doesNotMatch(system(ps, [], 'fr', 'FR', '2026-12-10', false, { season: 'none', flags: {} }), /Current shop event|FAVOURITE/);
  assert.match(system(ps, ['sample-c'], 'fr', 'FR', '2026-12-10'), /Current shop event: Christmas/, 'without settings: the calendar');
});

// ---------- the build, with the owner's settings baked ----------
const DIR = '.real-test/ws1b', FIX = join(DIR, 'fixture'), OUT = join(DIR, 'site');
rmSync(DIR, { recursive: true, force: true });
mkdirSync(FIX, { recursive: true });
cpSync('tests/fixtures/real/media', join(FIX, 'media'), { recursive: true });
const fixture = JSON.parse(readFileSync('tests/fixtures/real/catalogue.json', 'utf8'));
fixture.settings = { samplesOnShop: true, heroSeconds: 7, season: 'spring', flags: { 'lsv-900002': { star: true }, 'cot-prairie': { star: true } } };
fixture.settingsUpdated = '2026-12-02T10:00:00.000Z';
writeFileSync(join(FIX, 'catalogue.json'), JSON.stringify(fixture));
execFileSync(process.execPath, ['--no-warnings', 'scripts/build.ts', `--real=${FIX}`, `--out=${OUT}`, '--sample-models=none'], { stdio: 'pipe' });
const read = (f: string) => readFileSync(join(OUT, f), 'utf8');
const cardIds = (html: string) => [...html.matchAll(/<article class="card[^"]*"[^>]*data-id="([^"]+)"/g)].map(m => m[1]);

test('baked: the shop state file, the first script and its hash in the CSP', () => {
  const state = JSON.parse(read('data/shop-state.json'));
  assert.deepEqual(state, { v: 1, samplesOnShop: true, heroSeconds: 7, season: 'spring', star: ['lsv-900002', 'cot-prairie'], panel: [], u: '2026-12-02T10:00:00.000Z', ...LEAD('spring') });
  const home = read('fr/index.html'), js = stateScript(state);
  assert.ok(home.includes(`<style id="ln-star">.results .grid:not(.dom-ordered)>[data-id="lsv-900002"],.results .grid:not(.dom-ordered)>[data-also~="lsv-900002"],.results .grid:not(.dom-ordered)>[data-id="cot-prairie"],.results .grid:not(.dom-ordered)>[data-also~="cot-prairie"]{order:-1}</style><script>${js}</script>`));
  const csp = /Content-Security-Policy: (.+)/.exec(read('_headers'))![1];
  for (const s of [js, POSTER_JS, FAV_JS]) assert.ok(csp.includes(`'sha256-${createHash('sha256').update(s).digest('base64')}'`));
  assert.ok(home.includes(`<script>${POSTER_JS}</script>`));
});

// Owner's order of 10 Dec 2026 (« fabric first, everywhere », tests/fabric-first.test.ts FF3): the panel shows the fabric
// big and preloaded, its sewing idea in the corner bubble, one tap away.
test('baked: the home panel replaces the 3D drape, the fabric big, sized and preloaded, the sewing idea one tap away in the bubble', () => {
  const home = read('fr/index.html');
  assert.doesNotMatch(home, /data-drape-hero|dh-canvas/);
  const panel = /<div class="mp" data-model-panel data-secs="7"[\s\S]*?<\/script><\/div>/.exec(home)![0];
  const data = JSON.parse(/<script type="application\/json" data-mp-items>([\s\S]*?)<\/script>/.exec(panel)![1]);
  // starred with a model first (the fixture's real fabrics have their model; the starred sample has none)
  assert.deepEqual(data.list, ['lsv-900002']);
  assert.deepEqual(data.items.map((x: { id: string }) => x.id), ['lsv-900001', 'lsv-900002', 'cot-prairie']);
  const first = data.items[1];
  assert.equal(first.kind, 'photo');
  assert.ok(first.model?.img.src, 'its sewing idea waits in the bubble');
  // it paints from its small copy, preloaded; the full picture follows once the page has loaded (client/model-panel.ts)
  assert.match(panel, new RegExp(`<img src="${first.img.thumb.src}" data-srcset="${first.img.thumb.src} ${first.img.thumb.w}w, ${first.img.src} ${first.img.w}w" alt="[^"]+" width="${first.img.w}" height="${first.img.h}" class="mp-fab" fetchpriority="high">`));
  assert.match(home, new RegExp(`<link rel="preload" as="image" href="${first.img.thumb.src}" fetchpriority="high">`));
  assert.match(panel, /<span class="mp-mark mp-mark-real" data-mp-mark>Le tissu<\/span>/);
  assert.match(panel, /<button type="button" class="mp-real mp-bubble" data-mp-bubble aria-pressed="false" aria-label="Voir l’idée couture : [^"]+" hidden><img data-src="\/media\/[^"]+-thumb\.\w+"[^>]*><span>Idée couture<\/span><\/button>/);
  assert.match(panel, /Tissu vendu non cousu, au mètre/);
  assert.match(panel, /<a class="btn btn-primary mp-go" href="\/fr\/tissu\/[^"]+\/(\?g=[a-z]+)?" data-mp-link>Choisir ma longueur<\/a>/);
  assert.equal((panel.match(/btn-primary/g) || []).length, 1, 'the hero has one primary button: choose my length');
  // one product in the rotation here (the starred one with a model): no buttons; labels in six languages
  assert.doesNotMatch(panel, /data-mp-pause|mp-dots/);
  const see = { fr: 'Choisir ma longueur', en: 'Choose my length', es: 'Elegir mi largo', de: 'Meine Länge wählen', it: 'Scegli la lunghezza', ar: 'اختيار الطول' };
  for (const [l, word] of Object.entries(see)) {
    const h = read(`${l}/index.html`);
    assert.match(h, /data-model-panel data-secs="7" role="region" aria-roledescription="[^"]+" aria-label="[^"]{3,}">/, l);
    assert.ok(h.includes(`data-mp-link>${word}</a>`), l);
  }
});

test('baked: "Our favourites" first under the hero (stars, then the season), the selection goes on without repeating them', () => {
  const home = read('fr/index.html');
  const favs = /<section class="wrap favs-band"[\s\S]*?<\/section>/.exec(home)![0];
  const cells = [...favs.matchAll(/<div role="listitem" data-fav="([^"]+)"([^>]*)>/g)].map(m => ({ id: m[1], sample: / data-sample="1"/.test(m[2]), hidden: / hidden$/.test(m[2]) }));
  assert.match(favs, /data-favs data-ev="spring"/, 'the season of the build for the script before the first paint');
  assert.ok(home.includes(`</section><script>${FAV_JS}</script>`));
  // the two starred ones in shop order, then the season's real fabric (Alpha suits spring) to fill
  assert.deepEqual(cells.filter(c => !c.hidden).map(c => c.id), ['lsv-900002', 'cot-prairie', 'lsv-900001']);
  assert.ok(cells.find(c => c.id === 'cot-prairie')!.sample);
  assert.match(favs, /<h2 id="favs-h">Nos coups de cœur<\/h2>/);
  assert.ok(home.indexOf('favs-band') < home.indexOf('picks-band'));
  const picks = /<section class="picks-band"[\s\S]*?<\/section>/.exec(home)![0];
  assert.ok(!cardIds(picks).some(id => cells.some(c => !c.hidden && c.id === id)));
});

test('baked: listings keep shop order in the page, the stars lead them by CSS (no layout shift), samples carry their marks', () => {
  const list = read('fr/tissus/index.html');
  assert.deepEqual(cardIds(list).slice(0, 2), ['lsv-900001', 'lsv-900002']);
  assert.ok(list.includes('<style id="ln-star">.results .grid:not(.dom-ordered)>[data-id="lsv-900002"]'));
  const sample = cardIds(list).filter(id => !id.startsWith('lsv-'));
  assert.equal([...list.matchAll(/<article class="card"[^>]*data-sample="1"/g)].length, sample.length);
  // menu entries, home tiles and filters that only samples fill go with them
  const home = read('fr/index.html');
  assert.match(home, /<li data-sample="1"><a href="\/fr\/tissus\/coton\/">/);
  assert.doesNotMatch(home, /<li data-sample="1"><a href="\/fr\/projets\/robe\/">/, 'the real fabrics are made for dresses: the entry stays');
  assert.match(list, /<label class="check" data-sample="1"><input type="checkbox" name="mat" value="cotton">/);
  // a sample's own page and a list only samples fill have the notice shown once samples are off
  const c = JSON.parse(read('data/catalog.json'));
  const cotPage = read(`fr/${c.fabricSeg.fr}/${c.paths['fr:cot-prairie']}/index.html`);
  assert.match(cotPage, /<section class="buy"><div class="sample-off" data-sample-off role="note"><p>Ce tissu d’exemple n’est plus proposé\.<\/p><a class="btn btn-primary" href="\/fr\/tissus\/">Découvrir nos tissus<\/a><\/div>/);
  assert.match(read('fr/tissus/coton/index.html'), /data-sample-off[^>]*><p>Ces tissus d’exemple ne sont plus proposés\./);
  assert.doesNotMatch(read(`fr/${c.fabricSeg.fr}/${c.paths['fr:lsv-900001']}/index.html`), /data-sample-off/);
  const css = readFileSync(join(OUT, 'css/site.css'), 'utf8');
  assert.match(css, /html\.no-samples \[data-sample\]\{display:none!important\}/);
});

test('baked: a season the owner chose has its line in the page whatever the date (no card opens over the page)', () => {
  const home = read('fr/index.html');
  assert.match(home, /<a class="at-fact at-fact-ev" data-season-msg data-ev="spring" data-from="\d{4}-03-20" data-to="\d{4}-04-10" hidden/);
});

test('the January stage: the planned sale and the confirmed costs are checked strictly and never reach the public state', () => {
  const base = { samplesOnShop: false, heroSeconds: 12, season: 'auto', flags: {} };
  const planned = { id: 'janvier', name: '−20 %', pct: 20, days: 14, ids: ['at-000001'] };
  const ok = validateShopSettings({ ...base, planned, costChecked: { 'at-000001': '2026-12-04' } });
  assert.ok(ok.ok && ok.value.planned?.days === 14 && ok.value.costChecked?.['at-000001'] === '2026-12-04');
  assert.equal(validateShopSettings({ ...base, planned: { ...planned, days: 31 } }).ok, false, 'at most 30 days');
  assert.equal(validateShopSettings({ ...base, costChecked: { 'at-000001': 'yesterday' } }).ok, false, 'a real day');
  assert.doesNotMatch(JSON.stringify(shopState(parseShopSettings({ ...base, planned, costChecked: { 'at-000001': '2026-12-04' } }), 1, undefined, 'u', '2026-12-04')), /planned|costChecked|janvier/);
});
