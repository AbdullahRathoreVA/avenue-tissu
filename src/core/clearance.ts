// The « Déstockage » (Owner's order 3 of 10 Dec 2026): « once the shop has started, when we want to clear something, we
// lower its price and put it there ». Nothing is in it today. Built the legal way, on the shop's one price engine
// (core/pricing.ts, core/offers.ts), with no second engine:
// - the clearance price is the price shoppers pay (VAT included), per metre, for the whole fabric or for chosen colours
//   (stock is kept per colour); it is below the fabric's normal shown price, never under its cost (Code de commerce L442-5:
//   the cost confirmed from the supplier invoice; with none confirmed, the owner's own tick for that very price);
// - a crossed-out earlier price and a percentage show only when the shop's 30-day rule allows it (Code de la consommation
//   L112-1-1: firstSaleDay, the same rule as every sale: 30 days in a row of real payment at the normal price, with no
//   promotion, before the first day in Déstockage), and for at most SALE_MAX_DAYS days, like a sale; otherwise the clearance
//   price shows alone, with the Déstockage label. Chosen colours never carry a crossed-out price (the shop records one
//   price a day per fabric, so a colour's own 30 days are not known);
// - a fabric in Déstockage is in no other sale: Déstockage wins (the owner chose to clear it, and its days are promotion
//   days, so a crossed-out price of a sale on them would compare with a price that was not the real one). The server
//   refuses a sale that lists it and a Déstockage for a fabric in a running or coming sale; the planned January sale leaves
//   it out when it starts; the Christmas price never reaches it;
// - the names are never « soldes » or « liquidation » (Code de commerce L310-1, L310-3) nor their Spanish, Italian or German
//   equivalents, which are regulated too: « Déstockage », « Clearance », « Fin de serie », « Restposten », « Fine serie »,
//   « فائض المخزون » (surplus stock; « تصفية المخزون » would read « stock liquidation »). One rule checks them and every public
//   file: core/pricing.ts regulatedWord.
// Pure and dependency-free, like core/pricing.ts: the Worker, the build, the browser and the tests share it.
import type { Collection, Lang } from './types.ts';
import { SALE_MAX_DAYS, costConfirmed, daysBetween, firstSaleDay, type CostChecked, type PriceDay, type Sale } from './pricing.ts';

/** The id of the Déstockage as an offer of the shop's pricing rule (core/offers.ts). */
export const CLEARANCE_ID = 'destockage';
/** Its public name in each language (Owner's order, 10 Dec 2026). */
export const CLEARANCE_NAMES: Record<Lang, string> = { fr: 'Déstockage', en: 'Clearance', es: 'Fin de serie', de: 'Restposten', it: 'Fine serie', ar: 'فائض المخزون' };

/** One fabric the owner put in Déstockage. `minor`: the price shoppers pay per metre (cents, VAT included); `colours`:
 * the colourways it applies to (variant ids), absent for the whole fabric; `since`: the Paris day it went in at this price
 * (a new price or new colours start again on the day of the change); `noCost`: with no cost confirmed from the invoice,
 * the owner's tick that this price is not under what a metre cost him (the day, and the price it was given for). */
export type ClearanceEntry = { id: string; minor: number; colours?: string[]; since: string; noCost?: { day: string; minor: number } };
/** What visitors may know: the price, the colours, and the earlier price only when the 30-day rule allows it. */
export type PublicClearance = { id: string; minor: number; colours?: string[]; was?: number };
/** The menu entry: automatic (absent: only while a fabric is in Déstockage), always shown, never shown. */
export type ClearanceMenu = 'auto' | 'always' | 'never';
export const CLEARANCE_MENUS: readonly ClearanceMenu[] = ['auto', 'always', 'never'];
/** The most fabrics in Déstockage the settings hold (far more than the shop sells). */
export const MAX_CLEARANCE = 300;

const ID = /^[a-z0-9][a-z0-9-]{0,63}$/, DAY = /^\d{4}-\d{2}-\d{2}$/;
const realDay = (v: unknown): v is string => typeof v === 'string' && DAY.test(v) && new Date(v + 'T00:00:00Z').toISOString().slice(0, 10) === v;
const cents = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v > 0 && v <= 2_000_000;
const eur = (m: number) => (m / 100).toFixed(2).replace('.', ',') + ' €';

function entryError(v: unknown, seen: Set<string>): string | null {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return 'each Déstockage entry is an object';
  const o = v as Record<string, unknown>;
  for (const k of Object.keys(o)) if (!['id', 'minor', 'colours', 'since', 'noCost'].includes(k)) return `unknown Déstockage field: ${k.slice(0, 20)}`;
  if (typeof o.id !== 'string' || !ID.test(o.id)) return 'a Déstockage entry names a fabric';
  if (seen.has(o.id)) return 'a fabric is in Déstockage once (one price for it, or for its chosen colours)';
  if (!cents(o.minor)) return 'a clearance price is a whole number of cents per metre, above 0';
  if (o.colours !== undefined && (!Array.isArray(o.colours) || !o.colours.length || o.colours.length > 80 || o.colours.some(c => typeof c !== 'string' || !ID.test(c)))) return 'a Déstockage of chosen colours lists at least one colour';
  if (!realDay(o.since)) return 'a Déstockage entry has its first day, written YYYY-MM-DD';
  if (o.noCost !== undefined) {
    const n = o.noCost as Record<string, unknown> | null;
    if (!n || typeof n !== 'object' || Array.isArray(n) || Object.keys(n).some(k => k !== 'day' && k !== 'minor') || !realDay(n.day) || !cents(n.minor)) return 'the owner’s tick records its day and the price it was given for';
  }
  return null;
}
/** The first problem of the Déstockage list's shape (shop settings `clearance`), or null. Business rules: clearanceProblems. */
export function clearanceShapeError(v: unknown): string | null {
  if (!Array.isArray(v)) return 'the Déstockage must be a list';
  if (v.length > MAX_CLEARANCE) return `at most ${MAX_CLEARANCE} fabrics in Déstockage`;
  const seen = new Set<string>();
  for (const e of v) { const err = entryError(e, seen); if (err) return err; seen.add((e as ClearanceEntry).id); }
  return null;
}
const copy = (e: ClearanceEntry): ClearanceEntry => ({ id: e.id, minor: e.minor, ...(e.colours ? { colours: [...new Set(e.colours)] } : {}), since: e.since, ...(e.noCost ? { noCost: { day: e.noCost.day, minor: e.noCost.minor } } : {}) });
/** The stored list, read entry by entry: one bad entry never drops the others. undefined when nothing is left. */
export function parseClearance(v: unknown): ClearanceEntry[] | undefined {
  if (!Array.isArray(v)) return undefined;
  const seen = new Set<string>(), out: ClearanceEntry[] = [];
  for (const e of v.slice(0, MAX_CLEARANCE)) { if (entryError(e, seen)) continue; seen.add((e as ClearanceEntry).id); out.push(copy(e as ClearanceEntry)); }
  return out.length ? out : undefined;
}
/** The public list read back from the network, the browser's storage or a baked file: anything odd is dropped. */
export function parsePublicClearance(v: unknown): PublicClearance[] | undefined {
  if (!Array.isArray(v)) return undefined;
  const seen = new Set<string>(), out: PublicClearance[] = [];
  for (const x of v.slice(0, MAX_CLEARANCE)) {
    const o = x as Record<string, unknown> | null;
    if (!o || typeof o !== 'object' || typeof o.id !== 'string' || !ID.test(o.id) || seen.has(o.id) || !cents(o.minor)) continue;
    const colours = Array.isArray(o.colours) ? o.colours.filter((c): c is string => typeof c === 'string' && ID.test(c)) : undefined;
    if (colours && !colours.length) continue;
    seen.add(o.id);
    out.push({ id: o.id, minor: o.minor, ...(colours ? { colours } : {}), ...(cents(o.was) && o.was > o.minor && !colours ? { was: o.was } : {}) });
  }
  return out.length ? out : undefined;
}
export const clearanceMenuOf = (v: unknown): 'always' | 'never' | undefined => v === 'always' || v === 'never' ? v : undefined;

/** What the server knows about a fabric to check its Déstockage: its name, normal shown price, each colour's normal shown
 * price, its cost (private) and its price history. `mixed`: a colour has its own price. */
export type ClearanceProduct = { name: string; normal: number; costMinor?: number | null; colours: { id: string; normal: number }[]; hist?: readonly PriceDay[]; mixed?: boolean;
  /** what the whole fabric sells at that day when it is lower than its normal price (the Christmas price, core/xmas.ts):
   * a Déstockage must be below it too, never a price raised under a clearance label (L121-2; finisher review of 10 Dec 2026) */
  selling?: number };
/** The colours an entry prices, with their normal shown price (all of them for the whole fabric). */
const targets = (e: Pick<ClearanceEntry, 'colours'>, p: ClearanceProduct) => {
  const all = p.colours.length ? p.colours : [{ id: '', normal: p.normal }];
  return e.colours ? all.filter(c => e.colours!.includes(c.id)) : all;
};
/** The cost rule (L442-5): 'ok', 'under' (under the confirmed cost, or under the cost entered), or 'tick' (no confirmed cost
 * and no tick of the owner for this price). */
export function clearanceCost(e: Pick<ClearanceEntry, 'id' | 'minor' | 'noCost'>, p: Pick<ClearanceProduct, 'costMinor'>, checked: CostChecked | undefined): 'ok' | 'under' | 'tick' {
  const cost = typeof p.costMinor === 'number' && p.costMinor > 0 ? p.costMinor : null;
  if (cost !== null && costConfirmed(checked?.[e.id], cost)) return e.minor >= cost ? 'ok' : 'under';
  if (cost !== null && e.minor < cost) return 'under';
  return e.noCost && e.noCost.minor === e.minor ? 'ok' : 'tick';
}
/** Whether an entry may sell at its price today: a published fabric, its own colours, below each colour's normal price,
 * the cost rule (shared by the save and the daily check). The reasons, in plain words for the owner (empty: allowed). */
function priceReasons(e: ClearanceEntry, p: ClearanceProduct | undefined, checked: CostChecked | undefined): string[] {
  if (!p) return [`${e.id}: not a real published fabric of the shop.`];
  const out: string[] = [], ts = targets(e, p);
  if (!ts.length) return [`${p.name}: no colour of this fabric was chosen (or the colours chosen are no longer on it).`];
  const top = ts.reduce((m, c) => Math.min(m, c.normal), Infinity);
  if (e.minor >= top) out.push(`${p.name}: the clearance price ${eur(e.minor)} must be below its normal price (${eur(top)} for the colours chosen): a fabric goes into Déstockage at a lower price.`);
  else if (p.selling && p.selling < top && e.minor >= p.selling) out.push(`${p.name}: the clearance price ${eur(e.minor)} must be below its Christmas price (${eur(p.selling)}), which it sells at today.`);
  const cost = clearanceCost(e, p, checked);
  if (cost === 'under') out.push(costConfirmed(checked?.[e.id], p.costMinor) ? `${p.name}: ${eur(e.minor)} would be under its confirmed cost (${eur(p.costMinor!)}): selling at a loss is forbidden (Code de commerce L442-5).`
    : `${p.name}: ${eur(e.minor)} would be under the cost entered on the fabric (${eur(p.costMinor!)}): selling at a loss is forbidden (Code de commerce L442-5).`);
  if (cost === 'tick') out.push(`${p.name}: no cost confirmed from the invoice. Confirm it in the fabrics table (« Confirmed from the invoice »), or tick that ${eur(e.minor)} is not under what one metre cost you, VAT and transport included (Code de commerce L442-5).`);
  return out;
}
/**
 * Every reason the server refuses the Déstockage list the owner saves (empty: allowed). Only new or changed entries are
 * checked; taking a fabric out is always allowed. A new entry, a new price or new colours start on the day of the change.
 */
export function clearanceProblems(next: readonly ClearanceEntry[] | undefined, before: readonly ClearanceEntry[] | undefined, ctx: { today: string; products: ReadonlyMap<string, ClearanceProduct>; checked?: CostChecked; sales?: readonly Sale[] }): string[] {
  const old = new Map((before || []).map(e => [e.id, e])), out: string[] = [];
  for (const e of next || []) {
    const was = old.get(e.id);
    if (was && JSON.stringify(was) === JSON.stringify(e)) continue;
    const p = ctx.products.get(e.id), name = p?.name || e.id;
    const samePrice = !!was && was.minor === e.minor && JSON.stringify(was.colours || null) === JSON.stringify(e.colours || null);
    if (!samePrice && e.since !== ctx.today) out.push(`${name}: a Déstockage, a new clearance price or new colours starts today (${ctx.today}).`);
    if (samePrice && e.since !== was!.since) out.push(`${name}: its first day in Déstockage stays ${was!.since} while its price and colours stay the same.`);
    out.push(...priceReasons(e, p, ctx.checked));
    if (e.colours && p) for (const c of e.colours) if (!p.colours.some(x => x.id === c)) { out.push(`${name}: ${c} is not one of its colours.`); break; }
    const s = (ctx.sales || []).find(x => x.ids.includes(e.id) && x.to >= ctx.today);
    if (s) out.push(`${name}: it is in the sale « ${s.name} » until ${s.to}; a fabric in Déstockage is in no other sale. Put it in Déstockage after that day.`);
  }
  return out;
}

/** The crossed-out price an entry may show on day D (L112-1-1, the shop's 30-day rule), or undefined. */
function wasOf(e: ClearanceEntry, p: ClearanceProduct, day: string): number | undefined {
  if (e.colours || p.mixed || !p.hist || daysBetween(e.since, day) >= SALE_MAX_DAYS || day < e.since) return undefined;
  const first = firstSaleDay(p.hist.filter(h => h.day < e.since), p.normal, e.since);
  return first && first <= e.since && Math.floor(((p.normal - e.minor) * 100) / p.normal) >= 1 ? p.normal : undefined;
}
/**
 * The Déstockage as the shop applies it on Paris day D, checked again every day from the server's records (a cost confirmed
 * since, a normal price changed): an entry that no longer passes keeps its fabric at its normal price. Each one carries
 * its crossed-out price only when the 30-day rule allows it. Pure: the shop state, the checkout and the advisor use it.
 */
export function vetClearance(entries: readonly ClearanceEntry[] | undefined, day: string, products: ReadonlyMap<string, ClearanceProduct>, checked: CostChecked | undefined): PublicClearance[] {
  return (entries || []).flatMap(e => {
    const p = products.get(e.id);
    if (!p || e.since > day || priceReasons(e, p, checked).length) return [];
    const colours = e.colours ? e.colours.filter(c => p.colours.some(x => x.id === c)) : undefined, was = wasOf(e, p, day);
    return [{ id: e.id, minor: e.minor, ...(colours ? { colours } : {}), ...(was ? { was } : {}) }];
  });
}
/** A fabric's history with every day it was in Déstockage marked as a promotion (the next crossed-out price, of a sale or
 * of a new Déstockage, then needs 30 new days at the normal price). */
export const markClearanceDays = (hist: readonly PriceDay[], id: string, entries: readonly ClearanceEntry[] | undefined): PriceDay[] => {
  const e = (entries || []).find(x => x.id === id);
  return e ? hist.map(h => !h.promo && h.day >= e.since ? { ...h, promo: true } : h) : [...hist];
};
/** The fabrics in Déstockage (ids). */
export const clearanceIds = (entries: readonly { id: string }[] | undefined) => (entries || []).map(e => e.id);

/** The Déstockage as an offer of the shop's one pricing rule (core/offers.ts effective): it reaches only the real fabrics
 * it lists, at their clearance price, and wins over every other offer. Empty when nothing is in it. */
export const clearanceAsOffers = (pub: readonly PublicClearance[] | undefined): Collection[] => pub?.length ? [{
  id: CLEARANCE_ID, name: { ...CLEARANCE_NAMES }, active: true, order: 98, productIds: [], nav: false, real: true,
  clearance: Object.fromEntries(pub.map(e => [e.id, { minor: e.minor, ...(e.colours ? { colours: [...e.colours] } : {}), ...(e.was ? { was: e.was } : {}) }])),
}] : [];

/** Whether the menus show the Déstockage entry: the owner's switch, else only while a fabric is in it. */
export const clearanceShown = (menu: ClearanceMenu | undefined, count: number) => menu === 'always' || (menu !== 'never' && count > 0);
/** Whether its page is indexable and in the sitemap: only with fabrics in it, and not when the owner hides it. */
export const clearanceIndexable = (menu: ClearanceMenu | undefined, count: number) => menu !== 'never' && count > 0;
/** The clearance price of one colourway on the live list (its fabric's entry, for the whole fabric or this colour), with
 * the crossed-out price when the server allowed one; null when it keeps its price. The home panel uses it (finisher review
 * of 10 Dec 2026: the shop's most-seen picture showed the normal price of a fabric charged its clearance price). */
export function clearanceFor(list: readonly PublicClearance[] | undefined, id: string, vid: string): { minor: number; was?: number } | null {
  const e = (list || []).find(x => x.id === id);
  if (!e || (e.colours && !e.colours.includes(vid))) return null;
  return { minor: e.minor, ...(e.was && !e.colours ? { was: e.was } : {}) };
}
/** Whether the menus show the Déstockage entry, counting only the fabrics with a card on the shop as deployed (`baked`: the
 * ids the page lists; a fabric published after the last deploy has no card, and the entry would lead to an empty page).
 * A page without the list (built before it existed) counts every fabric. */
export const clearanceShownFor = (menu: ClearanceMenu | undefined, ids: readonly string[], baked: ReadonlySet<string> | undefined) =>
  clearanceShown(menu, baked ? ids.filter(id => baked.has(id)).length : ids.length);
