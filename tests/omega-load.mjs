// Local load test of the shop (Project Omega, merge stage): steps of rising concurrency against `wrangler dev` on this
// machine, a mix of what visitors ask for (the Worker's "/" and public /api/* answers, and the static pages, styles,
// scripts and pictures it serves). It REFUSES any host but localhost: never run it against the live site.
//   LOAD_BASE=http://127.0.0.1:8795 [LOAD_STEPS=10,25,50,100] [LOAD_SECONDS=20] [LOAD_OUT=<json>] node tests/omega-load.mjs
// Merge stage of Project Omega, 4 Dec 2026.
import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { fetchLang, langCookie } from './lang-pin.mjs';

const BASE = process.env.LOAD_BASE || 'http://127.0.0.1:8795';
if (!/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(BASE)) { console.error(`Refused: ${BASE} is not a local address. This test never runs against the live site.`); process.exit(2); }
const STEPS = (process.env.LOAD_STEPS || '10,25,50,100').split(',').map(Number), SECONDS = Number(process.env.LOAD_SECONDS || 20);

// what a visitor's pages ask for, read from the local build itself
const home = await (await fetchLang(`${BASE}/fr/`)).text();
const assets = [...new Set([...home.matchAll(/(?:href|src)="(\/(?:assets|client|core|styles|media|fonts)\/[^"?#]+)"/g)].map(m => m[1]))];
const pdp = [...new Set([...(await (await fetchLang(`${BASE}/fr/tissus/`)).text()).matchAll(/href="(\/fr\/tissu\/[^"/]+\/)"/g)].map(m => m[1]))];
const img = assets.filter(a => /\.(webp|jpg|png|avif)$/.test(a)), css = assets.filter(a => a.endsWith('.css')), js = assets.filter(a => a.endsWith('.js'));
const MIX = [
  // [weight, name, request]
  [14, 'GET / (Worker: language from country, redirect)', () => ({ url: '/', init: { redirect: 'manual', headers: { 'accept-language': 'fr-FR' } } })],
  [10, 'GET /api/shop-state (Worker + D1)', () => ({ url: '/api/shop-state' })],
  [4, 'GET /api/health (Worker)', () => ({ url: '/api/health' })],
  [3, 'GET /api/demo-data/status (Worker + D1)', () => ({ url: '/api/demo-data/status' })],
  [6, 'POST /api/analytics/visit (Worker + D1 write)', i => ({ url: '/api/analytics/visit', init: { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ v: 1, sid: `load-${i % 500}`, path: '/fr/', lang: 'fr', ref: '', consent: false }) } })],
  [3, 'POST /api/chat (Worker, no AI model bound: rules fallback)', i => ({ url: '/api/chat', init: { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ sid: `load-chat-${i % 200}`, lang: 'fr', messages: [{ role: 'user', content: 'Combien de tissu pour une robe ?' }] }) } })],
  // the language pages run the Worker first (geo-lang.ts): the visitor's saved French, so the page itself is measured
  [14, 'GET /fr/ (Worker: language check, then the page)', () => ({ url: '/fr/', init: { headers: { cookie: langCookie('/fr/', BASE) } } })],
  [14, 'GET product page (Worker: language check, then the page)', i => ({ url: pdp[i % pdp.length], init: { headers: { cookie: langCookie(pdp[i % pdp.length], BASE) } } })],
  [8, 'GET stylesheet', i => ({ url: css[i % css.length] })],
  [10, 'GET script', i => ({ url: js[i % js.length] })],
  [14, 'GET picture', i => ({ url: img[i % img.length] })],
].filter(([, , f]) => f(0).url);
const total = MIX.reduce((n, m) => n + m[0], 0);
const choose = i => { let r = (i * 2654435761 % 4294967296) / 4294967296 * total; for (const m of MIX) { if ((r -= m[0]) < 0) return m; } return MIX[0]; };

const pct = (a, p) => a.length ? a[Math.min(a.length - 1, Math.floor(a.length * p))] : 0;
const report = { base: BASE, at: new Date().toISOString(), seconds: SECONDS, steps: [] };
let seq = 0;
for (const conc of STEPS) {
  const per = {}, t0 = Date.now(), end = t0 + SECONDS * 1000;
  await Promise.all(Array.from({ length: conc }, async () => {
    while (Date.now() < end) {
      const i = seq++, [, name, f] = choose(i), { url, init } = f(i), s0 = performance.now();
      const r = (per[name] ||= { n: 0, ms: [], codes: {}, errors: 0, bytes: 0 });
      try { const res = await fetch(BASE + url, init); const b = await res.arrayBuffer(); r.bytes += b.byteLength; r.codes[res.status] = (r.codes[res.status] || 0) + 1; }
      catch { r.errors++; }
      r.n++; r.ms.push(performance.now() - s0);
    }
  }));
  const secs = (Date.now() - t0) / 1000, all = Object.values(per).flatMap(r => r.ms).sort((a, b) => a - b);
  const n = all.length, errors = Object.values(per).reduce((k, r) => k + r.errors + Object.entries(r.codes).filter(([c]) => Number(c) >= 500).reduce((x, [, v]) => x + v, 0), 0);
  const step = { concurrency: conc, requests: n, rps: Math.round(n / secs), p50: Math.round(pct(all, 0.5)), p95: Math.round(pct(all, 0.95)), p99: Math.round(pct(all, 0.99)), max: Math.round(all[n - 1] || 0), errors, routes: {} };
  for (const [name, r] of Object.entries(per)) { r.ms.sort((a, b) => a - b); step.routes[name] = { n: r.n, p50: Math.round(pct(r.ms, 0.5)), p95: Math.round(pct(r.ms, 0.95)), codes: r.codes, errors: r.errors, kb: Math.round(r.bytes / Math.max(1, r.n) / 1024) }; }
  report.steps.push(step);
  console.log(`\n${conc} at a time for ${SECONDS} s: ${n} requests, ${step.rps}/s, p50 ${step.p50} ms, p95 ${step.p95} ms, p99 ${step.p99} ms, max ${step.max} ms, 5xx or network errors ${errors}`);
  for (const [name, r] of Object.entries(step.routes)) console.log(`  ${name.padEnd(58)} ${String(r.n).padStart(6)}  p50 ${String(r.p50).padStart(5)}  p95 ${String(r.p95).padStart(5)}  ${JSON.stringify(r.codes)}${r.errors ? ` errors ${r.errors}` : ''}`);
}
if (process.env.LOAD_OUT) mkdirSync(dirname(process.env.LOAD_OUT), { recursive: true }), writeFileSync(process.env.LOAD_OUT, JSON.stringify(report, null, 1));
