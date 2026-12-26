// One loader for every prepared product (release of 10 Dec 2026). It reads an intake folder (the private folder a product
// intake prepared: a seed spec, the renditions of scripts/real-media.py, LOAD.md, the bolt pictures) and writes the product
// exactly the way the shop stores products today: scripts/seed-real.ts makes the SQL (drafts with the private purchase
// price, the public allowlisted snapshot, photos and renditions in D1, item numbers from D1's own sequence).
//
//   node scripts/load-product.ts --intake=<folder> [--facts=<facts.json>] [--draft | --update [--publish]] [--sqlite=<D1 copy.sqlite>]
//        [--work=<dir>] [--apply [--backup=<D1 export .sql>]]
//
// - DRY RUN BY DEFAULT: nothing is written to any database. It prints exactly what it would write (each product, its item
//   number, family, width, entered and shown price, its private cost, every colour with its item number and stock, draft or
//   published, the statement count) and leaves the SQL in --work (default D:/.tmp/load-product/<intake name>) for review.
// - --apply with --sqlite: runs the SQL on that local D1 copy (tests, rehearsal on an export).
// - --apply without --sqlite: the live D1 (wrangler d1 execute --remote). Refused unless --backup names a D1 export made in
//   the last hour (a .sql file holding the apparel_designs table), so a load can always be undone.
// - Item numbers come next in line from D1's sequence at load time, never AT-000001 to AT-000009 again.
// - Stock: every colour { status: "in", maxCm: 4000 } on the shop (orderable up to one roll; no quantity is ever public).
// - The purchase price stays in the private draft (seed-real.ts refuses a snapshot that would carry it).
// - --update [--publish]: rewrites a product already loaded that nobody edited in the admin since (seed-real.ts --update);
//   with --publish, such a product still a draft goes on the shop (18 Dec 2026: widths came after the drafts).
// - --draft: the product goes in as a draft only (no published snapshot, catalogue version untouched). The admin lists it;
//   scripts/pull-real.ts and the build skip it (they read published, non-archived snapshots only) until it is published.
// - --facts: what the owner said that the spec does not hold, e.g. one fabric in two widths becomes two products:
//   { "family": "popeline", "products": [ { "key": "popeline-110", "name": "Popeline 110 cm", "widthCm": 110, "priceMinor": 200,
//     "costMinor": 4321 }, { "key": "popeline-150", "name": "Popeline 150 cm", "widthCm": 150, "priceMinor": 300, "costMinor": 4444 } ] }
//   Each product takes every colour of the spec's design. Facts may also set material, type, family, nameI18n per product.
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { basename, dirname, isAbsolute, join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { createHash } from 'node:crypto';
import { normalMinor } from '../src/core/pricing.ts';
import { itemNumber, colourNumber } from '../src/core/item-number.ts';

export type Facts = { family?: string; material?: string; type?: string; markupPct?: number;
  products?: { key: string; name: string; nameI18n?: Record<string, string>; widthCm?: number; priceMinor?: number; costMinor?: number; material?: string; type?: string; family?: string }[] };
type SpecDesign = { key: string; name: string; nameI18n?: Record<string, string>; colours: { name: string; nameI18n?: Record<string, string>; colourNo?: string; photo?: string; crop?: number[] }[]; [k: string]: unknown };
type Spec = { namespace: string; date: string; models?: string; defaults: Record<string, unknown> & { stock?: Record<string, unknown> }; designs: SpecDesign[]; [k: string]: unknown };

const arg = (k: string, d = '') => process.argv.find(a => a.startsWith(`--${k}=`))?.slice(k.length + 3) || d;
const has = (k: string) => process.argv.includes(`--${k}`);

/** What the intake folder holds (for the « not ready » report). */
export function inventory(dir: string) {
  const count = (sub: string, re: RegExp) => existsSync(join(dir, sub)) ? readdirSync(join(dir, sub)).filter(f => re.test(f)).length : 0;
  const specs = readdirSync(dir).filter(f => f.endsWith('.spec.json'));
  return { specs, load: existsSync(join(dir, 'LOAD.md')), photos: count('src', /\.(jpe?g|png|webp)$/i), bolts: count('product', /^(?!.*-tile\.)[\w-]+\.(jpe?g|png|webp)$/i),
    tiles: count('product', /-tile\.(jpe?g|png|webp)$/i), renditions: existsSync(join(dir, 'out', 'media.json')) };
}

/** The spec the shop's seed reads, with the owner's facts applied: absolute paths (it is written outside the intake folder),
 * every colour « in » (orderable until marked « Épuisé »), and one design per product of the facts. */
export function normaliseSpec(spec: Spec, specDir: string, facts: Facts = {}): Spec {
  const abs = (p: string) => isAbsolute(p) ? p : join(specDir, p);
  const out: Spec = JSON.parse(JSON.stringify(spec));
  out.defaults = { ...out.defaults, stock: { mode: 'untracked', status: 'in' } };
  for (const k of ['family', 'material', 'type'] as const) if (facts[k]) out.defaults[k] = facts[k];
  if (out.models) out.models = abs(out.models);
  for (const d of out.designs) for (const c of d.colours) if (c.photo) c.photo = abs(c.photo);
  for (const d of out.designs) for (const m of [d.model as { file?: string } | undefined]) if (m?.file) m.file = abs(m.file);
  if (facts.products?.length) {
    if (out.designs.length !== 1) throw new Error('facts.products splits ONE design into products (one per width): this spec has ' + out.designs.length);
    const [d] = out.designs;
    out.designs = facts.products.map(p => ({ ...JSON.parse(JSON.stringify(d)), key: p.key, mediaKey: String(d.mediaKey || d.key), name: p.name, ...(p.nameI18n ? { nameI18n: p.nameI18n } : {}),
      ...(p.widthCm ? { widthCm: p.widthCm } : {}), ...(p.priceMinor ? { priceMinor: p.priceMinor } : {}), ...(p.costMinor ? { costMinor: p.costMinor } : {}),
      ...(p.material ? { material: p.material } : {}), ...(p.type ? { type: p.type } : {}), ...(p.family ? { family: p.family } : {}) }));
  }
  return out;
}

/** The next design number in D1 (same rule as seed-real.ts and the admin): above every number given. 0 without a copy
 * (the live D1 decides at load time). AT-000001 to AT-000009 are never given again: a database whose next number would be
 * 9 or less is not the shop's (numberProblem). */
export function nextNumber(db: DatabaseSync | null): number {
  if (!db) return 0;
  const has = (t: string) => !!db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?").get(t);
  const seq = has('apparel_seq') ? Number((db.prepare("SELECT value FROM apparel_seq WHERE name = 'design'").get() as { value?: number } | undefined)?.value) || 0 : 0;
  const top = has('apparel_designs') ? Number((db.prepare("SELECT MAX(CAST(substr(reference, instr(reference, '-') + 1) AS INTEGER)) AS n FROM apparel_designs WHERE reference LIKE 'AT-%' OR reference LIKE 'LSV-%'").get() as { n?: number } | undefined)?.n) || 0 : 0;
  return Math.max(seq, top) + 1;
}
export const numberProblem = (next: number) => next && next <= 9 ? `this database would give AT-00000${next} again: AT-000001 to AT-000009 are never reused (is it a copy of the shop's D1?)` : null;
const designExists = (db: DatabaseSync | null, id: string) => { try { return !!db?.prepare('SELECT 1 FROM apparel_designs WHERE id = ?').get(id); } catch { return false; } };

/** The plan in plain words: what the SQL writes, product by product. */
export function planText(spec: Spec, sqlFile: string, statements: number, start: number, draft: boolean, ids: string[], exists: (id: string) => boolean, markupPct = 25): string {
  const D = spec.defaults, eur = (m: number) => (m / 100).toFixed(2).replace('.', ',') + ' €';
  const lines: string[] = [];
  let n = start;
  spec.designs.forEach((d, i) => {
    const id = ids[i], again = exists(id), ref = again ? '(already in D1: left as it is, insert-only)' : n ? itemNumber(n++) : `next free number at load time (#${i + 1} of this load)`;
    const price = Number(d.priceMinor ?? D.priceMinor) || 0, cost = Number(d.costMinor ?? D.costMinor) || 0;
    lines.push(`PRODUCT ${d.name}  [${d.key}]  id ${id}`,
      `  item number  ${ref}${draft ? '  DRAFT (admin only; not on the shop until published)' : '  PUBLISHED (on the shop at the next pull-real + build + deploy; live overlay at once)'}`,
      `  family ${String(d.family ?? D.family ?? '-')} · type ${String(d.type ?? D.type)} · material ${String(d.material ?? D.material)} · width ${String(d.widthCm ?? D.widthCm)} cm · composition ${String(D.composition || '(not confirmed: none shown)')}`,
      `  entered price ${eur(price)}/m · shown ${eur(normalMinor(price, markupPct))}/m (+${markupPct} %) · cost ${eur(cost)}/m PRIVATE (draft only, never public)`,
      `  ${d.colours.length} colours, each stock { status: "in", maxCm: 4000 } on the shop:`,
      ...d.colours.map((c, j) => `    ${again ? '-' : n ? colourNumber(ref, j + 1) : `-${String(j + 1).padStart(2, '0')}`}  ${c.name}${c.colourNo ? `  (supplier no. ${c.colourNo}, private)` : ''}${c.nameI18n ? `  ${['en', 'es', 'de', 'it', 'ar'].map(l => c.nameI18n![l] || '?').join(' / ')}` : ''}`));
  });
  lines.push(`SQL ${sqlFile}: ${statements} statements${draft ? ' (draft: catalogue version unchanged)' : ' (catalogue version +1)'}`);
  return lines.join('\n');
}

/** The design id seed-real.ts gives a key (stable from the spec's namespace). */
export const designUuid = (namespace: string, key: string) => {
  const h = createHash('sha256').update([namespace, 'design', key].join('|')).digest('hex');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-5${h.slice(13, 16)}-${(8 + (parseInt(h[16], 16) & 3)).toString(16)}${h.slice(17, 20)}-${h.slice(20, 32)}`;
};

/** Runs SQL statements (one per line, as seed-real.ts writes them) on a SQLite D1 copy, in one transaction. */
export function applySqlite(file: string, sql: string) {
  const db = new DatabaseSync(file);
  db.exec('BEGIN');
  try { for (const s of sql.split('\n').filter(x => x.trim())) db.exec(s); db.exec('COMMIT'); } catch (e) { db.exec('ROLLBACK'); throw e; } finally { db.close(); }
}
/** A live load needs a fresh D1 export: a .sql file made in the last hour that holds the catalogue table. */
export function backupProblem(file: string, now = Date.now()): string | null {
  if (!file) return 'a live load needs --backup=<the D1 export made just before> (npx.cmd --yes wrangler@4 d1 export linore-demo-chats --remote --output=...)';
  if (!existsSync(file)) return `backup ${file} does not exist`;
  const st = statSync(file);
  if (now - st.mtimeMs > 3600_000) return `backup ${file} is older than one hour: export D1 again`;
  if (st.size < 1000 || !readFileSync(file, 'utf8').slice(0, 5_000_000).includes('apparel_designs')) return `backup ${file} does not look like a D1 export (no apparel_designs table)`;
  return null;
}

function main() {
  const intake = resolve(arg('intake'));
  if (!arg('intake') || !existsSync(intake)) { console.error('usage: node scripts/load-product.ts --intake=<folder> [--facts=<file>] [--draft | --update [--publish]] [--sqlite=<file>] [--apply [--backup=<file>]]'); process.exit(1); }
  const name = basename(intake), inv = inventory(intake), draft = has('draft'), update = has('update'), publish = has('publish'), apply = has('apply'), sqlite = arg('sqlite');
  if ((publish && !update) || (draft && update)) { console.error('--publish goes with --update, and --draft (a new product) does not'); process.exit(1); }
  const facts: Facts = arg('facts') ? JSON.parse(readFileSync(resolve(arg('facts')), 'utf8')) : {};
  const specFile = arg('spec') ? resolve(arg('spec')) : inv.specs.length === 1 ? join(intake, inv.specs[0]) : '';
  console.log(`INTAKE ${intake}\n  ${inv.photos} owner photos · ${inv.bolts} bolt pictures · ${inv.tiles} 3D tiles · spec ${inv.specs.join(', ') || 'none'} · renditions ${inv.renditions ? 'yes' : 'no'} · LOAD.md ${inv.load ? 'yes' : 'no'}`);
  const missing = [!specFile && 'a seed spec (<name>.spec.json: names, colour numbers, facts; the intake tools build_spec)', !inv.renditions && 'the renditions (python scripts/real-media.py <spec> <intake>/out)',
    inv.bolts === 0 && 'the bolt pictures (product/<name>-NN.jpg)'].filter(Boolean) as string[];
  if (missing.length) { console.log(`NOT READY: missing ${missing.join('; ')}. Nothing was written.`); process.exit(apply ? 2 : 0); }
  const spec = JSON.parse(readFileSync(specFile, 'utf8')) as Spec;
  const work = resolve(arg('work', join('D:/.tmp/load-product', name)));
  mkdirSync(work, { recursive: true });
  const norm = normaliseSpec(spec, dirname(specFile), facts), normFile = join(work, 'load.spec.json'), sqlFile = join(work, draft ? 'load-draft.sql' : update ? 'load-update.sql' : 'load.sql');
  writeFileSync(normFile, JSON.stringify(norm, null, 1));
  try { execFileSync(process.execPath, ['--no-warnings', 'scripts/seed-real.ts', `--spec=${normFile}`, `--media=${join(intake, 'out')}`, `--out=${sqlFile}`, ...(draft ? ['--draft'] : []), ...(update ? ['--update'] : []), ...(publish ? ['--publish'] : [])], { stdio: 'pipe' }); }
  catch (e) {
    // the seed refused the intake (renditions out of date, a colour without a picture...): say why in one line
    const why = String((e as { stderr?: Buffer }).stderr || e).split(/\r?\n/).reverse().find(l => /^\w*Error: /.test(l))?.replace(/^\w*Error: /, '') || 'the seed failed';
    console.log(`NOT READY: ${why}. Nothing was written.`); process.exit(apply ? 2 : 0);
  }
  const sql = readFileSync(sqlFile, 'utf8'), count = sql.split('\n').filter(x => x.trim()).length;
  const db = sqlite && existsSync(sqlite) ? new DatabaseSync(resolve(sqlite), { readOnly: true }) : null;
  const ids = norm.designs.map(d => designUuid(norm.namespace, d.key));
  const next = nextNumber(db), bad = numberProblem(next);
  console.log(planText(norm, sqlFile, count, next, draft, ids, id => designExists(db, id), facts.markupPct ?? 25));
  if (update) console.log(publish ? 'MODE --update --publish: a product already loaded and not edited in the admin gets the new draft and snapshot; if it is still a draft it goes on the shop (an archived one stays off).'
    : 'MODE --update: a product already loaded and not edited in the admin gets the new draft and snapshot; a draft stays a draft, a product off the shop stays off.');
  if (bad) { console.error(`REFUSED: ${bad}. Nothing was written.`); db?.close(); process.exit(apply ? 5 : 0); }
  db?.close();
  if (!apply) { console.log('DRY RUN: nothing was written to any database. Add --apply (with --sqlite=<copy>, or --backup=<fresh D1 export> for the live D1).'); return; }
  if (sqlite) { applySqlite(resolve(sqlite), sql); console.log(`APPLIED to the local copy ${sqlite}.`); return; }
  const why = backupProblem(arg('backup') ? resolve(arg('backup')) : '');
  if (why) { console.error(`REFUSED: ${why}. Nothing was written.`); process.exit(3); }
  const r = spawnSync(process.platform === 'win32' ? 'npx.cmd' : 'npx', ['--yes', 'wrangler@4', 'd1', 'execute', 'linore-demo-chats', '--remote', '--yes', `--file=${sqlFile}`], { stdio: 'inherit', shell: process.platform === 'win32' });
  if (r.status !== 0) { console.error('the live load failed: check the output above; the backup is ' + arg('backup')); process.exit(4); }
  console.log('APPLIED to the live D1. Next: node scripts/pull-real.ts, node scripts/build.ts, npm test, the browser journeys, deploy.');
}
if (process.argv[1] && resolve(process.argv[1]) === resolve(import.meta.filename)) main();
