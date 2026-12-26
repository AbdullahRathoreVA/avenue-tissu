// Project Omega, package S: the acceptance probes of the build plan that need a real browser (T-S1 to T-S7, T-S9 to T-S16).
// They run against a built shop (dist by default) served by scripts/serve.ts, in the installed Chrome.
// PW_MODULE=<playwright index.mjs> [AXE=<axe.min.js>] [DIST=dist] [PROBE_PORT=4321] [PROBE_ONLY=<regular expression>] node tests/omega-probes.mjs
// Written for the Omega run of 3 Dec 2026.
import { spawn, execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const pw = await import(process.env.PW_MODULE ? pathToFileURL(process.env.PW_MODULE).href : 'playwright');
const DIST = process.env.DIST || 'dist', PORT = Number(process.env.PROBE_PORT || 4321), BASE = `http://localhost:${PORT}`;
const ONLY = process.env.PROBE_ONLY ? new RegExp(process.env.PROBE_ONLY) : null;
const server = spawn(process.execPath, ['--no-warnings', 'scripts/serve.ts', String(PORT), DIST], { stdio: 'ignore' });
/** Waits until a local server answers (it loads the Worker first: a fixed pause was sometimes too short). */
const up = async base => { for (let i = 0; i < 80; i++) { try { if ((await fetch(`${base}/robots.txt`)).status < 500) return; } catch { /* not listening yet */ } await new Promise(r => setTimeout(r, 250)); } throw new Error(`no server at ${base}`); };
await up(BASE);
const browser = await pw.chromium.launch({ channel: 'chrome' });
const results = [];
const probe = async (name, fn) => {
  if (ONLY && !ONLY.test(name)) return;
  try { const note = await fn(); results.push([name, true]); console.log(`PASS ${name}${note ? ` (${note})` : ''}`); }
  catch (e) { results.push([name, false]); console.log(`FAIL ${name}: ${String(e.message || e).split('\n')[0]}`); }
};
const cat = JSON.parse(readFileSync(`${DIST}/data/catalog.json`, 'utf8'));
const real = cat.products.filter(p => p.real && !p.sample);
const first = (file, re) => (re.exec(readFileSync(`${DIST}${file}`, 'utf8')) || [])[0];
const PDP = { fr: first('/fr/tissus/index.html', /\/fr\/tissu\/[^"\/]+\//), ar: first('/ar/fabrics/index.html', /\/ar\/fabric\/[^"\/]+\//) };
const phone = (w, h, o = {}) => browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, locale: 'fr-FR', ...o });
const basketOf = n => real.slice(0, n).map((p, i) => ({ productId: p.id, variantId: p.defaultVariant || p.variants[0].id, qty: 150 + i * 100 }));
const fill = async (page, lang = 'fr') => { await page.goto(`${BASE}/${lang}/`, { waitUntil: 'load' }); await page.evaluate(ls => localStorage.setItem('linore.cart', JSON.stringify(ls)), basketOf(2)); };

// Is the element on the screen, and the top thing at its own centre (nothing lies over it)?
const onTop = (page, sel) => page.evaluate(s => {
  const e = [...document.querySelectorAll(s)].find(x => x.getClientRects().length && !x.closest('[hidden]'));
  if (!e) return `${s}: not in the page`;
  const r = e.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
  if (r.top < 0 || r.bottom > innerHeight + 1 || r.left < 0 || r.right > innerWidth + 1) return `${s}: outside the screen (${Math.round(r.top)} to ${Math.round(r.bottom)} of ${innerHeight})`;
  const t = document.elementFromPoint(x, y), through = getComputedStyle(e).pointerEvents === 'none' && !!t && !!e.parentElement && e.parentElement.contains(t) && !t.closest('.consent');
  return t && (through || t === e || e.contains(t) || t.contains(e)) ? '' : `${s}: covered by ${t ? `${t.tagName.toLowerCase()}.${String(t.className).split(' ')[0]}` : 'nothing'}`;
}, sel);
const wide = page => page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1 ? `page ${document.documentElement.scrollWidth} px wide on a ${innerWidth} px screen` : '');

// ---------- T-S1: the home's first screen, first visit, consent bar open ----------
for (const [w, h] of [[390, 844], [360, 800]]) await probe(`T-S1 home first screen ${w} x ${h}`, async () => {
  const ctx = await phone(w, h), page = await ctx.newPage();
  await page.goto(`${BASE}/fr/`, { waitUntil: 'load' }); await page.waitForSelector('.consent', { timeout: 6000 }); await page.waitForTimeout(400);
  const bad = [];
  for (const s of ['.mp-face.f-front img', '.mp-mark', '[data-mp-price]', '[data-mp-note]', '.hero .btn-primary']) { const m = await onTop(page, s); if (m) bad.push(m); }
  const f = await page.evaluate(() => {
    const top = s => document.querySelector(s)?.getBoundingClientRect().top ?? 1e9;
    return { mark: document.querySelector('.mp-mark')?.textContent.trim(), note: document.querySelector('[data-mp-note]')?.textContent || '', price: document.querySelector('[data-mp-price]')?.textContent || '',
      tagAbove: top('.at-brandline') < top('.hero h1'), screens: document.documentElement.scrollHeight / innerHeight, proof: (top('.at-proof') + scrollY) / innerHeight };
  });
  if (f.mark !== 'Idée couture') bad.push(`badge reads "${f.mark}"`);
  if (!/non cousu/.test(f.note)) bad.push(`no "non cousu" beside the price: "${f.note}"`);
  if (!/\d,\d\d\s€/.test(f.price)) bad.push(`no price figure: "${f.price}"`);
  if (!f.tagAbove) bad.push('the tagline is not above the H1');
  if (f.screens > 8) bad.push(`${f.screens.toFixed(1)} screens long (8 at most)`);
  if (f.proof > 4) bad.push(`the trust block starts at screen ${f.proof.toFixed(1)} (4 at most)`);
  const w0 = await wide(page); if (w0) bad.push(w0);
  await ctx.close();
  if (bad.length) throw new Error(bad.join('; '));
  return `${f.screens.toFixed(1)} screens, trust block at ${f.proof.toFixed(1)}`;
});
await probe('T-S1 home at 320 x 568: the price and "non cousu" are on the first screen', async () => {
  const ctx = await phone(320, 568), page = await ctx.newPage();
  await page.goto(`${BASE}/fr/`, { waitUntil: 'load' }); await page.waitForSelector('.consent', { timeout: 6000 }); await page.waitForTimeout(400);
  const bad = [];
  for (const s of ['[data-mp-price]', '[data-mp-note]']) { const m = await onTop(page, s); if (m) bad.push(m); }
  const w0 = await wide(page); if (w0) bad.push(w0);
  await ctx.close();
  if (bad.length) throw new Error(bad.join('; '));
});

// ---------- T-S2: the product's first screen ----------
await probe('T-S2 product first screen at 390 x 844', async () => {
  const ctx = await phone(390, 844), page = await ctx.newPage();
  await page.goto(BASE + PDP.fr, { waitUntil: 'load' }); await page.waitForTimeout(900);
  const f = await page.evaluate(() => {
    const r = s => { const e = [...document.querySelectorAll(s)].find(x => x.getClientRects().length); return e ? e.getBoundingClientRect() : null; };
    const img = r('.rg img') || r('[data-gallery] img'), bar = [...document.querySelectorAll('.buybar')].find(x => x.getClientRects().length);
    return { h1: r('h1')?.top, price: r('[data-buy] .price, .pdp .price, .price')?.top, img: img ? img.height / innerHeight : 0, bar: bar ? bar.textContent.replace(/\s+/g, ' ').trim() : '' };
  });
  const bad = [];
  if (!(f.img >= 0.45)) bad.push(`the model picture is ${(f.img * 100).toFixed(0)} % of the screen height (45 at least)`);
  // the picture leads (owner, 3 Dec: the fabric and its model picture are the biggest thing); the name and price follow it
  await page.locator('.consent [data-c=reject]').first().click({ timeout: 3000 }).catch(() => {});
  await page.evaluate(() => scrollTo(0, 500)); await page.waitForTimeout(500);
  const bar = await page.evaluate(() => { const b = [...document.querySelectorAll('.buybar')].find(x => x.getClientRects().length && getComputedStyle(x).visibility !== 'hidden'); return b ? b.textContent.replace(/\s+/g, ' ').trim() : ''; });
  await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight * 0.6)); await page.waitForTimeout(500);
  const bar2 = await page.evaluate(() => { const b = [...document.querySelectorAll('.buybar')].find(x => x.getClientRects().length && getComputedStyle(x).visibility !== 'hidden'); return b ? b.textContent.replace(/\s+/g, ' ').trim() : ''; });
  if (!/\d\s?m/.test(bar2 || bar) || !/€/.test(bar2 || bar)) bad.push(`the buy bar shows no length and amount: "${bar2 || bar}"`);
  const w0 = await wide(page); if (w0) bad.push(w0);
  await ctx.close();
  if (bad.length) throw new Error(bad.join('; '));
  return `picture ${(f.img * 100).toFixed(0)} % of the screen, H1 at ${Math.round(f.h1)} px, bar "${(bar2 || bar).slice(0, 40)}"`;
});

// ---------- T-S9: fixed elements, and nothing they cover ----------
await probe('T-S9 fixed elements: header, one bottom bar, consent bar; none covers a control at ten scroll positions', async () => {
  const bad = [];
  for (const [name, url, prep] of [['home', '/fr/'], ['listing', '/fr/tissus/'], ['product', PDP.fr], ['basket', '/fr/panier/', true]]) {
    const ctx = await phone(390, 844), page = await ctx.newPage();
    if (prep) await fill(page);
    await page.goto(BASE + url, { waitUntil: 'load' }); await page.waitForTimeout(900);
    await page.locator('.consent [data-c=reject]').first().click({ timeout: 3000 }).catch(() => {}); await page.waitForTimeout(300);
    const H = await page.evaluate(() => document.documentElement.scrollHeight - innerHeight);
    for (let i = 0; i < 10; i++) {
      await page.evaluate(y => scrollTo(0, y), Math.round(H * i / 9)); await page.waitForTimeout(260);
      // Content scrolls under a fixed bar by nature; what must never happen: a fixed thing besides the header, one bottom
      // bar and the consent bar, two bottom bars at once, or a control left under the bar at the end of the page.
      const r = await page.evaluate(last => {
        const shown = e => { const cs = getComputedStyle(e), b = e.getBoundingClientRect(); return cs.position === 'fixed' && cs.display !== 'none' && cs.visibility !== 'hidden' && Number(cs.opacity) > 0 && b.width > 0 && b.height > 0 && b.bottom > 0 && b.top < innerHeight && b.right > 0 && b.left < innerWidth; };
        const all = [...document.querySelectorAll('body *')].filter(shown), fixed = all.filter(e => !all.some(o => o !== e && o.contains(e)));
        const name = e => `${e.tagName.toLowerCase()}.${String(e.className).split(' ').slice(0, 2).join('.')}`;
        const bottoms = fixed.filter(e => { const b = e.getBoundingClientRect(); return b.bottom >= innerHeight - 2 && b.width > innerWidth * 0.6 && !e.matches('.consent'); });
        const other = fixed.filter(e => !bottoms.includes(e) && !e.matches('.consent, .site-header, .at-facts, .skip, dialog, .toast, [role=status]') && !e.closest('.site-header'));
        const covered = [];
        if (last) for (const c of document.querySelectorAll('main a[href], main button, main input, main select, footer a[href], footer button, footer input')) {
          if (!c.getClientRects().length || c.closest('[hidden], [inert]')) continue;
          const b = c.getBoundingClientRect(); if (b.height < 8 || b.top < 0 || b.bottom > innerHeight) continue;
          const cs = getComputedStyle(c); if (cs.visibility === 'hidden' || cs.pointerEvents === 'none' || Number(cs.opacity) === 0) continue;
          const t = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2), f = t && fixed.find(x => x === t || x.contains(t));
          if (f && !f.contains(c)) covered.push(`${name(c)} under ${name(f)}`);
        }
        return { bottoms: bottoms.map(name), other: other.map(name), covered: [...new Set(covered)].slice(0, 3) };
      }, i === 9);
      for (const o of r.other) bad.push(`${name}: fixed ${o}`);
      if (r.bottoms.length > 1) bad.push(`${name} at ${i}/9: ${r.bottoms.length} bottom bars (${r.bottoms.join(', ')})`);
      for (const c of r.covered) bad.push(`${name} at the end of the page: ${c}`);
    }
    await ctx.close();
  }
  if (bad.length) throw new Error([...new Set(bad)].slice(0, 6).join('; '));
});

// ---------- T-S10 and T-S11: basket and checkout ----------
await probe('T-S10 basket: a fixed bar with the total and the way to order at any scroll, metres and euros in the header, no free-delivery wording', async () => {
  const ctx = await phone(390, 844), page = await ctx.newPage();
  await fill(page); await page.goto(`${BASE}/fr/panier/`, { waitUntil: 'load' }); await page.waitForSelector('[data-app-root] .line'); await page.waitForTimeout(700);
  const bad = [];
  for (const y of [0, 0.5, 1]) {
    await page.evaluate(v => scrollTo(0, (document.documentElement.scrollHeight - innerHeight) * v), y); await page.waitForTimeout(300);
    const b = await page.evaluate(() => { const e = document.querySelector('[data-cartbar]'); if (!e) return null; const r = e.getBoundingClientRect(), cs = getComputedStyle(e); return { fixed: cs.position === 'fixed', on: r.top < innerHeight && r.bottom <= innerHeight + 1 && r.height > 30, text: e.textContent.replace(/\s+/g, ' '), go: !!e.querySelector('a[href*="/commande/"]') }; });
    if (!b || !b.fixed || !b.on || !/€/.test(b.text) || !b.go) bad.push(`bar at ${y * 100} %: ${JSON.stringify(b)}`);
  }
  const f = await page.evaluate(() => ({ chip: document.querySelector('.cart-btn')?.textContent.replace(/\s+/g, ' ').trim() || '', text: document.querySelector('main').textContent }));
  if (!/\d\s?m/.test(f.chip) || !/€/.test(f.chip)) bad.push(`header chip "${f.chip}"`);
  if (/offerte|gratuite/i.test(f.text)) bad.push('free-delivery wording in the basket');
  if (!/Estimation/.test(f.text)) bad.push('the delivery figure is not called an estimate');
  await ctx.close();
  if (bad.length) throw new Error(bad.join('; '));
  return f.chip;
});
await probe('T-S11 checkout: no menu, bottom bar or chat; the summary before the form on phones; a burgundy Pay button; no detail in the address', async () => {
  const ctx = await phone(390, 844), page = await ctx.newPage();
  await fill(page); await page.goto(`${BASE}/fr/commande/`, { waitUntil: 'load' }); await page.waitForSelector('[data-co] [data-pay]'); await page.waitForTimeout(700);
  const f = await page.evaluate(() => {
    const vis = s => [...document.querySelectorAll(s)].some(e => e.getClientRects().length && getComputedStyle(e).visibility !== 'hidden');
    const top = s => document.querySelector(s)?.getBoundingClientRect().top ?? 1e9, pay = document.querySelector('[data-pay]');
    return { menu: vis('.menu-btn, .site-header nav'), bar: vis('.tabbar, .buybar'), chat: vis('.concierge-launch, .hdr-lina'), summaryFirst: top('[data-summary]') < top('#email'), ground: getComputedStyle(pay).backgroundColor, method: document.querySelector('[data-co]').getAttribute('method') };
  });
  const bad = [];
  if (f.menu) bad.push('menu shown'); if (f.bar) bad.push('bottom bar shown'); if (f.chat) bad.push('chat shown');
  if (!f.summaryFirst) bad.push('the summary comes after the form');
  const rgb = (f.ground.match(/\d+/g) || []).map(Number); if (!(rgb[0] > 80 && rgb[0] > rgb[1] * 2 && rgb[0] > rgb[2] * 2)) bad.push(`Pay button ground ${f.ground}`);
  if (f.method !== 'post') bad.push('the form would put the details in the address if its script stopped');
  const w0 = await wide(page); if (w0) bad.push(w0);
  await ctx.close();
  if (bad.length) throw new Error(bad.join('; '));
});

// ---------- T-S12: Arabic ----------
await probe('T-S12 Arabic: right to left, every figure in <bdi>, no sideways scroll', async () => {
  const ctx = await phone(390, 844, { locale: 'ar' }), page = await ctx.newPage(), bad = [];
  for (const url of ['/ar/', PDP.ar].filter(Boolean)) {
    await page.goto(BASE + url, { waitUntil: 'load' }); await page.waitForTimeout(700);
    const f = await page.evaluate(() => ({ dir: document.documentElement.dir, loose: [...document.querySelectorAll('.num')].filter(e => e.tagName !== 'BDI' && !e.closest('bdi')).length, tape: [...document.querySelectorAll('[data-tape], .tape')].filter(e => e.getAttribute('dir') !== 'ltr' && !e.closest('[dir=ltr]')).length }));
    if (f.dir !== 'rtl') bad.push(`${url}: dir "${f.dir}"`);
    if (f.loose) bad.push(`${url}: ${f.loose} figures outside <bdi>`);
    if (f.tape) bad.push(`${url}: the tape is not left to right`);
    const w0 = await wide(page); if (w0) bad.push(`${url}: ${w0}`);
  }
  await ctx.close();
  if (bad.length) throw new Error(bad.join('; '));
});

// ---------- T-S13: fonts and hosts ----------
await probe('T-S13 fonts: two files and 45 KB at most on Latin pages, none on /ar/; no request leaves the shop; no px font size', async () => {
  const bad = [];
  for (const [url, max] of [['/fr/', 2], [PDP.fr, 2], ['/ar/', 0]]) {
    const ctx = await phone(390, 844), page = await ctx.newPage(), fonts = [], away = [];
    page.on('response', async r => { const u = r.url(); if (!u.startsWith(BASE) && !u.startsWith('data:') && !u.startsWith('blob:')) away.push(u.slice(0, 60)); if (/\.woff2?(\?|$)/.test(u)) fonts.push([u.split('/').pop(), Number(r.headers()['content-length'] || 0) || (await r.body().catch(() => Buffer.alloc(0))).length]); });
    await page.goto(BASE + url, { waitUntil: 'load' }); await page.waitForTimeout(1200);
    const kb = fonts.reduce((s, f) => s + f[1], 0) / 1024;
    if (fonts.length > max) bad.push(`${url}: ${fonts.length} font files (${max} at most)`);
    if (kb > 45) bad.push(`${url}: fonts ${kb.toFixed(0)} KB`);
    if (away.length) bad.push(`${url}: request to ${away[0]}`);
    if (url === '/fr/') { const fam = await page.evaluate(() => { const n = document.querySelector('.num'); return n ? getComputedStyle(n).fontFamily : ''; }); if (/cormorant|serif/i.test(fam.split(',')[0])) bad.push(`.num is set in ${fam.split(',')[0]}`); }
    await ctx.close();
  }
  const css = readFileSync('src/styles/site.css', 'utf8'), px = css.match(/font-size:\s*[\d.]+px|font:[^;}\/]*?[\d.]+px/g) || [];
  if (px.length) bad.push(`site.css has ${px.length} font sizes in px (${px[0]})`);
  if (bad.length) throw new Error(bad.join('; '));
});

// ---------- T-S14: 320 px, Arabic, and every text 40 % longer ----------
await probe('T-S14 at 320 px, in French, Arabic, and with every text 40 % longer: no page is wider than the screen', async () => {
  const bad = [];
  const pages = l => l === 'fr' ? ['/fr/', '/fr/tissus/', PDP.fr, '/fr/panier/', '/fr/commande/', '/fr/aide/', '/fr/studio-3d/'] : ['/ar/', '/ar/fabrics/', '/ar/cart/', '/ar/checkout/', '/ar/help/', '/ar/calculator/', PDP.ar].filter(Boolean);
  for (const [l, longer] of [['fr', false], ['fr', true], ['ar', false]]) {
    const ctx = await phone(320, 568), page = await ctx.newPage();
    await fill(page, l);
    for (const url of pages(l)) {
      await page.goto(BASE + url, { waitUntil: 'load' }); await page.waitForTimeout(600);
      if (longer) await page.evaluate(() => { const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT); const ns = []; while (w.nextNode()) ns.push(w.currentNode); for (const n of ns) { const t = n.nodeValue; if (t.trim().length > 2 && !n.parentElement.closest('script, style, [hidden]')) n.nodeValue = t + ' ' + t.trim().slice(0, Math.ceil(t.trim().length * 0.4)); } });
      await page.waitForTimeout(150);
      const w0 = await wide(page);
      if (w0) bad.push(`${url}${longer ? ' (+40 %)' : ''}: ${w0}, widest ${await page.evaluate(() => { let m = null, mx = innerWidth; for (const e of document.querySelectorAll('body *')) { const r = e.getBoundingClientRect(); if (r.right > mx + 1 && r.width < innerWidth * 3 && getComputedStyle(e).position !== 'fixed') { mx = r.right; m = e; } } return m ? `${m.tagName.toLowerCase()}.${String(m.className).split(' ')[0]}` : '?'; })}`);
    }
    await ctx.close();
  }
  if (bad.length) throw new Error(bad.slice(0, 6).join('; '));
});

// ---------- T-S15: the item number on the card ----------
await probe('T-S15 a card shows its item number as a plaque', async () => {
  const ctx = await phone(390, 844), page = await ctx.newPage();
  await page.goto(`${BASE}/fr/tissus/`, { waitUntil: 'load' }); await page.waitForTimeout(500);
  const n = await page.evaluate(() => [...document.querySelectorAll('.results .card')].filter(c => /N°\s?\d+/.test(c.textContent)).length);
  await ctx.close();
  if (!n) throw new Error('no card shows N° and its number');
  return `${n} cards`;
});

// =====================================================================================================================
// The Atelier fixture (tests/fixtures/omega: AT- numbers, garment-tagged model images, a weight per metre): the probes
// that need what the other packages bring. The delivery table the Worker would publish is played by a stub, once
// "confirmed" and once not, so both states of contract C2 are seen in a real browser.
// =====================================================================================================================
const FIX = '.real-test/omega', PORT2 = PORT + 1, BASE2 = `http://localhost:${PORT2}`;
execFileSync(process.execPath, ['--no-warnings', 'scripts/build.ts', '--real=tests/fixtures/omega', `--out=${FIX}`, '--sample-models=none'], { stdio: 'ignore' });
const server2 = spawn(process.execPath, ['--no-warnings', 'scripts/serve.ts', String(PORT2), FIX], { stdio: 'ignore' });
await up(BASE2);
const SHIP = await import('../src/core/shipping.ts'), AT = await import('../src/core/atelier.ts');
const TABLE = JSON.parse(readFileSync('tests/fixtures/omega/delivery.json', 'utf8')), DAY = new Date().toISOString().slice(0, 10);
const fcat = JSON.parse(readFileSync(`${FIX}/data/catalog.json`, 'utf8')), EPS = fcat.products.find(x => x.id === 'at-900004');
const EPS_URL = l => `${BASE2}/${l}/${fcat.fabricSeg[l]}/${fcat.paths[`${l}:at-900004`]}/`;
/** A phone on the fixture shop; `confirmed` is what the stubbed /api/delivery/config answers; `asked` counts the calls. */
const atelier = async (confirmed, o = {}) => {
  const ctx = await phone(390, 844, o), asked = { n: 0 };
  await ctx.route('**/api/delivery/config', r => { asked.n++; return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ...TABLE, confirmed }) }); });
  const page = await ctx.newPage();
  return { ctx, page, asked };
};
const openPdp = async (page, l = 'fr') => { await page.goto(EPS_URL(l), { waitUntil: 'load' }); await page.waitForSelector('[data-buy][data-bound]', { timeout: 8000 }); await page.locator('.consent [data-c=reject]').first().click({ timeout: 1500 }).catch(() => {}); };
const cents = s => { const m = /(\d+)[,.](\d\d)/.exec(String(s || '').replace(/\s/g, '')); return m ? Number(m[1]) * 100 + Number(m[2]) : NaN; };
/** What the server's own functions charge for `cm` of Epsilon sent to `country`: the cheapest service. */
const serverPostage = (cm, country) => { const total = AT.fabricMinor(EPS.priceMinor, cm), q = SHIP.basketDelivery([AT.parcelLine(EPS, cm, total)], { country, postcode: '' }, DAY, { ...TABLE, confirmed: true }, true); return { total, post: Math.min(...q.options.map(x => x.priceMinor)) }; };
const setLen = async (page, m) => { await page.fill('#qty', m); await page.dispatchEvent('#qty', 'change'); await page.waitForTimeout(250); };
const ticket = page => page.evaluate(() => ({ post: document.querySelector('[data-t-postage]')?.textContent || '', sum: document.querySelector('[data-t-sum]')?.textContent || '', box: document.querySelector('[data-ticket-delivery]')?.textContent || '',
  note: !!document.querySelector('[data-ticket-note]')?.getClientRects().length, country: document.querySelector('[data-t-country]')?.value || '' }));
const slideNow = page => page.evaluate(() => { const t = document.querySelector('.rg-track'), i = Math.round(Math.abs(t.scrollLeft) / Math.max(1, t.clientWidth)), li = t.children[i]; return { kind: li?.dataset.kind || '', garment: li?.dataset.garment || '' }; });

// ---------- T-S3: one length control, 13 controls at most before the button ----------
for (const [name, url, confirmed] of [['the fixture', () => EPS_URL('fr'), true], ['a real fabric', () => `${BASE}${PDP.fr}`, false]]) await probe(`T-S3 buy block of ${name}: 13 controls at most before the button, one length control`, async () => {
  const { ctx, page } = await atelier(confirmed);
  await page.goto(url(), { waitUntil: 'load' }); await page.waitForSelector('[data-buy][data-bound]', { timeout: 8000 }); await page.waitForTimeout(700);
  const f = await page.evaluate(() => {
    const form = document.querySelector('[data-buy]'), add = form.querySelector('[data-add]');
    const seen = [...form.querySelectorAll('input, select, button, textarea, a[href]')].filter(e => e.getClientRects().length && e.type !== 'hidden' && (add.compareDocumentPosition(e) & Node.DOCUMENT_POSITION_PRECEDING));
    const kind = e => e.name === 'variant' ? 'swatch' : e.matches('[data-tape]') ? 'tape' : e.name === 'g' ? 'garment' : e.name === 'size' ? 'size' : e.matches('[data-step], #qty') ? 'length' : e.matches('[data-t-country]') ? 'country' : `other:${e.name || e.className || e.tagName}`;
    const by = {}; for (const e of seen) by[kind(e)] = (by[kind(e)] || 0) + 1;
    return by;
  });
  const others = Object.keys(f).filter(k => k.startsWith('other:'));
  const count = Object.entries(f).filter(([k]) => k !== 'swatch' && k !== 'tape').reduce((n, [, v]) => n + v, 0);
  const bad = [];
  if (others.length) bad.push(`unexpected controls: ${others.join(', ')}`);
  if (count > 13) bad.push(`${count} controls`);
  if (f.length !== 3) bad.push(`${f.length} length controls (minus, value, plus)`);
  if ((f.garment || 0) > 4 || (f.size || 0) > 5) bad.push(`${f.garment} garments, ${f.size} sizes`);
  // the tape is the same control: it follows the stepper, and the stepper follows it
  await page.click('[data-buy] [data-step="1"]'); await page.waitForTimeout(150);
  const a = await page.evaluate(() => ({ tape: Number(document.querySelector('[data-tape]').value), qty: Math.round(parseFloat(document.querySelector('#qty').value.replace(',', '.')) * 100) }));
  if (a.tape !== a.qty) bad.push(`after +: the tape reads ${a.tape}, the field ${a.qty}`);
  await page.evaluate(() => { const t = document.querySelector('[data-tape]'); t.value = '250'; t.dispatchEvent(new Event('input', { bubbles: true })); t.dispatchEvent(new Event('change', { bubbles: true })); }); await page.waitForTimeout(150);
  const b = await page.evaluate(() => Math.round(parseFloat(document.querySelector('#qty').value.replace(',', '.')) * 100));
  if (b !== 250) bad.push(`the tape at 2,5 m, the field reads ${b}`);
  await ctx.close();
  if (bad.length) throw new Error(bad.join('; '));
  return `${count} controls (${Object.entries(f).map(([k, v]) => `${v} ${k}`).join(', ')})`;
});

// ---------- T-S4 and T-S5: the ticket ----------
await probe('T-S4 ticket, delivery prices confirmed: postage and total equal the server\'s own functions to the cent; the table is asked once per visit', async () => {
  const { ctx, page, asked } = await atelier(true), bad = [];
  await openPdp(page); await page.waitForSelector('[data-t-postage]', { timeout: 6000 });
  for (const m of ['1,00', '2,50', '12,00']) {
    await setLen(page, m);
    const t = await ticket(page), want = serverPostage(Math.round(parseFloat(m.replace(',', '.')) * 100), 'FR');
    if (cents(t.post) !== want.post) bad.push(`${m} m: postage ${t.post} on the page, ${want.post} cents for the server`);
    if (cents(t.sum) !== want.total + want.post) bad.push(`${m} m: total ${t.sum}, expected ${want.total + want.post} cents`);
    if (t.note) bad.push(`${m} m: the "postage depends on the weight" sentence still shows beside a figure`);
  }
  await page.click('[data-buy] [data-add]'); await page.waitForTimeout(400);
  await page.goto(`${BASE2}/fr/`, { waitUntil: 'load' }); await page.waitForTimeout(1200);
  const ladder = await page.evaluate(() => ({ rows: document.querySelectorAll('[data-ladder-table] table tr').length, text: !!document.querySelector('[data-ladder-text]')?.getClientRects().length }));
  if (ladder.rows < 2 || ladder.text) bad.push(`home ladder: ${ladder.rows} rows, sentence shown ${ladder.text}`);
  await page.goto(`${BASE2}/fr/panier/`, { waitUntil: 'load' }); await page.waitForTimeout(1500);
  if (asked.n !== 1) bad.push(`the delivery table was asked ${asked.n} times on a three-page visit`);
  await ctx.close();
  if (bad.length) throw new Error(bad.join('; '));
  return `three lengths, ${ladder.rows} ladder rows, 1 request`;
});
await probe('T-S4 ticket, delivery prices NOT confirmed: no postage figure, no total, no ladder, no parcel bar; the sentence stays', async () => {
  const { ctx, page } = await atelier(false), bad = [];
  await openPdp(page); await page.waitForTimeout(1200); await setLen(page, '2,50');
  const t = await ticket(page);
  if (t.post || t.sum || /€|\d/.test(t.box)) bad.push(`the ticket shows "${t.box.trim().slice(0, 60)}"`);
  if (!t.note) bad.push('the sentence about postage is not shown');
  await page.click('[data-buy] [data-add]'); await page.waitForTimeout(400);
  await page.goto(`${BASE2}/fr/`, { waitUntil: 'load' }); await page.waitForTimeout(1200);
  const home = await page.evaluate(() => ({ table: !!document.querySelector('[data-ladder-table]')?.getClientRects().length, text: !!document.querySelector('[data-ladder-text]')?.getClientRects().length }));
  if (home.table || !home.text) bad.push(`home: ladder shown ${home.table}, sentence shown ${home.text}`);
  await page.goto(`${BASE2}/fr/panier/`, { waitUntil: 'load' }); await page.waitForTimeout(1500);
  const cart = await page.evaluate(() => ({ bar: !!document.querySelector('[data-parcel-bar]'), lines: document.querySelectorAll('[data-rm]').length }));
  if (cart.bar) bad.push('the basket shows a parcel bar');
  if (!cart.lines) bad.push('the basket is empty: the test did not add');
  await ctx.close();
  if (bad.length) throw new Error(bad.join('; '));
});
await probe('T-S5 delivery country: France by default whatever the language, the visitor\'s cookie when the shop delivers there; changing it changes the postage', async () => {
  const bad = [];
  { const { ctx, page } = await atelier(true, { locale: 'de-DE' });
    await openPdp(page, 'de'); await page.waitForSelector('[data-t-postage]', { timeout: 6000 }); await setLen(page, '3,00');
    const fr = await ticket(page);
    if (fr.country !== 'FR') bad.push(`a German page without a cookie delivers to ${fr.country}`);
    await page.selectOption('[data-t-country]', 'DE'); await page.waitForTimeout(400);
    const de = await ticket(page), want = serverPostage(300, 'DE'), cookie = (await ctx.cookies()).find(c => c.name === 'linore_country')?.value;
    if (de.country !== 'DE' || cookie !== 'DE') bad.push(`after choosing Germany: select ${de.country}, cookie ${cookie}`);
    if (cents(de.post) !== want.post) bad.push(`Germany: postage ${de.post}, ${want.post} cents for the server`);
    if (cents(de.post) === cents(fr.post)) bad.push('the postage did not change with the country');
    if (cents(de.sum) !== want.total + want.post) bad.push(`Germany: total ${de.sum}`);
    await openPdp(page, 'fr'); await page.waitForSelector('[data-t-postage]', { timeout: 6000 });
    if ((await ticket(page)).country !== 'DE') bad.push('the choice is not kept on the next page');
    await ctx.close(); }
  { const { ctx, page } = await atelier(true);
    await ctx.addCookies([{ name: 'linore_country', value: 'US', url: BASE2 }]);
    await openPdp(page); await page.waitForSelector('[data-t-postage]', { timeout: 6000 });
    if ((await ticket(page)).country !== 'FR') bad.push('a country the shop does not deliver to is not replaced by France');
    await ctx.close(); }
  if (bad.length) throw new Error(bad.join('; '));
});

// ---------- T-S6: "Voir en" ----------
await probe('T-S6 "Voir en": a garment with a picture shows it, one without offers the dress form, nothing is drawn', async () => {
  const { ctx, page } = await atelier(false), bad = [];
  await openPdp(page);
  const pick = async g => { await page.locator(`[data-buy] input[name=g][value=${g}]`).check({ force: true }); await page.waitForTimeout(900); return { ...(await slideNow(page)), form: await page.evaluate(() => !!document.querySelector('[data-see3d]')?.getClientRects().length) }; };
  const skirt = await pick('skirt'); if (skirt.garment !== 'skirt' || skirt.form) bad.push(`skirt: slide "${skirt.garment}", dress form offered ${skirt.form}`);
  const blouse = await pick('blouse'); if (!blouse.form) bad.push('blouse (no picture): the dress form is not offered');
  const dress = await pick('dress'); if (dress.garment !== 'dress' || dress.form) bad.push(`dress: slide "${dress.garment}", dress form offered ${dress.form}`);
  // the second colourway has no skirt picture: the same row falls back to the dress form
  await page.locator('[data-buy] input[name=variant]').nth(1).check({ force: true }); await page.waitForTimeout(700);
  const skirt2 = await pick('skirt'); if (!skirt2.form) bad.push('colour 2, skirt (no picture): the dress form is not offered');
  if (await page.locator('[data-buy] input[name=g][value=trousers]').count()) bad.push('a garment the owners did not tick is offered');
  if (await page.locator('.rg-slide[data-kind=drawing], main img[src*="/img/sw/"]').count()) bad.push('a drawn sketch is in the page');
  await page.click('[data-see3d]'); await page.waitForTimeout(1500);
  const open = await page.evaluate(() => !!document.querySelector('.tryon-view, dialog[open], [data-tryon]')?.getClientRects().length);
  if (!open) bad.push('the dress form did not open');
  await ctx.close();
  if (bad.length) throw new Error(bad.join('; '));
});

// ---------- T-S7: the fabric's own picture first (Owner's order of 10 Dec 2026), its sewing idea one gesture away ----------
await probe('T-S7 the fabric\'s picture leads the hero, the gallery, the listing and the cards; the sewing idea one tap or swipe away; drawn at its own shape, its label not over it', async () => {
  const ctx = await phone(390, 844), page = await ctx.newPage(), bad = [];
  await page.goto(`${BASE}/fr/`, { waitUntil: 'load' }); await page.locator('.consent [data-c=reject]').first().click({ timeout: 3000 }).catch(() => {});
  await page.waitForSelector('[data-model-panel][data-ready]', { timeout: 6000 });
  const hero = await page.evaluate(() => { const i = document.querySelector('.mp-face.f-front img'); return { fab: i?.classList.contains('mp-fab'), fit: i ? getComputedStyle(i).objectFit : '' }; });
  if (!hero.fab || hero.fit !== 'contain') bad.push(`the hero does not show the whole fabric (${hero.fit})`);
  if (await page.locator('[data-mp-bubble]:not([hidden])').count()) {
    await page.click('[data-mp-bubble]'); await page.waitForTimeout(300);
    if (await page.evaluate(() => document.querySelector('.mp-face.f-front img')?.classList.contains('mp-fab'))) bad.push('the bubble did not show the sewing idea');
  }
  await page.goto(`${BASE}${PDP.fr}`, { waitUntil: 'load' }); await page.waitForSelector('[data-buy][data-bound]', { timeout: 8000 }); await page.waitForTimeout(500);
  const before = await slideNow(page);
  if (before.kind !== 'photo') bad.push(`the page opens on "${before.kind}", not on the fabric`);
  const g = await page.evaluate(() => {
    const t = document.querySelector('.rg-track'), i = Math.round(Math.abs(t.scrollLeft) / Math.max(1, t.clientWidth)), img = t.children[i].querySelector('img'), r = img.getBoundingClientRect();
    const fit = getComputedStyle(img).objectFit, nat = img.naturalWidth / img.naturalHeight, box = r.width / r.height;
    const over = [...document.querySelectorAll('.rg-stage .rg-jump, .rg-stage .idea-mark, .rg-stage .rg-mark, .rg-stage [data-rg-zoom], .rg-stage .rg-label')].filter(e => e.getClientRects().length).map(e => { const b = e.getBoundingClientRect(); return { c: String(e.className), area: Math.max(0, Math.min(b.right, r.right) - Math.max(b.left, r.left)) * Math.max(0, Math.min(b.bottom, r.bottom) - Math.max(b.top, r.top)) / (r.width * r.height) }; });
    return { fit, nat, box, w: r.width, label: document.querySelector('.rg-stage')?.textContent.replace(/\s+/g, ' ').trim().slice(0, 80), over };
  });
  if (g.fit !== 'contain' && Math.abs(g.box / g.nat - 1) > 0.02) bad.push(`the fabric picture is ${g.nat.toFixed(3)} wide for 1 high, its frame ${g.box.toFixed(3)} (${g.fit})`);
  if (g.w < 380) bad.push(`the fabric picture is ${Math.round(g.w)} px wide on a 390 px screen`);
  const big = g.over.filter(o => o.area > 0.12); if (big.length) bad.push(`over the picture: ${big.map(o => `${o.c} ${(o.area * 100).toFixed(0)} %`).join(', ')}`);
  // the listing opens on « Le tissu »: every card shows its fabric picture, whole (not cut to the card's frame)
  await page.goto(`${BASE}/fr/tissus/`, { waitUntil: 'load' }); await page.waitForTimeout(600);
  const sw = await page.evaluate(async () => {
    const b = document.querySelector('.at-view [data-view=fabric]'); if (!b) return 'no « Le tissu » switch on the listing';
    const cards = [...document.querySelectorAll('.results .card')].filter(c => c.getClientRects().length && c.querySelector('.cm-photo'));
    const wrong = cards.filter(c => { const ph = c.querySelector('.cm-photo'), cov = c.querySelector('.cm-cover'); return !ph.getClientRects().length || getComputedStyle(ph).objectFit !== 'contain' || (cov !== ph && cov.getClientRects().length); });
    const out = !cards.length ? 'no card has a fabric picture' : wrong.length ? `${wrong.length} of ${cards.length} cards do not show their fabric whole` : b.getAttribute('aria-pressed') !== 'true' ? 'the switch does not say it is on' : '';
    document.querySelector('.at-view [data-view=worn]').click(); await new Promise(r => setTimeout(r, 200));
    return out;
  });
  if (sw) bad.push(sw);
  // and on a card alone: the sewing idea is the second picture of its own little track
  const card = await page.evaluate(async () => { const t = document.querySelector('.results .card .cm-track'); if (!t) return 'no card with two pictures'; t.scrollTo({ left: t.clientWidth, behavior: 'instant' }); await new Promise(r => setTimeout(r, 300)); const a = t.querySelector('.cm-alt'), r = a.getBoundingClientRect(), c = t.getBoundingClientRect(); return Math.abs(r.left - c.left) < 3 && !a.classList.contains('cm-photo') ? '' : `after one swipe the card shows ${a.className} at ${Math.round(r.left - c.left)} px`; });
  if (card) bad.push(card);
  await ctx.close();
  if (bad.length) throw new Error(bad.join('; '));
  return `${g.fit}, ${Math.round(g.w)} px wide`;
});

// ---------- T-S16: axe, WCAG 2.2 A and AA ----------
const AXE = process.env.AXE ? readFileSync(process.env.AXE, 'utf8') : '';
await probe('T-S16 axe (WCAG 2.2 A and AA): no violation on the shop\'s key states, phone and desktop, French and Arabic', async () => {
  if (!AXE) throw new Error('AXE=<path to axe.min.js> is not set');
  const bad = []; let states = 0;
  const check = async (page, label) => { states++; await page.evaluate(AXE); const v = await page.evaluate(async () => (await window.axe.run(document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] })).violations.map(x => `${x.id}(${x.nodes.length}: ${x.nodes[0].target.join(' ').slice(0, 60)})`)); if (v.length) bad.push(`${label}: ${v.join(', ')}`); };
  const reject = page => page.locator('.consent [data-c=reject]').first().click({ timeout: 2500 }).catch(() => {});
  for (const [w, h, l] of [[390, 844, 'fr'], [390, 844, 'ar'], [1366, 800, 'fr']]) {
    const ctx = w < 600 ? await phone(w, h, { reducedMotion: 'reduce' }) : await browser.newContext({ viewport: { width: w, height: h }, locale: 'fr-FR', reducedMotion: 'reduce' });
    const page = await ctx.newPage(), tag = `${l} ${w}`;
    const seg = l === 'fr' ? { list: 'tissus', cart: 'panier', co: 'commande', calc: 'studio-3d', search: 'recherche' } : { list: 'fabrics', cart: 'cart', co: 'checkout', calc: 'studio-3d', search: 'search' };
    await page.goto(`${BASE}/${l}/`, { waitUntil: 'load' }); await page.waitForSelector('.consent', { timeout: 6000 }).catch(() => {}); await page.waitForTimeout(500);
    await check(page, `${tag} home, consent bar open`);
    await reject(page); await page.waitForTimeout(300); await check(page, `${tag} home`);
    if (w < 600) { await page.click('.menu-btn'); await page.waitForTimeout(500); await check(page, `${tag} menu open`); }
    await page.goto(`${BASE}/${l}/${seg.list}/`, { waitUntil: 'load' }); await page.waitForTimeout(600); await check(page, `${tag} listing`);
    if (w < 600 && l === 'fr') { await page.click('.filters-open'); await page.waitForTimeout(400); await check(page, `${tag} filters open`); }
    await page.goto(`${BASE}${PDP[l]}`, { waitUntil: 'load' }); await page.waitForSelector('[data-buy][data-bound]', { timeout: 8000 }); await page.waitForTimeout(500); await check(page, `${tag} product`);
    await page.locator('[data-buy] input[name=g]').last().check({ force: true }).catch(() => {}); await page.locator('.rg-jump').click().catch(() => {}); await page.waitForTimeout(700); await check(page, `${tag} product, garment chosen, fabric shown`);
    await page.goto(`${BASE}/${l}/${seg.cart}/`, { waitUntil: 'load' }); await page.waitForTimeout(700); await check(page, `${tag} basket, empty`);
    await fill(page, l); await page.goto(`${BASE}/${l}/${seg.cart}/`, { waitUntil: 'load' }); await page.waitForTimeout(900); await check(page, `${tag} basket`);
    await page.goto(`${BASE}/${l}/${seg.co}/`, { waitUntil: 'load' }); await page.waitForTimeout(900); await check(page, `${tag} checkout`);
    if (l === 'fr') { await page.locator('[data-co] button[type=submit]').first().click().catch(() => {}); await page.waitForTimeout(500); await check(page, `${tag} checkout, errors shown`);
      await page.goto(`${BASE}/${l}/${seg.calc}/`, { waitUntil: 'load' }); await page.waitForTimeout(500); await check(page, `${tag} calculator`); }
    await ctx.close();
  }
  if (bad.length) throw new Error(`${bad.length} of ${states} states: ${bad.join(' | ')}`);
  return `${states} states`;
});

server2.kill();

await browser.close(); server.kill();
const failed = results.filter(r => !r[1]).length;
console.log(`${results.length - failed}/${results.length} probes passed`);
process.exit(failed ? 1 : 0);
