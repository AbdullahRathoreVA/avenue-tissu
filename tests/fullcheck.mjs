// Full site check, run before telling anyone "nothing is broken".
// 1. Static, every built page: each internal link, image and script points at a real file; no untranslated key shows.
// 2. Browser, phone and laptop: a wide sample of pages in all six languages plus every admin screen: no console
//    error, no page error, no failed request, no broken image, no sideways scroll, a heading on every page.
// PW_MODULE=<playwright index.mjs> BASE=http://localhost:4173 node tests/fullcheck.mjs
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { pinLang } from './lang-pin.mjs';
const DIST = 'dist', BASE = process.env.BASE || 'http://localhost:4173';
const problems = [];

// ---------- 1. static ----------
const walk = (d, acc = []) => { for (const f of readdirSync(d)) { const p = join(d, f); if (statSync(p).isDirectory()) walk(p, acc); else acc.push(p); } return acc; };
const pages = walk(DIST).filter(f => f.endsWith('.html'));
const exists = u => { const clean = decodeURI(u.split(/[?#]/)[0]); const p = join(DIST, clean); return clean.endsWith('/') ? existsSync(join(p, 'index.html')) : existsSync(p) || existsSync(join(p, 'index.html')); };
const ver = readdirSync(join(DIST, 'js')).find(d => statSync(join(DIST, 'js', d)).isDirectory());
const fr = (await import(pathToFileURL(join(process.cwd(), DIST, 'js', ver, 'i18n/fr.js')).href)).default;
const keys = Object.keys(fr).filter(k => /^[a-z]+\.[a-zA-Z0-9.]+$/.test(k));
let links = 0;
for (const f of pages) {
  const h = readFileSync(f, 'utf8');
  for (const m of h.matchAll(/\s(?:href|src)="(\/[^"\/][^"]*|\/)"/g)) {
    const u = m[1]; if (u.startsWith('/api/') || u.startsWith('/cdn-cgi/')) continue;
    links++; if (!exists(u)) problems.push(`missing ${u} (in ${f.replace(/\\/g, '/')})`);
  }
  const text = h.replace(/<script[\s\S]*?<\/script>/g, ' ').replace(/<style[\s\S]*?<\/style>/g, ' ').replace(/<[^>]+>/g, ' ');
  for (const k of keys) if (text.includes(` ${k} `) || text.includes(`>${k}<`)) problems.push(`raw key "${k}" shown (in ${f})`);
}
console.log(`static: ${pages.length} pages, ${links} internal links and assets checked`);

// ---------- 2. browser ----------
const pw = await import(process.env.PW_MODULE ? pathToFileURL(process.env.PW_MODULE).href : 'playwright');
const browser = pinLang(await pw.chromium.launch({ channel: 'chrome' }));
const LANGS = ['fr', 'en', 'es', 'de', 'it', 'ar'];
async function sample(l) {
  const sm = readFileSync(join(DIST, `sitemap-${l}.xml`), 'utf8');
  const urls = [...sm.matchAll(/<loc>[^<]*?(\/[a-z]{2}\/[^<]*)<\/loc>/g)].map(m => m[1]);
  const bySection = new Map(); for (const u of urls) { const k = u.split('/').slice(0, 3).join('/') + (u.split('/').length > 4 ? '/*' : ''); if (!bySection.has(k)) bySection.set(k, u); }
  const home = readFileSync(join(DIST, l, 'index.html'), 'utf8');
  const app = [...home.matchAll(/href="(\/[a-z]{2}\/[^"#?]+\/)"/g)].map(m => m[1]).filter(u => !urls.includes(u));
  return [...new Set([...bySection.values(), ...app])];
}
let visited = 0;
async function visit(ctx, url, label) {
  const p = await ctx.newPage(), errs = [];
  p.on('console', m => { if (m.type() === 'error') errs.push(`console: ${m.text().slice(0, 160)}`); });
  p.on('pageerror', e => errs.push(`script error: ${String(e).slice(0, 160)}`));
  p.on('response', r => { const u = r.url(); if (u.startsWith(BASE) && !u.includes('/api/') && r.status() >= 400) errs.push(`HTTP ${r.status()} ${u.replace(BASE, '')}`); });
  p.on('requestfailed', r => { const u = r.url(); if (u.startsWith(BASE) && !u.includes('/api/')) errs.push(`failed ${u.replace(BASE, '')} ${r.failure()?.errorText}`); });
  const res = await p.goto(BASE + url, { waitUntil: 'load' }).catch(e => ({ status: () => `nav error ${e.message.slice(0, 80)}` }));
  if (res.status() !== 200) errs.push(`status ${res.status()}`);
  await p.evaluate(async () => { for (let y = 0; y < document.body.scrollHeight; y += innerHeight) { scrollTo(0, y); await new Promise(r => setTimeout(r, 60)); } scrollTo(0, 0); });
  await p.waitForTimeout(250);
  const f = await p.evaluate(() => ({ overflow: document.documentElement.scrollWidth > innerWidth + 1, broken: [...document.images].filter(i => i.complete && i.naturalWidth === 0 && i.currentSrc).map(i => i.currentSrc.split('/').pop()).slice(0, 3), h1: !!document.querySelector('h1') }));
  if (f.overflow) errs.push('sideways scroll'); if (f.broken.length) errs.push(`broken images ${f.broken.join(', ')}`); if (!f.h1) errs.push('no heading');
  for (const e of errs) problems.push(`${label} ${url}: ${e}`);
  visited++; await p.close();
}
const ctxFor = async o => { const c = await browser.newContext(o); await c.addInitScript(() => { document.cookie = 'linore_noev=1; path=/'; }); return c; };
const phone = await ctxFor({ ...pw.devices['iPhone 13'] }), laptop = await ctxFor({ viewport: { width: 1366, height: 768 } });
for (const l of LANGS) for (const u of await sample(l)) await visit(phone, u, 'phone');
for (const u of await sample('fr')) await visit(laptop, u, 'laptop');
// admin: open the browser-only demonstration back office (no sign-in code since 5 Dec 2026), then every screen
const ap = await laptop.newPage(), aerr = [];
ap.on('pageerror', e => aerr.push(String(e).slice(0, 160))); ap.on('console', m => { if (m.type() === 'error') aerr.push(m.text().slice(0, 160)); });
await ap.goto(`${BASE}/admin/`); await ap.evaluate(() => sessionStorage.setItem('linore.admin', JSON.stringify({ role: 'owner', name: 'Abdullah', at: Date.now() })));
await ap.reload(); await ap.waitForSelector('.side nav');
const routes = await ap.evaluate(() => [...document.querySelectorAll('.side nav a')].map(a => a.getAttribute('href')));
for (const r of routes) {
  await ap.goto(`${BASE}/admin/${r}`); await ap.waitForTimeout(350);
  const t = await ap.evaluate(() => ({ h1: document.querySelector('main h1')?.textContent || '', bad: /Not available|undefined|NaN/.test(document.querySelector('main')?.textContent || '') }));
  if (!t.h1) problems.push(`admin ${r}: no heading`); if (t.bad) problems.push(`admin ${r}: shows "Not available", "undefined" or "NaN"`);
  visited++;
}
for (const e of aerr) problems.push(`admin: ${e}`);
await browser.close();
console.log(`browser: ${visited} page views (phone in 6 languages, laptop, ${routes.length} admin screens)`);
console.log(problems.length ? `PROBLEMS (${problems.length}):\n${[...new Set(problems)].join('\n')}` : 'no problem found');
process.exit(problems.length ? 1 : 0);
