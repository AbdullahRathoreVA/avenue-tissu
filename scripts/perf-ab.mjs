// What the 3D costs on a phone, measured as an A/B of builds served from this computer (docs/PERF-3D.md has the method
// and the budgets). Nothing here touches the live shop.
//
//   PW_MODULE=<playwright index.mjs> node scripts/perf-ab.mjs --dir=<build> [--base=<older build>] [--pages=/fr/,/fr/tissu/x/]
//        [--arms=blocked,gl,savedata] [--pairs=12] [--turns] [--out=<file.json>] [--port=4391]
//
// - Without --base: one build, the arms compared with the first one (blocked: WebGL refused, so the pictures show; gl: the
//   shop as it is, with the tier's test override so headless Chrome is not taken for a weak device; savedata: the Save-Data
//   signal on). Every gl load must show a live canvas and every other arm none, or the run stops.
// - With --base: two builds, the same arm (gl) in both: what a CSS or DOM change costs, which the WebGL A/B cannot see.
// - --turns: the home panel's turn (eight presses of « next »): the longest animation frame in the 1.3 s after each press,
//   the slowest event, and the share of frames over 20 ms while it turns.
// Order: interleaved (A B B A …), a new browser context per load (a first visit), iPhone 14 Pro profile, processor slowed
// four times. Statistics: the median of the paired differences with a seeded bootstrap 90 % interval; PASS when the
// interval's top end is inside the budget, FAIL when its bottom end is outside, otherwise INCONCLUSIVE.
import { spawn } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import os from 'node:os';

const arg = (k, d) => { const a = process.argv.find(x => x.startsWith(`--${k}=`)); return a ? a.slice(k.length + 3) : process.argv.includes(`--${k}`) ? '1' : d; };
const DIR = arg('dir', 'dist'), BASE_DIR = arg('base', ''), PAIRS = Number(arg('pairs', 12)), PORT = Number(arg('port', 4391)), TURNS = !!arg('turns', ''), OUT = arg('out', '');
const PAGES = arg('pages', '/fr/').split(','), ARMS = arg('arms', BASE_DIR ? 'gl' : 'blocked,gl').split(',');
const THROTTLE = Number(arg('cpu', 4)), LANG = arg('lang', 'fr');
const pw = await import(process.env.PW_MODULE ? pathToFileURL(process.env.PW_MODULE).href : 'playwright');

/** The budgets (docs/PERF-3D.md), as the most the variant may add to the reference. */
export const BUDGETS = { longTasks: 150, fcp: 50, lcp: 50, scrollOver20: 3, tap: 50, cpuRest: .1 };

// ---------- statistics ----------
const median = xs => { const s = [...xs].sort((a, b) => a - b), n = s.length; return n ? (n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2) : NaN; };
const rng = seed => () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
/** Median of paired differences and its bootstrap 90 % interval (2000 resamples, seeded: the same data gives the same answer). */
export function paired(diffs, seed = 20261227) {
  const r = rng(seed), n = diffs.length, meds = [];
  for (let i = 0; i < 2000; i++) meds.push(median(Array.from({ length: n }, () => diffs[Math.floor(r() * n)])));
  meds.sort((a, b) => a - b);
  return { med: median(diffs), lo: meds[Math.floor(.05 * meds.length)], hi: meds[Math.ceil(.95 * meds.length) - 1], worse: diffs.filter(d => d > 0).length, n };
}
export const verdict = (p, budget) => p.hi <= budget ? 'PASS' : p.lo > budget ? 'FAIL' : 'INCONCLUSIVE';

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();

async function main() {
  // ---------- servers ----------
  const variants = BASE_DIR ? [{ name: 'base', dir: BASE_DIR, arm: ARMS[0], port: PORT }, { name: 'new', dir: DIR, arm: ARMS[0], port: PORT + 1 }] : ARMS.map(a => ({ name: a, dir: DIR, arm: a, port: PORT }));
  const servers = [...new Map(variants.map(v => [v.port, v.dir]))].map(([port, dir]) => spawn(process.execPath, ['--no-warnings', 'scripts/serve.ts', String(port), dir], { stdio: 'ignore' }));
  const stop = () => servers.forEach(s => s.kill());
  process.on('exit', stop);
  for (const v of variants) for (const t0 = Date.now(); ; await new Promise(r => setTimeout(r, 150))) {
    try { if ((await fetch(`http://localhost:${v.port}/data/shop-state.json`)).ok) break; } catch { /* not yet */ }
    if (Date.now() - t0 > 20000) throw new Error(`no answer on port ${v.port}`);
  }
  const browser = await pw.chromium.launch({ channel: 'chrome', args: ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=d3d11'] });
  const bcdp = await browser.newBrowserCDPSession();
  const high = async () => { try { for (const p of (await bcdp.send('SystemInfo.getProcessInfo')).processInfo) try { os.setPriority(p.id, -14); } catch { /* gone */ } } catch { /* no SystemInfo */ } };
  try { os.setPriority(process.pid, -14); } catch { /* as it is */ }
  const cpuOf = async () => { const ps = (await bcdp.send('SystemInfo.getProcessInfo')).processInfo; return ps.filter(p => p.type === 'renderer' || p.type === 'GPU').reduce((n, p) => n + p.cpuTime, 0); };
  const busy = () => new Promise(r => { const a = os.cpus().map(c => c.times); setTimeout(() => { const b = os.cpus().map(c => c.times); let idle = 0, all = 0; b.forEach((t, i) => { idle += t.idle - a[i].idle; all += Object.values(t).reduce((x, y) => x + y, 0) - Object.values(a[i]).reduce((x, y) => x + y, 0); }); r(Math.round(100 * (1 - idle / all))); }, 400); });

  // ---------- what runs in the page before its own scripts ----------
  const init = ({ arm, lang }) => {
    document.cookie = `linore_lang=${lang}; path=/`; document.cookie = 'linore_noev=1; path=/';
    try { localStorage.setItem('linore.consent', JSON.stringify({ analytics: false, marketing: false })); } catch { /* none */ }
    if (arm === 'blocked') for (const C of [HTMLCanvasElement, window.OffscreenCanvas].filter(Boolean)) { const g = C.prototype.getContext; C.prototype.getContext = function (k, ...a) { return /webgl/.test(k) ? null : g.call(this, k, ...a); }; }
    if (arm === 'gl') try { sessionStorage.setItem('linore.tier', 'gl'); } catch { /* none */ }
    if (arm === 'savedata') try { Object.defineProperty(Object.getPrototypeOf(navigator.connection), 'saveData', { get: () => true }); } catch { /* none */ }
    const P = window.__pf = { lt: [], loaf: [], ev: [], fcp: 0, lcp: 0, frames: null, gl: 0 };
    const g0 = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (k, ...a) { const c = g0.call(this, k, ...a); if (c && /webgl/.test(k)) P.gl++; return c; };
    const ob = (type, f, o = {}) => { try { new PerformanceObserver(l => l.getEntries().forEach(f)).observe({ type, buffered: true, ...o }); } catch { /* not in this browser */ } };
    ob('longtask', e => P.lt.push([e.startTime, e.duration]));
    ob('long-animation-frame', e => P.loaf.push([e.startTime, e.duration]));
    ob('paint', e => { if (e.name === 'first-contentful-paint') P.fcp = e.startTime; });
    ob('largest-contentful-paint', e => { P.lcp = e.startTime; });
    ob('event', e => { if (e.interactionId) P.ev.push([e.startTime, e.duration, e.name]); }, { durationThreshold: 16 });
    P.rec = () => { const f = P.frames = []; let last = 0; const tick = t => { if (P.frames !== f) return; if (last) f.push(t - last); last = t; requestAnimationFrame(tick); }; requestAnimationFrame(tick); };
    P.end = () => { const f = P.frames || []; P.frames = null; return f; };
  };
  const over20 = fr => fr.length ? 100 * fr.filter(d => d > 20).length / fr.length : NaN;
  const sleep = ms => new Promise(r => setTimeout(r, ms));

  async function load(v, path) {
    const ctx = await browser.newContext({ ...pw.devices['iPhone 14 Pro'], locale: 'fr-FR' });
    await ctx.addInitScript(init, { arm: v.arm, lang: LANG });
    const page = await ctx.newPage(), cdp = await ctx.newCDPSession(page), url = `http://localhost:${v.port}`;
    await page.goto(`${url}/robots.txt`); await cdp.send('Emulation.setCPUThrottlingRate', { rate: THROTTLE }); await high();
    const load0 = await busy();
    await page.goto(url + path, { waitUntil: 'load' });
    const loadEnd = await page.evaluate(() => performance.timing.loadEventEnd - performance.timing.navigationStart);
    await sleep(8300);
    const m = await page.evaluate(le => { const P = window.__pf; return { fcp: P.fcp, lcp: P.lcp, gl: P.gl, canvas: document.querySelectorAll('canvas.rg-bolt, canvas.mp-bolt').length, live: [...document.querySelectorAll('canvas.rg-bolt, canvas.mp-bolt')].some(c => c.boltFrames > 0), // drawn (the home panel hides it during a turn)
      longTasks: P.lt.filter(([s]) => s >= le && s < le + 8000).reduce((n, [, d]) => n + d, 0), before: P.lt.filter(([s]) => s < le).reduce((n, [, d]) => n + d, 0) }; }, loadEnd);
    if (v.arm === 'gl' && !m.live) throw new Error(`${v.name} ${path}: no live 3D canvas (the arm would measure nothing)`);
    if (v.arm !== 'gl' && (m.canvas || m.gl)) throw new Error(`${v.name} ${path}: a WebGL canvas in the ${v.arm} arm`);
    // at rest: frames and processor time over 4 s (24 s on the home page: one whole cycle of the panel and the bolt)
    const home = !!(await page.$('[data-mp-stage]')), rest = home ? 24000 : 4000;
    await page.evaluate(() => window.__pf.rec()); const c0 = await cpuOf(); await sleep(rest); const c1 = await cpuOf();
    m.restOver20 = over20(await page.evaluate(() => window.__pf.end())); m.cpuRest = (c1 - c0) / (rest / 1000);
    // scroll: two flings of 300 px down and back up at 600 px/s
    await page.evaluate(() => window.__pf.rec());
    for (let i = 0; i < 2; i++) for (const d of [-300, 300]) await cdp.send('Input.synthesizeScrollGesture', { x: 196, y: 400, yDistance: d, speed: 600, gestureSourceType: 'touch' });
    m.scrollOver20 = over20(await page.evaluate(() => window.__pf.end()));
    await page.evaluate(() => scrollTo(0, 0)); await sleep(400);
    // taps: three, each scored as the slowest event of the interaction. Each target is brought to the middle of the screen
    // (fix round of 28 Dec 2026: at the phone's height the home panel's « next » sat under the fixed tab bar, so the tap
    // opened the Blog and 0 ms was scored), the point under the finger must be inside it, and the tap must change the panel's
    // fabric or the chosen colour; otherwise the run stops, so a tap that measured nothing is never scored.
    const targets = home ? ['[data-mp-step="1"]', '[data-mp-step="1"]', '[data-mp-step="1"]'] : [2, 3, 4].map(n => `fieldset.colours label:nth-of-type(${n})`);
    const state = () => page.evaluate(() => (document.querySelector('[data-mp-name]')?.textContent || '') + '|' + (document.querySelector('[data-mp-colour]')?.textContent || '') + '|' + (document.querySelector('input[name=variant]:checked')?.value || ''));
    const taps = [];
    for (const sel of targets) {
      const el = await page.$(sel); if (!el) break;
      await el.evaluate(e => e.scrollIntoView({ block: 'center', behavior: 'instant' })); await sleep(300);
      const b = await el.boundingBox(), x = b.x + b.width / 2, y = b.y + b.height / 2;
      if (!(await el.evaluate((e, [x, y]) => { const h = document.elementFromPoint(x, y); return !!h && e.contains(h); }, [x, y]))) throw new Error(`${v.name} ${path}: the tap on ${sel} would land on another element`);
      const s0 = await state(), t0 = await page.evaluate(() => performance.now());
      await page.touchscreen.tap(x, y); await sleep(home ? 1700 : 900);
      if (await state() === s0 || new URL(page.url()).pathname !== path) throw new Error(`${v.name} ${path}: the tap on ${sel} changed nothing (or left the page)`);
      taps.push(await page.evaluate(t => Math.max(0, ...window.__pf.ev.filter(([s]) => s >= t - 5).map(([, d]) => d)), t0));
    }
    m.tap = taps.length ? median(taps) : NaN;
    if (TURNS && home) {
      // eight turns: the longest animation frame in the 1.3 s after each press, and the frames while it turns
      const worst = [], fr = [];
      for (let i = 0; i < 8; i++) {
        const el = await page.$('[data-mp-step="1"]'), b = await el.boundingBox();
        await page.evaluate(() => window.__pf.rec()); const t0 = await page.evaluate(() => performance.now());
        await page.touchscreen.tap(b.x + b.width / 2, b.y + b.height / 2); await sleep(1300);
        fr.push(...await page.evaluate(() => window.__pf.end()));
        worst.push(await page.evaluate(t => Math.max(0, ...window.__pf.loaf.filter(([s]) => s >= t && s < t + 1300).map(([, d]) => d)), t0));
        await sleep(900);
      }
      m.turnWorst = Math.max(...worst); m.turnOver50 = worst.filter(d => d > 50).length; m.turnOver20 = over20(fr);
    }
    m.busy = Math.max(load0, await busy());
    await ctx.close();
    return m;
  }

  // ---------- the runs ----------
  const rows = {};
  for (const path of PAGES) for (const v of variants) await load(v, path).catch(e => { if (/arm|tap on/.test(e.message)) { stop(); throw e; } });   // warm-up, discarded
  for (let i = 0; i < PAIRS; i++) for (const path of PAGES) {
    const order = i % 2 ? [...variants].reverse() : variants;
    const got = {};
    for (const v of order) got[v.name] = await load(v, path);
    (rows[path] ||= []).push(got);
    console.log(`pair ${i + 1}/${PAIRS} ${path} ${variants.map(v => `${v.name}: lt ${Math.round(got[v.name].longTasks)} tap ${Math.round(got[v.name].tap)} busy ${got[v.name].busy}%`).join(' | ')}`);
  }
  await browser.close(); stop();

  // ---------- the table ----------
  const METRICS = [['fcp', 'FCP ms', BUDGETS.fcp], ['lcp', 'LCP ms', BUDGETS.lcp], ['before', 'Long tasks before load ms', null], ['longTasks', 'Long tasks 0-8 s after load ms', BUDGETS.longTasks],
    ['restOver20', 'Frames over 20 ms at rest %', null], ['scrollOver20', 'Scroll frames over 20 ms %', BUDGETS.scrollOver20], ['tap', 'Tap, slowest event ms', BUDGETS.tap], ['cpuRest', 'Processor at rest, cores', BUDGETS.cpuRest],
    ...(TURNS ? [['turnWorst', 'Turn: longest frame ms', null], ['turnOver50', 'Turn: frames over 50 ms (of 8 turns)', null], ['turnOver20', 'Turn: frames over 20 ms %', null]] : [])];
  const ref = variants[0], report = { when: new Date().toISOString(), dir: DIR, base: BASE_DIR, pairs: PAIRS, throttle: THROTTLE, pages: {} };
  const f = x => Number.isFinite(x) ? (Math.abs(x) < 10 ? x.toFixed(2) : String(Math.round(x))) : '-';
  for (const path of PAGES) {
    const rs = rows[path], out = report.pages[path] = { busy: median(rs.flatMap(r => Object.values(r).map(m => m.busy))), metrics: {} };
    console.log(`\n${path}  (${rs.length} pairs, machine ${out.busy} % busy at the median)`);
    for (const v of variants.slice(1)) for (const [k, label, budget] of METRICS) {
      const xs = rs.filter(r => Number.isFinite(r[v.name][k]) && Number.isFinite(r[ref.name][k]));
      if (!xs.length) continue;
      const p = paired(xs.map(r => r[v.name][k] - r[ref.name][k])), res = budget === null ? '' : verdict(p, budget);
      out.metrics[`${v.name}:${k}`] = { ref: median(xs.map(r => r[ref.name][k])), val: median(xs.map(r => r[v.name][k])), ...p, budget, verdict: res };
      console.log(`${label} | ${ref.name} ${f(median(xs.map(r => r[ref.name][k])))} | ${v.name} ${f(median(xs.map(r => r[v.name][k])))} | diff ${f(p.med)} (${f(p.lo)} to ${f(p.hi)}), worse in ${p.worse}/${p.n}${budget === null ? '' : ` | budget +${budget} | ${res}`}`);
    }
  }
  if (OUT) writeFileSync(OUT, JSON.stringify(report, null, 1));
}
