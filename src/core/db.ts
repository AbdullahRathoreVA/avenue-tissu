import type { DB, Settings } from './types.ts';

export const DEFAULT_SETTINGS: Settings = {
  costing: 'roll', vatBp: 2000, lowStockCm: 300, remnantCm: 50, accountRequired: false, baseCurrency: 'EUR',
  feePct: 150, feeFixedMinor: 25, packagingMinor: 0, shipCostMinor: 0,
};
export function emptyDb(settings: Partial<Settings> = {}): DB {
  return {
    version: 1, seededAt: '', settings: { ...DEFAULT_SETTINGS, ...settings },
    products: [], rolls: [], suppliers: [], purchases: [], payments: [], credits: [], customers: [], orders: [], expenses: [],
    journal: [], periods: [], campaigns: [], content: [], tickets: [], approvals: [], audit: [], analytics: [], live: [], ads: [],
    collections: [], site: { announcement: {}, featured: [], contactEmail: '' }, seq: {},
  };
}

// ---------- going fully real (owner's point 7 of 3 Dec 2026) ----------
/** How a copy of the business is marked once its demonstration records were removed (kept in `seededAt`). */
export const realMark = (removedAt: string) => `real ${removedAt}`;
export const isReal = (db: Pick<DB, 'seededAt'>) => db.seededAt.startsWith('real ');
/**
 * The same business without its demonstration records: the real fabrics (marked `real`) and their rolls stay, with
 * the settings, the website texts and the offers that name only real fabrics. The made-up suppliers, purchases,
 * customers, orders, journal, campaigns, requests, visitor figures and history go. The input is not changed.
 */
export function withoutDemo(db: DB, removedAt: string): DB {
  const real = new Set(db.products.filter(p => (p as { real?: true }).real).map(p => p.id));
  const offers = db.collections.map(c => ({ ...c, productIds: c.productIds.filter(id => real.has(id)), ...(c.featured ? { featured: c.featured.filter(id => real.has(id)) } : {}),
    ...(c.perProduct ? { perProduct: Object.fromEntries(Object.entries(c.perProduct).filter(([id]) => real.has(id))) } : {}) }))
    .filter(c => c.productIds.length || (c.scope && c.scope !== 'manual'));
  return { ...emptyDb(db.settings), version: db.version, seededAt: realMark(removedAt),
    products: db.products.filter(p => real.has(p.id)), rolls: db.rolls.filter(r => real.has(r.productId)), collections: offers,
    site: { ...db.site, featured: db.site.featured.filter(id => real.has(id)) } };
}
