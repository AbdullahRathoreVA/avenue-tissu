// "Atelier" (Project Omega, storefront): the pure rules shared by the page templates and the browser.
// One source for every number the shop shows: garment lengths come from core/calculator.ts, postage and parcel weight
// from core/shipping.ts (the same functions the server uses), money from core/money.ts.
import type { Garment, GarmentTag, Lang, MediaItem, ProductPublic, PublicVariant } from './types.ts';
import { calculate } from './calculator.ts';
import { lineTotal, meterFormat } from './money.ts';
import { LANGS } from './i18n.ts';
import { basketDelivery, parcelWeight, rowsOn, zoneOf, SERVICES, type BasketLine, type DeliveryOption, type PublicDelivery, type Service } from './shipping.ts';

// ---------- garments ("Voir en", "Idéal pour", "Je couds") ----------
export const GARMENTS: Garment[] = ['dress', 'skirt', 'blouse', 'trousers'];
export const SIZES = ['S', 'M', 'L', 'XL', 'XXL'] as const;
export type Size = typeof SIZES[number];
export const DEFAULT_SIZE: Size = 'M';
/** The catalogue's "use" word for a garment ('blouse' is the use 'top', shown as "Blouse et chemise"). */
export const useOf = (g: Garment) => (g === 'blouse' ? 'top' : g);
export const garmentOfUse = (u: string): Garment | null => (u === 'top' ? 'blouse' : (GARMENTS as string[]).includes(u) ? (u as Garment) : null);
export const isGarment = (s: unknown): s is Garment => (GARMENTS as unknown[]).includes(s);
export const isSize = (s: unknown): s is Size => (SIZES as readonly unknown[]).includes(s);
/** The garments the owners ticked in "Idéal pour" for this fabric, in the shop's order. */
export const garmentsOf = (p: Pick<ProductPublic, 'uses'>): Garment[] => GARMENTS.filter(g => p.uses.includes(useOf(g)));
/** Fabric to buy for a garment in a size at a fabric width: core/calculator.ts, the upper value rounded up to 10 cm. */
export function garmentCm(g: Garment, size: Size, widthCm: number): number {
  return calculate({ project: g === 'blouse' ? 'top' : g, fabricWidthCm: widthCm || 140, garmentSize: size }).buyCm;
}
/** The same, as a length this fabric can be ordered in (at least the minimum cut, a multiple of the step). */
export function orderCm(p: Pick<ProductPublic, 'widthCm' | 'minCm' | 'incCm'>, g: Garment, size: Size): number {
  const step = p.incCm || 10, cm = Math.ceil(garmentCm(g, size, p.widthCm) / step) * step;
  return Math.max(p.minCm || 50, cm);
}
/** The model image of a colourway that shows a garment (contract C1), if the owners have one. */
/** The Studio garment a picture's tag counts as: a camisole is a top (the use 'top', « Hauts et chemises »). */
export const studioGarment = (t: GarmentTag): Garment => (t === 'camisole' ? 'blouse' : t);
export const garmentImage = (v: Pick<PublicVariant, 'media'>, g: Garment): MediaItem | undefined => (v.media || []).find(m => m.kind === 'idea-model' && !!m.garment && studioGarment(m.garment) === g);
/** Every model image of a colourway, the cover first. */
export const modelImages = (v: Pick<PublicVariant, 'media'>): MediaItem[] => (v.media || []).filter(m => m.kind === 'idea-model');
/** The garment the cover image of a colourway shows; undefined when the image carries no tag yet. */
export const coverGarment = (v: Pick<PublicVariant, 'media'>): Garment | undefined => { const t = modelImages(v)[0]?.garment; return t && studioGarment(t); };
/** What the 3D dress form can wear for a garment (client/tryon3d.ts): nothing for trousers. */
export const FORM_GARMENT: Partial<Record<Garment, 'dress' | 'set' | 'shirt'>> = { dress: 'dress', skirt: 'set', blouse: 'shirt' };
/**
 * How a garment can be shown for a colourway: its reviewed image, else the dress form when it can wear it and the page
 * has one, else nothing (the button is absent). The cover image counts for its own garment; an untagged cover counts for
 * the first garment of the fabric, so a fabric always has one selected view.
 */
export function garmentViews(p: Pick<ProductPublic, 'uses'>, v: Pick<PublicVariant, 'media'>, form3d: boolean): { g: Garment; image?: MediaItem; form?: 'dress' | 'set' | 'shirt' }[] {
  const gs = garmentsOf(p), cover = modelImages(v)[0];
  const out: { g: Garment; image?: MediaItem; form?: 'dress' | 'set' | 'shirt' }[] = [];
  for (const g of gs) {
    const image = garmentImage(v, g) || (cover && !cover.garment && g === gs[0] ? cover : undefined);
    if (image) out.push({ g, image });
    else if (form3d && FORM_GARMENT[g]) out.push({ g, form: FORM_GARMENT[g] });
  }
  return out;
}

// ---------- numbers, written to be read ----------
const intl = (l: Lang) => LANGS[l].intl;
/** "4,0 m" in French, "4.0 m" in English: always one decimal, two when the length needs them. */
export const lenText = (cm: number, l: Lang) => meterFormat(intl(l)).format(cm / 100);
export const eurText = (minor: number, l: Lang) => new Intl.NumberFormat(intl(l), { style: 'currency', currency: 'EUR' }).format(minor / 100);
export const kgText = (grams: number, l: Lang) => new Intl.NumberFormat(intl(l), { style: 'unit', unit: 'kilogram', maximumFractionDigits: 2 }).format(grams / 1000);
/** A figure with its unit, isolated so it reads in order in Arabic, set in the sans with tabular digits. */
export const num = (text: string) => `<bdi class="num">${text.replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`)}</bdi>`;
/** "4" , "4,0", "4.25 m", "400 cm" -> centimetres; NaN when it is not a length. */
export function parseLen(raw: string): number {
  const s = String(raw || '').trim().toLowerCase().replace(/\s+/g, ''), m = /^(\d+(?:[.,]\d+)?)(cm|m)?$/.exec(s);
  if (!m) return NaN;
  const n = parseFloat(m[1].replace(',', '.'));
  return Math.round(m[2] === 'cm' ? n : n * 100);
}

// ---------- item numbers (contract C7) ----------
/** "N° 6" for AT-000006: the number without its zeros, read from the item number (the old prefix reads the same). */
export function plaqueNo(ref: string | undefined): number | null {
  const m = /^[a-z]{2,4}-0*(\d{1,6})(?:-\d{2,})?$/i.exec(ref || '');
  return m ? Number(m[1]) : null;
}
const OLD = 'lsv-', NEW = 'at-';
/** An item number as the shop shows it (contract C7): AT-000001-04, also while the catalogue still stores the old prefix. */
export const itemNo = (ref: string | undefined) => String(ref || '').replace(/^lsv-/i, 'AT-');
/** The other spelling of an id a browser may still hold (basket, favourites, ?v=, ?id=): the old prefix or the new one. */
export const aliasId = (id: string) => { const s = String(id || '').toLowerCase(); return s.startsWith(OLD) ? NEW + s.slice(OLD.length) : s.startsWith(NEW) ? OLD + s.slice(NEW.length) : s; };
/** The id as this catalogue knows it: itself, else its other spelling, else unchanged. */
export const knownId = (id: string, has: (id: string) => boolean) => { const s = String(id || '').toLowerCase(); return has(s) ? s : has(aliasId(s)) ? aliasId(s) : id; };
/** A saved basket or favourites list with every id as the catalogue knows it now. */
export function migrateLines<T extends { productId: string; variantId: string }>(lines: T[], products: Pick<ProductPublic, 'id' | 'variants'>[]): T[] {
  const ps = new Set(products.map(p => p.id)), vs = new Set(products.flatMap(p => p.variants.map(v => v.id)));
  return lines.map(l => ({ ...l, productId: knownId(l.productId, id => ps.has(id)), variantId: knownId(l.variantId, id => vs.has(id)) }));
}

// ---------- delivery: the ticket, the parcel bar, the ladder (contract C2) ----------
/** The delivery document the shop reads: the server's public configuration plus the owners' tick "confirmed". */
export type ShopDelivery = PublicDelivery & { confirmed?: boolean; day?: string };
export type ParcelLine = BasketLine & { weightGm?: number };
/** The countries the shop delivers to, France and the EU first, then outside the EU (22 Dec 2026); config/markets.ts
 * holds their names, rules and delays. */
export const DELIVERY_COUNTRIES = ['FR', 'BE', 'LU', 'DE', 'ES', 'IT', 'NL', 'PT', 'IE', 'CH', 'SA', 'AE', 'QA', 'OM', 'JO', 'LB', 'MA', 'TN'] as const;
export const isConfirmed = (d: ShopDelivery | null | undefined) => !!d && d.confirmed === true;
/** A basket line as delivery weighs it. */
export const parcelLine = (p: Pick<ProductPublic, 'unit' | 'gsm' | 'widthCm' | 'weightGm'>, qty: number, totalMinor: number): ParcelLine =>
  ({ unit: p.unit, qty, totalMinor, ...(p.gsm ? { gsm: p.gsm } : {}), ...(p.widthCm ? { widthCm: p.widthCm } : {}), ...(p.weightGm ? { weightGm: p.weightGm } : {}) });
/** Postage for lines to a country on a day, cheapest first: core/shipping.ts basketDelivery, exactly as the server prices. */
export function quote(lines: ParcelLine[], country: string, day: string, cfg: ShopDelivery, postcode = ''): { grams: number; options: DeliveryOption[] } {
  const d = basketDelivery(lines, { country, postcode }, day, cfg, true);
  return { grams: d.grams, options: [...d.options].sort((a, b) => a.regularMinor - b.regularMinor || SERVICES.indexOf(a.service) - SERVICES.indexOf(b.service)) };
}
/** The option the ticket shows: the service asked for when offered, else the cheapest. */
export const pickOption = (options: DeliveryOption[], service?: string) => options.find(o => o.service === service) || options[0] || null;
/**
 * The parcel bar: how full the weight band of the chosen service is, and how many more centimetres of `extra` fabric
 * travel for the same postage (the largest length, in the fabric's step, that keeps the parcel in its band). Found by
 * weighing with the server's own function, so the sentence can never disagree with the price.
 */
export function parcelBand(lines: ParcelLine[], option: Pick<DeliveryOption, 'maxGrams'>, cfg: ShopDelivery, extra: Pick<ParcelLine, 'unit' | 'gsm' | 'widthCm' | 'weightGm'> = { unit: 'm' }, stepCm = 10): { grams: number; maxGrams: number; fill: number; moreCm: number } {
  const weigh = (more: number) => parcelWeight(more ? [...lines, { ...extra, qty: more, totalMinor: 0 }] : lines, cfg.settings).grams;
  const grams = weigh(0), maxGrams = option.maxGrams;
  let lo = 0, hi = 1;
  if (grams <= maxGrams) {
    while (hi < 20000 && weigh(hi * stepCm) <= maxGrams) hi *= 2;
    while (lo < hi - 1) { const mid = (lo + hi) >> 1; if (weigh(mid * stepCm) <= maxGrams) lo = mid; else hi = mid; }
  }
  return { grams, maxGrams, fill: Math.min(1, grams / Math.max(1, maxGrams)), moreCm: lo * stepCm };
}
/** The postage ladder for one fabric and a country: for each weight band, the longest cut that fits and what each service asks. */
export function ladder(p: Pick<ProductPublic, 'unit' | 'gsm' | 'widthCm' | 'weightGm' | 'incCm'>, country: string, day: string, cfg: ShopDelivery, maxRows = 5): { upToCm: number; prices: Partial<Record<Service, number>> }[] {
  const zone = zoneOf(country);
  if (!zone) return [];
  const rows = rowsOn(cfg.prices, day).filter(r => r.zone === zone && cfg.settings.services.includes(r.service));
  const bands = [...new Set(rows.map(r => r.maxGrams))].sort((a, b) => a - b), out: { upToCm: number; prices: Partial<Record<Service, number>> }[] = [];
  for (const maxGrams of bands) {
    const upToCm = parcelBand([], { maxGrams }, cfg, p, p.incCm || 10).moreCm;
    if (upToCm < 50 || (out.length && out[out.length - 1].upToCm === upToCm)) continue;
    const prices: Partial<Record<Service, number>> = {};
    for (const s of cfg.settings.services) { const o = quote([parcelLine(p, upToCm, 0)], country, day, cfg).options.find(x => x.service === s); if (o) prices[s] = o.regularMinor; }
    if (Object.keys(prices).length) out.push({ upToCm, prices });
    if (out.length >= maxRows) break;
  }
  return out;
}
/** Fabric cost of a length. */
export const fabricMinor = (priceMinor: number, cm: number) => lineTotal(priceMinor, 'm', cm);
/** Price per square metre of a fabric sold by the running metre (cents), or 0 when the width is unknown. */
export const perM2 = (priceMinor: number, widthCm: number) => (widthCm > 0 ? Math.round((priceMinor * 100) / widthCm) : 0);

// ---------- measurement (contract C5): the short `x` field lives in core/xfield.ts ----------
export { X_KEYS, X_RE, xField, type XKey } from './xfield.ts';

/** The model panel's seconds (owner's point 8, 3 Dec 2026): his 3 to 12 (panelSeconds, package A's setting) when saved;
 * else the speed he saved before that rule existed (heroSeconds, when it is within 3 to 12 and he did save: `u` is set);
 * else 3. The older 5 to 30 default (12) is never used: nothing saved means 3. */
export const panelSecs = (s: unknown): number => {
  const o = (s || {}) as { panelSeconds?: unknown; heroSeconds?: unknown; u?: unknown }, ok = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 3 && v <= 12;
  return ok(o.panelSeconds) ? o.panelSeconds : o.u && ok(o.heroSeconds) ? o.heroSeconds : 3;
};
