// Daily SEO / GEO / international audit. Checks every built page (no sampling), optionally the live site and
// PageSpeed, detects a missed previous run, and writes audit/latest.json + audit/history.json.
// node scripts/audit.ts --dir=.prod --mode=production [--demo-dir=dist] [--live=https://...] [--out=audit] [--strict]
import { readFileSync, readdirSync, statSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { extract, auditSite, type Facts } from '../src/core/audit.ts';
import { LANGS, LANG_LIST } from '../src/core/i18n.ts';
import { BRAND } from '../src/config/brand.ts';

const arg = (k: string, d = '') => process.argv.find(a => a.startsWith(`--${k}=`))?.slice(k.length + 3) ?? d;
const DIR = arg('dir', 'dist'), MODE = arg('mode', DIR === 'dist' ? 'demo' : 'production') as 'demo' | 'production', OUT = arg('out', 'audit'), LIVE = arg('live').replace(/\/$/, '');
const BASE = (process.env.SITE_URL || BRAND.siteUrl).replace(/\/$/, '');
const started = Date.now();
const htmlFiles = (d: string, acc: string[] = []) => { for (const f of readdirSync(d)) { const p = join(d, f); if (statSync(p).isDirectory()) htmlFiles(p, acc); else if (f === 'index.html') acc.push(p); } return acc; };
const toUrl = (file: string, dir: string) => file.slice(dir.length).replace(/\\/g, '/').replace(/index\.html$/, '');
const pages: Facts[] = htmlFiles(DIR).filter(f => !/[\\/]admin[\\/]/.test(f)).map(f => extract(readFileSync(f, 'utf8'), toUrl(f, DIR)));
const sitemap = LANG_LIST.flatMap(l => { const f = join(DIR, `sitemap-${l}.xml`); return existsSync(f) ? [...readFileSync(f, 'utf8').matchAll(/<loc>([^<]+)<\/loc>/g)].map(m => m[1]) : []; });
mkdirSync(OUT, { recursive: true });
const histFile = join(OUT, 'history.json'), prevFile = join(OUT, 'latest.json');
const history: { at: string; seo: number; geo: number; intl: number; issues: number }[] = existsSync(histFile) ? JSON.parse(readFileSync(histFile, 'utf8')) : [];
const prev = existsSync(prevFile) ? JSON.parse(readFileSync(prevFile, 'utf8')) : null;
let perf: { mobile: number; desktop: number } | null = null;
const live: { checked: number; ok: number; failures: string[] } = { checked: 0, ok: 0, failures: [] };
if (LIVE) {
  const sample = ['/', ...LANG_LIST.map(l => `/${l}/`), '/robots.txt', '/sitemap.xml', ...pages.filter(p => p.page === 'product').slice(0, 3).map(p => p.url)];
  for (const u of sample) {
    live.checked++;
    // a language page opens in the visitor's language (src/worker/geo-lang.ts): the saved choice of the page's own
    // language makes the check read that page, not the redirect the runner's country would get
    const l = u.split('/')[1], headers: Record<string, string> = (LANG_LIST as string[]).includes(l) ? { cookie: `linore_lang=${l}` } : {};
    try { const r = await fetch(LIVE + u, { redirect: 'manual', headers, signal: AbortSignal.timeout(15000) }); if (r.status < 400) live.ok++; else live.failures.push(`${u} → ${r.status}`); }
    catch (e) { live.failures.push(`${u} → ${(e as Error).message}`); }
  }
  try {
    const psi = async (strategy: string) => { const r = await fetch(`https://www.googleapis.com/pagespeedonline/v5/runPagespeed?url=${encodeURIComponent(`${LIVE}/fr/`)}&strategy=${strategy}&category=performance`, { signal: AbortSignal.timeout(90000) }); const j = await r.json(); return Math.round((j.lighthouseResult?.categories?.performance?.score ?? NaN) * 100); };
    const [m, d] = [await psi('mobile'), await psi('desktop')];
    if (Number.isFinite(m) && Number.isFinite(d)) perf = { mobile: m, desktop: d };
  } catch { /* PageSpeed unavailable: the criterion says so */ }
}
const result = auditSite(pages, { mode: MODE, base: BASE, robots: existsSync(join(DIR, 'robots.txt')) ? readFileSync(join(DIR, 'robots.txt'), 'utf8') : '', sitemap, llms: existsSync(join(DIR, 'llms.txt')),
  langs: LANG_LIST, langStatus: Object.fromEntries(LANG_LIST.map(l => [l, LANGS[l].status])), history: history.length, perf, exists: p => existsSync(join(DIR, p, 'index.html')) });
const missed = prev && started - Date.parse(prev.generatedAt) > 26 * 3600_000;
if (missed) result.issues.unshift({ sev: 'warn', id: 'missed_run', url: '', msg: `previous audit was ${Math.round((started - Date.parse(prev.generatedAt)) / 3600_000)} h ago` });
live.failures.forEach(f => result.issues.unshift({ sev: 'error', id: 'live', url: f, msg: 'live check failed' }));
let demoProtected: boolean | null = null;
const demoDir = arg('demo-dir');
if (demoDir && existsSync(demoDir)) demoProtected = htmlFiles(demoDir).filter(f => !/[\\/]admin[\\/]/.test(f)).every(f => /<meta name="robots" content="noindex/.test(readFileSync(f, 'utf8')) || /\/index\.html$/.test(f.replace(/\\/g, '/')) && f.replace(/\\/g, '/') === `${demoDir}/index.html`);
const latest = { generatedAt: new Date().toISOString(), durationMs: Date.now() - started, mode: MODE, base: BASE, method: 'deterministic checks on every built page (scripts/audit.ts); no AI model, no paid tool',
  pagesChecked: result.pagesChecked, scores: result.scores, issues: result.issues.slice(0, 300), issueCount: result.issues.length, perf, live, demoProtected, missedPrevious: !!missed };
writeFileSync(prevFile, JSON.stringify(latest, null, 1));
history.push({ at: latest.generatedAt, seo: result.scores.seo.total, geo: result.scores.geo.total, intl: result.scores.intl.total, issues: result.issues.length });
writeFileSync(histFile, JSON.stringify(history.slice(-180)));
const errors = result.issues.filter(i => i.sev === 'error');
console.log(`audit ${MODE}: ${result.pagesChecked} pages · SEO ${result.scores.seo.total}/10 · GEO ${result.scores.geo.total}/10 · intl ${result.scores.intl.total}/10 · ${errors.length} errors, ${result.issues.length} issues${demoProtected === null ? '' : ` · demo noindex ${demoProtected ? 'OK' : 'MISSING'}`}`);
for (const i of errors.slice(0, 15)) console.log(`  ${i.id} ${i.url} ${i.msg}`);
if (process.argv.includes('--strict') && (errors.length || demoProtected === false)) process.exit(1);
