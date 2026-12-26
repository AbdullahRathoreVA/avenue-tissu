// The back office of Project Omega (package A) in a real browser, against the real Worker code (scripts/serve.ts
// with a node:sqlite database and a THROWAWAY owner code made here, never .dev.vars). Journeys:
// - item numbers: two new fabric designs get AT-000001 and AT-000002, and six ways of typing a number open the design;
// - invoices and ledgers: entries of the owner's account (one owner, no names), a balance that goes negative and comes
//   back after a cancellation, an invoice made from an order (number, PDF in French and English), the VAT table, the settings,
//   the Excel workbook (a real ZIP with its sheets);
// - leads by hand (WhatsApp, e-mail optional), edited and deleted;
// - AI chats (owner's point 11): a visitor who asks for a person in English and one with a delivery problem in Urdu
//   are flagged, the conversation opens in full with the language to answer in, the owner answers, and the answer
//   appears in the visitor's open chat on the shop while Lina stays quiet;
// - the brand theme: the tokens of the design system on the admin, the TV page and the staff app, text pairs
//   measured against the ratios of the design system, axe on every screen, no sideways scrolling at 390 px;
// - the owner's points of 3 December: the Item numbers page (search, labels, barcode guide), the four example papers,
//   the model panel timing, the editor's picture rule, and the demonstration-data panel with its removal (run last,
//   on this throwaway database only);
// - every admin screen is opened once on a desktop and on a 390 px phone and photographed.
// Checks are printed as PASS/FAIL; the exit code is 1 when one fails.
// Run: PW_MODULE=D:/projects/gridline-sports/node_modules/playwright/index.mjs [AXE=.../axe.min.js] node tests/e2e-admin.mjs
// Env: SHOTS_PORT (default 8806), SHOTS_DIR (default D:/.tmp/linore-shots-omega-a).
import { spawn } from 'node:child_process';
import { mkdirSync, rmSync, readFileSync, existsSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { randomBytes } from 'node:crypto';

const pw = await import(process.env.PW_MODULE ? pathToFileURL(process.env.PW_MODULE).href : 'playwright');
const AXE = process.env.AXE && existsSync(process.env.AXE) ? readFileSync(process.env.AXE, 'utf8') : null;
const PORT = Number(process.env.SHOTS_PORT || 8806), BASE = `http://localhost:${PORT}`, DIR = process.env.SHOTS_DIR || 'D:/.tmp/linore-shots-omega-a';
rmSync(DIR, { recursive: true, force: true }); mkdirSync(DIR, { recursive: true });
const OWNER = `omega-a-owner-${randomBytes(12).toString('hex')}`;
const server = spawn(process.execPath, ['--no-warnings', 'scripts/serve.ts', String(PORT), 'dist'], { stdio: 'ignore', env: { ...process.env, SERVE_OWNER_CODE: OWNER, SERVE_DB: `${DIR}/omega-a.sqlite` } });
const results = [];
// E2E_ONLY=<words>: run the seed and only the checks whose name holds those words (while working on one journey)
const ONLY = process.env.E2E_ONLY;
const check = async (name, fn) => { if (ONLY && !name.includes(ONLY) && !name.startsWith('seed')) return; try { const n = await fn(); results.push(`PASS ${name}${n ? ` · ${n}` : ''}`); } catch (e) { results.push(`FAIL ${name}: ${String(e.message || e).split('\n')[0]}`); } };
const api = async (path, { method = 'GET', body, auth } = {}) => {
  const r = await fetch(BASE + path, { method, headers: { origin: BASE, ...(body ? { 'content-type': 'application/json' } : {}), ...(auth ? { authorization: `Bearer ${auth}` } : {}), 'cf-connecting-ip': `10.9.0.${Math.floor(Math.random() * 250)}` }, ...(body ? { body: JSON.stringify(body) } : {}) });
  const type = r.headers.get('content-type') || '';
  return { status: r.status, type, json: type.includes('json') ? await r.json().catch(() => ({})) : {}, bytes: type.includes('pdf') ? new Uint8Array(await r.arrayBuffer()) : null };
};
for (let i = 0; i < 40; i++) { try { if ((await fetch(`${BASE}/api/health`)).ok) break; } catch { /* starting */ } await new Promise(r => setTimeout(r, 250)); }
const YEAR = new Date().toISOString().slice(0, 4);

// ---------- seed (all fictional) ----------
const cat = JSON.parse(readFileSync('dist/data/catalog.json', 'utf8'));
const metre = cat.products.filter(p => p.status === 'published' && p.unit !== 'piece');
// Since the owner removed the demonstration data on the live shop (11 Dec 2026), a build with the real catalogue starts the
// back office with real records only (scripts/build.ts sandbox-seed.json): no sample fabrics in the lists, no made-up
// business to explain, nothing to remove. The journeys follow the build they are given.
const REAL_ONLY = String(JSON.parse(readFileSync('dist/data/sandbox-seed.json', 'utf8')).seededAt || '').startsWith('real ');
const refs = [];
let tvLink = '', staffPin = '';
await check('seed: two fabric designs, three orders, a TV screen, a staff code', async () => {
  for (let i = 0; i < 2; i++) { const r = await api('/api/admin/designs', { method: 'POST', auth: OWNER }); if (r.status !== 201) throw new Error(`design ${r.status}`); refs.push(r.json.reference); }
  for (const [i, city, pc] of [[0, 'Lyon', '69003'], [1, 'Paris', '75011'], [2, 'Lille', '59000']]) {
    const r = await api('/api/orders', { method: 'POST', body: { number: `AT-2612-00${40 + i}`, method: i % 2 ? 'home' : 'relay', country: 'FR', city, postcode: pc, first: ['Camille', 'Inès', 'Hugo'][i], last: 'Démo', name: `${['Camille', 'Inès', 'Hugo'][i]} Démo`, address: `${i + 3} rue du Fil`, phone: '0611223344', key: randomBytes(16).toString('hex'), lines: [{ v: metre[i].variants[0].id, q: 200 + i * 100 }] } });
    if (r.status !== 200) throw new Error(`order ${r.status} ${JSON.stringify(r.json)}`);
  }
  // the server gives the TV link's code; the address the TV opens is /display/<code>
  tvLink = `${BASE}/display/${(await api('/api/admin/screens', { method: 'POST', auth: OWNER, body: { name: 'Télé de l’atelier' } })).json.link}`;
  staffPin = (await api('/api/admin/staff', { method: 'POST', auth: OWNER, body: { name: 'Adam', role: 'staff' } })).json.pin;
  return `designs ${refs.join(', ')}`;
});
await check('T-A1 item numbers: AT-000001 then AT-000002, never the old prefix', async () => {
  if (refs[0] !== 'AT-000001' || refs[1] !== 'AT-000002') throw new Error(refs.join(','));
});

const browser = await pw.chromium.launch({ channel: 'chrome' });
const errorsOf = page => { const errs = []; page.on('pageerror', e => errs.push(e.message)); page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|favicon/.test(m.text())) errs.push(m.text()); }); return errs; };
const axe = async (page, label) => {
  if (!AXE) return 'axe not run';
  await page.addScriptTag({ content: AXE });
  // a notice that is still fading in (the new-order alert, 0.4 s) has half-transparent text: measure it once it is shown
  await page.evaluate(() => Promise.race([Promise.all(document.getAnimations().filter(x => x.effect?.getComputedTiming().iterations !== Infinity).map(x => x.finished.catch(() => null))), new Promise(r => setTimeout(r, 1500))]));
  const v = await page.evaluate(async () => (await window.axe.run(document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'] })).violations.map(x => `${x.id}(${x.nodes.length}: ${x.nodes[0]?.target?.join(' ')})`));
  if (v.length) throw new Error(`${label} axe: ${v.join(', ')}`);
  return 'axe 0';
};
const flat = async (page, label) => { const w = await page.evaluate(() => [document.documentElement.scrollWidth, innerWidth]); if (w[0] > w[1] + 1) throw new Error(`${label}: sideways scroll ${w[0]} > ${w[1]}`); };

async function owner(viewport, lang) {
  const ctx = await browser.newContext({ viewport, acceptDownloads: true, locale: lang === 'fr' ? 'fr-FR' : 'en-GB', ...(viewport.width < 500 ? { isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : {}) });
  await ctx.addInitScript(l => { localStorage.setItem('linore.adminLang', l); }, lang);
  const page = await ctx.newPage(), errs = errorsOf(page);
  page.on('dialog', d => d.accept());
  await page.goto(`${BASE}/admin/`); await page.fill('input[name=pin]', OWNER); await page.locator('[data-login] button').click();
  await page.waitForSelector('.live-grid, main h1', { timeout: 15000 });
  const go = async (hash, sel = 'main h1') => { await page.evaluate(h => { location.hash = h; }, hash); await page.waitForSelector(sel, { timeout: 15000 }); await page.waitForTimeout(300); };
  const shot = name => page.screenshot({ path: `${DIR}/${name}.png`, fullPage: true });
  return { ctx, page, errs, go, shot };
}


// ---------- owner's point 3: one photo of several rolls becomes one private crop per colourway (desktop mouse, phone touch) ----------
// A made-up photo of `n` rolls standing side by side is drawn in the page (no private photo enters the test).
async function splitJourney(o, ref, n, label, touch) {
  await o.go('#/designs', '[data-design-find]');
  await o.page.fill('[data-design-find] input[name=q]', ref); await o.page.locator('[data-design-find] button').click();
  await o.page.waitForSelector('[data-item-no]', { timeout: 8000 });
  const id = decodeURIComponent(o.page.url().split('#/design/')[1] || '');
  await o.page.fill('input[name=name]', `Essai ${ref}`);
  await o.page.evaluate(async rolls => {
    const c = document.createElement('canvas'); c.width = 1800; c.height = 2400; const g = c.getContext('2d');
    const cols = ['#d9d4dc', '#3c4690', '#e8e1d2', '#a0587a', '#5a9a86', '#c8a050'];
    for (let i = 0; i < rolls; i++) {
      const x0 = i * c.width / rolls, w = c.width / rolls, grad = g.createLinearGradient(x0, 0, x0 + w, 0);
      grad.addColorStop(0, '#222'); grad.addColorStop(0.5, cols[i % cols.length]); grad.addColorStop(1, '#222');
      g.fillStyle = grad; g.fillRect(x0, 0, w, c.height);
      g.fillStyle = 'rgba(255,255,255,.5)'; for (let y = 30; y < c.height; y += 90) for (let x = x0 + 25; x < x0 + w - 20; x += 70) g.fillRect(x, y, 14, 14);
    }
    const blob = await new Promise(r => c.toBlob(r, 'image/jpeg', 0.92)), dt = new DataTransfer();
    dt.items.add(new File([blob], 'rouleaux.jpg', { type: 'image/jpeg' }));
    const input = document.querySelector('input[name=group]'); input.files = dt.files; input.dispatchEvent(new Event('change', { bubbles: true }));
  }, n);
  await o.page.fill('input[name=count]', String(n));
  await o.page.locator('[data-split]').click();
  await o.page.waitForSelector('.split-box', { timeout: 8000 });
  const found = await o.page.locator('.split-box').count();
  if (found !== n) throw new Error(`${found} boxes for ${n} rolls`);
  const axis = (await o.page.locator('[data-split-axis]').innerText()).toLowerCase();
  if (!/(standing|debout) *:/.test(axis)) throw new Error(`direction read as “${axis}”`);
  await flat(o.page, `${label} split`); await o.shot(`${label}-split-01-boxes`); await o.page.locator('.roll-split').screenshot({ path: `${DIR}/${label}-split-01-panel.png` });
  // move box 1 and resize box 2 with the pointer (a finger on the phone), delete box 3, add one and send it to box 3's place
  // positions are read against the photo, so a page that scrolls does not count as a move
  const rel = i => o.page.evaluate(k => { const s = document.querySelector('[data-split-stage]').getBoundingClientRect(), b = document.querySelector(`.split-box[data-i="${k}"]`).getBoundingClientRect(); return { x: b.left - s.left, y: b.top - s.top, h: b.height }; }, i);
  const cdp = touch ? await o.ctx.newCDPSession(o.page) : null;
  // the made-up shop's new-order notice can arrive at any moment and lie over the photo: dismissed as staff would
  const calm = async () => { await o.page.evaluate(() => document.querySelectorAll('.new-order [data-x]').forEach(b => b.click())); await o.page.waitForTimeout(150); };
  const drag = async (sel, dx, dy) => {
    await calm(); await o.page.locator(sel).scrollIntoViewIfNeeded(); await o.page.waitForTimeout(150);
    const b = await o.page.locator(sel).boundingBox(); const x = b.x + b.width / 2, y = b.y + b.height / 2;
    if (cdp) {
      const pt = (px, py) => [{ x: px, y: py, id: 1, radiusX: 4, radiusY: 4, force: 1 }];
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: pt(x, y) });
      for (const f of [0.25, 0.5, 0.75, 1]) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: pt(x + dx * f, y + dy * f) });
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    } else { await o.page.mouse.move(x, y); await o.page.mouse.down(); await o.page.mouse.move(x + dx / 2, y + dy / 2); await o.page.mouse.move(x + dx, y + dy); await o.page.mouse.up(); }
  };
  const before = await rel(0);
  await drag('.split-box[data-i="0"]', 30, 0);
  const after = await rel(0);
  if (Math.abs(after.x - before.x - 30) > 4) throw new Error(`box 1 moved ${Math.round(after.x - before.x)} px, not 30`);
  const g0 = await rel(1);
  await drag('.split-box[data-i="1"] [data-grip]', 0, -40);
  const g1 = await rel(1);
  if (!(g1.h < g0.h - 30)) throw new Error(`box 2 did not shrink (${Math.round(g0.h)} -> ${Math.round(g1.h)})`);
  const del = await o.page.locator('[data-split-list] [data-del="2"]').boundingBox();
  if (del.height < 44) throw new Error(`Delete box is ${del.height} px high`);
  await calm();
  if (touch) await o.page.locator('[data-split-list] [data-del="2"]').tap(); else await o.page.locator('[data-split-list] [data-del="2"]').click();
  if (await o.page.locator('.split-box').count() !== n - 1) throw new Error('Delete box did not delete the box');
  await calm(); await o.page.locator('[data-split-add]').click();
  if (await o.page.locator('.split-box').count() !== n) throw new Error('Add a box did not add one');
  const a11y = await axe(o.page, `${label} split`);
  await o.shot(`${label}-split-02-adjusted`);
  await o.page.locator('[data-split-ok]').click();
  await o.page.waitForSelector('.fashion-colour [data-waiting]', { timeout: 15000 });
  const rows = await o.page.locator('.fashion-colour').count(), waiting = (await o.page.locator('.fashion-colour [data-waiting]').first().innerText()).trim();
  if (rows !== n) throw new Error(`${rows} colourways after the split`);
  if (!/^(Photo produit en préparation|Product picture in preparation)$/.test(waiting)) throw new Error(`waiting label “${waiting}”`);
  const names = o.page.locator('.fashion-colour input[name=colour]');
  for (let i = 0; i < n; i++) await names.nth(i).fill(`Coloris ${i + 1}`);
  // the family comes first since 4 Dec 2026 (a required choice): the first family of the list
  await o.page.locator('form[data-design] select[name=familyPick]').selectOption({ index: 1 });
  await o.page.locator('form[data-design] > p.actions > button.btn').first().click();
  for (let i = 0; i < 60; i++) { const st = (await api(`/api/admin/designs/${id}`, { auth: OWNER })).json; if (st.record?.draft?.colours?.length === n && Object.keys(st.origins || {}).length === n) break; await o.page.waitForTimeout(250); }
  const st = (await api(`/api/admin/designs/${id}`, { auth: OWNER })).json, cs = st.record.draft.colours;
  if (cs.length !== n) throw new Error(`${cs.length} colourways saved; the form says: ${(await o.page.locator('form[data-design] .flash, form[data-design] [role=alert], form[data-design] [role=status], form[data-design] :invalid').evaluateAll(els => els.map(e => (e.textContent || '').trim() || `${e.tagName} ${e.getAttribute('name')}: ${e.validationMessage || ''}`).filter(Boolean).join(' / '))).slice(0, 300)}`);
  if (Object.values(st.origins).filter(v => v === 'roll').length !== n || st.waiting.length !== n) throw new Error(`origins ${JSON.stringify(st.origins)} waiting ${st.waiting.length}`);
  const want = cs.map((_, i) => `${ref}-${String(i + 1).padStart(2, '0')}`);
  if (cs.map(c => c.sku).join() !== want.join()) throw new Error(`numbers ${cs.map(c => c.sku).join()}`);
  if (!cs.every(c => c.source && c.source === st.record.draft.source)) throw new Error('a crop does not point to the group photo');
  const dims = st.photos.filter(ph => ph.kind === 'original').map(ph => Math.max(ph.w || 0, ph.h || 0));
  if (dims.length && dims.some(x => x && x < 800)) throw new Error(`crops kept small: ${dims.join(',')}`);
  await o.shot(`${label}-split-03-saved`);
  if (o.errs.length) throw new Error(`page errors: ${o.errs.slice(0, 2).join(' | ')}`);
  return `${n} boxes, moved, resized, deleted, added; ${want[0]}…${want[n - 1]} waiting, private; ${a11y}`;
}

// ---------- desktop, in English ----------
const d = await owner({ width: 1366, height: 900 }, 'en');
await check('Point 3 on a desktop: one photo of four standing rolls, four boxes, adjusted with the mouse, four private crops numbered AT-…-01 to -04', () => splitJourney(d, refs[0], 4, 'd', false));
await check('T-A1 the tolerant search opens a design from six ways of typing its number', async () => {
  for (const typed of ['AT-000002', 'at-000002', 'at 2', '2', 'AT2', 'LSV-000002']) {
    await d.go('#/designs', '[data-design-find]');
    await d.page.fill('[data-design-find] input[name=q]', typed);
    await d.page.locator('[data-design-find] button').click();
    await d.page.waitForSelector('[data-item-no]', { timeout: 8000 });
    const no = (await d.page.locator('[data-item-no]').innerText()).trim();
    if (no !== 'AT-000002') throw new Error(`“${typed}” opened ${no}`);
  }
  await d.shot('d-01-design-editor');
  return 'AT-000002, at-000002, at 2, 2, AT2, old prefix';
});
await check('T-A2 the editor has the weight per metre, the private purchase price and the four “Ideal for” ticks', async () => {
  const html = await d.page.locator('main').innerHTML();
  for (const need of ['name="weightGm"', 'name="cost"']) if (!html.includes(need)) throw new Error(`missing ${need}`);
  return await axe(d.page, 'design editor');
});
await check('Products: the item-number search finds the design and says so', async () => {
  await d.go('#/products', '[data-find]');
  await d.page.fill('[data-find] input[name=q]', 'at 1'); await d.page.locator('[data-find] button').click();
  await d.page.waitForTimeout(600);
  // one match opens its editor at once; several are listed with their numbers
  if (!/#\/design\//.test(d.page.url())) {
    const said = `${await d.page.locator('[data-find-msg]').innerText()} ${await d.page.locator('[data-find-list]').innerText()}`;
    if (!/AT-000001/.test(said)) throw new Error(said.slice(0, 120) || d.page.url());
  } else if ((await d.page.locator('[data-item-no]').innerText()).trim() !== 'AT-000001') throw new Error('the editor opened another design');
  await d.go('#/products', '[data-find]'); await d.shot('d-02-products');
});

await check('T-A7 owner’s account: entries, a balance that goes negative, a cancellation that restores it', async () => {
  // one owner since 19 Dec 2026: the page opens on the account at once, with no names to give first
  await d.go('#/ledgers', '[data-entry]');
  const add = async (kind, amount, payer, category) => {
    await d.page.selectOption('[data-entry] [name=kind]', kind);
    await d.page.fill('[data-entry] [name=amount]', amount);
    if (payer) await d.page.selectOption('[data-entry] [name=payer]', payer);
    if (category) await d.page.selectOption('[data-entry] [name=category]', category);
    await d.page.locator('[data-entry] button').click();
    await d.page.waitForSelector('.flash.ok', { timeout: 8000 }); await d.page.waitForTimeout(150);
  };
  // three figures: the result, the owner's balance, the cloth not sold yet
  if (await d.page.locator('.kpi').count() !== 3) throw new Error(`${await d.page.locator('.kpi').count()} figures at the top`);
  const balance = async () => (await d.page.locator('.kpi strong').nth(1).innerText()).replace(/[^\d,.\-−]/g, '').replace('−', '-');
  await add('purchase', '200', 'owner'); await add('expense', '50,50', 'shop', 'advertising');
  const start = await balance();
  // a withdrawal is the owner's: the form asks no one
  await d.page.selectOption('[data-entry] [name=kind]', 'withdrawal');
  if (await d.page.locator('[data-entry] [data-who]').isVisible()) throw new Error('a withdrawal still asks who paid');
  await add('withdrawal', '300');
  const neg = await balance();
  if (!/^-/.test(neg)) throw new Error(`balance after the withdrawal: ${neg}`);
  if (!await d.page.locator('.kpi .neg').count()) throw new Error('a negative balance is not marked');
  await d.shot('d-03-ledger-negative');
  await d.page.locator('[data-reverse]').first().click();
  await d.page.waitForSelector('.flash.ok', { timeout: 8000 }); await d.page.waitForTimeout(150);
  const back = await balance();
  if (back !== start) throw new Error(`${start} → ${neg} → ${back}`);
  if (await d.page.locator('.struck').count() < 2) throw new Error('the cancelled entry and its cancellation are not both shown');
  await d.shot('d-04-ledger-owner');
  return `${start} → ${neg} → ${back} · ${await axe(d.page, 'ledger')}`;
});
let invoiceNo = '';
await check('T-A6 an invoice is made from an order: its number, the PDF in French and English, nothing left to invoice for that order', async () => {
  await d.page.locator('[data-tab=invoices]').click(); await d.page.waitForSelector('[data-issue]');
  const waiting = await d.page.locator('[data-issue]').count();
  await d.page.locator('[data-pay]').first().selectOption('card');
  const popup = d.page.waitForEvent('popup').catch(() => null);
  await d.page.locator('[data-issue]').first().click();
  await d.page.waitForSelector('.flash.ok', { timeout: 8000 }); (await popup)?.close().catch(() => {});
  invoiceNo = (await d.page.locator('[role=tabpanel] section:nth-of-type(2) td strong').first().innerText()).trim();
  if (!new RegExp(`^(AT|DEMO)-${YEAR}-0001$`).test(invoiceNo)) throw new Error(invoiceNo);
  if (await d.page.locator('[data-issue]').count() !== waiting - 1) throw new Error('the order is still waiting');
  for (const q of ['', '?lang=en']) {
    const r = await d.page.request.get(`${BASE}/api/admin/invoices/${invoiceNo}.pdf${q}`), b = await r.body();
    if (r.status() !== 200 || b.subarray(0, 5).toString() !== '%PDF-' || b.length < 3000) throw new Error(`pdf ${q} ${r.status()} ${b.length}`);
  }
  await d.shot('d-05-ledger-invoices');
  const anon = await api(`/api/admin/invoices/${invoiceNo}.pdf`);
  if (anon.status !== 401) throw new Error(`without the owner the PDF answers ${anon.status}`);
  return `${invoiceNo}, ${waiting - 1} left · ${await axe(d.page, 'invoices')}`;
});
await check('sales and VAT, then the settings: the VAT rate of new invoices saved; no names, no part of the result', async () => {
  await d.page.locator('[data-tab=vat]').click(); await d.page.waitForSelector('[role=tabpanel] h2'); await d.shot('d-06-ledger-vat');
  await d.page.locator('[data-tab=settings]').click(); await d.page.waitForSelector('[data-acc-settings]');
  const fields = await d.page.locator('[data-acc-settings] [name]').evaluateAll(els => els.map(e => e.getAttribute('name')));
  if (fields.join() !== 'vat') throw new Error(`settings fields: ${fields}`);
  await d.page.fill('[data-acc-settings] [name=vat]', '20');
  await d.page.locator('[data-acc-settings] button').click(); await d.page.waitForSelector('.flash.ok', { timeout: 8000 });
  await d.page.locator('[data-tab=settings]').click(); await d.page.waitForSelector('[data-acc-settings]'); await d.shot('d-07-ledger-settings');
  if (await d.page.locator('[data-acc-settings] [name=vat]').inputValue() !== '20') throw new Error('the VAT rate was not kept');
  for (const t of ['account', 'invoices', 'vat', 'settings']) {
    await d.page.locator(`[data-tab=${t}]`).click(); await d.page.waitForTimeout(150);
    if (/partner/i.test(await d.page.locator('main').innerText())) throw new Error(`the ${t} tab still speaks of partners`);
  }
  await d.page.locator('[data-tab=settings]').click(); await d.page.waitForSelector('[data-acc-settings]');
  return await axe(d.page, 'ledger settings');
});
await check('T-A8 the Excel workbook downloads: a ZIP with its sheets, “Lisez-moi” first', async () => {
  const [dl] = await Promise.all([d.page.waitForEvent('download', { timeout: 15000 }), d.page.locator('[data-excel]').click()]);
  const file = `${DIR}/${dl.suggestedFilename()}`; await dl.saveAs(file);
  const b = readFileSync(file), text = b.toString('latin1');
  if (b.subarray(0, 2).toString() !== 'PK') throw new Error('not a ZIP');
  for (const part of ['[Content_Types].xml', 'xl/workbook.xml', 'xl/styles.xml', 'xl/worksheets/sheet1.xml']) if (!text.includes(part)) throw new Error(`missing ${part}`);
  if (!/^avenue-tissu-comptes-\d{4}-\d{2}-\d{2}\.xlsx$/.test(dl.suggestedFilename())) throw new Error(dl.suggestedFilename());
  // the parts are stored, not compressed: the sheet names read as written, the owner's account first
  const sheets = [...b.toString('utf8').matchAll(/<sheet name="([^"]+)"/g)].map(m => m[1]);
  if (sheets.slice(0, 6).join(' | ') !== 'Lisez-moi | Compte du propriétaire | Bénéfice | Bénéfice par produit | Solde du propriétaire | Résultat par mois') throw new Error(sheets.join(' | '));
  if (/associé/i.test(b.toString('utf8'))) throw new Error('the workbook still speaks of partners');
  return `${dl.suggestedFilename()}, ${b.length} bytes, ${sheets.length} sheets`;
});
await check('leads by hand: WhatsApp without an e-mail, edited, then deleted', async () => {
  const r = await api('/api/admin/crm/leads', { method: 'POST', auth: OWNER, body: { name: 'Fatima', phone: '06 12 34 56 78', city: 'Roubaix', country: 'FR', origin: 'whatsapp', notes: 'Veut 6 m pour une robe.' } });
  if (r.status !== 200) throw new Error(`add ${r.status} ${JSON.stringify(r.json)}`);
  await d.go('#/crm', 'main h1'); await d.page.waitForTimeout(500);
  if (!/Fatima/.test(await d.page.locator('main').innerText())) throw new Error('the lead is not listed');
  await d.shot('d-08-leads');
  const id = r.json.id || r.json.lead?.id || (await api('/api/admin/crm/leads', { auth: OWNER })).json.leads.find(l => l.name === 'Fatima').id;
  const ed = await api(`/api/admin/crm/leads/${id}`, { method: 'PATCH', auth: OWNER, body: { name: 'Fatima B.', phone: '06 12 34 56 79' } });
  const now = (await api('/api/admin/crm/leads', { auth: OWNER })).json.leads.find(l => l.id === id);
  if (now?.name !== 'Fatima B.') throw new Error(`after the edit the lead is called ${now?.name}`);
  const del = await api(`/api/admin/crm/leads/${id}`, { method: 'DELETE', auth: OWNER });
  const left = (await api('/api/admin/crm/leads', { auth: OWNER })).json.leads.filter(l => /Fatima/.test(l.name)).length;
  if (ed.status !== 200 || del.status !== 200 || left) throw new Error(`edit ${ed.status}, delete ${del.status}, left ${left}`);
  return await axe(d.page, 'leads');
});

// ---------- AI chats: who needs a person, the conversation in full, the team's answer in the visitor's chat ----------
const SID_EN = `e2e-${randomBytes(6).toString('hex')}`, SID_UR = `e2e-${randomBytes(6).toString('hex')}`, SID_OK = `e2e-${randomBytes(6).toString('hex')}`;
const ask = (sid, lang, content, earlier = []) => api('/api/chat', { method: 'POST', body: { sid, lang, page: '/fr/', messages: [...earlier, { role: 'user', content }] } });
await check('AI chats: a visitor asking for a person (English), a delivery problem (Urdu) and an ordinary question are saved; two need a person', async () => {
  const a = await ask(SID_EN, 'fr', 'Hello, can I talk to a real person please? It is about my order.');
  const b = await ask(SID_UR, 'fr', 'میرا پارسل ابھی تک نہیں پہنچا، مجھے مدد چاہیے');
  const c = await ask(SID_OK, 'fr', 'Bonjour, quelle longueur de tissu pour une robe longue ? Mon e-mail : camille.essai@example.com');
  for (const r of [a, b, c]) if (![200, 503].includes(r.status)) throw new Error(`chat ${r.status}`);
  const t = (await api('/api/admin/chats/threads', { auth: OWNER })).json;
  const en = t.threads.find(x => x.sid === SID_EN), ur = t.threads.find(x => x.sid === SID_UR), ok = t.threads.find(x => x.sid === SID_OK);
  if (!en?.need || !ur?.need || ok?.need) throw new Error(`needs: ${en?.need} / ${ur?.need} / ${ok?.need}`);
  if (en.lang !== 'en' || ur.lang !== 'ur' || ok.lang !== 'fr') throw new Error(`languages: ${en.lang} / ${ur.lang} / ${ok.lang}`);
  if (t.needs !== 2) throw new Error(`${t.needs} need a person`);
  if (!en.a) throw new Error('the answer text was not saved');
  if ((await api('/api/admin/chats/threads')).status !== 401) throw new Error('the conversations answer without the owner');
  return `${en.need} (${en.lang}), ${ur.need} (${ur.lang})`;
});
await check('AI chats in the admin: red badges first, the count on the menu, the conversation in full, “Reply in English”, the answer sent', async () => {
  await d.go('#/chats', '.chat');
  await d.page.waitForSelector('.chat-need'); await d.page.waitForSelector('.side .nav-badge');
  const badge = (await d.page.locator('.side .nav-badge').innerText()).trim();
  if (badge !== '2') throw new Error(`menu badge ${badge}`);
  const first = await d.page.locator('.chat').first().getAttribute('class');
  if (!/chat-need/.test(first)) throw new Error('a conversation that needs a person is not first');
  if (await d.page.locator('.chat-need').count() !== 2) throw new Error('not two red conversations');
  if (!await d.page.locator('[data-lead]').count()) throw new Error('“Save as lead” is gone');
  await d.shot('d-09-chats-list'); const listAxe = await axe(d.page, 'chats');
  await d.go(`#/chats/${SID_EN}`, '.thread');
  const head = (await d.page.locator('.reply-lang').innerText()).trim();
  if (head !== 'Reply in English') throw new Error(head);
  const said = await d.page.locator('.thread').innerText();
  if (!/talk to a real person/.test(said)) throw new Error('the visitor’s message is not shown in full');
  if (await d.page.locator('.thread .msg.a').count() < 1) throw new Error('the answer is not shown');
  await d.page.fill('#chat-reply', 'Hello, this is Abdullah from Avenue Tissu. I am looking at your order now.');
  await d.shot('d-10-chat-conversation');
  await d.page.locator('.reply button[type=submit]').click();
  await d.page.waitForSelector('.thread .msg.s', { timeout: 8000 });
  await d.page.waitForTimeout(300); await d.shot('d-11-chat-answered');
  const convAxe = await axe(d.page, 'conversation');
  const live = (await api(`/api/chat/live?sid=${SID_EN}&after=0`)).json;
  if (!live.person || live.messages?.length !== 1 || !/Abdullah/.test(live.messages[0].text)) throw new Error(JSON.stringify(live).slice(0, 160));
  const t = (await api('/api/admin/chats/threads', { auth: OWNER })).json;
  if (t.needs !== 1) throw new Error(`after the answer ${t.needs} still need a person`);
  // the Urdu conversation: right to left, and the translation says so plainly when no model is connected (as here)
  await d.go(`#/chats/${SID_UR}`, '.thread');
  if ((await d.page.locator('.reply-lang').innerText()).trim() !== 'Reply in Urdu') throw new Error(await d.page.locator('.reply-lang').innerText());
  await d.page.fill('#chat-reply', 'We are checking your parcel and will write back today.');
  await d.page.locator('[data-translate]').click();
  await d.page.waitForFunction(() => /translat/i.test(document.querySelector('.form-msg')?.textContent || ''), null, { timeout: 8000 });
  await d.shot('d-12-chat-urdu');
  return `${listAxe} · ${convAxe}`;
});
await check('AI chats on the shop: Lina stays quiet while a person answers, and the team’s answer appears in the visitor’s open chat', async () => {
  const quiet = await ask(SID_EN, 'fr', 'Thank you, I will wait.', [{ role: 'user', content: 'Hello, can I talk to a real person please? It is about my order.' }]);
  if (quiet.json.engine !== 'person' || !quiet.json.person) throw new Error(`the AI answered: ${JSON.stringify(quiet.json).slice(0, 140)}`);
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2, locale: 'fr-FR', bypassCSP: true }), page = await ctx.newPage(), errs = errorsOf(page);
  await ctx.addInitScript(sid => { sessionStorage.setItem('linore.sid', sid); localStorage.setItem('linore.chats', JSON.stringify([{ sid, at: new Date().toISOString(), q: 'Hello', a: '…' }])); }, SID_EN);
  await page.goto(`${BASE}/fr/`); await page.waitForSelector('[data-concierge]', { state: 'attached' });
  // the shop loads forms.js itself once the merge joins the two packages; here the built file is started by hand
  const src = await page.evaluate(() => [...document.querySelectorAll('script[type=module]')].map(s => s.src).find(s => /\/client\//.test(s)) || '');
  const formsUrl = src.replace(/client\/[\w-]+\.js.*$/, 'client/forms.js');
  await page.evaluate(async u => { const m = await import(u); m.chatBridge(); }, formsUrl);
  await page.waitForSelector('.at-team-toast', { timeout: 12000 });
  // a seasonal message may be open on a first visit: the notice sits above it; close it as a visitor would
  const later = page.getByRole('button', { name: 'Plus tard' }); if (await later.count()) await later.first().click().catch(() => {});
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${DIR}/shop-chat-01-notice.png` });
  await page.locator('.at-team-toast button').click();
  await page.waitForSelector('.cg-log .msg.team', { timeout: 8000 });
  const text = await page.locator('.cg-log .msg.team').first().innerText();
  if (!/Abdullah/.test(text) || !/Avenue Tissu/.test(text)) throw new Error(text.slice(0, 120));
  await page.waitForTimeout(400); await page.screenshot({ path: `${DIR}/shop-chat-02-team-answer.png` });
  await flat(page, 'shop chat');
  if (errs.length) throw new Error(errs[0]);
  await ctx.close();
  const seen = (await api(`/api/admin/chats/thread?sid=${SID_EN}`, { auth: OWNER })).json;
  if (!seen.replies?.[0]?.seen) throw new Error('the answer is not marked as seen by the visitor');
  return 'quiet, shown, seen';
});

// ---------- the brand theme ----------
const lum = c => { const [r, g, b] = c.match(/[\d.]+/g).slice(0, 3).map(v => { const s = Number(v) / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
const styleOf = (page, sel, prop) => page.evaluate(([s, p]) => { const e = document.querySelector(s); return e ? getComputedStyle(e)[p] : ''; }, [sel, prop]);
const rgb = hex => `rgb(${[1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16)).join(', ')})`;
await check('T-A9 the admin wears the brand: page, side menu, buttons, headings and text pairs at the ratios of the design system', async () => {
  await d.go('#/ledgers', '[data-tab]'); await d.page.locator('[data-tab=account]').click(); await d.page.waitForSelector('[data-entry]');
  const P = d.page, got = {
    page: await styleOf(P, 'body', 'backgroundColor'), ink: await styleOf(P, 'body', 'color'), side: await styleOf(P, '.side', 'backgroundColor'), sideText: await styleOf(P, '.side a:not([aria-current])', 'color'),
    btn: await styleOf(P, '[data-entry] .btn', 'backgroundColor'), btnText: await styleOf(P, '[data-entry] .btn', 'color'), muted: await styleOf(P, 'main .muted', 'color'), panel: await styleOf(P, '.panel', 'backgroundColor'),
    th: await styleOf(P, 'th', 'color'), thBg: await styleOf(P, 'th', 'backgroundColor'), small: await styleOf(P, 'main .muted', 'fontSize'), cell: await styleOf(P, 'td', 'fontSize'), h1: await styleOf(P, 'main h1', 'fontFamily'),
  };
  const want = { page: rgb('#F9F1EE'), ink: rgb('#2E1716'), side: rgb('#521D1D'), sideText: rgb('#F4E4D8'), btn: rgb('#692B2A'), panel: rgb('#FFFAF8'), muted: rgb('#6F4E4A') };
  for (const [k, v] of Object.entries(want)) if (got[k] !== v) throw new Error(`${k}: ${got[k]} instead of ${v}`);
  const pairs = [['ink on page', got.ink, got.page, 15], ['menu text on the menu', got.sideText, got.side, 10.9], ['button', got.btnText, got.btn, 10.6], ['muted on paper', got.muted, got.panel, 7], ['table header', got.th, got.thBg, 4.5]];
  for (const [name, a, b, min] of pairs) if (ratio(a, b) < min) throw new Error(`${name}: ${ratio(a, b).toFixed(2)} under ${min}`);
  for (const [k, px] of [['small', got.small], ['cell', got.cell]]) if (parseFloat(px) < 14) throw new Error(`${k} text is ${px}, under 0.875rem`);
  if (!/Cormorant/i.test(got.h1)) throw new Error(`the page title is not in the serif: ${got.h1}`);
  return pairs.map(([n, a, b]) => `${n} ${ratio(a, b).toFixed(2)}`).join(', ');
});

// ---------- owner's points of 3 December: item numbers, barcodes, example papers, panel timing, picture rule ----------
// (the PDFs are counted and measured, not shown: a headless browser has no PDF viewer and no printer)
const blobs = page => page.evaluate(() => { if (window.__blobs) return; window.__blobs = []; const make = URL.createObjectURL; URL.createObjectURL = b => { window.__blobs.push([b.type, b.size]); return b.type === 'application/pdf' ? 'about:blank' : make.call(URL, b); }; window.open = () => ({ closed: false }); window.print = () => {}; });
await check('Item numbers: the list, a number typed three ways, a name, copy, and a label PDF with the chosen format', async () => {
  await d.go('#/items', '[data-it-find]');
  const rows = () => d.page.locator('tbody[data-rows] tr:not([hidden])');
  const total = await rows().count();
  if (total < (REAL_ONLY ? 2 : 4)) throw new Error(`only ${total} rows`);
  const all = await d.page.locator('tbody[data-rows]').innerText();
  for (const need of ['AT-000001', 'AT-000002']) if (!all.includes(need)) throw new Error(`missing ${need}`);
  for (const typed of ['AT-000002', 'at 2', '2']) {
    await d.page.fill('[data-it-find] input[name=q]', typed); await d.page.waitForTimeout(150);
    const shown = (await rows().allInnerTexts()).join(' ');
    if (!shown.includes('AT-000002') || shown.includes('AT-000001')) throw new Error(`“${typed}” shows: ${shown.slice(0, 120)}`);
  }
  if (!(await d.page.locator('[data-hit]').innerText()).includes('AT-000002')) throw new Error('no card for the number typed');
  await d.shot('d-items-02-found');
  await d.page.fill('[data-it-find] input[name=q]', 'zzzz-no-such'); await d.page.waitForTimeout(150);
  if (await rows().count() || await d.page.locator('[data-none]').isHidden()) throw new Error('an unknown word must say that nothing matches');
  await d.page.fill('[data-it-find] input[name=q]', ''); await d.page.waitForTimeout(150);
  if (await d.page.locator('[data-print]').isEnabled()) throw new Error('Print must wait for a ticked row');
  await blobs(d.page);
  await rows().nth(0).locator('[data-pick]').check(); await rows().nth(1).locator('[data-pick]').check();
  for (const format of ['roll', 'a4-24']) {
    await d.page.selectOption('[data-format]', format); await d.page.locator('[data-print]').click(); await d.page.waitForTimeout(500);
  }
  const made = (await d.page.evaluate(() => window.__blobs)).filter(b => b[0] === 'application/pdf' && b[1] > 1500);
  if (made.length < 2) throw new Error(`label PDFs made: ${made.length}`);
  await d.shot('d-items-01-list');
  const guide = await d.page.locator('.it-guide').innerText();
  if (!/Code 128/.test(guide)) throw new Error('the barcode guide is missing');
  await d.page.locator('.it-guide summary').click(); await d.page.waitForTimeout(150); await d.shot('d-items-03-barcode-guide');
  return `${total} rows · 2 label PDFs · ${await axe(d.page, 'items')}`;
});
await check('Example papers: the example invoice, cutting ticket and box sticker each open as a PDF, and the example chat transcript unfolds (Item numbers, Help, Settings)', async () => {
  const sizes = [];
  for (const [hash, sel] of [['#/items', '[data-it-find]'], ['#/help', 'main h1'], ['#/settings', '[data-demo-panel]']]) {
    await d.go(hash, sel); await blobs(d.page);
    for (const kind of ['invoice', 'ticket', 'box']) {
      const before = (await d.page.evaluate(() => window.__blobs.length));
      await d.page.locator(`[data-example-paper=${kind}]`).first().click();
      await d.page.waitForFunction(n => window.__blobs.length > n, before, { timeout: 8000 });
      const b = (await d.page.evaluate(() => window.__blobs.at(-1)));
      if (b[0] !== 'application/pdf' || b[1] < 1500) throw new Error(`${hash} ${kind}: ${b.join(' ')}`);
      sizes.push(b[1]);
    }
    // the fourth button: a made-up chat transcript kept in the code, shown in the page (nothing read from the server)
    const box = d.page.locator('[data-example-chat-box]').first();
    if (await box.isVisible()) throw new Error(`${hash}: the example chat is open before the press`);
    await d.page.locator('[data-example-chat]').first().click();
    await box.waitFor({ state: 'visible', timeout: 4000 });
    if (!/EXEMPLE/.test(await box.innerText())) throw new Error(`${hash}: the example chat is not marked EXEMPLE`);
  }
  return `9 PDFs, ${Math.min(...sizes)} to ${Math.max(...sizes)} bytes, 3 example chats`;
});
await check('Products: the model changes every 3 to 12 seconds, 3 when nothing was saved', async () => {
  await d.go('#/products', '[data-find]');
  const f = d.page.locator('input[name=heroSeconds]');
  const got = [await f.getAttribute('min'), await f.getAttribute('max'), await f.inputValue()];
  if (got.join() !== '3,12,3') throw new Error(`min, max, value: ${got.join()}`);
  return 'min 3, max 12, value 3';
});
await check('The editor: roll photos stay private, and the page says so', async () => {
  await d.go('#/designs', '[data-design-find]');
  await d.page.fill('[data-design-find] input[name=q]', 'AT-000002'); await d.page.locator('[data-design-find] button').click();
  await d.page.waitForSelector('[data-item-no]', { timeout: 8000 });
  const rule = await d.page.locator('[data-picture-rule]').innerText();
  if (!/Roll photos stay private/.test(rule) || !/product picture/.test(rule)) throw new Error(`the picture rule is not explained: ${rule.slice(0, 80)}`);
  const text = await d.page.locator('main').innerText();
  if (/Genuine fabric photograph|Real fabric photo/.test(text)) throw new Error('the old wording is back');
  return 'the rule is explained above the photo fields';
});
await check('Settings: the demonstration panel explains, and the removal is folded away behind the owner’s press', async () => {
  await d.go('#/settings', '[data-demo-panel]');
  const panel = d.page.locator('[data-demo-panel]');
  if (REAL_ONLY) {
    if (!/demonstration data was removed\. This admin now holds real records only/.test(await panel.innerText())) throw new Error('the panel does not say that the admin holds real records only');
    if (await d.page.locator('[data-demo-remove], [data-reset]').count()) throw new Error('a real-only admin still offers the training reset or the removal');
    if (!/Real records only/.test(await d.page.locator('header.top').innerText())) throw new Error('the header does not say real records only');
    return 'real records only: no made-up business, nothing to remove';
  }
  if (!/made-up business for training/.test(await panel.innerText())) throw new Error('no explanation');
  if (await d.page.locator('[data-demo-remove]').isVisible()) throw new Error('the removal button must be folded away');
  await panel.locator('summary').click();
  await d.page.waitForFunction(() => /On the server now/.test(document.querySelector('[data-demo-counts]')?.textContent || ''), null, { timeout: 8000 });
  await d.shot('d-settings-demo-open');
  return (await d.page.locator('[data-demo-counts]').innerText()).slice(0, 90);
});

const SCREENS = [['', 'overview'], ['team', 'team'], ['help', 'help'], ['products', 'products'], ['items', 'items'], ['designs', 'designs'], ['collections', 'collections'], ['offers', 'offers'], ['workshop', 'workshop'], ['orders', 'orders'], ['crm', 'crm'], ['customers', 'customers'],
  ['marketing', 'marketing'], ['reviews', 'reviews'], ['chats', 'chats'], ['inventory', 'inventory'], ['suppliers', 'suppliers'], ['purchases', 'purchases'], ['ledgers', 'ledgers'], ['accounts', 'accounts'], ['expenses', 'expenses'], ['delivery', 'delivery'],
  ['website', 'website'], ['analytics', 'analytics'], ['search', 'search'], ['settings', 'settings'], ['security', 'security']];
await check('every admin screen on a desktop: opens, no page error, axe', async () => {
  const bad = [];
  for (const [hash, name] of SCREENS) {
    try { await d.go(`#/${hash}`, 'main h1, .live-grid'); await d.page.waitForTimeout(250); await d.shot(`d-s-${name}`); await axe(d.page, name); }
    catch (e) { bad.push(`${name}: ${String(e.message).split('\n')[0].slice(0, 160)}`); }
  }
  if (d.errs.length) bad.push(`page errors: ${d.errs.slice(0, 3).join(' | ')}`);
  if (bad.length) throw new Error(bad.join(' ;; '));
  return `${SCREENS.length} screens`;
});
await d.ctx.close();

// ---------- a 390 px phone, in French ----------
const p = await owner({ width: 390, height: 844 }, 'fr');
await check('Point 3 on a 390 px phone in French: five rolls, boxes moved and resized by touch, five private crops', () => splitJourney(p, refs[1], 5, 'p', true));
await check('390 px, in French: every admin screen fits the width, axe', async () => {
  const bad = [];
  for (const [hash, name] of SCREENS) {
    try { await p.go(`#/${hash}`, 'main h1, .live-grid'); await p.page.waitForTimeout(250); await p.shot(`p-s-${name}`); await flat(p.page, name); await axe(p.page, name); }
    catch (e) { bad.push(`${name}: ${String(e.message).split('\n')[0].slice(0, 160)}`); }
  }
  if (p.errs.length) bad.push(`page errors: ${p.errs.slice(0, 3).join(' | ')}`);
  if (bad.length) throw new Error(bad.join(' ;; '));
  return `${SCREENS.length} screens`;
});
await check('390 px, in French: the ledgers speak French and every tab fits', async () => {
  await p.go('#/ledgers', '[data-tab]'); await p.page.locator('[data-tab=account]').click(); await p.page.waitForSelector('[data-entry]');
  const text = await p.page.locator('main').innerText();
  for (const need of ['Compte du propriétaire', 'Solde du propriétaire', 'Ajouter une écriture', 'Ventes et TVA', 'Tout télécharger (Excel)']) if (!text.includes(need)) throw new Error(`missing “${need}”`);
  const en = text.split('\n').filter(l => /\b(Owner|Add an entry|Balance|Invoices|Settings|Withdrawal|Loading)\b/.test(l));
  if (en.length) throw new Error(`English left: ${en.slice(0, 3).join(' | ')}`);
  for (const t of ['invoices', 'vat', 'settings', 'account']) { await p.page.locator(`[data-tab=${t}]`).click(); await p.page.waitForTimeout(200); await flat(p.page, t); await p.shot(`p-ledger-${t}`); }
  const h = await p.page.locator('[data-entry] .btn').evaluate(e => e.getBoundingClientRect().height);
  if (h < 44) throw new Error(`the button is ${h} px high`);
});
await check('390 px, in French: Numéros d’article, its search, 44 px ticks, the barcode guide and the demonstration panel', async () => {
  await p.go('#/items', '[data-it-find]');
  const text = await p.page.locator('main').innerText();
  for (const need of ['Numéros d’article', 'Scanner avec l’appareil photo', 'Imprimer les étiquettes', 'Comment fonctionnent les codes-barres', 'Exemple de facture']) if (!text.includes(need)) throw new Error(`missing “${need}”`);
  await p.page.fill('[data-it-find] input[name=q]', 'at 2'); await p.page.waitForTimeout(200);
  await flat(p.page, 'items'); await p.shot('p-items-01-found');
  const tick = await p.page.locator('tbody[data-rows] tr:not([hidden]) label, tbody[data-rows] tr:not([hidden]) [data-pick]').first().evaluate(e => { const r = (e.closest('label') || e).getBoundingClientRect(); return Math.min(r.width, r.height); });
  if (tick < 44) throw new Error(`the tick target is ${tick} px`);
  await p.page.locator('.it-guide summary').click(); await p.page.waitForTimeout(200); await flat(p.page, 'items guide'); await p.shot('p-items-02-guide');
  await p.go('#/settings', '[data-demo-panel]');
  if (!REAL_ONLY) { await p.page.locator('[data-demo-panel] summary').click(); await p.page.waitForTimeout(600); }
  await flat(p.page, 'settings demo');
  await p.page.locator('[data-demo-panel]').screenshot({ path: `${DIR}/p-settings-demo-open.png` });
  const fr = await p.page.locator('[data-demo-panel]').innerText();
  for (const need of REAL_ONLY ? ['Données de démonstration', 'ne contient plus que de vrais enregistrements'] : ['Données de démonstration', 'Supprimer les données de démonstration', 'sauvegarde']) if (!fr.includes(need)) throw new Error(`missing “${need}”`);
  return await axe(p.page, 'settings');
});
await p.ctx.close();

// ---------- the TV page and the staff app ----------
await check('T-A11 the TV page: night ground, light text, big names, gold numbers; 1080p screenshot', async () => {
  const ctx = await browser.newContext({ viewport: { width: 1920, height: 1080 } }), page = await ctx.newPage(), errs = errorsOf(page);
  await page.goto(tvLink); await page.waitForTimeout(2500);
  await page.screenshot({ path: `${DIR}/tv-1080.png` });
  const bg = await styleOf(page, 'body', 'backgroundColor'), fg = await styleOf(page, 'body', 'color');
  if (bg !== rgb('#3A1313')) throw new Error(`ground ${bg}`);
  if (ratio(fg, bg) < 13) throw new Error(`text on the ground ${ratio(fg, bg).toFixed(2)}`);
  // the fabric names of the latest order and the lines of the list of orders to do
  const sizes = await page.evaluate(() => [...document.querySelectorAll('.ln .ref, .ln .ref b, .ln .ref i, .next li, .next li b, .lt .no b')].map(e => parseFloat(getComputedStyle(e).fontSize)));
  if (!sizes.length) throw new Error('the TV shows no order');
  const small = sizes.filter(n => n && n < 28);
  if (small.length) throw new Error(`names under 28 px: ${small.join(', ')}`);
  const gold = await styleOf(page, '.next li b', 'color');
  if (gold && (gold !== rgb('#D4A265') || ratio(gold, await styleOf(page, '.next li', 'backgroundColor')) < 4.5)) throw new Error(`order number ${gold}`);
  if (errs.length) throw new Error(errs[0]);
  await ctx.close();
  return `text ${ratio(fg, bg).toFixed(2)}`;
});
await check('the staff app at 390 px: light brand theme, targets of 48 px, axe', async () => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2, locale: 'fr-FR' }), page = await ctx.newPage(), errs = errorsOf(page);
  await page.goto(`${BASE}/equipe/`); await page.waitForSelector('input'); await page.screenshot({ path: `${DIR}/staff-01-signin.png` });
  const bg = await styleOf(page, 'body', 'backgroundColor');
  if (bg !== rgb('#F9F1EE')) throw new Error(`ground ${bg}`);
  await page.locator('input').first().fill(staffPin); await page.locator('button[type=submit], form button').first().click();
  await page.waitForTimeout(1500); await page.screenshot({ path: `${DIR}/staff-02-orders.png`, fullPage: true });
  const low = await page.evaluate(() => [...document.querySelectorAll('button, a.st-btn, input:not([type=hidden]):not([type=checkbox]), select')].filter(e => e.offsetParent).map(e => [e.textContent.trim().slice(0, 20) || e.tagName, Math.round(e.getBoundingClientRect().height)]).filter(([, h]) => h < 48));
  if (low.length) throw new Error(`targets under 48 px: ${low.slice(0, 4).map(l => l.join(' ')).join(', ')}`);
  await flat(page, 'staff'); const a = await axe(page, 'staff');
  if (errs.length) throw new Error(errs[0]);
  await ctx.close();
  return a;
});

// ---------- last, on this throwaway database only: the owner's one press that removes the demonstration data ----------
// (On the live shop this button is built and NOT run: the owner decides the day. Here it proves the backup comes first.)
await check('Demonstration data: one press downloads the backup, asks, removes the demonstration records and leaves the real ones', async () => {
  if (REAL_ONLY) return 'not run: this build starts with real records only (the removal itself is covered by tests/demo-data.test.ts)';
  const o = await owner({ width: 1366, height: 900 }, 'en');
  await o.go('#/settings', '[data-demo-panel]');
  const before = await o.page.evaluate(() => fetch('/api/admin/demo-data').then(r => r.json()));
  if (!before.counts.workshop_orders) throw new Error('no demonstration order to remove in this run');
  await o.page.locator('[data-demo-panel] summary').click();
  const [file] = await Promise.all([o.page.waitForEvent('download', { timeout: 15000 }), o.page.locator('[data-demo-remove]').click()]);
  const path = `${DIR}/demo-backup.json`; await file.saveAs(path);
  const backup = JSON.parse(readFileSync(path, 'utf8'));
  if (backup.fingerprint !== before.fingerprint || backup.tables.workshop_orders.length !== before.counts.workshop_orders || !backup.thisBrowser?.orders) throw new Error('the backup does not hold what was to be removed');
  await o.page.waitForFunction(() => /demonstration data was removed/.test(document.querySelector('[data-demo-panel]')?.textContent || ''), null, { timeout: 15000 });
  const after = await o.page.evaluate(() => fetch('/api/admin/demo-data').then(r => r.json()));
  if (Object.values(after.counts).some(Boolean) || !after.removedAt) throw new Error(`left on the server: ${JSON.stringify(after.counts)}`);
  const local = await o.page.evaluate(() => { const d = JSON.parse(localStorage.getItem('linore.db')); return [d.orders.length, d.customers.length, d.products.filter(p => !p.real).length, d.products.filter(p => p.real).length, d.seededAt]; });
  if (local[0] || local[1] || local[2] || !String(local[4]).startsWith('real ')) throw new Error(`left in the browser: ${local.join(' ')}`);
  if (!/Real records only/.test(await o.page.locator('header.top').innerText())) throw new Error('the header still says demo data');
  if (await o.page.locator('[data-demo-remove]').count()) throw new Error('the removal button is still offered');
  await o.shot('d-settings-demo-removed');
  // the fabric designs (real records) are untouched
  const designs = await o.page.evaluate(() => fetch('/api/admin/designs').then(r => r.json()));
  if (designs.designs.length < 2) throw new Error('fabric designs were lost');
  // another browser of the team follows at its next visit
  const other = await owner({ width: 1366, height: 900 }, 'en');
  await other.go('#/orders'); await other.page.waitForTimeout(400);
  const mark = await other.page.evaluate(() => JSON.parse(localStorage.getItem('linore.db')).seededAt);
  if (!String(mark).startsWith('real ')) throw new Error('a second browser kept the made-up business');
  if (o.errs.length || other.errs.length) throw new Error([...o.errs, ...other.errs][0]);
  await other.ctx.close(); await o.ctx.close();
  return `${before.counts.workshop_orders} orders, ${before.counts.shipments} parcels, ${before.counts.invoices} DEMO- invoices removed; ${local[3]} real fabrics kept`;
});

await browser.close(); server.kill();
console.log(results.join('\n'));
console.log(`\n${results.filter(r => r.startsWith('PASS')).length}/${results.length} passed · screenshots in ${DIR}`);
process.exit(results.some(r => r.startsWith('FAIL')) ? 1 : 0);
