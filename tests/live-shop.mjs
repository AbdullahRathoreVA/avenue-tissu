// The owner's shop switches end to end, against the real Worker (local: wrangler dev with a THROWAWAY owner key and PIN
// and a local copy of the database; never .dev.vars). The owner signs in with the PIN, the Products page lists the real
// fabrics first with their item numbers, a star, a model panel tick and the shop settings; saving reaches
// GET /api/shop-state and the shop follows it without a deploy; "Find by item number" opens the editor, which shows the
// item number and colour SKUs read-only and keeps on save what it does not show (translations, swatch colours, stock).
// Run: BASE=http://127.0.0.1:8791 KEY=<test owner key> PIN=<test owner PIN> PW_MODULE=.../playwright/index.mjs node tests/live-shop.mjs
import { pinLang } from './lang-pin.mjs';
const BASE = process.env.BASE || 'http://127.0.0.1:8791', KEY = process.env.KEY, PIN = process.env.PIN;
const pw = await import(process.env.PW_MODULE || 'file:///D:/projects/gridline-sports/node_modules/playwright/index.mjs');
if (!KEY || !PIN) throw new Error('KEY and PIN (the throwaway owner key and PIN of this local worker) are needed');
const results = [];
const check = async (name, fn) => { try { const n = await fn(); results.push(`PASS ${name}${n ? ` · ${n}` : ''}`); } catch (e) { results.push(`FAIL ${name}: ${String(e.message || e).split('\n')[0]}`); } };
const api = async (path, { method = 'GET', body } = {}) => {
  const r = await fetch(BASE + path, { method, headers: { authorization: `Bearer ${KEY}`, ...(body ? { 'content-type': 'application/json' } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
  return { status: r.status, json: await r.json().catch(() => ({})) };
};
const state = async () => (await fetch(`${BASE}/api/shop-state`, { cache: 'no-store' })).json();
const SHOTS = process.env.SHOTS || 'D:/.tmp/live-shop';
const before = await api('/api/admin/shop-settings');
const b = pinLang(await pw.chromium.launch({ channel: 'chrome' }));
const admin = await b.newContext({ viewport: { width: 1366, height: 900 }, locale: 'en-GB' });
await admin.addInitScript(() => localStorage.setItem('linore.adminLang', 'en'));
const a = await admin.newPage(), errs = [];
a.on('pageerror', e => errs.push(e.message));
let designs = [];

await check('owner signs in with the PIN; the Products page lists the real fabrics first with item numbers, star and model panel', async () => {
  await a.goto(`${BASE}/admin/`);
  await a.fill('input[name=pin]', PIN); await a.locator('[data-login] button').click();
  await a.waitForSelector('.side');
  await a.evaluate(() => { location.hash = '#/products'; });
  await a.waitForSelector('#real-h');
  designs = (await api('/api/admin/designs')).json.designs.filter(d => /^LSV-\d{6}$/.test(d.reference) && !d.draft.archived);
  const refs = await a.locator('#real-h + p + .tbl tbody .ref').allInnerTexts();
  if (refs.length < designs.length || refs[0] !== 'LSV-000001') throw new Error(`${refs.length} rows, first ${refs[0]}`);
  if (await a.locator('.star-btn[disabled]').count()) throw new Error('the owner cannot use the stars');
  await a.screenshot({ path: `${SHOTS}/admin-products-owner.png` });
  return `${refs.length} real fabrics, ${await a.locator('.star-btn').count()} stars`;
});
await check('the star and the model panel tick reach GET /api/shop-state at once', async () => {
  await a.locator('.star-btn[data-id="lsv-000009"]').click();
  await a.waitForSelector('.star-btn[data-id="lsv-000009"][aria-pressed="true"]');
  await a.locator('input[data-flag="panel"][data-id="lsv-000003"]').check();
  await a.waitForFunction(() => /model panel/.test(document.querySelector('[data-flag-msg]')?.textContent || ''));
  const s = await state();
  if (s.star.join() !== 'lsv-000009' || s.panel.join() !== 'lsv-000003') throw new Error(JSON.stringify(s));
  return `star ${s.star}, panel ${s.panel}`;
});
await check('shop settings: samples off, 6 seconds, no season; saved for the shop without a deploy', async () => {
  await a.locator('input[name=samplesOnShop]').uncheck();
  await a.fill('input[name=heroSeconds]', '6');
  await a.selectOption('select[name=season]', 'none');
  await a.locator('[data-shop-form] button[type=submit]').click();
  await a.waitForFunction(() => /Saved/.test(document.querySelector('[data-shop-msg]')?.textContent || ''));
  const s = await state();
  if (s.samplesOnShop !== false || s.heroSeconds !== 6 || s.season !== 'none') throw new Error(JSON.stringify(s));
  // a bad value is refused by the server, not guessed
  const bad = await api('/api/admin/shop-settings', { method: 'PUT', body: { samplesOnShop: false, heroSeconds: 99, season: 'none', flags: {} } });
  if (bad.status !== 400) throw new Error(`heroSeconds 99 -> ${bad.status}`);
  return JSON.stringify({ samplesOnShop: s.samplesOnShop, heroSeconds: s.heroSeconds, season: s.season });
});
await check('the shop follows: no sample, the ticked product on the model panel, no seasonal card, the star leads', async () => {
  const shop = await b.newContext({ viewport: { width: 1366, height: 900 }, locale: 'fr-FR' });
  await shop.addInitScript(() => { document.cookie = 'linore_noev=1; path=/'; localStorage.setItem('linore.consent', '{"v":1,"analytics":false,"marketing":false,"at":"2026-12-02"}'); });
  const p = await shop.newPage(), perrs = [];
  p.on('pageerror', e => perrs.push(e.message));
  await p.goto(`${BASE}/fr/`);
  await p.waitForFunction(() => document.documentElement.classList.contains('no-samples') && document.documentElement.dataset.season === 'none', null, { timeout: 8000 });
  await p.waitForFunction(() => /Rosiers/.test(document.querySelector('[data-mp-name]')?.textContent || ''), null, { timeout: 8000 });
  await p.goto(`${BASE}/fr/tissus/`);
  await p.waitForSelector('.results .grid.dom-ordered');
  const first = await p.locator('.results .card').first().getAttribute('data-id'), samples = await p.locator('.results .card[data-sample]:visible').count();
  await p.goto(`${BASE}/fr/`); await p.waitForSelector('[data-model-panel][data-ready]');
  const fav = await p.locator('[data-favs] [data-fav]:not([hidden])').first().getAttribute('data-fav');
  await p.screenshot({ path: `${SHOTS}/shop-home-after.png` });
  await shop.close();
  if (first !== 'lsv-000009' || fav !== 'lsv-000009' || samples) throw new Error(`first ${first}, favourite ${fav}, ${samples} samples`);
  if (perrs.length) throw new Error(perrs[0]);
  return 'Rosiers on the panel, Pois first in the list and the favourites, no sample';
});
await check('find by item number opens the editor; item number and colour SKUs read-only', async () => {
  await a.evaluate(() => { location.hash = '#/products'; }); await a.waitForSelector('[data-find]');
  await a.fill('[data-find] input[name=q]', 'lsv-000003-02');
  await a.locator('[data-find] button').click();
  await a.waitForSelector('[data-item-no]');
  const no = await a.locator('[data-item-no]').innerText(), skus = await a.locator('.fashion-colour .item-no output').allInnerTexts();
  if (no !== 'LSV-000003' || !skus.includes('LSV-000003-02')) throw new Error(`${no} ${skus.join(' ')}`);
  await a.screenshot({ path: `${SHOTS}/admin-editor-item-no.png` });
  return `${no}, ${skus.length} colour SKUs`;
});
await check('saving in the editor keeps what it does not show (translations, swatch colours, stock, cover, uses)', async () => {
  const d = designs.find(x => x.reference === 'LSV-000003'), was = d.draft;
  const [put] = await Promise.all([a.waitForResponse(r => r.url().includes(`/api/admin/designs/${d.id}`) && r.request().method() === 'PUT', { timeout: 15000 }),
    a.locator('[data-design] p.actions button.btn').first().click()]);
  if (put.status() !== 200) throw new Error(`save answered ${put.status()}`);
  const now = (await api(`/api/admin/designs/${d.id}`)).json.record.draft;
  const keep = x => JSON.stringify({ n: x.nameI18n, u: x.uses, c: x.cover, p: x.pattern, cc: x.compositionConfirmed, col: x.colours.map(c => [c.sku, c.hex, c.nameI18n, c.stock]) });
  if (keep(now) !== keep(was)) throw new Error(`lost: ${keep(was).slice(0, 120)} -> ${keep(now).slice(0, 120)}`);
  return 'nameI18n, uses, cover, pattern, compositionConfirmed, colours kept';
});
// put the settings back as they were
await api('/api/admin/shop-settings', { method: 'PUT', body: before.json.settings });
await b.close();
console.log(results.join('\n'));
if (errs.length) console.log('page errors:', errs.slice(0, 3).join(' | '));
process.exit(results.every(r => r.startsWith('PASS')) && !errs.length ? 0 : 1);
