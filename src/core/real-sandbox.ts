// The owner's real fabrics as rows of the browser's simulated back end (client/backend.ts), so the basket and the
// simulated checkout price and "cut" them like the samples. Built from the PUBLIC catalogue: their purchase cost is not
// known there and is set to 0 (the real one stays in D1, owner-only); stock is not counted, so each colourway gets one roll
// of what it can be ordered up to (one 40 m roll). This file is the only public one allowed to name the cost field.
import type { ProductPrivate, ProductPublic, Roll } from './types.ts';
const SANDBOX_KEYS = ['id', 'type', 'material', 'construction', 'composition', 'widthCm', 'gsm', 'stretchPct', 'stretchWay', 'opacity', 'drape', 'sheen', 'pattern', 'motif',
  'scaleCm', 'repeatCm', 'direction', 'priceMinor', 'unit', 'incCm', 'minCm', 'pieceCm', 'uses', 'seasons', 'care', 'origin', 'certifications', 'collections', 'isNew', 'core',
  'comingBack', 'status', 'name', 'editorial', 'reviewed', 'createdAt', 'real', 'clearance'] as const;
/** Product rows (allowlisted public fields, cost 0) and one roll per colourway that can be ordered. */
export function realSandbox(ps: ProductPublic[], day: string): { products: ProductPrivate[]; rolls: Roll[] } {
  const real = ps.filter(p => p.real);
  const products = real.map(p => {
    const o: Record<string, unknown> = {};
    for (const k of SANDBOX_KEYS) if (p[k as keyof ProductPublic] !== undefined) o[k] = structuredClone(p[k as keyof ProductPublic]);
    o.variants = p.variants.map(v => ({ id: v.id, sku: v.sku, colour: v.colour, hex: v.hex, ...(v.hex2 ? { hex2: v.hex2 } : {}), ...(v.priceMinor ? { priceMinor: v.priceMinor } : {}) }));
    return { ...o, costMinor: 0, supplierId: '', keywords: '', notes: 'Real fabric from the shop catalogue: purchase cost and stock are not part of the demo data.' } as unknown as ProductPrivate;
  });
  const rolls: Roll[] = real.flatMap(p => p.variants.filter(v => v.stock !== 'out' && v.maxCm > 0).map(v => ({
    id: `RR-${v.id}`, productId: p.id, variantId: v.id, initialCm: v.maxCm, remainingCm: v.maxCm, reservedCm: 0, costPerM: 0, receivedAt: day, dyeLot: '', status: 'available' as const,
  })));
  return { products, rolls };
}
