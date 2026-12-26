// Bake step: copies the PUBLISHED real catalogue (published snapshots, shop switches and the photos they name) from D1
// into .real/ (git-ignored), so scripts/build.ts can pre-build every page. Read-only: it runs SELECT queries only.
//
//   node scripts/pull-real.ts                         remote D1 (the live database); needs `wrangler login` once
//   node scripts/pull-real.ts --local [--persist-to=D:/.tmp/ws1-d1]   local D1 (wrangler dev --local), for tests
//   node scripts/pull-real.ts --sqlite=<file>          a D1 copy in a plain SQLite file (node:sqlite), for tests and
//                                                     scripts/load-product.ts dry runs; no wrangler needed
//   --out=<dir>   where to write (default .real)
//
// Output: <out>/catalogue.json { pulledAt, source, version, settings, designs[] } and <out>/media/<photo id>[-thumb|-swatch|-zoom].<ext>.
// `settings` is the shop_settings row (core/shop-settings.ts: samplesOnShop, heroSeconds, season, star/panel flags),
// defaults when the table does not exist yet; `settingsUpdated` is when the owner last saved them (the shop compares it with
// the state a browser remembers from GET /api/shop-state). Designs come in reference order (LSV-000001 first).
// It also writes <out>/delivery.json (contract C2): the owners' delivery settings and price table as GET /api/delivery/config
// gives them, with `confirmed` (their tick "delivery prices confirmed"); the build cleans it with core/shipping.ts.
// Only published snapshots are read (an allowlist built by core/design.ts publicDesign()): drafts, purchase prices,
// suppliers and design/colour numbers never leave D1. Photos already pulled are kept (a photo id never changes content).
import { spawnSync } from 'node:child_process';
import { DatabaseSync } from 'node:sqlite';
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { extOf, productIdOf, type PublishedDesign, type PubPhoto, type Rendition } from '../src/core/design.ts';
import { xmasSkips } from '../src/core/xmas.ts';
import { parseShopSettings } from '../src/core/shop-settings.ts';
import { tickOn } from '../src/core/shipping.ts';
import { clearanceSince, vetClearanceRows } from '../src/worker/prices.ts';

const arg = (k: string, d = '') => process.argv.find(a => a.startsWith(`--${k}=`))?.slice(k.length + 3) || d;
const SQLITE = arg('sqlite'), LOCAL = process.argv.includes('--local'), PERSIST = arg('persist-to'), OUT = resolve(arg('out', '.real')), DB = 'linore-demo-chats';
const CACHE = process.env.npm_config_cache || 'D:/.npm-cache';
const SIZES: Rendition[] = ['thumb', 'swatch', 'zoom', 'tile'];
const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** wrangler's own CLI file in the npx cache: run with node directly (no cmd.exe quoting on Windows). */
function wrangler(): string {
  const find = () => {
    const root = join(CACHE, '_npx');
    if (!existsSync(root)) return '';
    const found = readdirSync(root).map(d => join(root, d, 'node_modules', 'wrangler')).filter(d => existsSync(join(d, 'package.json')))
      .map(d => ({ d, v: String(JSON.parse(readFileSync(join(d, 'package.json'), 'utf8')).version) })).filter(x => x.v.startsWith('4.'))
      .sort((a, b) => b.v.localeCompare(a.v, 'en', { numeric: true }));
    return found.length ? join(found[0].d, 'bin', 'wrangler.js') : '';
  };
  let js = find();
  if (!js) { spawnSync(process.platform === 'win32' ? 'npx.cmd' : 'npx', ['--yes', 'wrangler@4', '--version'], { stdio: 'inherit', shell: process.platform === 'win32', env: { ...process.env, npm_config_cache: CACHE } }); js = find(); }
  if (!js) throw new Error('wrangler 4 not found: run  npx.cmd --yes wrangler@4 --version  once');
  return js;
}
const WRANGLER = SQLITE ? '' : wrangler();
const lite = SQLITE ? new DatabaseSync(resolve(SQLITE), { readOnly: true }) : null;
function query<T>(sql: string): T[] {
  if (lite) return lite.prepare(sql).all().map(r => ({ ...r }) as T);
  if (/["%]/.test(sql)) throw new Error('query text must not contain " or %');
  const r = spawnSync(process.execPath, [WRANGLER, 'd1', 'execute', DB, LOCAL ? '--local' : '--remote', ...(PERSIST ? ['--persist-to', PERSIST] : []), '--json', '--command', sql],
    { encoding: 'utf8', maxBuffer: 512 * 1024 * 1024, env: { ...process.env, npm_config_cache: CACHE, WRANGLER_SEND_METRICS: 'false' } });
  const text = r.stdout || '', at = text.indexOf('[');
  let parsed: { results?: T[]; success?: boolean }[] | null = null;
  try { parsed = at >= 0 ? JSON.parse(text.slice(at)) : null; } catch { parsed = null; }
  if (r.status !== 0 || !parsed?.[0]) {
    const why = (r.stderr || text).split('\n').filter(Boolean).slice(-6).join('\n');
    throw new Error(`D1 query failed${LOCAL ? '' : ' (sign in once with: npx.cmd --yes wrangler@4 login)'}:\n${why}`);
  }
  return parsed[0].results || [];
}
const list = (ids: string[]) => ids.map(id => `'${id}'`).join(',');

const t0 = Date.now();
// tables that may not exist yet (a fresh database, or before the admin first saves the shop settings)
const tables = new Set(query<{ name: string }>("SELECT name FROM sqlite_master WHERE type = 'table'").map(r => r.name));
const rows = !tables.has('apparel_designs') ? [] : query<{ published: string }>("SELECT published FROM apparel_designs WHERE published IS NOT NULL AND json_extract(draft, '$.archived') IS NULL ORDER BY updated DESC LIMIT 200");
// item numbers: AT-000001 (contract C7) and the older prefix, in number order
const refNo = (d: PublishedDesign) => { const m = /^[A-Z]{2,3}-(\d+)$/.exec(d.ref || ''); return m ? Number(m[1]) : Number.MAX_SAFE_INTEGER; };
const designs = rows.map(r => JSON.parse(r.published) as PublishedDesign).sort((a, b) => refNo(a) - refNo(b) || (a.publishedAt || '').localeCompare(b.publishedAt || ''));
const settingsRow = tables.has('shop_settings') ? query<{ json: string; updated: string }>('SELECT json, updated FROM shop_settings WHERE id = 1')[0] : undefined;
const settings = parseShopSettings(settingsRow?.json ?? null), settingsUpdated = settingsRow?.updated || '';
// the owner's one-click removal of the demonstration data (worker/demo-data.ts): from then on the build writes the
// browser's starting copy without the made-up business (scripts/build.ts, data/sandbox-seed.json)
const demoRemovedAt = tables.has('demo_removals') ? query<{ at: string }>('SELECT at FROM demo_removals ORDER BY at DESC LIMIT 1')[0]?.at || '' : '';
// the Christmas price (core/xmas.ts): the fabrics whose entered cost is above it keep their normal price. Only their ids
// leave the database (never a cost).
const xmasSkip = !settings.xmasPrice || !tables.has('apparel_designs') ? [] : xmasSkips(query<{ published: string; cost: number | null }>("SELECT published, json_extract(draft, '$.costMinor') AS cost FROM apparel_designs WHERE published IS NOT NULL AND json_extract(draft, '$.archived') IS NULL LIMIT 200")
  .map(r => { const d = JSON.parse(r.published) as PublishedDesign; return { id: productIdOf(d), entered: d.priceMinor, costMinor: typeof r.cost === 'number' ? r.cost : null }; }), settings.xmasPrice, settings.costChecked);
// the Déstockage (core/clearance.ts) as the shop applies it today, vetted with the Worker's own rule from the same records (each
// fabric below its normal price, never under cost, its crossed-out price only when the 30-day rule allows it). Only the public
// list leaves the database (ids, clearance prices, colours, an allowed earlier price): never a cost or the owner's tick.
const clearance = !settings.clearance?.length || !tables.has('apparel_designs') ? [] : vetClearanceRows(settings,
  query<{ id: string; reference: string | null; published: string; draft: string }>("SELECT id, reference, published, json_object('costMinor', json_extract(draft, '$.costMinor')) AS draft FROM apparel_designs WHERE published IS NOT NULL AND json_extract(draft, '$.archived') IS NULL ORDER BY updated DESC LIMIT 200"),
  tables.has('price_history') ? query<{ product_id: string; day: string; minor: number; real: number; promo: number }>(`SELECT product_id, day, minor, real, promo FROM price_history WHERE day >= '${clearanceSince(settings)}' ORDER BY day`) : []);
const version = tables.has('apparel_seq') ? query<{ value: number }>("SELECT value FROM apparel_seq WHERE name = 'published'")[0]?.value || 0 : 0;

// delivery (contract C2): the settings and the price table, read-only. `confirmed` is true only when the owners ticked it:
// in the settings document, or in a row of its own named 'confirmed' (whichever package A's admin writes).
let delivery: { settings: unknown; prices: unknown[]; confirmed: boolean } | null = null;
if (tables.has('delivery_config') && tables.has('delivery_prices')) {
  const conf = query<{ key: string; value: string }>("SELECT key, value FROM delivery_config WHERE key IN ('settings', 'confirmed')");
  const get = (k: string): unknown => { try { return JSON.parse(conf.find(r => r.key === k)?.value || 'null'); } catch { return null; } };
  const ds = get('settings') as { confirmed?: unknown } | null, own = get('confirmed') as { confirmed?: unknown } | boolean | null;
  const prices = query<{ id: string; service: string; zone: string; max_grams: number; price_minor: number; valid_from: string; note: string | null }>('SELECT id, service, zone, max_grams, price_minor, valid_from, note FROM delivery_prices ORDER BY service, zone, valid_from, max_grams')
    .map(r => ({ id: r.id, service: r.service, zone: r.zone, maxGrams: r.max_grams, priceMinor: r.price_minor, validFrom: r.valid_from, ...(r.note ? { note: r.note } : {}) }));
  delivery = { settings: ds, prices, confirmed: ds?.confirmed === true || tickOn(own) };
}
// a snapshot whose lists are not lists (SQLite 3.54 stored them as text until the seed wrapped its subqueries in json(),
// 22 Dec 2026) stops here with its name, before anything is written
for (const d of designs) {
  const what = !Array.isArray(d.colours) ? 'colours' : d.colours.some(c => !Array.isArray(c.images)) ? 'images' : '';
  if (what) { console.error(`pull-real: the published snapshot of ${d.ref || d.id} (${d.name}) is damaged: its ${what} are not a list. Publish the fabric again from the admin, or run the seed again; nothing was written.`); process.exit(1); }
}
// every photo a snapshot names, with its size and renditions (older snapshots may lack them)
const photos = new Map<string, PubPhoto>();
for (const d of designs) for (const c of d.colours) {
  const main = c.photo || (c.original ? { id: c.original } : null);
  for (const p of [main, ...c.images]) if (p && ID.test(p.id)) photos.set(p.id, p);
}
const ids = [...photos.keys()];
type MediaRow = { photo: string; size: string; mime: string; w: number; h: number; bytes: number };
const meta: MediaRow[] = [];
for (let i = 0; i < ids.length; i += 80) {
  const part = ids.slice(i, i + 80);
  const mimes = query<{ id: string; mime: string }>(`SELECT id, mime FROM apparel_photo WHERE id IN (${list(part)})`);
  const sized = tables.has('apparel_media') ? query<MediaRow>(`SELECT photo, size, mime, w, h, bytes FROM apparel_media WHERE photo IN (${list(part)})`) : [];
  for (const m of mimes) if (!sized.some(s => s.photo === m.id && s.size === '')) sized.push({ photo: m.id, size: '', mime: m.mime, w: 0, h: 0, bytes: 900_000 });
  meta.push(...sized);
}
for (const p of photos.values()) {
  const main = meta.find(m => m.photo === p.id && m.size === '');
  if (main) { p.m = main.mime; if (main.w) { p.w = main.w; p.h = main.h; } }
  for (const s of SIZES) { const r = meta.find(m => m.photo === p.id && m.size === s); if (r) (p.r ||= {})[s] = { w: r.w, h: r.h, m: r.mime }; }
}
// files to fetch: the photo itself plus the renditions the shop uses
mkdirSync(join(OUT, 'media'), { recursive: true });
const wanted = meta.filter(m => m.size === '' || (SIZES as string[]).includes(m.size)).map(m => ({ key: m.size ? `${m.photo}~${m.size}` : m.photo, file: `${m.photo}${m.size ? '-' + m.size : ''}.${extOf(m.mime)}`, bytes: m.bytes }));
const missing = wanted.filter(w => !existsSync(join(OUT, 'media', w.file)));
let fetched = 0;
for (let i = 0; i < missing.length;) {
  const batch: typeof missing = [];
  for (let size = 0; i < missing.length && (batch.length === 0 || size + missing[i].bytes < 2_500_000) && batch.length < 40; i++) { batch.push(missing[i]); size += missing[i].bytes; }
  const parts = query<{ id: string; part: number; data: string }>(`SELECT id, part, data FROM apparel_photo_data WHERE id IN (${list(batch.map(b => b.key))}) ORDER BY id, part`);
  for (const b of batch) {
    const data = parts.filter(p => p.id === b.key).sort((x, y) => x.part - y.part).map(p => p.data).join('');
    if (!data) throw new Error(`photo data missing for ${b.key}`);
    writeFileSync(join(OUT, 'media', b.file), Buffer.from(data, 'base64'));
    fetched++;
  }
}
// photos no published snapshot names any more are removed from the bake
const keep = new Set(wanted.map(w => w.file));
for (const f of readdirSync(join(OUT, 'media'))) if (!keep.has(f)) rmSync(join(OUT, 'media', f));
writeFileSync(join(OUT, 'catalogue.json'), JSON.stringify({ pulledAt: new Date().toISOString(), source: SQLITE ? 'sqlite' : LOCAL ? 'local' : 'remote', version, settings, ...(settingsUpdated ? { settingsUpdated } : {}), ...(xmasSkip.length ? { xmasSkip } : {}), ...(clearance.length ? { clearance } : {}), ...(demoRemovedAt ? { demoRemovedAt } : {}), designs }, null, 1));
if (delivery && delivery.prices.length) writeFileSync(join(OUT, 'delivery.json'), JSON.stringify(delivery, null, 1)); else rmSync(join(OUT, 'delivery.json'), { force: true });
const bytes = readdirSync(join(OUT, 'media')).reduce((a, f) => a + statSync(join(OUT, 'media', f)).size, 0);
console.log(`pulled ${designs.length} published designs (${designs.reduce((a, d) => a + d.colours.length, 0)} colourways), samplesOnShop ${settings.samplesOnShop}, delivery ${delivery?.prices.length ? `${delivery.prices.length} price rows, ${delivery.confirmed ? 'confirmed' : 'not confirmed'}` : 'defaults'}, ${keep.size} media files (${fetched} new, ${(bytes / 1048576).toFixed(1)} MB) -> ${OUT} in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
