// Customer-journey simulation at scale (Project Omega, merge stage): deterministic, seeded journeys of the six visitors of
// linore-private-media/omega/docs/OMEGA_CUSTOMER_PSYCHOLOGY.md section 7, plus a Journal reader, through a real Chrome against
// a built shop served locally by scripts/serve.ts (never the live site). Every journey checks what that visitor needs
// on the way (first screen, price per metre, model picture, the right length, the basket, the checkout) and records
// where it stopped. These are scripted robots, not people: the counts say the paths work, never how many people buy.
//   PW_MODULE=<playwright index.mjs> [DIST=dist] [SIM_N=240] [SIM_C=6] [SIM_SEED=20261204] [SIM_OUT=<json file>] node tests/omega-sim.mjs
// Merge stage of Project Omega, 4 Dec 2026.
import { spawn } from 'node:child_process';
import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { pathToFileURL } from 'node:url';
import { pinLang, fetchLang } from './lang-pin.mjs';

const pw = await import(process.env.PW_MODULE ? pathToFileURL(process.env.PW_MODULE).href : 'playwright');
// SIM_BASE=<live address> walks a few journeys on the deployed shop up to the filled checkout and never presses pay
// (a simulated order would reach the team's real order list and TV); keep SIM_N small there.
const DIST = process.env.DIST || 'dist', PORT = Number(process.env.SIM_PORT || 4361), BASE = process.env.SIM_BASE || `http://localhost:${PORT}`, LIVE = !!process.env.SIM_BASE;
const N = Number(process.env.SIM_N || 240), C = Number(process.env.SIM_C || 6), SEED = Number(process.env.SIM_SEED || 20261204), OUT = process.env.SIM_OUT || '';
const server = LIVE ? null : spawn(process.execPath, ['--no-warnings', 'scripts/serve.ts', String(PORT), DIST], { stdio: 'ignore' });
for (let i = 0; i < 80; i++) { try { if ((await fetch(`${BASE}/robots.txt`)).status < 500) break; } catch { /* not yet */ } await new Promise(r => setTimeout(r, 250)); }

// ---------- what the shop offers, read from the build ----------
const cat = await (await fetch(`${BASE}/data/catalog.json`)).json();
const LANGS = ['fr', 'en', 'es', 'de', 'it', 'ar'];
const SEG = { fr: ['tissu', 'tissus', 'panier', 'commande', 'blog'], en: ['fabric', 'fabrics', 'basket', 'checkout', 'blog'], es: ['tela', 'telas', 'cesta', 'pedido', 'blog'],
  de: ['stoff', 'stoffe', 'warenkorb', 'kasse', 'blog'], it: ['tessuto', 'tessuti', 'carrello', 'ordine', 'blog'], ar: ['fabric', 'fabrics', 'cart', 'checkout', 'blog'] };
const pdps = {}, articles = {};
for (const l of LANGS) {
  const listing = await (await fetchLang(`${BASE}/${l}/${SEG[l][1]}/`)).text();
  pdps[l] = [...new Set([...listing.matchAll(new RegExp(`href="(/${l}/${SEG[l][0]}/[^"/]+/)"`, 'g'))].map(m => m[1]))];
  const jr = await (await fetchLang(`${BASE}/${l}/${SEG[l][4]}/`)).text();
  articles[l] = [...new Set([...jr.matchAll(new RegExp(`href="(/${l}/${SEG[l][4]}/[^"/]+/)"`, 'g'))].map(m => m[1]))];
}
const variantsOf = url => { const [l, , slug] = url.split('/').filter(Boolean); const p = cat.products.find(x => cat.paths?.[`${l}:${x.id}`] === slug); return p?.variants?.map(v => v.id) || []; };

// ---------- deterministic choices ----------
let s = SEED >>> 0;
const rnd = () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const pick = a => a[Math.floor(rnd() * a.length)];
const langOf = () => { const r = rnd(); return r < 0.5 ? 'fr' : r < 0.65 ? 'en' : r < 0.75 ? 'es' : r < 0.85 ? 'de' : r < 0.93 ? 'it' : 'ar'; };
const PERSONAS = ['social-ad', 'motif-search', 'beginner', 'price-sensitive', 'eu-buyer', 'access', 'journal-reader'];
const POSTCODE = { FR: '75011', BE: '1000', LU: 'L-1111', DE: '10115', AT: '1010', NL: '1012 AB', IT: '00184', ES: '28001', PT: '1100-148', IE: 'D02 X285' };
const EU = { de: ['DE', 'LU'], it: ['IT'], es: ['ES'], fr: ['BE', 'LU'], en: ['NL', 'IE', 'PT', 'BE'], ar: ['BE', 'NL'] };
const plan = Array.from({ length: N }, (_, i) => {
  const persona = PERSONAS[i % PERSONAS.length], lang = persona === 'eu-buyer' ? pick(['de', 'it', 'es', 'en']) : langOf();
  return { id: i + 1, persona, lang, phone: persona === 'motif-search' ? rnd() < 0.3 : persona === 'eu-buyer' ? rnd() < 0.5 : rnd() < 0.85,
    pdp: pick(pdps[lang]), second: pick(pdps[lang]), article: pick(articles[lang] || articles.fr), garment: Math.floor(rnd() * 4), size: Math.floor(rnd() * 5),
    variant: rnd(), country: persona === 'eu-buyer' ? pick(EU[lang]) : 'FR', checkout: persona !== 'motif-search' || rnd() < 0.5 };
});

// ---------- the browser ----------
const browser = pinLang(await pw.chromium.launch({ channel: 'chrome' }));
const NO = { necessary: true, analytics: false, ads: false, at: new Date().toISOString() };
const FORBID = /Photo réelle du tissu|photo du rouleau|film protecteur|Real fabric photo|Image IA|AI image|KI-Bild|Imagen IA|Immagine IA|\{\{/i, BROKEN = /\bundefined\b|\bNaN\b|\b(?:at|co|pdp|nav|mp)\.[a-z]+[A-Z]\w*\b/;
// the gallery's button row where the hidden buy bar would sit (measured on a copy of the bar, so the page's own bar is untouched)
const rowInBarPlace = page => page.evaluate(() => {
  const bar = document.querySelector('[data-buybar]'), row = document.querySelector('[data-gallery] .rg-bar');
  if (!bar || !row || !bar.hidden) return false;
  const c = bar.cloneNode(true); c.hidden = false; c.removeAttribute('data-buybar'); c.style.visibility = 'hidden'; document.body.append(c);
  const b = c.getBoundingClientRect(), r = row.getBoundingClientRect(); c.remove();
  return r.height > 0 && r.top < b.bottom && r.bottom > b.top && r.top < innerHeight;
});
const inFirst = (page, sel) => page.evaluate(q => { for (const e of document.querySelectorAll(q)) { const r = e.getBoundingClientRect(); if (r.width > 4 && r.height > 4 && r.top < innerHeight && r.bottom > 0 && getComputedStyle(e).visibility !== 'hidden') return true; } return false; }, sel);
const overflow = page => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

async function journey(j) {
  const t0 = Date.now(), steps = [], errors = [], limited = [];
  const ctx = await browser.newContext(j.phone ? { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, locale: j.lang, reducedMotion: j.persona === 'access' ? 'reduce' : 'no-preference' }
    : { viewport: { width: 1366, height: 820 }, locale: j.lang, reducedMotion: j.persona === 'access' ? 'reduce' : 'no-preference' });
  if (j.persona !== 'beginner') await ctx.addInitScript(x => { try { localStorage.setItem('linore.consent', JSON.stringify(x)); } catch { /* none */ } }, NO);
  const page = await ctx.newPage();
  page.on('pageerror', e => errors.push(`pageerror ${String(e.message).slice(0, 120)}`));
  // every robot comes from 127.0.0.1, so the Worker's per-address limits answer 429 to some of them: counted apart, by address
  page.on('response', r => { if (r.status() === 429) limited.push(r.url().replace(BASE, '').split('?')[0]); });
  page.on('console', m => { if (m.type() === 'error' && !/cloudflareinsights|favicon|429/.test(m.text())) errors.push(`console ${m.text().slice(0, 120)}`); });
  page.on('requestfailed', r => { if (!/cloudflareinsights|\/api\/(visit|ev|beacon)/.test(r.url())) errors.push(`failed ${r.url().replace(BASE, '')}`); });
  const step = async (name, fn) => { const s0 = Date.now(); try { const note = await fn(); steps.push({ name, ok: true, ms: Date.now() - s0, note: note || '' }); return true; } catch (e) { steps.push({ name, ok: false, ms: Date.now() - s0, note: String(e.message || e).split('\n')[0].slice(0, 200) }); return false; } };
  const pageChecks = async where => {
    const ov = await overflow(page); if (ov > 1) throw new Error(`${where}: sideways scroll ${ov}px`);
    const text = await page.evaluate(() => document.body.innerText); const m = FORBID.exec(text) || BROKEN.exec(text); if (m) throw new Error(`${where}: forbidden or broken text "${m[0]}"`);
  };
  const consent = async () => { await page.locator('.consent [data-c=reject]').first().click({ timeout: 1200 }).catch(() => {}); };
  const buy = async () => {
    await page.waitForSelector('[data-buy][data-bound]', { timeout: 10000 });
    const g = page.locator('[data-buy] input[name=g]'), sz = page.locator('[data-buy] input[name=size]');
    if (await g.count()) { const i = j.garment % (await g.count()); await g.nth(i).check({ force: true }); }
    if (await sz.count() && await sz.first().isVisible().catch(() => false) || await sz.count()) { const i = j.size % (await sz.count()); await sz.nth(i).check({ force: true }).catch(() => {}); }
    await page.waitForTimeout(120);
    const qty = await page.inputValue('#qty').catch(() => '');
    const cm = Math.round(parseFloat(String(qty).replace(',', '.')) * 100);
    if (!(cm >= 50 && cm <= 4000)) throw new Error(`length field reads "${qty}"`);
    const before = Number(await page.locator('[data-cart-count]').first().textContent().catch(() => '0')) || 0;
    if (j.persona === 'access') { await page.locator('[data-buy] [data-add]').focus(); await page.keyboard.press('Enter'); } else await page.locator('[data-buy] [data-add]').click();
    await page.waitForFunction(b => Number(document.querySelector('[data-cart-count]')?.textContent || 0) > b, before, { timeout: 5000 });
    return `${qty} m`;
  };
  const toCheckout = async () => {
    await page.goto(`${BASE}/${j.lang}/${SEG[j.lang][2]}/`, { waitUntil: 'load' });
    await page.waitForSelector('[data-app-root] .line', { timeout: 8000 });
    const lines = await page.locator('[data-app-root] .line').count();
    await pageChecks('basket');
    await page.locator('[data-app-root] .sum a.btn-wide').first().click();
    await page.waitForSelector('[data-co] [data-pay]', { timeout: 8000 });
    return lines;
  };
  const order = async () => {
    for (const [k, v] of [['email', `sim${j.id}@example.com`], ['first', 'Camille'], ['last', `Sim${j.id}`], ['address', '12 rue de la Demo'], ['postcode', POSTCODE[j.country] || '75011'], ['city', 'Ville'], ['phone', '0612345678']]) await page.fill(`#${k}`, v);
    const has = await page.locator(`#country option[value=${j.country}]`).count();
    if (!has) throw new Error(`country ${j.country} not offered at checkout`);
    await page.selectOption('#country', j.country); await page.waitForTimeout(150);
    const total = (await page.locator('[data-pay]').textContent() || '').replace(/\s+/g, ' ').trim();
    if (LIVE) { await pageChecks('checkout'); return `${j.country}, ${total} (live: pay not pressed)`; }
    await page.locator('[data-pay]').click();
    const err = await page.waitForFunction(() => { const e = [...document.querySelectorAll('[data-co] .err, [data-form-err]')].map(x => x.textContent.trim()).filter(Boolean).join(' | '); return e || (/[A-Z]{2}-\d{2,}/.test(document.querySelector('[data-app-root] h2')?.textContent || '') ? 'ok' : ''); }, null, { timeout: 8000 }).then(h => h.jsonValue());
    if (err !== 'ok') throw new Error(`checkout refused: ${err.slice(0, 160)}`);
    await page.waitForFunction(() => /[A-Z]{2}-\d{2,}/.test(document.querySelector('[data-app-root] h2')?.textContent || ''), null, { timeout: 8000 });
    await pageChecks('confirmation');
    return `${j.country}, ${total}`;
  };
  let reached = 'start';
  try {
    if (j.persona === 'social-ad' || j.persona === 'eu-buyer' || j.persona === 'access') {
      const vs = variantsOf(j.pdp); const v = vs.length ? vs[Math.floor(j.variant * vs.length)] : '';
      if (!await step('land on the product page', async () => { await page.goto(`${BASE}${j.pdp}${v ? `?v=${v}` : ''}`, { waitUntil: 'load' }); await consent(); await pageChecks('product'); })) throw 0;
      reached = 'product';
      await step('first screen: name, price per metre, model picture, one add button', async () => {
        await page.waitForSelector('[data-buy][data-bound]', { timeout: 8000 }); await page.waitForTimeout(150); // the buy bar follows the button once the script is bound
        const miss = [];
        if (!await inFirst(page, 'h1')) miss.push('name');
        if (!await inFirst(page, '[data-ppm], .price, [data-price]')) miss.push('price');
        if (!await inFirst(page, '.rg-track > li:first-child img, [data-gallery] img')) miss.push('model picture');
        // the buy bar steps aside while it would cover the gallery's button row (owner's screen recording, 12 Dec 2026), as on
        // this 390 x 844 first screen, where the row ends 2 px inside the bar's place: the bar comes back with the first scroll
        if (!await inFirst(page, '[data-buy] [data-add], .buybar:not([hidden]) [data-buybar-add]') && !await rowInBarPlace(page)) miss.push('add button');
        const first = await page.evaluate(() => document.querySelector('.rg-track > li:first-child')?.dataset.kind || '');
        // final test (23 Dec 2026): the fabric's own picture (the 3D bolt) leads the gallery by the owner's choice of 3 Dec 2026, so
        // a leading fabric picture is no longer a fault here; the model pictures follow it
        if (miss.length) throw new Error(`not in the first screen: ${miss.join(', ')}`);
      });
      if (j.persona === 'access') await step('keyboard: skip link first, visible focus', async () => {
        await page.keyboard.press('Tab');
        const f = await page.evaluate(() => { const e = document.activeElement; const cs = getComputedStyle(e); return { skip: /skip|main/i.test(e.className + ' ' + (e.getAttribute('href') || '')), ring: cs.outlineStyle !== 'none' || cs.boxShadow !== 'none' }; });
        if (!f.skip) throw new Error('the first Tab does not reach the skip link'); if (!f.ring) throw new Error('no visible focus');
      });
      if (!await step('choose garment and size, add the length', buy)) throw 0;
      reached = 'added';
    } else if (j.persona === 'beginner') {
      if (!await step('land on the home page', async () => { await page.goto(`${BASE}/${j.lang}/`, { waitUntil: 'load' }); await pageChecks('home'); })) throw 0;
      await step('first screen: the model panel, no pop-up over it', async () => {
        if (!await inFirst(page, '[data-model-panel] img')) throw new Error('model panel not in the first screen');
        const over = await page.evaluate(() => { const img = document.querySelector('[data-model-panel] img'); if (!img) return 'none'; const r = img.getBoundingClientRect(); const e = document.elementFromPoint(r.left + r.width / 2, Math.min(r.top + r.height / 2, innerHeight - 2)); return e && !e.closest('[data-model-panel]') ? (e.className || e.tagName) : ''; });
        if (over) throw new Error(`something covers the model: ${over}`);
      });
      await consent();
      if (!await step('the panel button opens the product with a length', async () => { await page.locator('[data-mp-link]').first().click(); await page.waitForURL(new RegExp(`/${j.lang}/${SEG[j.lang][0]}/`), { timeout: 8000 }); await pageChecks('product'); })) throw 0;
      reached = 'product';
      if (!await step('choose garment and size, add the length', buy)) throw 0;
      reached = 'added';
    } else if (j.persona === 'motif-search' || j.persona === 'price-sensitive') {
      if (!await step('land on the listing', async () => { await page.goto(`${BASE}/${j.lang}/${SEG[j.lang][1]}/`, { waitUntil: 'load' }); await consent(); await pageChecks('listing');
        if (!await inFirst(page, 'h1')) throw new Error('no heading in the first screen');
        const prices = await page.locator('.results .card [data-ppm], .results .card .price').count(); if (!prices) throw new Error('no price on the cards'); return `${prices} prices`; })) throw 0;
      reached = 'listing';
      if (!await step('open a fabric from its card', async () => { await page.locator(`.results .card-body a[href="${j.pdp}"]`).first().click(); await page.waitForURL(`${BASE}${j.pdp}*`, { timeout: 8000 }); await pageChecks('product'); })) throw 0;
      reached = 'product';
      if (!await step('add the length', buy)) throw 0;
      reached = 'added';
      if (j.persona === 'price-sensitive' && j.second !== j.pdp) {
        await step('add a second fabric', async () => { await page.goto(`${BASE}${j.second}`, { waitUntil: 'load' }); return buy(); });
      }
    } else if (j.persona === 'journal-reader') {
      if (!await step('land on an article', async () => { await page.goto(`${BASE}${j.article}`, { waitUntil: 'load' }); await consent(); await pageChecks('article'); if (!await inFirst(page, 'h1')) throw new Error('no heading'); })) throw 0;
      reached = 'article';
      const boxes = await page.locator('[data-jbuy]').count();
      if (!boxes) { steps.push({ name: 'fabrics of the article', ok: true, ms: 0, note: 'this article sells nothing (index or care)' }); reached = 'article-no-box'; }
      else {
        if (!await step('add the article\'s fabric in one tap', async () => {
          const box = page.locator('[data-jbuy]').nth(j.garment % boxes);
          await box.scrollIntoViewIfNeeded();
          const sizes = box.locator('[data-jsize]'); if (await sizes.count()) { const el = sizes.first(); const tag = await el.evaluate(e => e.tagName); if (tag === 'SELECT' && await el.isVisible()) { const n = await el.locator('option').count(); await el.selectOption({ index: j.size % n }); } }
          const label = (await box.locator('[data-jadd]').textContent() || '').trim();
          await box.locator('[data-jadd]').click();
          await page.waitForFunction(() => Number(document.querySelector('[data-cart-count]')?.textContent || 0) > 0, null, { timeout: 5000 });
          return label;
        })) throw 0;
        reached = 'added';
      }
    }
    if (reached === 'added' && j.checkout) {
      if (!await step('basket, then checkout', async () => `${await toCheckout()} line(s)`)) throw 0;
      reached = 'checkout';
      if (!await step('simulated order placed', order)) throw 0;
      reached = 'order';
    }
  } catch (e) { if (e !== 0) steps.push({ name: 'journey', ok: false, ms: 0, note: String(e?.message || e).slice(0, 200) }); }
  await ctx.close().catch(() => {});
  const goal = j.persona === 'journal-reader' ? (reached === 'article-no-box' ? 'article-no-box' : 'order') : j.checkout ? 'order' : 'added';
  return { ...j, reached, completed: reached === goal || (goal === 'article-no-box'), ok: steps.every(x => x.ok) && !errors.length, errors: [...new Set(errors)].slice(0, 5), limited, steps, ms: Date.now() - t0 };
}

const results = []; let next = 0;
const t0 = Date.now();
await Promise.all(Array.from({ length: C }, async () => { while (next < plan.length) { const j = plan[next++]; const r = await journey(j); results.push(r); if (results.length % 20 === 0) console.log(`${results.length}/${plan.length} journeys run`); } }));
await browser.close(); server?.kill();

results.sort((a, b) => a.id - b.id);
const by = (k, list = results) => Object.entries(list.reduce((m, r) => { (m[r[k]] ||= []).push(r); return m; }, {}));
console.log(`\n${results.length} journeys in ${Math.round((Date.now() - t0) / 1000)} s (seed ${SEED}, ${C} at a time), ${results.filter(r => r.completed).length} completed their goal, ${results.filter(r => r.ok).length} with no failed check and no error`);
for (const [p, list] of by('persona')) console.log(`  ${p.padEnd(16)} ${String(list.length).padStart(4)} run  ${String(list.filter(r => r.completed).length).padStart(4)} completed  ${String(list.filter(r => r.ok).length).padStart(4)} clean  stops: ${by('reached', list).map(([k, v]) => `${k} ${v.length}`).join(', ')}`);
for (const [l, list] of by('lang')) console.log(`  lang ${l}  ${list.length} run, ${list.filter(r => r.completed).length} completed, ${list.filter(r => r.ok).length} clean`);
const fails = {};
for (const r of results) { for (const s2 of r.steps.filter(x => !x.ok)) { const k = `${r.persona} · ${s2.name}: ${s2.note.replace(/\d+/g, '#').slice(0, 140)}`; (fails[k] ||= []).push(r.id); } for (const e of r.errors) { const k = `${r.persona} · ${e.replace(/\d+/g, '#').slice(0, 140)}`; (fails[k] ||= []).push(r.id); } }
const top = Object.entries(fails).sort((a, b) => b[1].length - a[1].length);
if (top.length) { console.log('\nProblems (count, first journeys):'); for (const [k, ids] of top.slice(0, 25)) console.log(`  ${String(ids.length).padStart(4)}  ${k}  [${ids.slice(0, 5).join(', ')}]`); }
const lim = results.flatMap(r => r.limited); if (lim.length) console.log(`
429 answers (one shared local address for every robot): ${Object.entries(lim.reduce((m, u) => (m[u] = (m[u] || 0) + 1, m), {})).map(([u, n]) => `${u} ${n}`).join(', ')}`);
const stepMs = {}; for (const r of results) for (const x of r.steps) if (x.ok) (stepMs[x.name] ||= []).push(x.ms);
console.log('\nStep times (median / 95th percentile, ms, local machine with ' + C + ' browsers at once):');
for (const [k, v] of Object.entries(stepMs)) { v.sort((a, b) => a - b); console.log(`  ${k.padEnd(58)} ${String(v[Math.floor(v.length / 2)]).padStart(6)} / ${String(v[Math.floor(v.length * 0.95)]).padStart(6)}  (${v.length})`); }
if (OUT) { mkdirSync(dirname(OUT), { recursive: true }); writeFileSync(OUT, JSON.stringify({ seed: SEED, n: N, concurrency: C, at: new Date().toISOString(), results }, null, 1)); }
process.exit(results.every(r => r.completed) ? 0 : 1);
