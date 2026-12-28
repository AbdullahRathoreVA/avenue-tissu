// The owner's shop switches (shared contract, PLAN_REBUILD "new settings"): one D1 row, baked into every build by
// scripts/pull-real.ts, read live by the shop through GET /api/shop-state. Pure and dependency-free, so the Worker,
// the bake, the build and the browser all validate the same way. Only public, non-personal values live here.
import { EVENT_IDS, eventOn, eventsOf, isEventId, salesPeriods, type EventId, type HijriDays, type SeasonOptions, type ShopEvent } from '../config/events.ts';
import { maxMetresOf } from './cut.ts';
import { familyLead, leadFirst, familyNamesError, familyOrderError, parseFamilyNames, parseFamilyOrder, type FamilyNames, type FamilyOrder } from './fabric-family.ts';
import { costCheckedError, markupPctOk, parseCostChecked, parsePlanned, parseSales, plannedShapeError, publicSale, salePctOk, salesShapeError, soldesRunning, type CostChecked, type PlannedSale, type Sale } from './pricing.ts';
import { parseXmas, xmasShapeError, type XmasPrice } from './xmas.ts';
import { clearanceMenuOf, clearanceShapeError, parseClearance, parsePublicClearance, type ClearanceEntry, type PublicClearance } from './clearance.ts';

export const SEASONS = ['auto', ...EVENT_IDS, 'none'] as const;
export type Season = 'auto' | 'none' | EventId;
export type ProductFlags = { star?: true; panel?: true };
export interface ShopSettings {
  /** Sample (demo) fabrics on the shop: off removes them from every page, the sitemap, search and the advisor. */
  samplesOnShop: boolean;
  /** Seconds each model stays on the home model panel (5 to 30). Kept for pages built before 3 Dec 2026: see panelSeconds. */
  heroSeconds: number;
  /** The owner's rule of 3 Dec 2026: the home model panel changes every N seconds, 3 to 12, 3 when nothing is set
   * (PANEL_SECONDS_DEFAULT). Additive: absent until the owner saves it, so older readers see what they always saw. */
  panelSeconds?: number;
  /** Seasonal shop: 'auto' follows the calendar (config/events.ts), 'none' turns seasonal dressing off. */
  season: Season;
  /** Per storefront product id: star (shown in the shop's main places) and panel (on the home model panel). */
  flags: Record<string, ProductFlags>;
  /** The longest cut of one fabric, in whole metres from 1 to 30 (Owner's rule, 4 Dec 2026): absent means 30 m. Additive. */
  maxMetres?: number;
  /** Contract C6: the last day to order for the current season (YYYY-MM-DD), a real date the owners give. Absent: the shop shows no date and no countdown. */
  orderBy?: string;
  /** The owner's public name of each fabric family, per language (owner's resolution of 4 Dec 2026). Absent: the defaults
   * of core/fabric-family.ts. A family without a public name never shows on the shop. Additive. */
  families?: FamilyNames;
  /** Which fabric families lead the shop (menu, listings, home) in each part of the year (core/fabric-family.ts; absent:
   * velours in winter and at Christmas). Release of 10 Dec 2026; reaches the shop live through ShopState.lead. */
  familyOrder?: FamilyOrder;
  /** The owner's pricing rule (core/pricing.ts): the shop's normal price is the entered price + markupPct % (absent: 25),
   * every sale is −salePct % (absent: 20). Additive. */
  markupPct?: number;
  salePct?: number;
  /** The sales the owner set (core/pricing.ts Sale), each checked by the server against the price history. Additive. */
  sales?: Sale[];
  /** The season engine (config/events.ts): seasons the owner switched off, his corrections of the Ramadan and Eid days
   * per year, and his own dates for a season. Additive; the shop applies them at the next update of the site. */
  seasonOff?: EventId[];
  hijri?: Record<string, Partial<HijriDays>>;
  seasonDates?: Partial<Record<EventId, { from: string; to: string }>>;
  /** The season look (owner, 4 Dec 2026): seasons whose logo ornament (Santa's hat…) or falling particles (snow…) the
   * owner switched off on the Seasons page. Additive; absent means on. */
  ornamentOff?: EventId[];
  particlesOff?: EventId[];
  /** The Christmas price (core/xmas.ts): every real fabric at its entered price − pct % from `from` to `to` (Paris days),
   * with no crossed-out price and no label; the normal price comes back by itself. Additive; absent: none. */
  xmasPrice?: XmasPrice;
  /** The one « Confirmé par la facture » record (core/pricing.ts CostChecked): the fabrics whose cost per metre the owner
   * confirmed from the supplier invoice, with the day. It serves the Christmas price and every sale. Private. Additive. */
  costChecked?: CostChecked;
  /** The planned sale (core/pricing.ts PlannedSale): the server starts it by itself on its first lawful day. Private until
   * then: nothing public announces it. Additive. */
  planned?: PlannedSale;
  /** The Déstockage (core/clearance.ts, Owner's order of 10 Dec 2026): the fabrics the owner put there, each with the price
   * shoppers pay, its colours and its first day, checked by the server. Private record (the owner's tick); the shop gets
   * the vetted prices only. Additive; absent: nothing in it. */
  clearance?: ClearanceEntry[];
  /** Its menu entry: absent = automatic (only while a fabric is in it), 'always' or 'never'. Additive. */
  clearanceMenu?: 'always' | 'never';
}
const HIJRI_KEYS = ['ramadan', 'eidfitr', 'eidadha'] as const;
/** The owner's season settings from anything: only well-formed values kept (undefined when nothing is left). */
const seasonOffOf = (v: unknown): EventId[] | undefined => { const x = Array.isArray(v) ? [...new Set(v.filter(isEventId))] : []; return x.length ? x : undefined; };
function hijriOfRaw(v: unknown): Record<string, Partial<HijriDays>> | undefined {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return undefined;
  const out: Record<string, Partial<HijriDays>> = {};
  for (const [y, d] of Object.entries(v as Record<string, unknown>).slice(0, 10)) {
    if (!/^20\d\d$/.test(y) || !d || typeof d !== 'object') continue;
    const k: Partial<HijriDays> = {};
    for (const n of HIJRI_KEYS) { const x = orderByOf((d as Record<string, unknown>)[n]); if (x && x.startsWith(y)) k[n] = x; }
    if (Object.keys(k).length) out[y] = k;
  }
  return Object.keys(out).length ? out : undefined;
}
function seasonDatesOf(v: unknown): ShopSettings['seasonDates'] {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return undefined;
  const out: NonNullable<ShopSettings['seasonDates']> = {};
  for (const [id, d] of Object.entries(v as Record<string, unknown>)) {
    if (!isEventId(id) || !d || typeof d !== 'object') continue;
    const f = orderByOf((d as Record<string, unknown>).from), t = orderByOf((d as Record<string, unknown>).to);
    if (f && t && f <= t && Date.parse(t) - Date.parse(f) <= 120 * 864e5) out[id] = { from: f, to: t };
  }
  return Object.keys(out).length ? out : undefined;
}
/** The legal « soldes » periods around a day (the year before, that year and the next). */
export const periodsAround = (day: string) => { const y = Number(day.slice(0, 4)); return [...salesPeriods(y - 1), ...salesPeriods(y), ...salesPeriods(y + 1)]; };
/** The options of the season engine from the owner's settings (or the public state), plus whether a real sale runs (Black
 * Friday) and whether a real « soldes » operation runs (the « soldes » seasons: core/pricing.ts soldesRunning). */
export const seasonOpts = (s: Pick<ShopSettings, 'seasonOff' | 'hijri' | 'seasonDates'> & { sales?: Sale[] } | null | undefined, day?: string): SeasonOptions => ({
  ...(s?.seasonOff ? { off: s.seasonOff } : {}), ...(s?.hijri ? { hijri: s.hijri } : {}), ...(s?.seasonDates ? { dates: s.seasonDates } : {}),
  offers: !!day && (s?.sales || []).some(x => x.from <= day && day <= x.to),
  soldes: !!day && soldesRunning(s?.sales, day, periodsAround(day)),
});
/** The season the shop may show: a forced « soldes » season only while a real « soldes » operation runs, else the calendar
 * (a season forced during one never outlives it; legal check of 4 Dec 2026). No day (the build): never a « soldes » season. */
export const lawfulSeason = (season: Season, sales: readonly Sale[] | undefined, day?: string): Season =>
  (season === 'sales' || season === 'summersales') && !(day && soldesRunning(sales, day, periodsAround(day))) ? 'auto' : season;
/** The owner may force a season, except the « soldes » ones: only while a real « soldes » operation runs (a « soldes » sale
 * inside the legal period, confirmed under Code de commerce L310-3; a plain promotion is never « soldes »). */
export function forcedSeasonProblem(season: string, today: string, sales?: readonly Sale[]): string | null {
  if (season !== 'sales' && season !== 'summersales') return null;
  const [w, su] = salesPeriods(Number(today.slice(0, 4))), p = season === 'sales' ? w : su;
  if (!(today >= p.from && today <= p.to)) return 'The « soldes » seasons can be chosen only during the legal sales periods (6 January to 2 February and 23 June to 20 July 2027).';
  return soldesRunning(sales, today, periodsAround(today)) ? null : 'The « soldes » seasons can be chosen only while a « soldes » sale runs (named « soldes », inside the legal period, with the L310-3 confirmation): a plain promotion is not « soldes ».';
}
/** A real calendar day written YYYY-MM-DD, else nothing. */
export const orderByOf = (v: unknown): string | undefined => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v + 'T00:00:00Z')) && new Date(v + 'T00:00:00Z').toISOString().slice(0, 10) === v ? v : undefined;
/** The model panel's timing: what the shop uses when the owner set nothing, and the range the admin offers. */
export const PANEL_SECONDS_DEFAULT = 3, PANEL_SECONDS_MIN = 3, PANEL_SECONDS_MAX = 12;
/** A whole number of seconds from 3 to 12, else nothing. */
export const panelSecondsOf = (v: unknown): number | undefined => typeof v === 'number' && Number.isInteger(v) && v >= PANEL_SECONDS_MIN && v <= PANEL_SECONDS_MAX ? v : undefined;
/** Seconds between two models on the home panel: the owner's 3 to 12 when saved, else 3. Never the older heroSeconds. */
export const panelSeconds = (s: { panelSeconds?: number } | null | undefined): number => panelSecondsOf(s?.panelSeconds) ?? PANEL_SECONDS_DEFAULT;
export const DEFAULT_SHOP_SETTINGS: ShopSettings = { samplesOnShop: true, heroSeconds: 12, season: 'auto', flags: {} };
/** D1 table (one row, id = 1). CREATE ... IF NOT EXISTS, so every writer can run it first. */
export const SHOP_SETTINGS_DDL = 'CREATE TABLE IF NOT EXISTS shop_settings (id INTEGER PRIMARY KEY CHECK (id = 1), json TEXT NOT NULL, updated TEXT NOT NULL)';
/** The largest request body (bytes) the owner API accepts for the settings document. */
export const SHOP_SETTINGS_MAX = 32 * 1024;
/** The most flagged products a settings document may hold (far more than the shop sells). */
export const MAX_FLAGS = 600;
const ID = /^[a-z0-9][a-z0-9-]{0,63}$/;

/** Settings from anything (stored JSON text, a request body, a baked file): unknown keys dropped, values clamped,
 * defaults for whatever is missing or wrong. Never throws. */
export function parseShopSettings(raw: unknown): ShopSettings {
  let v: unknown = raw;
  if (typeof v === 'string') { try { v = JSON.parse(v); } catch { v = null; } }
  const o = v && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, unknown> : {};
  const secs = typeof o.heroSeconds === 'number' && Number.isFinite(o.heroSeconds) ? Math.round(o.heroSeconds) : DEFAULT_SHOP_SETTINGS.heroSeconds;
  const flags: Record<string, ProductFlags> = {};
  if (o.flags && typeof o.flags === 'object' && !Array.isArray(o.flags)) {
    for (const [id, f] of Object.entries(o.flags as Record<string, unknown>).slice(0, 2000)) {
      if (!ID.test(id) || !f || typeof f !== 'object') continue;
      const x = f as Record<string, unknown>, keep: ProductFlags = {};
      if (x.star === true) keep.star = true;
      if (x.panel === true) keep.panel = true;
      if (keep.star || keep.panel) flags[id] = keep;
    }
  }
  return {
    samplesOnShop: typeof o.samplesOnShop === 'boolean' ? o.samplesOnShop : DEFAULT_SHOP_SETTINGS.samplesOnShop,
    heroSeconds: Math.min(30, Math.max(5, secs)),
    season: (SEASONS as readonly string[]).includes(o.season as string) ? o.season as Season : DEFAULT_SHOP_SETTINGS.season,
    flags,
    ...(orderByOf(o.orderBy) ? { orderBy: orderByOf(o.orderBy) } : {}),
    ...(panelSecondsOf(o.panelSeconds) ? { panelSeconds: panelSecondsOf(o.panelSeconds) } : {}),
    ...(maxMetresOf(o.maxMetres) ? { maxMetres: maxMetresOf(o.maxMetres) } : {}),
    ...(parseFamilyNames(o.families) ? { families: parseFamilyNames(o.families) } : {}),
    ...(parseFamilyOrder(o.familyOrder) ? { familyOrder: parseFamilyOrder(o.familyOrder) } : {}),
    ...(markupPctOk(o.markupPct) ? { markupPct: o.markupPct } : {}),
    ...(salePctOk(o.salePct) ? { salePct: o.salePct } : {}),
    ...(parseSales(o.sales) ? { sales: parseSales(o.sales) } : {}),
    ...(seasonOffOf(o.seasonOff) ? { seasonOff: seasonOffOf(o.seasonOff) } : {}),
    ...(hijriOfRaw(o.hijri) ? { hijri: hijriOfRaw(o.hijri) } : {}),
    ...(seasonDatesOf(o.seasonDates) ? { seasonDates: seasonDatesOf(o.seasonDates) } : {}),
    ...(seasonOffOf(o.ornamentOff) ? { ornamentOff: seasonOffOf(o.ornamentOff) } : {}),
    ...(seasonOffOf(o.particlesOff) ? { particlesOff: seasonOffOf(o.particlesOff) } : {}),
    ...(parseXmas(o.xmasPrice) ? { xmasPrice: parseXmas(o.xmasPrice) } : {}),
    ...(parseCostChecked(o.costChecked) ? { costChecked: parseCostChecked(o.costChecked) } : {}),
    ...(parsePlanned(o.planned) ? { planned: parsePlanned(o.planned) } : {}),
    ...(parseClearance(o.clearance) ? { clearance: parseClearance(o.clearance) } : {}),
    ...(clearanceMenuOf(o.clearanceMenu) ? { clearanceMenu: clearanceMenuOf(o.clearanceMenu) } : {}),
  };
}

/**
 * The strict check of the owner API (PUT /api/admin/shop-settings): the whole document, every key known, every value
 * of the right type and in range, product ids in the shop's id format. Nothing is clamped or guessed: the first problem
 * is named, so the admin can show it. `updated` (the version the admin last read) is allowed and returned apart.
 */
export function validateShopSettings(raw: unknown): { ok: true; value: ShopSettings; updated?: string } | { ok: false; error: string } {
  const no = (error: string) => ({ ok: false as const, error });
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return no('the settings must be an object');
  const o = raw as Record<string, unknown>;
  for (const k of Object.keys(o)) if (!['samplesOnShop', 'heroSeconds', 'season', 'flags', 'updated', 'orderBy', 'panelSeconds', 'maxMetres', 'families', 'familyOrder', 'markupPct', 'salePct', 'sales', 'seasonOff', 'hijri', 'seasonDates', 'ornamentOff', 'particlesOff', 'xmasPrice', 'costChecked', 'planned', 'clearance', 'clearanceMenu'].includes(k)) return no(`unknown setting: ${k.slice(0, 40)}`);
  if (typeof o.samplesOnShop !== 'boolean') return no('samplesOnShop must be true or false');
  if (typeof o.heroSeconds !== 'number' || !Number.isInteger(o.heroSeconds) || o.heroSeconds < 5 || o.heroSeconds > 30) return no('heroSeconds must be a whole number from 5 to 30');
  if (!(SEASONS as readonly string[]).includes(o.season as string)) return no(`season must be one of ${SEASONS.join(', ')}`);
  if (o.orderBy !== undefined && o.orderBy !== '' && !orderByOf(o.orderBy)) return no('orderBy must be a date written YYYY-MM-DD');
  if (o.panelSeconds !== undefined && !panelSecondsOf(o.panelSeconds)) return no(`panelSeconds must be a whole number from ${PANEL_SECONDS_MIN} to ${PANEL_SECONDS_MAX}`);
  if (o.maxMetres !== undefined && !maxMetresOf(o.maxMetres)) return no('maxMetres must be a whole number of metres from 1 to 30');
  if (o.families !== undefined) { const e = familyNamesError(o.families); if (e) return no(e); }
  if (o.familyOrder !== undefined) { const e = familyOrderError(o.familyOrder); if (e) return no(e); }
  if (o.markupPct !== undefined && !markupPctOk(o.markupPct)) return no('markupPct must be a whole number from 0 to 100');
  if (o.salePct !== undefined && !salePctOk(o.salePct)) return no('salePct must be a whole number from 1 to 50');
  if (o.sales !== undefined) { const e = salesShapeError(o.sales); if (e) return no(e); }
  if (o.xmasPrice !== undefined) { const e = xmasShapeError(o.xmasPrice); if (e) return no(e); }
  if (o.costChecked !== undefined) { const e = costCheckedError(o.costChecked); if (e) return no(e); }
  if (o.planned !== undefined) { const e = plannedShapeError(o.planned); if (e) return no(e); }
  if (o.clearance !== undefined) { const e = clearanceShapeError(o.clearance); if (e) return no(e); }
  if (o.clearanceMenu !== undefined && !clearanceMenuOf(o.clearanceMenu)) return no('clearanceMenu must be always or never (absent: automatic)');
  for (const k of ['seasonOff', 'ornamentOff', 'particlesOff'] as const) if (o[k] !== undefined && (!Array.isArray(o[k]) || !(o[k] as unknown[]).every(isEventId))) return no(`${k} must list seasons among ${EVENT_IDS.join(', ')}`);
  if (o.hijri !== undefined) {
    if (!o.hijri || typeof o.hijri !== 'object' || Array.isArray(o.hijri)) return no('hijri must be an object of years');
    for (const [y, d] of Object.entries(o.hijri as Record<string, unknown>)) {
      if (!/^20\d\d$/.test(y) || !d || typeof d !== 'object' || Array.isArray(d)) return no('hijri: each year holds ramadan, eidfitr and eidadha days');
      for (const [k, x] of Object.entries(d as Record<string, unknown>)) if (!(HIJRI_KEYS as readonly string[]).includes(k) || !orderByOf(x) || !String(x).startsWith(y)) return no(`hijri ${y}: ${k.slice(0, 20)} must be a day of ${y} written YYYY-MM-DD`);
    }
  }
  if (o.seasonDates !== undefined) {
    if (!o.seasonDates || typeof o.seasonDates !== 'object' || Array.isArray(o.seasonDates)) return no('seasonDates must be an object of seasons');
    for (const [id, d] of Object.entries(o.seasonDates as Record<string, unknown>)) {
      const x = d as Record<string, unknown> | null, f = orderByOf(x?.from), t = orderByOf(x?.to);
      if (!isEventId(id) || !f || !t || f > t || Date.parse(t) - Date.parse(f) > 120 * 864e5) return no(`seasonDates ${id.slice(0, 20)}: a first and a last day, YYYY-MM-DD, at most 120 days apart`);
    }
  }
  if (!o.flags || typeof o.flags !== 'object' || Array.isArray(o.flags)) return no('flags must be an object');
  const entries = Object.entries(o.flags as Record<string, unknown>);
  if (entries.length > MAX_FLAGS) return no(`at most ${MAX_FLAGS} flagged products`);
  for (const [id, f] of entries) {
    if (!ID.test(id)) return no(`not a product id: ${id.slice(0, 40)}`);
    if (!f || typeof f !== 'object' || Array.isArray(f)) return no(`flags of ${id} must be an object`);
    for (const [k, x] of Object.entries(f as Record<string, unknown>)) {
      if (k !== 'star' && k !== 'panel') return no(`unknown flag ${k.slice(0, 20)} on ${id}`);
      if (typeof x !== 'boolean') return no(`${k} of ${id} must be true or false`);
    }
  }
  if (o.updated !== undefined && (typeof o.updated !== 'string' || o.updated.length > 40)) return no('updated must be the text the admin last read');
  return { ok: true, value: parseShopSettings(o), ...(typeof o.updated === 'string' ? { updated: o.updated } : {}) };
}

/** The public view (GET /api/shop-state and the baked /data/shop-state.json): no personal data, product ids only.
 * `v` is the catalogue version (designs published); `u` is when the owner last saved these settings (server clock), so a
 * browser can tell whether the state it remembers is newer than the one baked into the page it is showing. */
export interface ShopState { v: number; samplesOnShop: boolean; heroSeconds: number; season: Season; star: string[]; panel: string[]; u?: string; orderBy?: string; panelSeconds?: number; maxMetres?: number; markupPct?: number; sales?: Sale[]; seasonOff?: EventId[]; hijri?: Record<string, Partial<HijriDays>>; seasonDates?: ShopSettings['seasonDates']; ornamentOff?: EventId[]; particlesOff?: EventId[]; /** the fabric families that lead the shop today (core/fabric-family.ts familyLead), in order */ lead?: string[]; /** the Christmas price (core/xmas.ts) until its last day, with the fabrics that keep their normal price (under cost; computed by the server) */ xmas?: XmasPrice & { skip?: string[] }; /** real payment is live (the Worker's PAYMENT_LIVE): only then may the timer count to the last order day */ pay?: true; /** card payment through Stripe is open ('test': a sandbox key, no money taken; config/legal.ts checkoutMode) */ checkout?: 'live' | 'test';
  /** the Déstockage as the shop applies it today (core/clearance.ts vetClearance: the server's or the bake's vetted list) and the owner's menu switch */ clearance?: PublicClearance[]; clearanceMenu?: 'always' | 'never' }
/** `day` (Paris): the sales running that day go with the state (the shop prices them at once); none without a day. */
/** `live` (research-4dec/CHRISTMAS_PRICE.md): false when no fabric really sells at the Christmas price today (no cost
 * checked); the browser then gets no Christmas price at all, so nothing can show, count down to or hint at it. */
/** `dst`: the Déstockage vetted for that day (core/clearance.ts vetClearance, by the server or the bake); without it the browser
 * gets no clearance price (the owner's record is never public). */
export function shopState(s: ShopSettings, v = 0, known?: (id: string) => boolean, u?: string, day?: string, skip?: readonly string[], live?: boolean, dst?: readonly PublicClearance[]): ShopState {
  const sales = day ? (s.sales || []).filter(x => x.from <= day && day <= x.to).map(publicSale) : [];
  const ids = (k: keyof ProductFlags) => Object.keys(s.flags).filter(id => s.flags[id][k] && (!known || known(id)));
  const season = lawfulSeason(s.season, s.sales, day), lead = day ? familyLead(day, s.familyOrder, seasonEvent(season, day, seasonOpts(s, day))) : [];
  return { v, samplesOnShop: s.samplesOnShop, heroSeconds: s.heroSeconds, season, star: ids('star'), panel: ids('panel'), ...(lead.length ? { lead } : {}), ...(u ? { u } : {}), ...(s.orderBy ? { orderBy: s.orderBy } : {}), ...(s.panelSeconds ? { panelSeconds: s.panelSeconds } : {}), ...(s.maxMetres ? { maxMetres: s.maxMetres } : {}), ...(s.markupPct !== undefined && s.markupPct !== 25 ? { markupPct: s.markupPct } : {}), ...(sales.length ? { sales } : {}) , ...(s.seasonOff ? { seasonOff: s.seasonOff } : {}), ...(s.hijri ? { hijri: s.hijri } : {}), ...(s.seasonDates ? { seasonDates: s.seasonDates } : {}), ...(s.ornamentOff ? { ornamentOff: s.ornamentOff } : {}), ...(s.particlesOff ? { particlesOff: s.particlesOff } : {}), ...(s.xmasPrice && live !== false && (!day || day <= s.xmasPrice.to) ? { xmas: { pct: s.xmasPrice.pct, from: s.xmasPrice.from, to: s.xmasPrice.to, ...(skip?.length ? { skip: [...skip] } : {}) } } : {}),
    ...(dst?.length ? { clearance: parsePublicClearance(dst.filter(e => !known || known(e.id))) || [] } : {}), ...(s.clearanceMenu ? { clearanceMenu: s.clearanceMenu } : {}) };
}
/** A state read back from the network or browser storage, checked like settings (anything odd falls back). */
export function parseShopState(raw: unknown): ShopState | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const o = raw as Record<string, unknown>;
  if (typeof o.samplesOnShop !== 'boolean') return null;
  const list = (x: unknown) => Array.isArray(x) ? [...new Set(x.filter((id): id is string => typeof id === 'string' && ID.test(id)))].slice(0, MAX_FLAGS) : [];
  const s = parseShopSettings({ samplesOnShop: o.samplesOnShop, heroSeconds: o.heroSeconds, season: o.season, orderBy: o.orderBy, panelSeconds: o.panelSeconds, maxMetres: o.maxMetres, markupPct: o.markupPct, sales: o.sales, seasonOff: o.seasonOff, hijri: o.hijri, seasonDates: o.seasonDates, ornamentOff: o.ornamentOff, particlesOff: o.particlesOff, xmasPrice: o.xmas && typeof o.xmas === 'object' ? { pct: (o.xmas as XmasPrice).pct, from: (o.xmas as XmasPrice).from, to: (o.xmas as XmasPrice).to } : undefined });
  const xs = o.xmas && typeof o.xmas === 'object' ? list((o.xmas as { skip?: unknown }).skip) : [];
  return { v: typeof o.v === 'number' && Number.isFinite(o.v) ? o.v : 0, samplesOnShop: s.samplesOnShop, heroSeconds: s.heroSeconds, season: s.season,
    star: list(o.star), panel: list(o.panel), ...(Array.isArray(o.lead) && o.lead.length ? { lead: [...new Set(o.lead.filter((k): k is string => typeof k === 'string' && /^[a-z0-9][a-z0-9-]{0,59}$/.test(k)))].slice(0, 20) } : {}), ...(typeof o.u === 'string' && o.u.length <= 40 ? { u: o.u } : {}), ...(s.orderBy ? { orderBy: s.orderBy } : {}), ...(s.panelSeconds ? { panelSeconds: s.panelSeconds } : {}), ...(s.maxMetres ? { maxMetres: s.maxMetres } : {}), ...(s.markupPct !== undefined ? { markupPct: s.markupPct } : {}), ...(s.sales ? { sales: s.sales } : {}),
    ...(s.seasonOff ? { seasonOff: s.seasonOff } : {}), ...(s.hijri ? { hijri: s.hijri } : {}), ...(s.seasonDates ? { seasonDates: s.seasonDates } : {}),
    ...(s.ornamentOff ? { ornamentOff: s.ornamentOff } : {}), ...(s.particlesOff ? { particlesOff: s.particlesOff } : {}), ...(o.pay === true ? { pay: true as const } : {}), ...(o.checkout === 'live' || o.checkout === 'test' ? { checkout: o.checkout as 'live' | 'test' } : {}),
    ...(s.xmasPrice ? { xmas: { ...s.xmasPrice, ...(xs.length ? { skip: xs } : {}) } } : {}),
    ...(parsePublicClearance(o.clearance) ? { clearance: parsePublicClearance(o.clearance) } : {}), ...(clearanceMenuOf(o.clearanceMenu) ? { clearanceMenu: clearanceMenuOf(o.clearanceMenu) } : {}) };
}
/** Two states that show the same shop (the version `v` and time `u` aside). */
export const sameShop = (a: ShopState, b: ShopState) => a.samplesOnShop === b.samplesOnShop && a.heroSeconds === b.heroSeconds && panelSeconds(a) === panelSeconds(b) && (a.maxMetres || 30) === (b.maxMetres || 30) && a.season === b.season
  && a.star.join(' ') === b.star.join(' ') && (a.lead || []).join(' ') === (b.lead || []).join(' ') && a.panel.join(' ') === b.panel.join(' ') && (a.markupPct ?? 25) === (b.markupPct ?? 25) && JSON.stringify(a.sales || []) === JSON.stringify(b.sales || [])
  && JSON.stringify([a.seasonOff, a.hijri, a.seasonDates, a.ornamentOff, a.particlesOff, a.xmas, a.clearance, a.clearanceMenu]) === JSON.stringify([b.seasonOff, b.hijri, b.seasonDates, b.ornamentOff, b.particlesOff, b.xmas, b.clearance, b.clearanceMenu]);

// ---------- the seasonal shop ----------
/** The seasonal moment the shop shows on a day: 'auto' follows the calendar (config/events.ts), a season the owner chose
 * wins whatever the date, 'none' shows none (no opening card, banner line, theme touches or seasonal advice). */
export function seasonEvent(season: Season, isoDay: string, o: SeasonOptions = {}): EventId | null {
  return season === 'none' ? null : season === 'auto' ? eventOn(isoDay, o)?.id || null : season;
}
/** The dates of a seasonal moment around a day: the one on that day, else the next one (a season the owner forced). */
export function eventFor(id: EventId, isoDay: string, o: SeasonOptions = {}): ShopEvent | undefined {
  const y = Number(isoDay.slice(0, 4));
  return [...eventsOf(y - 1, o), ...eventsOf(y, o), ...eventsOf(y + 1, o)].filter(e => e.id === id && e.to >= isoDay).sort((a, b) => a.from < b.from ? -1 : 1)[0];
}
/** The product seasons that suit a seasonal moment (fabrics list the seasons they suit: spring, summer, autumn, winter). */
export const EVENT_SEASONS: Record<EventId, string[]> = { christmas: ['winter'], blackfriday: ['autumn', 'winter'], sales: ['winter'], spring: ['spring'],
  newyear: ['winter'], valentine: ['winter', 'spring'], ramadan: ['winter', 'spring'], eidfitr: ['spring'], eidadha: ['spring', 'summer'], mothersday: ['spring', 'summer'],
  summer: ['summer'], summersales: ['summer'], rentree: ['autumn'], autumn: ['autumn'] };
export const suits = (p: { seasons?: string[] }, ev: EventId | null) => !!ev && (p.seasons || []).some(s => EVENT_SEASONS[ev].includes(s));
/** Seasonal ones first, the rest after, each group in its own order. */
export const seasonalFirst = <T extends { seasons?: string[] }>(xs: T[], ev: EventId | null) => ev ? [...xs.filter(x => suits(x, ev)), ...xs.filter(x => !suits(x, ev))] : [...xs];
/** Starred ones first, the rest after, each group in its own order (the shop's "Recommended" order). */
export const starFirst = <T extends { id: string }>(xs: T[], star: readonly string[]) => [...xs.filter(x => star.includes(x.id)), ...xs.filter(x => !star.includes(x.id))];

// ---------- the home page: model panel and "Our favourites" ----------
/** What the home page needs to know about a product to choose (shop order: real fabrics first, then the samples). */
export interface ShopItem { id: string; /** a colour item's fabric (its id is fabric~colour, views/site.ts homeItems) */ pid?: string; real?: boolean; sample?: boolean; seasons?: string[]; /** has an AI model image */ model?: boolean; /** its fabric family (core/fabric-family.ts) */ fam?: string }
type Choice = Pick<ShopState, 'samplesOnShop' | 'star' | 'panel'> & Partial<Pick<ShopState, 'lead'>>;
/** The in-season families first (ShopState.lead: velours in winter and at Christmas), then the season's own fabrics. */
const inSeason = <T extends ShopItem>(xs: T[], st: Choice, ev: EventId | null) => leadFirst(seasonalFirst(xs, ev), x => x.fam || '', st.lead || []);
const onShop = <T extends ShopItem>(xs: T[], st: Choice) => xs.filter(x => st.samplesOnShop || !x.sample);
/** The rotation opens on a worn idea (viewer re-test, 28 Dec 2026: a visitor looking for a winter dress met a plain velvet
 * roll first): the first fabric of the leading family that has a model picture comes to the front. The families keep their
 * order (velvet leads in winter: owner, 11 and 12 Dec 2026); a leading family with no model picture keeps its order too. */
const wornFirst = <T extends ShopItem>(xs: T[]): T[] => {
  const open = xs.find(x => x.model && (x.fam || '') === (xs[0]?.fam || ''));
  return open && xs[0] !== open ? [open, ...xs.filter(x => x !== open)] : xs;
};
/**
 * The model panel's rotation: the products the owner ticked "On the model panel"; else the starred ones that have a
 * model image; else every real fabric with a model image and every fabric of an in-season family even without one
 * (owner, 11 Dec 2026: velvet rotates there in winter), in-season families first, the leading one opening on a worn idea;
 * else the real fabrics with their photos; the samples only when the shop has no real fabric. Shop order inside each choice.
 */
export function panelList<T extends ShopItem>(items: T[], st: Choice, ev: EventId | null): T[] {
  const shown = onShop(items, st);
  const ticked = shown.filter(x => st.panel.includes(x.pid || x.id));
  if (ticked.length) return ticked;
  const starred = shown.filter(x => x.model && st.star.includes(x.pid || x.id));
  if (starred.length) return starred;
  const lead = st.lead || [], real = shown.filter(x => x.real), withModel = real.filter(x => x.model);
  if (withModel.length) return wornFirst(inSeason(real.filter(x => x.model || lead.includes(x.fam || '')), st, ev));
  if (real.length) return inSeason(real, st, ev);
  const samples = shown.filter(x => x.model);
  return inSeason(samples.length ? samples : shown, st, ev);
}
/**
 * "Our favourites", first row of the home page: every starred product (shop order); when fewer than `min` are starred,
 * the fabrics of the current season fill it, then the other real fabrics (the samples only when there is no real one),
 * so the row is never empty.
 */
export function favouriteList<T extends ShopItem>(items: T[], st: Choice, ev: EventId | null, min = 4): T[] {
  const shown = onShop(items, st), out = shown.filter(x => st.star.includes(x.pid || x.id));
  if (out.length >= min) return out;
  const pool = shown.filter(x => !out.includes(x)), real = pool.filter(x => x.real);
  for (const x of inSeason(real.length ? real : pool, st, ev)) { if (out.length >= min) break; out.push(x); }
  return out;
}
