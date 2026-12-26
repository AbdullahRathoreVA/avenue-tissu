// Writes the SQL that loads a batch of the owner's real fabrics into D1 (apparel_* tables), from a PRIVATE spec and the
// renditions made by scripts/real-media.py. The output holds private values (purchase price, supplier numbers):
// keep it beside the spec, outside Git. Statements stay under 90 KB (photos go in base64 parts).
//
//   node scripts/seed-real.ts --spec=D:/projects/linore-private-media/peach/peach.spec.json [--media=<dir>] [--out=<file.sql>] [--update | --tags-only | --draft]
//
// Release of 10 Dec 2026 (scripts/load-product.ts drives this for every prepared product):
// - the spec's family (defaults.family or a design's own) goes onto the draft and the snapshot, so a product lands in its
//   family (before, satin-family.sql had to follow the seed);
// - a design may carry its own widthCm, priceMinor, costMinor, material, type and family (one fabric in two widths is two
//   designs: « Popeline 110 cm » and « Popeline 150 cm », both naming the one media design by mediaKey);
// - defaults.stock may carry the status ("in"): every colour is orderable up to one roll until marked « Épuisé »;
// - --draft writes the design as a draft only (published NULL, the catalogue version untouched): the admin shows it, while
//   scripts/pull-real.ts and the build skip it until it is published in the admin;
// - numbers come next in line from D1 (scripts/load-product.ts refuses a database that would give AT-000001 to AT-000009 again).
//
// Model images: the spec's designs[].model (approved) plus the entries of the models index (spec "models", default
// models/index.json) whose "review" is "approved", read when the SQL is written. A colourway without an approved model
// shows its real photo first.
//
// "See it as" (contract C1 of Project Omega): a model image may say which garment it shows ("garment": dress | skirt |
// blouse | trousers, on the spec's model and on index entries). A colourway keeps ONE cover, the image it had first (the
// spec's model, else its approved index entry without "basedOn"); the entries with "basedOn" are the same colourway as
// another garment, at most one approved per garment, and come after the cover. The garment goes to the table
// apparel_photo_tag (photo, garment) and onto the snapshot's images; the last statements put the tags back on EVERY
// published snapshot, so they survive a publication from the admin (which rebuilds the snapshot without them).
// --tags-only writes just that part (the tag rows, the statement that puts them back on the snapshots, the catalogue
// version): a file of a few kilobytes instead of every photo, for when only the garments are missing from the shop.
// No new picture from an image model (owner, 3 December 2026): when the file public-freeze.json lies beside the models
// index (or --freeze=<file> names one), a model image is attached only if its file is on that list ("sha256": the
// pictures that were public that day) or its entry says which code made it ("madeInCode": "recolour_model.py"). Anything
// else stops the run with the list of files, before a line of SQL is written. Without the file nothing is checked.
// Weight (C1): "weightGm" (grams per running metre, 1 to 2000) in the spec's defaults or on a design goes onto the
// snapshot; without it, the weight the owner entered in the admin stays on the snapshot.
//
// Safe to run again (docs/REAL_CATALOGUE.md):
// - Photo ids follow the ORIGINAL files (source photo + crop, model file), never the re-encoded bytes, so they are
//   stable; a photo already in D1 is never rewritten and keeps the review state set in the admin.
// - A photo's data goes in before its row, and only while the row is missing, so an interrupted run is repaired by
//   running it again.
// - Default (insert-only): designs that already exist are left as they are.
// - --update: rewrites the draft and the published snapshot of each design that nobody edited in the admin since the
//   seed (its "updated" still equals the spec date), so newly approved models appear; a design edited in the admin keeps
//   its draft and snapshot (its new photos are attached: publish it again in the admin). A design the owner took off
//   the shop stays off the shop.
// - --update --publish: the same, and a design this seed loaded with --draft that nobody edited since (not archived)
//   goes on the shop with its fresh snapshot (18 Dec 2026: products loaded as drafts until Owner gave the widths).
// - Reviews: the models index is the review list of the seed-made images. An image it stops approving goes back to
//   "review" (hidden from the shop, never deleted) and comes back when the index approves it again. An image the owner
//   rejected in the admin stays rejected: the seed never approves it again, and the snapshots it writes never name an
//   image that D1 does not hold as approved.
// - The spec's "archive" ids are unpublished and marked archived (never deleted).
// References come from the D1 sequence (AT-000123, colours -01, -02 ...; contract C7), so they never clash with the
// admin's. The next number counts the designs numbered under the earlier prefix too, and a design that already has a
// reference keeps it.
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { dirname, join, resolve, isAbsolute } from 'node:path';
import { createHash } from 'node:crypto';
import { publicDesign, type Design, type DesignPhoto, type DesignRecord, type Dim, type PubImage, type Rendition } from '../src/core/design.ts';

const arg = (k: string, d = '') => process.argv.find(a => a.startsWith(`--${k}=`))?.slice(k.length + 3) || d;
const specPath = resolve(arg('spec'));
if (!arg('spec') || !existsSync(specPath)) { console.error('usage: node scripts/seed-real.ts --spec=<private spec.json> [--media=<dir>] [--out=<seed.sql>] [--update]'); process.exit(1); }
/** The longest statement the seed writes (D1 refuses one of 100 KB). */
const MAX_STATEMENT = 90_000;
const UPDATE = process.argv.includes('--update'), TAGS_ONLY = process.argv.includes('--tags-only'), DRAFT = process.argv.includes('--draft'), PUBLISH = process.argv.includes('--publish');
if (DRAFT && (UPDATE || TAGS_ONLY)) { console.error('--draft loads a new design as a draft: it does not go with --update or --tags-only'); process.exit(1); }
if (PUBLISH && !UPDATE) { console.error('--publish goes with --update: it puts on the shop the drafts this seed loaded that nobody edited in the admin since'); process.exit(1); }
if (UPDATE && TAGS_ONLY) { console.error('--update and --tags-only do not go together: --tags-only touches nothing but the garments'); process.exit(1); }
type Spec = {
  collection: string; namespace: string; date: string; archive?: string[]; models?: string;
  defaults: Record<string, unknown> & { stock?: { mode: string; qty?: number; status?: string }; weightGm?: number; family?: string };
  designs: { key: string; name: string; nameI18n?: Record<string, string>; pattern?: string; seasons?: string[]; designNo?: string; uses?: string[]; description?: string; descriptionI18n?: Record<string, string>; weightGm?: number;
    widthCm?: number; priceMinor?: number; costMinor?: number; material?: string; type?: string; family?: string; mediaKey?: string;
    /** a coupon (fixed piece) among products sold by the metre: its own units and length (18 Dec 2026) */
    buyUnit?: 'm' | 'piece'; sellUnit?: 'm' | 'piece'; pieceCm?: number;
    colours: { name: string; nameI18n?: Record<string, string>; colourNo?: string; priceMinor?: number; crop?: number[]; photo?: string }[]; model?: { colour: number; file: string; garment?: string; madeInCode?: string } }[];
};
type File = { file: string; w: number; h: number; mime: string; bytes: number; sha256: string };
type Files = Record<'display' | 'thumb' | 'ai', File> & { zoom?: File; tile?: File };
type MediaModel = Files & { colour: number; file: string; sha: string; review: string };
type Media = { designs: { key: string; sourceSha?: string; source: File; colours: (Files & { swatch: File; name: string; hex: string; hex2: string | null; crop?: number[] | null; photoSha?: string })[]; models?: MediaModel[] }[] };
type IndexEntry = { design: string; colour: number; file: string; review?: string; garment?: string; basedOn?: string; madeInCode?: string };
// a camisole (a shameez, which poplin makes: Abdullah, 18 Dec 2026) is a picture garment; the shop counts it as a top
const GARMENTS = ['dress', 'skirt', 'blouse', 'trousers', 'camisole'] as const;
type Garment = typeof GARMENTS[number];
const garmentOf = (value: string | undefined, what: string): Garment | undefined => {
  if (value === undefined || value === '') return undefined;
  if (!(GARMENTS as readonly string[]).includes(value)) throw new Error(`${what}: unknown garment "${value}" (${GARMENTS.join(', ')})`);
  return value as Garment;
};
const spec = JSON.parse(readFileSync(specPath, 'utf8')) as Spec;
const specDir = dirname(specPath), at = (p: string) => isAbsolute(p) ? p : join(specDir, p);
const mediaDir = resolve(arg('media', join(specDir, 'out')));
const media = JSON.parse(readFileSync(join(mediaDir, 'media.json'), 'utf8')) as Media;
const out = resolve(arg('out', join(specDir, 'seed.sql')));
const indexPath = at(spec.models || 'models/index.json');
const index: IndexEntry[] = existsSync(indexPath) ? JSON.parse(readFileSync(indexPath, 'utf8')) : [];
const sha = (p: string) => createHash('sha256').update(readFileSync(p)).digest('hex');
// the pictures an image model made that were already public on 3 December 2026 (see the header): null = no list, no check
const freezePath = arg('freeze') ? resolve(arg('freeze')) : join(dirname(indexPath), 'public-freeze.json');
const freeze: Set<string> | null = existsSync(freezePath) ? new Set((JSON.parse(readFileSync(freezePath, 'utf8')) as { sha256: string[] }).sha256) : null;
if (arg('freeze') && !freeze) throw new Error(`--freeze: ${freezePath} does not exist`);
const blocked: string[] = [];

/** A stable UUID-shaped id (version nibble 5) from a name: re-running the generator gives the same ids, and the
 * admin's own uploads (crypto.randomUUID, version 4) can never collide with them. */
const uuid = (...parts: string[]) => {
  const h = createHash('sha256').update([spec.namespace, ...parts].join('|')).digest('hex');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-5${h.slice(13, 16)}-${(8 + (parseInt(h[16], 16) & 3)).toString(16)}${h.slice(17, 20)}-${h.slice(20, 32)}`;
};
const q = (s: string) => `'${s.replace(/'/g, "''")}'`;
const sql: string[] = [];
const PART = 84_000; // base64 characters per row (a multiple of 4), so one statement stays under 90 KB
const REF = '@@REF@@';

sql.push(
  'CREATE TABLE IF NOT EXISTS apparel_designs (id TEXT PRIMARY KEY, reference TEXT NOT NULL UNIQUE, draft TEXT NOT NULL, updated TEXT NOT NULL, published TEXT);',
  'CREATE TABLE IF NOT EXISTS apparel_photo (id TEXT PRIMARY KEY, design TEXT NOT NULL, variant TEXT NOT NULL, kind TEXT NOT NULL, state TEXT NOT NULL, source TEXT NOT NULL, generated INTEGER NOT NULL, mime TEXT NOT NULL, hash TEXT NOT NULL);',
  'CREATE TABLE IF NOT EXISTS apparel_photo_data (id TEXT NOT NULL, part INTEGER NOT NULL, data TEXT NOT NULL, PRIMARY KEY(id, part));',
  'CREATE INDEX IF NOT EXISTS apparel_photo_design ON apparel_photo (design, kind, variant);',
  'CREATE TABLE IF NOT EXISTS apparel_seq (name TEXT PRIMARY KEY, value INTEGER NOT NULL);',
  'CREATE TABLE IF NOT EXISTS apparel_media (photo TEXT NOT NULL, size TEXT NOT NULL, mime TEXT NOT NULL, w INTEGER NOT NULL, h INTEGER NOT NULL, bytes INTEGER NOT NULL, PRIMARY KEY (photo, size));',
  'CREATE TABLE IF NOT EXISTS apparel_photo_tag (photo TEXT PRIMARY KEY, garment TEXT NOT NULL);',
);
const schema = sql.length;
for (const id of spec.archive || []) sql.push(`UPDATE apparel_designs SET published = NULL, draft = json_set(draft, '$.archived', ${q(spec.date)}) WHERE id = ${q(id)} AND json_extract(draft, '$.archived') IS NULL;`);
// the next design number: above every number already given, under this prefix or the earlier one
sql.push("INSERT INTO apparel_seq (name, value) VALUES ('design', 0) ON CONFLICT(name) DO NOTHING;",
  "UPDATE apparel_seq SET value = MAX(value, COALESCE((SELECT MAX(CAST(substr(reference, instr(reference, '-') + 1) AS INTEGER)) FROM apparel_designs WHERE reference LIKE 'AT-%' OR reference LIKE 'LSV-%'), 0)) WHERE name = 'design';");

/** One photo (main bytes = display rendition) with its smaller copies. Everything is written only while the photo's row
 * is missing, and the row goes last: a photo already in D1 is never rewritten (its review state stays as set). */
function photo(id: string, design: string, variant: string, kind: string, source: string, generated: boolean, files: Partial<Record<'display' | Rendition, File>>): DesignPhoto {
  const main = files.display!, r: Partial<Record<Rendition, Dim>> = {}, missing = `NOT EXISTS (SELECT 1 FROM apparel_photo WHERE id = ${q(id)})`;
  const store = (key: string, f: File, when = missing) => {
    const b64 = readFileSync(join(mediaDir, f.file)).toString('base64');
    let n = 0;
    for (let i = 0; i < b64.length; i += PART, n++) sql.push(`INSERT OR REPLACE INTO apparel_photo_data (id, part, data) SELECT ${q(key)}, ${n}, '${b64.slice(i, i + PART)}' WHERE ${when};`);
    sql.push(`DELETE FROM apparel_photo_data WHERE id = ${q(key)} AND part >= ${n} AND ${when};`);
  };
  const dims = (size: string, f: File, when = missing) => sql.push(`INSERT OR REPLACE INTO apparel_media (photo, size, mime, w, h, bytes) SELECT ${q(id)}, ${q(size)}, ${q(f.mime)}, ${f.w}, ${f.h}, ${f.bytes} WHERE ${when};`);
  store(id, main); dims('', main);
  for (const size of ['thumb', 'ai', 'swatch', 'zoom', 'tile'] as const) {
    const f = files[size];
    if (!f) continue;
    // each copy is written when that copy is missing, so a size added later (the fabric tile, 3 Dec 2026) reaches a
    // photo that is already there
    const none = `NOT EXISTS (SELECT 1 FROM apparel_media WHERE photo = ${q(id)} AND size = ${q(size)})`;
    store(`${id}~${size}`, f, none); dims(size, f, none);
    r[size] = { w: f.w, h: f.h, m: f.mime };
  }
  sql.push(`INSERT OR IGNORE INTO apparel_photo (id, design, variant, kind, state, source, generated, mime, hash) VALUES (${[id, design, variant, kind, 'approved', source].map(q).join(', ')}, ${generated ? 1 : 0}, ${q(main.mime)}, ${q(main.sha256)});`);
  return { id, variant, kind: kind as DesignPhoto['kind'], state: 'approved', source, generated, w: main.w, h: main.h, mime: main.mime, r };
}
const baseName = (p: string) => p.split(/[\\/]/).pop()!;
type Attached = { x: MediaModel; garment?: Garment; rank: number };
/** The approved model images of one colourway, in order: its cover first (the spec's design model, else the index's
 * approved image that is not a garment variant), then the garment variants (index entries with "basedOn") in the order
 * dress, skirt, blouse, trousers. At most one approved variant per garment, and none in the cover's own garment. */
function approvedModels(d: Spec['designs'][number], m: Media['designs'][number], colour: number): Attached[] {
  const where = `${d.key} colour ${colour + 1}`;
  const specFile = d.model && d.model.colour === colour ? baseName(d.model.file) : '';
  // an image approved after the renditions were made would be left out without a word: say so instead
  for (const e of index) {
    if (e.design === d.key && e.colour === colour && e.review === 'approved' && !(m.models || []).some(x => x.colour === colour && x.file === baseName(e.file)))
      throw new Error(`model ${baseName(e.file)} (${where}) is approved but has no renditions: run scripts/real-media.py again`);
  }
  const out: Attached[] = [];
  for (const x of (m.models || []).filter(x => x.colour === colour)) {
    const fromSpec = !!specFile && x.file === specFile;
    const entry = index.find(e => e.design === d.key && e.colour === colour && baseName(e.file) === x.file);
    if (!fromSpec && !entry) continue;
    const file = fromSpec ? at(d.model!.file) : isAbsolute(entry!.file) ? entry!.file : join(dirname(indexPath), entry!.file);
    if (!existsSync(file) || sha(file) !== x.sha) throw new Error(`model ${x.file} changed since the renditions were made: run scripts/real-media.py again`);
    if (!fromSpec && entry!.review !== 'approved') continue;
    const garment = garmentOf(fromSpec ? d.model!.garment : entry!.garment, `model ${x.file}`);
    const variant = !fromSpec && !!entry!.basedOn;
    if (variant && !garment) throw new Error(`model ${x.file} (${where}) is a garment variant without a "garment"`);
    if (freeze && !freeze.has(x.sha) && !(fromSpec ? d.model!.madeInCode : entry!.madeInCode)) { blocked.push(`${x.file} (${where})`); continue; }
    out.push({ x, garment, rank: fromSpec ? 0 : variant ? 2 + GARMENTS.indexOf(garment!) : 1 });
  }
  out.sort((a, b) => a.rank - b.rank); // stable: images of the same rank keep the order they had
  const cover = out.find(a => a.rank < 2);
  for (const g of GARMENTS) {
    const twins = out.filter(a => a.rank >= 2 && a.garment === g);
    if (twins.length > 1) throw new Error(`${where}: ${twins.length} approved images as ${g} (${twins.map(a => a.x.file).join(', ')}): keep one`);
    if (twins.length && cover?.garment === g) throw new Error(`${where}: ${twins[0].x.file} shows a ${g}, like the colourway's own image`);
  }
  return out;
}
const weightOf = (d: Spec['designs'][number]): number | undefined => {
  const w = d.weightGm ?? spec.defaults.weightGm;
  if (w === undefined || w === null) return undefined;
  if (!Number.isInteger(w) || w < 1 || w > 2000) throw new Error(`${d.key}: weightGm must be a whole number of grams per metre from 1 to 2000`);
  return w;
};

// A JSON array built by a scalar subquery goes into json_set through json( ... ): SQLite 3.54 (Node 24.24, GitHub's runner)
// no longer carries the JSON subtype out of a subquery over a derived table, so the array arrived as a quoted string
// (colours and images became text, and every reader of the snapshot broke). json() gives the same result on every version.
/** Puts apparel_photo_tag back on the model images of every published snapshot (image order and every other field
 * untouched; an image without a tag is left as it is). Safe to run at any time, as often as wanted. */
const RETAG = "UPDATE apparel_designs SET published = json_set(published, '$.colours', json((SELECT json_group_array(json(cv)) FROM (" +
  "SELECT json_set(c.value, '$.images', json((SELECT json_group_array(json(iv)) FROM (" +
  "SELECT CASE WHEN json_extract(i.value, '$.kind') = 'model' AND t.garment IS NOT NULL THEN json_set(i.value, '$.garment', t.garment) ELSE i.value END AS iv " +
  "FROM json_each(c.value, '$.images') AS i LEFT JOIN apparel_photo_tag AS t ON t.photo = json_extract(i.value, '$.id') ORDER BY i.key)))) AS cv " +
  "FROM json_each(apparel_designs.published, '$.colours') AS c ORDER BY c.key)))) " +
  "WHERE published IS NOT NULL AND EXISTS (SELECT 1 FROM apparel_photo AS p JOIN apparel_photo_tag AS t ON t.photo = p.id WHERE p.design = apparel_designs.id);";

const D = spec.defaults;
const tags = new Map<string, Garment>();
let colours = 0, models = 0, withModel = 0, tagged = 0;
const report: string[] = [];
for (const d of spec.designs) {
  // two products of one fabric (two widths) share its renditions: mediaKey names the media design they come from
  const m = media.designs.find(x => x.key === (d.mediaKey || d.key));
  // a colourway shows its crop of the roll photo, or its clean product photo (colours[].photo, used whole)
  const stale = (c: Spec['designs'][number]['colours'][number], mc: Media['designs'][number]['colours'][number]) => c.photo
    ? !existsSync(at(c.photo)) || mc.photoSha !== sha(at(c.photo)) : !c.crop || !mc.crop || mc.photoSha !== undefined || c.crop.join(',') !== mc.crop.join(',');
  if (!m || m.colours.length !== d.colours.length || d.colours.some((c, i) => stale(c, m.colours[i]))) throw new Error(`media for ${d.key} is missing or out of date: run scripts/real-media.py again`);
  const srcSha = m.sourceSha || m.source.sha256;
  const id = uuid('design', d.key);
  const src = photo(uuid('source', d.key, srcSha), id, '', 'source', '', false, { display: m.source });
  const photos: DesignPhoto[] = [src];
  const defaultAt = d.model ? d.model.colour : 0;
  const draft: Design = {
    name: d.name, type: String(d.type || D.type || ''), material: String(d.material || D.material || ''), composition: String(D.composition || ''), widthCm: Number(d.widthCm ?? D.widthCm) || null,
    description: d.description || '', priceMinor: Number(d.priceMinor ?? D.priceMinor) || null, costMinor: Number(d.costMinor ?? D.costMinor) || null,
    buyUnit: ((d.buyUnit ?? D.buyUnit) as 'm' | 'piece') || '', sellUnit: ((d.sellUnit ?? D.sellUnit) as 'm' | 'piece') || '', pieceCm: Number(d.pieceCm ?? D.pieceCm) || null, designNo: d.designNo || '', seasons: d.seasons || [], care: String(D.care || ''),
    source: src.id, sources: [], colours: [],
    ...(d.nameI18n ? { nameI18n: d.nameI18n } : {}), ...(d.descriptionI18n ? { descriptionI18n: d.descriptionI18n } : {}),
    uses: d.uses || (D.uses as string[]) || [], careCodes: (D.careCodes as string[]) || [], ...(D.careNote ? { careNote: String(D.careNote) } : {}),
    compositionConfirmed: D.compositionConfirmed as boolean, collection: String(D.collection || spec.collection), cover: (D.cover as 'model') || 'model',
    ...(d.pattern ? { pattern: d.pattern } : {}), ...(D.isNew ? { isNew: true } : {}), ...(d.family || D.family ? { family: String(d.family || D.family) } : {}),
  };
  const current: string[] = [];
  d.colours.forEach((c, i) => {
    const mc = m.colours[i], cid = uuid('colour', d.key, String(i + 1));
    // the id follows what the picture is made from (the roll photo and its crop, or the product photo file), so a
    // colourway that gets its clean product photo gets a new photo (the roll crop stays in D1, out of the snapshot)
    const origKey = c.photo ? ['photo', mc.photoSha!] : [c.crop!.join(','), srcSha];
    const orig = photo(uuid('original', d.key, String(i + 1), ...origKey), id, cid, 'original', '', false, { display: mc.display, thumb: mc.thumb, ai: mc.ai, swatch: mc.swatch, zoom: mc.zoom, tile: mc.tile });
    photos.push(orig);
    draft.colours.push({ id: cid, name: c.name, colourNo: c.colourNo || '', group: '', source: src.id, original: orig.id, ...(c.nameI18n ? { nameI18n: c.nameI18n } : {}),
      hex: mc.hex, ...(mc.hex2 ? { hex2: mc.hex2 } : {}), sku: `${REF}-${String(i + 1).padStart(2, '0')}`,
      ...(D.stock ? { stock: { mode: D.stock.mode as 'untracked', ...(D.stock.qty ? { qty: D.stock.qty } : {}), ...(D.stock.status === 'in' || D.stock.status === 'out' ? { status: D.stock.status } : {}) } } : {}), ...(c.priceMinor ? { priceMinor: c.priceMinor } : {}), ...(i === defaultAt ? { isDefault: true } : {}) });
    const ms = approvedModels(d, m, i);
    for (const { x, garment } of ms) {
      const p = photo(uuid('model', d.key, String(i), x.sha), id, cid, 'model', orig.id, true, { display: x.display, thumb: x.thumb, ai: x.ai, zoom: x.zoom });
      photos.push(p); current.push(p.id);
      if (garment) { tags.set(p.id, garment); tagged++; }
    }
    models += ms.length; if (ms.length) withModel++;
  });
  colours += d.colours.length;
  // seed-made models (version-5 ids): back to review when the index stops approving them, approved again when it does
  // (an image the owner rejected in the admin is never touched); never deleted
  sql.push(`UPDATE apparel_photo SET state = 'review' WHERE design = ${q(id)} AND kind = 'model' AND substr(id, 15, 1) = '5' AND state = 'approved'${current.length ? ` AND id NOT IN (${current.map(q).join(', ')})` : ''};`);
  if (current.length) sql.push(`UPDATE apparel_photo SET state = 'approved' WHERE id IN (${current.map(q).join(', ')}) AND state = 'review';`);
  const rec: DesignRecord = { id, reference: REF, updated: spec.date, draft, published: true };
  // contract C1: the garment on each tagged model image (the cover stays first), the weight when the spec gives one
  const snapshot = publicDesign(rec, photos, false, spec.date.slice(0, 10)) as ReturnType<typeof publicDesign> & { weightGm?: number };
  for (const c of snapshot.colours) c.images = c.images.map((im): PubImage & { garment?: Garment } => im.kind === 'model' && tags.has(im.id) ? { ...im, garment: tags.get(im.id) } : im);
  const weight = weightOf(d);
  if (weight !== undefined) snapshot.weightGm = weight;
  const pub = JSON.stringify(snapshot);
  const dr = JSON.stringify(draft);
  if (/costMinor|designNo|colourNo|supplierId/.test(pub)) throw new Error('private field in the public snapshot');
  sql.push(`UPDATE apparel_seq SET value = value + 1 WHERE name = 'design' AND NOT EXISTS (SELECT 1 FROM apparel_designs WHERE id = ${q(id)});`);
  // --update on a design nobody edited: a design the owner took off the shop stays off (published NULL); without a
  // weight in the spec, the weight already on the snapshot (entered in the admin) is kept
  const fresh = `replace(${q(pub)}, '${REF}', apparel_designs.reference)`, was = "json_extract(apparel_designs.published, '$.weightGm')";
  const published = `CASE WHEN apparel_designs.published IS NULL THEN ${PUBLISH ? `CASE WHEN json_extract(apparel_designs.draft, '$.archived') IS NULL THEN ${fresh} END` : 'NULL'}${weight === undefined ? ` WHEN ${was} IS NOT NULL THEN json_set(${fresh}, '$.weightGm', ${was})` : ''} ELSE ${fresh} END`;
  const insert = `INSERT INTO apparel_designs (id, reference, draft, updated, published) SELECT ${q(id)}, r, replace(${q(dr)}, '${REF}', r), ${q(spec.date)}, ${DRAFT ? 'NULL' : `replace(${q(pub)}, '${REF}', r)`} FROM (SELECT 'AT-' || printf('%06d', value) AS r FROM apparel_seq WHERE name = 'design') WHERE true `;
  const upsert = insert + (UPDATE ? `ON CONFLICT(id) DO UPDATE SET draft = replace(${q(dr)}, '${REF}', apparel_designs.reference), published = ${published} WHERE apparel_designs.updated = ${q(spec.date)};` : 'ON CONFLICT(id) DO NOTHING;');
  if (UPDATE && Buffer.byteLength(upsert) >= MAX_STATEMENT) {
    // D1 refuses a statement of 100 KB (Satin with its 37 model colours was 129 KB, 12 Dec 2026): the same change in
    // smaller statements. A new design is inserted whole; on one nobody edited since the seed, the draft, then the
    // snapshot (a design off the shop stays off; without a weight in the spec, the weight entered in the admin is kept)
    const mine = `WHERE id = ${q(id)} AND updated = ${q(spec.date)}`, fresh1 = `replace(${q(pub)}, '${REF}', reference)`, was1 = "json_extract(published, '$.weightGm')";
    sql.push(insert + 'ON CONFLICT(id) DO NOTHING;');
    // --publish: an unedited draft of this seed, not archived, goes on the shop (checked on the draft before it is rewritten)
    if (PUBLISH) sql.push(`UPDATE apparel_designs SET published = ${fresh1} ${mine} AND published IS NULL AND json_extract(draft, '$.archived') IS NULL;`);
    sql.push(`UPDATE apparel_designs SET draft = replace(${q(dr)}, '${REF}', reference) ${mine};`);
    if (weight === undefined) sql.push(`UPDATE apparel_designs SET published = json_set(${fresh1}, '$.weightGm', ${was1}) ${mine} AND published IS NOT NULL AND ${was1} IS NOT NULL;`,
      `UPDATE apparel_designs SET published = ${fresh1} ${mine} AND published IS NOT NULL AND ${was1} IS NULL;`);
    else sql.push(`UPDATE apparel_designs SET published = ${fresh1} ${mine} AND published IS NOT NULL;`);
  } else sql.push(upsert);
  // the snapshot of a design the seed owns (not edited in the admin) names an AI image only while D1 holds it as approved
  sql.push(`UPDATE apparel_designs SET published = json_set(published, '$.colours', json((SELECT json_group_array(json(cv)) FROM (SELECT json_set(c.value, '$.images', json((SELECT json_group_array(json(i.value)) FROM json_each(c.value, '$.images') AS i WHERE COALESCE((SELECT p.state FROM apparel_photo p WHERE p.id = json_extract(i.value, '$.id')), 'approved') = 'approved'))) AS cv FROM json_each(apparel_designs.published, '$.colours') AS c ORDER BY c.key)))) WHERE id = ${q(id)} AND updated = ${q(spec.date)} AND published IS NOT NULL;`);
  sql.push(`INSERT INTO apparel_seq (name, value) VALUES (${q('colour:' + id)}, ${d.colours.length}) ON CONFLICT(name) DO UPDATE SET value = MAX(value, ${d.colours.length});`);
  report.push(`${d.key} ${id} ${d.colours.length} colourways, ${current.length} approved model images`);
}
if (blocked.length) throw new Error(`${blocked.length} approved model image${blocked.length > 1 ? 's are' : ' is'} not on the list of pictures that were public on the day of the freeze (${freezePath}), and no entry says which code made ${blocked.length > 1 ? 'them' : 'it'} ("madeInCode"). ` +
  `No new picture made by an image model goes public (owner, 3 December 2026): set ${blocked.length > 1 ? 'them' : 'it'} back to "pending" or "rejected" in the models index. Nothing was written. ${blocked.join(', ')}`);
// "See it as": the garment of each tagged photo, then the tags put back on every published snapshot that names a tagged
// photo (also the designs published from the admin, whose snapshot the Worker rebuilt without them)
// --tags-only: the tables, then only what follows (no design, photo or review state is touched)
if (TAGS_ONLY) sql.length = schema;
for (const [photoId, garment] of tags) sql.push(`INSERT INTO apparel_photo_tag (photo, garment) VALUES (${q(photoId)}, ${q(garment)}) ON CONFLICT(photo) DO UPDATE SET garment = excluded.garment;`);
sql.push(RETAG);
// a draft changes nothing the shop shows: the catalogue version stays (the shop asks nothing new)
if (!DRAFT) sql.push("INSERT INTO apparel_seq (name, value) VALUES ('published', 1) ON CONFLICT(name) DO UPDATE SET value = value + 1;");
const big = sql.filter(s => Buffer.byteLength(s) >= MAX_STATEMENT);
if (big.length) throw new Error(`${big.length} statements are 90 KB or more`);
writeFileSync(out, sql.join('\n') + '\n');
console.log(report.join('\n'));
console.log(`${out}: ${spec.designs.length} designs, ${colours} colourways (${withModel} with a model image, ${models} model images, ${tagged} with a garment), ${sql.length} statements, ${(Buffer.byteLength(sql.join('\n')) / 1048576).toFixed(1)} MB, largest ${Math.max(...sql.map(s => Buffer.byteLength(s)))} bytes${UPDATE ? ' (update mode)' : TAGS_ONLY ? ' (garment tags only)' : DRAFT ? ' (draft: not on the shop until published in the admin)' : ''}`);
