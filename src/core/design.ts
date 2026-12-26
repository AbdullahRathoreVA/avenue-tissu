// The real catalogue: one record = one print design, its colours are colourways (D1 `apparel_*` tables).
// The draft is private (purchase cost, supplier, design and colour numbers); publicDesign() is the allowlisted
// snapshot the shop may see, and designToProduct() turns that snapshot into the storefront's ProductPublic.
// Unknown facts stay empty: the views show only what the owner stated (never invented composition, care, weight).
import type { GarmentTag, L10n, Lang, MediaItem, Opacity, ProductPublic, PublicVariant } from './types.ts';
import { LANG_LIST, LANGS } from './i18n.ts';
import { MATERIALS, USES } from '../config/routes.ts';
import { CUT_MAX_CM, CUT_MIN_CM, CUT_STEP_CM } from './cut.ts';
import { familyKey, knownFamily } from './fabric-family.ts';
import { MARKUP_DEFAULT, normalMinor } from './pricing.ts';
import { NO_HEX } from './colour.ts';
/** The public family of a design: a known family by key; one staff added keeps the name they typed. */
const familyOfDesign = (typed?: string) => { const key = familyKey(typed || ''); return !key ? {} : knownFamily(key) ? { family: key } : { family: key, familyName: typed!.trim().slice(0, 60) }; };

export const FASHION_KINDS = ['fabric', 'detail', 'model', 'alternative', 'hybrid'] as const;
export type FashionKind = typeof FASHION_KINDS[number];
export type PhotoKind = 'source' | 'original' | FashionKind;
/** Other copies stored next to a photo: cards and lists, the AI input (under 512 px), the swatch drawn in /img/sw/<variant>.svg,
 * and (3 December 2026) a larger copy for the full-screen viewer, up to 2000 px, made only when the source is bigger than
 * the page picture (1200 px, the photo's own bytes). */
export const RENDITIONS = ['thumb', 'ai', 'swatch', 'zoom', 'tile'] as const;
export type Rendition = typeof RENDITIONS[number];
export type Dim = { w: number; h: number; m: string };
export const PATTERNS = ['solid', 'floral', 'stripe', 'check', 'dots', 'geometric', 'embroidered', 'lace', 'fruit', 'animal', 'abstract'];
export const CARE_CODES = ['w30', 'w40', 'hand', 'dryclean', 'nodry', 'iron1', 'iron2', 'iron3', 'nobleach', 'wipe', 'prewash'];
export type ColourStock = { mode: 'untracked' | 'metres' | 'pieces'; qty?: number; status?: 'in' | 'low' | 'out' | 'soon' };
export type DesignColour = {
  id: string; name: string; colourNo: string; original: string; group?: string; source?: string;
  nameI18n?: L10n; hex?: string; hex2?: string; sku?: string; stock?: ColourStock; priceMinor?: number | null; isDefault?: boolean;
};
export type Advanced = { gsm?: number; drape?: number; sheen?: number; opacity?: Opacity; stretchPct?: number; repeatCm?: number; origin?: string };
export type Design = {
  name: string; type: string; material: string; composition: string; widthCm: number | null; description: string;
  priceMinor: number | null; costMinor?: number | null; buyUnit: '' | 'm' | 'piece'; sellUnit: '' | 'm' | 'piece';
  pieceCm: number | null; designNo: string; seasons: string[]; care: string; source: string; sources?: string[]; colours: DesignColour[];
  nameI18n?: L10n; descriptionI18n?: L10n; uses?: string[]; careCodes?: string[]; careNote?: string; compositionConfirmed?: boolean;
  collection?: string; cover?: 'model' | 'photo'; advanced?: Advanced; supplierId?: string; pattern?: string; isNew?: boolean;
  /** The fabric family staff chose or added (« Velours », « Johara »...). */ family?: string;
  /** Set by the server when the owner archives a design (it is unpublished and kept). */ archived?: string;
};
export type DesignRecord = { id: string; reference: string; updated: string; draft: Design; published: boolean };
export type DesignPhoto = { id: string; variant: string; kind: PhotoKind; state: 'review' | 'approved' | 'rejected'; source: string; generated: boolean; w?: number | null; h?: number | null; mime?: string; r?: Partial<Record<Rendition, Dim>> };
export type PubPhoto = { id: string; w?: number; h?: number; m?: string; r?: Partial<Record<Rendition, Dim>> };
export type PubImage = PubPhoto & { kind: FashionKind; generated: boolean; /** contract C1: the garment a model image shows */ garment?: GarmentTag };
export const GARMENT_TAGS: readonly GarmentTag[] = ['dress', 'skirt', 'blouse', 'trousers', 'camisole'];
export type PubColour = {
  id: string; name: string; sku: string; original: string; group?: string; images: PubImage[]; photo?: PubPhoto;
  nameI18n?: L10n; hex?: string; hex2?: string; stock?: { status: 'in' | 'low' | 'out' | 'soon'; maxCm: number }; priceMinor?: number; isDefault?: boolean;
};
export type PublishedDesign = {
  id: string; name: string; type: string; material: string; composition: string; description: string; widthCm: number | null; priceMinor: number | null;
  sellUnit: '' | 'm' | 'piece'; pieceCm: number | null; seasons: string[]; care: string; colours: PubColour[];
  ref?: string; nameI18n?: L10n; descriptionI18n?: L10n; uses?: string[]; careCodes?: string[]; careNote?: string; compositionConfirmed?: boolean;
  collection?: string; cover?: 'model' | 'photo'; pattern?: string; advanced?: Advanced; isNew?: boolean; publishedAt?: string; family?: string;
  /** contract C1: grams per running metre (1 to 2000), only when the owner entered it */ weightGm?: number;
};

export function emptyDesign(): Design {
  return { name: '', type: '', material: '', composition: '', widthCm: null, description: '', priceMinor: null, buyUnit: '', sellUnit: '', pieceCm: null, designNo: '', seasons: [], care: '', source: '', colours: [] };
}
const percentages = (composition: string) => composition.split(/(?<=\p{L})\s*[,;]\s*/u).map(part => {
  const match = /^\s*(\d+(?:[.,]\d+)?)\s*%\s*([\p{L}][\p{L}\p{M} -]+)\s*$/u.exec(part);
  return match ? [Number(match[1].replace(',', '.')), match[2].trim()] as const : null;
});
const compositionOk = (composition: string) => {
  const parts = percentages(composition);
  return parts.every(p => p && p[0] > 0) && Math.abs(parts.reduce((a, p) => a + (p ? p[0] : 0), 0) - 100) < 0.001;
};
/** Ready to sell: name, type, material, width, price and unit, a genuine photo per colourway, and fibre percentages that
 * add up to 100 %, unless the owner states the material without percentages (compositionConfirmed false, composition empty). */
export function designReady(d: Design) {
  const composition = d.composition.trim() ? compositionOk(d.composition) : d.compositionConfirmed === false;
  return !!(d.name && d.type && d.material && d.widthCm && composition && d.priceMinor && d.sellUnit && (d.sellUnit !== 'piece' || d.pieceCm) && d.colours.length && d.colours.every(c => c.name && c.original));
}

// ---------- references: LSV-000123 for a design, -01, -02 per colourway; assigned once, never reused ----------
export const designRef = (n: number) => 'LSV-' + String(n).padStart(6, '0');
export const colourSku = (ref: string, n: number) => ref + '-' + String(n).padStart(2, '0');
export const skuNumber = (sku: string | undefined) => { const m = /-(\d{2,})$/.exec(sku || ''); return m ? Number(m[1]) : 0; };

// ---------- the public snapshot ----------
const words = (l: L10n | undefined, max = 120) => {
  const out: L10n = {};
  for (const k of LANG_LIST) { const v = l?.[k]; if (typeof v === 'string' && v.trim()) out[k] = v.trim().slice(0, max); }
  return Object.keys(out).length ? out : undefined;
};
const pubPhoto = (p: DesignPhoto | undefined, id: string): PubPhoto => ({ id, ...(p?.w && p.h ? { w: p.w, h: p.h, ...(p.mime ? { m: p.mime } : {}) } : {}), ...(p?.r && Object.keys(p.r).length ? { r: p.r } : {}) });
/** What a colourway can be ordered up to, and how it shows (stock not counted = orderable up to one roll). Owner's rule of
 * 10 Dec 2026: the shop never shows how many metres it has, so a colour sold by the metre is either orderable up to one
 * roll (4000 cm, then the cut rule) or « Épuisé » (0); the counted quantity stays in the private draft. */
export function colourStock(c: DesignColour, unit: Design['sellUnit']): { status: 'in' | 'low' | 'out' | 'soon'; maxCm: number } {
  const s = c.stock, cap = unit === 'piece' ? 999 : 4000;
  if (s?.status === 'soon' || s?.status === 'out') return { status: s.status, maxCm: 0 };
  if (!s || s.mode === 'untracked') return { status: s?.status === 'low' ? 'low' : 'in', maxCm: unit === 'piece' && s?.qty && s.qty > 0 ? Math.min(s.qty, 999) : cap };
  const qty = Math.max(0, Math.floor(s.qty || 0));
  return { status: qty <= 0 ? 'out' : s.status === 'low' || qty < (s.mode === 'pieces' ? 5 : 300) ? 'low' : 'in', maxCm: qty <= 0 ? 0 : s.mode === 'pieces' ? qty : cap };
}
export function publicDesign(record: DesignRecord, photos: DesignPhoto[], lookbook = false, publishedAt?: string): PublishedDesign {
  const d = record.draft, byId = new Map(photos.map(p => [p.id, p])), adv = d.advanced || {};
  const advanced: Advanced = {};
  for (const k of ['gsm', 'drape', 'sheen', 'stretchPct', 'repeatCm'] as const) if (typeof adv[k] === 'number' && adv[k]! > 0) advanced[k] = adv[k];
  if (adv.opacity) advanced.opacity = adv.opacity;
  if (adv.origin) advanced.origin = adv.origin;
  const sell = !lookbook;
  return {
    id: record.id, name: d.name, type: sell ? d.type : '', material: sell ? d.material : '', composition: sell && d.compositionConfirmed !== false ? d.composition : '', description: sell ? d.description : '',
    widthCm: sell ? d.widthCm : null, priceMinor: sell ? d.priceMinor : null, sellUnit: sell ? d.sellUnit : '', pieceCm: sell ? d.pieceCm : null,
    seasons: d.seasons, care: sell ? d.care : '',
    ...(record.reference ? { ref: record.reference } : {}),
    ...(words(d.nameI18n) ? { nameI18n: words(d.nameI18n) } : {}),
    ...(sell && words(d.descriptionI18n, 800) ? { descriptionI18n: words(d.descriptionI18n, 800) } : {}),
    ...(sell && d.uses?.length ? { uses: d.uses } : {}), ...(sell && d.careCodes?.length ? { careCodes: d.careCodes } : {}),
    ...(sell && d.careNote ? { careNote: d.careNote } : {}), ...(sell && typeof d.compositionConfirmed === 'boolean' ? { compositionConfirmed: d.compositionConfirmed } : {}),
    ...(d.collection ? { collection: d.collection } : {}), ...(d.cover ? { cover: d.cover } : {}), ...(d.pattern ? { pattern: d.pattern } : {}), ...(sell && d.family ? { family: knownFamily(familyKey(d.family)) ? familyKey(d.family) : d.family } : {}),
    ...(sell && Object.keys(advanced).length ? { advanced } : {}), ...(d.isNew ? { isNew: true } : {}), ...(publishedAt ? { publishedAt } : {}),
    colours: d.colours.map(c => ({
      id: c.id, name: c.name, ...(c.group ? { group: c.group } : {}), sku: c.sku || record.reference + '-' + c.id.slice(0, 8).toUpperCase(), original: c.original,
      images: photos.filter(p => p.variant === c.id && p.source === c.original && p.state === 'approved' && FASHION_KINDS.includes(p.kind as FashionKind))
        .map(p => ({ ...pubPhoto(p, p.id), kind: p.kind as FashionKind, generated: !!p.generated })),
      ...(c.original ? { photo: pubPhoto(byId.get(c.original), c.original) } : {}),
      ...(words(c.nameI18n, 65) ? { nameI18n: words(c.nameI18n, 65) } : {}),
      ...(c.hex ? { hex: c.hex } : {}), ...(c.hex2 ? { hex2: c.hex2 } : {}),
      ...(sell ? { stock: colourStock(c, d.sellUnit) } : {}), ...(sell && c.priceMinor ? { priceMinor: c.priceMinor } : {}), ...(c.isDefault ? { isDefault: true } : {}),
    })),
  };
}
export const designAsset = (id: string, preview = false) => (preview ? '/api/admin/design-photos/' : '/api/design-photos/') + encodeURIComponent(id);

// ---------- the storefront product ----------
export type MediaUrl = (id: string, size: '' | Rendition, mime?: string) => string;
export const extOf = (mime?: string) => mime === 'image/webp' ? 'webp' : mime === 'image/png' ? 'png' : 'jpg';
/** Live from the Worker (designs published after the last bake). */
export const liveMediaUrl: MediaUrl = (id, size) => '/api/design-photos/' + encodeURIComponent(id) + (size ? '?s=' + size : '');
/** Baked into dist/media/ by the build (immutable files named by photo id). */
export const bakedMediaUrl: MediaUrl = (id, size, mime) => `/media/${id}${size ? '-' + size : ''}.${extOf(mime)}`;
const MATERIAL_WORDS: [RegExp, string][] = [[/^cot(on|ton)?\b/i, 'cotton'], [/^lin(en)?\b/i, 'linen'], [/^visc/i, 'viscose'], [/^jersey|^maille|^knit/i, 'jersey'],
  [/^soie|^silk/i, 'silk'], [/^satin/i, 'satin'], [/^velo|^velv/i, 'velvet'], [/^mousseline|^chiffon|^voile/i, 'chiffon'], [/^denim|^jean/i, 'denim'], [/^laine|^wool/i, 'wool'], [/^dentelle|^lace/i, 'lace']];
/** The shop's material key for what the owner typed; unknown words stay as typed. (The Peach fabrics' supplier word is
 * turned into their neutral key on the server and in the build, never here: src/worker/private-material.ts.) */
export function materialKey(s: string) {
  const t = (s || '').trim();
  if (MATERIALS.includes(t)) return t;
  return MATERIAL_WORDS.find(([re]) => re.test(t))?.[1] || t;
}
const FIBRES: [RegExp, string][] = [[/^cot/i, 'cotton'], [/^lin/i, 'linen'], [/^visc/i, 'viscose'], [/^polyamid|^nylon/i, 'polyamide'], [/^poly/i, 'polyester'], [/^[ée]las|^spandex|^lycra/i, 'elastane'], [/^soie|^silk/i, 'silk'], [/^laine|^wool/i, 'wool']];
/** "65 % polyester, 35 % viscose" -> [['polyester', 65], ['viscose', 35]]; anything unclear gives [] (nothing shown). */
export function compositionOf(s: string): [string, number][] {
  if (!s.trim() || !compositionOk(s)) return [];
  const out: [string, number][] = [];
  for (const p of percentages(s)) { const f = FIBRES.find(([re]) => re.test(p![1]))?.[1]; if (!f) return []; out.push([f, p![0]]); }
  return out;
}
const KIND: Record<FashionKind, MediaItem['kind']> = { model: 'idea-model', fabric: 'idea-fabric', detail: 'idea-detail', alternative: 'idea-alt', hybrid: 'idea-hybrid' };
/** Gallery order (Owner, 10 Dec 2026, « fabric first, everywhere »): the fabric's own picture leads (the code-made bolt,
 * or a sample's drawn swatch), the model (« Idée couture ») comes right after it, then other views. */
const ORDER: MediaItem['kind'][] = ['photo', 'drawing', 'idea-model', 'idea-alt', 'idea-hybrid', 'idea-fabric', 'idea-detail'];
export const productIdOf = (d: Pick<PublishedDesign, 'id' | 'ref'>) => (d.ref && /^[A-Z]{2,4}-[0-9A-Z]{4,}$/.test(d.ref) ? d.ref : 'design-' + d.id.slice(0, 8)).toLowerCase();
const slug = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
/**
 * A published design as a storefront product (real: true). Null for a lookbook release or a design that cannot be
 * sold (no price or unit). Unknown facts are empty or zero, and the views treat them as unknown.
 */
/** `markupPct`: the owner's pricing rule (core/pricing.ts): the shop sells at the entered price + this %, to the cent. */
export function designToProduct(d: PublishedDesign, url: MediaUrl, today = new Date().toISOString().slice(0, 10), newDays = 28, markupPct = MARKUP_DEFAULT): ProductPublic | null {
  if (!d.priceMinor || !d.sellUnit || !d.colours.length) return null;
  const id = productIdOf(d), unit = d.sellUnit === 'piece' ? 'piece' : 'm', adv = d.advanced || {};
  const name: L10n = { ...(words(d.nameI18n) || {}) };
  name.fr ||= d.name;
  const media = (p: PubPhoto | undefined, kind: MediaItem['kind']): MediaItem | null => {
    if (!p?.id) return null;
    const t = p.r?.thumb, s = p.r?.swatch, z = p.r?.zoom, tl = p.r?.tile;
    return { src: url(p.id, '', p.m), w: p.w || 1200, h: p.h || 1200, kind, ...(t ? { thumb: { src: url(p.id, 'thumb', t.m), w: t.w, h: t.h } } : {}), ...(s && kind === 'photo' ? { swatch: { src: url(p.id, 'swatch', s.m), w: s.w, h: s.h } } : {}),
      ...(z && z.w > (p.w || 0) ? { zoom: { src: url(p.id, 'zoom', z.m), w: z.w, h: z.h } } : {}),
      ...(tl && kind === 'photo' ? { tile: { src: url(p.id, 'tile', tl.m), w: tl.w, h: tl.h } } : {}) };
  };
  const variants: PublicVariant[] = d.colours.map((c, i) => {
    const sku = c.sku || `${id.toUpperCase()}-${String(i + 1).padStart(2, '0')}`;
    // contract C1: a model image keeps its garment tag; the first model image of a colourway stays its cover (stable sort)
    const tagged = (im: PubImage) => { const m = media(im, KIND[im.kind]); return m && im.kind === 'model' && im.garment && GARMENT_TAGS.includes(im.garment) ? { ...m, garment: im.garment } : m; };
    const all = [media(c.photo || (c.original ? { id: c.original } : undefined), 'photo'), ...c.images.map(tagged)].filter((m): m is MediaItem => !!m);
    const st = c.stock || { status: 'in' as const, maxCm: unit === 'm' ? 4000 : 999 };
    const stock: PublicVariant['stock'] = st.status === 'out' || st.status === 'soon' || st.maxCm <= 0 ? 'out' : st.status === 'low' ? 'low' : 'in';
    const colourName: L10n = { ...(words(c.nameI18n, 65) || {}) };
    colourName.fr ||= c.name;
    return {
      id: sku.toLowerCase(), sku, colour: c.name, colourName, hex: /^#[0-9a-f]{6}$/i.test(c.hex || '') ? c.hex! : NO_HEX, ...(c.hex2 && /^#[0-9a-f]{6}$/i.test(c.hex2) ? { hex2: c.hex2 } : {}),
      maxCm: stock === 'out' ? 0 : unit === 'm' ? Math.min(st.maxCm, CUT_MAX_CM) : st.maxCm, totalCm: stock === 'out' ? 0 : unit === 'm' ? Math.min(st.maxCm, CUT_MAX_CM) : st.maxCm, stock,
      media: all.sort((a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind)),
      ...(c.priceMinor ? { priceMinor: normalMinor(c.priceMinor, markupPct) } : {}), ...(c.isDefault ? { isDefault: true } : {}),
    };
  });
  const def = d.colours.findIndex(c => c.isDefault), v0 = variants[def >= 0 && variants[def].stock !== 'out' ? def : Math.max(0, variants.findIndex(v => v.stock !== 'out'))];
  const created = (d.publishedAt || today).slice(0, 10);
  // a composition that names the private material never reaches here: the server and the build clear it first
  // (src/worker/private-material.ts publicFacts), so no shipped file needs to know the word
  const comp = d.compositionConfirmed === false ? [] : compositionOf(d.composition);
  const editorial: L10n = { ...(words(d.descriptionI18n, 800) || {}) };
  if (d.description && !editorial.fr) editorial.fr = d.description;
  return {
    id, type: d.type.trim(), material: materialKey(d.material), construction: 'woven', composition: comp,
    widthCm: d.widthCm || 0, gsm: adv.gsm || 0, stretchPct: adv.stretchPct || 0, stretchWay: 0, opacity: (adv.opacity || '') as Opacity, drape: adv.drape || 0, sheen: adv.sheen || 0,
    pattern: d.pattern && PATTERNS.includes(d.pattern) ? d.pattern : '', motif: slug(d.name), scaleCm: 0, repeatCm: adv.repeatCm || 0, direction: 'none',
    priceMinor: normalMinor(d.priceMinor, markupPct), unit, incCm: unit === 'm' ? CUT_STEP_CM : 1, minCm: unit === 'm' ? CUT_MIN_CM : 1, ...(unit === 'piece' && d.pieceCm ? { pieceCm: d.pieceCm } : {}),
    uses: (d.uses || []).filter(u => USES.includes(u)), seasons: d.seasons || [], care: (d.careCodes || []).filter(c => CARE_CODES.includes(c)), ...(adv.origin ? { origin: adv.origin } : {}),
    certifications: [], collections: [], ...(d.isNew || (Date.parse(today) - Date.parse(created)) / 864e5 <= newDays ? { isNew: true } : {}), core: false, status: 'published',
    ...(variants.every(v => v.stock === 'out') && d.colours.some(c => c.stock?.status === 'soon') ? { comingBack: true } : {}),
    name, editorial, reviewed: LANG_LIST.filter(l => LANGS[l].status === 'complete') as Lang[], createdAt: created, variants,
    real: true, ...(d.ref ? { ref: d.ref } : {}), cover: d.cover || (v0.media?.some(m => m.kind === 'idea-model') ? 'model' : 'photo'), defaultVariant: v0.id,
    compositionConfirmed: d.compositionConfirmed !== false && !!comp.length, ...(d.careNote ? { careNote: d.careNote } : {}),
    ...(d.collection ? { collection: d.collection } : {}), designId: d.id, ...familyOfDesign(d.family),
    ...(Number.isInteger(d.weightGm) && d.weightGm! >= 1 && d.weightGm! <= 2000 ? { weightGm: d.weightGm } : {}),
  };
}
/** The pictures of a colourway in gallery order: the fabric itself first (its photo, or the drawn swatch of a sample), then
 * the model (« Idée couture »), then other views. Since Owner's order of 10 Dec 2026 the fabric leads everywhere, whatever
 * cover a product was stored with (`cover` stays in the data, unread here). Empty when the colourway has none. */
export function galleryOf(_p: Pick<ProductPublic, 'cover'>, v: Pick<PublicVariant, 'media'>): MediaItem[] {
  return [...(v.media || [])].sort((a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind));
}
/** The image a card, a list, og:image or the structured data show first for a colourway: the fabric itself. */
export function coverOf(p: ProductPublic, v = p.variants.find(x => x.id === p.defaultVariant) || p.variants[0]): MediaItem | undefined {
  return galleryOf(p, v)[0];
}
// ---------- the live overlay (PLAN "Catalogue architecture" 3) ----------
export type LiveCatalogue = { version: number; designs: PublishedDesign[] };
const PHOTO_ID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/;
const photoIds = (v: Pick<PublicVariant, 'media'> | undefined) => (v?.media || []).map(m => PHOTO_ID.exec(m.src)?.[0] || m.src).join(' ');
/** A baked real fabric with what may change on its baked page without a deploy (fixer round, 10 Dec 2026): each colour's
 * availability (« Épuisé » or orderable, never a quantity) and « bientôt de retour ». Everything else (prices, names, facts,
 * pictures, new colours) stays as baked until the next pull-real, build and deploy, so the page, its structured data, the
 * basket and the bill all show the one price the shopper saw. A colour gone from the live design is
 * out. The full live product is still compared (`pending`) so the admin can say a deploy is waiting. */
export function liveOverBaked(baked: ProductPublic, live: ProductPublic): ProductPublic {
  const now = new Map(live.variants.map(v => [v.id, v]));
  const variants = baked.variants.map(v => {
    const n = now.get(v.id), stock: PublicVariant['stock'] = !n || n.stock === 'out' ? 'out' : n.stock;
    if (stock === v.stock && (stock === 'out' ? v.maxCm === 0 : v.maxCm > 0)) return v;
    const cm = stock === 'out' ? 0 : v.maxCm > 0 ? v.maxCm : n!.maxCm;
    return { ...v, stock, maxCm: cm, totalCm: stock === 'out' ? 0 : (v.totalCm || 0) > 0 ? v.totalCm : n!.totalCm ?? cm };
  });
  const { comingBack: _c, ...rest } = baked;
  return { ...rest, ...(live.comingBack ? { comingBack: true } : {}), variants };
}
/** The full live product over the baked one (pictures of an unchanged colourway keep their baked files): what the next
 * deploy will show; compared with the baked product to tell the owner a deploy is waiting. */
const liveFull = (baked: ProductPublic, live: ProductPublic): ProductPublic => {
  const old = new Map(baked.variants.map(v => [v.id, v]));
  return { ...live, variants: live.variants.map(v => { const b = old.get(v.id); return b && photoIds(b) === photoIds(v) ? { ...v, media: b.media } : v; }) };
};
/**
 * The baked products with what the owner changed after the bake (GET /api/designs). Nothing changes while the live version
 * is not newer than the baked one. Then a new design is added after the baked real fabrics (its photos come from the
 * Worker, its page is the product shell, its price the live one), a baked real fabric that is no longer published is dropped
 * (`gone`), and a baked one whose colours' availability changed takes it (`changed`: only stock, see liveOverBaked).
 * `pending`: baked fabrics whose other facts (price, name, description, pictures, colours) differ in D1: they wait for a
 * deploy. Samples are untouched. The browser (cards, basket, checkout) and the server (orders, advisor) use the same rule.
 */
export function withLive(products: ProductPublic[], bakedVersion: number, live: LiveCatalogue | null | undefined, today?: string, markupPct = MARKUP_DEFAULT): { products: ProductPublic[]; added: ProductPublic[]; gone: string[]; changed: string[]; pending: string[] } {
  if (!live || !Array.isArray(live.designs) || !(live.version > bakedVersion)) return { products, added: [], gone: [], changed: [], pending: [] };
  const now = new Map<string, ProductPublic>();
  for (const d of live.designs) { const p = designToProduct(d, liveMediaUrl, today, 28, markupPct); if (p) now.set(p.id, p); }
  const liveIds = new Set(live.designs.map(productIdOf)), have = new Set(products.map(p => p.id));
  const gone = products.filter(p => p.real && !liveIds.has(p.id)).map(p => p.id);
  const added = [...now.values()].filter(p => !have.has(p.id));
  const changed: string[] = [], pending: string[] = [];
  const real = products.filter(p => p.real && !gone.includes(p.id)).map(p => {
    const n = now.get(p.id);
    if (!n) return p;
    const next = liveOverBaked(p, n);
    if (stockSignature(next) !== stockSignature(p)) changed.push(p.id);
    if (offerSignature(liveFull(p, n)) !== offerSignature(p)) pending.push(p.id);
    return next;
  });
  return { products: [...real, ...added, ...products.filter(p => !p.real)], added, gone, changed, pending };
}
/** What the Worker and the page script change on a baked page: each colour's availability and « bientôt de retour ». */
export const stockSignature = (p: ProductPublic) => JSON.stringify([p.comingBack ?? null, p.variants.map(v => [v.id, v.stock])]);
/** The same without availability: what only a deploy brings to the baked pages. */
const offerSignature = (p: ProductPublic) => liveSignature({ ...p, comingBack: undefined, variants: p.variants.map(v => ({ ...v, stock: 'in' as const })) });
/** What a shopper sees of a fabric's offer: names, facts, prices and each colour's availability (pictures aside). */
export const liveSignature = (p: ProductPublic) => JSON.stringify([p.name, p.type, p.material, p.widthCm, p.composition, p.family, p.normalMinor ?? p.priceMinor, p.uses, p.seasons, p.editorial, p.comingBack ?? null,
  p.variants.map(v => [v.id, v.colourName ?? v.colour, v.hex, v.stock, v.normalMinor ?? v.priceMinor ?? null, photoIds(v)])]);
export { NO_HEX };
/** The real photo of a colourway (or, for a sample fabric, its drawn swatch). */
export const photoOf = (v: Pick<PublicVariant, 'media'>) => (v.media || []).find(m => m.kind === 'photo') || (v.media || []).find(m => m.kind === 'drawing');
export const isIdea = (m: Pick<MediaItem, 'kind'> | undefined) => !!m && m.kind.startsWith('idea-');

