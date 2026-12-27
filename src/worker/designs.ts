// The real catalogue on the server (D1). Owner-only routes edit drafts, photos and renditions; the shop reads only the
// published snapshots (core/design.ts publicDesign(): an allowlist) and the photos they name. Every query is bound,
// schema changes are additive (CREATE TABLE IF NOT EXISTS), and a design is archived, never deleted.
import { knownFamily } from '../core/fabric-family.ts';
import { publicFacts, shopFamilyKey } from './private-material.ts';
import { pricesFrozen, recordPricesSure } from './prices.ts';
import { json, once, type Ctx, type D1, type Env } from './chat.ts';
import { ownerAuthorized } from './owner.ts';
import {
  CARE_CODES, PATTERNS, RENDITIONS, colourStock, designReady, emptyDesign, FASHION_KINDS, publicDesign,
  type Advanced, type PublishedDesign, type Design, type DesignColour, type DesignPhoto, type DesignRecord, type Dim, type PhotoKind, type Rendition,
} from '../core/design.ts';
import { colourNumber, colourSeq, itemNumber } from '../core/item-number.ts';
import { PHOTO_TAG_DDL, isPictureGarment, photoTags, tagPhoto, weightOf, withFacts , PHOTO_ORIGIN_DDL, photoOrigins, withPictureRules, waitingForPicture, type PhotoOrigin } from './design-facts.ts';
import { LANG_LIST } from '../core/i18n.ts';
import { USES } from '../config/routes.ts';
import type { L10n } from '../core/types.ts';
import { generateFashion } from './fashion.ts';
import { praise } from './praise.ts';
import { GATE, PACK_IDS, isAdminStudioId, studioId, studioWear } from '../core/studio-pictures.ts';

type Row = { id: string; reference: string; draft: string; updated: string; published: string | null };
type Bytes = Uint8Array<ArrayBuffer>;
type FileRow = DesignPhoto & { mime: string; variant: string; design: string };
export const designId = (v: unknown): v is string => typeof v === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(v);
const text = (v: unknown, len: number) => typeof v === 'string' ? v.trim().slice(0, len) : '';
export const rows = async <T>(db: D1, q: string, ...v: unknown[]) => (await db.prepare(q).bind(...v).all()).results as T[];
export const run = (db: D1, q: string, ...v: unknown[]) => db.prepare(q).bind(...v).run();
/** JSON for the public catalogue: browsers and the edge may keep it a short while. */
const publicJson = (body: string, maxAge: number) => new Response(body, { headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': `public, max-age=${maxAge}`, 'x-robots-tag': 'noindex' } });
/** A request body as JSON; null when it is not JSON (the caller answers 400, never 500). */
async function body<T>(req: Request, max = 4096): Promise<T | null> {
  const raw = await req.text();
  if (raw.length > max) return null;
  try { const v = JSON.parse(raw); return v && typeof v === 'object' ? v as T : null; } catch { return null; }
}

/** base64 to bytes with a plain loop: Uint8Array.from(atob(s), fn) calls a function per byte (8 to 67 ms a photo). */
export function fromBase64(s: string): Bytes {
  const bin = atob(s), out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
/** Pixel size from the file header (JPEG, PNG, WebP), without decoding the image. */
export function imageSize(b: Uint8Array): { w: number; h: number } | null {
  if (b.length < 30) return null;
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return { w: ((b[16] << 24) | (b[17] << 16) | (b[18] << 8) | b[19]) >>> 0, h: ((b[20] << 24) | (b[21] << 16) | (b[22] << 8) | b[23]) >>> 0 };
  if (b[0] === 0x52 && b[1] === 0x49 && b[8] === 0x57 && b[9] === 0x45) {
    const tag = String.fromCharCode(b[12], b[13], b[14], b[15]);
    if (tag === 'VP8 ') return { w: (b[26] | (b[27] << 8)) & 0x3fff, h: (b[28] | (b[29] << 8)) & 0x3fff };
    if (tag === 'VP8L') { const bits = b[21] | (b[22] << 8) | (b[23] << 16) | (b[24] << 24); return { w: (bits & 0x3fff) + 1, h: ((bits >> 14) & 0x3fff) + 1 }; }
    if (tag === 'VP8X') return { w: 1 + (b[24] | (b[25] << 8) | (b[26] << 16)), h: 1 + (b[27] | (b[28] << 8) | (b[29] << 16)) };
    return null;
  }
  if (b[0] === 0xff && b[1] === 0xd8) {
    for (let i = 2; i + 9 < b.length;) {
      if (b[i] !== 0xff) { i++; continue; }
      const m = b[i + 1];
      if (m === 0xd8 || m === 0x01 || (m >= 0xd0 && m <= 0xd7)) { i += 2; continue; }
      if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) return { h: (b[i + 5] << 8) | b[i + 6], w: (b[i + 7] << 8) | b[i + 8] };
      i += 2 + ((b[i + 2] << 8) | b[i + 3]);
    }
  }
  return null;
}

// only a finished setup is shared between requests (see once() in chat.ts)
export const schema = once(async (db: D1) => {
    await db.exec('CREATE TABLE IF NOT EXISTS apparel_designs (id TEXT PRIMARY KEY, reference TEXT NOT NULL UNIQUE, draft TEXT NOT NULL, updated TEXT NOT NULL, published TEXT)');
    await db.exec('CREATE TABLE IF NOT EXISTS apparel_photo (id TEXT PRIMARY KEY, design TEXT NOT NULL, variant TEXT NOT NULL, kind TEXT NOT NULL, state TEXT NOT NULL, source TEXT NOT NULL, generated INTEGER NOT NULL, mime TEXT NOT NULL, hash TEXT NOT NULL)');
    await db.exec('CREATE TABLE IF NOT EXISTS apparel_photo_data (id TEXT NOT NULL, part INTEGER NOT NULL, data TEXT NOT NULL, PRIMARY KEY(id, part))');
    await db.exec('CREATE INDEX IF NOT EXISTS apparel_photo_design ON apparel_photo (design, kind, variant)');
    await db.exec('CREATE TABLE IF NOT EXISTS apparel_jobs (id TEXT PRIMARY KEY, design TEXT NOT NULL, variant TEXT NOT NULL, source TEXT NOT NULL, kind TEXT NOT NULL, state TEXT NOT NULL, started INTEGER NOT NULL)');
    await db.exec('CREATE INDEX IF NOT EXISTS apparel_jobs_started ON apparel_jobs (started)');
    // additive (December 2026): reference sequences, photo sizes and renditions (shop switches: core/shop-settings.ts)
    await db.exec('CREATE TABLE IF NOT EXISTS apparel_seq (name TEXT PRIMARY KEY, value INTEGER NOT NULL)');
    await db.exec(PHOTO_TAG_DDL); // contract C1: the garment a model image shows
    await db.exec(PHOTO_ORIGIN_DDL); // picture rules: where a photo added from the admin came from
    await db.exec('CREATE TABLE IF NOT EXISTS apparel_media (photo TEXT NOT NULL, size TEXT NOT NULL, mime TEXT NOT NULL, w INTEGER NOT NULL, h INTEGER NOT NULL, bytes INTEGER NOT NULL, PRIMARY KEY (photo, size))');
});
const record = (r: Row): DesignRecord => ({ id: r.id, reference: r.reference, draft: JSON.parse(r.draft), updated: r.updated, published: !!r.published });
const int = (v: unknown, max: number) => typeof v === 'number' && Number.isSafeInteger(v) && v > 0 && v <= max ? v : v === 0 ? 0 : null;
const unit = (v: unknown) => v === 'm' || v === 'piece' ? v : '';
const hex = (v: unknown) => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v) ? v.toUpperCase() : undefined;
const strings = (v: unknown, allowed: string[]) => Array.isArray(v) ? [...new Set(v.filter((x): x is string => typeof x === 'string' && allowed.includes(x)))] : [];
function l10n(v: unknown, len: number): L10n | undefined {
  if (!v || typeof v !== 'object') return undefined;
  const out: L10n = {};
  for (const l of LANG_LIST) { const s = text((v as Record<string, unknown>)[l], len); if (s) out[l] = s; }
  return Object.keys(out).length ? out : undefined;
}
function advanced(v: unknown): Advanced | undefined {
  if (!v || typeof v !== 'object') return undefined;
  const a = v as Record<string, unknown>, out: Advanced = {};
  const n = (k: 'gsm' | 'drape' | 'sheen' | 'stretchPct' | 'repeatCm', max: number) => { const x = int(a[k], max); if (x) out[k] = x; };
  n('gsm', 2000); n('drape', 5); n('sheen', 3); n('stretchPct', 300); n('repeatCm', 1000);
  if (a.opacity === 'opaque' || a.opacity === 'semi' || a.opacity === 'sheer') out.opacity = a.opacity;
  const origin = text(a.origin, 60); if (origin) out.origin = origin;
  return Object.keys(out).length ? out : undefined;
}
function stockOf(v: unknown): DesignColour['stock'] {
  if (!v || typeof v !== 'object') return undefined;
  const s = v as Record<string, unknown>, mode = s.mode === 'metres' || s.mode === 'pieces' ? s.mode : 'untracked';
  const qty = int(s.qty, 1_000_000), status = ['in', 'low', 'out', 'soon'].includes(s.status as string) ? s.status as 'in' : undefined;
  return { mode, ...(qty !== null ? { qty } : {}), ...(status ? { status } : {}) };
}
/** Colourways one design may hold: a whole shipment's photos (60 to 70) in one go, owner's order of 4 Dec 2026. */
export const MAX_COLOURS = 80;
/** A draft from the admin. References (SKUs) come from the stored draft, never from the browser; archive state too. */
function draftOf(v: Record<string, unknown>, stored?: Design): Design {
  const d = emptyDesign();
  for (const k of ['name', 'type', 'material', 'composition', 'description', 'designNo', 'care'] as const)
    d[k] = text(v[k], k === 'description' ? 800 : k === 'care' ? 220 : 100);
  d.widthCm = int(v.widthCm, 600); d.pieceCm = int(v.pieceCm, 50_000);
  d.costMinor = int(v.costMinor, 2_000_000); d.priceMinor = int(v.priceMinor, 2_000_000);
  d.buyUnit = unit(v.buyUnit); d.sellUnit = unit(v.sellUnit);
  d.source = designId(v.source) ? v.source : '';
  d.sources = Array.isArray(v.sources) ? [...new Set(v.sources.filter(designId))].slice(0, 30) : [];
  d.seasons = Array.isArray(v.seasons) ? [...new Set(v.seasons.filter(x => ['spring', 'summer', 'autumn', 'winter'].includes(x)))] : [];
  const extra: Partial<Design> = {
    nameI18n: l10n(v.nameI18n, 100), descriptionI18n: l10n(v.descriptionI18n, 800), uses: strings(v.uses, USES), careCodes: strings(v.careCodes, CARE_CODES),
    careNote: text(v.careNote, 300) || undefined, compositionConfirmed: typeof v.compositionConfirmed === 'boolean' ? v.compositionConfirmed : undefined,
    collection: text(v.collection, 60) || undefined, family: text(v.family, 60) || undefined, cover: v.cover === 'model' || v.cover === 'photo' ? v.cover : undefined, advanced: advanced(v.advanced),
    supplierId: text(v.supplierId, 60) || undefined, pattern: typeof v.pattern === 'string' && PATTERNS.includes(v.pattern) ? v.pattern : undefined,
    isNew: v.isNew === true ? true : undefined, archived: stored?.archived,
    // grams per running metre (contract C1); a draft saved by a form that does not show it keeps the stored value
    ...({ weightGm: 'weightGm' in v ? weightOf(v.weightGm) : weightOf((stored as { weightGm?: number } | undefined)?.weightGm) } as object),
  };
  for (const [k, x] of Object.entries(extra)) if (x !== undefined && !(Array.isArray(x) && !x.length)) (d as Record<string, unknown>)[k] = x;
  const skus = new Map((stored?.colours || []).map(c => [c.id, c.sku]));
  let defaulted = false;
  d.colours = Array.isArray(v.colours) ? v.colours.slice(0, MAX_COLOURS).filter(c => c && designId(c.id)).map(c => {
    const colour: DesignColour = { id: c.id, name: text(c.name, 65), colourNo: text(c.colourNo, 30), group: text(c.group, 60), source: designId(c.source) ? c.source : '', original: designId(c.original) ? c.original : '' };
    const sku = skus.get(c.id), price = int(c.priceMinor, 2_000_000), stock = stockOf(c.stock), names = l10n(c.nameI18n, 65);
    if (sku) colour.sku = sku;
    if (names) colour.nameI18n = names;
    if (hex(c.hex)) colour.hex = hex(c.hex);
    if (hex(c.hex2)) colour.hex2 = hex(c.hex2);
    if (stock) colour.stock = stock;
    if (price) colour.priceMinor = price;
    if (c.isDefault === true && !defaulted) { colour.isDefault = true; defaulted = true; }
    return colour;
  }) : [];
  if (d.colours.length !== new Set(d.colours.map(c => c.id)).size) throw new Error('duplicate colours');
  return d;
}
/** Next value of a named sequence, never below `floor` + 1 (atomic: one UPSERT ... RETURNING). */
async function nextSeq(db: D1, name: string, floor = 0) {
  const [r] = await rows<{ value: number }>(db, 'INSERT INTO apparel_seq (name, value) VALUES (?, ?) ON CONFLICT(name) DO UPDATE SET value = MAX(value, ?) + 1 RETURNING value', name, floor + 1, floor);
  return r.value;
}
// the owner's change shows in this isolate's next answer at once (worker/live-catalogue.ts reads the version again)
const bumpVersion = async (db: D1) => { const v = await nextSeq(db, 'published'); (await import('./live-catalogue.ts')).forgetLive(); return v; };
type MetaRow = FileRow & { w?: number | null; h?: number | null };
async function metadata(db: D1, id: string): Promise<MetaRow[]> {
  const files = await rows<MetaRow>(db, 'SELECT id, design, variant, kind, state, source, generated, mime FROM apparel_photo WHERE design = ? ORDER BY rowid', id);
  const sizes = await rows<{ photo: string; size: string; mime: string; w: number; h: number }>(db, 'SELECT m.photo, m.size, m.mime, m.w, m.h FROM apparel_media m JOIN apparel_photo p ON p.id = m.photo WHERE p.design = ?', id);
  const byId = new Map(files.map(f => [f.id, f]));
  for (const s of sizes) {
    const f = byId.get(s.photo);
    if (!f) continue;
    if (!s.size) { f.w = s.w; f.h = s.h; continue; }
    if ((RENDITIONS as readonly string[]).includes(s.size)) (f.r ||= {})[s.size as Rendition] = { w: s.w, h: s.h, m: s.mime } satisfies Dim;
  }
  return files;
}
const photoMime = (bytes: Uint8Array) => bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255 ? 'image/jpeg'
  : bytes.slice(0, 8).join(',') === '137,80,78,71,13,10,26,10' ? 'image/png'
  : new TextDecoder().decode(bytes.slice(0, 4)) === 'RIFF' && new TextDecoder().decode(bytes.slice(8, 12)) === 'WEBP' ? 'image/webp' : '';
function chunks(bytes: Uint8Array) {
  const blocks: string[] = [];
  for (let i = 0; i < bytes.length; i += 360_000) {
    const part = bytes.subarray(i, i + 360_000);
    let value = '';
    for (let j = 0; j < part.length; j += 8192) value += String.fromCharCode(...part.subarray(j, j + 8192));
    blocks.push(btoa(value));
  }
  return blocks;
}
/** A photo's bytes, or one of its renditions (stored as `<photo id>~<size>`). */
export async function imageBytes(db: D1, id: string, size: '' | Rendition = '') {
  const parts = await rows<{ data: string }>(db, 'SELECT data FROM apparel_photo_data WHERE id = ? ORDER BY part', size ? id + '~' + size : id);
  return parts.length ? fromBase64(parts.map(p => p.data).join('')) : null;
}
/** `origin` (picture rules, design-facts.ts) is recorded for a NEW photo only: the same bytes sent again keep the photo
 * they already are, so a product picture is never turned into a "roll photo" by a second upload. */
export async function putPhoto(db: D1, design: string, variant: string, kind: PhotoKind, source: string, bytes: Bytes, generated = false, origin?: PhotoOrigin, studio = false) {
  const mime = photoMime(bytes);
  if (!mime || bytes.length < 32 || bytes.length > (kind === 'source' ? 8_000_000 : 900_000)) return null;
  const hash = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)), b => b.toString(16).padStart(2, '0')).join('');
  const [old] = await rows<{ id: string }>(db, 'SELECT id FROM apparel_photo WHERE design = ? AND variant = ? AND kind = ? AND source = ? AND hash = ?', design, variant, kind, source, hash);
  if (old) return old.id;
  // a picture made by the admin's own studio carries the version digit 9 (tests/studio-pictures.test.ts reads it)
  const id = studio ? studioId(crypto.getRandomValues(new Uint8Array(16))) : crypto.randomUUID(), files = chunks(bytes), dims = imageSize(bytes);
  await db.batch([
    ...files.map((part, i) => db.prepare('INSERT INTO apparel_photo_data (id, part, data) VALUES (?, ?, ?)').bind(id, i, part)),
    db.prepare('INSERT INTO apparel_photo (id, design, variant, kind, state, source, generated, mime, hash) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)').bind(id, design, variant, kind, kind === 'original' || kind === 'source' ? 'approved' : 'review', source, generated ? 1 : 0, mime, hash),
    ...(dims ? [db.prepare("INSERT OR REPLACE INTO apparel_media (photo, size, mime, w, h, bytes) VALUES (?, '', ?, ?, ?, ?)").bind(id, mime, dims.w, dims.h, bytes.length)] : []),
    ...(origin ? [db.prepare('INSERT OR REPLACE INTO apparel_photo_origin (photo, origin, at) VALUES (?, ?, ?)').bind(id, origin, new Date().toISOString())] : []),
  ]);
  return id;
}
/** Store a smaller copy of a photo (made in the admin's browser): thumb for cards, ai under 512 px, swatch. */
async function putRendition(db: D1, photo: string, size: Rendition, bytes: Bytes) {
  const mime = photoMime(bytes), dims = imageSize(bytes);
  // the viewer copy (zoom) may be up to 2048 px and 1.5 MB; every other copy stays small
  const big = size === 'zoom';
  if (!mime || !dims || bytes.length > (big ? 1_500_000 : 600_000) || (size === 'ai' && (dims.w >= 512 || dims.h >= 512)) || Math.max(dims.w, dims.h) > (big ? 2048 : 1600)) return false;
  const key = photo + '~' + size;
  await db.batch([
    db.prepare('DELETE FROM apparel_photo_data WHERE id = ?').bind(key),
    ...chunks(bytes).map((part, i) => db.prepare('INSERT INTO apparel_photo_data (id, part, data) VALUES (?, ?, ?)').bind(key, i, part)),
    db.prepare('INSERT OR REPLACE INTO apparel_media (photo, size, mime, w, h, bytes) VALUES (?, ?, ?, ?, ?, ?)').bind(photo, size, mime, dims.w, dims.h, bytes.length),
  ]);
  return true;
}
/** Why a picture of the admin's own studio may not be saved (null: it may): the gate of docs/PICTURES.md on the numbers
 * the browser measured and on the picture's real size. The bolt is the product picture (1200 x 1200), a garment 768 x 960. */
export function studioRefusal(kind: string, qaRaw: string | null, dims: { w: number; h: number } | null): string | null {
  let qa: Record<string, unknown>;
  try { qa = JSON.parse(qaRaw || ''); } catch { return 'studio picture without its colour check'; }
  const n = (v: unknown) => typeof v === 'number' && Number.isFinite(v) ? v : Infinity;
  if (!qa || typeof qa !== 'object' || !dims) return 'studio picture without its colour check';
  if (kind === 'original') {
    if (Math.max(n(qa.de_mean), n(qa.de_median)) > GATE.deMax) return 'bolt colour off';
    if (dims.w !== GATE.bolt || dims.h !== GATE.bolt) return `the bolt must be ${GATE.bolt} x ${GATE.bolt}`;
    return null;
  }
  if (kind === 'model') {
    if (Math.max(n(qa.de_lit), n(qa.de_cast)) > GATE.deMax) return 'garment colour off';
    if (dims.w !== GATE.model[0] || dims.h !== GATE.model[1]) return `a garment must be ${GATE.model[0]} x ${GATE.model[1]}`;
    if (qa.scale_checked !== true) return 'the garment photograph’s scale was never measured';
    return null;
  }
  return 'the studio makes bolts and garments only';
}
const ownedAssets = (d: Design, images: FileRow[]) =>
  [d.source, ...(d.sources || []), ...d.colours.map(c => c.source)].filter(Boolean).every(id => images.some(a => a.id === id && a.kind === 'source')) &&
  d.colours.every(c => !c.original || images.some(a => a.id === c.original && a.variant === c.id && a.kind === 'original'));
const sizeParam = (url: URL): '' | Rendition => { const s = url.searchParams.get('s') || ''; return (RENDITIONS as readonly string[]).includes(s) ? s as Rendition : ''; };
/** A photo. Public: only photos named by a published snapshot, immutable by id (a new photo gets a new id). */
const media = async (db: D1, id: string, privateView: boolean, size: '' | Rendition) => {
  const [row] = await rows<{ kind: string; mime: string; rmime: string | null; live: number }>(db,
    "SELECT p.kind, p.mime, m.mime AS rmime, CASE WHEN d.published IS NULL THEN 0 ELSE instr(d.published, '\"' || p.id || '\"') END AS live FROM apparel_photo p JOIN apparel_designs d ON d.id = p.design LEFT JOIN apparel_media m ON m.photo = p.id AND m.size = ? WHERE p.id = ?", size, id);
  const missing = () => json({ error: 'not found' }, 404);
  if (!row || (!privateView && (!row.live || row.kind === 'source'))) return missing();
  const bytes = await imageBytes(db, id, row.rmime ? size : '');
  if (!bytes) return missing();
  return new Response(bytes, { headers: { 'content-type': row.rmime || row.mime, 'x-content-type-options': 'nosniff', 'cache-control': privateView ? 'private, no-store' : 'public, max-age=31536000, immutable', 'x-robots-tag': 'noindex', 'cross-origin-resource-policy': 'same-origin' } });
};

/** Published snapshots for the shop (bake, live overlay, advisor): concatenated as stored, never parsed here (only an old
 * family name is swapped for its key). */
export async function publishedDesigns(db: D1) {
  const live = await rows<{ published: string }>(db, "SELECT published FROM apparel_designs WHERE published IS NOT NULL AND json_extract(draft, '$.archived') IS NULL ORDER BY updated DESC LIMIT 200");
  // a snapshot published before 4 Dec 2026 may carry the family as staff typed it: the shop only ever gets the neutral key
  return live.map(r => r.published.replace(/"family":"([^"\\]{1,60})"/, (m, f: string) => { const k = shopFamilyKey(f); return knownFamily(k) && k !== f ? `"family":"${k}"` : m; }));
}
export async function catalogueVersion(db: D1) {
  const [r] = await rows<{ value: number }>(db, "SELECT value FROM apparel_seq WHERE name = 'published'");
  return r?.value || 0;
}

/** A published snapshot as the public answer gives it (/api/designs; second check, 11 Dec 2026): the material by its shop
 * key (a neutral one for the Peach fabrics), no composition text that names their private material, no flag saying how a
 * picture was made. The shop builds the same product from it as from the stored snapshot (core/design.ts
 * designToProduct reads the key, and never shows such a composition); the Worker's own catalogue reads the stored one. */
export function publicSnapshot(json: string): string {
  const d = JSON.parse(json) as PublishedDesign;
  return JSON.stringify({ ...publicFacts(d),
    colours: (d.colours || []).map(c => ({ ...c, images: (c.images || []).map(({ generated: _made, ...im }) => im) })) });
}

export async function designs(req: Request, env: Env, ctx: Ctx, url: URL) {
  const db = env.DB, path = url.pathname, method = req.method;
  if (!db) return json({ error: 'catalogue storage unavailable' }, 503);
  const admin = path.startsWith('/api/admin/');
  if (admin && !(await ownerAuthorized(req, env))) return json({ error: 'unauthorized' }, 401);
  await schema(db);
  const image = /^\/api\/(?:admin\/)?design-photos\/([0-9a-f-]+)$/.exec(path);
  if (image && designId(image[1]) && method === 'GET') return media(db, image[1], admin, sizeParam(url));
  if (path === '/api/designs' && method === 'GET') {
    const [list, version] = await Promise.all([publishedDesigns(db), catalogueVersion(db)]);
    return publicJson(`{"version":${version},"designs":[${list.map(publicSnapshot).join(',')}]}`, 60);
  }
  if (path === '/api/admin/designs' && method === 'GET') {
    // rolls: the private roll photos (picture rules of 3 December), so no admin list shows one in place of a product picture
    const rolls = (await rows<{ photo: string }>(db, "SELECT photo FROM apparel_photo_origin WHERE origin IN ('roll', 'studio-todo')").catch(() => [])).map(r => r.photo);
    // pending: published fabrics whose price, name, facts or pictures changed since the deploy (they wait for the next
    // update of the site; sold out and withdrawals apply at once), so the admin never says « the shop shows it » for them
    let pending: string[] = [];
    try { const { shopCatalogue } = await import('./live-catalogue.ts'); if (env.ASSETS) pending = (await shopCatalogue(env, req.url)).pending; } catch { /* no catalogue: nothing flagged */ }
    return json({ designs: (await rows<Row>(db, 'SELECT * FROM apparel_designs ORDER BY updated DESC LIMIT 200')).map(record), generation: env.FASHION_ENABLED === '1' && !!env.AI, rolls, pending });
  }
  if (path === '/api/admin/designs/praise' && method === 'POST') return praise(req, env);
  if (path === '/api/admin/designs' && method === 'POST') {
    const id = crypto.randomUUID(), updated = new Date().toISOString();
    // the next number is above every number ever given, whatever its prefix (AT- today, the first nine had another)
    const [top] = await rows<{ n: number | null }>(db, "SELECT MAX(CAST(substr(reference, instr(reference, '-') + 1, 6) AS INTEGER)) AS n FROM apparel_designs WHERE reference GLOB '*-[0-9][0-9][0-9][0-9][0-9][0-9]'");
    const ref = itemNumber(await nextSeq(db, 'design', top?.n || 0));
    await run(db, 'INSERT INTO apparel_designs (id, reference, draft, updated) VALUES (?, ?, ?, ?)', id, ref, JSON.stringify(emptyDesign()), updated);
    return json({ id, reference: ref, updated }, 201);
  }
  // « Créer les photos du studio » (client/admin-studio.ts): one private studio base (a bolt's light passes or a garment
  // photograph), kept in BLOB parts by scripts/studio-packs.ts; gzip bytes, owner only like every /api/admin/ route, never
  // on the public site
  const pack = /^\/api\/admin\/designs\/studio-pack\/([a-z0-9-]{1,32})$/.exec(path);
  if (pack && method === 'GET') {
    if (!PACK_IDS.includes(pack[1])) return json({ error: 'not found' }, 404);
    const parts = await rows<{ data: number[] | ArrayBuffer }>(db, 'SELECT data FROM studio_pack WHERE id = ? ORDER BY part', pack[1]).catch(() => []);
    if (!parts.length) return json({ error: 'not found' }, 404);
    const bufs = parts.map(p => p.data instanceof ArrayBuffer ? new Uint8Array(p.data) : Uint8Array.from(p.data)), bytes = new Uint8Array(bufs.reduce((n, b) => n + b.length, 0));
    bufs.reduce((at, b) => (bytes.set(b, at), at + b.length), 0);
    return new Response(bytes, { headers: { 'content-type': 'application/gzip', 'cache-control': 'private, max-age=3600' } });
  }
  const match = /^\/api\/admin\/designs\/([0-9a-f-]+)(?:\/(photos|publish|lookbook|preview|review|generate|archive|stock|studio)(?:\/([0-9a-f-]+)\/(renditions))?)?$/.exec(path);
  if (!match || !designId(match[1])) return json({ error: 'not found' }, 404);
  const [, id, action, photoId, sub] = match, [row] = await rows<Row>(db, 'SELECT * FROM apparel_designs WHERE id = ?', id);
  if (!row) return json({ error: 'not found' }, 404);
  const current = record(row);
  if (!action && method === 'GET') {
    const jobs = await rows(db, "SELECT id, variant, source, kind, CASE WHEN state = 'generating' AND started < ? THEN 'failed' ELSE state END AS state FROM apparel_jobs WHERE design = ? ORDER BY started DESC LIMIT 100", Date.now() - 180_000, id);
    const origins = await photoOrigins(db, id);
    return json({ record: current, photos: await metadata(db, id), jobs, generation: env.FASHION_ENABLED === '1' && !!env.AI, tags: Object.fromEntries(await photoTags(db, id)), origins: Object.fromEntries(origins), waiting: waitingForPicture(current.draft.colours, origins) });
  }
  if (action === 'photos' && sub === 'renditions' && method === 'POST') {
    const size = url.searchParams.get('size') as Rendition;
    if (!designId(photoId) || !(RENDITIONS as readonly string[]).includes(size)) return json({ error: 'invalid rendition' }, 400);
    const [photo] = await rows<{ kind: string }>(db, 'SELECT kind FROM apparel_photo WHERE id = ? AND design = ?', photoId, id);
    if (!photo || photo.kind === 'source') return json({ error: 'not found' }, 404);
    if (Number(req.headers.get('content-length')) > 600_000) return json({ error: 'image too large' }, 413);
    return await putRendition(db, photoId, size, new Uint8Array(await req.arrayBuffer())) ? json({ ok: true }, 201) : json({ error: 'unsupported image or wrong size' }, 400);
  }
  if (action === 'photos' && !sub && method === 'POST') {
    const kind = url.searchParams.get('kind') as PhotoKind;
    const variant = url.searchParams.get('variant') || '';
    if (kind !== 'source' && (kind !== 'original' && !FASHION_KINDS.includes(kind as never) || !designId(variant))) return json({ error: 'invalid photo selection' }, 400);
    const max = kind === 'source' ? 8_000_000 : 900_000;
    if (Number(req.headers.get('content-length')) > max) return json({ error: 'image too large' }, 413);
    const file = new Uint8Array(await req.arrayBuffer());
    const images = await metadata(db, id);
    if (images.length >= 240) return json({ error: 'image limit reached' }, 409);
    let source = FASHION_KINDS.includes(kind as never) ? current.draft.colours.find(c => c.id === variant)?.original : '';
    if (source === undefined) return json({ error: 'save the colourway and its genuine photograph first' }, 409);
    // a roll photo uploaded in the editor (raw=1) stays private: the colourway waits for its product picture
    // a picture of the admin's own studio (studio=1) comes with its gate numbers and must pass the gate again here
    const studio = url.searchParams.get('studio') === '1';
    if (studio) { const why = studioRefusal(kind, url.searchParams.get('qa'), imageSize(file)); if (why) return json({ error: why }, 400); }
    // a studio garment is made for the studio's new bolt of this colour, which is not the colour's picture yet: it waits, not
    // approved and so never shown, until the switch below makes the whole set the colour's at once
    const pendingBolt = url.searchParams.get('source');
    if (studio && kind === 'model' && pendingBolt) {
      const b = images.find(i => i.id === pendingBolt);
      if (!b || b.kind !== 'original' || b.variant !== variant || !isAdminStudioId(b.id)) return json({ error: 'not a studio bolt of this colour' }, 400);
      source = b.id;
    }
    const photo = await putPhoto(db, id, kind === 'source' ? '' : variant, kind, source, file, !studio && FASHION_KINDS.includes(kind as never) && url.searchParams.get('generated') === '1', !studio && kind === 'original' && url.searchParams.get('raw') === '1' ? 'roll' : undefined, studio);
    return photo ? json({ id: photo }, 201) : json({ error: 'unsupported image or image too large' }, 400);
  }
  // an archived design (the old single Peach record) has no shop preview any more
  const weight = (current.draft as { weightGm?: number }).weightGm;
  if (action === 'preview' && method === 'GET') return current.draft.archived ? json({ error: 'archived' }, 404) : json({ design: publicFacts(withPictureRules(withFacts(publicDesign(current, await metadata(db, id)), weight, await photoTags(db, id)), await photoOrigins(db, id))) });
  if (action === 'generate' && method === 'POST') {
    const raw = await req.text();
    try { JSON.parse(raw); } catch { return json({ error: 'invalid JSON' }, 400); }
    return generateFashion(new Request(req.url, { method: 'POST', headers: req.headers, body: raw }), env, ctx, current);
  }
  if (action === 'review' && method === 'POST') {
    const b = await body<{ photo?: string; state?: string; garment?: string; studio?: string }>(req);
    // the admin's studio refused this colour's roll photo: it stays private and the colour waits for the PC studio
    if (b && designId(b.photo) && b.studio === 'todo') {
      const raw = (await metadata(db, id)).find(p => p.id === b.photo);
      if (!raw || raw.kind !== 'original') return json({ error: 'invalid photo' }, 400);
      // only a raw roll photo: a product picture already on the shop is never hidden by a refused attempt
      if (!['roll', 'studio-todo'].includes((await photoOrigins(db, id)).get(raw.id) || '')) return json({ ok: true, marked: false });
      await run(db, 'INSERT OR REPLACE INTO apparel_photo_origin (photo, origin, at) VALUES (?, ?, ?)', raw.id, 'studio-todo', new Date().toISOString());
      return json({ ok: true });
    }
    // the garment a model image shows ("See it as" on the shop): set or cleared on its own, applied at the next publish
    if (b && designId(b.photo) && b.state === undefined && typeof b.garment === 'string') {
      const tagged = (await metadata(db, id)).find(p => p.id === b.photo);
      if (!tagged || tagged.kind !== 'model' || (b.garment && !isPictureGarment(b.garment))) return json({ error: 'invalid garment' }, 400);
      await tagPhoto(db, tagged.id, isPictureGarment(b.garment) ? b.garment : null);
      return json({ ok: true });
    }
    if (!b || !designId(b.photo) || !['approved', 'rejected'].includes(b.state || '')) return json({ error: 'invalid review' }, 400);
    const photo = (await metadata(db, id)).find(p => p.id === b.photo);
    if (!photo || !FASHION_KINDS.includes(photo.kind as never) || !current.draft.colours.some(c => c.id === photo.variant && c.original === photo.source)) return json({ error: 'outdated photo' }, 409);
    await run(db, 'UPDATE apparel_photo SET state = ? WHERE id = ? AND design = ?', b.state, b.photo, id);
    return json({ ok: true });
  }
  // « Créer les photos du studio » (client/admin-studio.ts): every picture is uploaded first without being the colour's, then
  // this one call makes the new bolt and its garments the colour's pictures in one D1 batch, only when the set is complete for
  // the fabric's rule (core/studio-pictures.ts studioWear: the bolt, then the garments in their order, cold-season first).
  // A failed attempt is removed with { discard }: the colour's live pictures stay exactly as they were.
  if (action === 'studio' && method === 'POST') {
    const b = await body<{ colour?: string; original?: string; models?: { photo?: string; garment?: string }[]; discard?: string[] }>(req);
    if (!b) return json({ error: 'invalid studio request' }, 400);
    const images = await metadata(db, id), draftText = JSON.stringify(current.draft), live = row.published || '';
    const originals = new Set(current.draft.colours.map(c => c.original).filter(Boolean));
    if (Array.isArray(b.discard)) {
      // only what an attempt left behind: a studio bolt no colour shows, and garments still waiting for such a bolt
      const gone = images.filter(p => b.discard!.includes(p.id) && isAdminStudioId(p.id) && !draftText.includes(p.id) && !live.includes(p.id) &&
        (p.kind === 'original' || (p.kind === 'model' && p.state === 'review' && !originals.has(p.source)))).map(p => p.id);
      if (gone.length) await db.batch(gone.flatMap(p => [
        db.prepare("DELETE FROM apparel_photo_data WHERE id = ? OR id LIKE ? || '~%'").bind(p, p),
        db.prepare('DELETE FROM apparel_media WHERE photo = ?').bind(p),
        db.prepare('DELETE FROM apparel_photo_origin WHERE photo = ?').bind(p),
        db.prepare('DELETE FROM apparel_photo_tag WHERE photo = ?').bind(p),
        db.prepare('DELETE FROM apparel_photo WHERE id = ? AND design = ?').bind(p, id),
      ]));
      return json({ ok: true, removed: gone });
    }
    const c = current.draft.colours.find(x => x.id === b.colour);
    if (!c) return json({ error: 'no such colour' }, 404);
    const bolt = images.find(i => i.id === b.original);
    if (!bolt || bolt.kind !== 'original' || bolt.variant !== c.id || !isAdminStudioId(bolt.id)) return json({ error: 'not a studio bolt of this colour' }, 400);
    const want = studioWear({ ref: current.reference, type: current.draft.type, family: current.draft.family, pattern: current.draft.pattern });
    const ms = Array.isArray(b.models) ? b.models : [];
    if (ms.map(m => m.garment).join('+') !== want.join('+')) return json({ error: `incomplete set: after its bolt this colour shows ${want.join(', ') || 'nothing (a plain fabric)'}, in that order` }, 409);
    const garments = ms.map(m => images.find(i => i.id === m.photo));
    if (garments.some(g => !g || g.kind !== 'model' || g.variant !== c.id || g.source !== bolt.id || !isAdminStudioId(g.id))) return json({ error: 'a garment is not a studio picture made for this bolt' }, 400);
    const lacks = [bolt, ...garments as MetaRow[]].find((p, i) => (i ? ['thumb', 'ai'] : ['thumb', 'ai', 'swatch', 'zoom', 'tile']).some(r => !p.r?.[r as Rendition]));
    if (lacks) return json({ error: 'a picture is missing one of its copies' }, 409);
    const draft: Design = { ...current.draft, colours: current.draft.colours.map(x => x.id === c.id ? { ...x, original: bolt.id } : x) };
    if (!ownedAssets(draft, images)) return json({ error: 'invalid photo association' }, 400);
    await db.exec(PHOTO_TAG_DDL);
    const updated = new Date().toISOString(), ok = 'EXISTS (SELECT 1 FROM apparel_designs WHERE id = ? AND updated = ?)';
    // one batch, one transaction: every statement after the first applies only if the draft was this one (nobody saved since)
    await db.batch([
      db.prepare('UPDATE apparel_designs SET draft = ?, updated = ? WHERE id = ? AND updated = ?').bind(JSON.stringify(draft), updated, id, row.updated),
      db.prepare(`UPDATE apparel_photo SET state = 'rejected' WHERE design = ? AND variant = ? AND kind != 'original' AND kind != 'source' AND source = ? AND ${ok}`).bind(id, c.id, c.original, id, updated),
      ...ms.flatMap(m => [
        db.prepare(`UPDATE apparel_photo SET state = 'approved' WHERE id = ? AND design = ? AND ${ok}`).bind(m.photo, id, id, updated),
        db.prepare(`INSERT INTO apparel_photo_tag (photo, garment) SELECT ?, ? WHERE ${ok} ON CONFLICT(photo) DO UPDATE SET garment = excluded.garment`).bind(m.photo, m.garment, id, updated),
      ]),
    ]);
    const [now] = await rows<{ updated: string }>(db, 'SELECT updated FROM apparel_designs WHERE id = ?', id);
    return now?.updated === updated ? json({ ok: true, updated }) : json({ error: 'draft changed, reopen it to continue' }, 409);
  }
  if (!action && method === 'PUT') {
    const raw = await req.text();
    if (raw.length > 120_000) return json({ error: 'draft too large' }, 413);
    let input: Record<string, unknown>;
    try { input = JSON.parse(raw); } catch { return json({ error: 'invalid JSON' }, 400); }
    if (!input || typeof input !== 'object' || Array.isArray(input)) return json({ error: 'invalid draft' }, 400);
    let draft: Design;
    try { draft = draftOf(input, current.draft); } catch { return json({ error: 'invalid draft' }, 400); }
    if (!ownedAssets(draft, await metadata(db, id))) return json({ error: 'invalid photo association' }, 400);
    // a new colourway gets the next number of this design (-01, -02 ...), once; a removed number is never given again
    const top = Math.max(0, ...current.draft.colours.map(c => colourSeq(c.sku)), ...draft.colours.map(c => colourSeq(c.sku)));
    for (const c of draft.colours) if (!c.sku) c.sku = colourNumber(current.reference, await nextSeq(db, 'colour:' + id, top));
    const updated = new Date().toISOString();
    const changed = await rows(db, 'UPDATE apparel_designs SET draft = ?, updated = ? WHERE id = ? AND updated = ? RETURNING id', JSON.stringify(draft), updated, id, input.updated);
    return changed.length ? json({ updated, skus: Object.fromEntries(draft.colours.map(c => [c.id, c.sku])) }) : json({ error: 'draft changed, reopen it to continue' }, 409);
  }
  const firstPublished = row.published ? (/"publishedAt":"([0-9-]{10})"/.exec(row.published)?.[1]) : undefined;
  const today = new Date().toISOString().slice(0, 10);
  if (action === 'lookbook' && method === 'POST') {
    const d = current.draft, images = await metadata(db, id);
    if (d.archived) return json({ error: 'restore the design first' }, 409);
    if (!d.name || !d.colours.length || d.colours.some(c => !c.name || !c.original) || !ownedAssets(d, images)) return json({ error: 'confirm a name and genuine photographs' }, 409);
    const doc = withPictureRules(withFacts(publicDesign(current, images, true, firstPublished || today), undefined, await photoTags(db, id)), await photoOrigins(db, id));
    const frozen = await pricesFrozen(db, row.published, doc);
    if (frozen) return json({ error: frozen }, 409);
    const changed = await rows(db, 'UPDATE apparel_designs SET published = ? WHERE id = ? AND updated = ? RETURNING id', JSON.stringify(doc), id, row.updated);
    if (changed.length) { await bumpVersion(db); ctx.waitUntil(recordPricesSure(db, env, undefined, 'lookbook publish')); }
    return changed.length ? json({ ok: true }) : json({ error: 'draft changed, reopen it to continue' }, 409);
  }
  if (action === 'publish' && method === 'POST') {
    const images = await metadata(db, id);
    if (current.draft.archived) return json({ error: 'restore the design first' }, 409);
    if (!designReady(current.draft) || !ownedAssets(current.draft, images)) return json({ error: 'confirm name, type, material, fibre percentages (or the material as stated), width, selling price and unit, and each genuine colourway photo' }, 409);
    const doc = withPictureRules(withFacts(publicDesign(current, images, false, firstPublished || today), weight, await photoTags(db, id)), await photoOrigins(db, id));
    // a fabric in a running sale keeps its prices to the sale's last day (legal check of 4 Dec 2026: its crossed-out price is
    // the normal price of its 30 days before; a new price would cross out one never charged, or sell under cost)
    const frozen = await pricesFrozen(db, row.published, doc);
    if (frozen) return json({ error: frozen }, 409);
    const changed = await rows(db, 'UPDATE apparel_designs SET published = ? WHERE id = ? AND updated = ? RETURNING id', JSON.stringify(doc), id, row.updated);
    if (changed.length) { await bumpVersion(db); ctx.waitUntil(recordPricesSure(db, env, undefined, 'publish')); }
    return changed.length ? json({ ok: true }) : json({ error: 'draft changed, reopen it to continue' }, 409);
  }
  // « Épuisé » / « Disponible » (release 10 Dec 2026): one colour or the whole product, on the draft AND the published
  // snapshot at once, so the shop refuses or sells it again without a publish or a deploy (no price changes here, so a
  // running sale never blocks it). Only the status is public: never a quantity (core/design.ts colourStock).
  if (action === 'stock' && method === 'POST') {
    const b = await body<{ colour?: string; status?: string }>(req);
    const status = b?.status === 'out' ? 'out' : b?.status === 'in' ? 'in' : null, all = !b?.colour || b.colour === 'all';
    if (!b || !status || (!all && !designId(b.colour))) return json({ error: 'choose a colour (or all) and in or out' }, 400);
    const d = current.draft, hit = all ? d.colours : d.colours.filter(c => c.id === b.colour);
    if (!hit.length) return json({ error: 'no such colour' }, 404);
    // « Disponible » means available until marked out again (owner's rule of 10 Dec 2026: the shop never counts metres), so
    // it clears a counted quantity that would still publish the colour as out; « Épuisé » keeps the rest of the record
    const draft: Design = { ...d, colours: d.colours.map(c => !hit.includes(c) ? c : { ...c, stock: status === 'in' ? { mode: 'untracked' as const, status: 'in' as const } : { ...(c.stock || { mode: 'untracked' as const }), status } }) };
    const updated = new Date().toISOString();
    let pub = row.published;
    if (pub) {
      const snap = JSON.parse(pub) as { sellUnit?: Design['sellUnit']; colours?: { id: string; stock?: unknown }[] };
      for (const c of snap.colours || []) { const n = draft.colours.find(x => x.id === c.id); if (n && hit.some(h => h.id === c.id)) c.stock = colourStock(n, snap.sellUnit || d.sellUnit); }
      pub = JSON.stringify(snap);
    }
    const changed = await rows(db, 'UPDATE apparel_designs SET draft = ?, updated = ?, published = ? WHERE id = ? AND updated = ? AND published IS ? RETURNING id', JSON.stringify(draft), updated, pub, id, row.updated, row.published);
    if (!changed.length) return json({ error: 'draft changed, reopen it to continue' }, 409);
    if (pub) await bumpVersion(db);
    // what the shop now does with each colour (the published rule, not the draft's word)
    return json({ ok: true, updated, stock: Object.fromEntries(draft.colours.map(c => [c.id, colourStock(c, d.sellUnit).status === 'out' || colourStock(c, d.sellUnit).status === 'soon' ? 'out' : 'in'])) });
  }
  if (action === 'publish' && method === 'DELETE') {
    await run(db, 'UPDATE apparel_designs SET published = NULL WHERE id = ?', id);
    await bumpVersion(db);
    return json({ ok: true });
  }
  if (action === 'archive' && (method === 'POST' || method === 'DELETE')) {
    const draft = { ...current.draft };
    if (method === 'POST') draft.archived = new Date().toISOString(); else delete draft.archived;
    const updated = new Date().toISOString();
    await run(db, `UPDATE apparel_designs SET draft = ?, updated = ?${method === 'POST' ? ', published = NULL' : ''} WHERE id = ?`, JSON.stringify(draft), updated, id);
    await bumpVersion(db);
    return json({ ok: true, updated });
  }
  return json({ error: 'method not allowed' }, 405);
}
