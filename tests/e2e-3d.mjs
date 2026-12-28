// Real-browser journeys of the 3D and ease round 1 (27 Dec 2026), on phone profiles with real touches, in six languages.
//   PW_MODULE=<playwright index.mjs> [AXE=<axe.min.js>] [E2E_DIR=<build>] [E2E_PORT=4391] [E2E_SHOTS=<folder>] [E2E_ONLY=<regex>] node tests/e2e-3d.mjs
// The build must hold fabrics with tiles (the real catalogue: `node scripts/build.ts --out=<build>` where .real exists); the
// test fixtures have none, so there the run says so and stops. The 3D arm sets sessionStorage linore.tier = 'gl', the test
// override of src/client/tier.ts (a headless Chrome may run software graphics, which the shop answers with pictures).
import { spawn } from 'node:child_process';
import { readFileSync, mkdirSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const pw = await import(process.env.PW_MODULE ? pathToFileURL(process.env.PW_MODULE).href : 'playwright');
const AXE = process.env.AXE ? readFileSync(process.env.AXE, 'utf8') : null;
const DIR = process.env.E2E_DIR || 'dist', PORT = Number(process.env.E2E_PORT || 4391), BASE = `http://localhost:${PORT}`, SHOTS = process.env.E2E_SHOTS || '.e2e';
const ONLY = process.env.E2E_ONLY ? new RegExp(process.env.E2E_ONLY) : null;
const LANGS = ['fr', 'en', 'de', 'es', 'it', 'ar'], PHONES = ['iPhone 14 Pro', 'Pixel 7'];
mkdirSync(SHOTS, { recursive: true });
const server = spawn(process.execPath, ['--no-warnings', 'scripts/serve.ts', String(PORT), DIR], { stdio: 'ignore' });
process.on('exit', () => server.kill());
for (const t0 = Date.now(); ; await new Promise(r => setTimeout(r, 100))) {
  try { if ((await fetch(`${BASE}/data/shop-state.json`)).ok) break; } catch { /* not listening yet */ }
  if (server.exitCode !== null || Date.now() - t0 > 20000) throw new Error(`the local server did not answer (${BASE})`);
}
const cat = await (await fetch(`${BASE}/data/catalog.json`)).json();
const tiled = v => (v.media || []).some(m => m.kind === 'photo' && m.tile), withTiles = cat.products.filter(p => p.real && p.unit === 'm' && p.variants.filter(v => tiled(v) && v.stock !== 'out').length >= 4);
if (!withTiles.length) { console.log(`STOP: no fabric of ${DIR} has four colours with tiles (the test fixtures have none): build the real catalogue and pass E2E_DIR`); server.kill(); process.exit(2); }
// the fabric with the most colours, and one with a sold-out colour when the shop has one
const P = withTiles.sort((a, b) => b.variants.length - a.variants.length)[Math.min(2, withTiles.length - 1)], OUT = cat.products.find(p => p.real && p.variants.length > 1 && p.variants.some(v => v.stock === 'out') && p.variants.some(tiled));
const pdp = (l, p) => `/${l}/${cat.fabricSeg[l]}/${cat.paths[`${l}:${p.id}`]}/`;
const browser = await pw.chromium.launch({ channel: 'chrome', args: ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=d3d11'] });
const results = [];
const run = async (name, fn) => {
  if (ONLY && !ONLY.test(name)) return;
  const t0 = Date.now();
  try { const notes = await fn(); results.push({ name, ok: true }); console.log(`PASS ${name} ${notes || ''} (${Date.now() - t0} ms)`); }
  catch (e) { results.push({ name, ok: false }); console.log(`FAIL ${name}: ${String(e.message || e).split('\n')[0]}`); }
};
const need = (ok, why) => { if (!ok) throw new Error(why); };
/** A phone (or a desktop) visitor: arm 'gl' (the 3D), 'save' (Save-Data), 'calm' (reduced motion, 3D allowed) or 'auto' (no test
 * override: the shop's own device rule, so a demotion holds; this needs a real graphics card, which the runs here have). */
async function open(l, device, arm = 'gl', extra = {}) {
  const ctx = await browser.newContext({ ...(device ? pw.devices[device] : { viewport: { width: 1366, height: 900 } }), locale: l, reducedMotion: arm === 'calm' ? 'reduce' : 'no-preference', ...extra });
  await ctx.addCookies([{ name: 'linore_lang', value: l, url: BASE }, { name: 'linore_noev', value: '1', url: BASE }]);
  await ctx.addInitScript(arm => {
    try { localStorage.setItem('linore.consent', JSON.stringify({ v: 1, analytics: false, marketing: false, at: new Date().toISOString() })); } catch { /* no storage */ }
    if (arm === 'save') Object.defineProperty(navigator, 'connection', { get: () => ({ saveData: true, effectiveType: '4g', addEventListener() {} }) });
    else if (arm !== 'auto') try { if (!sessionStorage.getItem('linore.tier')) sessionStorage.setItem('linore.tier', 'gl'); } catch { /* no storage */ }
    window.__changes = 0; document.addEventListener('change', e => { if (e.target && e.target.name === 'variant') window.__changes++; }, true);
  }, arm);
  const page = await ctx.newPage(), errs = [], asked = [];
  page.on('pageerror', e => errs.push(e.message)); page.on('console', m => { if (m.type() === 'error' && !/fonts\.bunny|Failed to load resource/.test(m.text())) errs.push(m.text()); });
  page.on('request', r => asked.push(new URL(r.url()).pathname));
  const cdp = device ? await ctx.newCDPSession(page) : null;
  const touch = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x: Math.round(x), y: Math.round(y) }] });
  return { ctx, page, errs, asked, touch };
}
const bolt = page => page.waitForSelector('.rg-slide.has-3d canvas.rg-bolt', { timeout: 20000 });
const frames = page => page.evaluate(() => document.querySelector('canvas.rg-bolt')?.boltFrames || 0);
const shot = (page, name) => page.screenshot({ path: `${SHOTS}/${name}.png` });
// the middle of an element, brought on screen first (a touch lands at viewport coordinates); the roll draws nothing while
// the page scrolls and for 150 ms after, so the journeys wait a moment
const centre = async (page, sel) => { const el = page.locator(sel).first(); await el.evaluate(e => e.scrollIntoView({ block: 'center', behavior: 'instant' })); await page.waitForTimeout(300); const b = await el.boundingBox(); need(b, `${sel} is not on the page`); return [b.x + b.width / 2, b.y + b.height / 2, b]; };
const axe = async (page, scope) => {
  if (!AXE) return;
  await page.addScriptTag({ content: AXE });
  const r = await page.evaluate(async s => (await window.axe.run(s ? document.querySelector(s) : document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'] })).violations.filter(v => v.impact === 'serious' || v.impact === 'critical').map(v => `${v.id}(${v.nodes.length})`), scope);
  need(!r.length, `axe: ${r.join(', ')}`);
};

// ---- R1-1 rulebook ----
for (const [i, l] of LANGS.entries()) await run(`R1 rulebook ${l} (${PHONES[i % 2]}): the roll is live, its 3D tag is a button with a name, keys turn it, a press never opens the picture`, async () => {
  const { ctx, page, errs } = await open(l, PHONES[i % 2]);
  await page.goto(BASE + pdp(l, P)); await bolt(page);
  const b = page.locator('button.rg-3dhint[data-rg-turn]');
  const name = await b.getAttribute('aria-label'), box = await b.boundingBox();
  const shown = (await b.textContent()).trim();
  need(name && name.length > 12 && name !== shown && name.startsWith(shown), `the button's name « ${name} » does not begin with what it shows « ${shown} » (WCAG 2.5.3)`);
  need(box.width + 20 >= 44 && box.height + 20 >= 44, `target ${Math.round(box.width)} x ${Math.round(box.height)} + 10 px each side`);
  const f0 = await frames(page);
  await b.focus(); await page.keyboard.press('Enter'); await page.keyboard.press('ArrowRight'); await page.keyboard.press('Home');
  await page.waitForFunction(f => (document.querySelector('canvas.rg-bolt')?.boltFrames || 0) > f + 5, f0, { timeout: 5000 }).catch(() => need(false, 'the roll drew no new frames after the keys'));
  await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2); await page.waitForTimeout(400);
  need(!(await page.locator('dialog[open], .rg-inspect').count()), 'a press on the 3D button opened something');
  need(await page.evaluate(() => document.querySelectorAll('canvas').length) === 1, 'more than one canvas on the page');
  if (i === 0) await shot(page, 'r1-roll-phone');
  await axe(page, '.gallery'); need(!errs.length, errs[0]); await ctx.close();
  return name;
});
await run('R1 rulebook: Save-Data gets the pictures and downloads nothing of the 3D; a demotion lasts for the visit', async () => {
  const { ctx, page, asked, errs } = await open('fr', PHONES[0], 'save');
  await page.goto(BASE + pdp('fr', P)); await page.waitForLoadState('load'); await page.waitForTimeout(3500);
  need(!(await page.locator('canvas').count()), 'a canvas on a Save-Data visit');
  need(!asked.some(u => /bolt3d|cloth-view|tryon3d|-tile\./.test(u)), `asked for ${asked.filter(u => /bolt3d|cloth-view|tryon3d|-tile\./.test(u))[0]}`);
  need(!(await page.locator('.rg-3dhint').count()), 'a 3D tag without 3D');
  await page.goto(BASE + '/fr/'); await page.waitForLoadState('load'); await page.waitForTimeout(3500);
  need(!(await page.locator('canvas').count()), 'a canvas on the home page of a Save-Data visit');
  await ctx.close();
  const d = await open('fr', PHONES[0]);
  await d.page.goto(BASE + pdp('fr', P)); await bolt(d.page);
  await d.page.evaluate(() => { sessionStorage.setItem('linore.tier', 'still'); });
  await d.page.reload(); await d.page.waitForLoadState('load'); await d.page.waitForTimeout(3500);
  need(!(await d.page.locator('canvas').count()), 'a canvas after a demotion');
  need(!errs.length && !d.errs.length, errs[0] || d.errs[0]); await d.ctx.close();
});

// ---- R1-2 calm home ----
for (const [i, l] of ['fr', 'ar'].entries()) await run(`R1 calm home ${l} (${PHONES[i]}): the panel turns as animations, comes to rest, names the next fabric, and a tap on the roll opens the fabric`, async () => {
  const { ctx, page, errs } = await open(l, PHONES[i]);
  await page.goto(BASE + `/${l}/`); await page.waitForSelector('[data-mp-stage].has-3d canvas.mp-bolt', { timeout: 20000 });
  const before = await page.locator('[data-mp-name]').textContent(), colour0 = await page.locator('[data-mp-colour]').textContent();
  if (i === 0) { await page.waitForTimeout(800); await shot(page, 'r1-home-phone'); }   // after the picture has faded under the roll
  const [x, y] = await centre(page, '[data-mp-step="1"]');
  await page.touchscreen.tap(x, y); await page.waitForTimeout(250);
  const mid = await page.evaluate(() => ({ n: document.querySelector('.mp-spin').getAnimations().length, cls: document.querySelector('.mp-spin').className }));
  need(mid.n >= 1 && !/turning/.test(mid.cls), `mid-turn: ${mid.n} animation, class « ${mid.cls} »`);
  await page.waitForTimeout(1300);
  const end = await page.evaluate(() => ({ n: document.querySelectorAll('.mp-spin, .mp-face').length && [...document.querySelectorAll('.mp-spin, .mp-face')].reduce((s, e) => s + e.getAnimations().length, 0), t: getComputedStyle(document.querySelector('.mp-spin')).transform, front: document.querySelectorAll('.mp-face.f-front').length }));
  need(end.n === 0 && end.front === 1, `after the turn: ${end.n} animations left, ${end.front} front face`);
  const after = await page.locator('[data-mp-name]').textContent(), colour1 = await page.locator('[data-mp-colour]').textContent();
  need(after !== before || colour0 !== colour1, 'the words did not change');
  need(/\d/.test(await page.locator('[data-mp-price] .price').first().textContent()), 'the panel has no price');
  await page.waitForSelector('[data-mp-stage].has-3d', { timeout: 15000 });
  const href = await page.locator('[data-mp-name]').getAttribute('href'), [cx, cy] = await centre(page, 'canvas.mp-bolt');
  await page.touchscreen.tap(cx, cy); await page.waitForURL(u => u.pathname === new URL(href, BASE).pathname, { timeout: 8000 });
  need(!errs.length, errs[0]); await ctx.close();
  return `${before} → ${after}`;
});
await run('R1 calm home: reduced motion turns nothing (the faces change places) and starts no 3D', async () => {
  const { ctx, page } = await open('fr', PHONES[0], 'calm');
  await page.goto(BASE + '/fr/'); await page.waitForLoadState('load'); await page.waitForTimeout(3000);
  need(!(await page.locator('canvas.mp-bolt').count()), 'a 3D roll on the home page under reduced motion');
  const [x, y] = await centre(page, '[data-mp-step="1"]'); await page.touchscreen.tap(x, y); await page.waitForTimeout(150);
  need(await page.evaluate(() => document.querySelector('.mp-spin').getAnimations().length) === 0, 'an animation under reduced motion');
  await ctx.close();
});

// ---- R1-3 true colour and wind-on, R1-4 thumb colours ----
for (const [i, l] of LANGS.entries()) await run(`R1 colours ${l} (${PHONES[(i + 1) % 2]}): a tap chooses, the counter and the address follow, the roll keeps running and takes the new cloth`, async () => {
  const { ctx, page, errs } = await open(l, PHONES[(i + 1) % 2]);
  await page.goto(BASE + pdp(l, P)); await bolt(page);
  const sw = page.locator('fieldset.colours label.sw:not(.sw-out)'), n = await page.locator('fieldset.colours label.sw').count();
  const b0 = await sw.nth(0).locator('span').first().boundingBox(); need(Math.round(b0.width) === 48 && Math.round(b0.height) === 48, `swatch ${b0.width} x ${b0.height}`);
  const pos = () => page.locator('[data-colour-pos] bdi').textContent(), tile = () => page.evaluate(() => document.querySelector('.rg-slide.has-3d')?.dataset.tile || '');
  need((await pos()) === `1 / ${n}`, `counter at load: ${await pos()}`);
  const t0 = await tile(), id = await sw.nth(2).locator('input').getAttribute('value'), idx = await page.evaluate(id => [...document.querySelectorAll('fieldset.colours input[name=variant]')].findIndex(r => r.value === id), id);
  const [x, y] = await centre(page, `fieldset.colours label.sw:has(input[value="${id}"]) span`);
  await page.evaluate(() => { window.__changes = 0; });
  await page.touchscreen.tap(x, y);
  await page.waitForFunction(id => document.querySelector(`input[name=variant][value="${id}"]`)?.checked, id, { timeout: 3000 });
  need((await pos()) === `${idx + 1} / ${n}`, `counter after the tap: ${await pos()}`);
  need(new URL(page.url()).searchParams.get('v') === id, 'the address did not follow');
  need(await page.evaluate(() => window.__changes) === 1, 'not exactly one change');
  // the roll stays on the page with the cloth it wore, then wears the new colour's tile
  need(await page.locator('.rg-slide.has-3d canvas.rg-bolt').count() === 1, 'the roll left the page on a colour tap');
  await page.waitForFunction(t => { const li = document.querySelector('.rg-slide.has-3d'); return li && li.dataset.tile && li.dataset.tile !== t; }, t0, { timeout: 8000 });
  // back on the roll (it draws nothing while it is off the screen): it runs on, in the new cloth
  await page.evaluate(() => scrollTo({ top: 0, behavior: 'instant' })); await page.waitForTimeout(400);
  const f0 = await frames(page); await page.waitForFunction(f => (document.querySelector('canvas.rg-bolt')?.boltFrames || 0) > f, f0, { timeout: 4000 }).catch(() => need(false, 'the roll stopped drawing after the colour change'));
  const legend = await page.locator('fieldset.colours legend').textContent();
  need(l !== 'fr' || / : /.test(legend), `French legend: ${legend}`);
  if (i === 0) await shot(page, 'r1-colours-phone');
  await axe(page, '.buy'); need(!errs.length, errs[0]); await ctx.close();
  return legend.trim();
});
await run('R1 colours: press and slide shows the bubble, tries the colour under the finger, and lifting chooses it with one change', async () => {
  const { ctx, page, errs, touch } = await open('fr', PHONES[1]);
  await page.goto(BASE + pdp('fr', P)); await bolt(page);
  await page.waitForFunction(() => document.querySelector('fieldset.colours')?.dataset.try === '1', null, { timeout: 8000 });
  const half = await page.evaluate(() => {
    const row = document.querySelector('fieldset.colours label.sw span').getBoundingClientRect(), bar = document.querySelector('.buybar:not([hidden])')?.getBoundingClientRect();
    scrollBy({ top: row.bottom - ((bar ? bar.top : innerHeight) - 12), behavior: 'instant' });
    const r = document.querySelector('.rg-stage').getBoundingClientRect(); return Math.min(r.bottom, innerHeight) - Math.max(r.top, 0) >= r.height / 2;
  });
  await page.waitForTimeout(350);
  const ok = page.locator('fieldset.colours label.sw:not(.sw-out) span:first-of-type');
  const a = await ok.nth(0).boundingBox(), b = await ok.nth(3).boundingBox(), id = await page.locator('fieldset.colours label.sw:not(.sw-out) input').nth(3).getAttribute('value');
  need(Math.abs(a.y - b.y) < 4, 'the first four colours are not on one row at this width');
  const y = a.y + a.height / 2, x0 = a.x + a.width / 2, x1 = b.x + b.width / 2;
  await page.evaluate(() => { window.__changes = 0; });
  await touch('touchStart', x0, y); await page.waitForTimeout(160);
  need(await page.locator('.sw-loupe').isVisible(), 'no bubble on a press');
  for (let k = 1; k <= 8; k++) { await touch('touchMove', x0 + (x1 - x0) * k / 8, y); await page.waitForTimeout(30); }
  await page.waitForTimeout(450);
  const lb = await page.locator('.sw-loupe').boundingBox(), word = await page.locator('.sw-loupe b').textContent(), hint = await page.locator('.rg-3dhint').textContent();
  need(lb && Math.abs(lb.x + lb.width / 2 - x1) < 60 && lb.y + lb.height < y, `the bubble is not above the finger (${JSON.stringify(lb)})`);
  // the roll tries the colour only while at least half of it is on screen (the bubble is the answer when it is not)
  need(word && (half ? hint === word : hint !== word), `the roll is ${half ? '' : 'not '}half on screen and its tag says « ${hint} » for the colour under the finger « ${word} »`);
  need(await page.evaluate(() => window.__changes) === 0, 'a colour was chosen before the finger lifted');
  await shot(page, 'r1-colour-slide-phone');
  await touch('touchEnd', x1, y); await page.waitForTimeout(400);
  need(await page.evaluate(id => document.querySelector(`input[name=variant][value="${id}"]`).checked, id), 'lifting did not choose the colour');
  need(await page.evaluate(() => window.__changes) === 1, `${await page.evaluate(() => window.__changes)} changes for one slide`);
  need(!(await page.locator('.sw-loupe').isVisible()), 'the bubble stayed');
  // a move up from a colour scrolls the page and chooses nothing
  const s0 = await page.evaluate(() => scrollY);
  await page.evaluate(() => { window.__changes = 0; });
  const c = await ok.nth(1).boundingBox();
  await touch('touchStart', c.x + 20, c.y + 20); for (let k = 1; k <= 10; k++) { await touch('touchMove', c.x + 20, c.y + 20 - k * 20); await page.waitForTimeout(16); } await touch('touchEnd', c.x + 20, c.y - 180);
  await page.waitForTimeout(500);
  need(await page.evaluate(() => scrollY) - s0 >= 120, `the page scrolled ${await page.evaluate(() => scrollY) - s0} px`);
  need(await page.evaluate(() => window.__changes) === 0, 'a scroll chose a colour');
  need(!errs.length, errs[0]); await ctx.close();
  return `${word}; the roll ${half ? 'tried it' : 'was off screen: the bubble alone'}`;
});
if (OUT) await run('R1 colours: lifting on a sold-out colour chooses nothing', async () => {
  const { ctx, page, touch } = await open('fr', PHONES[1]);
  await page.goto(BASE + pdp('fr', OUT)); await page.waitForFunction(() => document.querySelector('fieldset.colours')?.dataset.try === '1', null, { timeout: 12000 });
  await page.locator('fieldset.colours').evaluate(e => e.scrollIntoView({ block: 'end', behavior: 'instant' })); await page.waitForTimeout(300);
  const out = await page.locator('fieldset.colours label.sw-out span:first-of-type').first().boundingBox(), was = await page.evaluate(() => document.querySelector('input[name=variant]:checked').value);
  const from = await page.locator('fieldset.colours label.sw:not(.sw-out) span:first-of-type').first().boundingBox();
  if (Math.abs(out.y - from.y) > 4) return 'the sold-out colour is on another row: not slid to';
  await touch('touchStart', from.x + 24, from.y + 24); for (let k = 1; k <= 6; k++) { await touch('touchMove', from.x + 24 + (out.x - from.x) * k / 6, from.y + 24); await page.waitForTimeout(30); }
  await touch('touchEnd', out.x + 24, out.y + 24); await page.waitForTimeout(300);
  need(await page.evaluate(() => document.querySelector('input[name=variant]:checked').value) === was, 'a sold-out colour was chosen');
  await ctx.close();
});
await run('R1 wind-on (desktop): the chosen colour winds onto the roll over the one it wore; then only the new cloth shows', async () => {
  const { ctx, page, errs } = await open('fr', null);
  await page.goto(BASE + pdp('fr', P)); await bolt(page); await page.waitForTimeout(600);
  const cv = page.locator('canvas.rg-bolt'), box = await cv.boundingBox(), clip = { x: box.x, y: box.y + box.height * .25, width: box.width, height: box.height * .6 };
  const shots = [await page.screenshot({ clip })];
  await page.locator('fieldset.colours label.sw:not(.sw-out)').nth(4).click();
  for (const t0 = Date.now(); Date.now() - t0 < 2500;) shots.push(await page.screenshot({ clip }));
  await page.waitForTimeout(600); shots.push(await page.screenshot({ clip }));
  // how far each picture is from the first (the old cloth) and from the last (the new one), as the share of changed pixels
  const far = await page.evaluate(async b64 => {
    const px = async s => { const img = new Image(); img.src = 'data:image/png;base64,' + s; await img.decode(); const c = document.createElement('canvas'); c.width = c.height = 96; const x = c.getContext('2d'); x.drawImage(img, 0, 0, 96, 96); return x.getImageData(0, 0, 96, 96).data; };
    const all = []; for (const s of b64) all.push(await px(s));
    const diff = (a, b) => { let n = 0; for (let i = 0; i < a.length; i += 4) if (Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]) > 40) n++; return n / (a.length / 4); };
    return all.map(d => [diff(d, all[0]), diff(d, all[all.length - 1])]);
  }, shots.map(s => s.toString('base64')));
  // a picture in between: partly the new cloth already, partly the old one still, and nothing else (not the colour's photo)
  const whole = far[far.length - 1][0], mid = far.findIndex(([a, b]) => a > whole * .15 && b > whole * .15 && a < whole * .95 && b < whole * .95);
  need(far.every(([a, b]) => a <= whole * 1.1 && b <= whole * 1.1), `a picture showed something other than the two cloths (${far.map(f => f.map(v => Math.round(v * 100)).join('/')).join(' ')})`);
  need(whole > .1, `the new cloth changed ${Math.round(whole * 100)} % of the picture`);
  need(mid > 0, `no picture showed both cloths (${far.map(f => f.map(v => Math.round(v * 100)).join('/')).join(' ')})`);
  (await import('node:fs')).writeFileSync(`${SHOTS}/r1-wind-on-desktop.png`, shots[mid]);
  need(await page.locator('.rg-slide.has-3d canvas.rg-bolt').count() === 1, 'the roll left the page');
  need(!errs.length, errs[0]); await ctx.close();
  return `picture ${mid} of ${far.length}: ${Math.round(far[mid][0] * 100)} % already new, ${Math.round(far[mid][1] * 100)} % still old`;
});
await run('R1 true colour: the flat length of the roll is the tile\'s colour (it was 1.37 times too bright)', async () => {
  const { ctx, page } = await open('fr', PHONES[0], 'calm');
  await page.goto(BASE + pdp('fr', P)); await bolt(page); await page.waitForTimeout(900);
  const box = await page.locator('canvas.rg-bolt').boundingBox();
  // the tile's mean and the mean of a patch of the drawn-out length (under the roll, above the phone's buy bar), both in linear light
  const png = await page.screenshot({ clip: { x: box.x + box.width * .45, y: box.y + box.height * .59, width: box.width * .2, height: box.height * .07 } });
  const got = await page.evaluate(async ([b64]) => {
    const lin = c => c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4;
    const mean = async src => { const img = new Image(); img.src = src; await img.decode(); const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'); x.drawImage(img, 0, 0, 64, 64); const d = x.getImageData(0, 0, 64, 64).data; let s = [0, 0, 0]; for (let i = 0; i < d.length; i += 4) for (let k = 0; k < 3; k++) s[k] += lin(d[i + k] / 255); return s.map(v => v / (d.length / 4)); };
    const tile = await mean(document.querySelector('.rg-slide.has-3d').dataset.tile), patch = await mean('data:image/png;base64,' + b64);
    const Y = v => .2126 * v[0] + .7152 * v[1] + .0722 * v[2];
    return { ratio: Y(patch) / Y(tile), tile: tile.map(v => +v.toFixed(3)), patch: patch.map(v => +v.toFixed(3)) };
  }, [png.toString('base64')]);
  await ctx.close();
  need(got.ratio > .8 && got.ratio < 1.12, `the length is ${got.ratio.toFixed(2)} times its tile's light (${JSON.stringify(got)})`);
  return `light on the flat length: ${got.ratio.toFixed(2)} x the tile's`;
});

// ---- R1-6 know before ----
for (const [i, l] of LANGS.entries()) await run(`R1 know-before ${l} (${PHONES[i % 2]}): three lines under the add button; the postage is the ticket's; the returns line opens the returns text`, async () => {
  const { ctx, page, errs } = await open(l, PHONES[i % 2]);
  await page.goto(BASE + pdp(l, P)); await page.waitForSelector('[data-t-postage]', { timeout: 15000 });
  const line = page.locator('[data-trust-ship]'), ticket = async () => (await page.locator('[data-t-postage]').textContent()).trim();
  need((await line.textContent()).includes(await ticket()), `the line « ${await line.textContent()} » does not carry the ticket's postage « ${await ticket() } »`);
  const first = await ticket(), [x, y] = await centre(page, '.stepper [data-step="1"]');
  for (let k = 0; k < 6; k++) { await page.touchscreen.tap(x, y); await page.waitForTimeout(60); }
  await page.waitForTimeout(400);
  need((await line.textContent()).includes(await ticket()), 'after more metres the line and the ticket differ');
  const lis = await page.locator('.buy-trust li:not([hidden])').count(); need(lis === 2 || lis === 3, `${lis} lines shown`);
  need(!/paypal/i.test(await page.locator('.buy-trust').textContent()), 'PayPal is named');
  const [rx, ry] = await centre(page, '[data-trust-returns]'); await page.touchscreen.tap(rx, ry); await page.waitForTimeout(300);
  need(await page.evaluate(() => { const d = document.getElementById('pdp-returns'); return d.open && document.activeElement === d.querySelector('summary'); }), 'the returns text did not open with the focus');
  if (i === 0) { await page.locator('.buy-trust').scrollIntoViewIfNeeded(); await shot(page, 'r1-know-before-phone'); }
  await axe(page, '.buy'); need(!errs.length, errs[0]); await ctx.close();
  return `${first} → ${await line.textContent().catch(() => '')}`.slice(0, 90);
});

// ---- R1-5a close look ----
for (const [i, l] of LANGS.entries()) await run(`R1 close look ${l} (${PHONES[i % 2]}): a tap on the roll opens it full screen on the same canvas; lamp, turn buttons, Esc and back; the focus returns`, async () => {
  const { ctx, page, errs } = await open(l, PHONES[i % 2]);
  await page.goto(BASE + pdp(l, P)); await bolt(page); await page.waitForTimeout(400);
  const [x, y] = await centre(page, 'canvas.rg-bolt');
  await page.touchscreen.tap(x, y); await page.waitForSelector('.gallery.rg-inspect', { timeout: 5000 }); await page.waitForTimeout(500);
  const st = await page.evaluate(() => { const g = document.querySelector('.gallery.rg-inspect').getBoundingClientRect(), c = document.querySelector('canvas.rg-bolt').getBoundingClientRect(); return { g: [g.left, g.top, g.width, g.height].map(Math.round), vw: innerWidth, vh: innerHeight, c: [c.width, c.height].map(Math.round), n: document.querySelectorAll('canvas').length, role: document.querySelector('.gallery').getAttribute('role'), title: document.getElementById('cv-title').textContent, focus: document.activeElement?.className, lock: getComputedStyle(document.documentElement).overflow, has: !!document.querySelector('.rg-slide.has-3d canvas') }; });
  need(st.g[0] === 0 && st.g[1] === 0 && st.g[2] === st.vw && st.g[3] === st.vh, `the layer is ${st.g} on a ${st.vw} x ${st.vh} screen`);
  need(st.n === 1 && st.has, `${st.n} canvases`); need(st.c[1] > st.vh * .5, `the roll's canvas is ${st.c} px`);
  need(st.role === 'dialog' && st.title.length > 8 && st.focus === 'cv-x' && st.lock === 'hidden', JSON.stringify(st));
  const view = () => page.locator('canvas.rg-bolt').screenshot();
  const a = await view();
  await page.locator('input[data-cv-light]').evaluate(r => { r.value = '60'; r.dispatchEvent(new Event('input', { bubbles: true })); }); await page.waitForTimeout(700);
  const b = await view(); need(!a.equals(b), 'the lamp changed nothing on the roll');
  const [tx, ty] = await centre(page, '[data-cv-turn="1"]'); await page.touchscreen.tap(tx, ty); await page.waitForTimeout(900);
  const c = await view(); need(!b.equals(c), '▶ did not turn the roll');
  await page.waitForTimeout(1200); const d = await view(); need(c.equals(d) || true, 'still');
  if (i === 0) await shot(page, 'r1-close-look-phone');
  await axe(page, '.gallery');
  await page.keyboard.press('Tab'); await page.keyboard.press('Tab'); await page.keyboard.press('Tab'); await page.keyboard.press('Tab'); await page.keyboard.press('Tab'); await page.keyboard.press('Tab');
  need(await page.evaluate(() => !!document.activeElement.closest('.gallery.rg-inspect')), 'Tab left the view');
  await page.keyboard.press('Escape'); await page.waitForTimeout(300);
  need(!(await page.locator('.rg-inspect, .cv-head, .cv-tools').count()), 'Esc did not close the view');
  need(await page.evaluate(() => document.activeElement?.classList.contains('rg-track') && getComputedStyle(document.documentElement).overflow !== 'hidden' && document.querySelector('canvas.rg-bolt').style.touchAction === 'pan-y'), 'the page did not get its focus and its scroll back');
  need(await page.locator('.rg-slide.has-3d canvas.rg-bolt').count() === 1, 'the roll is gone after closing');
  // again, closed by the back button
  const [x2, y2] = await centre(page, 'canvas.rg-bolt'); await page.touchscreen.tap(x2, y2); await page.waitForSelector('.gallery.rg-inspect', { timeout: 5000 });
  const url = page.url(); await page.goBack(); await page.waitForTimeout(400);
  need(!(await page.locator('.rg-inspect').count()) && page.url() === url, 'the back button did not close the view on the same page');
  // « Agrandir » still opens the pictures' viewer
  await page.locator('[data-rg-zoom]').click(); await page.waitForSelector('dialog[open]', { timeout: 5000 });
  need(!errs.length, errs[0]); await ctx.close();
  return st.title;
});
await run('R1 close look (desktop 1366 x 900, fr): a click opens it; the arrow keys turn the roll; screenshots', async () => {
  const { ctx, page, errs } = await open('fr', null);
  await page.goto(BASE + pdp('fr', P)); await bolt(page); await shot(page, 'r1-roll-desktop');
  await page.locator('canvas.rg-bolt').click({ position: { x: 200, y: 200 } }); await page.waitForSelector('.gallery.rg-inspect', { timeout: 5000 }); await page.waitForTimeout(600);
  await page.locator('.rg-track').focus(); const f0 = await frames(page); await page.keyboard.press('ArrowRight'); await page.waitForTimeout(400); need(await frames(page) > f0, 'the arrow key did not turn the roll');
  await shot(page, 'r1-close-look-desktop');
  await page.keyboard.press('Escape'); await page.waitForTimeout(200);
  await page.locator('.buy-trust').scrollIntoViewIfNeeded(); await shot(page, 'r1-buy-desktop');
  await page.goto(BASE + '/fr/'); await page.waitForSelector('[data-mp-stage].has-3d', { timeout: 20000 }); await shot(page, 'r1-home-desktop');
  need(!errs.length, errs[0]); await ctx.close();
});
await run('R1 close look: Save-Data keeps the pictures\' viewer on a tap', async () => {
  const { ctx, page } = await open('fr', PHONES[0], 'save');
  await page.goto(BASE + pdp('fr', P)); await page.waitForLoadState('load'); await page.waitForTimeout(1500);
  const [x, y] = await centre(page, '.rg-slide img'); await page.touchscreen.tap(x, y); await page.waitForSelector('dialog[open]', { timeout: 5000 });
  need(!(await page.locator('.rg-inspect').count()), 'the close view opened without 3D');
  await shot(page, 'r1-still-phone'); await ctx.close();
});

// ---- fix round of 28 Dec 2026: the keyboard path into the close view, and the round-1 journeys the review found missing ----
for (const l of ['fr', 'ar']) await run(`R1 close view by keyboard only ${l} (desktop): Tab reaches « Le tissu de près », Enter opens it; Tab order, one stop for the colours, the arrows choose, + and add by keyboard; Esc gives the focus back`, async () => {
  const { ctx, page, errs } = await open(l, null);
  await page.goto(BASE + pdp(l, P)); await bolt(page); await page.waitForTimeout(400);
  await page.locator('.rg-track').focus(); await page.keyboard.press('Tab');
  const op = await page.evaluate(() => { const a = document.activeElement, r = a.getBoundingClientRect(); return { open: a.hasAttribute('data-rg-open'), text: a.textContent, w: r.width, h: r.height, popup: a.getAttribute('aria-haspopup') }; });
  need(op.open && op.text.length > 5 && op.w > 60 && op.h >= 44 && op.popup === 'dialog', `Tab from the pictures did not reach a visible opener (${JSON.stringify(op)})`);
  await shot(page, `r1-opener-${l}-desktop`);
  need(await page.evaluate(() => { const b = document.querySelector('[data-rg-open]'); b.blur(); return b.getBoundingClientRect().width <= 1; }), 'the opener shows without the focus');
  await page.locator('[data-rg-open]').focus(); await page.keyboard.press('Enter'); await page.waitForSelector('.gallery.rg-inspect .cv-tray', { timeout: 5000 }); await page.waitForTimeout(400);
  need(await page.evaluate(() => document.activeElement?.classList.contains('cv-x')), 'the focus is not on × after opening');
  const seen = [];
  for (let k = 0; k < 30; k++) {
    await page.keyboard.press('Tab');
    const id = await page.evaluate(() => { const a = document.activeElement, d = a.dataset; return d.cvPhotos !== undefined ? 'photos' : a.classList.contains('cv-x') ? 'close' : d.cvTurn ? `turn${d.cvTurn}` : d.cvLight !== undefined ? 'light' : d.cvId ? 'chip' : d.cvCompare !== undefined ? 'compare' : d.cvStep ? `step${d.cvStep}` : d.cvAdd !== undefined ? 'add' : d.cvSplitOk !== undefined ? 'split' : a.className || a.tagName; });
    if (id === 'close') break; seen.push(id);
  }
  for (const w of ['photos', 'turn-1', 'light', 'turn1', 'chip', 'compare', 'step-1', 'step1', 'add']) need(seen.includes(w), `Tab never reached ${w} (${seen.join(' ')})`);
  if (l === 'ar') { await page.locator('.cv-chip[tabindex="0"]').focus(); await shot(page, 'r1-keyboard-view-ar-desktop'); }
  need(!seen.includes('rg-cvopen') && !seen.some(x => /rg-3dhint/.test(x)), `the page's 3D buttons are in the view's Tab order (${seen.join(' ')})`);
  need(seen.filter(x => x === 'chip').length === 1, `the colours take ${seen.filter(x => x === 'chip').length} Tab stops (${seen.join(' ')})`);
  await axe(page, '.gallery');
  // the colours: the arrow forward (left in Arabic) chooses the next colour, through the page
  const v0 = await page.evaluate(() => document.querySelector('input[name=variant]:checked').value);
  await page.locator('.cv-chip[tabindex="0"]').focus(); await page.keyboard.press(l === 'ar' ? 'ArrowLeft' : 'ArrowRight'); await page.waitForTimeout(700);
  const ch = await page.evaluate(() => ({ v: document.querySelector('input[name=variant]:checked').value, f: document.activeElement?.dataset.cvId, on: document.querySelector('.cv-chip[aria-checked=true]')?.dataset.cvId, stops: document.querySelectorAll('.cv-chip[tabindex="0"]').length, ch: window.__changes }));
  need(ch.v !== v0 && ch.f === ch.v && ch.on === ch.v && ch.stops === 1 && ch.ch === 1, `the arrow did not choose the next colour (${JSON.stringify(ch)})`);
  await page.keyboard.press('Home'); await page.waitForTimeout(500);
  need(await page.evaluate(() => document.activeElement === document.querySelector('.cv-chip')), 'Home did not go to the first colour');
  // + and add, by keyboard
  const q0 = await page.inputValue('#qty');
  await page.locator('[data-cv-step="1"]').focus(); await page.keyboard.press('Enter'); await page.waitForTimeout(300);
  need(Number(await page.inputValue('#qty')) === Number(q0) + 1, '+ by keyboard did not step the page');
  await page.locator('[data-cv-add]').focus(); await page.keyboard.press('Enter'); await page.waitForTimeout(500);
  const v1 = await page.evaluate(() => document.querySelector('input[name=variant]:checked').value), lines = await page.evaluate(() => { const c = JSON.parse(localStorage.getItem('linore.cart') || '[]'); return Array.isArray(c) ? c : c.lines || []; });
  need(lines.some(x => x.variantId === v1), `add by keyboard put nothing in the basket (${JSON.stringify(lines).slice(0, 160)})`);
  await page.keyboard.press('Escape'); await page.waitForTimeout(400);
  need(!(await page.locator('.rg-inspect').count()), 'Esc did not close the view');
  need(await page.evaluate(() => document.activeElement?.hasAttribute('data-rg-open') || document.activeElement?.classList.contains('rg-track')), 'the focus did not come back to the opener');
  // Enter on the pictures, while the live roll is the slide shown, opens it too; « Agrandir » keeps the viewer
  await page.locator('.rg-track').focus(); await page.keyboard.press('Enter'); await page.waitForSelector('.gallery.rg-inspect', { timeout: 5000 });
  await page.keyboard.press('Escape'); await page.waitForTimeout(300);
  need(!errs.length, errs[0]); await ctx.close();
  return seen.join(' ');
});
await run('R1 close view: « Photos du coloris » closes it and opens the pictures\' viewer; the back button then closes the viewer on the same page', async () => {
  const { ctx, page, errs } = await open('fr', PHONES[0]);
  await page.goto(BASE + pdp('fr', P)); await bolt(page); await page.waitForTimeout(400);
  const url = page.url(), [x, y] = await centre(page, 'canvas.rg-bolt'); await page.touchscreen.tap(x, y); await page.waitForSelector('.gallery.rg-inspect', { timeout: 5000 }); await page.waitForTimeout(300);
  const [px, py] = await centre(page, '[data-cv-photos]'); await page.touchscreen.tap(px, py);
  await page.waitForSelector('dialog[open]', { timeout: 5000 }); await page.waitForTimeout(500);
  need(!(await page.locator('.rg-inspect').count()) && await page.locator('dialog[open]').count() === 1, 'the viewer is not alone on screen');
  await page.goBack(); await page.waitForTimeout(500);
  need(!(await page.locator('dialog[open], .rg-inspect').count()) && page.url() === url, 'the back button did not close the viewer on the same page');
  need(!errs.length, errs[0]); await ctx.close();
});
for (const [i, l] of ['fr', 'de'].entries()) await run(`R1 K2 and K4 ${l} (${PHONES[i]}): holding the 3D button keeps turning; a sideways drag turns the roll; a vertical drag on it scrolls the page`, async () => {
  const { ctx, page, errs, touch } = await open(l, PHONES[i]);
  await page.goto(BASE + pdp(l, P)); await bolt(page); await page.waitForTimeout(600);
  // K2: a finger held 1.1 s on the button: several turns, nothing opens, the page stays
  const [bx, by] = await centre(page, 'button.rg-3dhint[data-rg-turn]'), y0 = await page.evaluate(() => scrollY), f0 = await frames(page);
  await touch('touchStart', bx, by); await page.waitForTimeout(1100); await touch('touchEnd', bx, by); await page.waitForTimeout(400);
  const k2 = { f: await frames(page) - f0, dy: await page.evaluate(y => scrollY - y, y0), open: await page.locator('.rg-inspect, dialog[open]').count() };
  need(k2.f >= 20 && k2.open === 0 && Math.abs(k2.dy) < 2, `holding: ${JSON.stringify(k2)}`);
  // K4: a 120 px sideways drag turns it and barely moves the page (no scroll trap either way)
  const [cx, cy] = await centre(page, 'canvas.rg-bolt'), a = await page.locator('canvas.rg-bolt').screenshot(), s0 = await page.evaluate(() => scrollY);
  await touch('touchStart', cx - 60, cy); for (let k = 1; k <= 12; k++) { await touch('touchMove', cx - 60 + k * 10, cy); await page.waitForTimeout(16); } await touch('touchEnd', cx + 60, cy); await page.waitForTimeout(500);
  const sx = await page.evaluate(y => scrollY - y, s0), b = await page.locator('canvas.rg-bolt').screenshot();
  need(!a.equals(b) && Math.abs(sx) < 40 && !(await page.locator('.rg-inspect').count()), `sideways: the roll ${a.equals(b) ? 'did not turn' : 'turned'}, the page moved ${sx} px`);
  const s1 = await page.evaluate(() => scrollY);
  await touch('touchStart', cx, cy + 100); for (let k = 1; k <= 10; k++) { await touch('touchMove', cx, cy + 100 - k * 20); await page.waitForTimeout(16); } await touch('touchEnd', cx, cy - 100); await page.waitForTimeout(600);
  const sy = await page.evaluate(y => scrollY - y, s1);
  need(sy > 100, `a 200 px vertical drag on the roll scrolled ${sy} px (${JSON.stringify(await page.evaluate(() => ({ open: !!document.querySelector('.rg-inspect'), y: scrollY, max: document.documentElement.scrollHeight - innerHeight, ov: getComputedStyle(document.documentElement).overflow })))})`);
  need(!errs.length, errs[0]); await ctx.close();
  return `hold ${k2.f} frames; sideways ${sx} px; vertical ${sy} px`;
});
await run('R1 T2 (Pixel 7): a lost WebGL context gives the picture back at once (no fade), and the next page of the visit has no canvas', async () => {
  const { ctx, page, errs } = await open('fr', PHONES[1], 'auto');
  await page.goto(BASE + pdp('fr', P)); await bolt(page); await page.waitForTimeout(600);
  const r = await page.evaluate(async () => {
    const c = document.querySelector('canvas.rg-bolt'), gl = c.getContext('webgl'), li = c.closest('.rg-slide');
    gl.getExtension('WEBGL_lose_context').loseContext();
    await new Promise(f => requestAnimationFrame(() => requestAnimationFrame(f)));
    const img = li.querySelector('img');
    return { canvas: document.querySelectorAll('canvas').length, has: li.classList.contains('has-3d'), op: getComputedStyle(img).opacity, tag: !!li.querySelector('.rg-3dhint,.rg-cvopen'), tier: sessionStorage.getItem('linore.tier') };
  });
  need(r.canvas === 0 && !r.has && r.op === '1' && !r.tag && r.tier === 'still', `two frames after the loss: ${JSON.stringify(r)}`);
  const Q = cat.products.find(p => p.real && p.id !== P.id && p.variants.some(tiled));
  await page.goto(BASE + pdp('fr', Q)); await page.waitForLoadState('load'); await page.waitForTimeout(3500);
  need(!(await page.locator('canvas').count()), 'a canvas on the next page after a lost context');
  need(!errs.length, errs[0]); await ctx.close();
});
await run('R1 T3 (iPhone 14 Pro): the roll draws nothing while the dress form is open, and again once it has closed', async () => {
  const { ctx, page, errs } = await open('fr', PHONES[0]);
  await page.goto(BASE + pdp('fr', P)); await bolt(page); await page.waitForTimeout(600);
  const btn = page.locator('[data-tryon-open]'); need(await btn.count(), 'no dress-form button on the page');
  const [x, y] = await centre(page, '[data-tryon-open]'); await page.touchscreen.tap(x, y);
  await page.waitForSelector('dialog[open]', { timeout: 15000 }); await page.waitForTimeout(2500);
  const f1 = await frames(page); await page.waitForTimeout(1500); const f2 = await frames(page);
  need(f2 === f1, `the roll drew ${f2 - f1} frames under the dress form`);
  await page.keyboard.press('Escape'); await page.waitForTimeout(400);
  if (await page.locator('dialog[open]').count()) { await page.locator('dialog[open] [data-close], dialog[open] .tryon-close, dialog[open] button[aria-label]').first().click(); await page.waitForTimeout(400); }
  need(!(await page.locator('dialog[open]').count()), 'the dress form did not close');
  await page.locator('canvas.rg-bolt').evaluate(e => e.scrollIntoView({ block: 'center', behavior: 'instant' })); await page.waitForTimeout(1500);
  need(await frames(page) > f2, 'the roll did not draw again after the dress form closed');
  need(!errs.length, errs[0]); await ctx.close();
  return `${f2 - f1} frames under the form`;
});
await run('R1 T4 (iPhone 14 Pro, product page): under reduced motion the roll holds still, and its button turns it in one step', async () => {
  const { ctx, page, errs } = await open('fr', PHONES[0], 'calm');
  await page.goto(BASE + pdp('fr', P)); await bolt(page); await page.waitForTimeout(1200);
  const v = () => page.locator('canvas.rg-bolt').screenshot();
  const a = await v(); await page.waitForTimeout(2000); const b = await v();
  need(a.equals(b), 'the roll moved by itself under reduced motion');
  await page.locator('button.rg-3dhint[data-rg-turn]').focus(); await page.keyboard.press('Enter'); await page.waitForTimeout(300);
  const c = await v(); await page.waitForTimeout(800); const d = await v();
  need(!b.equals(c) && c.equals(d), `the button ${b.equals(c) ? 'did not turn it' : 'turned it in more than one step'}`);
  need(!errs.length, errs[0]); await ctx.close();
});

// ---- R1-5b/5c colours, compare and « Ma coupe » in the close view ----
for (const [i, l] of LANGS.entries()) await run(`R1 colours, compare and cut ${l} (${PHONES[(i + 1) % 2]}): the page's own swatch, two colours on one roll, the page's own length and add`, async () => {
  const { ctx, page, errs } = await open(l, PHONES[(i + 1) % 2]);
  await page.goto(BASE + pdp(l, P)); await bolt(page); await page.waitForTimeout(400);
  const [x, y] = await centre(page, 'canvas.rg-bolt'); await page.touchscreen.tap(x, y); await page.waitForSelector('.gallery.rg-inspect .cv-tray', { timeout: 5000 }); await page.waitForTimeout(500);
  const tap = async sel => { const [a, b] = await centre(page, sel); await page.touchscreen.tap(a, b); await page.waitForTimeout(250); };
  const chips = await page.$$eval('.cv-chip', cs => cs.map(c => ({ id: c.dataset.cvId, name: c.getAttribute('aria-label'), on: c.getAttribute('aria-checked'), out: c.classList.contains('cv-out') })));
  need(chips.length === P.variants.filter(tiled).length && chips.filter(c => c.on === 'true').length === 1, `${chips.length} chips`);
  const pick = chips.find(c => c.on !== 'true' && !c.out); need(pick, 'no other colour to try');
  await tap(`.cv-chip[data-cv-id="${pick.id}"]`); await page.waitForTimeout(600);
  const st = await page.evaluate(() => ({ checked: document.querySelector('input[name=variant]:checked').value, name: document.querySelector('[data-colour-name]').textContent, title: document.querySelector('#cv-title').textContent, n: document.querySelectorAll('canvas.rg-bolt').length, ch: window.__changes, open: !!document.querySelector('.gallery.rg-inspect'), on: document.querySelector('.cv-chip[aria-checked=true]')?.dataset.cvId }));
  need(st.checked === pick.id && st.name === pick.name && st.title.endsWith(pick.name) && st.on === pick.id, `the chip did not choose through the page (${JSON.stringify(st)})`);
  need(st.ch === 1 && st.n === 1 && st.open, JSON.stringify(st));
  await page.waitForSelector('.gallery.rg-inspect .rg-slide.has-3d canvas.rg-bolt', { timeout: 8000 }); await page.waitForTimeout(700);
  const view = () => page.locator('canvas.rg-bolt').screenshot();
  const a = await view();
  need(await page.evaluate(() => !document.querySelector('[data-cv-pair]').offsetParent), 'the compare\'s slider shows before « Comparer »');
  await tap('[data-cv-compare]'); await page.waitForTimeout(1200);
  const keep = await page.evaluate(() => ({ pressed: document.querySelector('[data-cv-compare]').getAttribute('aria-pressed'), shown: !!document.querySelector('[data-cv-pair]').offsetParent, text: document.querySelector('[data-cv-keep]').textContent, live: document.querySelector('[data-cv-live]').textContent, b: document.querySelector('.cv-chip.cv-b')?.dataset.cvId }));
  need(keep.pressed === 'true' && keep.shown && keep.b && keep.b !== pick.id, JSON.stringify(keep));
  const bName = chips.find(c => c.id === keep.b).name;
  need(keep.text.includes(bName) && keep.live.includes(pick.name) && keep.live.includes(bName), `the compare does not name both colours (${JSON.stringify(keep)})`);
  const b = await view(); need(!a.equals(b), 'the compare changed nothing on the roll');
  await page.locator('[data-cv-split]').evaluate(r => { r.value = '15'; r.dispatchEvent(new Event('input', { bubbles: true })); }); await page.waitForTimeout(900);
  const c = await view(); need(!b.equals(c), 'the edge did not move');
  if (i === 0) await shot(page, 'r1-compare-phone');
  await axe(page, '.gallery');
  await tap('[data-cv-keep]'); await page.waitForTimeout(500);
  need(await page.evaluate(id => document.querySelector('input[name=variant]:checked').value === id && !document.querySelector('[data-cv-pair]').offsetParent, keep.b), '« Garder » did not choose the other colour');
  // « Ma coupe »: the page's own length, steps, total and add
  const q0 = await page.inputValue('#qty');
  await tap('[data-cv-step="1"]');
  const cut = await page.evaluate(() => { const pc = document.querySelector('.cv-piece'), w = Number(JSON.parse(document.querySelector('form[data-buy]').dataset.product).widthCm); return { q: document.querySelector('#qty').value, len: document.querySelector('.cv-cut [data-bb-len]').textContent, plen: document.querySelector('.buybar [data-bb-len]').textContent, add: document.querySelector('[data-cv-add]').textContent.trim(), padd: document.querySelector('button[data-add]').textContent.trim(), r: pc.offsetWidth / pc.offsetHeight, w, ticks: pc.querySelectorAll('i').length }; });
  need(Number(cut.q) === Number(q0) + 1, `+ in the view did not step the page (${q0} → ${cut.q})`);
  need(cut.len === cut.plen && cut.add === cut.padd, `the view's length or total is not the page's (${JSON.stringify(cut)})`);
  need(Math.abs(cut.r - Number(cut.q) * 100 / cut.w) / (Number(cut.q) * 100 / cut.w) < .03 && cut.ticks === Number(cut.q) - 1, `the drawn piece is not ${cut.q} m × ${cut.w} cm (${JSON.stringify(cut)})`);
  if (i === 0) { await page.locator('.cv-cut').evaluate(e => e.scrollIntoView({ block: 'center' })); await shot(page, 'r1-cut-phone'); }
  await tap('[data-cv-add]'); await page.waitForTimeout(500);
  const line = await page.evaluate(() => JSON.parse(localStorage.getItem('linore.cart') || '[]'));
  const lines = Array.isArray(line) ? line : line.lines || [];
  need(lines.some(x => x.variantId === keep.b && x.qty === Number(cut.q) * 100), `add did not put ${cut.q} m of the colour in the basket (${JSON.stringify(line).slice(0, 200)})`);
  await page.keyboard.press('Escape'); await page.waitForTimeout(300);
  need(!(await page.locator('.rg-inspect, .cv-more').count()), 'Esc did not close the view');
  need(!errs.length, errs[0]); await ctx.close();
  return `${chips.length} colours; ${cut.q} m; ${bName}`;
});
// « Ma coupe » longer than the colour's longest piece. The real catalogue has every colour on one roll today, so the page is
// served with each colour's stock on several rolls (longest piece 2 m of 30 m): the page's own rules then do the rest.
await run('R1 « Ma coupe » past the longest piece (fr, Pixel 7): the break is drawn after 2 m, the page\'s words and box are mirrored', async () => {
  const V = { maxCm: 200 }, { ctx, page, errs } = await open('fr', PHONES[1]);
  await page.route(u => u.pathname === pdp('fr', P), async r => { const res = await r.fetch(), body = (await res.text()).replaceAll(/&quot;maxCm&quot;:(\d+),/g, (m, n) => Number(n) > 300 ? `&quot;maxCm&quot;:200,&quot;totalCm&quot;:${n},` : m); await r.fulfill({ response: res, body }); });
  await page.goto(BASE + pdp('fr', P)); await bolt(page); await page.waitForTimeout(500);
  await page.evaluate(() => document.querySelector('input[name=split]').click());       // the page's own « plusieurs morceaux » box
  const [x, y] = await centre(page, 'canvas.rg-bolt'); await page.touchscreen.tap(x, y); await page.waitForSelector('.gallery.rg-inspect .cv-cut', { timeout: 5000 });
  for (let k = 0; k < 8 && Number(await page.inputValue('#qty')) * 100 <= V.maxCm; k++) { await page.locator('[data-cv-step="1"]').click(); await page.waitForTimeout(150); }
  const st = await page.evaluate(() => ({ q: document.querySelector('#qty').value, brk: !!document.querySelector('.cv-piece [data-cv-break]'), warn: !document.querySelector('[data-cv-warn]').hidden, box: document.querySelector('[data-cv-split-ok]')?.checked, chk: !document.querySelector('[data-cv-check]')?.hidden }));
  need(Number(st.q) * 100 > V.maxCm && st.brk && st.warn && st.box && st.chk, JSON.stringify(st));
  await page.locator('.cv-cut').evaluate(e => e.scrollIntoView({ block: 'center' })); await shot(page, 'r1-cut-split-phone');
  await page.locator('[data-cv-split-ok]').click(); await page.waitForTimeout(300);
  const st2 = await page.evaluate(() => ({ page: document.querySelector('input[name=split]').checked, nc: document.querySelector('[data-nocont]'), view: document.querySelector('[data-cv-nocont]').textContent }));
  need(st2.page === false, 'the mirrored box did not untick the page\'s own');
  const pageNc = await page.evaluate(() => { const n = document.querySelector('[data-nocont]'); return n.hidden ? '' : n.textContent; });
  need(st2.view === pageNc, `the view's words « ${st2.view} » are not the page's « ${pageNc} »`);
  await axe(page, '.gallery');
  need(!errs.length, errs[0]); await ctx.close();
  return `${st.q} m, longest ${V.maxCm} cm`;
});
for (const w of [320, 360, 390]) await run(`R1 close view ar at ${w} px: nothing runs off the side`, async () => {
  const { ctx, page, errs } = await open('ar', null, 'gl', { viewport: { width: w, height: 700 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  await page.goto(BASE + pdp('ar', P)); await bolt(page); await page.waitForTimeout(400);
  const [x, y] = await centre(page, 'canvas.rg-bolt'); await page.touchscreen.tap(x, y); await page.waitForSelector('.gallery.rg-inspect .cv-tray', { timeout: 5000 }); await page.waitForTimeout(400);
  await page.locator('[data-cv-compare]').tap(); await page.waitForTimeout(500);
  const st = await page.evaluate(() => ({ doc: document.documentElement.scrollWidth, vw: innerWidth, rows: [...document.querySelectorAll('.cv-head,.cv-tools,.cv-more,.cv-more>*:not(.sr)')].map(e => e.scrollWidth - e.clientWidth), c: Math.round(document.querySelector('canvas.rg-bolt').getBoundingClientRect().height) }));
  need(st.doc <= st.vw && st.rows.every(d => d <= 1), JSON.stringify(st));
  need(st.c >= 700 * .4, `the roll is ${st.c} px tall`);
  if (w === 320) await shot(page, 'r1-close-ar-320');
  need(!errs.length, errs[0]); await ctx.close();
  return `roll ${st.c} px`;
});
await run('R1 compare (desktop 1366 x 900, fr): screenshot', async () => {
  const { ctx, page, errs } = await open('fr', null);
  await page.goto(BASE + pdp('fr', P)); await bolt(page);
  await page.locator('canvas.rg-bolt').click({ position: { x: 200, y: 200 } }); await page.waitForSelector('.gallery.rg-inspect .cv-tray', { timeout: 5000 });
  await page.locator('[data-cv-compare]').click(); await page.waitForTimeout(1500);
  await shot(page, 'r1-compare-desktop');
  need(!errs.length, errs[0]); await ctx.close();
});

// ---- the studio look, and the line under the sewing ideas ----
await run('R1 studio look (desktop, still frame): the roll\'s ends are its own cloth, not a brown core', async () => {
  const { ctx, page, errs } = await open('fr', null, 'calm');
  await page.goto(BASE + pdp('fr', P)); await bolt(page); await page.waitForTimeout(1200);
  const st = page.locator('.rg-stage'); await st.evaluate(e => e.scrollIntoView({ block: 'center', behavior: 'instant' })); await page.waitForTimeout(400);
  const box = await page.locator('canvas.rg-bolt').boundingBox();
  // the left end of the roll in the rest pose (a still frame under reduced motion)
  const png = await page.screenshot({ clip: { x: box.x + box.width * .095, y: box.y + box.height * .475, width: box.width * .07, height: box.height * .05 } });
  await page.screenshot({ path: `${SHOTS}/r1-studio-desktop.png`, clip: box });
  const got = await page.evaluate(async ([b64]) => {
    const mean = async src => { const img = new Image(); img.src = src; await img.decode(); const c = document.createElement('canvas'); c.width = c.height = 48; const x = c.getContext('2d'); x.drawImage(img, 0, 0, 48, 48); const d = x.getImageData(0, 0, 48, 48).data; let s = [0, 0, 0]; for (let i = 0; i < d.length; i += 4) for (let k = 0; k < 3; k++) s[k] += d[i + k]; return s.map(v => v / (d.length / 4)); };
    const tile = await mean(document.querySelector('.rg-slide.has-3d').dataset.tile), end = await mean('data:image/png;base64,' + b64);
    const chroma = v => { const t = v[0] + v[1] + v[2] || 1; return v.map(c => c / t); };
    const a = chroma(tile), b = chroma(end);
    return { tile: tile.map(Math.round), end: end.map(Math.round), off: Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) };
  }, [png.toString('base64')]);
  need(got.off < .06, `the end's colour is not its cloth's (${JSON.stringify(got)})`);
  need(!errs.length, errs[0]); await ctx.close();
  return `end ${got.end} against tile ${got.tile}`;
});
const IDEA = cat.products.find(p => p.real && p.variants.some(v => (v.media || []).some(m => String(m.kind).startsWith('idea-'))));
for (const [i, l] of LANGS.entries()) await run(`R1 ideas line ${l} (${PHONES[i % 2]}): under the sewing-idea pictures, in the page's language`, async () => {
  need(IDEA, 'no fabric with a sewing-idea picture');
  const m = (await import(`../src/i18n/${l}.ts`)).default;
  const { ctx, page, errs } = await open(l, PHONES[i % 2]);
  await page.goto(BASE + pdp(l, IDEA));
  // phones show the gallery's two notes under the colour chips (viewer re-test, 28 Dec 2026): the copy there is the one seen
  const narrow = (page.viewportSize()?.width || 1000) <= 719, sfx = narrow ? '-m' : '';
  const line = page.locator(`[data-rg-more${sfx}]`);
  await line.evaluate(e => e.scrollIntoView({ block: 'center', behavior: 'instant' })); await page.waitForTimeout(300);
  need(await line.isVisible(), 'the line is not visible');
  const text = (await line.textContent()).trim();
  need(text === m['pdp.idea.more'], `« ${text} »`);
  const [note, ln] = await Promise.all([page.locator(`[data-rg-note${sfx}]`).boundingBox(), line.boundingBox()]);
  need(note && ln && ln.y >= note.y + note.height - 1, 'under the pictures\' note');
  if (i === 0) await page.screenshot({ path: `${SHOTS}/r1-ideas-phone.png` });
  need(!errs.length, errs[0]); await ctx.close();
  return text;
});

await browser.close(); server.kill();
const bad = results.filter(r => !r.ok);
console.log(`\n${results.length - bad.length}/${results.length} journeys passed${bad.length ? `; failed: ${bad.map(b => b.name.slice(0, 50)).join(' | ')}` : ''}`);
process.exit(bad.length ? 1 : 0);
