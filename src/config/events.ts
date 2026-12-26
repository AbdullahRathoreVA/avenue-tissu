// The seasons of the shop's year, computed from the calendar so nothing needs editing each year (research-4dec/SEASONS.md
// §2). One source for the fact strip, the hero line, the season band, the opening card, the corner chip and the advisor.
// One season shows at a time: when two overlap, the lower priority number wins. Black Friday and the two legal « soldes »
// exist only while a real sale runs (`offers`). Ramadan and the two Eids follow a table the owner can correct in the admin
// (the dates are announced, never computed). The owner can also move a season's dates or switch a season off.
// `?event=<id>` previews one on any day, `?day=` a date.
export type EventId = 'christmas' | 'newyear' | 'sales' | 'valentine' | 'ramadan' | 'eidfitr' | 'spring' | 'eidadha' | 'mothersday'
  | 'summer' | 'summersales' | 'rentree' | 'autumn' | 'blackfriday';
export interface ShopEvent { id: EventId; from: string; to: string }
/** The calendar order (the admin lists them so). */
export const EVENT_IDS: EventId[] = ['newyear', 'sales', 'valentine', 'ramadan', 'eidfitr', 'spring', 'eidadha', 'mothersday', 'summer', 'summersales', 'rentree', 'autumn', 'blackfriday', 'christmas'];
/** SEASONS.md §2: 1 wins over 2, and so on. */
export const PRIORITY: Record<EventId, number> = { eidfitr: 1, ramadan: 2, blackfriday: 3, sales: 4, summersales: 4, christmas: 5, valentine: 6, mothersday: 7, eidadha: 8, newyear: 9, rentree: 10, spring: 11, summer: 11, autumn: 11 };
/** Seasons that exist only with a real reduction on a real fabric. */
export const OFFER_SEASONS: readonly EventId[] = ['blackfriday', 'sales', 'summersales'];
export const isEventId = (x: unknown): x is EventId => typeof x === 'string' && (EVENT_IDS as string[]).includes(x);

export type HijriDays = { ramadan: string; eidfitr: string; eidadha: string };
/** First day of Ramadan, Eid al-Fitr and Eid al-Adha in France, each ± 1 day (SEASONS.md §1.3: CTMF calculation of
 * 10 Nov 2026 for 2027; 2028 from the Umm al-Qura calculation). The owner corrects them in the admin (settings.hijri). */
export const HIJRI: Record<number, HijriDays> = {
  2026: { ramadan: '2026-02-18', eidfitr: '2026-03-20', eidadha: '2026-05-27' },
  2027: { ramadan: '2027-02-08', eidfitr: '2027-03-09', eidadha: '2027-05-16' },
  2028: { ramadan: '2028-01-28', eidfitr: '2028-02-26', eidadha: '2028-05-05' },
};
export interface SeasonOptions {
  /** a real sale runs: Black Friday may show */
  offers?: boolean;
  /** a real « soldes » operation runs (core/pricing.ts soldesRunning: a « soldes » sale inside a legal period, confirmed under
   * L310-3): only then may the « soldes » seasons show. Any other sale never makes them « soldes » (legal check of 4 Dec 2026). */
  soldes?: boolean;
  /** the owner's corrections of the Hijri table, by year */
  hijri?: Record<string, Partial<HijriDays>>;
  /** the owner's own dates for a season (the occurrence that starts in that year) */
  dates?: Partial<Record<EventId, { from: string; to: string }>>;
  /** seasons the owner switched off */
  off?: readonly EventId[];
}

const iso = (d: Date) => d.toISOString().slice(0, 10);
const day = (y: number, m: number, d: number) => new Date(Date.UTC(y, m - 1, d));
const add = (d: Date, n: number) => new Date(d.getTime() + n * 864e5);
const addIso = (s: string, n: number) => iso(add(new Date(`${s}T00:00:00Z`), n));
/** n-th given weekday (0 = Sunday) of a month. */
const nth = (y: number, m: number, wd: number, n: number) => { const f = day(y, m, 1); return add(f, ((wd - f.getUTCDay() + 7) % 7) + (n - 1) * 7); };
/** Easter Sunday (Gregorian, anonymous algorithm). */
function easter(y: number) {
  const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31), dd = ((h + l - 7 * m + 114) % 31) + 1;
  return day(y, month, dd);
}
/** Mother's Day in France: the last Sunday of May, the first Sunday of June when that is Pentecost (CASF art. D215-2). */
const mothersDay = (y: number) => { const last = add(nth(y, 6, 0, 1), -7), pentecost = add(easter(y), 49); return iso(last) === iso(pentecost) ? add(last, 7) : last; };

// the legal « soldes » periods (arrêté of 27 May 2019, DGCCRF sheet « Soldes »; research-4dec/OFFERS_AND_LAW.md 1.2):
// winter from the 2nd Wednesday of January (the 1st when the 2nd falls after the 12th), summer from the last Wednesday of
// June (the one before when the last falls after the 28th), at 8:00 Paris, for four weeks. Distance selling included.
const winterSalesStart = (y: number) => { const w2 = nth(y, 1, 3, 2); return w2.getUTCDate() > 12 ? add(w2, -7) : w2; };
const summerSalesStart = (y: number) => { const last = add(nth(y, 7, 3, 1), -7); return last.getUTCDate() > 28 ? add(last, -7) : last; };
/** The legal sales periods of a year (Paris days, both included; they open at 8:00 on the first day). */
export const salesPeriods = (y: number) => [winterSalesStart(y), summerSalesStart(y)].map(d => ({ from: iso(d), to: iso(add(d, 27)) }));
export const inSalesPeriod = (isoDay: string) => salesPeriods(Number(isoDay.slice(0, 4))).some(p => isoDay >= p.from && isoDay <= p.to);

/** The Hijri days of a year: the owner's correction, else the table, else none (no Ramadan season that year). */
export function hijriOf(y: number, o: SeasonOptions = {}): HijriDays | null {
  const t = { ...(HIJRI[y] || {}), ...(o.hijri?.[String(y)] || {}) } as Partial<HijriDays>;
  return t.ramadan && t.eidfitr && t.eidadha ? t as HijriDays : null;
}

/** Every season occurrence that starts in year y (newyear starts on 27 Dec), in priority order. */
export function eventsOf(y: number, o: SeasonOptions = {}): ShopEvent[] {
  const bf = add(nth(y, 11, 4, 4), 1); // the day after the 4th Thursday of November
  const [winter, summerSales] = salesPeriods(y), hj = hijriOf(y, o), mum = mothersDay(y);
  const xmasFrom = `${y}-11-22`; // five weeks of sewing before Christmas; Black Friday wins while a real offer runs
  const ev: ShopEvent[] = [
    ...(hj ? [
      { id: 'eidfitr' as const, from: hj.eidfitr, to: addIso(hj.eidfitr, 2) }, // the greeting days
      { id: 'ramadan' as const, from: hj.ramadan, to: addIso(hj.eidfitr, -1) },
      { id: 'eidadha' as const, from: addIso(hj.eidadha, -20), to: addIso(hj.eidadha, 1) }, // three weeks to sew
    ] : []),
    { id: 'blackfriday', from: iso(add(bf, -7)), to: iso(add(bf, 3)) }, // a week before to Cyber Monday
    { id: 'sales', from: winter.from, to: winter.to },
    { id: 'summersales', from: summerSales.from, to: summerSales.to },
    { id: 'christmas', from: xmasFrom, to: `${y}-12-26` },
    // four weeks to sew a dress; ends the day before Ramadan when Ramadan comes first
    { id: 'valentine', from: `${y}-01-18`, to: hj && hj.ramadan <= `${y}-02-14` && hj.ramadan > `${y}-01-18` ? addIso(hj.ramadan, -1) : `${y}-02-14` },
    { id: 'mothersday', from: iso(add(mum, -12)), to: iso(mum) },
    { id: 'newyear', from: `${y}-12-27`, to: `${y + 1}-01-17` },
    { id: 'rentree', from: `${y}-08-16`, to: `${y}-09-22` },
    { id: 'spring', from: `${y}-03-20`, to: `${y}-04-10` },
    { id: 'summer', from: iso(add(mum, 1)), to: `${y}-08-09` },
    { id: 'autumn', from: `${y}-09-23`, to: addIso(xmasFrom, -1) },
  ];
  const own = (e: ShopEvent): ShopEvent => { const d = o.dates?.[e.id]; return d && d.from.slice(0, 4) === String(y) ? { id: e.id, from: d.from, to: d.to } : e; };
  return ev.map(own).sort((a, b) => PRIORITY[a.id] - PRIORITY[b.id]);
}
/** Whether a season may show at all with these options (switched on; an offer season only with a real sale). */
export const seasonAllowed = (id: EventId, o: SeasonOptions = {}) => !(o.off || []).includes(id) && (!OFFER_SEASONS.includes(id) || (id === 'blackfriday' ? !!o.offers : !!o.soldes));
/** The season of a day: the highest priority among those on that day (newyear of the year before included). */
export function eventOn(isoDay: string, o: SeasonOptions = {}): ShopEvent | undefined {
  const y = Number(isoDay.slice(0, 4));
  return [...eventsOf(y - 1, o), ...eventsOf(y, o)].filter(e => isoDay >= e.from && isoDay <= e.to && seasonAllowed(e.id, o))
    .sort((a, b) => PRIORITY[a.id] - PRIORITY[b.id])[0];
}
