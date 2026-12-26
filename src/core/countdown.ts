// The season's and the sale's countdown (owner, 4 Dec 2026 ~11:55 PKT: « a square timer: so many days, hours and seconds
// left »), pure and with an injected clock so the card, the corner timer and the tests agree to the second. Honest by
// rule (research-4dec/OFFERS_AND_LAW.md §4): it counts only to a real end, in this order:
//   1. a sale the owners run (its last Paris day, to 23:59:59);
//   2. the Christmas price's end, only while real payment is live AND the legal check research-4dec/CHRISTMAS_PRICE.md
//      allows naming it (XMAS_PRICE_NAMED; until that file says so, false);
//   3. the real last order day for the season, only while real payment is live;
//   4. the season's own day at 00:00 Paris (Christmas Day, New Year's Day, Valentine's Day, Mother's Day).
// Ramadan and the two Eids have no countdown: their days are announced, ± 1 day.
// The Christmas price (research-4dec/CHRISTMAS_PRICE.md §4, 4 Dec 2026): while at least one fabric really
// sells at it (`xmasLive`), no countdown to its end, to Christmas Day or to any price change, ever: it would tell visitors
// the price is temporary. Only a real sale's end or the real last order day (payment live) may then count.
import { addDays, parisDay, parisDayEnd } from './pricing.ts';

/** A countdown unit as the language writes it after its number (re-test 4, S4-6): German takes the dative plural after
 * « in » (« Weihnachten in 20 Tagen », « in 1 Tag »); Arabic follows the number by Intl.PluralRules('ar') (1 يوم, 2 يومان,
 * 3 to 10 أيام / ساعات / دقائق / ثوانٍ, 11 to 99 the singular accusative « 20 يومًا », 100 and over the singular); French,
 * English, Spanish and Italian take the singular for one. */
type Unit = 'd' | 'h' | 'm' | 's';
const UNIT_FORMS: Record<string, Partial<Record<Unit, Partial<Record<Intl.LDMLPluralRule, string>>>>> = {
  de: { d: { one: 'Tag', other: 'Tagen' } },
  ar: {
    d: { one: 'يوم', two: 'يومان', few: 'أيام', many: 'يومًا', other: 'يوم' },
    h: { one: 'ساعة', two: 'ساعتان', few: 'ساعات', many: 'ساعةً', other: 'ساعة' },
    m: { one: 'دقيقة', two: 'دقيقتان', few: 'دقائق', many: 'دقيقةً', other: 'دقيقة' },
    s: { one: 'ثانية', two: 'ثانيتان', few: 'ثوانٍ', many: 'ثانيةً', other: 'ثانية' },
  },
  fr: { d: { one: 'jour', other: 'jours' }, h: { one: 'heure', other: 'heures' } },
  en: { d: { one: 'day', other: 'days' }, h: { one: 'hour', other: 'hours' } },
  es: { d: { one: 'día', other: 'días' }, h: { one: 'hora', other: 'horas' } },
  it: { d: { one: 'giorno', other: 'giorni' }, h: { one: 'ora', other: 'ore' } },
};
export function unitWord(lang: string, k: Unit, n: number, fallback: string): string {
  const f = UNIT_FORMS[lang.slice(0, 2)]?.[k];
  if (!f) return fallback;
  let cat: Intl.LDMLPluralRule = 'other';
  try { cat = new Intl.PluralRules(lang.slice(0, 2)).select(n); } catch { /* old browser: the other form */ }
  return f[cat] ?? f.other ?? fallback;
}
/** The short unit of the one-line countdown in the top strip of a Blog article (« 20 j 05 h »), from the browser's own
 * narrow unit names; Arabic keeps its words (a single letter would not read). */
export function unitShort(lang: string, k: Unit, n: number, fallback: string): string {
  if (lang.startsWith('ar')) return unitWord(lang, k, n, fallback);
  try {
    const u = { d: 'day', h: 'hour', m: 'minute', s: 'second' }[k];
    return new Intl.NumberFormat(lang, { style: 'unit', unit: u, unitDisplay: 'narrow' }).formatToParts(n).filter(x => x.type === 'unit').map(x => x.value).join('').trim() || fallback;
  } catch { return fallback; }
}

/** research-4dec/CHRISTMAS_PRICE.md §4: never this season; the timer never names the Christmas price. */
export const XMAS_PRICE_NAMED = false;
/** The instant a Paris calendar day starts (00:00 Paris), in ms. */
export const parisStart = (day: string) => Date.parse(parisDayEnd(addDays(day, -1))) + 1;
/** The instant a Paris calendar day ends (the next day's 00:00 Paris), in ms. */
export const parisEndMs = (day: string) => Date.parse(parisDayEnd(day)) + 1;

export type CdSale = { name: string; from: string; to: string; pct?: number };
export type CdKind = 'sale' | 'xmas' | 'order' | 'season';
export interface CdInput {
  /** now, in ms (the injected clock) */
  now: number;
  /** today in Paris (YYYY-MM-DD) */
  day: string;
  sales?: readonly CdSale[];
  /** the Christmas price window (Paris days) and whether it may be named */
  xmas?: { from: string; to: string } | null;
  paymentLive?: boolean;
  orderBy?: string;
  /** the season's own day (config/season-look.ts countdownDay) */
  seasonDay?: string;
  named?: boolean;
  /** at least one fabric really sells at the Christmas price now (its cost checked): no Christmas or price countdown */
  xmasLive?: boolean;
}
export interface CdTarget { end: number; kind: CdKind; sale?: CdSale }

/** What the countdown counts to now, or null (nothing real to count to). */
export function countdownTarget(o: CdInput): CdTarget | null {
  const sale = (o.sales || []).find(s => s.from <= o.day && o.day <= s.to && parisEndMs(s.to) > o.now);
  if (sale) return { end: parisEndMs(sale.to), kind: 'sale', sale };
  if (o.xmas && !o.xmasLive && o.paymentLive && (o.named ?? XMAS_PRICE_NAMED) && o.xmas.from <= o.day && o.day <= o.xmas.to && parisEndMs(o.xmas.to) > o.now) return { end: parisEndMs(o.xmas.to), kind: 'xmas' };
  if (o.paymentLive && o.orderBy && o.orderBy >= o.day && parisEndMs(o.orderBy) > o.now) return { end: parisEndMs(o.orderBy), kind: 'order' };
  if (o.seasonDay && !o.xmasLive && parisStart(o.seasonDay) > o.now) return { end: parisStart(o.seasonDay), kind: 'season' };
  return null;
}
export type CdParts = { d: number; h: number; m: number; s: number };
/** Days, hours, minutes and seconds left (never negative). */
export function cdParts(end: number, now: number): CdParts {
  const t = Math.max(0, Math.floor((end - now) / 1000));
  return { d: Math.floor(t / 86400), h: Math.floor(t / 3600) % 24, m: Math.floor(t / 60) % 60, s: t % 60 };
}

const SEARCH = /(^|\.)(google|bing|duckduckgo|qwant|ecosia|yahoo|yandex|baidu|startpage|brave)\./i;
/** The visit's memory (sessionStorage, like the timer's « ln.evchip ») that the sale card already opened on the home page
 * (by itself, or by the visitor's tap there). */
export const CARD_SEEN_KEY = 'ln.evcard';
/** The visit's memory (sessionStorage) of a tap on the corner timer of a page without the card (a fabric page, the Blog…):
 * the path of the season's fabric list the tap led to and the tap's time (tapNote), which opens the card on arrival. The next
 * page reads and forgets it (client/season-card.ts), and it never counts as the home page's one showing. */
export const CARD_TAP_KEY = 'ln.evtap';
/** How long the note of a tap stays good (independent check of 18 Dec 2026: a tap, then Back before the list loaded, left the
 * note to a later visit of that list, which opened the card by itself). */
export const CARD_TAP_MS = 15_000;
/** The note of a tap on the corner timer: the tap's time (ms) and the path of the page it leads to. */
export const tapNote = (path: string, at: number) => `${at} ${path}`;
/** Whether a tap's note asks for the card on this page now: only the page the tap led to, and only within CARD_TAP_MS of the
 * tap. An older note, one for another page or one without the tap's time asks for nothing. */
export function tapAsked(note: string | null, path: string, now: number): boolean {
  const m = /^(\d+) (.+)$/.exec(note || '');
  return !!m && m[2] === path && now >= +m[1] && now - +m[1] <= CARD_TAP_MS;
}
/** Whether the sale card may open by itself (Owner via Abdullah, 18 Dec 2026: « the popup only on the home page, once, when
 * someone comes to the home page, nowhere else; on the fabrics and the Blog only the Christmas timer in the corner »; it
 * replaces the 4 Dec 2026 order « on every load of the home page and the fabric lists »): only on the home page, in every
 * language, and once per visit. `seen` is true once it opened on the home page in this visit (client/season-card.ts reads
 * CARD_SEEN_KEY), so a reload or a return to the home page shows no card while a new visit shows it again. Every other page
 * (fabric lists, fabric pages, Blog, guides, Studio, basket, checkout, account, legal) keeps only the corner timer, whose
 * tap is the visitor's own choice (CARD_TAP_KEY). Never for a visitor from a search engine (Google's guidance on intrusive
 * interstitials), never when the visitor switched seasonal messages off (cookie linore_noev=1). */
export function cardMayOpen(o: { page: string; referrer: string; noev: boolean; seen: boolean }): boolean {
  if (o.noev || o.seen || o.page !== 'home') return false;
  let from = ''; try { from = o.referrer ? new URL(o.referrer).hostname : ''; } catch { /* none */ }
  return !SEARCH.test(from);
}
/** The clock of the season look: now, or for a preview link with ?day= that day at 10:00 Paris (seasons can be previewed
 * by test date: Valentine's Day, Ramadan, Eid). */
export function clockOf(search: string, now: number): { now: number; day: string } {
  const q = new URLSearchParams(search).get('day');
  if (q && /^\d{4}-\d{2}-\d{2}$/.test(q)) return { now: parisStart(q) + 10 * 3600_000 + (now % 3600_000), day: q };
  return { now, day: parisDay(new Date(now)) };
}
