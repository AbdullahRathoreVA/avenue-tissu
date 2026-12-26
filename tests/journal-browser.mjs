// Browser checks of the Journal (package B): real Chrome, phone and desktop, French and Arabic.
//   node scripts/build-journal.ts --out=.real-test/jprev [--real=<dir>]      (first: the pages to look at)
//   (after the merge: node scripts/build.ts --out=<folder>, then --dir=<folder>; the Journal's pages are found by their stylesheet)
//   PW_MODULE=<playwright index.mjs> AXE=<axe.min.js> node tests/journal-browser.mjs [--dir=.real-test/jprev] [--shots=<folder>] [--quick] [--only=<text>] [--langs=fr,ar]
// Checks (T-B7, T-B8 of the Omega build plan, plus what only a render shows):
//   - no page error, no console error, no failed request, no request outside the shop's own host;
//   - an article asks for nothing a shop page does not ask for, except its stylesheet and its pictures;
//   - the first screen of an article weighs 250 KB at most on a cold visit (text counted gzipped, pictures as they are;
//     lazy pictures Chrome fetches ahead are counted apart); --weights lists the requests;
//   - axe (WCAG 2.2 A and AA): 0 violations inside <main> on the index and an article, in French and in Arabic;
//   - no sideways scroll at 320 px, nor with every text of the article 40 % longer;
//   - the lead picture is in the first screen on a phone, loaded, and is the page's high-priority image;
//   - every figure is isolated for right-to-left text; screenshots for a person to look at.
import { createServer } from 'node:http';
import { readFileSync, readdirSync, existsSync, statSync, mkdirSync } from 'node:fs';
import { join, extname } from 'node:path';
import { gzipSync } from 'node:zlib';
import { pathToFileURL } from 'node:url';

const arg = (k, d) => process.argv.find(a => a.startsWith(`--${k}=`))?.slice(k.length + 3) || d;
const QUICK = process.argv.includes('--quick');
// --only=<text> keeps the pages whose address contains the text (a look at one article while writing it); --langs=fr,de picks the languages
const ONLY = arg('only', ''), LANGS = arg('langs', 'fr,ar').split(',');
const DIR = arg('dir', '.real-test/jprev'), SHOTS = arg('shots', process.env.JOURNAL_SHOTS || '');
const PW = process.env.PW_MODULE || 'D:/projects/gridline-sports/node_modules/playwright/index.mjs';
const AXE = process.env.AXE || 'D:/projects/gridline-sports/node_modules/axe-core/axe.min.js';
const { chromium } = await import(pathToFileURL(PW).href);
// The pages to check: the list the preview harness writes, or, in a folder built by the storefront itself (after the merge),
// every page that links the Journal's stylesheet.
const walk = (d, at = '') => readdirSync(join(d, at), { withFileTypes: true }).flatMap(f => f.isDirectory() ? walk(d, `${at}/${f.name}`) : f.name === 'index.html' ? [`${at}/`] : []);
const preview = existsSync(join(DIR, 'data/journal-preview.json')) ? JSON.parse(readFileSync(join(DIR, 'data/journal-preview.json'), 'utf8'))
  : { pages: ['fr', 'en', 'es', 'de', 'it', 'ar'].filter(l => existsSync(join(DIR, l))).flatMap(l => walk(DIR, `/${l}`).filter(p => readFileSync(join(DIR, p, 'index.html'), 'utf8').includes('/css/journal.css')).map(path => ({ lang: l, path }))) };
if (!preview.pages.length) { console.error(`no Journal in ${DIR}: build the shop there, or run scripts/build-journal.ts --out=${DIR}`); process.exit(2); }

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.png': 'image/png', '.woff2': 'font/woff2', '.xml': 'application/xml', '.webmanifest': 'application/manifest+json', '.txt': 'text/plain; charset=utf-8' };
// the shop's own security policy, as its _headers file sends it (so a page that breaks it shows a console error here too)
const csp = /^\/\*\n(?:.*\n)*?\s+Content-Security-Policy: (.+)$/m.exec(existsSync(join(DIR, '_headers')) ? readFileSync(join(DIR, '_headers'), 'utf8') : '')?.[1];
const server = createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  if (url.pathname === '/__axe.js') { res.writeHead(200, { 'content-type': MIME['.js'] }); res.end(readFileSync(AXE)); return; }
  let f = join(DIR, decodeURIComponent(url.pathname));
  if (existsSync(f) && statSync(f).isDirectory()) f = join(f, 'index.html');
  if (!existsSync(f)) { res.writeHead(url.pathname.startsWith('/api/') ? 503 : 404, { 'content-type': 'text/plain' }); res.end('not here'); return; }
  res.writeHead(200, { 'content-type': MIME[extname(f)] || 'application/octet-stream', ...(csp && f.endsWith('.html') ? { 'content-security-policy': csp } : {}) });
  res.end(readFileSync(f));
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const ORIGIN = `http://127.0.0.1:${server.address().port}`;

const fails = [], notes = [];
const check = (ok, what) => { if (!ok) fails.push(what); console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`); };
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const PHONE = { width: 390, height: 844 }, DESKTOP = { width: 1280, height: 900 };

/** Opens a page as a first-time visitor and records what it asked for. The shop's API has no server here: those calls are let go. */
async function open(path, viewport, { quiet = true } = {}) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: viewport.width < 500 ? 2 : 1, isMobile: viewport.width < 500, hasTouch: viewport.width < 500, locale: path.startsWith('/ar/') ? 'ar' : 'fr-FR' });
  const page = await ctx.newPage(), log = { errors: [], requests: [], outside: [], failed: [], bytes: 0, sizes: [] };
  await page.route('**/*', route => { const u = new URL(route.request().url()); if (u.origin !== ORIGIN) { log.outside.push(u.host); return process.argv.includes('--fonts') && /fonts.bunny.net$/.test(u.host) ? route.continue() : route.abort(); } return route.continue(); });
  page.on('pageerror', e => log.errors.push(`pageerror: ${e.message}`));
  page.on('console', m => { if (m.type() === 'error' && !/\/api\/|Failed to load resource|ERR_FAILED|fonts\.bunny/.test(m.text())) log.errors.push(`console: ${m.text()}`); });
  page.on('response', async r => {
    const u = new URL(r.url());
    if (u.origin !== ORIGIN) return;
    if (u.pathname.startsWith('/api/')) return;
    if (u.pathname === '/__axe.js') return;
    log.requests.push(u.pathname);
    if (r.status() >= 400) { log.failed.push(`${r.status()} ${u.pathname}`); return; }
    try { const b = await r.body(), type = r.headers()['content-type'] || ''; const n = /text|javascript|json|svg|xml/.test(type) ? gzipSync(b).length : b.length; log.bytes += n; log.sizes.push([n, new URL(r.url()).pathname]); } catch { /* a navigation ended the request */ }
  });
  await page.goto(ORIGIN + path, { waitUntil: 'networkidle' });
  if (quiet) await page.addStyleTag({ content: '.j-test-hide{display:none!important}' });
  return { page, ctx, log };
}
/** Hides what the shop lays over a first visit (consent bar, seasonal sheet, chat button), so a screenshot shows the Journal. */
const hideOverlays = page => page.evaluate(() => { for (const el of document.querySelectorAll('body *')) { const s = getComputedStyle(el); if ((s.position === 'fixed') && !el.closest('header')) el.classList.add('j-test-hide'); } });
// a walk down the page first, so lazy pictures and the shop's reveal-on-scroll have happened; one image pixel per CSS pixel,
// because a full-page capture taller than 16 384 device pixels repeats itself
const shot = async (page, name) => {
  if (!SHOTS) return;
  mkdirSync(SHOTS, { recursive: true });
  await page.evaluate(async () => { for (let y = 0; y < document.documentElement.scrollHeight; y += 500) { scrollTo(0, y); await new Promise(r => setTimeout(r, 60)); } scrollTo(0, 0); await new Promise(r => setTimeout(r, 200)); });
  // the shop's headings and cards rise in with a scroll-driven animation: in a full-page capture they would be drawn part-way in
  const still = await page.addStyleTag({ content: 'main *{animation:none!important}' });
  await page.screenshot({ path: join(SHOTS, `${name}.png`), fullPage: true, scale: 'css' });
  await still.evaluate(el => el.remove());
};
const axe = async (page, label) => {
  await page.addScriptTag({ url: `${ORIGIN}/__axe.js` });
  const r = await page.evaluate(async () => await window.axe.run(document.querySelector('main'), { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] } }));
  check(r.violations.length === 0, `${label}: axe, 0 violations in <main>${r.violations.length ? ` (${r.violations.map(v => `${v.id}: ${v.nodes.length} · ${v.nodes[0].html.slice(0, 120)}`).join(' | ')})` : ''}`);
};
const noSideScroll = async (page, label) => {
  const o = await page.evaluate(() => { const w = document.documentElement.clientWidth, wide = [...document.querySelectorAll('main *')].filter(el => { const r = el.getBoundingClientRect(); return r.width > 0 && (r.right > w + 1 || r.left < -1); }).slice(0, 3).map(el => `${el.tagName.toLowerCase()}.${el.className}`.slice(0, 60)); return { sw: document.documentElement.scrollWidth, w, wide }; });
  check(o.sw <= o.w + 1, `${label}: no sideways scroll (${o.sw} for ${o.w})${o.wide.length ? ` · wider than the screen: ${o.wide.join(', ')}` : ''}`);
};
const pathOf = (lang, pred) => preview.pages.find(p => p.lang === lang && pred(p))?.path;
const isIndex = p => p.path.split('/').filter(Boolean).length === 2;
const articles = lang => preview.pages.filter(p => p.lang === lang && !isIndex(p));

// what the shop's own pages ask for (home, a listing, the help page), to compare with an article: taken in each language
// that is checked, because the shop loads one dictionary script per language
const shopRequests = new Set();
const SHOP = { fr: ['tissus', 'aide'], en: ['fabrics', 'help'], es: ['telas', 'ayuda'], de: ['stoffe', 'hilfe'], it: ['tessuti', 'aiuto'], ar: ['fabrics', 'help'] };
for (const p of LANGS.flatMap(l => [`/${l}/`, ...(SHOP[l] || []).map(s => `/${l}/${s}/`)])) { const base = await open(p, PHONE); for (const r of base.log.requests) shopRequests.add(r); await base.ctx.close(); }

for (const lang of LANGS) {
  const index = pathOf(lang, isIndex), list = articles(lang);
  // every page gets the full pass (phone, 320 px, longer text, desktop, axe); --quick keeps it to the index and the first article
  for (const [path, kind] of [[index, 'index'], ...list.map((p, i) => [p.path, i === 0 || !QUICK ? 'article' : 'more'])].filter(([p]) => !ONLY || p.includes(ONLY))) {
    const name = `${lang}-${kind === 'index' ? 'index' : path.split('/').filter(Boolean).pop()}`;
    const { page, ctx, log } = await open(path, PHONE);
    check(log.errors.length === 0, `${name}: no page or console error${log.errors.length ? ` (${log.errors.slice(0, 2).join(' | ')})` : ''}`);
    check(log.failed.length === 0, `${name}: no failed request${log.failed.length ? ` (${log.failed.slice(0, 3).join(', ')})` : ''}`);
    const extra = log.requests.filter(r => !shopRequests.has(r) && !r.startsWith('/media/') && r !== '/css/journal.css' && !/^\/js\/[\w-]+\/client\/journal\.js$/.test(r) && r !== path);
    check(extra.length === 0, `${name}: asks for nothing new but its stylesheet, its buy-box script and pictures${extra.length ? ` (${extra.join(', ')})` : ''}`);
    const outside = log.outside.filter(h => !/fonts\.bunny\.net/.test(h));
    check(outside.length === 0, `${name}: no request outside the shop${outside.length ? ` (${[...new Set(outside)].join(', ')})` : ''}`);
    if (log.outside.some(h => /fonts\.bunny/.test(h))) notes.push('the shop still asks fonts.bunny.net for its fonts (package S replaces this); the Journal adds no font request');
    if (process.argv.includes('--weights')) console.log(log.sizes.sort((x, y) => y[0] - x[0]).slice(0, 40).map(([n, u]) => `       ${(n / 1024).toFixed(1)} KB ${u}`).join(' | '));
    // The weight of the first screen: the page, its styles, scripts and data, and every picture the page asks for outright.
    // Chrome also fetches lazy pictures that sit within about 1 250 px of the screen: they are named apart, since whether one
    // falls inside that distance depends on the phone, not on the page.
    if (kind !== 'index') {
      // (a picture the page also shows outright, like the lead picture repeated lower down, stays in the first screen's count)
      const lazy = new Set(await page.evaluate(() => { const at = i => new URL(i.currentSrc || i.src, location.href).pathname, eager = new Set([...document.querySelectorAll('img:not([loading="lazy"])')].map(at)); return [...document.querySelectorAll('img[loading="lazy"]')].map(at).filter(u => !eager.has(u)); }));
      const ahead = log.sizes.filter(([, u]) => lazy.has(u)).reduce((n, [b]) => n + b, 0), first = log.bytes - ahead;
      check(first <= 250 * 1024, `${name}: the first screen weighs ${(first / 1024).toFixed(0)} KB on a cold phone visit (250 at most), ${(log.bytes / 1024).toFixed(0)} KB with the lazy pictures Chrome fetched ahead`);
    }
    const dir = await page.evaluate(() => getComputedStyle(document.documentElement).direction);
    check(dir === (lang === 'ar' ? 'rtl' : 'ltr'), `${name}: reads ${dir}`);
    if (kind !== 'more') await axe(page, name);
    await noSideScroll(page, `${name} at 390 px`);
    if (kind !== 'index') {
      const lead = await page.evaluate(() => { const i = document.querySelector('.j-lead img'); if (!i) return null; const r = i.getBoundingClientRect(); return { top: r.top + scrollY, h: r.height, ok: i.complete && i.naturalWidth > 0, prio: i.getAttribute('fetchpriority'), high: document.querySelectorAll('main img[fetchpriority="high"]').length, lazyAbove: [...document.querySelectorAll('main img[loading="lazy"]')].filter(x => x.getBoundingClientRect().top + scrollY < innerHeight * .6).length }; });
      if (lead) {
        check(lead.ok && lead.prio === 'high' && lead.high === 1, `${name}: the lead picture is loaded and is the only high-priority image`);
        check(lead.top < 844, `${name}: the lead picture starts in the first phone screen (${Math.round(lead.top)} px)`);
      }
      const nums = await page.evaluate(() => ({ all: document.querySelectorAll('main .num').length, bare: [...document.querySelectorAll('main .num')].filter(n => !n.closest('bdi')).length, raw: (document.querySelector('.j-body')?.textContent.match(/\{[a-z]+(:[\w.-]+)*\}/g) || []).length }));
      check(nums.bare === 0 && nums.raw === 0, `${name}: ${nums.all} figures, each isolated for right-to-left text, no placeholder left`);
      // the fabrics of the article: a colourway and a size change the pictures, the length and the amount; one tap adds that length
      const buy = await page.evaluate(async () => {
        const box = document.querySelector('.j-buy'); if (!box) return null;
        localStorage.removeItem('linore.cart');
        const chips = [...box.querySelectorAll('input[name="v"]:not(:disabled)')], other = chips.find(c => !c.checked), model = box.querySelector('[data-jimg="model"]'), before = model?.getAttribute('src');
        if (other) { other.checked = true; other.dispatchEvent(new Event('change', { bubbles: true })); }
        const sel = box.querySelector('select[name="size"]'); if (sel) { sel.value = 'L'; sel.dispatchEvent(new Event('change', { bubbles: true })); }
        const cm = Number(sel ? sel.selectedOptions[0].dataset.cm : box.querySelector('[data-jcm]').value), btn = box.querySelector('[data-jadd]');
        btn.click(); await new Promise(r => setTimeout(r, 300));
        const cart = JSON.parse(localStorage.getItem('linore.cart') || '[]'); localStorage.removeItem('linore.cart');
        return { swapped: !other || (model && model.getAttribute('src') !== before), label: btn.textContent, cm, line: cart[0], vid: (other || chips[0])?.value, h: btn.getBoundingClientRect().height };
      });
      if (buy) check(buy.swapped && buy.line && buy.line.qty === buy.cm && buy.line.variantId === buy.vid && buy.h >= 44, `${name}: one tap adds the chosen colourway's length to the basket (${buy.line ? buy.line.qty : 'nothing'} cm, “${(buy.label || '').trim()}”)`);
      else check(false, `${name}: the fabrics of the article are on the page`);
      const small = await page.evaluate(() => [...document.querySelectorAll('.j-body a, .j-toc a, .j-fig a, .j-cw, .j-calc a, .j-buy a, .j-jump a')].filter(a => { const r = a.getBoundingClientRect(); return r.width > 0 && r.height < 24 && getComputedStyle(a).display !== 'inline'; }).length);
      check(small === 0, `${name}: no block link under 24 px high`);
    }
    if (kind !== 'more') { await hideOverlays(page); await shot(page, `${name}-390`); }
    await ctx.close();
    if (kind === 'more') continue;

    const narrow = await open(path, { width: 320, height: 568 });
    await noSideScroll(narrow.page, `${name} at 320 px`);
    // every text 40 % longer (a long German or Arabic translation, a larger text size); a computed figure does not grow in translation
    await narrow.page.evaluate(() => { const w = document.createTreeWalker(document.querySelector('main'), NodeFilter.SHOW_TEXT), ts = []; while (w.nextNode()) ts.push(w.currentNode); for (const t of ts) if (t.nodeValue.trim() && !t.parentElement.closest('svg,script,style,.num')) t.nodeValue += ' ' + t.nodeValue.slice(0, Math.ceil(t.nodeValue.length * .4)); });
    await noSideScroll(narrow.page, `${name} at 320 px with 40 % longer text`);
    await narrow.ctx.close();

    const wide = await open(path, DESKTOP);
    check(wide.log.errors.length === 0, `${name} on desktop: no page or console error${wide.log.errors.length ? ` (${wide.log.errors[0]})` : ''}`);
    await noSideScroll(wide.page, `${name} at 1280 px`);
    await hideOverlays(wide.page);
    await shot(wide.page, `${name}-1280`);
    await wide.ctx.close();
  }
}
await browser.close();
server.close();
for (const n of new Set(notes)) console.log(`note ${n}`);
console.log(fails.length ? `\n${fails.length} check(s) failed` : `\nall Journal browser checks passed${SHOTS ? ` · screenshots in ${SHOTS}` : ''}`);
process.exit(fails.length ? 1 : 0);
