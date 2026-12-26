// Offers: a dated collection with a discount, named however the owner likes (Christmas, Ramadan, end of stock…).
// One rule for everything that shows or charges a price: the build, the shop in the browser, the basket and the
// books, and the AI advisor. Core fabrics (sold all year) are left out unless the offer names them with their own %.
import type { Collection, Lang, ProductPublic, PublicVariant } from './types.ts';
import { saleMinor, type Sale } from './pricing.ts';
import { xmasMinor } from './xmas.ts';
import { CLEARANCE_ID } from './clearance.ts';

export interface OfferItem { id: string; material: string; collections: string[]; core?: boolean; compareAtMinor?: number; offer?: { id: string; pct: number }; real?: boolean }

const OTHER: readonly Lang[] = ['en', 'es', 'de', 'it', 'ar'];
/**
 * An offer's name in one language, '' when it has none of its own (Owner's screenshot of 10 Dec 2026: « Offre de Noël »
 * in the English menu). The back office's offer form used to copy the French name into every language left empty, so a
 * name that every other language holds exactly as the French is French only. A proper name the same in some languages
 * (« Black Friday ») stays.
 */
export function offerName(c: Pick<Collection, 'name'>, l: Lang): string {
  const n = c.name || {}, own = (n[l] || '').trim(), frName = (n.fr || '').trim();
  if (!own || l === 'fr') return own;
  return own === frName && OTHER.every(x => (n[x] || '').trim() === frName) ? '' : own;
}
/** What a page shows for an offer: its own name in the page's language, else the page's own word for an offer. */
export const offerLabel = (c: Pick<Collection, 'name'>, l: Lang, t: (k: string) => string) => offerName(c, l) || t('offer.generic');
/** Which fabrics of a shop an offer reaches: the real ones, only samples, or none (then it is never listed). */
export function offerReach(c: Collection, products: readonly (OfferItem & { sample?: boolean })[], _day?: string): 'real' | 'sample' | 'none' {
  const has = (p: OfferItem) => p.collections.includes(c.id) || p.offer?.id === c.id || (!!c.real === !!p.real && pctFor(c, p) > 0);
  return products.some(p => !p.sample && has(p)) ? 'real' : products.some(p => p.sample && has(p)) ? 'sample' : 'none';
}

export const isOffer = (c: Collection) => !!c.discountPct || Object.values(c.perProduct || {}).some(v => v > 0) || Object.keys(c.clearance || {}).length > 0;
export const running = (c: Collection, day: string) => c.active && isOffer(c) && (!c.from || day >= c.from) && (!c.to || day <= c.to);
export const shownOn = (c: Collection, day: string) => c.active && (!c.from || day >= c.from) && (!c.to || day <= c.to);

/** The % this offer gives this product (0 = not in the offer). A % set for the product wins over everything. */
export function pctFor(c: Collection, p: OfferItem): number {
  const own = c.perProduct?.[p.id];
  if (own !== undefined) return own;
  const inScope = c.scope === 'all' || (c.scope === 'materials' ? (c.materials || []).includes(p.material) : c.productIds.includes(p.id) || p.collections.includes(c.id));
  if (!inScope || (c.excludeCore !== false && p.core)) return 0;
  return c.discountPct || 0;
}

/** The best running offer for a product on a day. A product marked down by hand (compare-at price) keeps its own price. */
export function offerFor(p: OfferItem, cols: Collection[], day: string): { id: string; pct: number } | null {
  // the owner's real fabrics keep the price he set: only his own sales, checked by the server against the price history
  // (core/pricing.ts), reach them; the sample offers never do (WS1)
  if (p.compareAtMinor && !p.offer) return null;
  let best: { id: string; pct: number } | null = null;
  const plainIds = new Set<string>();
  // a sale with a crossed-out price wins over a plain lower price (the Christmas price), whatever their percentages
  for (const c of cols) { if (!running(c, day) || !!c.real !== !!p.real) continue; const pct = pctFor(c, p); if (pct > 0 && (!best || (!c.plain && plainIds.has(best.id)) || (!!c.plain === plainIds.has(best.id) && pct > best.pct))) best = { id: c.id, pct }; if (c.plain) plainIds.add(c.id); }
  return best;
}

/** A colour's own regular price, when the owner priced it apart from its fabric, read through today's offers (effective): a
 * Déstockage keeps it in `clearance.vreg` (0: none of its own), the Christmas price in the colour's `normalMinor`. undefined: the
 * colour sells at its fabric's price. A sale leaves a colour priced apart at its own price (effective). */
export const ownRegular = (p: Pick<ProductPublic, 'clearance'>, v: PublicVariant): number | undefined =>
  p.clearance?.vreg && v.id in p.clearance.vreg ? p.clearance.vreg[v.id] || undefined : v.normalMinor ?? v.priceMinor;

/** What a card shows for a fabric, or for one of its colours (Owner's colour cards, 17 Dec 2026), from the product as priced
 * today (effective): the price the basket and the server charge (`shown`), the earlier price crossed out (0: none) with its
 * offer, and the Déstockage when it covers the colour. A colour priced apart is never shown under its fabric's crossed-out
 * price. One rule for the built pages (views/site.ts card) and the live page (client/offers.ts): the review of 18 Dec 2026 found
 * the live page reading a colour's price after today's offers, so a Déstockage of some colours started after the build never
 * reached their cards. */
export function cardPrice(e: ProductPublic, v?: PublicVariant) {
  const clearance = e.clearance && (!v || !e.clearance.colours || e.clearance.colours.includes(v.id)) ? e.clearance : undefined;
  const was = e.compareAtMinor && !(v && ownRegular(e, v) !== undefined) ? e.compareAtMinor : 0;
  return { shown: v ? v.priceMinor ?? e.priceMinor : e.priceMinor, was, offer: was ? e.offer?.id || '' : '', clearance };
}

/** Offer price, rounded to the 10 cents. */
export const offerPrice = (priceMinor: number, pct: number) => Math.round((priceMinor * (100 - pct)) / 1000) * 10;

/** A public product priced for a given day: removes any offer baked in at build time, then applies today's. */
export function effective<T extends ProductPublic>(p: T, cols: Collection[], day: string): T {
  // a Déstockage baked earlier (core/clearance.ts) gives its prices back first, then a plain lower price baked earlier (the
  // Christmas price) its normal price
  const was = p.clearance;
  const regular = was ? was.regular : p.normalMinor ?? (p.offer && p.compareAtMinor ? p.compareAtMinor : p.priceMinor);
  const base = { ...p, priceMinor: regular } as T;
  if (was) {
    delete base.clearance;
    if (was.colours || was.vreg) base.variants = p.variants.map(v => {
      if (was.colours && !was.colours.includes(v.id) && !(was.vreg && v.id in was.vreg)) return v;
      const own = was.vreg?.[v.id], { priceMinor: _drop, ...w } = v;
      return (own ? { ...w, priceMinor: own } : w) as typeof v;
    }) as T['variants'];
  }
  if (p.offer) { delete base.compareAtMinor; delete base.lowest30Minor; delete base.offer; }
  if (p.normalMinor !== undefined || p.priceUntil) {
    delete base.normalMinor; delete base.priceUntil;
    if (p.variants?.some(v => v.normalMinor !== undefined)) base.variants = p.variants.map(v => { if (v.normalMinor === undefined) return v; const { normalMinor, ...w } = v; return { ...w, priceMinor: normalMinor }; }) as T['variants'];
  }
  // the Déstockage wins over every other offer (core/clearance.ts): the clearance price of the whole fabric or of its chosen
  // colours, its earlier price crossed out only when the server found the 30-day rule met (`was`)
  // only the server's own Déstockage offer (an offer kept in a browser's storage never reprices a real fabric)
  const dst = base.real ? cols.find(c => c.id === CLEARANCE_ID && c.real && c.clearance?.[base.id] && running(c, day)) : undefined;
  if (dst) {
    const e = dst.clearance![base.id], ids = e.colours?.length ? new Set(e.colours) : null;
    const vreg = Object.fromEntries(base.variants.filter(v => (!ids || ids.has(v.id)) && (ids || v.priceMinor !== undefined)).map(v => [v.id, v.priceMinor ?? 0]));
    const variants = base.variants.map(v => (!ids && v.priceMinor === undefined) || (ids && !ids.has(v.id)) ? v : { ...v, priceMinor: e.minor });
    const struck = !ids && e.was && e.was > e.minor ? { compareAtMinor: e.was, lowest30Minor: e.was, offer: { id: dst.id, pct: Math.floor(((e.was - e.minor) * 100) / e.was) } } : {};
    return { ...base, priceMinor: ids ? base.priceMinor : e.minor, variants, ...struck,
      clearance: { minor: e.minor, ...(ids ? { colours: [...ids] } : {}), regular: base.priceMinor, ...(Object.keys(vreg).length ? { vreg } : {}) } } as T;
  }
  const off = offerFor(base, cols, day);
  const plain = off && cols.find(c => c.id === off.id && c.plain);
  // the Christmas price: the entered price − pct %, to the cent; no crossed-out price, no percentage, no label (core/xmas.ts)
  if (off && plain) {
    const x = (m: number) => xmasMinor(m, plain.markupPct, off.pct);
    return { ...base, priceMinor: x(regular), normalMinor: regular, ...(plain.to ? { priceUntil: plain.to } : {}),
      variants: base.variants.map(v => v.priceMinor ? { ...v, priceMinor: x(v.priceMinor), normalMinor: v.priceMinor } : v) } as T;
  }
  // a real sale is priced to the cent (its price is the entered price: core/pricing.ts); the sample offers to 10 cents
  const real = off && cols.find(c => c.id === off.id)?.real;
  return off ? { ...base, priceMinor: real ? saleMinor(regular, off.pct) : offerPrice(regular, off.pct), compareAtMinor: regular, lowest30Minor: regular, offer: off } : base;
}

/** What the shop may know about collections and offers (no cost, no supplier). */
export const publicOffers = (cols: Collection[]) => cols.filter(c => c.active).map(c => ({
  id: c.id, name: c.name, active: c.active, from: c.from, to: c.to, order: c.order, nav: c.nav, productIds: c.productIds,
  discountPct: c.discountPct, scope: c.scope, materials: c.materials, excludeCore: c.excludeCore, perProduct: c.perProduct, featured: c.featured,
}));

/** The owner's sales as offers (each reaches only the real fabrics it lists). The 30-day price shown crossed out is the
 * normal price: the server let the sale exist only when that was the real price of the 30 days before (core/pricing.ts). */
export const salesAsOffers = (sales: readonly Sale[] | undefined): Collection[] => (sales || []).map((s, i) => ({
  id: `sale-${s.id}`, name: { fr: s.name }, active: true, from: s.from, to: s.to, order: 100 + i, productIds: [...s.ids], nav: false,
  discountPct: s.pct, scope: 'manual' as const, excludeCore: false, real: true,
}));
