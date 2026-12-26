// When an order must leave the workshop. The workshop is in France: an order placed on a working day before noon
// (Paris time) leaves the same day, a later one the next working day; weekends and French public holidays are
// skipped. The deadline is 17:00 Paris time on that day (last collection at most relay points). Screens show it in
// their own time zone. The Christmas "order by" date on the site assumes the same one working day.
export const SHOP_TZ = 'Europe/Paris', CUTOFF_HOUR = 12, LAST_PICKUP_HOUR = 17;

const pad = (n: number) => String(n).padStart(2, '0');
const parts = new Intl.DateTimeFormat('en-GB', { timeZone: SHOP_TZ, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
/** Calendar date and wall-clock time in Paris for an instant. */
export function parisParts(d: Date) {
  const p: Record<string, string> = {};
  for (const x of parts.formatToParts(d)) p[x.type] = x.value;
  return { y: +p.year, m: +p.month, d: +p.day, h: +p.hour % 24, min: +p.minute };
}
// Easter Sunday (anonymous Gregorian algorithm), as a UTC day
function easter(y: number) {
  const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
  const n = h + l - 7 * m + 114;
  return Date.UTC(y, Math.floor(n / 31) - 1, (n % 31) + 1);
}
const holidayCache = new Map<number, Set<string>>();
/** Public holidays in metropolitan France for a year (YYYY-MM-DD). */
export function holidaysFR(y: number): Set<string> {
  let s = holidayCache.get(y);
  if (!s) {
    const iso = (t: number) => new Date(t).toISOString().slice(0, 10), e = easter(y), day = 864e5;
    s = new Set([`${y}-01-01`, iso(e + day), `${y}-05-01`, `${y}-05-08`, iso(e + 39 * day), iso(e + 50 * day), `${y}-07-14`, `${y}-08-15`, `${y}-11-01`, `${y}-11-11`, `${y}-12-25`]);
    holidayCache.set(y, s);
  }
  return s;
}
export function isWorkingDay(isoDay: string) {
  const d = new Date(`${isoDay}T12:00:00Z`), w = d.getUTCDay();
  return w !== 0 && w !== 6 && !holidaysFR(d.getUTCFullYear()).has(isoDay);
}
const nextDay = (iso: string) => { const d = new Date(`${iso}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + 1); return d.toISOString().slice(0, 10); };
/** The instant of a wall-clock time in Paris (summer and winter time handled). */
export function parisTime(isoDay: string, hour: number, minute = 0): Date {
  const [y, m, d] = isoDay.split('-').map(Number), want = Date.UTC(y, m - 1, d, hour, minute);
  let t = want;
  for (let i = 0; i < 2; i++) { const p = parisParts(new Date(t)); t += want - Date.UTC(p.y, p.m - 1, p.d, p.h, p.min); }
  return new Date(t);
}
/** The working day an order leaves the workshop, and the latest time to hand it to the carrier. */
export function shipBy(orderedAt: Date): { day: string; by: Date } {
  const p = parisParts(orderedAt);
  let day = `${p.y}-${pad(p.m)}-${pad(p.d)}`;
  if (!isWorkingDay(day) || p.h >= CUTOFF_HOUR) day = nextDay(day);
  while (!isWorkingDay(day)) day = nextDay(day);
  return { day, by: parisTime(day, LAST_PICKUP_HOUR) };
}
