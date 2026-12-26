// The owner's pricing rule (4 Dec 2026 ~09:00 PKT, standing, for every product and every sale), built the legal way
// (research-4dec/OFFERS_AND_LAW.md; Code de la consommation L112-1-1, L121-2, L442-5):
// - the price staff enter in the admin is the price the shop receives in a sale, and stays as entered;
// - the shop's normal selling price is that price + 25 % (an admin setting), rounded to the cent: 3,00 € → 3,75 €/m;
// - every sale is −20 % (an admin setting) of the normal price, so its price is the entered price again (cent rounding of
//   +25 % then −20 % always gives the entered price back; +20 % then −20 % would pay 4 % less);
// - a crossed-out price is shown only when the normal price was the real selling price for the full 30 days before the
//   sale starts, with no other promotion between: a history of real selling prices decides (days in demonstration mode,
//   without real payment, never count), and the admin shows each product's first allowed sale day;
// - a sale price is never under the fabric's cost (L442-5); « soldes » only inside the legal periods (config/events.ts).
// Pure and dependency-free (the Worker, the build, the browser and the tests share it). Days are Paris calendar days.

export const MARKUP_DEFAULT = 25, SALE_DEFAULT = 20;
/** The longest a sale may run, in days (the admin's rule: longer would make the old price meaningless). */
export const SALE_MAX_DAYS = 30;
/** Days of real selling at the normal price a crossed-out price needs before the sale's first day (L112-1-1). */
export const GUARD_DAYS = 30;

export type PricingSettings = { markupPct?: number; salePct?: number };
export const markupOf = (s?: PricingSettings | null) => s?.markupPct ?? MARKUP_DEFAULT;
export const salePctOf = (s?: PricingSettings | null) => s?.salePct ?? SALE_DEFAULT;
export const markupPctOk = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= 100;
export const salePctOk = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 1 && v <= 50;

/** The normal selling price from the entered price (integer cents, rounded to the cent). */
export const normalMinor = (entered: number, markupPct = MARKUP_DEFAULT) => Math.round((entered * (100 + markupPct)) / 100);
/** The sale price from the normal price (integer cents, rounded to the cent). */
export const saleMinor = (normal: number, pct = SALE_DEFAULT) => Math.round((normal * (100 - pct)) / 100);

/** Today's calendar day in Paris (YYYY-MM-DD): every "which day is it" of prices and offers. */
export const parisDay = (d: Date = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
export const addDays = (day: string, n: number) => new Date(Date.parse(day + 'T12:00:00Z') + n * 86_400_000).toISOString().slice(0, 10);
export const daysBetween = (a: string, b: string) => Math.round((Date.parse(b + 'T12:00:00Z') - Date.parse(a + 'T12:00:00Z')) / 86_400_000);
/** The instant a Paris day ends (23:59:59.999 Paris), as UTC ISO: one end for every visitor. */
export function parisDayEnd(day: string): string {
  const next = Date.parse(addDays(day, 1) + 'T00:00:00Z');
  const name = new Intl.DateTimeFormat('en-US', { timeZone: 'Europe/Paris', timeZoneName: 'shortOffset' }).formatToParts(new Date(next)).find(p => p.type === 'timeZoneName')?.value || 'GMT+1';
  const m = /GMT([+-])(\d+)(?::(\d+))?/.exec(name), off = m ? (m[1] === '-' ? -1 : 1) * (Number(m[2]) * 60 + Number(m[3] || 0)) : 60;
  return new Date(next - off * 60_000 - 1).toISOString();
}

/** One day of a product's price history: the normal selling price that day, whether the shop took real payments, and
 * whether a promotion ran on it. */
export type PriceDay = { day: string; minor: number; real: boolean; promo: boolean };
const qualifies = (h: PriceDay | undefined, normal: number) => !!h && h.real && !h.promo && h.minor === normal;

/**
 * The first day a crossed-out sale of this product may start: the day after 30 days in a row of real selling at today's
 * normal price, with no promotion. The streak must reach yesterday (or today, when today is already recorded); a day
 * missing, in demonstration, at another price or in a promotion breaks it. null: no qualifying day yet (before real
 * payment, the first allowed day is 30 days after it starts).
 */
export function firstSaleDay(hist: readonly PriceDay[], normal: number, today: string): string | null {
  const by = new Map(hist.map(h => [h.day, h]));
  const t = by.get(today);
  if (t && !qualifies(t, normal)) return null;
  let start = '';
  for (let d = addDays(today, -1), n = 0; n < 400 && qualifies(by.get(d), normal); d = addDays(d, -1), n++) start = d;
  if (!start) return t ? addDays(today, GUARD_DAYS) : null;
  const first = addDays(start, GUARD_DAYS);
  return first > today ? first : today;
}

/** A sale the owner set: every listed product at −pct % of its normal price, from the first to the last day (Paris days,
 * both included). Its name is shown to visitors. */
export type Sale = { id: string; name: string; from: string; to: string; pct: number; ids: string[]; /** the day the owner confirmed the L310-3 condition of a « soldes » sale (never public) */ soldesOk?: string };
const SALE_ID = /^[a-z0-9][a-z0-9-]{0,39}$/, DAY = /^\d{4}-\d{2}-\d{2}$/, PID = /^[a-z0-9][a-z0-9-]{0,63}$/;
const realDay = (v: unknown): v is string => typeof v === 'string' && DAY.test(v) && new Date(v + 'T00:00:00Z').toISOString().slice(0, 10) === v;
/** The shape of the sales list (shop settings `sales`): the first problem, or null. Business rules: saleProblems. */
/** The most sales the settings hold (the planned sale prunes the ones ended more than GUARD_DAYS ago to make room). */
export const MAX_SALES = 20;
/** The first problem of one sale's shape (`ids`: the sale ids already seen), or null. */
function saleEntryError(s: unknown, ids: Set<string>): string | null {
  if (!s || typeof s !== 'object' || Array.isArray(s)) return 'each sale must be an object';
  const o = s as Record<string, unknown>;
  for (const k of Object.keys(o)) if (!['id', 'name', 'from', 'to', 'pct', 'ids', 'soldesOk'].includes(k)) return `unknown sale field: ${k.slice(0, 20)}`;
  if (typeof o.id !== 'string' || !SALE_ID.test(o.id) || ids.has(o.id)) return 'each sale needs its own id';
  if (typeof o.name !== 'string' || !o.name.trim() || o.name.length > 60) return 'a sale needs a name of at most 60 characters';
  if (!realDay(o.from) || !realDay(o.to) || o.to < o.from) return 'a sale needs a first and a last day (YYYY-MM-DD), the last not before the first';
  if (!salePctOk(o.pct)) return 'a sale’s percentage is a whole number from 1 to 50';
  if (!Array.isArray(o.ids) || !o.ids.length || o.ids.length > 300 || o.ids.some(x => typeof x !== 'string' || !PID.test(x))) return 'a sale lists the products it reduces';
  if (o.soldesOk !== undefined && !realDay(o.soldesOk)) return 'a sale’s soldesOk is a day written YYYY-MM-DD';
  return null;
}
export function salesShapeError(v: unknown): string | null {
  if (!Array.isArray(v)) return 'sales must be a list';
  if (v.length > MAX_SALES) return `at most ${MAX_SALES} sales`;
  const ids = new Set<string>();
  for (const s of v) { const e = saleEntryError(s, ids); if (e) return e; ids.add((s as Sale).id); }
  return null;
}
/** The stored sales, read entry by entry (legal check of 4 Dec 2026): one bad or extra entry never drops the others, so a
 * running sale can never vanish from the shop because another entry is wrong. A save still needs the whole list right. */
export const parseSales = (v: unknown): Sale[] | undefined => {
  if (!Array.isArray(v)) return undefined;
  const ids = new Set<string>(), out: Sale[] = [];
  for (const s of v) {
    if (saleEntryError(s, ids)) continue;
    const x = s as Sale;
    ids.add(x.id);
    out.push({ id: x.id, name: x.name.trim(), from: x.from, to: x.to, pct: x.pct, ids: [...new Set(x.ids)], ...(x.soldesOk ? { soldesOk: x.soldesOk } : {}) });
  }
  return out.length ? out : undefined;
};
/** The sales worth keeping on day D: every one that ended less than GUARD_DAYS days ago or has not ended (an older one no
 * longer bears on any crossed-out price: its days are older than the 30 days a reference price looks back). */
export const recentSales = (sales: readonly Sale[] | undefined, day: string) => (sales || []).filter(x => x.to >= addDays(day, -GUARD_DAYS));
/** A sale as visitors may know it (no private record). */
export const publicSale = (s: Sale): Sale => ({ id: s.id, name: s.name, from: s.from, to: s.to, pct: s.pct, ids: s.ids });

/** What the server knows about a product to check a sale: its name, normal price, cost and price history. */
export type SaleProduct = { name: string; normal: number; costMinor?: number | null; hist: readonly PriceDay[]; /** a colourway has its own price, other than the fabric's (its 30 days are not recorded: in no sale) */ mixed?: boolean };
/** The legal « soldes » periods (config/events.ts salesPeriods): a sale named « soldes » must sit inside one. */
export type Period = { from: string; to: string };

// ---------- the words of a sale's name (Code de commerce L310-3 II: « le mot : solde(s) ou ses dérivés »; L310-1) ----------
// look-alike letters (Cyrillic, Greek) folded to Latin, so « Sоldes » with a Cyrillic о is read as « soldes »
const FOLD: Record<string, string> = { 'а': 'a', 'е': 'e', 'о': 'o', 'р': 'p', 'с': 'c', 'у': 'y', 'х': 'x', 'ѕ': 's', 'і': 'i', 'ј': 'j', 'ӏ': 'l', 'ԁ': 'd', 'һ': 'h', 'ο': 'o', 'α': 'a', 'ε': 'e', 'ι': 'i', 'ν': 'v', 'τ': 't', 'κ': 'k', 'ρ': 'p', 'υ': 'u', 'ѵ': 'v', 'ɑ': 'a', 'ı': 'i', 'ł': 'l', 'ø': 'o', 'đ': 'd', 'ß': 'ss', '٪': '%' };
/** A name as the checks read it: compatibility forms (full-width letters), accents, Arabic vowel marks, invisible characters
 * and look-alike letters folded; Arabic-Indic digits as 0-9; lower case. */
export function nameKey(name: string): string {
  return name.normalize('NFKD').replace(/[\u0300-\u036f\u064b-\u065f\u0670\u00ad\u200b-\u200f\u2060\ufeff]/g, '').toLowerCase()
    .replace(/[\u0660-\u0669]/g, d => String(d.charCodeAt(0) - 0x660)).replace(/[\u06f0-\u06f9]/g, d => String(d.charCodeAt(0) - 0x6f0))
    .replace(/[^\x00-\x7f]/g, c => FOLD[c] ?? c).replace(/[’‘ʼ`´]/g, "'");
}
// stems found anywhere, even with letters spaced out (« S.O.L.D.E.S », « Prix soldés », « Winterschlussverkauf »)
const SOLDES_STEM = /sold|saldo|saldi|rebaja|schlussverkauf|ausverkauf|تخفيض|تنزيل/;
const SOLDES_WORDS = /(^|[^a-z])sales?([^a-z]|$)/;
const LIQUIDATION = /liquidat|liquidac|liquidaz|raumungsverkauf|تصفي/;
/** Whether a sale's name uses « soldes », a derivative or a translation (allowed only for a real « soldes » operation). */
export function isSoldesName(name: string): boolean {
  const k = nameKey(name), compact = k.replace(/[^a-z\u0600-\u06ff]/g, '');
  return SOLDES_STEM.test(compact) || SOLDES_WORDS.test(k) || /^sales?$|(winter|sommer|summer|season|fin|end)sales?/.test(compact);
}
/** Whether a name announces a liquidation (Code de commerce L310-1: a prior declaration to the mayor; this shop never makes one). */
export const isLiquidationName = (name: string) => LIQUIDATION.test(nameKey(name).replace(/[^a-z\u0600-\u06ff]/g, ''));
/**
 * The regulated words in shop text, read word by word (finisher review of 10 Dec 2026: one rule for the Déstockage names, the
 * build scan of every public file and the advisor's answers). Caught: « soldes » and its French derivatives (soldé, solder,
 * soldons, soldeur…), « liquidation » and its forms in five languages, Spanish « rebajas » and « saldos », Italian « saldi »
 * and « svendita », German « Ausverkauf » and its compounds (Totalausverkauf, Winterschlussverkauf, Räumungsverkauf), and the
 * Arabic « تخفيضات » / « تنزيلات » (the sales seasons) and « تصفية » of stock or goods (liquidation). Not caught: English
 * « sold » / « sale », German « Ausverkauft » (sold out), Arabic « التصفية » alone (the listing's filters), the VAT term
 * « autoliquidation » (reverse charge, in the demonstration ledger).
 * `soldes`: the words of a sales operation (allowed only while a real one runs); `liquidation`: never allowed.
 */
const REG_SOLDES = /(?:^|[^a-z\u0600-\u06ff])(sold(?:e|es|ee|ees|er|ons|ez|eurs?|euses?)|rebajas?|rebajad[ao]s?|saldos|saldi|svendit[ae]|[a-z]*(?:ausverkauf(?!t)|schlussverkauf)[a-z]*|[\u0600-\u06ff]*(?:تخفيضات|تنزيلات)[\u0600-\u06ff]*)(?![a-z\u0600-\u06ff])/;
const REG_LIQ = /(?:^|[^a-z\u0600-\u06ff])((?!autoliquid)[a-z]*liquida(?:t|c|z)[a-z]*|liquid(?:er|ons|ez)|[a-z]*r(?:a|ae)umungsverkauf[a-z]*|[\u0600-\u06ff]*تصفي[\u0600-\u06ff]*\s+[\u0600-\u06ff]*(?:مخزون|بضا[ئع]|سلع|كامل|شامل|نهائي)[\u0600-\u06ff]*)(?![a-z\u0600-\u06ff])/;
/** The first regulated word of a text and its kind, or null. */
export function regulatedWord(text: string): { word: string; kind: 'soldes' | 'liquidation' } | null {
  const k = nameKey(text), l = REG_LIQ.exec(k);
  if (l) return { word: l[1], kind: 'liquidation' };
  const s = REG_SOLDES.exec(k);
  return s ? { word: s[1], kind: 'soldes' } : null;
}
/**
 * Why a sale's name is refused whatever its days (empty name rules aside): a liquidation, an « up to » reduction, or a
 * percentage other than the sale's own (the card shows the name as typed, beside « −pct % »: legal check of 4 Dec 2026).
 */
export function nameProblem(name: string, pct: number): string | null {
  if (isLiquidationName(name)) return '« Liquidation » needs a prior declaration (Code de commerce L310-1): the shop never uses the word.';
  const k = nameKey(name);
  if (/jusqu'?\s*a(?![a-z])|up\s*to|bis\s*zu|hasta|fino\s*a(?![a-z])|حتى/.test(k)) return 'A sale’s name may not say « up to » (« jusqu’à »): every fabric in it gets the same percentage.';
  for (const m of k.matchAll(/(\d+(?:[.,]\d+)?)\s*%|%\s*(\d+(?:[.,]\d+)?)/g)) if (Number((m[1] || m[2]).replace(',', '.')) !== pct) return `A sale’s name may not give another percentage than its own (${pct} %).`;
  return null;
}
/** Whether the reduction really is at least the percentage shown (« −pct % »): the sale price is rounded to the cent, so a
 * percentage the rounding would overstate on this price is refused (legal check of 4 Dec 2026). 3,75 € at −20 %: 3,00 €, exact. */
export const pctHonest = (normal: number, pct: number) => (normal - saleMinor(normal, pct)) * 100 >= pct * normal;

/**
 * Every reason the server refuses a sale, in plain words for the admin (empty: allowed). `before` is the stored version
 * of the same sale (an edit), `others` the other sales kept.
 */
export function saleProblems(s: Sale, ctx: { today: string; paymentLive: boolean; products: ReadonlyMap<string, SaleProduct>; others: readonly Sale[]; before?: Sale; periods: readonly Period[]; checked?: CostChecked; /** the fabrics in Déstockage (core/clearance.ts) */ clearance?: readonly string[] }): string[] {
  const out: string[] = [];
  const started = ctx.before && ctx.before.from <= ctx.today;
  if (started) {
    const same = JSON.stringify(ctx.before) === JSON.stringify(s);
    if (!same) out.push(`« ${ctx.before!.name} » has started: a sale that has been public keeps its products, its percentage and its dates until its last day.`);
    return out;
  }
  if (!ctx.paymentLive) out.push('The shop does not take real payments yet. A crossed-out price needs 30 days of real selling at the normal price first, so the first sale can start 30 days after real payment begins.');
  if (s.from < ctx.today) out.push('A sale cannot start in the past.');
  if (daysBetween(s.from, s.to) + 1 > SALE_MAX_DAYS) out.push(`A sale lasts at most ${SALE_MAX_DAYS} days.`);
  const soldes = nameProblem(s.name, s.pct) || soldesProblem(s.name, s.from, s.to, s.soldesOk, ctx.periods);
  if (soldes) out.push(soldes);
  for (const id of s.ids) {
    const p = ctx.products.get(id);
    if (!p) { out.push(`${id}: not a real published fabric of the shop.`); continue; }
    if (p.mixed) out.push(`${p.name}: a colourway has its own price; only one price per fabric is recorded for the 30 days, so it can be in no sale.`);
    if (ctx.clearance?.includes(id)) out.push(`${p.name}: it is in Déstockage; a fabric in Déstockage is in no other sale (take it out of Déstockage first; its next crossed-out price then needs 30 days at the normal price).`);
    if (!pctHonest(p.normal, s.pct)) out.push(`${p.name}: at −${s.pct} % its price, rounded to the cent, would be reduced by less than ${s.pct} %; choose another percentage.`);
    const first = firstSaleDay(p.hist, p.normal, ctx.today);
    if (!first) out.push(`${p.name}: no first allowed sale day yet (it needs 30 days of real selling at ${(p.normal / 100).toFixed(2).replace('.', ',')} €, without a promotion).`);
    else if (s.from < first) out.push(`${p.name}: its first allowed sale day is ${first}; a crossed-out price before then would not be its real price of the last 30 days.`);
    const price = saleMinor(p.normal, s.pct);
    if (p.costMinor && price < p.costMinor) out.push(`${p.name}: the sale price ${(price / 100).toFixed(2).replace('.', ',')} € would be under its cost (resale at a loss is forbidden).`);
    else if (!costOk(id, p.costMinor, price, ctx.checked)) out.push(`${p.name}: its cost per metre is not confirmed from the supplier invoice (VAT and transport included); a fabric without a confirmed cost is in no sale (L442-5).`);
    // another sale of the fabric on these days, or less than 30 days before or after: the second one's crossed-out price would
    // not be the lowest price of its 30 days (legal check of 4 Dec 2026: two sales back to back)
    if (ctx.others.some(o => o.ids.includes(id) && near(o, s.from, s.to))) out.push(`${p.name}: already in another sale on some of these days, or less than ${GUARD_DAYS} days before or after one.`);
  }
  return out;
}
/** Whether a sale runs on some day from `from` to `to`, or ends or starts less than GUARD_DAYS days from them. */
const near = (o: { from: string; to: string }, from: string, to: string) => o.from <= addDays(to, GUARD_DAYS) && from <= addDays(o.to, GUARD_DAYS);
/** A sale that has started and not ended cannot be removed (it runs to its last day). */
export const removalProblem = (before: Sale, today: string) => before.from <= today && today <= before.to ? `« ${before.name} » is running: a sale that has been public ends on its last day (${before.to}).` : null;

/** The sales running on a Paris day. */
export const runningSales = (sales: readonly Sale[] | undefined, day: string) => (sales || []).filter(s => s.from <= day && day <= s.to);

// ---------- the confirmed cost (one tick for every sale and the Christmas price) ----------
/** The fabrics whose cost per metre the owner confirmed from the supplier invoice (VAT and transport to the shop included),
 * each with the Paris day he confirmed it: the record L442-5 asks for (research-4dec/CHRISTMAS_PRICE.md §2.1). Never public. */
/** Since the legal check of 4 Dec 2026 each tick records the cost it confirmed ({ day, costMinor }): a cost changed afterwards
 * is no longer confirmed until it is ticked again. A bare day (the first version's record) never counts: « à reconfirmer ». */
export type CostConfirm = { day: string; costMinor: number };
export type CostChecked = Record<string, string | CostConfirm>;
const CID = /^[a-z0-9][a-z0-9-]{0,63}$/;
const confirmOk = (c: unknown) => realDay(c) || (!!c && typeof c === 'object' && !Array.isArray(c) && Object.keys(c).every(k => k === 'day' || k === 'costMinor')
  && realDay((c as CostConfirm).day) && Number.isInteger((c as CostConfirm).costMinor) && (c as CostConfirm).costMinor > 0 && (c as CostConfirm).costMinor <= 2_000_000);
export function costCheckedError(v: unknown): string | null {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return 'costChecked must be an object { fabric id: { day, costMinor } }';
  const e = Object.entries(v as Record<string, unknown>);
  return e.length > 300 || e.some(([id, d]) => !CID.test(id) || !confirmOk(d)) ? 'costChecked holds fabric ids with the day their cost was confirmed (YYYY-MM-DD) and the cost confirmed' : null;
}
export const parseCostChecked = (v: unknown): CostChecked | undefined => v === undefined || costCheckedError(v) || !Object.keys(v as object).length ? undefined
  : Object.fromEntries(Object.entries(v as CostChecked).map(([id, c]) => [id, typeof c === 'string' ? c : { day: c.day, costMinor: c.costMinor }]));
/** Whether this record confirms this cost (the figure ticked is the figure entered now). */
export const costConfirmed = (c: string | CostConfirm | undefined, costMinor: number | null | undefined) =>
  !!c && typeof c === 'object' && typeof costMinor === 'number' && c.costMinor === costMinor;
/** The day a record was made (for the owner's table). */
export const confirmedDay = (c: string | CostConfirm | undefined) => !c ? '' : typeof c === 'string' ? c : c.day;
/** Whether a fabric may be sold at a price (L442-5): its cost is entered, confirmed from the invoice as that very figure, and
 * at most that price. */
export const costOk = (id: string, costMinor: number | null | undefined, price: number, checked: CostChecked | undefined) =>
  costConfirmed(checked?.[id], costMinor) && typeof costMinor === 'number' && Number.isFinite(costMinor) && costMinor > 0 && price >= costMinor;

// ---------- « soldes » (Code de commerce L310-3, read on Légifrance on 4 Dec 2026, version in force since 1 Nov 2019) ----------
/** The words of a regulated sale in the six languages: allowed only for a real « soldes » operation (L310-3 II, L310-5 4°). */
export const SOLDES_WORD = { test: isSoldesName };
/**
 * Why a sale named « soldes » is refused, or null: its days must lie inside one legal period (the minister's dates: winter
 * 2027 from Wednesday 6 January 08:00 to Tuesday 2 February), and since a sale of this shop starts at 00:00 Paris it may not
 * start on the period's first day (the period opens at 08:00); and the owner must confirm that these fabrics were offered for
 * sale and paid to the supplier at least one month before the period began (L310-3 I, last paragraph; L310-5 3°).
 */
export function soldesProblem(name: string, from: string, to: string, confirmed: string | undefined, periods: readonly Period[]): string | null {
  if (isLiquidationName(name)) return nameProblem(name, 0);
  if (!isSoldesName(name)) return null;
  const p = periods.find(x => from >= x.from && to <= x.to);
  if (!p) return '« Soldes » (sales) may only be used inside the legal sales periods (winter 2027: 6 January 08:00 to 2 February; summer: from the last Wednesday of June for four weeks).';
  if (from === p.from) return `« Soldes » start at 08:00 on ${p.from}: a sale of the shop starts at 00:00 Paris, so a « soldes » sale starts on ${addDays(p.from, 1)} at the earliest.`;
  if (!confirmed) return '« Soldes »: confirm that these fabrics were offered for sale and paid to the supplier at least one month before the period began (Code de commerce L310-3).';
  return null;
}

// ---------- the planned sale: saved now, started by the server on its first lawful day ----------
/** Why a listed fabric stayed out when the planned sale started: its cost is not confirmed at most the sale price, it had no
 * 30 days of real selling at the normal price, it is in another sale on those days, or it is no longer a published fabric. */
export type PlanOut = 'cost' | 'days' | 'other' | 'gone' | 'price' | 'clearance';
/** The owner's planned sale (owner, 4 Dec 2026, « January do the 2 and 3 »): −pct % on the listed fabrics for `days` days
 * from the first Paris day (not before `earliest`) on which at least one of them may lawfully be sold with a crossed-out
 * price. `started` is written once by the server, the day it puts the sale into `sales`. */
export type PlannedSale = { id: string; name: string; pct: number; days: number; ids: string[]; earliest?: string; latest?: string; soldesOk?: string;
  started?: { from: string; to: string; out: Record<string, PlanOut> } };
/** The default length of the planned sale, until Owner decides (owner, 4 Dec 2026). */
export const PLANNED_DAYS_DEFAULT = 14;
const OUTS = ['cost', 'days', 'other', 'gone', 'price', 'clearance'];
export function plannedShapeError(v: unknown): string | null {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return 'planned must be an object';
  const o = v as Record<string, unknown>;
  for (const k of Object.keys(o)) if (!['id', 'name', 'pct', 'days', 'ids', 'earliest', 'latest', 'soldesOk', 'started'].includes(k)) return `unknown planned field: ${k.slice(0, 20)}`;
  if (typeof o.id !== 'string' || !SALE_ID.test(o.id)) return 'the planned sale needs an id';
  if (typeof o.name !== 'string' || !o.name.trim() || o.name.length > 60) return 'the planned sale needs a name of at most 60 characters';
  if (!salePctOk(o.pct)) return 'the planned sale’s percentage is a whole number from 1 to 50';
  if (typeof o.days !== 'number' || !Number.isInteger(o.days) || o.days < 1 || o.days > SALE_MAX_DAYS) return `the planned sale lasts 1 to ${SALE_MAX_DAYS} days`;
  if (!Array.isArray(o.ids) || !o.ids.length || o.ids.length > 300 || o.ids.some(x => typeof x !== 'string' || !PID.test(x))) return 'the planned sale lists the fabrics it reduces';
  for (const k of ['earliest', 'latest', 'soldesOk'] as const) if (o[k] !== undefined && !realDay(o[k])) return `the planned sale’s ${k} is a day written YYYY-MM-DD`;
  if (o.earliest && o.latest && (o.latest as string) < (o.earliest as string)) return 'the planned sale’s latest last day is before its earliest first day';
  if (o.started !== undefined) {
    const s = o.started as Record<string, unknown> | null;
    if (!s || typeof s !== 'object' || !realDay(s.from) || !realDay(s.to) || (s.to as string) < (s.from as string) || !s.out || typeof s.out !== 'object' || Array.isArray(s.out)
      || Object.entries(s.out as object).some(([id, w]) => !PID.test(id) || !OUTS.includes(w as string))) return 'the planned sale’s start record is written by the server';
  }
  return null;
}
export const parsePlanned = (v: unknown): PlannedSale | undefined => {
  if (v === undefined || plannedShapeError(v)) return undefined;
  const o = v as PlannedSale;
  return { id: o.id, name: o.name.trim(), pct: o.pct, days: o.days, ids: [...new Set(o.ids)], ...(o.earliest ? { earliest: o.earliest } : {}), ...(o.latest ? { latest: o.latest } : {}),
    ...(o.soldesOk ? { soldesOk: o.soldesOk } : {}), ...(o.started ? { started: { from: o.started.from, to: o.started.to, out: { ...o.started.out } } } : {}) };
};

/** The server's checks of a planned sale the owner saves (empty: allowed). It may be saved while payment is not live: that
 * is its purpose. Once started, it is the record of a public sale and stays as it is. */
export function plannedProblems(next: PlannedSale | undefined, before: PlannedSale | undefined, ctx: { today: string; sales: readonly Sale[]; products: ReadonlyMap<string, unknown>; periods: readonly Period[] }): string[] {
  if (before?.started) {
    const s = ctx.sales.find(x => x.id === before.id), running = !!s && s.from <= ctx.today && ctx.today <= s.to;
    if (!next) return running ? [`« ${before.name} » is running: its record stays until its last day (${before.started.to}).`] : [];
    return JSON.stringify(next) === JSON.stringify(before) ? [] : [`« ${before.name} » has started: a sale that has been public keeps its fabrics, its percentage and its dates.`];
  }
  if (!next) return [];
  const out: string[] = [];
  if (next.started) out.push('Only the server starts the planned sale.');
  if (ctx.sales.some(x => x.id === next.id)) out.push('This planned sale has already started: reload the page.');
  if (next.latest && next.latest < ctx.today) out.push('The latest last day is in the past.');
  for (const id of next.ids) if (!ctx.products.has(id)) out.push(`${id}: not a real published fabric of the shop.`);
  const np = nameProblem(next.name, next.pct);
  if (np) out.push(np);
  else if (isSoldesName(next.name)) {
    const p = ctx.periods.find(x => next.earliest && next.latest && next.earliest >= x.from && next.latest <= x.to);
    const why = !next.earliest || !next.latest || !p ? '« Soldes » (sales) may only be used inside the legal sales periods: give an earliest first day and a latest last day inside one (winter 2027: 6 January 08:00 to 2 February).'
      : soldesProblem(next.name, next.earliest, next.latest, next.soldesOk, ctx.periods);
    if (why) out.push(why);
  }
  return out;
}

/** What the server knows on day D to start the planned sale. */
export type PlanCtx = { day: string; paymentLive: boolean; products: ReadonlyMap<string, SaleProduct>; checked?: CostChecked; sales: readonly Sale[]; periods: readonly Period[]; /** the fabrics in Déstockage on day D: left out, they keep their clearance price (core/clearance.ts) */ clearance?: readonly string[] };
export type PlanState =
  | { state: 'start'; sale: Sale; out: Record<string, PlanOut> }
  | { state: 'running' | 'ended'; from: string; to: string; out: Record<string, PlanOut> }
  | { state: 'payment' | 'cost' | 'days' | 'expired' | 'soldes' | 'full' }
  | { state: 'until'; day: string };
/** Why each listed fabric may not be in the sale on day D (absent: it may). */
function outOf(p: PlannedSale, c: PlanCtx, end: string): Record<string, PlanOut> {
  const out: Record<string, PlanOut> = {};
  for (const id of p.ids) {
    const f = c.products.get(id);
    if (!f) { out[id] = 'gone'; continue; }
    if (c.clearance?.includes(id)) { out[id] = 'clearance'; continue; }
    if (f.mixed || !pctHonest(f.normal, p.pct)) { out[id] = 'price'; continue; }
    if (!costOk(id, f.costMinor, saleMinor(f.normal, p.pct), c.checked)) { out[id] = 'cost'; continue; }
    const first = firstSaleDay(f.hist, f.normal, c.day);
    if (!first || first > c.day) { out[id] = 'days'; continue; }
    if (c.sales.some(o => o.ids.includes(id) && near(o, c.day, end))) out[id] = 'other';
  }
  return out;
}
/**
 * The planned sale on Paris day D: 'start' with the ordinary sale to write (from D to D + days − 1, capped by its latest last
 * day, with only the fabrics eligible on D), or why it waits, runs or has ended. Pure: the server and the tests share it.
 * Eligible on D: 30 days in a row of real payment at the normal price with no promotion (firstSaleDay ≤ D; demonstration days
 * never count) AND a cost confirmed from the invoice at most the sale price (L442-5).
 */
export function plannedState(p: PlannedSale, c: PlanCtx): PlanState {
  if (p.started) return { state: c.day > p.started.to ? 'ended' : 'running', from: p.started.from, to: p.started.to, out: p.started.out };
  if (p.latest && c.day > p.latest) return { state: 'expired' };
  if (!c.paymentLive) return { state: 'payment' };
  if (p.earliest && c.day < p.earliest) return { state: 'until', day: p.earliest };
  let to = addDays(c.day, p.days - 1);
  if (p.latest && to > p.latest) to = p.latest;
  if (nameProblem(p.name, p.pct) || soldesProblem(p.name, c.day, to, p.soldesOk, c.periods)) return { state: 'soldes' };
  // no room for one more sale (the server prunes the sales ended more than 30 days ago first)
  if (recentSales(c.sales, c.day).length >= MAX_SALES) return { state: 'full' };
  const out = outOf(p, c, to), ids = p.ids.filter(id => !out[id]);
  if (ids.length) return { state: 'start', sale: { id: p.id, name: p.name, from: c.day, to, pct: p.pct, ids }, out };
  if (!p.ids.some(id => out[id] !== 'cost' && out[id] !== 'gone' && out[id] !== 'price')) return { state: 'cost' };
  // the earliest day a fabric with a confirmed cost reaches its 30 days (null: it needs real days first)
  const next = p.ids.filter(id => out[id] === 'days').map(id => { const f = c.products.get(id)!; return firstSaleDay(f.hist, f.normal, c.day); }).filter((d): d is string => !!d).sort()[0];
  return next ? { state: 'until', day: next } : { state: 'days' };
}

// ---------- the sales as the shop applies them (legal check of 4 Dec 2026) ----------
/** A fabric's history with every day of a stored sale that lists it marked as a promotion, whatever was recorded: the
 * settings are the record of a sale, so a failed or late price recording can never let its days count as normal days. */
export const markSaleDays = (hist: readonly PriceDay[], id: string, sales: readonly Sale[] | undefined): PriceDay[] =>
  hist.map(h => !h.promo && (sales || []).some(x => x.ids.includes(id) && x.from <= h.day && h.day <= x.to) ? { ...h, promo: true } : h);
/**
 * The sales running on day D as the shop may apply them: each one is checked again as on its own first day, from the history
 * before that day, whenever and however it was saved (a sale saved weeks ahead whose 30 days were broken meanwhile, one put
 * right after another). A fabric that did not have its 30 days of real selling at the normal price before the first day, has
 * colourway prices of its own, or whose rounding would overstate the percentage, keeps its normal price; a sale whose name is
 * no longer allowed, or left with no fabric, is not applied. Pure: the shop state, the checkout, the advisor and llms.txt use it.
 */
export function vetSales(sales: readonly Sale[] | undefined, day: string, products: ReadonlyMap<string, SaleProduct>, periods: readonly Period[], clearance: readonly string[] = []): Sale[] {
  return runningSales(sales, day).flatMap(s => {
    if (nameProblem(s.name, s.pct) || soldesProblem(s.name, s.from, s.to, s.soldesOk, periods)) return [];
    const ids = s.ids.filter(id => {
      const p = products.get(id);
      // a fabric in Déstockage takes no other sale (core/clearance.ts): it keeps its clearance price
      if (!p || p.mixed || !pctHonest(p.normal, s.pct) || clearance.includes(id)) return false;
      const first = firstSaleDay(p.hist.filter(h => h.day < s.from), p.normal, s.from);
      return !!first && first <= s.from;
    });
    return ids.length ? [{ ...s, ids }] : [];
  });
}
/** Whether a real « soldes » operation runs on day D: a sale running that day whose name is « soldes » (or a derivative or a
 * translation), lying inside a legal period, started after its 08:00 opening and confirmed by the owner under L310-3. Only
 * then may the « soldes » seasons show, or the advisor speak of « soldes » (legal check of 4 Dec 2026). */
export const soldesRunning = (sales: readonly Sale[] | undefined, day: string, periods: readonly Period[]) =>
  runningSales(sales, day).some(s => isSoldesName(s.name) && !nameProblem(s.name, s.pct) && !soldesProblem(s.name, s.from, s.to, s.soldesOk, periods));
