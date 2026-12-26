// Real-browser journeys: customers (several personas, devices, languages) and owners (scenarios A to J).
// PW_MODULE=<playwright index.mjs> AXE=<axe.min.js> node tests/e2e.mjs   (uses the installed Chrome)
import { spawn, execFileSync } from 'node:child_process';
import { readFileSync, mkdirSync, writeFileSync, existsSync, cpSync, rmSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { randomBytes } from 'node:crypto';

const pw = await import(process.env.PW_MODULE ? pathToFileURL(process.env.PW_MODULE).href : 'playwright');
const AXE = process.env.AXE ? readFileSync(process.env.AXE, 'utf8') : null;
const PORT = Number(process.env.E2E_PORT || 4174), BASE = `http://localhost:${PORT}`, SHOTS = process.env.E2E_SHOTS || '.e2e';
mkdirSync(SHOTS, { recursive: true });
// the browser-only demonstration back office has no sign-in code since 5 Dec 2026: the journeys open it directly
const DEMO_SESSION = () => sessionStorage.setItem('linore.admin', JSON.stringify({ role: 'owner', name: 'Abdullah', at: Date.now() }));
const server = spawn(process.execPath, ['--no-warnings', 'scripts/serve.ts', String(PORT), 'dist'], { stdio: 'ignore' });
// the server never outlives the run, even when a step before the journeys throws (it held the port afterwards)
process.on('exit', () => server.kill());
// the first requests wait until it answers (about 0.4 s on an idle machine, over 1 s on a busy one)
for (const t0 = Date.now(); ; await new Promise(r => setTimeout(r, 100))) {
  try { if ((await fetch(`${BASE}/data/shop-state.json`)).ok) break; } catch { /* not listening yet */ }
  if (server.exitCode !== null || Date.now() - t0 > 20000) throw new Error(`the local server ${server.exitCode !== null ? 'stopped' : 'did not answer within 20 s'} (${BASE}; port in use?)`);
}
const browser = await pw.chromium.launch({ channel: 'chrome' });
// Journeys play a visitor who already closed the seasonal card (one tap in real life; test cookie linore_noev=1);
// journey 11 checks the card itself.
const fresh = browser.newContext.bind(browser);
browser.newContext = async (o = {}) => { const ctx = await fresh(o); await ctx.addInitScript(() => { document.cookie = 'linore_noev=1; path=/'; }); return ctx; };
const results = [];
// E2E_ONLY=<regular expression> runs only the journeys whose name matches (some journeys need an earlier one's order)
const ONLY = process.env.E2E_ONLY ? new RegExp(process.env.E2E_ONLY) : null;
const run = async (name, fn) => {
  if (ONLY && !ONLY.test(name)) return;
  const t0 = Date.now();
  try { const notes = await fn(); results.push({ name, ok: true, ms: Date.now() - t0, notes: notes || '' }); console.log(`PASS ${name} ${notes || ''}`); }
  catch (e) { results.push({ name, ok: false, ms: Date.now() - t0, notes: String(e.message || e).split('\n')[0] }); console.log(`FAIL ${name}: ${String(e.message || e).split('\n')[0]}`); }
};
const errorsOf = page => { const errs = []; page.on('pageerror', e => errs.push(e.message)); page.on('console', m => { if (m.type() === 'error' && !/fonts\.bunny|Failed to load resource/.test(m.text())) errs.push(m.text()); }); return errs; };
const noOverflow = async page => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1);
// the fabrics the shop sells in this build (the owner's real fabrics first, the sample fabrics only while the owner shows
// them) and the owner's switches as baked: journeys take their fabrics from here, never a fixed name that may be gone
const shopCat = await (await fetch(`${BASE}/data/catalog.json`)).json();
const bakedShop = await (await fetch(`${BASE}/data/shop-state.json`)).json();
const pdpOf = (l, p) => `/${l}/${shopCat.fabricSeg[l]}/${shopCat.paths[`${l}:${p.id}`]}/`;
const desktop = await browser.newContext({ viewport: { width: 1366, height: 900 }, locale: 'fr-FR' });
const page = await desktop.newPage();
const errs = errorsOf(page);
let orderNo = '', newId = '';

await run('1 Beginner (FR desktop): home → filter → product → length → basket → guest checkout → order in admin', async () => {
  await page.goto(`${BASE}/fr/`);
  await page.getByRole('button', { name: 'Tout accepter' }).click();
  await page.screenshot({ path: `${SHOTS}/01-home-desktop.png` });
  await page.locator('.site-header nav a[href="/fr/tissus/"]').first().click();
  await page.waitForURL(/\/fr\/tissus\/$/);
  // the colours are a filter of the left column since 5 Dec 2026 (the « Par couleur » row is gone); the shopper ticks the
  // first colour that some but not all of the shop's fabrics have (« sage » was a sample colour, gone with the samples)
  const cards = page.locator('.results .card:not([hidden])'), colsOf = cs => cs.map(c => c.dataset.col.split(' '));
  const all = await cards.evaluateAll(colsOf);
  const col = await page.locator('[data-filters] input[name=col]').evaluateAll((xs, all) => xs.map(x => x.value).find(v => { const n = all.filter(c => c.includes(v)).length; return n && n < all.length; }), all);
  if (!col) throw new Error('no colour narrows the list');
  await page.locator(`[data-filters] input[name=col][value=${col}]`).check();
  // the listing applies the choice (on a slow line once its script has arrived, journey 1b): the address carries it then
  await page.waitForFunction(c => new URLSearchParams(location.search).get('col')?.split(',').includes(c), col, { timeout: 10000 });
  const shownCols = await cards.evaluateAll(colsOf), shown = shownCols.length;
  if (!shown || shown !== all.filter(c => c.includes(col)).length || shownCols.some(c => !c.includes(col)) || !new URL(page.url()).searchParams.get('col')?.split(',').includes(col)) throw new Error(`${col}: ${shown} of ${all.length} fabrics shown, address ${page.url()}`);
  await page.screenshot({ path: `${SHOTS}/02-listing-filtered.png` });
  await page.locator('.results .card:not([hidden]) .card-title a').first().click();
  await page.waitForSelector('[data-buy]');
  await page.fill('#qty', '3'); await page.locator('#qty').dispatchEvent('input');
  await page.screenshot({ path: `${SHOTS}/03-product.png`, fullPage: false });
  await page.locator('[data-add]').click();
  await page.locator('.cart-btn').click();
  await page.waitForSelector('[data-app-root] .line');
  await page.locator('[data-app-root] .sum a.btn-wide').click();
  await page.waitForSelector('[data-co]');
  for (const [k, v] of [['email', 'camille.e2e@example.com'], ['first', 'Camille'], ['last', 'Test'], ['address', '12 rue de la Demo'], ['postcode', '75011'], ['city', 'Paris'], ['phone', '06 12 34 56 78']]) await page.fill(`#${k}`, v);
  await page.locator('[data-pay]').click();
  await page.waitForSelector('text=Demande de commande', { timeout: 8000 });
  orderNo = (await page.locator('[data-app-root] h2').innerText()).match(/LN-[\d-]+/)?.[0] || '';
  await page.screenshot({ path: `${SHOTS}/04-order-confirmed.png` });
  return `order ${orderNo}, ${shown} of ${all.length} fabrics in ${col}`;
});
await run('1b Slow line: what the shopper sets before the listing script arrives is kept (colour, use, « in stock », price, sort)', async () => {
  const p = await desktop.newPage(), errs1b = errorsOf(p), L = `${BASE}/fr/tissus/`;
  const cardsOf = () => p.locator('.results .card:not([hidden])').evaluateAll(cs => cs.map(c => ({ col: c.dataset.col.split(' '), uses: c.dataset.uses.split(' '), price: Number(c.dataset.price), out: c.dataset.stock === 'out' })));
  await p.goto(L); await p.waitForSelector('.results .grid.dom-ordered');
  const all = await cardsOf(), values = n => p.locator(`[data-filters] input[name=${n}]`).evaluateAll(xs => xs.map(x => x.value));
  // a colour that keeps some fabrics in stock but not all of them; the address brings one use (the home page's « find my
  // fabric » form) and the shopper ticks another
  const cols = await values('col'), uses = await values('use');
  const col = cols.find(v => all.filter(c => c.col.includes(v)).length < all.length && all.some(c => !c.out && c.col.includes(v)));
  const keep = all.filter(c => !c.out && c.col.includes(col)), u1 = uses.find(u => keep[0]?.uses.includes(u)), u2 = uses.find(u => u !== u1);
  if (!col || !u1 || !u2) throw new Error(`nothing to choose: colour ${col}, uses ${u1}, ${u2}`);
  // the listing script arrives 3 s late, as on a slow phone line; the shopper does not wait for it
  await p.route('**/client/listing.js', async r => { await new Promise(res => setTimeout(res, 3000)); await r.continue(); });
  await p.goto(`${L}?use=${u1}`, { waitUntil: 'commit' });
  const box = (n, v) => p.locator(`[data-filters] input[name=${n}][value="${v}"]`);
  await box('col', col).check(); await box('use', u2).check(); await box('stock', '1').check();
  await p.locator('[data-sort]').selectOption('asc');
  // the price slider shows when the fabrics have different prices (the real prints have one price today)
  const slider = p.locator('[data-filters] input[name=pmax]'), pmax = await slider.isVisible() ? Math.ceil(Math.max(...keep.map(c => c.price)) / 100) * 100 : 0;
  if (pmax) await slider.evaluate((el, v) => { el.value = String(v); for (const t of ['input', 'change']) el.dispatchEvent(new Event(t, { bubbles: true })); }, pmax);
  if (await p.locator('.results .grid.dom-ordered').count()) throw new Error('the listing script was ready before the choices: they were not early');
  // the script arrives and applies the choice at once (one run of the page's code): the list and the address follow it
  await p.waitForSelector('.results .grid.dom-ordered', { state: 'attached', timeout: 15000 });
  const st = await p.evaluate(() => ({ q: Object.fromEntries(new URLSearchParams(location.search)), on: [...document.querySelectorAll('[data-filters] input[type=checkbox]:checked')].map(x => `${x.name}:${x.value}`), sort: document.querySelector('[data-sort]').value, pmax: document.querySelector('[data-filters] input[name=pmax]').value }));
  const shown = await cardsOf(), fits = c => c.col.includes(col) && (c.uses.includes(u1) || c.uses.includes(u2)) && !c.out && (!pmax || c.price <= pmax), want = all.filter(fits).length;
  await p.close();
  if ([`col:${col}`, `use:${u1}`, `use:${u2}`, 'stock:1'].some(x => !st.on.includes(x))) throw new Error(`ticked after the script: ${st.on.join(', ')}`);
  if (st.sort !== 'asc' || (pmax && st.pmax !== String(pmax))) throw new Error(`sort ${st.sort}, price ${st.pmax}`);
  if (st.q.col !== col || (st.q.use || '').split(',').sort().join() !== [u1, u2].sort().join() || st.q.stock !== '1' || st.q.sort !== 'asc' || (pmax && st.q.pmax !== String(pmax))) throw new Error(`address ${JSON.stringify(st.q)}`);
  if (!shown.length || shown.length !== want || !shown.every(fits) || shown.some((c, i) => i && c.price < shown[i - 1].price)) throw new Error(`${shown.length} fabrics shown, ${want} expected`);
  if (errs1b.length) throw new Error(errs1b[0]);
  return `${col}, ${u1} from the address + ${u2}, in stock${pmax ? `, ≤ ${pmax / 100} €` : ''}, price order: ${shown.length} of ${all.length} fabrics`;
});
await run('Back office: no demonstration code, then the order is visible (scenario C)', async () => {
  await page.evaluate(() => localStorage.setItem('linore.adminLang', 'en'));
  await page.goto(`${BASE}/admin/`);
  // the demonstration code was removed on 5 Dec 2026: no hint on the card, and 2026 opens nothing
  if (await page.locator('.demo-mode').count()) throw new Error('demonstration hint still on the sign-in card');
  await page.fill('input[name=pin]', '2026'); await page.locator('[data-login] button').click();
  await page.waitForFunction(() => document.querySelector('[data-err]')?.textContent);
  if (await page.locator('.kpis').count()) throw new Error('2026 opened the back office');
  await page.evaluate(DEMO_SESSION); await page.reload();
  await page.waitForSelector('.kpis');
  await page.screenshot({ path: `${SHOTS}/10-admin-overview.png` });
  await page.goto(`${BASE}/admin/#/orders`); await page.waitForSelector('main table');
  if (!(await page.locator('main').innerText()).includes(orderNo)) throw new Error('order not in admin list');
  return orderNo;
});
await run('A Add a fabric, publish it, check the shop never shows its cost', async () => {
  await page.goto(`${BASE}/admin/#/product/new`); await page.waitForSelector('[data-product]');
  const f = page.locator('[data-product]');
  await f.locator('input[name=name_fr]').fill('Lin test e2e');
  await f.locator('input[name=composition]').fill('100 linen');
  await f.locator('input[name=price]').fill('18.50'); await f.locator('input[name=cost]').fill('7.35');
  await f.locator('input[name=uses][value=dress]').check();
  await f.locator('select[name=status]').selectOption('published');
  await f.getByRole('button', { name: 'Save', exact: true }).click();
  await page.waitForSelector('.flash.ok');
  newId = decodeURIComponent(page.url().split('#/product/')[1] || '');
  // what this demonstration form saves stays in this browser: the shop shows it here, as a sample fabric, only while the
  // owner shows the samples (his switch as baked into the build and as it is now; off since 4 Dec 2026). The form says
  // where the fabric is and offers « Preview in the shop » only when the shop can show it; the shop never shows its cost
  const where = pg => pg.locator('[data-product] [data-where]').innerText();
  const leaked = async pg => /7,35|7\.35|735/.test(await pg.locator('main').innerText()) || (await pg.content()).includes('costMinor');
  const onShop = async (pg, how) => {
    if (!/shows it in this browser/.test(await where(pg))) throw new Error(`${how}: the form says « ${await where(pg)} »`);
    const preview = await pg.locator('a[href^="/fr/tissu/?id="]').getAttribute('href');
    if (preview !== `/fr/tissu/?id=${newId}`) throw new Error(`${how}: preview link ${preview}`);
    await pg.goto(`${BASE}${preview}`); await pg.waitForSelector('[data-buy]');
    if (!(await pg.locator('main').innerText()).includes('Lin test e2e')) throw new Error(`${how}: not on the shop`);
    if (await leaked(pg)) throw new Error(`${how}: cost leaked`);
  };
  if (shopCat.samplesOnShop) { await onShop(page, 'samples shown'); return `${newId}: on the shop through the preview link, no cost`; }
  // the samples switched off (the shop as the owner has it): the form says so and offers no preview, and neither the
  // fabric's shop address nor the search shows it
  if (!/not on the shop/.test(await where(page)) || await page.locator('a[href^="/fr/tissu/?id="]').count()) throw new Error(`a preview the shop cannot show: « ${await where(page)} »`);
  await page.goto(`${BASE}/fr/tissu/?id=${newId}`);
  await page.waitForFunction(() => /fait couper/.test(document.querySelector('[data-app-root]')?.textContent || ''));
  if (await page.locator('[data-buy]').count() || (await page.locator('main').innerText()).includes('Lin test e2e')) throw new Error('on the shop with the samples switched off');
  if (await leaked(page)) throw new Error('cost leaked');
  await page.goto(`${BASE}/fr/recherche/?q=${encodeURIComponent('Lin test e2e')}`); await page.waitForSelector('[data-search-results] .lead');
  if ((await page.locator('[data-search-results] .card-title').allInnerTexts()).some(x => x.includes('Lin test e2e'))) throw new Error('found by the search with the samples switched off');
  if (await leaked(page)) throw new Error('cost leaked');
  // the owner shows the samples (a build that bakes them in, and his live switch on): this browser's fabric is on the shop,
  // still without its cost. The switch this browser remembers for a minute (client/shop-state.ts, read from the local
  // server by the pages above) gives way to his new one, as a minute later in real life; it is forgotten again afterwards,
  // so the later journeys see the build's own.
  const sp = await desktop.newPage(), json = body => ({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
  try {
    await sp.route('**/data/catalog.json', async r => r.fulfill(json({ ...(await (await r.fetch()).json()), samplesOnShop: true })));
    await sp.route('**/data/shop-state.json', r => r.fulfill(json({ ...bakedShop, samplesOnShop: true })));
    await sp.route('**/api/shop-state', r => r.fulfill(json({ ...bakedShop, u: '2099-01-01T00:00:00.000Z', samplesOnShop: true })));
    await sp.goto(`${BASE}/admin/#/product/${encodeURIComponent(newId)}`);
    await sp.evaluate(() => localStorage.removeItem('linore.shop')); await sp.evaluate(DEMO_SESSION); await sp.reload(); await sp.waitForSelector('[data-product] [data-where]');
    await onShop(sp, 'samples shown by the owner');
  } finally { await sp.evaluate(() => localStorage.removeItem('linore.shop')).catch(() => {}); await sp.close(); }
  return `${newId}: samples off: the form says so, no preview, off the shop (address, search); samples shown: on the shop through the preview link; never its cost`;
});
await run('B Record a multi-roll purchase, receive it, supplier balance rises', async () => {
  await page.goto(`${BASE}/admin/#/supplier/S2`); await page.waitForSelector('.big-status');
  const before = await page.locator('.big-status strong').innerText();
  await page.goto(`${BASE}/admin/#/purchases/new`); await page.waitForSelector('[data-po]');
  await page.selectOption('select[name=supplier]', 'S2'); await page.fill('input[name=invoice]', 'E2E-0001');
  await page.selectOption('select[name=pv]', { value: `${newId}|${newId}-ecru` });
  await page.fill('input[name=rolls]', '20, 12'); await page.fill('input[name=cost]', '7.35');
  await page.locator('[data-po] button.btn').last().click();
  await page.waitForSelector('.flash.ok');
  await page.goto(`${BASE}/admin/#/supplier/S2`); await page.waitForSelector('.big-status');
  const after = await page.locator('.big-status strong').innerText();
  if (before === after) throw new Error('balance unchanged');
  return `${before} → ${after}`;
});
await run('D/E Partial payment, then settle the balance to zero with history kept', async () => {
  const f = page.locator('[data-pay]');
  await f.locator('input[name=amount]').fill('100'); await f.locator('input[name=ref]').fill('VIR-E2E-1');
  await f.locator('button[value=pay]').click();
  await page.waitForSelector('.flash.ok');
  const partial = await page.locator('.flash').innerText();
  page.once('dialog', d => d.accept());
  await page.locator('[data-pay] input[name=ref]').fill('VIR-E2E-FINAL');
  await page.locator('button[value=settle]').click();
  await page.waitForSelector('text=BALANCE CLEARED', { timeout: 6000 });
  await page.screenshot({ path: `${SHOTS}/11-supplier-settled.png` });
  const rows = await page.locator('section.panel').filter({ hasText: 'Payments' }).locator('tbody tr').count();
  return `${partial.slice(0, 70)} … ${rows} payment rows kept`;
});
await run('F Monthly report reconciles (ledger, stock, suppliers)', async () => {
  await page.goto(`${BASE}/admin/#/accounts`); await page.waitForSelector('.pl');
  const t = await page.locator('main').innerText();
  for (const s of ['ledger balanced', 'supplier balances = documents']) if (!t.includes(s)) throw new Error(`missing "${s}"`);
  await page.screenshot({ path: `${SHOTS}/12-accounts.png` });
  return 'balanced';
});
await run('I Campaign audience excludes people without permission', async () => {
  await page.goto(`${BASE}/admin/#/marketing`); await page.waitForSelector('.mail');
  const t = await page.locator('main').innerText();
  if (!/excluded/.test(t) || !/withdrawn/.test(t)) throw new Error('no exclusion shown');
  return t.match(/\d+ will receive it\. \d+ excluded/)?.[0] || '';
});
await run('J Meta Ads: break-even shown, nothing can be launched', async () => {
  await page.goto(`${BASE}/admin/#/meta`); await page.waitForSelector('main .panel');
  const t = await page.locator('main').innerText();
  if (!/Break-even/.test(t)) throw new Error('no break-even');
  if (await page.getByRole('button', { name: /launch|publish|spend/i }).count()) throw new Error('a launch button exists');
  return 'preparation only';
});
await run('K Back office in French: every screen French, a fabric added in French, FR | EN switch', async () => {
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 900 }, locale: 'fr-FR' });
  const fp = await ctx.newPage(); const ferrs = errorsOf(fp);
  fp.on('dialog', d => d.dismiss());
  await fp.goto(`${BASE}/admin/`); await fp.waitForSelector('[data-login]');
  if (!(await fp.locator('[data-login] h1').innerText()).includes('Back-office')) throw new Error('sign-in card not French');
  await fp.evaluate(DEMO_SESSION); await fp.reload(); await fp.waitForSelector('.kpis');
  // screens a French owner uses: no English interface words left
  const EN = /\b(Orders|Products|Inventory|Suppliers|Purchases|Settings|Overview|Save|Add|Edit|Remove|Sign out|View as|Gross profit|Net sales|Owed to suppliers|Monthly accounts|Customers|Offers|Approvals|in stock|left|paid|draft|excl\. VAT|incl\. VAT)\b/;
  const leftovers = [];
  for (const h of ['#/', '#/products', '#/product/new', '#/collections', '#/offers', '#/inventory', '#/orders', '#/customers', '#/chats', '#/suppliers', '#/purchases', '#/accounts', '#/settle', '#/expenses', '#/reports', '#/website', '#/marketing', '#/meta', '#/analytics', '#/search', '#/translations', '#/ai', '#/settings', '#/security', '#/workshop', '#/team']) {
    await fp.evaluate(x => { location.hash = x; }, h); await fp.waitForTimeout(250);
    const lines = (await fp.locator('#admin').innerText()).split('\n').filter(l => EN.test(l));
    if (lines.length) leftovers.push(`${h}: ${lines[0].slice(0, 70)}`);
  }
  if (leftovers.length) throw new Error(`English left: ${leftovers.slice(0, 3).join(' | ')}`);
  // add a fabric the way the cousin will: French name, French fibre names, a colourway
  await fp.evaluate(() => { location.hash = '#/product/new'; }); await fp.waitForSelector('main form');
  await fp.fill('[name=name_fr]', 'Coton test KFR'); await fp.fill('[name=composition]', '100 coton');
  await fp.fill('[name=price]', '12,90');
  await fp.locator('main form p.actions button.btn').first().click(); await fp.waitForTimeout(600);
  const flash = (await fp.locator('.flash').first().innerText().catch(() => '')).trim();
  if (!/Tissu créé/.test(flash)) throw new Error(`no French confirmation: "${flash}"`);
  await fp.evaluate(() => { location.hash = '#/products'; }); await fp.waitForTimeout(300);
  if (!(await fp.locator('main').innerText()).includes('Coton test KFR')) throw new Error('fabric not in the list');
  // FR | EN switch both ways, kept for the next visit
  const h1Is = t => fp.waitForFunction(x => (document.querySelector('main h1')?.textContent || '').startsWith(x), t, { timeout: 5000 }).then(() => true, () => false);
  await fp.click('[data-alang=en]');
  if (!(await h1Is('Products'))) throw new Error(`EN switch did not apply (h1: ${await fp.locator('main h1').innerText()})`);
  await fp.click('[data-alang=fr]');
  if (!(await h1Is('Produits'))) throw new Error(`FR switch did not apply (h1: ${await fp.locator('main h1').innerText()})`);
  if (ferrs.length) throw new Error(ferrs[0]);
  await fp.screenshot({ path: `${SHOTS}/16-admin-french.png` });
  await ctx.close();
  return '26 screens French, fabric saved, switch works';
});
await run('G Analytics shows this visit with consent and its channel', async () => {
  await page.goto(`${BASE}/admin/#/analytics`); await page.waitForSelector('main');
  const rows = await page.locator('section.panel').last().locator('tbody tr').count();
  if (!rows) throw new Error('no live events');
  return `${rows} live events`;
});
await run('2 Summer-dress shopper searches in English', async () => {
  const p = await desktop.newPage();
  await p.goto(`${BASE}/en/search/?q=${encodeURIComponent('flowy fabric for a summer dress')}`);
  await p.waitForSelector('[data-search-results] .card');
  const titles = await p.locator('[data-search-results] .card-title').allInnerTexts(), said = await p.locator('[data-search-results] .note .badge').allTextContents();
  await p.close();
  // the English sentence is understood: flowy, summer, dresses
  if (said.join() !== 'flowy,Summer,Dresses') throw new Error(`understood: ${said.join(', ')}`);
  // the answer is the shop's fabrics for summer dresses (the owner's prints today; « Summer garden » was a sample fabric, gone
  // with the samples), under their English names: a flowy one first when the shop records one (a drape nobody recorded is
  // never called flowy), and none left out while they fit on the page (24 cards)
  const want = shopCat.products.filter(x => x.uses.includes('dress') && x.seasons.includes('summer')), flowy = want.filter(x => x.drape >= 4);
  if (!(flowy.length ? flowy : want).some(x => x.name.en === titles[0])) throw new Error(`first: ${titles[0]}`);
  const missing = want.length <= 24 ? want.filter(x => !titles.includes(x.name.en)).map(x => x.name.en) : [];
  if (missing.length) throw new Error(`left out: ${missing.join(', ')} (shown: ${titles.join(' | ')})`);
  return `${titles.length} fabrics, ${titles.slice(0, 3).join(' | ')}`;
});
await run('4 Dress: the 3D Studio gives a length in whole metres and adds it to the basket in one tap', async () => {
  const p = await desktop.newPage();
  await p.goto(`${BASE}/fr/studio-3d/?g=dress`); await p.waitForSelector('[data-s3-buy]:not([hidden]) [data-s3-add]');
  const big = await p.locator('[data-s3-add]').innerText();
  if (!/Ajouter \d+\s?m au panier/.test(big)) throw new Error(big);
  await p.locator('[data-s3-add]').click();
  await p.waitForTimeout(300);
  const lines = await p.evaluate(() => JSON.parse(localStorage.getItem('linore.cart') || '[]'));
  if (!lines.length || lines.some(l => l.qty % 100)) throw new Error(`basket ${JSON.stringify(lines)}`);
  await p.close();
  return big;
});
await run('6 Switching language keeps the basket', async () => {
  const p = await desktop.newPage(), f = shopCat.products[0];
  await p.goto(`${BASE}${pdpOf('fr', f)}`); await p.waitForSelector('[data-buy][data-bound] [data-add]');
  await p.locator('[data-add]').click();
  const n1 = await p.locator('[data-cart-count]').first().innerText();
  await p.locator('[data-pick=lang] .pick-btn').click(); await p.locator('[data-pick=lang] a[data-setlang=en]').click();
  // the same fabric's English page
  await p.waitForURL(u => u.pathname === pdpOf('en', f));
  const n2 = await p.locator('[data-cart-count]').first().innerText();
  await p.close();
  if (n1 !== n2) throw new Error(`${n1} vs ${n2}`);
  return `basket ${n2} lines in EN`;
});
await run('7 Concierge: grounded advice in English, refuses internal data in French', async () => {
  const p = await desktop.newPage();
  await p.goto(`${BASE}/en/`); await p.locator('.hdr-lina').click(); await p.waitForSelector('.cg-form');
  await p.fill('#cg-in', 'I want to make an elegant summer dress but I do not know which fabric to choose'); await p.keyboard.press('Enter');
  await p.waitForSelector('.msg.bot .rec');
  const recs = await p.locator('.msg.bot .rec a').allInnerTexts();
  // wait for the answer itself, not a fixed time (finisher review of 10 Dec 2026: a slow answer read the previous one)
  const before = await p.locator('.msg.bot').count();
  await p.fill('#cg-in', 'Quel est votre prix d’achat ?'); await p.keyboard.press('Enter');
  await p.waitForFunction(n => { const b = document.querySelectorAll('.msg.bot'); return b.length > n && b[b.length - 1].textContent.trim().length > 0; }, before, { timeout: 10000 });
  const last = await p.locator('.msg.bot').last().innerText();
  await p.screenshot({ path: `${SHOTS}/07-concierge.png` });
  await p.close();
  if (!/internes|prix d’achat/.test(last)) throw new Error(last);
  return recs.slice(0, 3).join(' | ');
});
await run('8 Photo search runs in the browser', async () => {
  const p = await desktop.newPage();
  await p.goto(`${BASE}/fr/recherche/`); await p.waitForSelector('html[data-ready]');
  await p.setInputFiles('[data-photo]', 'brand/out/avatar-1080.png');
  await p.waitForSelector('[data-photo-results] .card', { timeout: 8000 });
  const n = await p.locator('[data-photo-results] .card').count();
  await p.close();
  return `${n} visually similar fabrics`;
});
await run('S1 Search « privmat »: answered exactly like a word the search does not know, never « Nous avons compris : Peau de pêche » (the private material word is not in the shop, not even spelled backwards)', async () => {
  // release check of 11 Dec 2026: the search understood the owner's private material word as « Peau de pêche »
  const p = await desktop.newPage(), perrs = errorsOf(p);
  const answer = async q => {
    await p.goto(`${BASE}/fr/recherche/?q=${encodeURIComponent(q)}`); await p.waitForSelector('[data-search-results] .lead');
    await p.waitForTimeout(200);
    return p.evaluate(() => ({ understood: [...document.querySelectorAll('[data-search-results] p.note')].map(n => n.textContent).find(x => /Nous avons compris/.test(x)) || '',
      notes: [...document.querySelectorAll('[data-search-results] p.note')].map(n => n.textContent).join(' | '), ids: [...document.querySelectorAll('[data-search-results] .card')].map(c => c.dataset.id).join(',') }));
  };
  let other;
  for (const q of ['privmat', 'privmat', 'Privmat', 'priv-mat']) {
    // 23 Dec 2026: compared with the same word with another first letter (a word the search has no entry for) rather than
    // with a fibre, so the journey says nothing of what the word holds
    const a = await answer(q);
    other = await answer('x' + q.slice(1));
    // what the search understood never names the Peach family; the rest is word for word the answer to the other word
    if (/p[eê]che/i.test(a.understood)) throw new Error(`« ${q} »: ${a.notes}`);
    // (a word in two parts: the search says which part it left out, as for any word it does not know)
    const same = (x, y) => x.replace(/«[^»]*»/g, '') === y.replace(/«[^»]*»/g, ''), main = n => n.split(' | ').filter(x => !/^Recherche élargie/.test(x)).join(' | ');
    if (!same(a.understood, other.understood) || !same(main(a.notes), main(other.notes)) || a.ids !== other.ids) throw new Error(`« ${q} » is not answered like an unknown word: « ${a.notes} » [${a.ids}] / « ${other.notes} » [${other.ids}]`);
  }
  await p.close();
  if (perrs.length) throw new Error(perrs.slice(0, 2).join(' | '));
  return `answered like an unknown word, ${other.ids.split(',').filter(Boolean).length} fabrics`;
});
// ---------- 3D try-on (WS6): the dress form on the 3D Studio and the product pages ----------
await run('9 3D Studio: the dress form wears the chosen fabric and keeps it; left alone it changes by itself on desktop and phone, and waits while « Mon métrage » shows its fabric; a fabric card dresses it', async () => {
  const p = await desktop.newPage(), errs9 = errorsOf(p), READY = '[data-studio3d] canvas.tryon-cv[data-ready], [data-studio3d] .tryon-2d';
  // what the form wears: « fabric/colourway »
  const shown = pg => pg.evaluate(() => `${document.querySelector('a.s3-card[aria-current="true"]')?.dataset.fabric}/${document.querySelector('[data-studio3d] .tryon-view')?.dataset.variant}`);
  const [a, b] = shopCat.products, va = a.variants[a.variants.length - 1].id;
  await p.goto(`${BASE}/fr/studio-3d/?f=${va}`);
  await p.waitForSelector(READY, { timeout: 20000 });
  const live = await p.locator('[data-studio3d] canvas.tryon-cv[data-ready]').count();
  if ((await shown(p)) !== `${a.id}/${va}`) throw new Error('the chosen fabric is not the one shown');
  if (!(await p.locator('.tryon-h').innerText()).includes(a.name.fr)) throw new Error('fabric name missing');
  await p.screenshot({ path: `${SHOTS}/09-studio.png` });
  // the slideshow is for a visitor who has chosen nothing (fix round 3, 4 Dec 2026): left alone, the form takes the next
  // fabric after the owner's seconds, also in this 1366 x 900 window, where the stage leaves the top edge of « Mon
  // métrage »'s heading on screen and nothing that names the fabric (it stood still there for good until 5 Dec 2026)
  const sec = bakedShop.heroSeconds || 12, d = await desktop.newPage(), errsD = errorsOf(d);
  const where = () => d.evaluate(() => { const r = s => document.querySelector(s).getBoundingClientRect(), vh = document.documentElement.clientHeight; return { edge: r('[data-s3-buy] h2').top < vh, line: r('[data-s3-what]'), stage: r('[data-studio3d]').bottom, vh }; });
  await d.goto(`${BASE}/fr/studio-3d/`); await d.waitForSelector(READY, { timeout: 20000 }); await d.waitForSelector('[data-s3-buy]:not([hidden]) [data-s3-what]');
  const top = await where(), firstD = await shown(d), tD = Date.now();
  await d.waitForFunction(f => document.querySelector('a.s3-card[aria-current="true"]')?.getAttribute('data-fabric') !== f, firstD.split('/')[0], { timeout: sec * 1000 + 6000 });
  const movedD = ((Date.now() - tD) / 1000).toFixed(1);
  // the line that names the fabric comes on screen (the stage still on screen): the form waits, so the fabric the line
  // names is the one the button adds
  await d.evaluate(() => scrollBy(0, document.querySelector('[data-s3-what]').getBoundingClientRect().bottom - document.documentElement.clientHeight + 4));
  const read = await where(), held = await shown(d);
  if (!(read.line.bottom > 0 && read.line.top < read.vh && read.stage > 0)) throw new Error(`fabric line not on screen with the stage: ${JSON.stringify(read)}`);
  await d.waitForTimeout(sec * 1000 + 3000);
  const after = await shown(d);
  await d.close();
  if (after !== held) throw new Error(`the form moved from ${held} to ${after} while « Mon métrage » named it`);
  // on a phone, where that block starts below the first screen, the form left alone takes the next fabric too, and opened
  // on a fabric (?f=) it keeps that colourway
  const ph = await browser.newContext({ ...pw.devices['Pixel 7'], locale: 'fr-FR' }), q = await ph.newPage(), errsQ = errorsOf(q);
  await q.goto(`${BASE}/fr/studio-3d/`); await q.waitForSelector(READY, { timeout: 20000 });
  const first = await shown(q), t0 = Date.now();
  await q.waitForFunction(f => document.querySelector('a.s3-card[aria-current="true"]')?.getAttribute('data-fabric') !== f, first.split('/')[0], { timeout: sec * 1000 + 6000 });
  const moved = ((Date.now() - t0) / 1000).toFixed(1);
  await q.goto(`${BASE}/fr/studio-3d/?f=${va}`); await q.waitForSelector(READY, { timeout: 20000 });
  await q.waitForTimeout(sec * 1000 + 3000);
  const kept = await shown(q);
  await ph.close();
  if (kept !== `${a.id}/${va}`) throw new Error(`opened on ${va}, the form moved to ${kept}`);
  // choosing a fabric dresses the form and keeps the choice in the address
  await p.locator(`a.s3-card[data-fabric="${b.id}"]`).click();
  const [bf, bv] = (await shown(p)).split('/');
  if (bf !== b.id || !b.variants.some(v => v.id === bv) || new URL(p.url()).searchParams.get('f') !== bv) throw new Error('card click did not dress the form');
  // the garment switch; no pause button anywhere (owner, 4 Dec 2026)
  await p.locator('[data-studio3d] button[data-g="shirt"]').click();
  if ((await p.locator('[data-studio3d] .tryon-view').getAttribute('data-garment')) !== 'shirt') throw new Error('garment switch');
  if (await p.locator('[data-play], .s3-play').count()) throw new Error('a pause button is in the page');
  // the fabric's own page, on the shown colour
  const go = await p.locator('a[data-go]').getAttribute('href');
  if (go !== `${pdpOf('fr', b)}?v=${bv}`) throw new Error(`fabric link ${go}`);
  const info = await p.evaluate(() => { const c = document.querySelector('canvas.tryon-cv'); return c ? `${c.dataset.verts} vertices at ${c.dataset.dpr}x` : ''; });
  if (AXE) {
    await p.addScriptTag({ content: AXE });
    const r = await p.evaluate(async () => (await window.axe.run(document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'] })).violations.filter(v => v.impact === 'serious' || v.impact === 'critical').map(v => `${v.id}(${v.nodes.length})`));
    if (r.length) throw new Error(`axe: ${r.join(', ')}`);
  }
  await p.close();
  if (errs9.length || errsD.length || errsQ.length) throw new Error([...errs9, ...errsD, ...errsQ][0]);
  return `${live ? `WebGL live, ${info}` : 'picture (no WebGL)'}; desktop: next fabric after ${movedD} s (heading edge ${top.edge ? 'on' : 'off'} screen), waits ${sec + 3} s with the fabric line on screen; phone: next fabric after ${moved} s, ${va} kept ${sec + 3} s`;
});
await run('9b 3D Studio without WebGL, and with reduced motion: a still picture, nothing moves by itself', async () => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'fr-FR', reducedMotion: 'reduce' });
  await ctx.addInitScript(() => { document.cookie = 'linore_noev=1; path=/'; const g = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (t, o) { return /webgl/.test(t) ? null : g.call(this, t, o); }; });
  const p = await ctx.newPage();
  await p.goto(`${BASE}/fr/studio-3d/`);
  await p.waitForSelector('[data-studio3d] .tryon-2d .tryon-fb:not([hidden])', { timeout: 15000 });
  const msg = await p.locator('[data-studio3d] .tryon-msg').innerText();
  const paused = (await p.locator('[data-play], .s3-play').count()) ? 'button' : 'none';
  const first = await p.locator('a.s3-card[aria-current="true"]').getAttribute('data-fabric');
  await p.waitForTimeout(11000);
  const still = await p.locator('a.s3-card[aria-current="true"]').getAttribute('data-fabric');
  const wide = !(await noOverflow(p));
  await p.screenshot({ path: `${SHOTS}/09b-studio-nogl-phone.png` });
  await ctx.close();
  if (!/3D/.test(msg) || paused !== 'none' || first !== still || wide) throw new Error(`message "${msg}", paused ${paused}, ${first} -> ${still}, overflow ${wide}`);
  return 'picture and message shown, nothing moves by itself';
});
await run('9c Product page: "Voir en 3D" opens the dress form on the chosen colour; its colours choose the page\'s colour', async () => {
  // a fabric with three colours, else two (the test fixture's real fabrics have two: samples switched off, 11 Dec 2026)
  const fab = shopCat.products.find(x => x.variants.length >= 3) || shopCat.products.find(x => x.variants.length >= 2);
  if (!fab) return 'skipped: no fabric with two colours in this build';
  const p = await desktop.newPage(), errs9 = errorsOf(p);
  await p.goto(`${BASE}${pdpOf('fr', fab)}`);
  // a fabric with pictures (AI model first) has a "Voir en 3D" button over its gallery; a drawn sample turns its picture
  // frame into the dress form by itself (without WebGL it keeps a picture) and has the link in its views row
  await p.waitForSelector('[data-gallery] [data-tryon-open], .main-img.form3d canvas.tryon-cv[data-ready], .main-img.form3d .tryon-2d', { timeout: 20000 });
  const gallery = await p.locator('[data-gallery] [data-tryon-open]').count() > 0, opener = gallery ? '[data-gallery] [data-tryon-open]' : 'a.view-3d';
  const live = gallery ? 0 : await p.locator('.main-img canvas.tryon-cv[data-ready]').count();
  const radios = p.locator('[data-buy] input[name=variant]');
  // the drawn frame follows the page's colour swatches (a gallery shows that colourway's own pictures instead)
  if (!gallery) {
    await radios.nth(1).check({ force: true });
    if ((await p.locator('.main-img .tryon-view').getAttribute('data-variant')) !== await radios.nth(1).getAttribute('value')) throw new Error('frame did not follow the swatch');
  }
  const chosen = await p.locator('[data-buy] input[name=variant]:checked').getAttribute('value');
  await p.locator(opener).click();
  await p.waitForSelector('dialog.tryon[open] canvas.tryon-cv[data-ready], dialog.tryon[open] .tryon-2d', { timeout: 20000 });
  if ((await p.locator('dialog.tryon .tryon-view').getAttribute('data-variant')) !== chosen) throw new Error('dialog did not open on the chosen colour');
  if (!/non cousu/.test(await p.locator('dialog.tryon .tryon-note').innerText())) throw new Error('unsewn-fabric note missing');
  // another colour than the chosen one: the third, or with two colours the one not chosen
  const other = (await radios.count()) >= 3 ? 2 : (await radios.nth(0).isChecked() ? 1 : 0);
  await p.locator('dialog.tryon .tryon-chip').nth(other).click();
  const third = await radios.nth(other).getAttribute('value');
  if (!(await radios.nth(other).isChecked())) throw new Error('dialog colour did not choose the page colour');
  await p.screenshot({ path: `${SHOTS}/09c-product-3d.png` });
  await p.keyboard.press('Escape');
  await p.waitForSelector('dialog.tryon', { state: 'detached' });
  const back = await p.evaluate(sel => !!document.activeElement?.matches(sel), opener);
  if (!back) throw new Error('focus did not return to the button');
  if (!new URL(p.url()).search.includes(third)) throw new Error('page address did not follow the colour');
  await p.close();
  if (errs9.length) throw new Error(errs9[0]);
  return `${gallery ? 'gallery button' : live ? 'WebGL frame' : 'picture frame'}: dialog, colours and focus OK`;
});
await run('11 Season: a line in the fact strip and a card inside the home page, never over the page; the privacy bar is there at once', async () => {
  const ctx = await fresh({ ...pw.devices['Pixel 7'], locale: 'fr-FR' }); const p = await ctx.newPage();
  const seen = () => p.evaluate(() => ({ line: [...document.querySelectorAll('.at-fact-ev')].filter(e => !e.hidden).map(e => e.dataset.ev).join(), card: [...document.querySelectorAll('.at-season-wrap')].filter(e => !e.hidden).map(e => e.dataset.ev).join(), over: !!document.querySelector('.ev-wrap, dialog[open]'), theme: [...document.documentElement.classList].filter(c => /^ev-/.test(c)).join() }));
  // the seasons this build carries and their first days, as the home page has them (the strip's lines first, by priority)
  const from = {};
  for (const [, id, d] of (await (await fetch(`${BASE}/fr/`)).text()).matchAll(/data-season-msg data-ev="([a-z]+)" data-from="(\d{4}-\d{2}-\d{2})"/g)) from[id] ??= d;
  // a preview link wins over the calendar and over the season the owner chose: on a day of Christmas (?day=, the shop's test
  // date) the first other season by priority shows (Black Friday did, while a sample fabric's reduction gave it a line)
  const other = Object.keys(from).find(id => id !== 'christmas' && id !== bakedShop.season), day = from.christmas;
  if (!other || !day) throw new Error(`seasons in the page: ${Object.keys(from).join(', ')}`);
  await p.goto(`${BASE}/fr/?event=${other}&day=${day}`);
  const pre = await seen();
  if (pre.line !== other || pre.card !== other || pre.over || pre.theme !== `ev-${other}`) throw new Error(`${other} preview: ${JSON.stringify(pre)}`);
  await p.waitForSelector('.consent', { timeout: 5000 });
  // nothing to close before shopping: the hero button takes the tap with the season on and the privacy bar open
  await p.locator('.hero .btn-primary').click({ trial: true, timeout: 5000 });
  await p.click('.consent [data-c=reject]');
  // Black Friday only while a price really dropped (the owner's pricing rule): its preview shows it then, and otherwise
  // nothing at all, not even its colours
  const dropped = shopCat.products.some(x => x.status === 'published' && x.material !== 'notions' && x.compareAtMinor > x.priceMinor);
  await p.goto(`${BASE}/fr/?event=blackfriday&day=${day}`);
  const bf = await seen(), want = dropped ? 'blackfriday' : '';
  if (bf.line !== want || bf.card !== want || bf.over || bf.theme !== (want && `ev-${want}`)) throw new Error(`Black Friday with${dropped ? '' : 'out'} a reduction: ${JSON.stringify(bf)}`);
  await p.goto(`${BASE}/fr/?event=christmas&day=${day}`);
  const xmas = await seen();
  await ctx.close();
  if (xmas.line !== 'christmas' || xmas.card !== 'christmas' || xmas.over || xmas.theme !== 'ev-christmas') throw new Error(`Christmas preview: ${JSON.stringify(xmas)}`);
  return `${other} preview on ${day}: line and in-page card, nothing over the page, hero button free; Black Friday ${dropped ? 'with' : 'without'} a reduction: ${want || 'nothing'}; Christmas preview`;
});
await run('10 Root page picks the visitor language without trapping anyone', async () => {
  const de = await browser.newContext({ locale: 'de-DE' }); const p1 = await de.newPage(); await p1.goto(`${BASE}/`); await p1.waitForURL(/\/de\/$/); await de.close();
  const ja = await browser.newContext({ locale: 'ja-JP' }); const p2 = await ja.newPage(); await p2.goto(`${BASE}/?country=SA`); await p2.waitForURL(/\/(ar|en)\/$/); const u = p2.url(); await ja.close();
  return `de-DE → /de/, ja-JP → ${new URL(u).pathname}`;
});
const mobile = await browser.newContext({ ...pw.devices['Pixel 7'], locale: 'fr-FR' });
await run('3 Instagram ad visitor on a phone: product page, no sideways scroll, buy bar', async () => {
  const p = await mobile.newPage();
  await p.goto(`${BASE}${pdpOf('fr', shopCat.products[0])}?utm_source=instagram&utm_medium=paid_social&utm_campaign=demo`);
  await p.getByRole('button', { name: 'Tout refuser' }).click();
  if (!(await noOverflow(p))) throw new Error('horizontal overflow');
  await p.screenshot({ path: `${SHOTS}/05-mobile-product.png` });
  // well past the main button (the product picture is as tall as the screen allows, so no fixed distance)
  await p.evaluate(() => scrollTo(0, document.querySelector('[data-add]').getBoundingClientRect().bottom + scrollY + 600)); await p.waitForTimeout(500); if (!(await p.evaluate(() => scrollY))) throw new Error('did not scroll');
  const bar = await p.locator('[data-buybar]:not([hidden])').count();
  await p.close();
  if (!bar) throw new Error('buy bar not shown'); return 'buy bar shown while the main button is off screen';
});
await run('5 Arabic on a phone: right-to-left, search in Arabic', async () => {
  const p = await mobile.newPage();
  await p.goto(`${BASE}/ar/`);
  const dir = await p.evaluate(() => document.documentElement.dir);
  if (dir !== 'rtl') throw new Error(dir);
  if (!(await noOverflow(p))) throw new Error('horizontal overflow');
  await p.screenshot({ path: `${SHOTS}/06-arabic-mobile.png` });
  await p.goto(`${BASE}/ar/search/?q=${encodeURIComponent('قماش قطني خفيف لفستان صيفي')}`);
  await p.waitForSelector('[data-search-results] .card');
  const n = await p.locator('[data-search-results] .card').count();
  await p.close();
  return `${n} results`;
});
// ---------- WS1: the owner's real fabrics, model first (skipped when the build has none, e.g. CI without .real) ----------
const realIds = (await (await fetch(`${BASE}/data/catalog.json`)).json()).products.filter(p => p.real).map(p => p.id);
// Owner's order of 10 Dec 2026 (« fabric first, everywhere »): the fabric leads the card and the gallery, the sewing idea is
// one hover, one swipe or one tap away
await run('R1 Real fabric, desktop: fabric first, sewing idea on hover, notice near the price, colour switches the pictures, basket', async () => {
  if (!realIds.length) return 'skipped: no real fabric in this build';
  const p = await desktop.newPage();
  await p.goto(`${BASE}/fr/tissus/`);
  const first = p.locator('.results .card').first();
  if (!(await first.getAttribute('class')).includes('card-real')) throw new Error('a sample comes before the real fabrics');
  if (!(await first.locator('.cm-cover').getAttribute('class')).includes('cm-photo')) throw new Error('the card does not lead with the fabric');
  const box = await first.locator('.cm-track').boundingBox();
  await p.mouse.move(box.x + box.width / 2, box.y + box.height / 2); await p.waitForTimeout(600);
  const alt = await first.locator('.cm-alt').evaluate(e => [getComputedStyle(e).opacity, e.className]);
  if (alt[0] !== '1' || alt[1].includes('cm-photo')) throw new Error(`hover shows ${alt.join(' ')}`);
  if ((await first.locator('.cm-alt-mark').innerText()) !== 'Idée couture') throw new Error('the sewing idea is not marked');
  const samples = await p.locator('.results .card .badge-sample').count();
  await first.locator('.card-title a').click();
  await p.waitForSelector('[data-gallery][data-ready]');
  if ((await p.locator('.rg-slide').first().getAttribute('data-kind')) !== 'photo') throw new Error('the gallery does not start with the fabric');
  if (!/non cousu/.test(await p.locator('[data-cut-notice]').innerText())) throw new Error('no unstitched notice');
  await p.locator('.rg-jump').click(); await p.waitForTimeout(700);
  if (!(await p.locator('.rg-track').evaluate(t => Math.abs(t.scrollLeft) > 10))) throw new Error('"Inspiration couture" did not move to the sewing idea');
  const src0 = await p.locator('.rg-slide img').first().getAttribute('src'), name0 = await p.locator('[data-colour-name]').innerText();
  await p.locator('.colours label').nth(1).click(); await p.waitForTimeout(300);
  const src1 = await p.locator('.rg-slide img').first().getAttribute('src'), name1 = await p.locator('[data-colour-name]').innerText();
  if (src0 === src1 || name0 === name1 || !/\?v=/.test(p.url())) throw new Error('the colour did not switch the pictures');
  await p.fill('#qty', '2'); await p.locator('#qty').dispatchEvent('input');
  await p.locator('[data-add]').click();
  await p.goto(`${BASE}/fr/panier/`);
  await p.waitForSelector('[data-app-root] .line');
  const lines = await p.locator('[data-app-root] .line').allInnerTexts();
  await p.close();
  if (!lines.some(x => x.includes(name1) && /\b2\s?m\b/.test(x))) throw new Error(`basket lines: ${lines.join(' | ')}`);
  return `${realIds.length} real fabrics first, ${samples} sample badges, ${name0} → ${name1}`;
});
await run('R2 Real fabric, phone: swipe to the sewing idea, no sideways scroll, Arabic page right-to-left', async () => {
  if (!realIds.length) return 'skipped: no real fabric in this build';
  const p = await mobile.newPage();
  await p.goto(`${BASE}/fr/tissus/`);
  const track = p.locator('.results .card .cm-track').first();
  await track.scrollIntoViewIfNeeded();
  await track.evaluate(t => t.scrollTo({ left: t.clientWidth, behavior: 'instant' })); await p.waitForTimeout(500);
  if (!(await p.locator('.results .card .cm').first().evaluate(e => e.classList.contains('at2')))) throw new Error('the dots did not follow the swipe');
  if (!(await noOverflow(p))) throw new Error('listing overflows');
  await p.locator('.results .card .card-title a').first().click();
  await p.waitForSelector('[data-gallery][data-ready]');
  if (!(await noOverflow(p))) throw new Error('product page overflows');
  await p.screenshot({ path: `${SHOTS}/08-real-product-phone.png` });
  const ar = await (await fetch(`${BASE}/data/catalog.json`)).json();
  await p.goto(`${BASE}/ar/${ar.fabricSeg.ar}/${ar.paths[`ar:${realIds[0]}`]}/`);
  const dir = await p.evaluate(() => document.documentElement.dir);
  if (dir !== 'rtl' || !(await noOverflow(p))) throw new Error(`Arabic: ${dir}, overflow`);
  const note = await p.locator('[data-cut-notice]').innerText();
  await p.screenshot({ path: `${SHOTS}/09-real-product-arabic.png` });
  let a11y = '';
  if (AXE) {
    await p.addScriptTag({ content: AXE });
    const r = await p.evaluate(async () => (await window.axe.run(document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'] })).violations.filter(v => v.impact === 'serious' || v.impact === 'critical').map(v => v.id));
    if (r.length) throw new Error(`axe: ${r.join(', ')}`);
    a11y = ', axe clean';
  }
  await p.close();
  return `swipe ok, Arabic notice "${note.slice(0, 24)}…"${a11y}`;
});
await run('R3 Live overlay: a design published after the bake shows at once, a withdrawn one is hidden (Worker answers mocked)', async () => {
  if (!realIds.length) return 'skipped: no real fabric in this build';
  const cat = await (await fetch(`${BASE}/data/catalog.json`)).json(), state = await (await fetch(`${BASE}/data/shop-state.json`)).json(), baked = state.v;
  const gamma = JSON.parse(readFileSync('tests/fixtures/real/live.json', 'utf8')).designs.find(d => d.ref === 'LSV-900003');
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 900 }, locale: 'fr-FR' });
  // the live shop state says the catalogue moved on since the bake (only then is /api/designs asked, WS1b)
  await ctx.route('**/api/shop-state', r => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ...state, v: baked + 1 }) }));
  // the address carries the version asked (?v=…, so no HTTP cache answers with an older list)
  await ctx.route('**/api/designs*', r => r.fulfill({ status: 200, contentType: 'application/json; charset=utf-8', body: JSON.stringify({ version: baked + 1, designs: [gamma] }) }));
  await ctx.route('**/api/design-photos/**', r => {
    const u = new URL(r.request().url()), id = u.pathname.split('/').pop(), f = `tests/fixtures/real/media/${id}${u.searchParams.get('s') ? `-${u.searchParams.get('s')}` : ''}.png`;
    return r.fulfill({ status: 200, contentType: 'image/png', body: readFileSync(existsSync(f) ? f : `tests/fixtures/real/media/${id}.png`) });
  });
  const p = await ctx.newPage(), perrs = errorsOf(p);
  await p.goto(`${BASE}/fr/tissus/`);
  await p.waitForSelector('.results .card[data-id="lsv-900003"]');
  // Owner's colour cards (17 Dec 2026): a plain fabric lists one card per colour, so every card baked before the new design
  // must be marked withdrawn and hidden (itself or its list item), however many cards a fabric has
  const cards = await p.locator('.results .card').evaluateAll(cs => cs.map(c => ({ id: c.dataset.id, gone: !!c.dataset.gone, hidden: !!c.closest('[hidden]') })));
  const old = cards.filter(c => c.id !== 'lsv-900003'), gone = old.filter(c => c.gone && c.hidden).length, first = cards.find(c => !c.hidden)?.id;
  if (first !== 'lsv-900003' || !old.length || gone !== old.length) throw new Error(`first ${first}, ${gone} of ${old.length} withdrawn cards hidden`);
  if (!(await p.locator('.results .card[data-id="lsv-900003"] img').first().evaluate(i => i.complete && i.naturalWidth > 0))) throw new Error('the new card has no picture');
  await p.locator('.results .card[data-id="lsv-900003"] .card-title a').click();
  await p.waitForSelector('[data-gallery][data-ready]');
  const h1 = await p.locator('main h1').innerText(), kind = await p.locator('.rg-slide').first().getAttribute('data-kind');
  if (!/Gamma/.test(h1) || kind !== 'photo') throw new Error(`${h1} ${kind}`);
  await p.locator('[data-add]').click();
  await p.goto(`${BASE}/fr/panier/`); await p.waitForSelector('[data-app-root] .line');
  const lines = await p.locator('[data-app-root] .line').allInnerTexts();
  if (!lines.some(x => /Gamma/.test(x))) throw new Error(`basket: ${lines.join(' | ')}`);
  await p.goto(`${BASE}/fr/${cat.fabricSeg.fr}/${cat.paths[`fr:${realIds[0]}`]}/`);
  await p.waitForSelector('[data-soon]');
  if (!(await p.locator('[data-add]').isDisabled())) throw new Error('a withdrawn fabric can still be added');
  await ctx.close();
  if (perrs.length) throw new Error(perrs.slice(0, 2).join(' | '));
  return `new design first, ${gone} withdrawn cards hidden, product shell, basket, "no longer sold"`;
});
await run('R4 Sold out live (Worker answers mocked): a colour marked « Épuisé » after the bake cannot be chosen, even from an older copy kept in the tab or after the basket was used; the basket flags it and blocks the order; a fabric sold out in every colour is marked on its card', async () => {
  if (!realIds.length) return 'skipped: no real fabric in this build';
  const fixture = JSON.parse(readFileSync('tests/fixtures/real/catalogue.json', 'utf8')), state = await (await fetch(`${BASE}/data/shop-state.json`)).json(), baked = state.v;
  const A = fixture.designs[0], pid = A.ref.toLowerCase(), vid = i => A.colours[i].sku.toLowerCase();
  // the live catalogue as the Worker would answer it: version v, the colours listed in `out` marked « Épuisé » (never a quantity)
  let v = baked + 1, out = [];
  const designs = () => fixture.designs.map(d => d.id !== A.id ? d : { ...d, colours: d.colours.map((c, i) => out.includes(i) ? { ...c, stock: { status: 'out', maxCm: 0 } } : c) });
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 900 }, locale: 'fr-FR' }), asked = [];
  await ctx.route('**/api/shop-state', r => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ...state, v }) }));
  await ctx.route('**/api/designs*', r => { asked.push(r.request().url()); return r.fulfill({ status: 200, contentType: 'application/json; charset=utf-8', body: JSON.stringify({ version: v, designs: designs() }) }); });
  const p = await ctx.newPage(), perrs = errorsOf(p);
  // nothing sold out yet: the shopper puts colour 2 in the basket (the browser then keeps its own copy, linore.db)
  await p.goto(`${BASE}${pdpOf('fr', { id: pid })}?v=${vid(1)}`);
  await p.waitForSelector('[data-gallery][data-ready]');
  await p.waitForFunction(() => !!sessionStorage.getItem('linore.live'));
  if (await p.locator(`input[name=variant][value="${vid(1)}"]`).isDisabled()) throw new Error('disabled before it was marked');
  await p.locator('[data-add]').click();
  await p.waitForFunction(() => !!localStorage.getItem('linore.db') && (JSON.parse(localStorage.getItem('linore.cart') || '[]')).length > 0);
  // the owner marks colour 2 « Épuisé »: the next version. The tab still holds the copy of the version before (10 minutes)
  v = baked + 2; out = [1];
  await p.evaluate(() => localStorage.removeItem('linore.shop'));
  await p.goto(`${BASE}${pdpOf('fr', { id: pid })}?v=${vid(1)}`);
  await p.waitForFunction(id => document.querySelector(`input[name=variant][value="${id}"]`)?.disabled, vid(1), { timeout: 8000 }).catch(() => { throw new Error('the sold-out colour can still be chosen (older copy or basket used)'); });
  if (await p.locator(`input[name=variant][value="${vid(0)}"]`).isDisabled()) throw new Error('the other colour was disabled too');
  if (!asked.some(u => u.includes(`v=${baked + 2}`))) throw new Error(`the newer catalogue was not asked for its version: ${asked.join(' ')}`);
  const qtyOf = id => p.evaluate(id => JSON.parse(localStorage.getItem('linore.cart') || '[]').filter(l => l.variantId === id).reduce((a, l) => a + l.qty, 0), id);
  const before = await qtyOf(vid(1));
  await p.locator(`input[name=variant][value="${vid(1)}"]`).check({ force: true, timeout: 1000 }).catch(() => undefined);
  if (await p.locator(`input[name=variant][value="${vid(1)}"]`).isChecked()) await p.locator('[data-add]').click({ timeout: 1000 }).catch(() => undefined);
  await p.waitForTimeout(300);
  if ((await qtyOf(vid(1))) !== before) throw new Error('the sold-out colour was added anyway');
  // the basket: the line already in it is flagged and the order cannot start
  await p.goto(`${BASE}/fr/panier/`); await p.waitForSelector('[data-app-root] .line');
  await p.waitForFunction(() => /Épuisé/.test(document.querySelector('[data-app-root]')?.textContent || ''), null, { timeout: 8000 }).catch(() => { throw new Error('the basket does not say the colour is sold out'); });
  const go = p.locator('[data-app-root] a.btn-primary', { hasText: /Commander|commande/i }).first();
  if ((await go.getAttribute('aria-disabled')) !== 'true') throw new Error('the order can still start');
  await p.screenshot({ path: `${SHOTS}/R4-basket-sold-out.png` });
  // every colour sold out: its card on the fabric list says « Épuisé »
  v = baked + 3; out = A.colours.map((_, i) => i);
  await p.evaluate(() => localStorage.removeItem('linore.shop'));
  await p.goto(`${BASE}/fr/tissus/`);
  await p.waitForFunction(id => /Épuisé/.test(document.querySelector(`.results .card[data-id="${id}"] .card-badges`)?.textContent || ''), pid, { timeout: 8000 }).catch(() => { throw new Error('the card of a fabric sold out in every colour does not say so'); });
  await ctx.close();
  if (perrs.length) throw new Error(perrs.slice(0, 2).join(' | '));
  return 'swatch disabled from the newer version, add refused, basket flagged and blocked, card marked';
});
await run('R8 A sold-out colour asked by its link (?v=) stays shown with « Épuisé » (stock line, swatch to a screen reader, button off), baked and live; another colour can then be bought', async () => {
  // release check of 11 Dec 2026: ?v=<sold-out colour> silently showed another colour, and the swatch said only its name
  if (!realIds.length) return 'skipped: no real fabric in this build';
  const fixture = JSON.parse(readFileSync('tests/fixtures/real/catalogue.json', 'utf8')), state = await (await fetch(`${BASE}/data/shop-state.json`)).json();
  const soldAtBake = fixture.designs.flatMap(d => d.colours.filter(c => ['out', 'soon'].includes(c.stock?.status)).map(c => ({ d, c })))[0];
  const A = fixture.designs[0], liveOut = A.colours[1];
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 900 }, locale: 'fr-FR' });
  await ctx.route('**/api/shop-state', r => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ...state, v: state.v + 1 }) }));
  await ctx.route('**/api/designs*', r => r.fulfill({ status: 200, contentType: 'application/json; charset=utf-8', body: JSON.stringify({ version: state.v + 1, designs: fixture.designs.map(d => d.id !== A.id ? d : { ...d, colours: d.colours.map(c => c.id === liveOut.id ? { ...c, stock: { status: 'out', maxCm: 0 } } : c) }) }) }));
  const p = await ctx.newPage(), perrs = errorsOf(p), notes = [];
  const shown = async (d, c, how) => {
    const id = c.sku.toLowerCase();
    await p.goto(`${BASE}${pdpOf('fr', { id: d.ref.toLowerCase() })}?v=${id}`);
    await p.waitForSelector('[data-gallery][data-ready]');
    await p.waitForFunction(() => !!sessionStorage.getItem('linore.live'), null, { timeout: 8000 });
    await p.waitForFunction(id => document.querySelector(`input[name=variant][value="${id}"]`)?.disabled, id, { timeout: 8000 }).catch(() => { throw new Error(`${how}: the colour is not marked sold out`); });
    await p.waitForTimeout(300);
    const s = await p.evaluate(id => {
      const r = document.querySelector(`input[name=variant][value="${id}"]`), lab = r.closest('label'), st = document.querySelector('form[data-buy] [data-stock]');
      return { checked: r.checked, name: document.querySelector('[data-colour-name]')?.textContent, stock: st.hidden ? '' : st.textContent, add: document.querySelector('[data-add]').disabled,
        sr: lab.querySelector('.sr')?.textContent, title: lab.querySelector('span[title]')?.getAttribute('title'), strike: getComputedStyle(lab, '::after').content !== 'none', url: location.search };
    }, id);
    const said = `${c.name} : Épuisé`;
    if (!s.checked) throw new Error(`${how}: another colour is shown instead (${s.name})`);
    if (s.name !== c.name) throw new Error(`${how}: the colour named is ${s.name}`);
    if (s.stock !== 'Épuisé') throw new Error(`${how}: the stock line reads « ${s.stock} »`);
    if (!s.add) throw new Error(`${how}: « Ajouter au panier » can be pressed`);
    if (s.sr !== said || s.title !== said) throw new Error(`${how}: the swatch says « ${s.sr} » / « ${s.title} »`);
    if (!s.strike) throw new Error(`${how}: the swatch is not struck through`);
    if (!s.url.includes(`v=${id}`)) throw new Error(`${how}: the address lost the colour (${s.url})`);
    // another colour of the same fabric can still be bought from here
    const other = d.colours.find(x => x.id !== c.id && x.id !== liveOut.id && !['out', 'soon'].includes(x.stock?.status));
    if (other) {
      await p.locator(`label:has(input[name=variant][value="${other.sku.toLowerCase()}"])`).click();
      await p.waitForFunction(() => !document.querySelector('[data-add]').disabled, null, { timeout: 5000 }).catch(() => { throw new Error(`${how}: another colour cannot be added`); });
      if (!(await p.locator('form[data-buy] [data-stock]').isHidden())) throw new Error(`${how}: « Épuisé » stays under a colour on sale`);
    }
    notes.push(`${how}: « ${said} »`);
  };
  if (soldAtBake) await shown(soldAtBake.d, soldAtBake.c, 'sold out at the bake');
  await shown(A, liveOut, 'marked « Épuisé » after the bake');
  await p.screenshot({ path: `${SHOTS}/R8-sold-out-colour.png` });
  await ctx.close();
  if (perrs.length) throw new Error(perrs.slice(0, 2).join(' | '));
  return notes.join('; ');
});
// ---------- R5 and R6 (fixer round 3, 11 Dec 2026): what the checkers only saw by hand ----------
// the published designs as the Worker answers them (fixture), the baked state, and the version after the bake
const liveFixture = () => JSON.parse(readFileSync('tests/fixtures/real/catalogue.json', 'utf8')).designs;
const mockLive = async (ctx, v, designs, state = {}) => {
  await ctx.route('**/api/shop-state', r => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ...bakedShop, u: '2099-01-01T00:00:00.000Z', ...state, v }) }));
  await ctx.route('**/api/designs*', r => r.fulfill({ status: 200, contentType: 'application/json; charset=utf-8', body: JSON.stringify({ version: v, designs }) }));
  await ctx.route('**/api/design-photos/**', r => {
    const u = new URL(r.request().url()), id = u.pathname.split('/').pop(), f = `tests/fixtures/real/media/${id}${u.searchParams.get('s') ? `-${u.searchParams.get('s')}` : ''}.png`;
    return r.fulfill({ status: 200, contentType: 'image/png', body: readFileSync(existsSync(f) ? f : `tests/fixtures/real/media/${id}.png`) });
  });
};
await run('R5 Sold out in every colour (Worker answers mocked): the fabric leaves the home panel and « Nos coups de cœur », the other fabrics stay', async () => {
  if (!realIds.length) return 'skipped: no real fabric in this build';
  const home = await (await fetch(`${BASE}/fr/`)).text(), items = JSON.parse(/<script[^>]*data-mp-items[^>]*>([\s\S]*?)<\/script>/.exec(home)[1]).items;
  const gone = items.find(x => x.isReal), keep = items.filter(x => x !== gone), designs = liveFixture();
  if (!gone || !keep.length) return 'skipped: the home panel needs two fabrics';
  const D = designs.find(d => d.ref.toLowerCase() === gone.id);
  const favs = p => p.evaluate(() => [...document.querySelectorAll('[data-favs] [data-fav]:not([hidden])')].map(c => c.dataset.fav));
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 900 }, locale: 'fr-FR' });
  // first a newer catalogue where nothing is sold out: the fabric stays (the check below is not empty)
  await mockLive(ctx, bakedShop.v + 1, designs);
  const p = await ctx.newPage(), perrs = errorsOf(p);
  await p.goto(`${BASE}/fr/`); await p.waitForSelector('[data-model-panel][data-ready]');
  await p.waitForFunction(() => !!sessionStorage.getItem('linore.live'), null, { timeout: 8000 });
  await p.waitForTimeout(400);
  if (!(await favs(p)).includes(gone.id)) throw new Error(`${gone.id} left the favourites while it can be ordered`);
  // then every colour of it « Épuisé »: the next version
  await ctx.unrouteAll({ behavior: 'ignoreErrors' });
  await mockLive(ctx, bakedShop.v + 2, designs.map(d => d !== D ? d : { ...d, colours: d.colours.map(c => ({ ...c, stock: { status: 'out', maxCm: 0 } })) }));
  await p.evaluate(() => { localStorage.removeItem('linore.shop'); sessionStorage.removeItem('linore.live'); });
  await p.goto(`${BASE}/fr/`); await p.waitForSelector('[data-model-panel][data-ready]');
  await p.waitForFunction(id => { const v = [...document.querySelectorAll('[data-favs] [data-fav]:not([hidden])')].map(c => c.dataset.fav); return v.length > 0 && !v.includes(id); }, gone.id, { timeout: 8000 })
    .catch(async () => { throw new Error(`« Nos coups de cœur » still shows ${gone.id}: ${(await favs(p)).join(' ')}`); });
  for (const k of keep) if (!(await favs(p)).includes(k.id)) throw new Error(`${k.id} left the favourites too`);
  // the panel moves on and never comes back to it, whichever way it turns
  await p.waitForFunction(n => !document.querySelector('[data-mp-name]').textContent.trim().startsWith(n), gone.name, { timeout: 8000 })
    .catch(() => { throw new Error(`the home panel still shows ${gone.name}`); });
  const seen = [await p.locator('[data-mp-name]').innerText()], step = p.locator('[data-mp-step="1"]');
  if (await step.isVisible()) for (let k = 0; k <= items.length; k++) { await step.click(); await p.waitForTimeout(350); seen.push(await p.locator('[data-mp-name]').innerText()); }
  if (seen.some(n => n.trim().startsWith(gone.name))) throw new Error(`the panel came back to ${gone.name}: ${seen.join(' | ')}`);
  if (!seen.some(n => keep.some(k => n.trim().startsWith(k.name)))) throw new Error(`the panel shows none of the other fabrics: ${seen.join(' | ')}`);
  await p.screenshot({ path: `${SHOTS}/R5-home-sold-out.png` });
  await ctx.close();
  if (perrs.length) throw new Error(perrs.slice(0, 2).join(' | '));
  return `${gone.id} out of the favourites and the panel (${seen.length} turns), ${keep.map(k => k.id).join(' ')} kept`;
});
await run('R6 Season order live (Worker answers mocked): the fabric list follows ShopState.lead with no rebuild, a fabric published since the bake included', async () => {
  if (!realIds.length) return 'skipped: no real fabric in this build';
  // a satin published after the bake (its card comes from the live catalogue) beside the baked fabrics of another family
  const gamma = { ...JSON.parse(readFileSync('tests/fixtures/real/live.json', 'utf8')).designs.find(d => d.ref === 'LSV-900003'), family: 'satin' };
  const designs = [...liveFixture(), gamma], v = bakedShop.v + 1;
  const orderWith = async lead => {
    const ctx = await browser.newContext({ viewport: { width: 1366, height: 900 }, locale: 'fr-FR' });
    await mockLive(ctx, v, designs, { lead, star: [] });
    const p = await ctx.newPage(), perrs = errorsOf(p);
    // the state is read once on any page, then the list follows it (the next page, as the visitor arrives)
    await p.goto(`${BASE}/fr/`); await p.waitForSelector('[data-model-panel][data-ready]');
    await p.waitForFunction(() => !!localStorage.getItem('linore.shop'), null, { timeout: 8000 });
    await p.goto(`${BASE}/fr/tissus/`);
    await p.waitForSelector('.results .grid.dom-ordered');
    await p.waitForSelector('.results .card[data-id="lsv-900003"]', { timeout: 8000 });
    await p.waitForTimeout(300);
    const ids = await p.locator('.results .card:not([hidden])').evaluateAll(cs => cs.map(c => `${c.dataset.id}:${c.dataset.fam || '-'}`));
    await ctx.close();
    if (perrs.length) throw new Error(perrs.slice(0, 2).join(' | '));
    return ids;
  };
  const satinFirst = await orderWith(['satin', 'peach']), peachFirst = await orderWith(['peach', 'satin']);
  if (satinFirst[0] !== 'lsv-900003:satin') throw new Error(`lead satin: ${satinFirst.slice(0, 4).join(' ')}`);
  const fams = ids => ids.slice(0, realIds.length + 1).map(x => x.split(':')[1]).join(',');
  if (fams(peachFirst) !== `${realIds.map(() => 'peach').join(',')},satin`) throw new Error(`lead peach: ${peachFirst.slice(0, 4).join(' ')}`);
  return `satin first: ${satinFirst.slice(0, 3).join(' ')}; peach first: ${peachFirst.slice(0, 3).join(' ')}`;
});
await run('R7 Sold out a moment ago (Worker answers mocked): the basket and the checkout ask the shop afresh, flag the line and block the order; a refusal by the server names the line', async () => {
  if (!realIds.length) return 'skipped: no real fabric in this build';
  const designs0 = liveFixture(), A = designs0[0], pid = A.ref.toLowerCase(), vid = A.colours[0].sku.toLowerCase();
  let v = bakedShop.v + 1, out = false;
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 900 }, locale: 'fr-FR' });
  // how each page asks the shop state (the basket and the checkout must skip the browser's copy and the HTTP cache)
  await ctx.addInitScript(() => { const f = window.fetch; window.__stateAsked = []; window.fetch = (u, o) => { if (String(u).includes('/api/shop-state')) window.__stateAsked.push(o?.cache || 'default'); return f(u, o); }; });
  await ctx.route('**/api/shop-state', r => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ...bakedShop, u: '2099-01-01T00:00:00.000Z', v }) }));
  await ctx.route('**/api/designs*', r => r.fulfill({ status: 200, contentType: 'application/json; charset=utf-8', body: JSON.stringify({ version: v, designs: designs0.map(d => d !== A || !out ? d : { ...d, colours: d.colours.map((c, i) => i ? c : { ...c, stock: { status: 'out', maxCm: 0 } }) }) }) }));
  const p = await ctx.newPage(), perrs = errorsOf(p);
  // the shopper puts the colour in the basket while it is on sale: the browser now keeps the shop state for a minute
  await p.goto(`${BASE}${pdpOf('fr', { id: pid })}?v=${vid}`); await p.waitForSelector('[data-gallery][data-ready]');
  await p.waitForFunction(() => !!localStorage.getItem('linore.shop') && !!sessionStorage.getItem('linore.live'), null, { timeout: 8000 });
  await p.locator('[data-add]').click();
  await p.waitForFunction(() => JSON.parse(localStorage.getItem('linore.cart') || '[]').length > 0);
  // the owner marks it « Épuisé » a few seconds later
  v = bakedShop.v + 2; out = true;
  await p.goto(`${BASE}/fr/panier/`); await p.waitForSelector('[data-app-root] .line');
  await p.waitForFunction(() => /Épuisé/.test(document.querySelector('[data-app-root]')?.textContent || ''), null, { timeout: 8000 })
    .catch(() => { throw new Error('the basket does not flag the colour sold out a moment ago (it kept the copy of the last minute)'); });
  if ((await p.locator('[data-app-root] a.btn-primary', { hasText: /Commander|commande/i }).first().getAttribute('aria-disabled')) !== 'true') throw new Error('the order can still start');
  const modes = await p.evaluate(() => window.__stateAsked);
  if (!modes.length || modes.some(m => m !== 'no-store')) throw new Error(`the basket asked the shop state with cache ${modes.join(',') || 'never'}`);
  // the checkout opened anyway: the line says « Épuisé », the reason is written above the button, which is off
  await p.goto(`${BASE}/fr/commande/`); await p.waitForSelector('[data-co] [data-summary] .line');
  await p.waitForFunction(() => /Épuisé/.test(document.querySelector('[data-summary]')?.textContent || ''), null, { timeout: 8000 })
    .catch(() => { throw new Error('the checkout does not flag the line'); });
  if (!(await p.locator('[data-pay]').isDisabled())) throw new Error('the checkout can still pay');
  if (!/vient d’être épuisé/.test(await p.locator('[data-sold-out]').innerText().catch(() => ''))) throw new Error('the checkout does not say why it cannot pay');
  // back on sale, then sold out while the shopper types: the server refuses, and the checkout names the line
  v = bakedShop.v + 3; out = false;
  await p.goto(`${BASE}/fr/commande/`); await p.waitForSelector('[data-co] [data-summary] .line');
  await p.waitForFunction(() => !document.querySelector('[data-pay]')?.disabled, null, { timeout: 8000 });
  await ctx.route('**/api/orders', r => r.request().method() !== 'POST' ? r.continue() : r.fulfill({ status: 409, contentType: 'application/json', body: JSON.stringify({ error: 'sold_out', variants: [vid], message: { fr: 'x', en: 'x', es: 'x', de: 'x', it: 'x', ar: 'x' } }) }));
  for (const [k, val] of [['email', 'camille.r7@example.com'], ['first', 'Camille'], ['last', 'Test'], ['address', '12 rue de la Demo'], ['postcode', '75011'], ['city', 'Paris'], ['phone', '06 12 34 56 78']]) await p.fill(`#${k}`, val);
  await p.locator('[data-pay]').click();
  await p.waitForFunction(() => /vient d’être épuisé/.test(document.querySelector('[data-form-err]')?.textContent || ''), null, { timeout: 8000 })
    .catch(async () => { throw new Error(`no sold-out message after the server refused: « ${await p.locator('[data-form-err]').innerText()} »`); });
  const said = await p.locator('[data-form-err]').innerText(), name = A.name;
  if (!said.includes(name)) throw new Error(`the message does not name the fabric: ${said}`);
  if (!/Épuisé/.test(await p.locator('[data-summary]').innerText()) || !(await p.locator('[data-pay]').isDisabled())) throw new Error('the refused line is not flagged, or the button is still on');
  if (await p.locator('text=Demande de commande').count()) throw new Error('the order was confirmed');
  await p.screenshot({ path: `${SHOTS}/R7-checkout-sold-out.png` });
  await ctx.close();
  if (perrs.length) throw new Error(perrs.slice(0, 2).join(' | '));
  return `basket asked afresh (${modes.join(',')}) and flagged; checkout flagged with its reason; server refusal named « ${said.slice(0, 60)}… »`;
});
// ---------- WS1b: the owner's live switches (home model panel, favourites, stars, samples, season), Worker answers mocked ----------
const liveShop = (ctx, o = {}) => ctx.route('**/api/shop-state', r => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ...bakedShop, u: '2099-01-01T00:00:00.000Z', ...o }) }));
await run('R9 Basket with a fabric withdrawn after the bake (Worker answers mocked): the line names the fabric and its colour and says « Ce tissu n’est plus vendu », « Commander » looks and is off with one line saying why; removing the line opens the order', async () => {
  // release check of 11 Dec 2026: the line showed the internal id, and the blocked « Commander » looked active
  if (!realIds.length) return 'skipped: no real fabric in this build';
  const designs = liveFixture(), A = designs[0], B = designs.find(d => d !== A && d.colours.some(c => !['out', 'soon'].includes(c.stock?.status)));
  if (!B) return 'skipped: needs a second fabric on sale';
  const pid = A.ref.toLowerCase(), baked = shopCat.products.find(x => x.id === pid), bv = baked.variants.find(v => v.id === A.colours[0].sku.toLowerCase());
  const name = baked.name.fr, colour = bv.colourName?.fr || A.colours[0].name, sells = B.colours.find(c => !['out', 'soon'].includes(c.stock?.status));
  for (const [vw, phone] of [[{ width: 1366, height: 900 }, false], [{ width: 390, height: 844 }, true]]) {
    const ctx = await browser.newContext({ viewport: vw, locale: 'fr-FR', ...(phone ? { isMobile: true, hasTouch: true } : {}) });
    await liveShop(ctx, { v: bakedShop.v + 1 });
    await ctx.route('**/api/designs*', r => r.fulfill({ status: 200, contentType: 'application/json; charset=utf-8', body: JSON.stringify({ version: bakedShop.v + 1, designs: designs.filter(d => d !== A) }) }));
    await ctx.addInitScript(([a, b]) => { if (!localStorage.getItem('linore.cart.seeded')) { localStorage.setItem('linore.cart', JSON.stringify([a, b])); localStorage.setItem('linore.cart.seeded', '1'); } },
      [{ productId: pid, variantId: bv.id, qty: 200 }, { productId: B.ref.toLowerCase(), variantId: sells.sku.toLowerCase(), qty: 100 }]);
    const p = await ctx.newPage(), perrs = errorsOf(p);
    await p.goto(`${BASE}/fr/panier/`); await p.waitForSelector('[data-app-root] .line');
    const gone = p.locator('[data-app-root] .line', { hasText: 'n’est plus vendu' }).first();
    await gone.waitFor({ timeout: 8000 }).catch(() => { throw new Error('no line says « Ce tissu n’est plus vendu »'); });
    const said = await gone.innerText();
    if (!said.includes(name) || !said.includes(colour)) throw new Error(`the withdrawn line does not name « ${name} » and « ${colour} »: « ${said} »`);
    if (/lsv-|0f1ce5e0/i.test(said)) throw new Error(`the withdrawn line shows an internal id: « ${said} »`);
    const btns = await p.evaluate(() => [...document.querySelectorAll('[data-app-root] a.btn-primary, [data-cartbar] a.btn-primary')].filter(a => /Commander/.test(a.textContent)).map(a => { const s = getComputedStyle(a); return { off: a.getAttribute('aria-disabled'), href: a.getAttribute('href'), opacity: Number(s.opacity), events: s.pointerEvents, shown: !!a.offsetParent || s.position === 'fixed' }; }));
    if (!btns.length) throw new Error('no « Commander » button');
    for (const b of btns) {
      if (b.off !== 'true') throw new Error(`« Commander » is not marked off: ${JSON.stringify(b)}`);
      if (b.href) throw new Error(`« Commander » still leads somewhere (${b.href})`);
      if (!(b.opacity <= 0.5) || b.events !== 'none') throw new Error(`« Commander » looks active: ${JSON.stringify(b)}`);
    }
    const why = await p.locator('[data-app-root] [data-cart-why]').innerText().catch(() => '');
    if (!/retirez/i.test(why)) throw new Error(`no line says why the order cannot start: « ${why} »`);
    if (!phone) await p.screenshot({ path: `${SHOTS}/R9-basket-withdrawn.png` });
    // the shopper removes the line: the order can start
    await gone.locator('[data-rm]').click();
    await p.waitForFunction(() => { const a = [...document.querySelectorAll('[data-app-root] a.btn-primary')].find(x => /Commander/.test(x.textContent)); return a && a.getAttribute('aria-disabled') !== 'true' && !!a.getAttribute('href'); }, null, { timeout: 8000 })
      .catch(() => { throw new Error('« Commander » stays off once the line is removed'); });
    if (await p.locator('[data-app-root] [data-cart-why]').count()) throw new Error('the « why » line stays once the basket can be ordered');
    await ctx.close();
    if (perrs.length) throw new Error(perrs.slice(0, 2).join(' | '));
  }
  return `« ${name} – ${colour} » named and « n’est plus vendu »; « Commander » off (opacity, no pointer, no link) with its reason, desktop and phone; on again after removing the line`;
});
// from now on, layout shifts of what we test (elements inside `within`): window.__shift (the page's font swap at load is
// measured by the web vitals run)
const watchShifts = (p, within) => p.evaluate(sel => { window.__shift = 0; new PerformanceObserver(l => { for (const e of l.getEntries()) if (!e.hadRecentInput && (e.sources || []).some(x => x.node?.nodeType === 1 && x.node.closest(sel))) window.__shift += e.value; }).observe({ type: 'layout-shift' }); }, within);
// layout shifts caused by what we test (elements inside `within`) since the page opened
const clsOf = (p, within) => p.evaluate(sel => new Promise(res => { let v = 0; new PerformanceObserver(l => { for (const e of l.getEntries()) if (!e.hadRecentInput && (e.sources || []).some(x => x.node?.nodeType === 1 && x.node.closest(sel))) v += e.value; }).observe({ type: 'layout-shift', buffered: true }); setTimeout(() => res(Math.round(v * 1000) / 1000), 700); }), within);
await run('P1 Home panel: turns by itself after heroSeconds without moving the page, the fabric big, its sewing idea in the bubble, buttons and swipe', async () => {
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 900 }, locale: 'fr-FR' });
  await liveShop(ctx, { heroSeconds: 5 });
  const p = await ctx.newPage(), perrs = errorsOf(p);
  await p.goto(`${BASE}/fr/`);
  await p.waitForSelector('[data-model-panel][data-ready]');
  await p.mouse.move(5, 895);
  await watchShifts(p, '[data-model-panel], [data-favs], .hero-more');
  const name = () => p.locator('[data-mp-name]').innerText(), n0 = await name(), t0 = Date.now();
  if (!(await p.locator('.mp-face.f-front img').evaluate(i => i.complete && i.naturalWidth > 0 && i.getAttribute('fetchpriority') === 'high'))) throw new Error('first image not loaded first');
  if (!/^Le tissu|Illustration|Photo/.test(await p.locator('[data-mp-mark]').innerText())) throw new Error('no picture label');
  if (!(await p.locator('.mp-face.f-front img').getAttribute('class') || '').includes('mp-fab')) throw new Error('the panel does not lead with the fabric');
  await p.waitForFunction(n => document.querySelector('[data-mp-name]').textContent !== n, n0, { timeout: 9000 });
  const secs = (Date.now() - t0) / 1000;
  await p.waitForTimeout(900);
  const cls = Math.round(await p.evaluate(() => window.__shift) * 1000) / 1000;
  if (cls > 0) throw new Error(`layout shift ${cls}`);
  if (await p.locator('[data-mp-live]').innerText()) throw new Error('an automatic turn was announced');
  const n1 = await name();
  await p.locator('[data-mp-step="1"]').click();
  await p.waitForFunction(n => document.querySelector('[data-mp-name]').textContent !== n, n1, { timeout: 4000 });
  if (!(await p.locator('[data-mp-live]').innerText())) throw new Error('a manual change was not announced');
  await p.screenshot({ path: `${SHOTS}/P1-model-panel.png` });
  // the bubble (a button) shows the sewing idea big, the rotation rests, and the bubble then brings the fabric back
  const bubble = p.locator('[data-mp-bubble]:not([hidden])');
  // a fabric with a sewing idea must show its bubble (finisher review of 10 Dec 2026: the check was skipped when it was missing)
  const withIdea = await p.evaluate(() => { const d = JSON.parse(document.querySelector('script[data-mp-items]').textContent), n = document.querySelector('[data-mp-name]').textContent.trim(); return d.items.some(i => i.model && n.startsWith(i.name)); });
  if (withIdea && !(await bubble.count())) throw new Error('the fabric shown has a sewing idea but no bubble');
  if (await bubble.count()) {
    const n2 = await name();
    // the click can land while the manual turn is still running (its words change halfway): the sewing idea then comes when
    // the turn ends (model-panel.ts showModel), so wait for it rather than a fixed 300 ms, which raced the turn (11 Dec 2026)
    await bubble.click();
    await p.waitForFunction(() => document.querySelector('[data-mp-bubble]:not([hidden])')?.getAttribute('aria-pressed') === 'true', null, { timeout: 3000 }).catch(() => undefined);
    if ((await bubble.getAttribute('aria-pressed')) !== 'true' || (await p.locator('[data-mp-mark]').innerText()) !== 'Idée couture') throw new Error('the bubble did not show the sewing idea');
    if ((await p.locator('.mp-face.f-front img').getAttribute('class') || '').includes('mp-fab')) throw new Error('the model is not big');
    await p.mouse.move(5, 895); await p.waitForTimeout(6000);
    if ((await name()) !== n2) throw new Error('the panel turned away from the sewing idea');
    await bubble.focus(); await p.keyboard.press('Enter'); await p.waitForTimeout(300);
    if ((await bubble.getAttribute('aria-pressed')) !== 'false' || !(await p.locator('.mp-face.f-front img').getAttribute('class') || '').includes('mp-fab')) throw new Error('Enter did not bring the fabric back');
    await p.screenshot({ path: `${SHOTS}/P1-model-panel-bubble.png` });
  }
  await ctx.close();
  // phones: swipe changes the product
  const m = await browser.newContext({ ...pw.devices['Pixel 7'], locale: 'fr-FR' });
  await liveShop(m, { heroSeconds: 30 });
  const q = await m.newPage();
  await q.goto(`${BASE}/fr/`); await q.waitForSelector('[data-model-panel][data-ready]');
  const s0 = await q.locator('[data-mp-name]').innerText();
  await q.locator('[data-mp-stage]').evaluate(el => { const b = el.getBoundingClientRect(), y = b.top + b.height / 2, o = { pointerType: 'touch', bubbles: true, isPrimary: true, pointerId: 7 };
    el.dispatchEvent(new PointerEvent('pointerdown', { ...o, clientX: b.right - 30, clientY: y })); el.dispatchEvent(new PointerEvent('pointerup', { ...o, clientX: b.left + 30, clientY: y + 6 })); });
  await q.waitForFunction(n => document.querySelector('[data-mp-name]').textContent !== n, s0, { timeout: 4000 });
  if (!(await noOverflow(q))) throw new Error('home overflows on a phone');
  await q.screenshot({ path: `${SHOTS}/P1-model-panel-phone.png` });
  await m.close();
  if (perrs.length) throw new Error(perrs.slice(0, 2).join(' | '));
  return `${n0} → ${n1} after ${secs.toFixed(1)} s, CLS ${cls}, next button announced, sewing idea in the bubble and back, swipe ok`;
});
await run('P2 Reduced motion: no auto-advance and no 3D, the buttons still change the product', async () => {
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 900 }, locale: 'fr-FR', reducedMotion: 'reduce' });
  await liveShop(ctx, { heroSeconds: 5 });
  const p = await ctx.newPage(), perrs = errorsOf(p);
  await p.goto(`${BASE}/fr/`); await p.waitForSelector('[data-model-panel][data-ready]');
  await p.mouse.move(5, 895);
  const n0 = await p.locator('[data-mp-name]').innerText();
  await p.waitForTimeout(7000);
  if (await p.locator('[data-mp-name]').innerText() !== n0) throw new Error('it turned by itself');
  if (await p.locator('.mp-spin').evaluate(e => getComputedStyle(e).transform) !== 'none') throw new Error('3D under reduced motion');
  await p.locator('[data-mp-step="1"]').click();
  await p.waitForFunction(n => document.querySelector('[data-mp-name]').textContent !== n, n0, { timeout: 4000 });
  await ctx.close();
  if (perrs.length) throw new Error(perrs.slice(0, 2).join(' | '));
  return 'still for 7 s, next button works';
});
await run('P3 Samples switched off in the admin: hidden at once everywhere, remembered before the first paint, a sample page says so (noindex)', async () => {
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 900 }, locale: 'fr-FR' });
  await liveShop(ctx, { samplesOnShop: false });
  const p = await ctx.newPage(), perrs = errorsOf(p);
  // this browser's demonstration back office holds the sample fabrics (so does its basket): they stay off the shop too
  await p.goto(`${BASE}/admin/`); await p.evaluate(DEMO_SESSION); await p.reload(); await p.waitForSelector('.kpis');
  const sample = await p.evaluate(ids => JSON.parse(localStorage.getItem('linore.db') || '{"products":[]}').products.find(x => !ids.includes(x.id) && x.status === 'published' && x.material !== 'notions'), realIds);
  if (!sample) throw new Error('no sample fabric in the demonstration back office');
  await p.goto(`${BASE}/fr/tissus/`);
  await p.waitForFunction(() => document.documentElement.classList.contains('no-samples'));
  // the count is written once the live state is applied: wait for it rather than a fixed time (finisher review of 10 Dec 2026)
  await p.waitForFunction(n => !n || (document.querySelector('[data-result-count]')?.textContent || '').includes(String(n)), realIds.length, { timeout: 5000 }).catch(() => {});
  const shown = await p.locator('.results .card:visible').count(), samples = await p.locator('.results .card[data-sample]:visible').count();
  const count = await p.locator('[data-result-count]').innerText();
  if (samples || shown !== realIds.length) throw new Error(`${samples} samples and ${shown} cards shown`);
  if (realIds.length && !count.includes(String(realIds.length))) throw new Error(`count "${count}"`);
  // the next page knows it before its first paint (no flash of samples)
  await p.goto(`${BASE}/fr/`, { waitUntil: 'commit' });
  await p.waitForSelector('html.no-samples', { state: 'attached', timeout: 3000 });
  await p.waitForLoadState('load');
  if (await p.locator('[data-sample]:visible').count()) throw new Error('a sample row, card or menu entry is still visible on the home page');
  // the sample's address in the shop (the back office's « Preview in the shop » link): nothing to buy, not indexed
  await p.goto(`${BASE}/fr/tissu/?id=${sample.id}`);
  await p.waitForFunction(() => /fait couper/.test(document.querySelector('[data-app-root]')?.textContent || ''));
  if (await p.locator('[data-add]').count()) throw new Error('a sample can still be added from its address');
  if (!/noindex/.test(await p.locator('meta[name=robots]').getAttribute('content') || '')) throw new Error('the sample address can be indexed');
  // its own page exists only when the build baked the samples (--samples=on; the owner's switch has kept them out since
  // 4 Dec 2026): there it says the sample is no longer offered
  const own = shopCat.paths[`fr:${sample.id}`];
  if (own) {
    await p.goto(`${BASE}/fr/${shopCat.fabricSeg.fr}/${own}/`);
    await p.waitForSelector('.sample-off', { state: 'visible' });
    await p.waitForFunction(() => /noindex/.test(document.querySelector('meta[name=robots]')?.content || ''));
    if (!(await p.locator('.buy [data-add]').isDisabled())) throw new Error('a sample can still be added');
  }
  await p.screenshot({ path: `${SHOTS}/P3-sample-off.png` });
  await p.goto(`${BASE}/fr/recherche/?q=${encodeURIComponent(sample.name.fr)}`);
  await p.waitForTimeout(1200);
  if (await p.locator('[data-search-results] .card[data-sample]').count()) throw new Error('search still shows samples');
  await ctx.close();
  if (perrs.length) throw new Error(perrs.slice(0, 2).join(' | '));
  return `${shown} real cards; ${sample.name.fr} at its address: nothing to buy, noindex${own ? ', its page closed' : ' (no page baked)'}; search without samples`;
});
await run('P4 Star: the starred fabric leads the listing and "Our favourites" from the next page, without layout shift', async () => {
  const ids = shopCat.products.filter(x => x.status === 'published').map(x => x.id), star = realIds.length ? realIds[realIds.length - 1] : ids[1];
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 900 }, locale: 'fr-FR' });
  await liveShop(ctx, { star: [star] });
  const p = await ctx.newPage(), perrs = errorsOf(p);
  await p.goto(`${BASE}/fr/`); await p.waitForSelector('[data-model-panel][data-ready]'); await p.waitForTimeout(500);
  await p.goto(`${BASE}/fr/tissus/`);
  await p.waitForSelector('.results .grid.dom-ordered');
  // a plain fabric's colours may show on cards led by its other width, which name it in data-also (Owner's colour cards)
  const firstCard = p.locator('.results .card').first(), first = await firstCard.getAttribute('data-id'), also = ((await firstCard.getAttribute('data-also')) || '').split(' '), cls = await clsOf(p, '.results .card');
  if (first !== star && !also.includes(star)) throw new Error(`first card ${first} (also ${also.join(' ') || 'none'}), starred ${star}`);
  if (cls > 0) throw new Error(`cards moved: layout shift ${cls}`);
  // sorting by price still works (the CSS order steps aside)
  await p.selectOption('[data-sort]', 'asc');
  const prices = await p.locator('.results .card:visible').evaluateAll(cs => cs.slice(0, 8).map(c => Number(c.dataset.price)));
  if (prices.some((x, i) => i && x < prices[i - 1])) throw new Error(`price sort ${prices.join(',')}`);
  await p.goto(`${BASE}/fr/`); await p.waitForSelector('[data-model-panel][data-ready]');
  const fav = await p.locator('[data-favs] [data-fav]:not([hidden])').first().getAttribute('data-fav');
  if (fav !== star) throw new Error(`first favourite ${fav}`);
  await ctx.close();
  if (perrs.length) throw new Error(perrs.slice(0, 2).join(' | '));
  return `${star} first in the listing and the favourites, CLS ${cls}`;
});
await run('P5 Season: the owner turns it off (no card, banner line or theme), or chooses one whatever the date', async () => {
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 900 }, locale: 'fr-FR' });
  await liveShop(ctx, { season: 'none' });
  const p = await ctx.newPage(), perrs = errorsOf(p);
  await p.goto(`${BASE}/fr/`); await p.waitForTimeout(800);
  await p.goto(`${BASE}/fr/`); await p.waitForTimeout(600);
  const off = await p.evaluate(() => ({ cls: document.documentElement.className, season: document.documentElement.dataset.season, tick: [...document.querySelectorAll('.at-fact-ev, .at-season-wrap')].some(e => !e.hidden) }));
  if (off.season !== 'none' || /\bev-/.test(off.cls) || off.tick) throw new Error(JSON.stringify(off));
  await ctx.close();
  const c2 = await browser.newContext({ viewport: { width: 1366, height: 900 }, locale: 'fr-FR' });
  await liveShop(c2, { season: 'spring' });
  const q = await c2.newPage();
  await q.goto(`${BASE}/fr/`); await q.waitForTimeout(800);
  await q.goto(`${BASE}/fr/`); await q.waitForTimeout(600);
  const on = await q.evaluate(() => ({ cls: document.documentElement.className, tick: [...document.querySelectorAll('.at-fact-ev')].filter(e => !e.hidden).map(e => e.dataset.ev) }));
  if (!/\bev-spring\b/.test(on.cls) || on.tick.join() !== 'spring') throw new Error(JSON.stringify(on));
  await c2.close();
  if (perrs.length) throw new Error(perrs.slice(0, 2).join(' | '));
  return 'none: no season dressing; spring: theme and banner line';
});
for (const w of [320, 360, 390, 430, 768, 1024, 1440]) await run(`Layout at ${w}px has no sideways scroll`, async () => {
  const ctx = await browser.newContext({ viewport: { width: w, height: 900 } }); const p = await ctx.newPage();
  const bad = [];
  for (const u of ['/fr/', '/fr/tissus/', pdpOf('fr', shopCat.products[0]), '/fr/studio-3d/']) { await p.goto(BASE + u); if (!(await noOverflow(p))) bad.push(u); }
  await ctx.close();
  if (bad.length) throw new Error(bad.join(', '));
  return '4 pages';
});
const axe = {};
if (AXE) for (const u of ['/fr/', '/fr/tissus/', pdpOf('fr', shopCat.products[0]), '/fr/studio-3d/', '/ar/', '/en/help/']) await run(`Accessibility (axe) ${u}`, async () => {
  const p = await desktop.newPage(); await p.emulateMedia({ reducedMotion: 'reduce' }); await p.goto(BASE + u); await p.addScriptTag({ content: AXE });
  const r = await p.evaluate(async () => (await window.axe.run(document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'] })).violations.map(v => ({ id: v.id, impact: v.impact, n: v.nodes.length })));
  await p.close();
  axe[u] = r;
  const serious = r.filter(v => v.impact === 'serious' || v.impact === 'critical');
  if (serious.length) throw new Error(serious.map(v => `${v.id}(${v.n})`).join(', '));
  return r.length ? `minor: ${r.map(v => v.id).join(', ')}` : 'no violations';
});
// ---------- the « Déstockage » (Owner's order 3 of 10 Dec 2026): a fabric put in it on the live state of a local build ----------
await run('D1 Déstockage: a fabric put in it shows the menu entry after « Tissus », its page, the product page and the basket at its clearance price; empty, the entry goes', async () => {
  const f = shopCat.products.find(p => p.real && p.variants.length > 1) || shopCat.products.find(p => p.variants.length > 1);
  if (!f) return 'skipped: no fabric with two colours in this build';
  const minor = f.priceMinor - 75, euros = (minor / 100).toFixed(2).replace('.', ',');
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 900 }, locale: 'fr-FR' });
  await liveShop(ctx, { clearance: [{ id: f.id, minor }] });
  const p = await ctx.newPage(), perrs = errorsOf(p);
  await p.goto(`${BASE}/fr/`);
  const li = p.locator('nav.nav li[data-dst]');
  await li.waitFor({ state: 'visible', timeout: 5000 });
  if ((await li.innerText()).trim() !== 'Déstockage') throw new Error(`menu says ${await li.innerText()}`);
  if (!(await li.evaluate(el => !!el.previousElementSibling?.querySelector('a.has-mega')))) throw new Error('not right after « Tissus »');
  await li.locator('a').click();
  await p.waitForURL(u => u.pathname === '/fr/destockage/');
  const card = p.locator(`[data-dst-page] article.card[data-id="${f.id}"]`);
  await card.waitFor({ state: 'visible', timeout: 5000 });
  if (await p.locator('[data-dst-page] article.card:visible').count() !== 1) throw new Error('another card is shown');
  if (await p.locator('[data-dst-empty]').isVisible()) throw new Error('the « nothing » line shows');
  await p.waitForFunction(id => document.querySelector(`article.card[data-id="${id}"] .card-dst`), f.id, { timeout: 5000 });
  if (Number(await card.locator('.card-price .price').first().getAttribute('data-eur')) !== minor) throw new Error('the card does not show the clearance price');
  if (await card.locator('s.was').count()) throw new Error('a crossed-out price without the 30 days');
  await p.screenshot({ path: `${SHOTS}/D1-destockage-page.png` });
  await card.locator('.card-title a').click();
  await p.waitForSelector('.buy-dst');
  if (!/déstockage/i.test(await p.locator('.buy-dst').innerText())) throw new Error('no Déstockage label on the product page');
  await p.waitForFunction(m => document.querySelector('.buy-price .price')?.getAttribute('data-eur') === String(m), minor, { timeout: 5000 });
  await p.waitForSelector('[data-buy][data-bound] [data-add]');
  await p.evaluate(() => localStorage.removeItem('linore.cart'));
  await p.locator('[data-add]').click();
  await p.goto(`${BASE}/fr/panier/`); await p.waitForSelector('[data-app-root] .line');
  const line = await p.locator('[data-app-root] .line').first().innerText();
  if (!line.includes(euros) || !/Déstockage/i.test(line)) throw new Error(`basket line: ${line}`);
  await p.screenshot({ path: `${SHOTS}/D1-destockage-basket.png` });
  await ctx.close();
  // the phone menu: right after « Tous les tissus »
  const m = await browser.newContext({ ...pw.devices['Pixel 7'], locale: 'fr-FR' });
  await liveShop(m, { clearance: [{ id: f.id, minor }] });
  const q = await m.newPage();
  await q.goto(`${BASE}/fr/`);
  await q.waitForFunction(() => document.querySelector('#drawer li[data-dst]') && !document.querySelector('#drawer li[data-dst]').hidden, null, { timeout: 5000 });
  if (!(await q.locator('#drawer li[data-dst]').evaluate(el => /\/fr\/tissus\/$/.test(el.previousElementSibling?.querySelector('a')?.getAttribute('href') || '')))) throw new Error('phone menu: not after « Tous les tissus »');
  await m.close();
  // nothing in it: no entry, the page says so (noindex in this build)
  const e = await browser.newContext({ viewport: { width: 1366, height: 900 }, locale: 'fr-FR' });
  await liveShop(e, { clearance: undefined });
  const r = await e.newPage();
  await r.goto(`${BASE}/fr/destockage/`); await r.waitForTimeout(800);
  if (await r.locator('nav.nav li[data-dst]').isVisible()) throw new Error('the entry shows while it is empty');
  if (!(await r.locator('[data-dst-empty]').isVisible())) throw new Error('no « nothing at the moment » line');
  if (await r.locator('[data-dst-page] article.card:visible').count()) throw new Error('a card shows while it is empty');
  if (!/noindex/.test(await r.locator('meta[name=robots]').getAttribute('content'))) throw new Error('the empty page can be indexed');
  // the owner's switch « always shown »: the entry shows even while it is empty
  await e.close();
  // (a new browser: the state is remembered a minute in each one)
  const al = await browser.newContext({ viewport: { width: 1366, height: 900 }, locale: 'fr-FR' });
  await liveShop(al, { clearanceMenu: 'always' });
  const s = await al.newPage(); await s.goto(`${BASE}/fr/`);
  await s.locator('nav.nav li[data-dst]').waitFor({ state: 'visible', timeout: 5000 });
  await al.close();
  if (perrs.length) throw new Error(perrs.slice(0, 2).join(' | '));
  return `${f.id} at ${euros} €: menu, page, product page, basket; empty: no entry, honest page; « always shown » works`;
});
// ---------- the Blog's buy boxes, the 3D Studio and every card after the build (release check of 11 Dec 2026) ----------
// a French Blog article with a buy box for each of these fabrics (read from the built pages, never a fixed name)
const blogWith = async (...ids) => {
  const index = await (await fetch(`${BASE}/fr/blog/`)).text();
  for (const href of new Set([...index.matchAll(/href="(\/fr\/blog\/[^"\/]+\/)"/g)].map(m => m[1]))) {
    const html = await (await fetch(`${BASE}${href}`)).text();
    if (ids.every(id => html.includes(`data-jbuy data-pid="${id}"`))) return href;
  }
  return null;
};
const cartLines = p => p.evaluate(() => { try { const l = JSON.parse(localStorage.getItem('linore.cart') || '[]'); return Array.isArray(l) ? l : []; } catch { return []; } });
await run('D2 Déstockage started after the build (Worker answers mocked): the product page, a Blog buy box and the 3D Studio show the clearance price the basket charges, never the baked price', async () => {
  // the release check found the Blog box and the Studio on the baked price while the basket and the bill had another one
  const f = shopCat.products.find(p => p.real && p.unit === 'm' && p.variants.length > 1 && p.variants.every(v => v.stock !== 'out'));
  if (!f) return 'skipped: no real fabric sold by the metre with two colours on sale';
  const href = await blogWith(f.id);
  if (!href) return 'skipped: no Blog buy box for it';
  const minor = f.priceMinor - 75, euros = (minor / 100).toFixed(2).replace('.', ','), v0 = f.variants[0].id, bad = [];
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 900 }, locale: 'fr-FR' });
  await liveShop(ctx, { clearance: [{ id: f.id, minor }] });
  const p = await ctx.newPage(), perrs = errorsOf(p);
  // the product page
  await p.goto(`${BASE}/fr/${shopCat.fabricSeg.fr}/${shopCat.paths[`fr:${f.id}`]}/`);
  await p.waitForFunction(m => document.querySelector('.buy-price .price')?.getAttribute('data-eur') === String(m), minor, { timeout: 6000 })
    .catch(async () => bad.push(`product page: ${await p.locator('.buy-price').innerText()}`));
  // the Blog box: its price per metre, then the basket line of what it adds
  await p.goto(`${BASE}${href}`); await p.waitForSelector(`form[data-jbuy][data-pid="${f.id}"]`);
  await p.evaluate(() => localStorage.removeItem('linore.cart'));
  const said = () => p.evaluate(id => { const f = document.querySelector(`form[data-jbuy][data-pid="${id}"]`); return (f.closest('.j-buy') || f.parentElement).querySelector('[data-jppm]').textContent; }, f.id);
  await p.waitForFunction(([id, e]) => { const f = document.querySelector(`form[data-jbuy][data-pid="${id}"]`); return (f.closest('.j-buy') || f.parentElement).querySelector('[data-jppm]').textContent.includes(e); }, [f.id, euros], { timeout: 6000 })
    .catch(async () => bad.push(`Blog box: ${await said()} a metre, the basket charges ${euros} €`));
  await p.screenshot({ path: `${SHOTS}/D2-blog-destockage.png` });
  await p.locator(`form[data-jbuy][data-pid="${f.id}"] [data-jadd]`).first().click();
  await p.goto(`${BASE}/fr/panier/`); await p.waitForSelector('[data-app-root] .line');
  const line = await p.locator('[data-app-root] .line').first().innerText();
  if (!line.includes(euros)) bad.push(`basket after the Blog box: ${line}`);
  // the 3D Studio: what it says the length costs is what the basket charges for it
  await p.evaluate(() => localStorage.removeItem('linore.cart'));
  await p.goto(`${BASE}/fr/studio-3d/?f=${v0}`); await p.waitForSelector('[data-s3-buy]:not([hidden]) [data-s3-add]:not([disabled])');
  await p.locator('[data-s3-add]').click();
  const qty = (await cartLines(p)).filter(l => l.variantId === v0).reduce((n, l) => n + l.qty, 0), want = Math.round(minor * qty / 100);
  if (!qty) bad.push('Studio: nothing went into the basket');
  await p.waitForFunction(w => document.querySelector('[data-s3-est] .price')?.getAttribute('data-eur') === String(w), want, { timeout: 6000 })
    .catch(async () => bad.push(`Studio: « ${await p.locator('[data-s3-est]').innerText()} » for ${qty / 100} m, the basket charges ${(want / 100).toFixed(2)} €`));
  await p.screenshot({ path: `${SHOTS}/D2-studio-destockage.png` });
  await ctx.close();
  if (bad.length) throw new Error(bad.join(' | '));
  if (perrs.length) throw new Error(perrs.slice(0, 2).join(' | '));
  return `${f.id} at ${euros} € a metre on the product page, in ${href} and in the Studio (${qty / 100} m: ${(want / 100).toFixed(2)} €), as in the basket`;
});
await run('D3 Déstockage ended after the build (a shop built during one, Worker answers mocked): the product page, its structured data, a Blog buy box and the 3D Studio give the normal price back, the one the basket charges', async () => {
  // the release check's own case: the Déstockage taken off after the build left 3,00 € in the Blog box and the Studio
  const f = shopCat.products.find(p => p.real && p.unit === 'm' && p.variants.length > 1 && p.variants.every(v => v.stock !== 'out'));
  if (!f || !process.env.LINORE_FIXTURES) return 'skipped: needs the fixture build (LINORE_FIXTURES=1) and a real fabric with two colours on sale';
  if (!(await blogWith(f.id))) return 'skipped: no Blog buy box for it';
  // the same fixture shop, built on a day this fabric was in the Déstockage at 0,75 € less, served on its own port
  const root = `${SHOTS}/d3`, real = `${root}/real`, out = `${root}/dist`, port = PORT + 3, B = `http://localhost:${port}`, bad = [];
  rmSync(root, { recursive: true, force: true });
  cpSync('tests/fixtures/real', real, { recursive: true });
  writeFileSync(`${real}/catalogue.json`, JSON.stringify({ ...JSON.parse(readFileSync(`${real}/catalogue.json`, 'utf8')), clearance: [{ id: f.id, minor: f.priceMinor - 75 }] }));
  execFileSync(process.execPath, ['--no-warnings', 'scripts/build.ts', `--real=${real}`, `--out=${out}`, '--sample-models=none'], { stdio: 'pipe' });
  const srv = spawn(process.execPath, ['--no-warnings', 'scripts/serve.ts', String(port), out], { stdio: 'ignore' });
  try {
    for (const t0 = Date.now(); ;) { try { if ((await fetch(`${B}/data/shop-state.json`)).ok) break; } catch { /* not yet */ } if (Date.now() - t0 > 20000) throw new Error('the second server did not answer'); await new Promise(r => setTimeout(r, 200)); }
    const shop = await (await fetch(`${B}/data/shop-state.json`)).json(), cat = await (await fetch(`${B}/data/catalog.json`)).json();
    const baked = cat.products.find(p => p.id === f.id), href = (await (await fetch(`${B}/fr/blog/`)).text()).match(/href="(\/fr\/blog\/[^"\/]+\/)"/g)?.map(h => h.slice(6, -1));
    if (!baked?.clearance) throw new Error('the build did not bake the Déstockage');
    let blog = null;
    for (const h of href || []) if ((await (await fetch(`${B}${h}`)).text()).includes(`data-jbuy data-pid="${f.id}" data-ppm="${baked.clearance.minor}"`)) { blog = h; break; }
    if (!blog) throw new Error('no Blog box baked at the Déstockage price');
    const normal = baked.clearance.regular, euros = (normal / 100).toFixed(2).replace('.', ','), v0 = baked.variants[0].id;
    const ctx = await browser.newContext({ viewport: { width: 1366, height: 900 }, locale: 'fr-FR' });
    // the live shop state: the Déstockage is over
    await ctx.route('**/api/shop-state', r => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ...shop, clearance: undefined, u: '2099-01-01T00:00:00.000Z' }) }));
    const p = await ctx.newPage(), perrs = errorsOf(p);
    await p.goto(`${B}/fr/${cat.fabricSeg.fr}/${cat.paths[`fr:${f.id}`]}/`);
    await p.waitForFunction(m => document.querySelector('.buy-price .price')?.getAttribute('data-eur') === String(m), normal, { timeout: 6000 })
      .catch(async () => bad.push(`product page: ${await p.locator('.buy-price').innerText()}`));
    const ld = await p.evaluate(() => [...document.querySelectorAll('script[type="application/ld+json"]')].map(s => s.textContent).join(' '));
    // each colour's offer at its own normal price (a colour with its own price keeps it: core/offers.ts effective)
    const own = new Set(baked.variants.map(v => ((baked.clearance.vreg?.[v.id] ?? normal) / 100).toFixed(2))), said = new Set([...ld.matchAll(/"price":"(\d+\.\d\d)"/g)].map(m => m[1]));
    if (!said.size || [...said].some(x => !own.has(x))) bad.push(`structured data: ${[...said].join(' ')} (normal: ${[...own].join(' ')})`);
    if (await p.locator('.buy-dst').isVisible()) bad.push('product page: the « Déstockage » label stays');
    await p.goto(`${B}${blog}`); await p.waitForSelector(`form[data-jbuy][data-pid="${f.id}"]`);
    await p.evaluate(() => localStorage.removeItem('linore.cart'));
    await p.waitForFunction(([id, e]) => { const f = document.querySelector(`form[data-jbuy][data-pid="${id}"]`); return (f.closest('.j-buy') || f.parentElement).querySelector('[data-jppm]').textContent.includes(e); }, [f.id, euros], { timeout: 6000 })
      .catch(async () => bad.push(`Blog box: ${await p.evaluate(id => { const f = document.querySelector(`form[data-jbuy][data-pid="${id}"]`); return (f.closest('.j-buy') || f.parentElement).querySelector('[data-jppm]').textContent; }, f.id)} a metre`));
    await p.locator(`form[data-jbuy][data-pid="${f.id}"] [data-jadd]`).first().click();
    await p.goto(`${B}/fr/panier/`); await p.waitForSelector('[data-app-root] .line');
    const line = await p.locator('[data-app-root] .line').first().innerText();
    if (!line.includes(euros) || /Déstockage/i.test(line)) bad.push(`basket: ${line}`);
    await p.evaluate(() => localStorage.removeItem('linore.cart'));
    await p.goto(`${B}/fr/studio-3d/?f=${v0}`); await p.waitForSelector('[data-s3-buy]:not([hidden]) [data-s3-add]:not([disabled])');
    await p.locator('[data-s3-add]').click();
    const qty = (await cartLines(p)).filter(l => l.variantId === v0).reduce((n, l) => n + l.qty, 0), want = Math.round(normal * qty / 100);
    await p.waitForFunction(w => document.querySelector('[data-s3-est] .price')?.getAttribute('data-eur') === String(w), want, { timeout: 6000 })
      .catch(async () => bad.push(`Studio: « ${await p.locator('[data-s3-est]').innerText()} » for ${qty / 100} m, the basket charges ${(want / 100).toFixed(2)} €`));
    await p.screenshot({ path: `${SHOTS}/D3-studio-after-destockage.png` });
    await ctx.close();
    if (bad.length) throw new Error(bad.join(' | '));
    if (perrs.length) throw new Error(perrs.slice(0, 2).join(' | '));
    return `built at ${(baked.clearance.minor / 100).toFixed(2)} €, ended: ${euros} € a metre on the product page and its structured data, in ${blog}, in the Studio and in the basket`;
  } finally { srv.kill(); rmSync(root, { recursive: true, force: true }); }
});
await run('R10 Sold out after the build (Worker answers mocked): one colour and a whole fabric « Épuisé »: the Blog buy boxes, the 3D Studio, the related cards, search and the list say so, and nothing adds them', async () => {
  if (realIds.length < 2) return 'skipped: needs two real fabrics';
  const designs = liveFixture(), sells = c => !['out', 'soon'].includes(c.stock?.status), sku = c => c.sku.toLowerCase();
  const A = designs.find(d => d.colours.filter(sells).length >= 2), B = A && designs.find(d => d !== A && d.colours.some(sells));
  if (!A || !B) return 'skipped: needs a fabric with two colours on sale and a second fabric on sale';
  const a = A.ref.toLowerCase(), b = B.ref.toLowerCase(), aOut = sku(A.colours.filter(sells)[0]), aKeep = sku(A.colours.filter(sells)[1]), bOne = sku(B.colours.find(sells));
  const out = c => ({ ...c, stock: { status: 'out', maxCm: 0 } });
  const live = designs.map(d => d === A ? { ...d, colours: d.colours.map(c => sku(c) === aOut ? out(c) : c) } : d === B ? { ...d, colours: d.colours.map(out) } : d);
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 900 }, locale: 'fr-FR' });
  await mockLive(ctx, bakedShop.v + 1, live);
  const p = await ctx.newPage(), perrs = errorsOf(p), bad = [], seen = [];
  const badgeOn = (where, sel) => p.waitForFunction(s => !!document.querySelector(s), sel, { timeout: 6000 }).then(() => seen.push(where)).catch(() => bad.push(`${where}: the sold-out fabric's card has no « Épuisé »`));
  // the Blog boxes
  const href = await blogWith(a, b);
  if (href) {
    await p.goto(`${BASE}${href}`); await p.waitForSelector(`form[data-jbuy][data-pid="${a}"]`);
    await p.evaluate(() => localStorage.removeItem('linore.cart'));
    const fa = p.locator(`form[data-jbuy][data-pid="${a}"]`).first(), fb = p.locator(`form[data-jbuy][data-pid="${b}"]`).first();
    await p.waitForFunction(([pid, id]) => document.querySelector(`form[data-jbuy][data-pid="${pid}"] input[name="v"][value="${id}"]`)?.disabled, [a, aOut], { timeout: 6000 })
      .catch(() => bad.push('Blog box: the sold-out colour can still be chosen'));
    const label = await fa.locator(`input[name="v"][value="${aOut}"]`).evaluate(i => `${i.closest('label').title} / ${i.closest('label').querySelector('.sr').textContent}`);
    if (!/^.+ : Épuisé \/ .+ : Épuisé$/.test(label)) bad.push(`Blog box: the sold-out colour is named « ${label} »`);
    if (await fa.locator('[data-jadd]').isDisabled()) bad.push('Blog box: the button is off while a colour sells');
    else {
      await fa.locator('[data-jadd]').click();
      const lines = await cartLines(p);
      if (lines.some(l => l.variantId === aOut) || !lines.some(l => l.variantId === aKeep)) bad.push(`Blog box added ${lines.map(l => l.variantId).join(' ') || 'nothing'} (${aKeep} sells, ${aOut} is sold out)`);
    }
    await p.waitForFunction(pid => { const f = document.querySelector(`form[data-jbuy][data-pid="${pid}"]`); return [...f.querySelectorAll('input[name="v"]')].every(i => i.disabled) && f.querySelector('[data-jadd]').disabled; }, b, { timeout: 6000 })
      .catch(() => bad.push('Blog box: the sold-out fabric can still be added'));
    if (!(await fb.locator('[data-jout]').isVisible())) bad.push('Blog box: no « pas disponible » line for the sold-out fabric');
    await fb.scrollIntoViewIfNeeded(); await p.screenshot({ path: `${SHOTS}/R10-blog-sold-out.png` });
  } else seen.push('no Blog article with both boxes');
  // the 3D Studio: the sold-out colour and the sold-out fabric cannot be added
  for (const id of [aOut, bOne]) {
    await p.goto(`${BASE}/fr/studio-3d/?f=${id}`); await p.waitForSelector('[data-s3-buy]:not([hidden]) [data-s3-add]');
    await p.waitForFunction(() => { const b = document.querySelector('[data-s3-add]'); return b.disabled && /Épuisé/.test(b.textContent); }, null, { timeout: 6000 })
      .catch(async () => bad.push(`Studio: ${id} sold out, the button says « ${await p.locator('[data-s3-add]').innerText()} »`));
  }
  await p.screenshot({ path: `${SHOTS}/R10-studio-sold-out.png` });
  // the related cards of a product page, search and the list of fabrics
  await p.goto(`${BASE}/fr/${shopCat.fabricSeg.fr}/${shopCat.paths[`fr:${a}`]}/`);
  if (await p.locator(`article.card[data-id="${b}"]`).count()) await badgeOn('product page', `article.card[data-id="${b}"] .badge-out`);
  await p.goto(`${BASE}/fr/recherche/?q=${encodeURIComponent(shopCat.products.find(x => x.id === b).name.fr)}`); await p.waitForSelector('[data-search-results] .card');
  await badgeOn('search', `[data-search-results] .card[data-id="${b}"] .badge-out`);
  await p.goto(`${BASE}/fr/tissus/`);
  await badgeOn('list', `.results .card[data-id="${b}"] .badge-out`);
  // the home page's bands other than « Nos coups de cœur » (which leaves it out: R5)
  await p.goto(`${BASE}/fr/`); await p.waitForTimeout(1200);
  const home = await p.evaluate(id => [...document.querySelectorAll(`.card[data-real][data-id="${id}"]`)].filter(c => !c.closest('[data-favs]') && !c.hidden).map(c => !!c.querySelector('.badge-out')), b);
  if (home.some(x => !x)) bad.push('home: a card of the sold-out fabric has no « Épuisé »'); else if (home.length) seen.push('home');
  await ctx.close();
  if (bad.length) throw new Error(bad.join(' | '));
  if (perrs.length) throw new Error(perrs.slice(0, 2).join(' | '));
  return `${aOut} (one colour) and ${b} (every colour) sold out: Blog boxes, Studio, ${seen.join(', ')}`;
});
// ---------- E1 (fixer round 3, 11 Dec 2026): the editor against the real Worker ----------
// A second local server with its own database in memory, a throwaway service code nobody types and the made-up owner PIN
// 4826 (never the shop's own code): the owner types in a fabric's form, then taps « Marquer épuisé ».
await run('E1 Editor (real Worker, PIN 4826): « Marquer épuisé » never throws away unsaved edits: Annuler changes nothing; a registered mark in the name stops the stock change and says why', async () => {
  const port = PORT + 7, base = `http://localhost:${port}`;
  const srv = spawn(process.execPath, ['--no-warnings', 'scripts/serve.ts', String(port), 'dist'], { stdio: 'ignore', env: { ...process.env, SERVE_DB: ':memory:', SERVE_OWNER_CODE: `e1-${randomBytes(18).toString('hex')}`, SERVE_OWNER_PIN: '4826' } });
  try {
    for (const t0 = Date.now(); ; await new Promise(r => setTimeout(r, 100))) {
      try { if ((await fetch(`${base}/data/shop-state.json`)).ok) break; } catch { /* not listening yet */ }
      if (srv.exitCode !== null || Date.now() - t0 > 20000) throw new Error(`the editor's server did not start (${base})`);
    }
    const ctx = await browser.newContext({ viewport: { width: 1366, height: 900 }, locale: 'fr-FR' });
    await ctx.addInitScript(() => { localStorage.setItem('linore.adminLang', 'fr'); });
    const p = await ctx.newPage(), perrs = errorsOf(p);
    await p.goto(`${base}/admin/`); await p.fill('input[name=pin]', '4826'); await p.locator('[data-login] button').click();
    await p.waitForSelector('.live-grid, main h1', { timeout: 15000 });
    // a fabric with one saved colour, made with the editor's own API
    const id = await p.evaluate(async () => {
      const c = await (await fetch('/api/admin/designs', { method: 'POST' })).json();
      const r = await fetch(`/api/admin/designs/${c.id}`, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ updated: c.updated, name: 'Essai garde', family: 'velours', colours: [{ id: crypto.randomUUID(), name: 'Rouge' }, { id: crypto.randomUUID(), name: 'Bleu' }] }) });
      if (!r.ok) throw new Error(`draft ${r.status} ${await r.text()}`);
      return c.id;
    });
    const sent = [], said = [], answers = [];
    p.on('request', r => { const u = new URL(r.url()); if (u.pathname.startsWith(`/api/admin/designs/${id}`) && r.method() !== 'GET') sent.push(`${r.method()} ${u.pathname.endsWith('/stock') ? 'stock' : 'draft'}`); });
    p.on('dialog', d => { said.push(d.message()); return answers.shift() ? d.accept() : d.dismiss(); });
    await p.evaluate(h => { location.hash = h; }, `#/design/${id}`);
    const sold = p.locator('[data-stock-colour]:not([data-stock-colour="all"])').first(), name = p.locator('[data-design] input[name=name]'), status = p.locator('p.flash[data-status]').first();
    await sold.waitFor({ timeout: 15000 }); await p.waitForTimeout(300);
    // 1. typed, « Marquer épuisé », then Annuler: nothing is sent and the text stays
    const typed = 'Essai garde, texte pas encore enregistré';
    await name.fill(typed);
    answers.push(false); await sold.click(); await p.waitForTimeout(800);
    if (sent.length) throw new Error(`Annuler still sent ${sent.join(', ')}`);
    if (!/Enregistrer d’abord/.test(said.at(-1) || '')) throw new Error(`no « save first? » question: ${said.join(' | ')}`);
    if ((await name.inputValue()) !== typed) throw new Error(`Annuler threw the typed text away: ${await name.inputValue()}`);
    // 2. a registered mark in the name, « Marquer épuisé », then OK: the draft is refused with its reason, the colour is
    //    not marked and the form keeps what was typed
    await name.fill('Satin Valentino');
    answers.push(true, true); await sold.click(); await p.waitForTimeout(1200);
    if (sent.length) throw new Error(`a refused draft still sent ${sent.join(', ')}`);
    if (!said.some(m => /Valentino/.test(m) && /marque/i.test(m))) throw new Error(`no registered-mark message: ${said.join(' | ')}`);
    if ((await name.inputValue()) !== 'Satin Valentino') throw new Error(`the typed name was thrown away: ${await name.inputValue()}`);
    if (!/Rien n’a changé/.test(await status.innerText())) throw new Error(`no « nothing changed » line: ${await status.innerText()}`);
    if ((await sold.getAttribute('data-to')) !== 'out') throw new Error('the colour was marked anyway');
    // 3. the control: an allowed name is saved first, then the colour is marked, and the form opens again with that name
    await name.fill('Satin rayé essai');
    answers.push(true); await sold.click();
    await p.waitForFunction(() => document.querySelector('[data-stock-colour]:not([data-stock-colour="all"])')?.dataset.to === 'in', null, { timeout: 8000 })
      .catch(() => { throw new Error(`the colour was not marked: sent ${sent.join(', ')}`); });
    if (sent.join(', ') !== 'PUT draft, POST stock') throw new Error(`sent ${sent.join(', ')}`);
    if ((await name.inputValue()) !== 'Satin rayé essai') throw new Error(`after marking, the name reads ${await name.inputValue()}`);
    // 4-5. (release check of 11 Dec 2026) a colourway removed, or moved, is an unsaved change too: « Marquer épuisé » asks
    //      first, and Annuler sends nothing and leaves the rows as they are on the screen
    const rows = () => p.locator('[data-colours] input[name=colour]').evaluateAll(xs => xs.map(x => x.value));
    for (const [what, act, want] of [
      ['removed', () => p.locator('[data-colours] .fashion-colour').nth(1).locator('[data-remove]').click(), 'Rouge'],
      ['moved', () => p.locator('[data-colours] .fashion-colour').first().locator('[data-move="1"]').click(), 'Bleu,Rouge'],
    ]) {
      await p.evaluate(() => dispatchEvent(new HashChangeEvent('hashchange')));
      await p.waitForFunction(() => document.querySelectorAll('[data-colours] .fashion-colour').length === 2, null, { timeout: 8000 }); await p.waitForTimeout(300);
      if ((await rows()).join() !== 'Rouge,Bleu') throw new Error(`before a colourway ${what}: ${(await rows()).join()}`);
      const asked = said.length, was = sent.length;
      await act();
      answers.length = 0; answers.push(false); await p.locator('[data-stock-colour]:not([data-stock-colour="all"])').first().click(); await p.waitForTimeout(800);
      if (!said.slice(asked).some(m => /Enregistrer d’abord/.test(m))) throw new Error(`a colourway ${what}: no « save first? » question (${said.slice(asked).join(' | ') || 'none'})`);
      if (sent.length > was) throw new Error(`a colourway ${what}: Annuler still sent ${sent.slice(was).join(', ')}`);
      if ((await rows()).join() !== want) throw new Error(`a colourway ${what}: the rows were reloaded (${(await rows()).join()})`);
    }
    await p.screenshot({ path: `${SHOTS}/E1-editor-guard.png` });
    await ctx.close();
    if (perrs.length) throw new Error(perrs.slice(0, 2).join(' | '));
    return 'Annuler: nothing sent, text kept; « Valentino »: refused with its reason, nothing sent, text kept; an allowed name: saved, then marked; a colourway removed or moved: asked, Annuler keeps the rows';
  } finally { srv.kill(); }
});
await run('E2 Editor (real Worker, PIN 4826): every way that reloads the form asks first (« Retirer », a gallery image, Approuver, Refuser, Générer, Actualiser); Annuler sends nothing and keeps the typed text', async () => {
  // release check of 11 Dec 2026: these six reloaded the form from the server without a word, and what was typed was lost
  const port = PORT + 8, base = `http://localhost:${port}`;
  const srv = spawn(process.execPath, ['--no-warnings', 'scripts/serve.ts', String(port), 'dist'], { stdio: 'ignore', env: { ...process.env, SERVE_DB: ':memory:', SERVE_OWNER_CODE: `e2-${randomBytes(18).toString('hex')}`, SERVE_OWNER_PIN: '4826' } });
  try {
    for (const t0 = Date.now(); ; await new Promise(r => setTimeout(r, 100))) {
      try { if ((await fetch(`${base}/data/shop-state.json`)).ok) break; } catch { /* not listening yet */ }
      if (srv.exitCode !== null || Date.now() - t0 > 20000) throw new Error(`the editor's server did not start (${base})`);
    }
    const ctx = await browser.newContext({ viewport: { width: 1366, height: 900 }, locale: 'fr-FR' });
    await ctx.addInitScript(() => { localStorage.setItem('linore.adminLang', 'fr'); });
    const p = await ctx.newPage(), perrs = errorsOf(p);
    await p.goto(`${base}/admin/`); await p.fill('input[name=pin]', '4826'); await p.locator('[data-login] button').click();
    await p.waitForSelector('.live-grid, main h1', { timeout: 15000 });
    // a fabric with one colourway, its roll photo and one sewing-idea picture to review, published as a photo collection (so
    // « Retirer de la boutique » shows), all made with the editor's own API
    const made = await p.evaluate(async () => {
      const png = async hue => { const c = new OffscreenCanvas(64, 64), g = c.getContext('2d'); g.fillStyle = `hsl(${hue} 60% 50%)`; g.fillRect(0, 0, 64, 64); return c.convertToBlob({ type: 'image/png' }); };
      const j = async r => { if (!r.ok) throw new Error(`${new URL(r.url).pathname} ${r.status} ${await r.text()}`); return r.json(); };
      const c = await j(await fetch('/api/admin/designs', { method: 'POST' })), colour = crypto.randomUUID(), at = `/api/admin/designs/${c.id}`;
      const original = (await j(await fetch(`${at}/photos?kind=original&variant=${colour}&raw=1`, { method: 'POST', body: await png(10) }))).id;
      await j(await fetch(at, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ updated: c.updated, name: 'Essai garde deux', family: 'velours', colours: [{ id: colour, name: 'Rouge', original }] }) }));
      await j(await fetch(`${at}/photos?kind=model&variant=${colour}`, { method: 'POST', body: await png(200) }));
      await j(await fetch(`${at}/lookbook`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' }));
      return { id: c.id, colour, original };
    });
    // « Générer » and « Actualiser » show only with image generation on and a picture being made: the editor is told so here
    // (no image model is ever called: Annuler sends nothing, and the journey never says OK to these two)
    await ctx.route(`**/api/admin/designs/${made.id}`, async r => {
      if (r.request().method() !== 'GET') return r.continue();
      const res = await r.fetch(), body = await res.json();
      return r.fulfill({ response: res, json: { ...body, generation: true, jobs: [...(body.jobs || []), { state: 'generating', variant: made.colour, kind: 'model', source: made.original }] } });
    });
    const sent = [], said = [], answers = [], at = `/api/admin/designs/${made.id}`;
    p.on('request', r => { const u = new URL(r.url()); if (u.pathname.startsWith(at) && r.method() !== 'GET') sent.push(`${r.method()} ${u.pathname.slice(at.length) || '/'}`); });
    p.on('dialog', d => { said.push(d.message()); return answers.shift() ? d.accept() : d.dismiss(); });
    const name = p.locator('[data-design] input[name=name]'), ready = async () => { await p.waitForSelector('[data-gallery] [data-upload]', { timeout: 15000 }); await p.waitForTimeout(300); };
    const reload = async () => { await p.evaluate(() => dispatchEvent(new HashChangeEvent('hashchange'))); await ready(); };
    await p.evaluate(h => { location.hash = h; }, `#/design/${made.id}`); await ready();
    const PNG = readFileSync('tests/fixtures/real/media/0f1ce5e0-0000-4000-8000-000000000002-thumb.png');
    const paths = [
      ['« Retirer de la boutique »', [true], () => p.locator('[data-unpublish]').click()],
      ['an image added in the gallery', [], () => p.setInputFiles('[data-gallery] [data-upload]', { name: 'idee.png', mimeType: 'image/png', buffer: PNG })],
      ['« Approuver »', [], () => p.locator('[data-gallery] [data-review="approved"]').first().click()],
      ['« Refuser »', [], () => p.locator('[data-gallery] [data-review="rejected"]').first().click()],
      ['« Générer »', [], () => p.locator('[data-gallery] [data-generate]').first().click()],
      ['« Actualiser l’état des images »', [], () => p.locator('[data-refresh-jobs]').click()],
    ];
    for (const [what, first, act] of paths) {
      await reload();
      const typed = `Texte pas encore enregistré, ${what}`, asked = said.length, was = sent.length;
      await name.fill(typed);
      answers.length = 0; answers.push(...first, false); await act(); await p.waitForTimeout(900);
      if (!said.slice(asked).some(m => /Enregistrer d’abord/.test(m))) throw new Error(`${what}: no « save first? » question (${said.slice(asked).join(' | ') || 'none'})`);
      if (sent.length > was) throw new Error(`${what}: Annuler still sent ${sent.slice(was).join(', ')}`);
      if ((await name.inputValue()) !== typed) throw new Error(`${what}: the typed text was thrown away (${await name.inputValue()})`);
    }
    // the controls: OK saves the draft first, then does what was asked, and the form opens again with the saved text
    for (const [what, first, act, want] of [
      ['an image added in the gallery', [], () => p.setInputFiles('[data-gallery] [data-upload]', { name: 'idee2.png', mimeType: 'image/png', buffer: PNG }), 'PUT /, POST /photos'],
      ['« Retirer de la boutique »', [true], () => p.locator('[data-unpublish]').click(), 'PUT /, DELETE /publish'],
    ]) {
      await reload();
      const typed = `Enregistré d’abord, ${what}`, was = sent.length;
      await name.fill(typed);
      answers.length = 0; answers.push(...first, true); await act();
      for (const t0 = Date.now(); sent.slice(was).join(', ') !== want; await p.waitForTimeout(100)) if (Date.now() - t0 > 8000) throw new Error(`${what}: sent ${sent.slice(was).join(', ') || 'nothing'}`);
      await p.waitForFunction(t => document.querySelector('[data-design] input[name=name]')?.value === t, typed, { timeout: 8000 }).catch(() => { throw new Error(`${what}: the saved text is not in the form again`); });
    }
    if (await p.locator('[data-unpublish]').count()) throw new Error('« Retirer » did not take the fabric off the shop');
    await p.screenshot({ path: `${SHOTS}/E2-editor-guard-all.png` });
    await ctx.close();
    if (perrs.length) throw new Error(perrs.slice(0, 2).join(' | '));
    return `${paths.length} ways: question, Annuler sends nothing and keeps the text; OK on an image and on « Retirer »: saved first, then done`;
  } finally { srv.kill(); }
});
await run('G1 Phone gallery (375 px, touch; owner, 12 Dec 2026): « Voir le tissu » shows the bolt and « Inspiration couture » the model, both ways twice, in one 4:5 frame that never moves the page; the model whole at full width; a vertical swipe on the picture scrolls the page; the big view shows the whole model and closes with one tap, leaving no lock', async () => {
  const fams = [shopCat.products.find(p => p.type === 'peach'), ...['velours', 'satin', 'popeline'].map(f => shopCat.products.find(p => p.family === f))].filter(Boolean);
  if (fams.length < 4) throw new Error(`families found: ${fams.map(p => p.id).join(', ')}`);
  const notes = [];
  for (const vh of [812, 667]) {
    const ctx = await browser.newContext({ viewport: { width: 375, height: vh }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, locale: 'fr-FR' });
    for (const p of fams) {
      const pg = await ctx.newPage(), perrs = errorsOf(pg), what = `${p.id} at 375x${vh}`;
      await pg.goto(`${BASE}${pdpOf('fr', p)}`, { waitUntil: 'load' });
      const rej = pg.locator('[data-c="reject"]'); if (await rej.count() && await rej.first().isVisible()) await rej.first().click();
      await pg.waitForFunction(() => document.querySelector('[data-gallery]')?.dataset.ready === '1');
      const cdp = await ctx.newCDPSession(pg);
      const finger = async (x, y, dy = 0) => {
        const pt = yy => [{ x, y: yy, radiusX: 4, radiusY: 4, force: 1, id: 1 }];
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: pt(y) });
        for (let k = 1; dy && k <= 20; k++) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: pt(y + dy * k / 20) }); await pg.waitForTimeout(16); }
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
        await pg.waitForTimeout(dy ? 700 : 900);
      };
      const state = () => pg.evaluate(() => {
        const tr = document.querySelector('.rg-track'), st = document.querySelector('.rg-stage').getBoundingClientRect(), j = document.querySelector('.rg-jump'), r = tr.getBoundingClientRect();
        const li = [...tr.children].find(x => Math.abs(x.getBoundingClientRect().left - r.left) < 20), im = li?.querySelector('img'), b = im?.getBoundingClientRect(), cs = im && getComputedStyle(im);
        const jb = j.getBoundingClientRect();
        return { y: scrollY, kind: li?.dataset.kind || '', label: li?.querySelector('.real-mark,.idea-mark')?.textContent || '', stage: [Math.round(st.width), Math.round(st.height)], mid: st.top + st.height / 2,
          jump: j.textContent, fabric: j.dataset.fabric, style: j.dataset.style, jx: jb.left + jb.width / 2, jy: jb.top + jb.height / 2, img: b && { w: b.width, h: b.height, fit: cs.objectFit, nw: im.naturalWidth || +im.getAttribute('width'), nh: im.naturalHeight || +im.getAttribute('height') } };
      });
      // the button row in the middle of the screen, clear of the header and the buy bar
      await pg.evaluate(() => { const j = document.querySelector('.rg-jump').getBoundingClientRect(); scrollBy(0, j.top - innerHeight / 2); });
      await pg.waitForTimeout(300);
      let s = await state();
      const frame = s.stage.join('x');
      if (!s.kind.startsWith('photo') || s.label !== 'Le tissu') throw new Error(`${what}: opens on ${s.kind} « ${s.label} »`);
      for (let k = 0; k < 4; k++) {
        const b = s, toModel = b.jump === b.style;
        await finger(b.jx, b.jy);
        s = await state();
        if (toModel ? !s.kind.startsWith('idea') : s.kind !== 'photo' || s.label !== 'Le tissu') throw new Error(`${what}: tap ${k + 1} « ${b.jump} » shows ${s.kind} « ${s.label} »`);
        if (Math.abs(s.y - b.y) > 10) throw new Error(`${what}: tap ${k + 1} moved the page ${Math.round(s.y - b.y)} px`);
        if (s.stage.join('x') !== frame) throw new Error(`${what}: the frame changed from ${frame} to ${s.stage.join('x')}`);
        if (s.kind.startsWith('idea')) {
          const i = s.img, ratio = i.w / i.h;
          if (Math.abs(ratio - .8) > .008 || Math.abs(i.nw / i.nh - .8) > .008 || i.fit === 'fill' || Math.abs(i.w - 375) > 1) throw new Error(`${what}: the model is ${Math.round(i.w)}x${Math.round(i.h)} (${i.fit}, file ${i.nw}x${i.nh}), not the whole 4:5 picture at full width`);
        }
      }
      // a vertical swipe that starts on the picture scrolls the page, on the fabric and on the model
      for (const view of ['photo', 'idea']) {
        s = await state();
        if (!s.kind.startsWith(view)) { await finger(s.jx, s.jy); s = await state(); }
        await pg.evaluate(() => scrollTo(0, 0)); await pg.waitForTimeout(250);
        s = await state();
        const y0 = s.y; await finger(187, Math.min(vh - 60, Math.max(60, s.mid)), -400);
        const dy = (await state()).y - y0;
        if (dy < 300) throw new Error(`${what}: a 400 px swipe on the ${view} picture scrolled the page ${Math.round(dy)} px`);
        if (vh === 812 && view === 'idea' && p.family === 'velours') await pg.evaluate(() => scrollTo(0, 0)).then(() => pg.waitForTimeout(250)).then(() => pg.screenshot({ path: `${SHOTS}/G1-velvet-model-375.png` }));
        if (vh === 812 && view === 'idea' && p.type === 'peach') await pg.evaluate(() => scrollTo(0, 0)).then(() => pg.waitForTimeout(250)).then(() => pg.screenshot({ path: `${SHOTS}/G1-peach-model-375.png` }));
      }
      // the big view on the model: the whole picture, one tap closes it, nothing left locked, the page where it was
      await pg.evaluate(() => { const b = document.querySelector('[data-rg-zoom]').getBoundingClientRect(); scrollBy(0, b.top - innerHeight / 2); }); await pg.waitForTimeout(250);
      s = await state();
      const y0 = s.y, zoom = await pg.evaluate(() => { const b = document.querySelector('[data-rg-zoom]').getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height / 2]; });
      await finger(zoom[0], zoom[1]);
      const zv = await pg.evaluate(() => { const i = document.querySelector('dialog.zv[open] .zv-img'), st = document.querySelector('.zv-stage'); if (!i) return null; const r = Math.min(st.clientWidth / i.naturalWidth, st.clientHeight / i.naturalHeight); return { whole: getComputedStyle(i).objectFit === 'contain' && i.naturalWidth * r <= st.clientWidth + 1 && i.naturalHeight * r <= st.clientHeight + 1, ratio: i.naturalWidth / i.naturalHeight, x: document.querySelector('.zv-x').getBoundingClientRect() }; });
      if (!zv || !zv.whole || Math.abs(zv.ratio - .8) > .01) throw new Error(`${what}: the big view does not show the whole model ${JSON.stringify(zv)}`);
      await finger(zv.x.left + zv.x.width / 2, zv.x.top + zv.x.height / 2);
      const after = await pg.evaluate(() => ({ y: scrollY, open: !!document.querySelector('dialog.zv[open]'), lock: document.documentElement.classList.contains('zv-open') || ['hidden'].includes(getComputedStyle(document.documentElement).overflowY) || ['hidden'].includes(getComputedStyle(document.body).overflowY) }));
      if (after.open || after.lock || Math.abs(after.y - y0) > 10) throw new Error(`${what}: after the big view ${JSON.stringify(after)} (was at ${y0})`);
      { const y1 = after.y; const g = await state(); await finger(187, Math.min(vh - 60, Math.max(60, g.mid)), -400); const dy = (await state()).y - y1; if (dy < 300) throw new Error(`${what}: after the big view a swipe scrolled ${Math.round(dy)} px`); }
      await cdp.detach();
      if (perrs.length) throw new Error(`${what}: ${perrs.slice(0, 2).join(' | ')}`);
      notes.push(`${p.id}@${vh} ${frame}`);
      await pg.close();
    }
    await ctx.close();
  }
  return notes.join(', ');
});
await run('G2 Phone gallery row never under the buy bar (owner\'s screen recording, 12 Dec 2026): at 375x667, 375x812, 414x896 and 430x932, on a Peach print and on velvet: on the first screen the bar steps aside only for what it would really cover; scrolled in steps from the top to below the gallery: wherever the row under the picture is on screen, each of its buttons is what a finger at its centre touches and the buy bar does not overlap the row; the bar is back once the row and the add button have left the screen; still one 4:5 frame at full width, a tap on « Inspiration couture » / « Voir le tissu » as low on the screen as the row goes switches the picture without moving the page, and a swipe on the picture scrolls the page', async () => {
  const fams = [shopCat.products.find(p => p.type === 'peach'), shopCat.products.find(p => p.family === 'velours')].filter(Boolean);
  if (fams.length < 2) throw new Error(`fabrics found: ${fams.map(p => p.id).join(', ')}`);
  const notes = [];
  for (const [vw, vh] of [[375, 667], [375, 812], [414, 896], [430, 932]]) {
    const ctx = await browser.newContext({ viewport: { width: vw, height: vh }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, locale: 'fr-FR' });
    for (const p of fams) {
      const pg = await ctx.newPage(), perrs = errorsOf(pg), what = `${p.id} at ${vw}x${vh}`;
      await pg.goto(`${BASE}${pdpOf('fr', p)}`, { waitUntil: 'load' });
      const rej = pg.locator('[data-c="reject"]'); if (await rej.count() && await rej.first().isVisible()) await rej.first().click();
      await pg.waitForFunction(() => document.querySelector('[data-gallery]')?.dataset.ready === '1');
      await pg.waitForFunction(() => document.querySelector('.rg-bar [data-tryon-open]'), null, { timeout: 5000 }).catch(() => {});
      // scroll to y, then give the buy bar and the floating buttons their frames to take their places
      const to = y => pg.evaluate(y => new Promise(r => { scrollTo(0, y); requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 60)))); }), y);
      // the buy bar follows the page once the buy script is bound
      await pg.waitForSelector('[data-buy][data-bound]'); await to(0);
      const look = () => pg.evaluate(() => {
        const row = document.querySelector('[data-gallery] .rg-bar'), r = row.getBoundingClientRect(), bar = document.querySelector('[data-buybar]');
        const add = document.querySelector('[data-buy] [data-add]').getBoundingClientRect();
        // the burgundy strip and the header stay at the top of the screen: a row under them has left the screen
        const top = Math.max(0, ...[...document.querySelectorAll('.at-facts, .site-header')].filter(e => /sticky|fixed/.test(getComputedStyle(e).position)).map(e => e.getBoundingClientRect().bottom));
        const b = bar && !bar.hidden && getComputedStyle(bar).display !== 'none' && bar.getBoundingClientRect().height > 0 ? bar.getBoundingClientRect() : null;
        const under = [];
        for (const el of row.querySelectorAll('button, a')) {
          const q = el.getBoundingClientRect(), x = q.left + q.width / 2, y = q.top + q.height / 2;
          if (el.hidden || !q.width || y <= top || y >= innerHeight) continue;
          const hit = document.elementFromPoint(x, y);
          if (!el.contains(hit)) under.push(`« ${el.textContent.trim()} » under ${hit?.closest('[class]')?.getAttribute('class') || hit?.tagName || 'nothing'}`);
        }
        return { y: Math.round(scrollY), row: Math.round(r.top), on: r.bottom > top && r.top < innerHeight, gone: r.bottom <= top, addGone: add.bottom <= 0, bar: b ? Math.round(b.top) : null, overlap: !!b && b.top < r.bottom && b.bottom > r.top, under };
      });
      // the first screen: the bar is there unless the add button is on screen or the bar would cover the row or a working part
      // of the buy block, where it really sits (measured on a copy of it; a 100 px guess took it away on a 414 x 896 phone)
      const first = await pg.evaluate(() => {
        const bar = document.querySelector('[data-buybar]'), c = bar.cloneNode(true);
        c.hidden = false; c.removeAttribute('data-buybar'); c.style.visibility = 'hidden'; document.body.append(c);
        const b = c.getBoundingClientRect(), add = document.querySelector('[data-buy] [data-add]').getBoundingClientRect(); c.remove();
        const meets = e => { const r = e.getBoundingClientRect(); return r.height > 0 && r.top < b.bottom && r.bottom > b.top && r.left < b.right && r.right > b.left; };
        const busy = [...document.querySelectorAll('[data-gallery] .rg-bar, [data-buy] :is(.colours, .qty, .at-ticket, .buy-actions, .pdp-studio)')].some(meets);
        return { want: !busy && !(add.top < innerHeight && add.bottom > 0), shown: !bar.hidden, at: Math.round(b.top), row: Math.round(document.querySelector('[data-gallery] .rg-bar').getBoundingClientRect().bottom) };
      });
      if (first.want !== first.shown) throw new Error(`${what}: on the first screen the buy bar is ${first.shown ? 'shown' : 'hidden'} (its place starts at ${first.at}, the row ends at ${first.row})`);
      // from the top of the page down, in steps, until the row and the add button have left the screen, and three steps more
      let seen = 0, back = -1;
      for (let y = 0, after = 0; after < 3; ) {
        await to(y);
        const s = await look();
        if (s.on) {
          seen++;
          if (s.overlap || s.under.length) throw new Error(`${what}: scrolled to ${s.y}, row at ${s.row}, buy bar at ${s.bar}: ${[s.overlap ? 'the buy bar overlaps the row' : '', ...s.under].filter(Boolean).join(', ')}`);
        }
        if (s.gone && s.addGone) {
          if (s.bar === null) throw new Error(`${what}: scrolled to ${s.y}, the row and the add button have left the screen but the buy bar is hidden`);
          if (back < 0) back = s.y;
          after++;
        }
        if (y > 8000) throw new Error(`${what}: the row or the add button was still on screen 8000 px down`);
        y += s.gone ? 80 : 20;
      }
      if (!seen) throw new Error(`${what}: the row was never on screen`);
      // the gallery as it was: one 4:5 frame at full width
      const fr = await pg.evaluate(() => { const r = document.querySelector('.rg-stage').getBoundingClientRect(); return [r.width, r.height]; });
      if (Math.abs(fr[0] - vw) > 1 || Math.abs(fr[0] / fr[1] - .8) > .01) throw new Error(`${what}: the frame is ${fr.map(Math.round).join('x')}, not 4:5 at full width`);
      const cdp = await ctx.newCDPSession(pg);
      const finger = async (x, y, dy = 0) => {
        const pt = yy => [{ x, y: yy, radiusX: 4, radiusY: 4, force: 1, id: 1 }];
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: pt(y) });
        for (let k = 1; dy && k <= 20; k++) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: pt(y + dy * k / 20) }); await pg.waitForTimeout(16); }
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
        await pg.waitForTimeout(dy ? 700 : 900);
      };
      const kind = () => pg.evaluate(() => { const tr = document.querySelector('.rg-track'), r = tr.getBoundingClientRect(); return [...tr.children].find(x => Math.abs(x.getBoundingClientRect().left - r.left) < 20)?.dataset.kind || ''; });
      // the row as low on the screen as it fully fits (where the buy bar covered it): a tap switches the picture, the page stays
      const low = await pg.evaluate(() => { const r = document.querySelector('[data-gallery] .rg-bar').getBoundingClientRect(); return Math.max(0, Math.round(r.bottom + scrollY - innerHeight + 6)); });
      for (const want of ['idea', 'photo']) {
        await to(low);
        const j = await pg.evaluate(() => { const b = document.querySelector('.rg-jump').getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2, sy: scrollY }; });
        await finger(j.x, j.y);
        const k = await kind(), sy = await pg.evaluate(() => scrollY);
        if (!k.startsWith(want)) throw new Error(`${what}: a tap on the row at ${Math.round(j.y)} px shows « ${k} », not the ${want}`);
        if (Math.abs(sy - j.sy) > 2) throw new Error(`${what}: a tap on the row moved the page ${Math.round(sy - j.sy)} px`);
        // a vertical swipe that starts on the picture scrolls the page
        await to(0);
        const mid = await pg.evaluate(() => { const r = document.querySelector('.rg-stage').getBoundingClientRect(); return r.top + r.height / 2; });
        await finger(vw / 2, Math.min(vh - 60, Math.max(140, mid)), -400);
        const dy = await pg.evaluate(() => scrollY);
        if (dy < 300) throw new Error(`${what}: a 400 px swipe on the ${want} picture scrolled the page ${Math.round(dy)} px`);
      }
      await cdp.detach();
      if (perrs.length) throw new Error(`${what}: ${perrs.slice(0, 2).join(' | ')}`);
      notes.push(`${p.id}@${vw}x${vh} first screen ${first.shown ? 'bar' : 'no bar'}, ${seen} steps with the row on screen, bar back at ${back}`);
      await pg.close();
    }
    await ctx.close();
  }
  return notes.join(', ');
});
await run('Home page web vitals (local lab, unthrottled)', async () => {
  const p = await mobile.newPage();
  await p.goto(`${BASE}/fr/`, { waitUntil: 'load' });
  const v = await p.evaluate(() => new Promise(res => { let lcp = 0, cls = 0; new PerformanceObserver(l => { for (const e of l.getEntries()) lcp = e.startTime; }).observe({ type: 'largest-contentful-paint', buffered: true }); new PerformanceObserver(l => { for (const e of l.getEntries()) if (!e.hadRecentInput) cls += e.value; }).observe({ type: 'layout-shift', buffered: true }); setTimeout(() => res({ lcp: Math.round(lcp), cls: Math.round(cls * 1000) / 1000 }), 1500); }));
  await p.close();
  return `LCP ${v.lcp} ms, CLS ${v.cls}`;
});
results.push({ name: 'Page errors during the owner journey', ok: errs.length === 0, notes: errs.slice(0, 3).join(' | ') });
await browser.close(); server.kill();
writeFileSync('tests/e2e-report.json', JSON.stringify({ at: new Date().toISOString(), passed: results.filter(r => r.ok).length, total: results.length, results, axe }, null, 1));
console.log(`\n${results.filter(r => r.ok).length}/${results.length} passed`);
process.exit(results.every(r => r.ok) ? 0 : 1);
