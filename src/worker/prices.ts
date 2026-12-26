// The owner's pricing rule on the server (core/pricing.ts): the history of real selling prices, each product's first
// allowed sale day, and the checks every sale passes before it is saved.
// - price_history keeps, per real product and Paris day, the real selling price (the normal price, or the Christmas price
//   while it runs), whether the shop took real payments
//   that day (env.PAYMENT_LIVE = "1"; absent: demonstration, the day never counts) and whether a sale ran on it. A day
//   recorded twice at two prices no longer counts (the price was not stable that day).
// - It is written by the daily schedule, after every publish and after the owner saves the shop settings.
// - GET /api/admin/pricing (owner): the rule, each product's prices and first allowed sale day, the sales, the legal
//   « soldes » periods.
import { json, type D1, type Env } from './chat.ts';
import { paymentLive } from '../config/legal.ts';
import { ownerAuthorized, sameOrigin } from './owner.ts';
import { forgetShop, readShop } from './shop.ts';
import { productIdOf, type PublishedDesign } from '../core/design.ts';
import { GUARD_DAYS, MARKUP_DEFAULT, firstSaleDay, markSaleDays, markupOf, normalMinor, parisDay, plannedProblems, plannedState, recentSales, removalProblem, runningSales, saleMinor, saleProblems, salePctOf, addDays, vetSales, type CostChecked, type PriceDay, type Sale, type SaleProduct } from '../core/pricing.ts';
import { sellingMinor, xmasLive, xmasMinor, xmasSkips } from '../core/xmas.ts';
import { SHOP_SETTINGS_DDL, periodsAround, validateShopSettings, type ShopSettings } from '../core/shop-settings.ts';
import { clearanceAsOffers, clearanceIds, clearanceProblems, markClearanceDays, vetClearance, type ClearanceProduct, type PublicClearance } from '../core/clearance.ts';
import { effective, salesAsOffers } from '../core/offers.ts';
/** The one « Confirmé par la facture » record: settings.costChecked only (legal check of 4 Dec 2026: what the first Christmas
 * form kept in xmasPrice.checked no longer counts, so unticking a fabric in the table really removes it). */
export const confirmedCosts = (s: ShopSettings): CostChecked => ({ ...s.costChecked });

export const PRICE_HISTORY_DDL = 'CREATE TABLE IF NOT EXISTS price_history (product_id TEXT NOT NULL, day TEXT NOT NULL, minor INTEGER NOT NULL, real INTEGER NOT NULL, promo INTEGER NOT NULL, PRIMARY KEY (product_id, day))';
const all = async <T>(db: D1, q: string, ...v: unknown[]) => (await db.prepare(q).bind(...v).all()).results as T[];
// real payment needs PAYMENT_LIVE and the seller identity on the legal pages (config/legal.ts paymentGate)
export { paymentLive };

type Row = { id: string; reference: string | null; published: string; draft: string };
type Real = { id: string; ref: string; name: string; entered: number; costMinor: number | null; /** a colourway sells at its own price */ mixed?: true;
  /** each colourway's id on the shop and its own entered price (the Déstockage of chosen colours, core/clearance.ts) */ colours?: { id: string; entered: number; name?: string }[] };
/** The real published fabrics: their storefront id, item number, name, entered price and cost (private, server only). */
export const REAL_SQL = "SELECT id, reference, published, draft FROM apparel_designs WHERE published IS NOT NULL AND json_extract(draft, '$.archived') IS NULL ORDER BY updated DESC LIMIT 200";
async function realProducts(db: D1): Promise<Real[]> { return realFromRows(await all<Row>(db, REAL_SQL)); }
/** The rows of REAL_SQL read (the Worker, and scripts/pull-real.ts for the bake). */
export function realFromRows(rs: readonly Row[]): Real[] {
  const out: Real[] = [];
  for (const r of rs) {
    try {
      const d = JSON.parse(r.published) as PublishedDesign, draft = JSON.parse(r.draft) as { costMinor?: number | null };
      if (!d.priceMinor || !d.sellUnit) continue;
      const mixed = (d.colours || []).some(c => c.priceMinor && c.priceMinor !== d.priceMinor);
      const id = productIdOf(d), colours = (d.colours || []).map((c, i) => ({ id: (c.sku || `${id.toUpperCase()}-${String(i + 1).padStart(2, '0')}`).toLowerCase(), entered: c.priceMinor || d.priceMinor!, name: c.name }));
      out.push({ id, ref: r.reference || '', name: d.name, entered: d.priceMinor, costMinor: typeof draft.costMinor === 'number' ? draft.costMinor : null, ...(mixed ? { mixed: true as const } : {}), colours });
    } catch { /* a broken row is skipped */ }
  }
  return out;
}

/** The real fabrics that keep their normal price during the Christmas price (no cost entered, or a cost above it). */
export async function xmasSkipOf(db: D1, s: ShopSettings): Promise<string[]> {
  return s.xmasPrice ? xmasSkips(await realProducts(db), s.xmasPrice, confirmedCosts(s)) : [];
}
/** The fabrics that keep their normal price, and whether at least one really sells at the Christmas price today. */
export async function xmasStateOf(db: D1, s: ShopSettings, day: string, env: Partial<Pick<Env, 'ASSETS'>> = {}): Promise<{ skip: string[]; live: boolean }> {
  if (!s.xmasPrice) return { skip: [], live: false };
  const [ps, b] = await Promise.all([realProducts(db), bakedPrices(env)]);
  // a fabric in Déstockage sells at its clearance price, never at the Christmas price: it does not make the Christmas price
  // live (finisher review of 10 Dec 2026)
  const dst = new Set(vetClearance(s.clearance, day, clearanceProducts(ps, s, day, undefined, b), confirmedCosts(s)).map(e => e.id));
  return { skip: xmasSkips(ps, s.xmasPrice, confirmedCosts(s)), live: xmasLive(ps.filter(p => !dst.has(p.id)), s.xmasPrice, day, confirmedCosts(s)) };
}

// ---------- the prices the shop charges now (fixer round 3, 11 Dec 2026) ----------
// One price everywhere until the next deploy (core/design.ts withLive): a price or markup changed in the admin reaches the
// pages, the basket and the bill only with the next deploy. So everything the server checks or tells the owner about a baked
// fabric counts the price its page shows: the history, the sale and Déstockage checks, the pricing table, the product view.
/** What this deploy charges: each baked real fabric's normal shown price and each of its colours' (core/offers.ts effective
 * with no offer: a Déstockage, Christmas price or sale baked into it taken off), and the markup the bake used (its shop
 * state; 25 % when it carries none; null when unknown). Null without the deploy's files (tests, a failed read). */
export type BakedPrices = { normals: Map<string, { normal: number; colours: Map<string, number> }>; markup: number | null };
let bakedMemo: { from: unknown; v: BakedPrices } | null = null;
export async function bakedPrices(env: Partial<Pick<Env, 'ASSETS'>>): Promise<BakedPrices | null> {
  if (!env.ASSETS) return null;
  try {
    const { bakedCatalogue } = await import('./live-catalogue.ts');
    const b = await bakedCatalogue(env as Pick<Env, 'ASSETS'>, 'https://shop.invalid');
    if (!b.products.length) return null;
    if (bakedMemo?.from === b) return bakedMemo.v;
    const st = await (await env.ASSETS.fetch(new Request('https://shop.invalid/data/shop-state.json'))).json().catch(() => null) as { markupPct?: unknown; samplesOnShop?: unknown } | null;
    const markup = typeof st?.markupPct === 'number' ? st.markupPct : st && typeof st.samplesOnShop === 'boolean' ? MARKUP_DEFAULT : null;
    const normals = new Map(b.products.filter(p => p.real && p.priceMinor).map(p => {
      const r = effective(p, [], '');
      return [p.id, { normal: r.priceMinor, colours: new Map(r.variants.map(v => [v.id, v.priceMinor ?? r.priceMinor])) }];
    }));
    bakedMemo = { from: b, v: { normals, markup } };
    return bakedMemo.v;
  } catch { return null; }
}
/** A real fabric's normal shown price now, each colour's, and whether a colourway sells at its own price: the deploy's for a
 * baked fabric (the colours it sells; one added since is not on the shop yet), else its published entered price + today's
 * markup (a fabric published after the deploy sells at that price at once: core/design.ts withLive). */
export function normalsNow(p: Pick<Real, 'id' | 'entered' | 'colours' | 'mixed'>, mk: number, b: BakedPrices | null | undefined): { normal: number; colours: { id: string; normal: number }[]; mixed: boolean; baked: boolean } {
  const k = b?.normals.get(p.id);
  if (!k) return { normal: normalMinor(p.entered, mk), colours: (p.colours || []).map(c => ({ id: c.id, normal: normalMinor(c.entered, mk) })), mixed: !!p.mixed, baked: false };
  const colours = (p.colours || []).filter(c => k.colours.has(c.id)).map(c => ({ id: c.id, normal: k.colours.get(c.id)! }));
  return { normal: k.normal, colours, mixed: [...k.colours.values()].some(v => v !== k.normal), baked: true };
}
/** Writes today's selling price of every real product (idempotent; a second, different price the same day voids the day). */
export async function recordPrices(db: D1, env: Pick<Env, 'PAYMENT_LIVE'> & Partial<Pick<Env, 'ASSETS'>>, settings?: ShopSettings, day = parisDay(), plan = true, source = 'job'): Promise<number> {
  await db.exec(PRICE_HISTORY_DDL);
  const s = settings || (await readShop(db)).settings, live = await realDay(db, env, day);
  const onSale = new Set(runningSales(s.sales, day).flatMap(x => x.ids));
  const ps = await realProducts(db), baked = await bakedPrices(env);
  if (!ps.length) return 0;
  const q = db.prepare(`INSERT INTO price_history (product_id, day, minor, real, promo) VALUES (?, ?, ?, ?, ?)
    ON CONFLICT (product_id, day) DO UPDATE SET real = CASE WHEN price_history.minor <> excluded.minor THEN 0 ELSE MIN(price_history.real, excluded.real) END,
      promo = MAX(price_history.promo, excluded.promo), minor = excluded.minor`);
  // the price the fabric really sells at that day: the Christmas price while it runs (core/xmas.ts), except under cost
  const skip = new Set(s.xmasPrice ? xmasSkips(ps, s.xmasPrice, confirmedCosts(s)) : []);
  // in Déstockage (core/clearance.ts, as the shop applies it today): the clearance price of the whole fabric is its price of
  // the day; every day in Déstockage, whole or chosen colours, is a promotion day (never a normal day for a later reduction)
  // (and no Christmas price reaches it: its other colours keep their normal price). Any other day: the normal price baked
  // into this deploy (release of 10 Dec 2026: the price its page, the basket and the bill show), else the entered price.
  const dst = new Map(vetClearance(s.clearance, day, clearanceProducts(ps, s, day, undefined, baked), confirmedCosts(s)).map(e => [e.id, e]));
  for (const id of dst.keys()) skip.add(id);
  const rows = ps.map(p => {
    const d = dst.get(p.id);
    return { id: p.id, minor: d && !d.colours ? d.minor : sellingMinor(normalsNow(p, markupOf(s), baked).normal, day, s.xmasPrice, markupOf(s), skip.has(p.id)), promo: onSale.has(p.id) || d ? 1 : 0 };
  });
  await db.batch(rows.map(r => q.bind(r.id, day, r.minor, live, r.promo)));
  // the evidence (L121-2: the DGCCRF may ask how a reference price was set): every change of a fabric's selling price, payment
  // or promotion, appended with its instant and what recorded it, never overwritten (the daily table keeps one row a day)
  await logPrices(db, rows, day, live, source).catch(e => console.error('price log failed', String(e)));
  // the planned sale may start today (it then records today again, as a promotion day of its fabrics)
  if (plan && s.planned && !s.planned.started) await startPlanned(db, env, day, true).catch(() => false);
  return ps.length;
}

// ---------- real payment, and the append-only price log (legal check of 4 Dec 2026) ----------
export const PAYMENT_DDL = 'CREATE TABLE IF NOT EXISTS payment_state (id INTEGER PRIMARY KEY CHECK (id = 1), since TEXT NOT NULL)';
export const PRICE_LOG_DDL = 'CREATE TABLE IF NOT EXISTS price_log (product_id TEXT NOT NULL, at TEXT NOT NULL, day TEXT NOT NULL, minor INTEGER NOT NULL, real INTEGER NOT NULL, promo INTEGER NOT NULL, source TEXT NOT NULL)';
/**
 * Whether day D counts as a day of real payment: payment is live now (PAYMENT_LIVE) AND the server first saw it live on an
 * earlier Paris day. The first day it is seen live never counts (it may have been payable only from 03:00), and when it is
 * seen off the record is cleared, so the 30 days start again (a day switched off part-way is voided by the MIN in the upsert).
 */
export async function realDay(db: D1, env: Pick<Env, 'PAYMENT_LIVE'>, day = parisDay()): Promise<0 | 1> {
  await db.exec(PAYMENT_DDL);
  if (!paymentLive(env)) { await db.prepare('DELETE FROM payment_state WHERE id = 1').run(); return 0; }
  await db.prepare('INSERT INTO payment_state (id, since) VALUES (1, ?) ON CONFLICT (id) DO NOTHING').bind(new Date().toISOString()).run();
  const since = await db.prepare('SELECT since FROM payment_state WHERE id = 1').first('since') as string | null;
  return since && parisDay(new Date(since)) < day ? 1 : 0;
}
async function logPrices(db: D1, rows: { id: string; minor: number; promo: number }[], day: string, real: number, source: string) {
  await db.exec(PRICE_LOG_DDL);
  const last = new Map((await all<{ product_id: string; minor: number; real: number; promo: number }>(db, 'SELECT product_id, minor, real, promo FROM price_log WHERE rowid IN (SELECT MAX(rowid) FROM price_log GROUP BY product_id)')).map(r => [r.product_id, r]));
  const at = new Date().toISOString(), q = db.prepare('INSERT INTO price_log (product_id, at, day, minor, real, promo, source) VALUES (?, ?, ?, ?, ?, ?, ?)');
  const changed = rows.filter(r => { const l = last.get(r.id); return !l || l.minor !== r.minor || l.real !== real || l.promo !== r.promo; });
  if (changed.length) await db.batch(changed.map(r => q.bind(r.id, at, day, r.minor, real, r.promo, source)));
}
/** A price recording that must not be lost (after a publish or a settings save): tried three times, then reported. */
export async function recordPricesSure(db: D1, env: Pick<Env, 'PAYMENT_LIVE'>, settings: ShopSettings | undefined, source: string): Promise<number> {
  let err: unknown;
  for (let i = 0; i < 3; i++) { try { return await recordPrices(db, env, settings, parisDay(), true, source); } catch (e) { err = e; } }
  console.error('price recording failed after a change', source, String(err));
  return 0;
}

/** The prices a published fabric sells at: its own and each colourway's (null: not sold). */
const priceKey = (d: PublishedDesign | null) => d && d.priceMinor && d.sellUnit ? JSON.stringify([d.priceMinor, d.sellUnit, ...(d.colours || []).map(c => c.priceMinor || 0)]) : null;
/**
 * Why a publish may not change a fabric's prices now (null: it may): the fabric is in a sale running today (Paris), so its
 * price and its colourways' prices stay as they are to the sale's last day. Its other details may change.
 */
export async function pricesFrozen(db: D1, before: string | null, next: PublishedDesign): Promise<string | null> {
  let old: PublishedDesign | null = null;
  try { old = before ? JSON.parse(before) as PublishedDesign : null; } catch { /* none */ }
  if (!old || priceKey(old) === priceKey(next)) return null;
  const { settings } = await readShop(db), id = productIdOf(old), day = parisDay();
  const s = runningSales(settings.sales, day).find(x => x.ids.includes(id) || x.ids.includes(productIdOf(next)));
  return s ? `« ${old.name} » is in the sale « ${s.name} » until ${s.to}: its price and its colourways' prices stay as they are until then (its crossed-out price must stay the real price of the 30 days before the sale). Publish the new price after ${s.to}.` : null;
}

const paySeen = new WeakMap<object, Set<string>>();
/** A change of PAYMENT_LIVE (a deploy) is recorded on the first request this isolate serves each day, not only by the next
 * daily job: a day switched off part-way is voided at once, and the first day seen live is noted (it never counts). */
export async function notePayment(db: D1, env: Pick<Env, 'PAYMENT_LIVE'>, day = parisDay()): Promise<void> {
  const key = `${day}|${paymentLive(env) ? 1 : 0}`, seen = paySeen.get(db) || new Set<string>();
  if (seen.has(key)) return;
  await db.exec(PAYMENT_DDL);
  const row = await db.prepare('SELECT since FROM payment_state WHERE id = 1').first('since');
  if (!!row !== paymentLive(env)) await recordPrices(db, env, undefined, day, false, paymentLive(env) ? 'payment on' : 'payment off');
  if (seen.size > 20) seen.clear();
  seen.add(key); paySeen.set(db, seen);
}

const checkedOn = new Map<string, true>();
/**
 * The planned sale starts by itself (core/pricing.ts plannedState): on the first Paris day on which at least one listed fabric
 * is eligible, the server writes it once into `sales` as an ordinary sale and marks the plan started, in one conditional write
 * (the `updated` check: a save made meanwhile, by the owner or another request, wins and this one re-reads). Idempotent; run by
 * the daily job, every shop-state read, every price recording and the owner's pricing view. A day already checked in this
 * isolate with the same settings is not checked again. Returns whether it started now.
 */
export async function startPlanned(db: D1, env: Pick<Env, 'PAYMENT_LIVE'> & Partial<Pick<Env, 'ASSETS'>>, day = parisDay(), fresh = false): Promise<boolean> {
  for (let tries = 0; tries < 3; tries++) {
    const { settings: s, updated } = await readShop(db), p = s.planned;
    if (!p || p.started) return false;
    const key = `${day}|${updated}|${paymentLive(env) ? 1 : 0}`;
    // the shop-state reads skip a day already checked; the daily job, the price recordings and the owner's view check again
    // (a fabric's cost may have been corrected meanwhile)
    if (!fresh && checkedOn.has(key)) return false;
    const ctx = await saleContext(db, s, day, undefined, await bakedPrices(env));
    // the sales ended more than 30 days ago bear on no reference price any more: pruned to make room (at most 20 are kept)
    const kept = recentSales(s.sales, day);
    // a fabric in Déstockage on its first day is left out of it and keeps its clearance price (core/clearance.ts)
    const st = plannedState(p, { day, paymentLive: paymentLive(env), products: ctx.products, checked: confirmedCosts(s), sales: kept, periods: periods(day), clearance: inClearance(s, day) });
    if (st.state !== 'start') { if (checkedOn.size > 50) checkedOn.clear(); checkedOn.set(key, true); return false; }
    const next: ShopSettings = { ...s, sales: [...kept, st.sale], planned: { ...p, started: { from: st.sale.from, to: st.sale.to, out: st.out } } };
    // the document written is one the shop reads back whole (legal check of 4 Dec 2026: a 21st sale once dropped them all)
    const ok = validateShopSettings({ ...next, updated });
    if (!ok.ok) { console.error('planned sale not started: the settings would be refused', ok.error); return false; }
    const now = new Date().toISOString();
    await db.exec(SHOP_SETTINGS_DDL);
    const saved = (await db.prepare('UPDATE shop_settings SET json = ?, updated = ? WHERE id = 1 AND updated = ? RETURNING updated').bind(JSON.stringify(next), now, updated).all()).results;
    if (!saved.length) continue; // changed meanwhile: read again
    forgetShop();
    await recordPrices(db, env, next, day, false, 'planned start');
    console.log('planned sale started', st.sale.id, st.sale.from, st.sale.to, st.sale.ids.length);
    return true;
  }
  return false;
}

async function history(db: D1, since: string): Promise<Map<string, PriceDay[]>> {
  await db.exec(PRICE_HISTORY_DDL);
  return historyFromRows(await all<HistRow>(db, 'SELECT product_id, day, minor, real, promo FROM price_history WHERE day >= ? ORDER BY day', since));
}
type HistRow = { product_id: string; day: string; minor: number; real: number; promo: number };
/** price_history rows, by fabric (the Worker, and scripts/pull-real.ts for the bake). */
export function historyFromRows(rs: readonly HistRow[]): Map<string, PriceDay[]> {
  const m = new Map<string, PriceDay[]>();
  for (const r of rs) { const h = m.get(r.product_id) || []; h.push({ day: r.day, minor: r.minor, real: !!r.real, promo: !!r.promo }); m.set(r.product_id, h); }
  return m;
}
const periods = periodsAround;

/** What the server knows to check sales: each real product's name, normal price, cost and history. */
async function saleContext(db: D1, s: ShopSettings, today = parisDay(), since = addDays(today, -400), b: BakedPrices | null = null) {
  const [ps, hist] = await Promise.all([realProducts(db), history(db, since)]);
  // every day of a stored sale, and of the Déstockage, counts as a promotion day, whatever price_history recorded (legal
  // check of 4 Dec 2026)
  // the normal price is the one the shop shows (fixer round 3): the deploy's for a baked fabric, never a price waiting for the next one
  const products = new Map<string, SaleProduct>(ps.map(p => { const n = normalsNow(p, markupOf(s), b); return [p.id, { name: p.name, normal: n.normal, costMinor: p.costMinor, hist: markClearanceDays(markSaleDays(hist.get(p.id) || [], p.id, s.sales), p.id, s.clearance), ...(n.mixed ? { mixed: true } : {}) }]; }));
  return { today, ps, hist, products };
}
/** The fabrics in Déstockage on day D (from their first day). */
const inClearance = (s: ShopSettings, day: string) => clearanceIds((s.clearance || []).filter(e => e.since <= day));
/** What the Déstockage checks need of each real fabric (core/clearance.ts): its normal shown price, each colour's, its cost,
 * and its history (sales days marked; the days before its first day in Déstockage decide its crossed-out price). */
function clearanceProducts(ps: readonly Real[], s: ShopSettings, day: string, hist?: Map<string, PriceDay[]>, b: BakedPrices | null = null): Map<string, ClearanceProduct> {
  const mk = markupOf(s), skip = new Set(s.xmasPrice ? xmasSkips(ps, s.xmasPrice, confirmedCosts(s)) : []);
  return new Map(ps.map(p => {
    // its normal price is the one the shop shows (fixer round 3: the deploy's for a baked fabric): a clearance price at or
    // above it would be a raise under a clearance label, even when a higher price waits for the next deploy
    // what it sells at that day when lower (the Christmas price): a Déstockage must be below it too (finisher review, 10 Dec 2026)
    const n = normalsNow(p, mk, b), normal = n.normal, selling = sellingMinor(normal, day, s.xmasPrice, mk, skip.has(p.id));
    return [p.id, { name: p.name, normal, costMinor: p.costMinor, colours: n.colours,
      ...(selling < normal ? { selling } : {}), ...(hist ? { hist: markSaleDays(hist.get(p.id) || [], p.id, s.sales) } : {}), ...(n.mixed ? { mixed: true } : {}) }];
  }));
}
const dstMemo = new Map<string, PublicClearance[]>();
/**
 * The Déstockage as the shop applies it on Paris day D (core/clearance.ts vetClearance): each fabric checked again from the
 * server's records (a cost confirmed since, a normal price changed), its crossed-out price only when the 30-day rule allows
 * it. Memoised in this isolate per day, settings and catalogue version. Fails closed: when it cannot be checked, no fabric
 * is in Déstockage (they keep their normal price).
 */
/** The day from which the Déstockage's check needs the price history: 30 days before its earliest first day. */
export const clearanceSince = (s: ShopSettings) => addDays((s.clearance || []).map(e => e.since).sort()[0] || parisDay(), -(GUARD_DAYS + 2));
/** The Déstockage vetted from rows already read (scripts/pull-real.ts bakes it into the pages with the same rule). */
export const vetClearanceRows = (s: ShopSettings, real: readonly Row[], hist: readonly HistRow[], day = parisDay()): PublicClearance[] =>
  s.clearance?.length ? vetClearance(s.clearance, day, clearanceProducts(realFromRows(real), s, day, historyFromRows(hist)), confirmedCosts(s)) : [];
export async function vettedClearance(db: D1, s: ShopSettings, key: string, day = parisDay(), env: Partial<Pick<Env, 'ASSETS'>> = {}): Promise<PublicClearance[]> {
  if (!s.clearance?.length) return [];
  // five minutes at most: a cost changed in a fabric's draft (not a settings save) is seen soon (finisher review, 10 Dec 2026)
  const k = `${day}|${Math.floor(Date.now() / 300_000)}|${key}|${JSON.stringify(s.clearance)}`;
  let v = dstMemo.get(k);
  if (!v) {
    try {
      const [ps, hist, b] = await Promise.all([realProducts(db), history(db, clearanceSince(s)), bakedPrices(env)]);
      v = vetClearance(s.clearance, day, clearanceProducts(ps, s, day, hist, b), confirmedCosts(s));
    } catch (e) { console.error('Déstockage not checked: none applied', String(e)); return []; }
    if (dstMemo.size > 50) dstMemo.clear();
    dstMemo.set(k, v);
  }
  return v;
}

const vetMemo = new Map<string, Sale[]>();
/**
 * The settings as the shop applies them (core/pricing.ts vetSales): each running sale checked again as on its first day, so
 * a sale saved ahead whose 30 days were broken meanwhile, or put right after another, never shows a crossed-out price; its
 * fabrics keep their normal price. Only the running sales are touched; the owner's record is unchanged. Memoised in this
 * isolate per Paris day, settings and catalogue version. Fails closed: when it cannot be checked, no sale is applied.
 */
export async function vettedShop(db: D1, s: ShopSettings, key: string, day = parisDay(), env: Partial<Pick<Env, 'ASSETS'>> = {}): Promise<ShopSettings> {
  if (!runningSales(s.sales, day).length) return s;
  const k = `${day}|${key}`;
  let sales = vetMemo.get(k);
  if (!sales) {
    // the history a running sale's check needs: the 30 days before its first day (a sale lasts at most 30 days)
    const since = addDays(runningSales(s.sales, day).map(x => x.from).sort()[0], -(GUARD_DAYS + 2));
    // a fabric in Déstockage takes no sale (core/clearance.ts): it keeps its clearance price
    try { const ctx = await saleContext(db, s, day, since, await bakedPrices(env)); sales = vetSales(s.sales, day, ctx.products, periods(day), inClearance(s, day)); }
    catch (e) { console.error('sales not checked: none applied', String(e)); return { ...s, sales: (s.sales || []).filter(x => !runningSales([x], day).length) }; }
    if (vetMemo.size > 50) vetMemo.clear();
    vetMemo.set(k, sales);
  }
  const running = new Set(runningSales(s.sales, day).map(x => x.id));
  return { ...s, sales: [...(s.sales || []).filter(x => !running.has(x.id)), ...sales] };
}

/** The sales of a new settings document checked against the stored ones: every problem in plain words (empty: allowed). */
export async function salesProblems(db: D1, env: Pick<Env, 'PAYMENT_LIVE'> & Partial<Pick<Env, 'ASSETS'>>, next: ShopSettings, stored: ShopSettings, day = parisDay()): Promise<string[]> {
  const before = new Map((stored.sales || []).map(x => [x.id, x])), after = next.sales || [];
  const touched = after.filter(x => JSON.stringify(before.get(x.id)) !== JSON.stringify(x));
  const removed = [...before.values()].filter(x => !after.some(y => y.id === x.id));
  const pricingChanged = markupOf(next) !== markupOf(stored), planChanged = JSON.stringify(next.planned) !== JSON.stringify(stored.planned);
  const dstChanged = JSON.stringify(next.clearance || []) !== JSON.stringify(stored.clearance || []);
  if (!touched.length && !removed.length && !(pricingChanged && after.length) && !planChanged && !dstChanged) return [];
  const b = await bakedPrices(env), ctx = await saleContext(db, next, day, undefined, b), out: string[] = [];
  // the Déstockage (core/clearance.ts): below the normal price, never under cost, the owner's tick without a confirmed cost,
  // and no fabric in another sale running or to come
  if (dstChanged) out.push(...clearanceProblems(next.clearance, stored.clearance, { today: ctx.today, products: clearanceProducts(ctx.ps, next, ctx.today, undefined, b), checked: confirmedCosts(next), sales: after }));
  if (pricingChanged && next.clearance?.length) out.push('A fabric is in Déstockage: the markup cannot change while it is there (its normal price would change under its clearance price).');
  if (planChanged) out.push(...plannedProblems(next.planned, stored.planned, { today: ctx.today, sales: after, products: ctx.products, periods: periods(ctx.today) }));
  for (const r of removed) { const p = removalProblem(r, ctx.today); if (p) out.push(p); }
  if (pricingChanged && runningSales(after, ctx.today).length) out.push('A sale is running: the markup cannot change until it ends (its crossed-out price would no longer be the real earlier price).');
  for (const x of touched) out.push(...saleProblems(x, { today: ctx.today, paymentLive: paymentLive(env), products: ctx.products, others: after.filter(o => o.id !== x.id), before: before.get(x.id), periods: periods(ctx.today), checked: confirmedCosts(next), clearance: clearanceIds(next.clearance) }));
  return out;
}

/** GET /api/admin/pricing: the owner's view of the rule. */
export async function pricing(req: Request, env: Env): Promise<Response> {
  const db = env.DB;
  if (!db) return json({ error: 'storage unavailable' }, 503);
  if (!sameOrigin(req)) return json({ error: 'forbidden' }, 403);
  if (!(await ownerAuthorized(req, env))) return json({ error: 'unauthorized' }, 401);
  if (req.method !== 'GET') return json({ error: 'method not allowed' }, 405);
  await recordPrices(db, env, undefined, parisDay(), true, 'owner view').catch(() => 0);
  const { settings } = await readShop(db);
  // the prices the shop charges now (fixer round 3): the deploy's for a baked fabric; a price or markup the owner changed since
  // is shown apart (`next`), labelled as waiting for the next update of the site, never as the shop's price
  const b = await bakedPrices(env);
  const { today, ps, hist, products } = await saleContext(db, settings, undefined, undefined, b), mk = markupOf(settings), pct = salePctOf(settings), checked = confirmedCosts(settings);
  const xskip = new Set(settings.xmasPrice ? xmasSkips(ps, settings.xmasPrice, checked) : []);
  // the running sales as the shop applies them: the fabrics it holds back are named on the panel
  const vetted = vetSales(settings.sales, today, products, periods(today), inClearance(settings, today)), held = Object.fromEntries(runningSales(settings.sales, today).map(s => [s.id, s.ids.filter(id => !vetted.find(v => v.id === s.id)?.ids.includes(id))]).filter(([, ids]) => ids.length));
  const plan = settings.planned ? plannedState(settings.planned, { day: today, paymentLive: paymentLive(env), products, checked, sales: settings.sales || [], periods: periods(today), clearance: inClearance(settings, today) }) : null;
  // the Déstockage as the shop applies it today, and the owner's record of changes (D1 clearance_log)
  const dst = vetClearance(settings.clearance, today, clearanceProducts(ps, settings, today, hist, b), checked);
  const dstLog = await clearanceLog(db).catch(() => []);
  // what each fabric is charged today: the shop's own products and offers, by the rule of the checkout (worker/delivery.ts)
  const { shopCatalogue } = await import('./live-catalogue.ts'), { xmasOffers } = await import('./shop.ts');
  const shopNow = new Map(((await shopCatalogue(env, new URL(req.url).origin).catch(() => null))?.products || []).filter(p => p.real).map(p => [p.id, p]));
  const offers = [...clearanceAsOffers(dst), ...salesAsOffers(vetted), ...await xmasOffers(env, settings).catch(() => [])];
  const charged = (id: string, normal: number) => {
    const sp = shopNow.get(id), e = sp && effective(sp, offers, today);
    if (!e || e.priceMinor >= normal) return { today: e ? e.priceMinor : normal };
    return { today: e.priceMinor, todayKind: e.clearance && !e.clearance.colours ? 'clearance' as const : e.offer ? 'sale' as const : 'xmas' as const };
  };
  return json({
    today, markupPct: mk, ...(b && b.markup !== null && b.markup !== mk ? { shopMarkupPct: b.markup } : {}), salePct: pct, paymentLive: paymentLive(env), periods: periods(today), sales: settings.sales || [], xmasPrice: settings.xmasPrice ?? null,
    costChecked: checked, held, planned: settings.planned ?? null, clearance: settings.clearance || [], clearanceMenu: settings.clearanceMenu ?? null, clearanceLive: dst, clearanceLog: dstLog, plannedState: plan ? (plan.state === 'start' ? { state: 'start' } : plan) : null,
    products: ps.map(p => {
      const n = normalsNow(p, mk, b), normal = n.normal, h = hist.get(p.id) || [], skip = xskip.has(p.id), published = normalMinor(p.entered, mk);
      // what the shop receives in a sale now: the entered price its shown price was made from (the bake's markup)
      const entered = n.baked && b?.markup != null ? Math.round((normal * 100) / (100 + b.markup)) : p.entered;
      const waits = n.baked && (published !== normal || entered !== p.entered || (p.colours || []).some(c => n.colours.find(x => x.id === c.id)?.normal !== normalMinor(c.entered, mk)));
      return { id: p.id, ref: p.ref, name: p.name, entered, normal, colours: (p.colours || []).flatMap(c => { const x = n.colours.find(y => y.id === c.id) || (n.baked ? null : { normal: normalMinor(c.entered, mk) }); return x ? [{ id: c.id, name: c.name || c.id.toUpperCase(), normal: x.normal }] : []; }),
        sale: saleMinor(normal, pct), costMinor: p.costMinor, firstSaleDay: firstSaleDay(h, normal, today), realDays: h.filter(x => x.real && !x.promo && x.minor === normal).length, ...charged(p.id, normal),
        ...(waits ? { next: { entered: p.entered, normal: published } } : {}),
        ...(settings.xmasPrice ? { xmas: skip ? normal : xmasMinor(normal, mk, settings.xmasPrice.pct), ...(skip ? { xmasSkip: true } : {}) } : {}) };
    }),
  });
}

// ---------- the Déstockage's record (Owner's order of 10 Dec 2026: every change goes to the audit log) ----------
// Finisher review of 10 Dec 2026: the rows go in the same D1 batch (one transaction) as the settings they record, each one
// only if that write held, and each keeps the owner's no-cost tick (the shop's evidence under Code de commerce L442-5).
export const CLEARANCE_LOG_DDL = 'CREATE TABLE IF NOT EXISTS clearance_log (at TEXT NOT NULL, product_id TEXT NOT NULL, action TEXT NOT NULL, minor INTEGER, colours TEXT, by TEXT NOT NULL, detail TEXT)';
type LogRow = [id: string, action: string, minor: number | null, colours: string | null, detail: string | null];
/** Each fabric put in, changed or taken out of the Déstockage between two settings, as rows of its append-only record. */
export function clearanceLogRows(before: ShopSettings, after: ShopSettings): LogRow[] {
  const old = new Map((before.clearance || []).map(e => [e.id, e])), next = new Map((after.clearance || []).map(e => [e.id, e])), rows: LogRow[] = [];
  const row = (id: string, action: string, e: NonNullable<ShopSettings['clearance']>[number]): LogRow => [id, action, e.minor, e.colours ? e.colours.join(',') : null, e.noCost ? JSON.stringify({ noCost: e.noCost, since: e.since }) : JSON.stringify({ since: e.since })];
  for (const [id, e] of next) { const o = old.get(id); if (!o) rows.push(row(id, 'in', e)); else if (JSON.stringify(o) !== JSON.stringify(e)) rows.push(row(id, 'changed', e)); }
  for (const [id, o] of old) if (!next.has(id)) rows.push(row(id, 'out', o));
  if (after.clearanceMenu !== before.clearanceMenu) rows.push(['', `menu:${after.clearanceMenu || 'auto'}`, null, null, null]);
  return rows;
}
/** The record's rows as statements for the settings' own batch: each is written only if the settings now carry `at`. */
export const clearanceLogStatements = (db: D1, before: ShopSettings, after: ShopSettings, at: string, by = 'owner') => {
  const q = db.prepare('INSERT INTO clearance_log (at, product_id, action, minor, colours, by, detail) SELECT ?, ?, ?, ?, ?, ?, ? WHERE EXISTS (SELECT 1 FROM shop_settings WHERE id = 1 AND updated = ?)');
  return clearanceLogRows(before, after).map(r => q.bind(at, r[0], r[1], r[2], r[3], by, r[4], at));
};
/** The last changes of the Déstockage, newest first (the owner's pricing view), with the owner's no-cost tick when given. */
export async function clearanceLog(db: D1, limit = 60): Promise<{ at: string; id: string; action: string; minor: number | null; colours: string | null; by: string; noCost?: { day: string; minor: number } }[]> {
  await db.exec(CLEARANCE_LOG_DDL);
  return (await all<{ at: string; product_id: string; action: string; minor: number | null; colours: string | null; by: string; detail: string | null }>(db, 'SELECT at, product_id, action, minor, colours, by, detail FROM clearance_log ORDER BY at DESC, rowid DESC LIMIT ?', limit))
    .map(r => { let d: { noCost?: { day: string; minor: number } } = {}; try { d = r.detail ? JSON.parse(r.detail) : {}; } catch { /* an odd row */ }
      return { at: r.at, id: r.product_id, action: r.action, minor: r.minor, colours: r.colours, by: r.by, ...(d.noCost ? { noCost: d.noCost } : {}) }; });
}
export type { Sale };
