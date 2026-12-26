// The Christmas price (owner, 4 Dec 2026, his choice among the legal ways: « a real 20 % off »). For a set run of Paris days
// every real fabric sells at its entered price − pct % (3,00 € entered → 2,40 €/m instead of the normal 3,75 €/m), then the
// normal price (entered + the markup) comes back by itself the day after the last day. Built the legal way
// (research-4dec/OFFERS_AND_LAW.md; Code de la consommation L112-1-1, L442-5):
// - it is a plain lower price, never a reduction announcement: no crossed-out price, no percentage, none of the words
//   réduction, remise, promo, soldes, « au lieu de », « prix barré » (or their translations) anywhere it shows. As long as
//   the legal check of a named Christmas price (CHRISTMAS_PRICE.md) has not said yes, the price stands alone, with no label;
// - it is the real selling price of those days everywhere: the catalogue, the product pages, the Studio, the structured data,
//   the basket, the checkout (server clock), the orders, the invoices and the advisor, and the price history records it
//   (so a later crossed-out price compares with it);
// - never under cost (L442-5, research-4dec/CHRISTMAS_PRICE.md §2.1 and §6, 4 Dec 2026): showing a price
//   under the effective purchase price is itself the offence, so a fabric gets the Christmas price only once the owner has
//   confirmed its cost per metre from the supplier invoice (VAT and inbound transport included) and it is not above that
//   price. Not confirmed, no cost, or a higher one: the normal price (the server computes that list, `skip`, and the admin says why).
// - while at least one fabric really sells at it (`xmasLive`), there is no countdown to Christmas Day, the price never
//   carries an end date in the structured data, and no line calls another price « normal » (core/countdown.ts).
// Pure and dependency-free, like core/pricing.ts.
import type { Collection } from './types.ts';
import { MARKUP_DEFAULT, costOk, parisDay, type CostChecked } from './pricing.ts';

/** `checked`: the fabrics whose cost the owner confirmed from the supplier invoice (VAT and transport to the shop included),
 * with the Paris day he confirmed it (the record CHRISTMAS_PRICE.md §2.1.7 asks for). A cost in the fabric's record alone
 * (the seed's figure) is not a checked cost: it never brings the Christmas price. Never sent to the browser. */
export type XmasPrice = { pct: number; from: string; to: string; checked?: Record<string, string> };
const PID = /^[a-z0-9][a-z0-9-]{0,59}$/;
/** The owner's choice of 4 Dec 2026: 20 % off the entered price from the day it went live to Christmas Eve. */
export const XMAS_OWNER: XmasPrice = { pct: 20, from: '2026-12-04', to: '2026-12-24' };
/** The longest run, in days (a Christmas price, not a new normal price). */
export const XMAS_MAX_DAYS = 45;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const realDay = (v: unknown): v is string => typeof v === 'string' && DAY.test(v) && new Date(v + 'T00:00:00Z').toISOString().slice(0, 10) === v;
const days = (a: string, b: string) => Math.round((Date.parse(b + 'T12:00:00Z') - Date.parse(a + 'T12:00:00Z')) / 86_400_000) + 1;

/** The first problem with a Christmas price setting, in plain words, or null. */
export function xmasShapeError(v: unknown): string | null {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return 'xmasPrice must be an object { pct, from, to }';
  const o = v as Record<string, unknown>;
  for (const k of Object.keys(o)) if (!['pct', 'from', 'to', 'checked'].includes(k)) return `unknown xmasPrice field: ${k.slice(0, 20)}`;
  if (o.checked !== undefined) {
    if (!o.checked || typeof o.checked !== 'object' || Array.isArray(o.checked)) return 'xmasPrice.checked must be an object { fabric id: day }';
    const e = Object.entries(o.checked as Record<string, unknown>);
    if (e.length > 300 || e.some(([id, d]) => !PID.test(id) || !realDay(d))) return 'xmasPrice.checked holds fabric ids with the day their cost was confirmed (YYYY-MM-DD)';
  }
  if (typeof o.pct !== 'number' || !Number.isInteger(o.pct) || o.pct < 1 || o.pct > 50) return 'the Christmas price’s percentage is a whole number from 1 to 50';
  if (!realDay(o.from) || !realDay(o.to) || o.to < o.from) return 'the Christmas price needs a first and a last day (YYYY-MM-DD), the last not before the first';
  if (days(o.from, o.to) > XMAS_MAX_DAYS) return `the Christmas price lasts at most ${XMAS_MAX_DAYS} days`;
  return null;
}
export const parseXmas = (v: unknown): XmasPrice | undefined => v === undefined || xmasShapeError(v) ? undefined : { pct: (v as XmasPrice).pct, from: (v as XmasPrice).from, to: (v as XmasPrice).to,
  ...((v as XmasPrice).checked && Object.keys((v as XmasPrice).checked!).length ? { checked: { ...(v as XmasPrice).checked } } : {}) };

/** Whether the Christmas price applies on a Paris day (both ends included). */
export const xmasOn = (x: XmasPrice | null | undefined, day: string) => !!x && x.from <= day && day <= x.to;
/** Whether it applies at an instant: from 00:00 Paris on the first day to 23:59:59.999 Paris on the last. */
export const xmasAt = (x: XmasPrice | null | undefined, ms: number) => xmasOn(x, parisDay(new Date(ms)));
/** The entered price back from the normal price (exact: +markup % rounded to the cent moves it by less than half a cent). */
export const enteredOf = (normal: number, markupPct = MARKUP_DEFAULT) => Math.round((normal * 100) / (100 + markupPct));
/** The Christmas price: the entered price − pct %, rounded to the cent (3,00 € → 2,40 €). */
export const xmasMinor = (normal: number, markupPct = MARKUP_DEFAULT, pct = XMAS_OWNER.pct) => Math.round((enteredOf(normal, markupPct) * (100 - pct)) / 100);
/** Whether a fabric may sell at the Christmas price (L442-5): the owner confirmed its cost, the cost is entered and not above
 * that price. */
/** `checked`: the shop's one « Confirmé par la facture » record (settings.costChecked, core/pricing.ts), which serves the
 * Christmas price and every sale. A day kept in xmasPrice.checked by the first version records no cost, so it never counts
 * (legal check of 4 Dec 2026: the cost confirmed must be the cost entered). */
export const xmasCostOk = (p: { id: string; entered: number; costMinor?: number | null }, x: XmasPrice, checked: CostChecked | undefined) =>
  costOk(p.id, p.costMinor, Math.round((p.entered * (100 - x.pct)) / 100), checked);
/** The real fabrics that keep their normal price: cost not confirmed, not entered, or above the Christmas price (L442-5). */
export const xmasSkips = (ps: readonly { id: string; entered: number; costMinor?: number | null }[], x: XmasPrice, checked?: CostChecked) =>
  ps.filter(p => !xmasCostOk(p, x, checked)).map(p => p.id);
/** Whether at least one real fabric really sells at the Christmas price on a Paris day (then: no Christmas countdown). */
export const xmasLive = (ps: readonly { id: string; entered: number; costMinor?: number | null }[], x: XmasPrice | null | undefined, day: string, checked?: CostChecked) =>
  !!x && xmasOn(x, day) && ps.some(p => xmasCostOk(p, x, checked));
/** The price a real fabric sells at on a day (the price history's `minor`). */
export const sellingMinor = (normal: number, day: string, x: XmasPrice | null | undefined, markupPct = MARKUP_DEFAULT, skip = false) => xmasOn(x, day) && !skip ? xmasMinor(normal, markupPct, x!.pct) : normal;

/** The Christmas price as an offer of the shop's one pricing rule (core/offers.ts effective): `plain` = no crossed-out
 * price, no percentage, no label; it reaches every real fabric except those under cost; an owner's sale wins over it. */
export const xmasAsOffer = (x: XmasPrice | null | undefined, markupPct = MARKUP_DEFAULT, skip: readonly string[] = []): Collection[] => x ? [{
  id: 'xmas', name: { fr: 'Noël' }, active: true, from: x.from, to: x.to, order: 99, productIds: [], nav: false,
  discountPct: x.pct, scope: 'all' as const, excludeCore: false, real: true, plain: true, markupPct, perProduct: Object.fromEntries(skip.map(id => [id, 0])),
}] : [];
