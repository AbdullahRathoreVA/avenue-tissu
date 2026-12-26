// Customer relationships and visitor analytics from real records only. No guessed identities:
// an anonymous visitor stays anonymous; a customer exists because they placed an order or signed up.
import type { DB, Customer, Campaign, AnalyticsDay, Lang } from './types.ts';
import { COUNTRY_LANGS, DEFAULT_LANG, LANG_LIST } from './i18n.ts';
import { vatOfGross } from './money.ts';

export function customerStats(db: DB) {
  const m = new Map<string, { orders: number; netMinor: number; refundedMinor: number; first: string; last: string; materials: Set<string>; metres: number }>();
  for (const o of db.orders) {
    if (!o.customerId || o.status === 'cancelled') continue;
    const s = m.get(o.customerId) || { orders: 0, netMinor: 0, refundedMinor: 0, first: o.date, last: o.date, materials: new Set<string>(), metres: 0 };
    s.orders++; s.netMinor += o.totalMinor - o.vatMinor; s.refundedMinor += o.refundedMinor - vatOfGross(o.refundedMinor, o.vatBp);
    if (o.date < s.first) s.first = o.date; if (o.date > s.last) s.last = o.date;
    for (const l of o.lines) { const p = db.products.find(x => x.id === l.productId); if (p) s.materials.add(p.material); if (l.unit === 'm') s.metres += l.qty / 100; }
    m.set(o.customerId, s);
  }
  return m;
}
const daysBetween = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 86400000);
/** Marketing permission is separate from buying: account creation or a purchase is not consent. */
export function eligible(c: Customer, kind: Campaign['kind']): { ok: boolean; reason: string } {
  if (c.deleted) return { ok: false, reason: 'deleted' };
  if (c.marketing.status === 'withdrawn') return { ok: false, reason: 'withdrawn' };
  if (c.marketing.status === 'opted_in') return { ok: true, reason: 'opted_in' };
  if (c.marketing.status === 'soft_opt_in') return kind === 'similar_products' ? { ok: true, reason: 'soft_opt_in' } : { ok: false, reason: 'soft_opt_in_only_similar' };
  return { ok: false, reason: 'no_permission' };
}
export const SEGMENTS = ['all', 'new', 'returning', 'lapsed', 'high_value', 'linen', 'jersey', 'viscose', 'support_open'] as const;
export type Segment = typeof SEGMENTS[number];
export function inSegment(db: DB, c: Customer, seg: string, today: string, stats = customerStats(db)): boolean {
  const s = stats.get(c.id);
  switch (seg) {
    case 'all': return true;
    case 'new': return !!s && s.orders === 1 && daysBetween(s.first, today) <= 30;
    case 'returning': return !!s && s.orders >= 2;
    case 'lapsed': return !!s && daysBetween(s.last, today) > 60;
    case 'high_value': {
      const values = [...stats.values()].map(x => x.netMinor).sort((a, b) => b - a);
      return !!s && s.netMinor >= (values[Math.max(0, Math.floor(values.length * 0.1) - 1)] ?? Infinity);
    }
    case 'support_open': return db.tickets.some(t => t.customerId === c.id && t.status === 'open');
    default: return !!s && s.materials.has(seg);
  }
}
export function audience(db: DB, campaign: Campaign, today: string) {
  const stats = customerStats(db), included: Customer[] = [], excluded: { c: Customer; reason: string }[] = [];
  for (const c of db.customers) {
    if (!inSegment(db, c, campaign.segment, today, stats)) continue;
    const e = eligible(c, campaign.kind);
    if (e.ok) included.push(c); else excluded.push({ c, reason: e.reason });
  }
  return { included, excluded };
}
export const marketingLocale = (preferred: string | undefined, country: string): Lang =>
  preferred && LANG_LIST.includes(preferred as Lang) ? preferred as Lang : COUNTRY_LANGS[country.toUpperCase()]?.[0] || DEFAULT_LANG;
export function campaignLocales(db: DB, campaign: Campaign, today: string) {
  const { included } = audience(db, campaign, today);
  return LANG_LIST.map(lang => ({
    lang,
    count: included.filter(customer => marketingLocale(customer.lang, customer.country) === lang).length,
    translated: !!(campaign.subject[lang]?.trim() && campaign.body[lang]?.trim()),
  }));
}
export function sumDays(days: AnalyticsDay[]) {
  const t = { sessions: 0, users: 0, newUsers: 0, pageViews: 0, productViews: 0, searches: 0, addToCart: 0, checkouts: 0, orders: 0, revenueMinor: 0,
    bySource: {} as Record<string, number>, byCountry: {} as Record<string, number>, byDevice: {} as Record<string, number> };
  for (const d of days) {
    for (const k of ['sessions', 'users', 'newUsers', 'pageViews', 'productViews', 'searches', 'addToCart', 'checkouts', 'orders', 'revenueMinor'] as const) t[k] += d[k];
    for (const g of ['bySource', 'byCountry', 'byDevice'] as const) for (const [k, v] of Object.entries(d[g])) t[g][k] = (t[g][k] || 0) + v;
  }
  return { ...t, conversionPct: t.sessions ? Math.round(t.orders * 10000 / t.sessions) / 100 : 0 };
}
/** Revenue and orders by acquisition channel, from orders (not from visitor guesses). */
export function revenueByChannel(db: DB, from: string, to: string) {
  const m: Record<string, { orders: number; netMinor: number }> = {};
  for (const o of db.orders) {
    if (o.date < from || o.date > to || o.status === 'cancelled') continue;
    const k = o.attribution.channel || 'direct';
    m[k] = m[k] || { orders: 0, netMinor: 0 };
    m[k].orders++; m[k].netMinor += o.totalMinor - o.vatMinor;
  }
  return m;
}
