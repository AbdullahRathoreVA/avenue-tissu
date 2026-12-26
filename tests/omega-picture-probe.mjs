// Owner's points 2, 4, 7 and 10 (3 Dec 2026) and the release check of the PICTURES block, in a real browser: one product
// page of each real print at 390 px and on a desktop, plus the home and the listing.
//  - phone: the fabric picture « Le tissu » is a square slide as wide as the screen (never a thin strip), "Voir le tissu"
//    jumps to it, a tap opens the full-screen viewer on the zoom file; model pictures come first with « Idée couture »;
//  - desktop: the gallery is the largest element of the first screen;
//  - every page: "non cousu" beside the price, no roll-photo wording, no AI wording on pictures, only real fabrics.
// PW_MODULE=<playwright index.mjs> [DIST=dist] [PROBE_PORT=4341] [SHOTS=<folder>] node tests/omega-picture-probe.mjs
// Owner stage of package S, 3 Dec 2026.
import { spawn } from 'node:child_process';
import { readFileSync, mkdirSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { pinLang, fetchLang } from './lang-pin.mjs';

const pw = await import(process.env.PW_MODULE ? pathToFileURL(process.env.PW_MODULE).href : 'playwright');
const DIST = process.env.DIST || 'dist', PORT = Number(process.env.PROBE_PORT || 4341), BASE = process.env.PROBE_BASE || `http://localhost:${PORT}`, SHOTS = process.env.SHOTS || '';
if (SHOTS) mkdirSync(SHOTS, { recursive: true });
const server = process.env.PROBE_BASE ? null : spawn(process.execPath, ['--no-warnings', 'scripts/serve.ts', String(PORT), DIST], { stdio: 'ignore' });
for (let i = 0; i < 80; i++) { try { if ((await fetch(`${BASE}/robots.txt`)).status < 500) break; } catch { /* not yet */ } await new Promise(r => setTimeout(r, 250)); }
const cat = await (await fetch(`${BASE}/data/catalog.json`)).json();
const real = cat.products.filter(p => p.real);
// the listing's own links are the truth for the slug of each real fabric
const listing = await (await fetchLang(`${BASE}/fr/tissus/`)).text();
const slugs = [...new Set([...listing.matchAll(/href="(\/fr\/tissu\/[^"/]+\/)"/g)].map(m => m[1]))];
const browser = pinLang(await pw.chromium.launch({ channel: 'chrome' }));
const results = [];
const probe = async (name, fn) => { try { const n = await fn(); results.push(true); console.log(`PASS ${name}${n ? ` (${n})` : ''}`); } catch (e) { results.push(false); console.log(`FAIL ${name}: ${String(e.message || e).split('\n')[0]}`); } };
const NO = { necessary: true, analytics: false, ads: false, at: new Date().toISOString() };
const ctxOf = async (phone) => { const c = await browser.newContext(phone ? { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, locale: 'fr-FR' } : { viewport: { width: 1440, height: 900 }, locale: 'fr-FR' }); await c.addInitScript(x => { try { localStorage.setItem('linore.consent', JSON.stringify(x)); } catch { /* none */ } }, NO); return c; };
const FORBID = /Photo réelle du tissu|photo du rouleau|film protecteur|Real fabric photo|Image IA|AI image|velours|satin|-20\s?%/i;

const phone = await ctxOf(true), desk = await ctxOf(false);
await probe(`only real fabrics on the listing (${slugs.length} pages linked, ${real.length} real in the catalogue)`, async () => {
  const extra = cat.products.filter(p => !p.real).length;
  if (extra) throw new Error(`${extra} sample fabrics in the public catalogue`);
  const page = await phone.newPage(); await page.goto(`${BASE}/fr/tissus/`, { waitUntil: 'load' });
  const n = await page.evaluate(() => [...document.querySelectorAll('[data-id]')].filter(e => e.getClientRects().length).map(e => e.getAttribute('data-id')));
  const text = await page.evaluate(() => document.body.innerText);
  await page.close();
  const bad = n.filter(id => !cat.products.some(p => p.id === id && p.real));
  if (bad.length) throw new Error(`cards that are not real fabrics: ${bad.slice(0, 4).join(', ')}`);
  if (FORBID.test(text)) throw new Error(`forbidden words: ${FORBID.exec(text)[0]}`);
  return `${new Set(n).size} cards`;
});
// Owner's order of 10 Dec 2026 (« fabric first, everywhere »): the panel opens on « Le tissu », the sewing idea in its bubble
await probe('home at 390 px: the panel first, « Le tissu » with « Idée couture » in its bubble, "non cousu", no season sheet over it, every 3 s', async () => {
  const page = await phone.newPage(); await page.goto(`${BASE}/fr/`, { waitUntil: 'load' }); await page.waitForTimeout(600);
  const f = await page.evaluate(() => {
    const img = document.querySelector('.mp-face.f-front img'), r = img?.getBoundingClientRect();
    const cover = r ? document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2) : null;
    return { top: r ? Math.round(r.top) : -1, h: r ? Math.round(r.height) : 0, covered: cover && img && !img.closest('.mp').contains(cover) ? String(cover.className) : '', mark: document.querySelector('.mp-mark')?.textContent, bubble: (b => b && !b.hidden ? b.textContent.trim() : '')(document.querySelector('[data-mp-bubble]')), withIdea: (() => { const d = JSON.parse(document.querySelector('script[data-mp-items]')?.textContent || '{"items":[]}'), n = document.querySelector('[data-mp-name]')?.textContent.trim() || ''; return d.items.some(i => i.model && n.startsWith(i.name)); })(), note: document.querySelector('[data-mp-note]')?.textContent || '', secs: document.querySelector('[data-model-panel]')?.getAttribute('data-secs'), sheet: [...document.querySelectorAll('.ev-sheet,.season-sheet,.ev-wrap')].some(e => e.getClientRects().length && getComputedStyle(e).position === 'fixed'), text: document.body.innerText };
  });
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/home-390.png` });
  await page.close();
  const bad = [];
  if (f.top < 0 || f.top > 420) bad.push(`panel picture starts at ${f.top} px`);
  if (f.covered) bad.push(`covered by ${f.covered}`);
  if (f.mark !== 'Le tissu') bad.push(`badge "${f.mark}"`);
  if (f.withIdea && !f.bubble.includes('Idée couture')) bad.push(`no « Idée couture » bubble ("${f.bubble}")`);
  if (!/non cousu/.test(f.note)) bad.push('no "non cousu"');
  if (f.secs !== (process.env.PANEL_SECS || '3')) bad.push(`panel every ${f.secs} s`);
  if (f.sheet) bad.push('a seasonal sheet over the page');
  if (FORBID.test(f.text)) bad.push(`forbidden words: ${FORBID.exec(f.text)[0]}`);
  if (bad.length) throw new Error(bad.join('; '));
  return `picture at ${f.top} px, ${f.h} px tall`;
});

for (const href of slugs) {
  const name = href.split('/').at(-2);
  // Owner's order of 10 Dec 2026 (« fabric first, everywhere »): the gallery opens on « Le tissu », the jump leads to the sewing idea
  await probe(`${name} at 390 px: « Le tissu » first, square and full width, the jump to the sewing idea, full-screen zoom`, async () => {
    const page = await phone.newPage(); await page.goto(`${BASE}${href}`, { waitUntil: 'load' }); await page.waitForTimeout(400);
    const g = await page.evaluate(() => {
      const slides = [...document.querySelectorAll('.rg-slide')], kinds = slides.map(s => s.dataset.kind);
      const photo = document.querySelector('.rg-slide[data-kind="photo"]'), stage = document.querySelector('.rg-stage')?.getBoundingClientRect();
      return { kinds, label: photo?.querySelector('.real-mark,.cm-alt-mark')?.textContent || '', first: slides[0]?.querySelector('.real-mark,.idea-mark')?.textContent || '', idea: document.querySelector('.rg-slide[data-kind="idea-model"] .idea-mark')?.textContent || '', stageW: stage ? Math.round(stage.width) : 0, vw: innerWidth,
        note: document.body.innerText.match(/[^\n]*non cousu[^\n]*/)?.[0] || '', text: document.body.innerText, alts: [...document.querySelectorAll('img')].map(i => i.alt).join(' | ') };
    });
    const bad = [];
    if (g.kinds[0] !== 'photo') bad.push(`first picture is ${g.kinds[0]}`);
    if (g.first !== 'Le tissu') bad.push(`first badge "${g.first}"`);
    if (g.kinds.includes('idea-model') && g.idea !== 'Idée couture') bad.push(`sewing idea badge "${g.idea}"`);
    if (!g.kinds.includes('photo')) bad.push('no fabric picture');
    if (g.label !== 'Le tissu') bad.push(`fabric label "${g.label}"`);
    if (g.stageW < g.vw - 24) bad.push(`gallery ${g.stageW} px wide on a ${g.vw} px screen`);
    if (!g.note) bad.push('no "non cousu" on the page');
    if (FORBID.test(g.text) || FORBID.test(g.alts)) bad.push(`forbidden words: ${(FORBID.exec(g.text) || FORBID.exec(g.alts))[0]}`);
    // the fabric picture is on screen first, square, as wide as the gallery
    const s = await page.evaluate(() => { const i = document.querySelector('.rg-slide[data-kind="photo"] img'); const r = i.getBoundingClientRect(); return { w: Math.round(r.width), h: Math.round(r.height), left: Math.round(r.left), nat: Math.round(i.naturalWidth * devicePixelRatio), file: (i.currentSrc || i.src).split('/').at(-1), full: i.dataset.full, fw: Number(i.dataset.fw) }; });
    if (s.left < -2 || s.left > 24) bad.push(`the fabric picture is at x = ${s.left}`);
    if (s.w < g.vw - 24) bad.push(`fabric picture ${s.w} px wide`);
    if (Math.abs(s.w - s.h) > 4) bad.push(`fabric picture ${s.w} x ${s.h}, not square`);
    if (s.nat < 700) bad.push(`fabric file ${s.file} gives only ${s.nat} device pixels`);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}-390.png` });
    // a tap opens the full-screen viewer on the zoom file
    await page.tap('.rg-slide[data-kind="photo"] img'); await page.waitForTimeout(800);
    const v = await page.evaluate(() => { const d = document.querySelector('.zv'); const im = d?.querySelector('img'); const r = d?.getBoundingClientRect(); return { open: !!d && !!r && r.width >= innerWidth - 2, src: im?.currentSrc || im?.src || '' }; });
    if (!v.open) bad.push('no full-screen viewer after a tap');
    else if (!v.src.includes(s.full.replace(/^\//, ''))) bad.push(`viewer shows ${v.src.split('/').at(-1)}, not the zoom file`);
    await page.close();
    if (bad.length) throw new Error(bad.join('; '));
    return `${g.kinds.filter(k => k === 'idea-model').length} models, fabric ${s.w} x ${s.h}, zoom ${s.fw} px`;
  });
  await probe(`${name} on a desktop: the gallery is the largest element of the first screen`, async () => {
    const page = await desk.newPage(); await page.goto(`${BASE}${href}`, { waitUntil: 'load' }); await page.waitForTimeout(400);
    const d = await page.evaluate(() => {
      const vis = e => { const r = e.getBoundingClientRect(); const w = Math.max(0, Math.min(r.right, innerWidth) - Math.max(r.left, 0)), h = Math.max(0, Math.min(r.bottom, innerHeight) - Math.max(r.top, 0)); return w * h; };
      const g = document.querySelector('[data-gallery] .rg-main') || document.querySelector('[data-gallery]');
      const others = [...document.querySelectorAll('main img, main section, main aside, main form, main .buy, main .pdp-buy, main header')].filter(e => !g.contains(e) && !e.contains(g));
      const top = others.map(e => ({ a: vis(e), c: `${e.tagName.toLowerCase()}.${String(e.className).split(' ')[0]}` })).sort((a, b) => b.a - a.a)[0];
      return { g: vis(g), top };
    });
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}-desktop.png` });
    await page.close();
    if (d.top && d.top.a > d.g) throw new Error(`${d.top.c} (${d.top.a}) is larger than the gallery (${d.g})`);
    return `gallery ${Math.round(d.g / 1000)} k px², next ${d.top ? `${d.top.c} ${Math.round(d.top.a / 1000)} k` : 'none'}`;
  });
}
await browser.close(); server?.kill();
const bad = results.filter(r => !r).length;
console.log(`${results.length - bad} of ${results.length} picture probes passed`);
process.exit(bad ? 1 : 0);
