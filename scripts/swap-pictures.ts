// Puts new pictures on colours that are already on the shop: each colour's product picture (its bolt) and its model
// pictures, made by the private studio tools (remake of 27 Dec 2026: the owner found the earlier pictures « fake »).
// Nothing else changes: names, prices, stock, numbers, colour dots, colour order and every text stay as they are.
//
//   node scripts/swap-pictures.ts --manifest=<swap.json> [--sqlite=<D1 copy.sqlite>] [--work=<dir>] [--apply [--backup=<D1 export .sql>]]
//   node scripts/swap-pictures.ts --manifest=<swap.json> [--sqlite=<D1 copy.sqlite>] --verify
//   node scripts/swap-pictures.ts --manifest=<swap.json> [--sqlite=<D1 copy.sqlite>] --drop-old [--apply [--backup=<D1 export .sql>]]
//
// - DRY RUN BY DEFAULT: it reads the colours as they are today, checks the manifest against them and against the gate,
//   prints the plan and leaves swap.sql and undo.sql in --work (default D:/.tmp/swap-pictures/<round>).
// - --apply with --sqlite: runs swap.sql on that local D1 copy (rehearsal on an export, tests).
// - --apply without --sqlite: the live D1 (wrangler d1 execute --remote). Refused unless --backup names a D1 export made
//   in the last hour. From that moment the shop shows the new pictures (the live catalogue overlay reads D1), so bake and
//   deploy right after: node scripts/pull-real.ts, the tests, scripts/deploy.cmd.
// - --verify: reads everything back (both snapshots, the photo rows, every size and byte count) and says what differs.
// - --fewer: a colour may lose a garment it shows today (no photograph of a real one in that cloth yet), never its last
//   model and never in another order; without it the garments must be exactly the ones shown today.
// - --regarment: a colour that shows models may wear other garments (the owner, 27 Dec 2026: any garment the cloth can
//   really make): each a garment the shop knows, none twice, at least one. A dyed colour still gets none.
// - --drop-old: once the swap is in place (--verify clean), deletes the pictures it replaced: the old bolt, the old models
//   and every other picture made from the old bolt, when no fabric names them any more. The owner said yes on 27 Dec 2026
//   (the database was at 359 MB of the plan's 500 MB). Dry run by default; live needs --backup. NOT undoable: after it the
//   round's undo.sql is void and the D1 export is the only way back.
//
// THE GATE (docs/PICTURES.md). A picture is loaded only when
// - its numbers passed: on the bolt's lit face and on each garment the cloth shows the colour of the colour's own tile
//   (CIEDE2000 in linear light, mean and median, at most GATE.deMax);
// - its shape is the shop's: the bolt 1200 x 1200 with a zoom of GATE.zoomMin px or more, a model picture 768 x 960;
// - the garments are the ones the colour shows today, in the same order, or with --fewer some of them, or with --regarment
//   other garments the shop knows (a printed fabric keeps a model, a dyed one stays bolt only: tests/printed-pictures.test.ts);
// - each garment photograph's scale was measured (qa.scale_checked): a print drawn too large is not our fabric;
// - the colour still shows the pictures the new ones were made to replace (nothing changed underneath);
// - every file is the file the studio measured (bytes and SHA-256), of the size the manifest says, within what the
//   Worker itself accepts for a rendition.
// One failure anywhere and nothing is written for any colour.
//
// A new picture gets a new id (a photo id never changes content; studio ids carry the version digit 8, the seed's 5, the
// admin's 4). The pictures they replace leave both snapshots and the old models are set « rejected », so no seed approves
// them again; --drop-old then deletes them. The design's « updated » moves to the time of the swap, so a later seed --update leaves it.
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { applySqlite, backupProblem } from './load-product.ts';
import { imageSize } from '../src/worker/designs.ts';
import { PHOTO_ORIGIN_DDL, PHOTO_TAG_DDL } from '../src/worker/design-facts.ts';
import { GARMENT_TAGS } from '../src/core/design.ts';

export const GATE = { deMax: 2, bolt: 1200, zoomMin: 1500, model: [768, 960] as const };
const SIZES = ['thumb', 'ai', 'swatch', 'zoom', 'tile'] as const;
type Size = typeof SIZES[number];
export type FileInfo = { path: string; w: number; h: number; mime: string; bytes: number; sha256: string };
export type SwapColour = {
  sku: string; design: string; colour: string;
  old: { original: string; images: string[] };
  bolt: { id: string; qa: { de_mean: number; de_median: number }; files: { display: FileInfo } & Partial<Record<Size, FileInfo>> };
  models: { id: string; garment: string; qa: { de_lit: number; de_cast: number; scale_checked?: boolean }; files: { display: FileInfo } & Partial<Record<Size, FileInfo>> }[];
};
export type Manifest = { round: string; made: string; colours: SwapColour[] };
export type DesignRow = { id: string; reference: string; draft: string; published: string | null; updated: string };
type Colour = { id: string; sku?: string; original?: string; photo?: unknown; images?: { id: string; garment?: string }[] };

const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const STUDIO_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-8[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const PART = 84_000, MAX_STATEMENT = 90_000;
const q = (s: string) => `'${s.replace(/'/g, "''")}'`;
const list = (ids: string[]) => ids.map(q).join(', ');
const same = (a: string[], b: string[]) => a.length === b.length && a.every((x, i) => x === b[i]);
const mimeOf = (b: Uint8Array) => b[0] === 255 && b[1] === 216 ? 'image/jpeg' : b[0] === 137 && b[1] === 80 ? 'image/png' : b[0] === 82 && b[1] === 73 && b[8] === 87 && b[9] === 69 ? 'image/webp' : '';

/** What is wrong with one file: it must be the file the studio measured, and one the Worker would accept. */
function fileProblems(f: FileInfo | undefined, what: string, size: 'display' | Size): string[] {
  if (!f) return [`${what} is missing from the manifest`];
  if (!existsSync(f.path)) return [`${what}: ${f.path} does not exist`];
  const b = readFileSync(f.path), dims = imageSize(b), out: string[] = [];
  if (b.length !== f.bytes || createHash('sha256').update(b).digest('hex') !== f.sha256) out.push(`${what} is not the file the studio measured (it changed since)`);
  if (mimeOf(b) !== f.mime) out.push(`${what} is ${mimeOf(b) || 'not a picture'}, the manifest says ${f.mime}`);
  if (!dims || dims.w !== f.w || dims.h !== f.h) out.push(`${what} is ${dims ? `${dims.w} x ${dims.h}` : 'unreadable'}, the manifest says ${f.w} x ${f.h}`);
  // the tile is the colour's own, already in D1 under the picture it leaves: its size is not ours to judge
  if (size !== 'tile') {
    const big = size === 'zoom';
    if (b.length > (big ? 1_500_000 : 600_000)) out.push(`${what} is ${b.length} bytes: too heavy`);
    if (dims && Math.max(dims.w, dims.h) > (big ? 2048 : 1600)) out.push(`${what} is too large (${dims.w} x ${dims.h})`);
    if (size === 'ai' && dims && (dims.w >= 512 || dims.h >= 512)) out.push(`${what} must stay under 512 px`);
  }
  return out;
}

/** The gate on one colour's new pictures (numbers, shapes, files). */
export function gateProblems(c: SwapColour): string[] {
  const out: string[] = [], num = (v: unknown) => typeof v === 'number' && Number.isFinite(v) ? v : Infinity;
  if (!STUDIO_ID.test(c.bolt.id) || c.models.some(m => !STUDIO_ID.test(m.id))) out.push('a picture id is not a studio id (version digit 8)');
  if (new Set([c.bolt.id, ...c.models.map(m => m.id)]).size !== 1 + c.models.length) out.push('two pictures share one id');
  if (Math.max(num(c.bolt.qa?.de_mean), num(c.bolt.qa?.de_median)) > GATE.deMax) out.push(`the bolt is not the cloth's colour (ΔE mean ${c.bolt.qa?.de_mean}, median ${c.bolt.qa?.de_median}, at most ${GATE.deMax})`);
  const d = c.bolt.files.display, z = c.bolt.files.zoom;
  if (d?.w !== GATE.bolt || d?.h !== GATE.bolt) out.push(`the bolt must be ${GATE.bolt} x ${GATE.bolt} (it is ${d?.w} x ${d?.h})`);
  if (!z || z.w < GATE.zoomMin || z.w !== z.h) out.push(`the bolt needs a square zoom of ${GATE.zoomMin} px or more`);
  for (const s of ['display', ...SIZES] as const) out.push(...fileProblems(c.bolt.files[s as Size], `bolt ${s}`, s));
  for (const m of c.models) {
    if (Math.max(num(m.qa?.de_lit), num(m.qa?.de_cast)) > GATE.deMax) out.push(`the ${m.garment} is not the cloth's colour (ΔE lit ${m.qa?.de_lit}, overall ${m.qa?.de_cast}, at most ${GATE.deMax})`);
    if (m.qa?.scale_checked !== true) out.push(`the ${m.garment}: the scale of its photograph was never measured, so the print's size is not proven`);
    if (m.files.display?.w !== GATE.model[0] || m.files.display?.h !== GATE.model[1]) out.push(`the ${m.garment} must be ${GATE.model[0]} x ${GATE.model[1]} (it is ${m.files.display?.w} x ${m.files.display?.h})`);
    for (const s of ['display', 'thumb', 'ai'] as const) out.push(...fileProblems(m.files[s as Size], `${m.garment} ${s}`, s));
    if (m.files.swatch || m.files.tile) out.push(`the ${m.garment} carries a swatch or a tile: only a bolt has them`);
  }
  return out;
}

const dim = (f: FileInfo) => ({ w: f.w, h: f.h, m: f.mime });
/** The picture as a published snapshot names it (core/design.ts pubPhoto: id, size, renditions in the seed's order). */
const pubPhoto = (id: string, files: SwapColour['bolt']['files']) => {
  const r = Object.fromEntries(SIZES.filter(s => files[s]).map(s => [s, dim(files[s]!)]));
  return { id, w: files.display.w, h: files.display.h, m: files.display.mime, ...(Object.keys(r).length ? { r } : {}) };
};

/** One photo's rows: its bytes in base64 parts, its sizes, then the row itself (last, as the seed does). */
function photoSql(sql: string[], id: string, design: string, variant: string, kind: 'original' | 'model', source: string, generated: boolean, files: SwapColour['bolt']['files']) {
  const store = (key: string, f: FileInfo) => {
    const b64 = readFileSync(f.path).toString('base64');
    let n = 0;
    for (let i = 0; i < b64.length; i += PART, n++) sql.push(`INSERT OR REPLACE INTO apparel_photo_data (id, part, data) VALUES (${q(key)}, ${n}, '${b64.slice(i, i + PART)}');`);
    sql.push(`DELETE FROM apparel_photo_data WHERE id = ${q(key)} AND part >= ${n};`);
  };
  const media = (size: string, f: FileInfo) => sql.push(`INSERT OR REPLACE INTO apparel_media (photo, size, mime, w, h, bytes) VALUES (${q(id)}, ${q(size)}, ${q(f.mime)}, ${f.w}, ${f.h}, ${f.bytes});`);
  store(id, files.display); media('', files.display);
  for (const s of SIZES) if (files[s]) { store(`${id}~${s}`, files[s]!); media(s, files[s]!); }
  sql.push(`INSERT OR REPLACE INTO apparel_photo (id, design, variant, kind, state, source, generated, mime, hash) VALUES (${[id, design, variant, kind, 'approved', source].map(q).join(', ')}, ${generated ? 1 : 0}, ${q(files.display.mime)}, ${q(files.display.sha256)});`);
}
const dataKeys = (id: string, files: SwapColour['bolt']['files']) => [id, ...SIZES.filter(s => files[s]).map(s => `${id}~${s}`)];

/** The SQL of a swap, the SQL that undoes it, and why it cannot be done (then both lists are empty). `states` holds the
 * review state of the pictures being replaced (for the undo); `now` becomes each design's « updated ». */
export function plan(m: Manifest, rows: DesignRow[], states: Map<string, string>, now: string, fewer = false, regarment = false) {
  const problems: string[] = [], done: string[] = [], report: string[] = [];
  const data: string[] = [], patch: string[] = [], back: string[] = [], added: { id: string; keys: string[] }[] = [], aside: string[] = [];
  const byId = new Map(rows.map(r => [r.id, r])), touched = new Map<string, string>();
  const seen = new Set<string>();
  for (const c of m.colours) {
    if (![c.design, c.colour, c.old?.original, ...(c.old?.images || [])].every(x => ID.test(String(x)))) { problems.push(`${c.sku}: the manifest names an id that is not one`); continue; }
    if (seen.has(c.colour)) { problems.push(`${c.sku}: the colour comes twice in the manifest`); continue; }
    seen.add(c.colour);
    const row = byId.get(c.design);
    if (!row) { problems.push(`${c.sku}: its fabric is not in the database`); continue; }
    if (!row.published) { problems.push(`${c.sku}: its fabric is a draft, not on the shop`); continue; }
    const draft = JSON.parse(row.draft) as { colours: Colour[] }, pub = JSON.parse(row.published) as { colours: Colour[] };
    const di = draft.colours.findIndex(x => x.id === c.colour), pi = pub.colours.findIndex(x => x.id === c.colour);
    if (di < 0 || pi < 0) { problems.push(`${c.sku}: the colour is not in the fabric's ${di < 0 ? 'draft' : 'published snapshot'}`); continue; }
    const dc = draft.colours[di], pc = pub.colours[pi], shown = pc.images || [];
    if (pc.original === c.bolt.id && dc.original === c.bolt.id && same(shown.map(i => i.id), c.models.map(x => x.id))) { done.push(c.sku); continue; }
    const bad = gateProblems(c);
    if (pc.sku !== c.sku) bad.push(`the database calls this colour ${pc.sku}`);
    if (pc.original !== c.old.original || dc.original !== c.old.original) bad.push('its product picture changed since the new one was made');
    if (!same(shown.map(i => i.id), c.old.images)) bad.push('its model pictures changed since the new ones were made');
    const today = shown.map(i => i.garment || '?'), brings = c.models.map(x => x.garment);
    // --fewer: some of today's garments, in today's order, and at least one
    const some = fewer && brings.length > 0 && brings.length < today.length && brings.every((g, k) => today.indexOf(g) >= 0 && (k === 0 || today.indexOf(g) > today.indexOf(brings[k - 1])));
    // --regarment: other garments, each one the shop knows, none twice, at least one; never a model for a dyed colour
    const other = regarment && today.length > 0 && brings.length > 0 && new Set(brings).size === brings.length && brings.every(g => (GARMENT_TAGS as readonly string[]).includes(g));
    if (!same(today, brings) && !some && !other) bad.push(`it shows ${today.join(' + ') || 'the bolt only'} today, the manifest brings ${brings.join(' + ') || 'the bolt only'}${!fewer && brings.length > 0 && brings.length < today.length ? ' (--fewer lets a colour lose a garment)' : ''}`);
    if (bad.length) { problems.push(...bad.map(b => `${c.sku}: ${b}`)); continue; }

    photoSql(data, c.bolt.id, c.design, c.colour, 'original', '', false, c.bolt.files);
    added.push({ id: c.bolt.id, keys: dataKeys(c.bolt.id, c.bolt.files) });
    for (const x of c.models) {
      photoSql(data, x.id, c.design, c.colour, 'model', c.bolt.id, true, x.files);
      data.push(`INSERT INTO apparel_photo_tag (photo, garment) VALUES (${q(x.id)}, ${q(x.garment)}) ON CONFLICT(photo) DO UPDATE SET garment = excluded.garment;`);
      added.push({ id: x.id, keys: dataKeys(x.id, x.files) });
    }
    const photo = JSON.stringify(pubPhoto(c.bolt.id, c.bolt.files));
    const images = JSON.stringify(c.models.map(x => ({ ...pubPhoto(x.id, x.files), kind: 'model', generated: true, garment: x.garment })));
    const at = (doc: string, i: number, key: string) => `json_extract(${doc}, '$.colours[${i}].${key}')`;
    const set = (from: string, to: string, ph: string, im: string) =>
      `UPDATE apparel_designs SET draft = json_set(draft, '$.colours[${di}].original', ${q(to)}), ` +
      `published = json_set(published, '$.colours[${pi}].original', ${q(to)}, '$.colours[${pi}].photo', json(${q(ph)}), '$.colours[${pi}].images', json(${q(im)})) ` +
      `WHERE id = ${q(c.design)} AND ${at('draft', di, 'id')} = ${q(c.colour)} AND ${at('draft', di, 'original')} = ${q(from)} ` +
      `AND ${at('published', pi, 'id')} = ${q(c.colour)} AND ${at('published', pi, 'original')} = ${q(from)};`;
    patch.push(set(c.old.original, c.bolt.id, photo, images));
    back.push(set(c.bolt.id, c.old.original, JSON.stringify(pc.photo ?? { id: c.old.original }), JSON.stringify(shown)));
    aside.push(...c.old.images);
    touched.set(c.design, row.updated);
    const gone = today.filter(g => !brings.includes(g));
    report.push(`${c.sku}  bolt ${c.old.original.slice(0, 8)} -> ${c.bolt.id.slice(0, 8)}${c.models.map(x => `, ${x.garment} ${(shown.find(s => s.garment === x.garment)?.id || '').slice(0, 8)} -> ${x.id.slice(0, 8)}`).join('')}${gone.length ? `, no longer shown: ${gone.join(' + ')}` : ''}`);
  }
  if (problems.length || !patch.length) return { sql: [] as string[], undo: [] as string[], report, problems, done };
  const bump = "INSERT INTO apparel_seq (name, value) VALUES ('published', 1) ON CONFLICT(name) DO UPDATE SET value = value + 1;";
  const sql = [...data, ...patch];
  if (aside.length) sql.push(`UPDATE apparel_photo SET state = 'rejected' WHERE id IN (${list(aside)});`);
  for (const id of touched.keys()) sql.push(`UPDATE apparel_designs SET updated = ${q(now)} WHERE id = ${q(id)};`);
  sql.push(bump);
  const undo = [...back];
  for (const st of new Set(aside.map(id => states.get(id) || 'approved'))) undo.push(`UPDATE apparel_photo SET state = ${q(st)} WHERE id IN (${list(aside.filter(id => (states.get(id) || 'approved') === st))});`);
  for (const [id, was] of touched) undo.push(`UPDATE apparel_designs SET updated = ${q(was)} WHERE id = ${q(id)} AND updated = ${q(now)};`);
  for (let i = 0; i < added.length; i += 40) {
    const part = added.slice(i, i + 40);
    undo.push(`DELETE FROM apparel_photo_tag WHERE photo IN (${list(part.map(a => a.id))});`, `DELETE FROM apparel_photo WHERE id IN (${list(part.map(a => a.id))});`,
      `DELETE FROM apparel_media WHERE photo IN (${list(part.map(a => a.id))});`, `DELETE FROM apparel_photo_data WHERE id IN (${list(part.flatMap(a => a.keys))});`);
  }
  undo.push(bump);
  const big = [...sql, ...undo].filter(s => Buffer.byteLength(s) >= MAX_STATEMENT);
  if (big.length) problems.push(`${big.length} statements are ${MAX_STATEMENT / 1000} KB or more (D1 refuses 100 KB)`);
  return big.length ? { sql: [], undo: [], report, problems, done } : { sql, undo, report, problems, done };
}

/** A database to read: a D1 copy in a SQLite file, or the live D1 through wrangler (as scripts/pull-real.ts reads it). */
export function reader(sqlite: string) {
  if (sqlite) {
    const db = new DatabaseSync(resolve(sqlite), { readOnly: true });
    return { query: <T>(s: string) => db.prepare(s).all().map(r => ({ ...r }) as T), close: () => db.close() };
  }
  const cache = process.env.npm_config_cache || 'D:/.npm-cache', root = join(cache, '_npx');
  const found = !existsSync(root) ? [] : readdirSync(root).map(d => join(root, d, 'node_modules', 'wrangler')).filter(d => existsSync(join(d, 'package.json')))
    .map(d => ({ d, v: String(JSON.parse(readFileSync(join(d, 'package.json'), 'utf8')).version) })).filter(x => x.v.startsWith('4.')).sort((a, b) => b.v.localeCompare(a.v, 'en', { numeric: true }));
  if (!found.length) throw new Error('wrangler 4 not found: run  npx.cmd --yes wrangler@4 --version  once');
  const js = join(found[0].d, 'bin', 'wrangler.js');
  return {
    query: <T>(s: string): T[] => {
      if (/["%]/.test(s)) throw new Error('query text must not contain " or %');
      const r = spawnSync(process.execPath, [js, 'd1', 'execute', 'linore-demo-chats', '--remote', '--json', '--command', s], { encoding: 'utf8', maxBuffer: 512 * 1024 * 1024, env: { ...process.env, npm_config_cache: cache, WRANGLER_SEND_METRICS: 'false' } });
      const text = r.stdout || '', from = text.indexOf('[');
      let parsed: { results?: T[] }[] | null = null;
      try { parsed = from >= 0 ? JSON.parse(text.slice(from)) : null; } catch { parsed = null; }
      if (r.status !== 0 || !parsed?.[0]) throw new Error(`D1 query failed:\n${(r.stderr || text).split('\n').filter(Boolean).slice(-6).join('\n')}`);
      return parsed[0].results || [];
    },
    close: () => {},
  };
}
const each = <T>(ids: string[], n: number, f: (part: string[]) => T[]) => { const out: T[] = []; for (let i = 0; i < ids.length; i += n) out.push(...f(ids.slice(i, i + n))); return out; };

/** What the database holds against what the swap should have left: an empty list means every colour is as the manifest says. */
export function verify(m: Manifest, db: { query: <T>(s: string) => T[] }): string[] {
  const out: string[] = [];
  const rows = each([...new Set(m.colours.map(c => c.design))], 20, part => db.query<DesignRow>(`SELECT id, reference, draft, published, updated FROM apparel_designs WHERE id IN (${list(part)})`));
  const byId = new Map(rows.map(r => [r.id, r]));
  const ids = m.colours.flatMap(c => [c.bolt.id, ...c.models.map(x => x.id)]);
  const photos = new Map(each(ids, 60, part => db.query<{ id: string; design: string; variant: string; kind: string; state: string; source: string; generated: number; hash: string }>(`SELECT id, design, variant, kind, state, source, generated, hash FROM apparel_photo WHERE id IN (${list(part)})`)).map(p => [p.id, p]));
  const media = new Map(each(ids, 60, part => db.query<{ photo: string; size: string; w: number; h: number; bytes: number }>(`SELECT photo, size, w, h, bytes FROM apparel_media WHERE photo IN (${list(part)})`)).map(x => [`${x.photo}${x.size ? '~' + x.size : ''}`, x]));
  const keys = m.colours.flatMap(c => [...dataKeys(c.bolt.id, c.bolt.files), ...c.models.flatMap(x => dataKeys(x.id, x.files))]);
  const stored = new Map(each(keys, 60, part => db.query<{ id: string; parts: number; len: number }>(`SELECT id, COUNT(*) AS parts, SUM(LENGTH(data)) AS len FROM apparel_photo_data WHERE id IN (${list(part)}) GROUP BY id`)).map(x => [x.id, x]));
  const tags = new Map(each(ids, 60, part => db.query<{ photo: string; garment: string }>(`SELECT photo, garment FROM apparel_photo_tag WHERE photo IN (${list(part)})`)).map(t => [t.photo, t.garment]));
  const file = (key: string, f: FileInfo, what: string) => {
    const md = media.get(key), st = stored.get(key), b64 = 4 * Math.ceil(f.bytes / 3);
    if (!md || md.w !== f.w || md.h !== f.h || md.bytes !== f.bytes) out.push(`${what}: its size row is ${md ? `${md.w} x ${md.h}, ${md.bytes} bytes` : 'missing'}, expected ${f.w} x ${f.h}, ${f.bytes} bytes`);
    if (!st || st.len !== b64 || st.parts !== Math.ceil(b64 / PART)) out.push(`${what}: ${st ? `${st.len} base64 characters in ${st.parts} parts` : 'no data'}, expected ${b64} in ${Math.ceil(b64 / PART)}`);
  };
  for (const c of m.colours) {
    const row = byId.get(c.design);
    if (!row?.published) { out.push(`${c.sku}: its fabric is not on the shop`); continue; }
    const dc = (JSON.parse(row.draft) as { colours: Colour[] }).colours.find(x => x.id === c.colour), pc = (JSON.parse(row.published) as { colours: Colour[] }).colours.find(x => x.id === c.colour);
    if (dc?.original !== c.bolt.id) out.push(`${c.sku}: the draft names ${dc?.original} as its picture`);
    if (pc?.original !== c.bolt.id || (pc?.photo as { id?: string } | undefined)?.id !== c.bolt.id) out.push(`${c.sku}: the shop names ${pc?.original} as its picture`);
    if (JSON.stringify(pc?.photo) !== JSON.stringify(pubPhoto(c.bolt.id, c.bolt.files))) out.push(`${c.sku}: the shop's picture record is not the manifest's`);
    const want = c.models.map(x => ({ ...pubPhoto(x.id, x.files), kind: 'model', generated: true, garment: x.garment }));
    if (JSON.stringify(pc?.images) !== JSON.stringify(want)) out.push(`${c.sku}: the shop's model pictures are ${(pc?.images || []).map(i => `${i.garment} ${i.id.slice(0, 8)}`).join(', ') || 'none'}`);
    const row8 = (id: string, kind: string, source: string, f: FileInfo, what: string) => {
      const p = photos.get(id);
      if (!p || p.design !== c.design || p.variant !== c.colour || p.kind !== kind || p.state !== 'approved' || p.source !== source || p.hash !== f.sha256 || !!p.generated !== (kind === 'model')) out.push(`${what}: its photo row is ${p ? JSON.stringify(p) : 'missing'}`);
    };
    row8(c.bolt.id, 'original', '', c.bolt.files.display, `${c.sku} bolt`);
    file(c.bolt.id, c.bolt.files.display, `${c.sku} bolt`);
    for (const s of SIZES) if (c.bolt.files[s]) file(`${c.bolt.id}~${s}`, c.bolt.files[s]!, `${c.sku} bolt ${s}`);
    for (const x of c.models) {
      row8(x.id, 'model', c.bolt.id, x.files.display, `${c.sku} ${x.garment}`);
      file(x.id, x.files.display, `${c.sku} ${x.garment}`);
      for (const s of SIZES) if (x.files[s]) file(`${x.id}~${s}`, x.files[s]!, `${c.sku} ${x.garment} ${s}`);
      if (tags.get(x.id) !== x.garment) out.push(`${c.sku} ${x.garment}: its garment tag is ${tags.get(x.id) || 'missing'}`);
    }
  }
  return out;
}

/** After a swap is in place: the SQL that deletes the pictures it replaced, and what that frees. The old bolt, the old models
 * and every other picture made from the old bolt (refused or outdated ones) go, once no fabric names them in its draft or
 * on the shop. Refused while the swap is not exactly as the manifest says. Not undoable (see the header). */
export function dropPlan(m: Manifest, db: { query: <T>(s: string) => T[] }) {
  const problems = verify(m, db).map(d => `the swap is not in place: ${d}`);
  const keep = new Set(m.colours.flatMap(c => [c.bolt.id, ...c.models.map(x => x.id)]));
  const bolts = [...new Set(m.colours.map(c => c.old.original))].filter(id => ID.test(id));
  const made = each(bolts, 60, part => db.query<{ id: string }>(`SELECT id FROM apparel_photo WHERE source IN (${list(part)})`)).map(r => r.id);
  const want = [...new Set([...bolts, ...m.colours.flatMap(c => c.old.images), ...made])].filter(id => ID.test(id) && !keep.has(id));
  const there = new Set(each(want, 60, part => db.query<{ id: string }>(`SELECT id FROM apparel_photo WHERE id IN (${list(part)})`)).map(r => r.id));
  const ids = want.filter(id => there.has(id));
  const named = new Set<string>();
  for (const r of db.query<{ draft: string; published: string | null }>('SELECT draft, published FROM apparel_designs')) for (const x of `${r.draft} ${r.published || ''}`.match(/[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}/g) || []) named.add(x);
  for (const id of ids) if (named.has(id)) problems.push(`${id} is still named by a fabric: nothing is deleted`);
  const keysOf = (part: string[]) => part.flatMap(id => [id, ...SIZES.map(z => `${id}~${z}`)]);
  const chars = each(ids, 10, part => db.query<{ n: number | null }>(`SELECT SUM(LENGTH(data)) AS n FROM apparel_photo_data WHERE id IN (${list(keysOf(part))})`)).reduce((a, r) => a + (r.n || 0), 0);
  // the side tables as the Worker makes them (worker/designs.ts, worker/design-facts.ts), in case one was never needed yet
  const sql = problems.length || !ids.length ? [] : [`${PHOTO_TAG_DDL};`, `${PHOTO_ORIGIN_DDL};`,
    'CREATE TABLE IF NOT EXISTS apparel_jobs (id TEXT PRIMARY KEY, design TEXT NOT NULL, variant TEXT NOT NULL, source TEXT NOT NULL, kind TEXT NOT NULL, state TEXT NOT NULL, started INTEGER NOT NULL);'];
  for (let i = 0; i < ids.length && sql.length; i += 40) {
    const part = ids.slice(i, i + 40);
    sql.push(`DELETE FROM apparel_photo_data WHERE id IN (${list(keysOf(part))});`, `DELETE FROM apparel_media WHERE photo IN (${list(part)});`, `DELETE FROM apparel_photo_tag WHERE photo IN (${list(part)});`,
      `DELETE FROM apparel_photo_origin WHERE photo IN (${list(part)});`, `DELETE FROM apparel_jobs WHERE source IN (${list(part)});`, `DELETE FROM apparel_photo WHERE id IN (${list(part)});`);
  }
  return { sql, problems, ids, chars };
}

function main() {
  const arg = (k: string, d = '') => process.argv.find(a => a.startsWith(`--${k}=`))?.slice(k.length + 3) || d, has = (k: string) => process.argv.includes(`--${k}`);
  const file = resolve(arg('manifest'));
  if (!arg('manifest') || !existsSync(file)) { console.error('usage: node scripts/swap-pictures.ts --manifest=<swap.json> [--sqlite=<D1 copy>] [--work=<dir>] [--fewer] [--regarment] [--apply [--backup=<D1 export .sql>]] | --verify | --drop-old [--apply [--backup=...]]'); process.exit(1); }
  const m = JSON.parse(readFileSync(file, 'utf8')) as Manifest, sqlite = arg('sqlite'), apply = has('apply');
  if (sqlite && !existsSync(sqlite)) { console.error(`--sqlite: ${sqlite} does not exist`); process.exit(1); }
  const db = reader(sqlite);
  if (has('verify')) {
    const diff = verify(m, db); db.close();
    console.log(diff.length ? `NOT AS THE MANIFEST SAYS (${diff.length}):\n${diff.join('\n')}` : `VERIFIED: ${m.colours.length} colours show their new pictures; ${m.colours.reduce((a, c) => a + 1 + c.models.length, 0)} pictures, every row and byte count as the manifest says.`);
    process.exit(diff.length ? 6 : 0);
  }
  if (has('drop-old')) {
    const d = dropPlan(m, db); db.close();
    const dir = resolve(arg('work', join('D:/.tmp/swap-pictures', m.round || basename(dirname(file)))));
    if (d.problems.length) { console.error(`REFUSED: ${d.problems.length} problem${d.problems.length > 1 ? 's' : ''}. Nothing was deleted.\n${d.problems.slice(0, 40).join('\n')}`); process.exit(2); }
    if (!d.ids.length) { console.log('Nothing to delete: the pictures this round replaced are gone already.'); return; }
    mkdirSync(dir, { recursive: true });
    const dropFile = join(dir, 'drop.sql'), text = d.sql.join('\n') + '\n';
    writeFileSync(dropFile, text);
    console.log(`DROP ${m.round}: ${d.ids.length} replaced pictures, about ${(d.chars / 1048576).toFixed(1)} MB of the database (${dropFile})`);
    if (!apply) { console.log('DRY RUN: nothing was deleted. Add --apply (with --sqlite=<copy>, or --backup=<fresh D1 export> for the live D1). It cannot be undone.'); return; }
    if (sqlite) applySqlite(resolve(sqlite), text);
    else {
      const why = backupProblem(arg('backup') ? resolve(arg('backup')) : '');
      if (why) { console.error(`REFUSED: ${why}. Nothing was deleted.`); process.exit(3); }
      const r = spawnSync(process.platform === 'win32' ? 'npx.cmd' : 'npx', ['--yes', 'wrangler@4', 'd1', 'execute', 'linore-demo-chats', '--remote', '--yes', `--file=${dropFile}`], { stdio: 'inherit', shell: process.platform === 'win32' });
      if (r.status !== 0) { console.error(`the delete failed: check the output above; the backup is ${arg('backup')}`); process.exit(4); }
    }
    const undo = join(dir, 'undo.sql');
    if (existsSync(undo)) renameSync(undo, undo + '.void');   // it names pictures that no longer exist
    console.log(`DELETED ${d.ids.length} replaced pictures from ${sqlite ? `the local copy ${sqlite}` : 'the live D1'}. Check: --verify. The way back is the D1 export, not undo.sql.`);
    return;
  }
  const rows = each([...new Set(m.colours.map(c => c.design))], 20, part => db.query<DesignRow>(`SELECT id, reference, draft, published, updated FROM apparel_designs WHERE id IN (${list(part)})`));
  const olds = m.colours.flatMap(c => c.old.images).filter(id => ID.test(id));
  const states = new Map(each(olds, 60, part => db.query<{ id: string; state: string }>(`SELECT id, state FROM apparel_photo WHERE id IN (${list(part)})`)).map(p => [p.id, p.state]));
  db.close();
  const p = plan(m, rows, states, new Date().toISOString(), has('fewer'), has('regarment'));
  const work = resolve(arg('work', join('D:/.tmp/swap-pictures', m.round || basename(dirname(file)))));
  console.log(`SWAP ${m.round}: ${m.colours.length} colours in the manifest (${file})`);
  if (p.done.length) console.log(`  already swapped: ${p.done.length} (${p.done.slice(0, 6).join(', ')}${p.done.length > 6 ? ', ...' : ''})`);
  if (p.problems.length) { console.error(`REFUSED: ${p.problems.length} problem${p.problems.length > 1 ? 's' : ''}. Nothing was written.\n${p.problems.join('\n')}`); process.exit(2); }
  if (!p.sql.length) { console.log('Nothing to do.'); return; }
  mkdirSync(work, { recursive: true });
  const sqlFile = join(work, 'swap.sql'), undoFile = join(work, 'undo.sql'), text = p.sql.join('\n') + '\n';
  writeFileSync(sqlFile, text); writeFileSync(undoFile, p.undo.join('\n') + '\n');
  console.log(p.report.join('\n'));
  console.log(`${sqlFile}: ${p.sql.length} statements, ${(Buffer.byteLength(text) / 1048576).toFixed(1)} MB (the database grows by about that much); undo in ${undoFile}`);
  if (!apply) { console.log('DRY RUN: nothing was written to any database. Add --apply (with --sqlite=<copy>, or --backup=<fresh D1 export> for the live D1).'); return; }
  if (sqlite) { applySqlite(resolve(sqlite), text); console.log(`APPLIED to the local copy ${sqlite}. Check it: --verify.`); return; }
  const why = backupProblem(arg('backup') ? resolve(arg('backup')) : '');
  if (why) { console.error(`REFUSED: ${why}. Nothing was written.`); process.exit(3); }
  const r = spawnSync(process.platform === 'win32' ? 'npx.cmd' : 'npx', ['--yes', 'wrangler@4', 'd1', 'execute', 'linore-demo-chats', '--remote', '--yes', `--file=${sqlFile}`], { stdio: 'inherit', shell: process.platform === 'win32' });
  if (r.status !== 0) { console.error(`the live load failed: check the output above; the backup is ${arg('backup')}, the undo ${undoFile}`); process.exit(4); }
  console.log('APPLIED to the live D1. Next: --verify, node scripts/pull-real.ts, npm test, scripts/deploy.cmd, then the live pages in six languages.');
}
if (process.argv[1] && resolve(process.argv[1]) === resolve(import.meta.filename)) main();
