// The public boundary. Everything a visitor, a crawler, the search index or the concierge receives
// goes through toPublic(): an allowlist, so a new private field can never leak by default.
import type { ProductPrivate, ProductPublic, Roll, Lang } from './types.ts';
import { rollsOf, maxPiece, totalFree } from './inventory.ts';
import { family } from './colour.ts';
import { cutRule } from './cut.ts';

const PUBLIC_KEYS = ['id', 'type', 'material', 'construction', 'composition', 'widthCm', 'gsm', 'stretchPct', 'stretchWay', 'opacity', 'drape', 'sheen',
  'pattern', 'motif', 'scaleCm', 'repeatCm', 'direction', 'priceMinor', 'compareAtMinor', 'lowest30Minor', 'unit', 'incCm', 'minCm', 'pieceCm', 'uses', 'seasons',
  'care', 'origin', 'certifications', 'collections', 'isNew', 'core', 'comingBack', 'status', 'name', 'editorial', 'reviewed', 'createdAt'] as const;
export const PRIVATE_KEYS = ['costMinor', 'supplierId', 'keywords', 'notes', 'seoTitle', 'seoDesc', 'designNo', 'colourNo'];

export function toPublic(p: ProductPrivate, rolls: Roll[], lowCm = 300, newDays = 28, today = new Date().toISOString().slice(0, 10)): ProductPublic {
  const o: Record<string, unknown> = {};
  for (const k of PUBLIC_KEYS) if (p[k] !== undefined) o[k] = structuredClone(p[k]);
  // "new in": pinned by hand, or added in the last few weeks (4 by default)
  if (p.isNew || (p.createdAt && (Date.parse(today) - Date.parse(p.createdAt)) / 864e5 <= newDays)) o.isNew = true; else delete o.isNew;
  o.variants = p.variants.map(v => {
    const rs = rollsOf(rolls, p.id, v.id), max = p.unit === 'piece' ? totalFree(rs) : maxPiece(rs), tot = totalFree(rs);
    const low = p.unit === 'piece' ? tot < 5 : tot < lowCm;
    // "back soon": shown on the site, but nothing can be ordered until the owner puts it back on sale
    if (p.comingBack) return { id: v.id, sku: v.sku, colour: v.colour, hex: v.hex, ...(v.hex2 ? { hex2: v.hex2 } : {}), maxCm: 0, totalCm: 0, stock: 'out' };
    return { id: v.id, sku: v.sku, colour: v.colour, hex: v.hex, ...(v.hex2 ? { hex2: v.hex2 } : {}), maxCm: max, totalCm: Math.min(tot, 3000), stock: tot <= 0 || (p.unit === 'm' && max < p.minCm) ? 'out' : low ? 'low' : 'in' };
  });
  return cutRule(o as unknown as ProductPublic);
}
export const publicCatalog = (products: ProductPrivate[], rolls: Roll[], lowCm = 300, newDays = 28) =>
  products.filter(p => p.status === 'published').map(p => toPublic(p, rolls, lowCm, newDays));

/** Facet values with counts, for the listing filters. */
export function facets(ps: ProductPublic[]) {
  const count = (vals: string[]) => vals.reduce<Record<string, number>>((m, v) => ((m[v] = (m[v] || 0) + 1), m), {});
  return {
    material: count(ps.map(p => p.material)),
    pattern: count(ps.map(p => p.pattern)),
    use: count(ps.flatMap(p => p.uses)),
    colour: count(ps.flatMap(p => [...new Set(p.variants.map(v => family(v.hex)))])),
    season: count(ps.flatMap(p => p.seasons)),
  };
}
export const weightClass = (gsm: number) => (gsm < 130 ? 'light' : gsm <= 250 ? 'medium' : 'heavy');
// œ, æ and ß are letters of their own, not accented ones: NFD keeps them whole, so they are spelled out first
// (« Œillets » had become « illets », « Rosensträuße » « rosenstrau-e », 18 Dec 2026)
export const slugify = (s: string) => s.toLowerCase().replace(/œ/g, 'oe').replace(/æ/g, 'ae').replace(/ß/g, 'ss').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
export function productSlug(p: { id: string; name: Partial<Record<Lang, string>> }, lang: Lang): string {
  const n = lang === 'ar' ? p.name.en || p.name.fr || p.id : p.name[lang] || p.name.fr || p.id;
  return slugify(n) || p.id;
}

/** « Nouveau » for the newest lot only: when a whole shop is new the badge says nothing, so the latest `max` fabrics keep
 * it (by date, then by item number) and the others lose it (final test, 23 Dec 2026). */
export function newestOnly<T extends { isNew?: boolean; createdAt?: string; ref?: string }>(products: T[], max = 12): T[] {
  const fresh = products.filter(p => p.isNew);
  if (fresh.length <= max) return products;
  const keep = new Set([...fresh].sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || '') || (b.ref || '').localeCompare(a.ref || '')).slice(0, max));
  return products.map(p => { if (!p.isNew || keep.has(p)) return p; const { isNew: _n, ...rest } = p; return rest as T; });
}
