// Delivery on the shop's pages (contract C2): the configuration the owners publish, read ONCE PER VISIT and kept for the
// tab (sessionStorage), then the ticket of a product page, the ladder of the home page and the parcel bar of the basket
// drawn with the same builders as the static pages (core/atelier-delivery.ts). While the owners have not ticked
// "confirmed", nothing is drawn: no postage figure, no total, no ladder, no parcel bar.
// Source: GET /api/delivery/config (the live table), else the document baked at build time (/data/delivery.json).
import { cleanPublic, DEFAULT_DELIVERY, type Service } from '../core/shipping.ts';
import { MARKETS } from '../config/markets.ts';
import { DELIVERY_COUNTRIES, type ShopDelivery } from '../core/atelier.ts';
import { deliveryCountry, type DeliveryWords } from '../core/atelier-delivery.ts';
import { loadT } from './store.ts';
import { parisDay } from '../core/pricing.ts';

const KEY = 'linore.delivery';
// the day that picks a price row is the day in Paris, as the server prices an order (worker/delivery.ts): with the UTC
// date, a shopper saw 2026 postage from 00:00 to 01:00 on 1 January and was charged 2027 postage (22 Dec 2026)
export const today = () => parisDay();
/** A delivery document as received, checked again; a broken or empty one is the defaults, never confirmed. */
export function parseDelivery(raw: unknown): ShopDelivery {
  const o = (raw && typeof raw === 'object' ? raw : {}) as { prices?: unknown; confirmed?: unknown; day?: unknown };
  if (!Array.isArray(o.prices) || !o.prices.length) return { ...DEFAULT_DELIVERY, confirmed: false, day: today() };
  const d = cleanPublic(raw, MARKETS.filter(m => m.active).map(m => m.country));
  return { ...d, confirmed: d !== DEFAULT_DELIVERY && o.confirmed === true, day: typeof o.day === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(o.day) ? o.day : today() };
}
async function get(url: string): Promise<unknown | null> {
  const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), 3000);
  try {
    const r = await fetch(url, { signal: ctl.signal });
    return r.ok && (r.headers.get('content-type') || '').includes('json') ? await r.json() : null;
  } catch { return null; } finally { clearTimeout(timer); }
}
let pending: Promise<ShopDelivery> | null = null;
/** The shop's delivery configuration: asked once per visit, then read from the tab's own memory. */
export function shopDelivery(): Promise<ShopDelivery> {
  watchDay();
  return pending ||= (async () => {
    // kept for the tab, but only for its day: a document kept from another day is asked again
    try { const s = sessionStorage.getItem(KEY); if (s) { const d = parseDelivery(JSON.parse(s)); if (d.day !== today()) sessionStorage.removeItem(KEY); else return d; } } catch { /* asked again */ }
    const raw = await get('/api/delivery/config') ?? await get('/data/delivery.json');
    const d = parseDelivery(raw);
    try { if (raw) sessionStorage.setItem(KEY, JSON.stringify(d)); } catch { /* private mode: asked on the next page */ }
    return d;
  })();
}
let watching = false;
/** A tab left open overnight: when the date changes in Paris, the kept document is dropped and every delivery drawing of
 * the page is made again (they listen to the same event as a change of country), so the new day's prices show. */
export function watchDay() {
  if (watching) return;
  watching = true;
  let day = today();
  setInterval(() => {
    if (document.hidden || today() === day) return;
    day = today(); pending = null;
    try { sessionStorage.removeItem(KEY); } catch { /* private mode */ }
    document.dispatchEvent(new Event('linore:country'));
  }, 60_000);
}
/** The visitor's delivery country (the cookie the server sets from the visitor's own country, or her choice), else France. */
export const country = () => deliveryCountry(document.cookie);
export function setCountry(cc: string) {
  if (!(DELIVERY_COUNTRIES as readonly string[]).includes(cc)) return;
  document.cookie = `linore_country=${cc}; Path=/; Max-Age=31536000; SameSite=Lax${location.protocol === 'https:' ? '; Secure' : ''}`;
  document.dispatchEvent(new Event('linore:country'));
}
/** The words of the delivery builders in the page's language. */
export async function deliveryWords(): Promise<DeliveryWords> {
  const t = await loadT();
  return { post: t('at.t.post'), total: t('cart.total'), more: t('at.more'), country: t('at.t.country'), parcel: t('at.parcel'), upTo: t('at.upTo'), none: t('co.noShip'), ladderCap: t('at.ladderCap'), days: t('co.days'),
    services: Object.fromEntries((['home', 'relay', 'home_signature'] as Service[]).map(s => [s, t(`co.ship.${s}`)])) };
}
/** The home page's ladder: redrawn only when the live state differs from the page (confirmed since the build, or no longer). */
export async function initLadder(box: HTMLElement) {
  const [cfg, words, { ladderHtml }] = await Promise.all([shopDelivery(), deliveryWords(), import('../core/atelier-delivery.ts')]);
  let p: Parameters<typeof ladderHtml>[0];
  try { p = JSON.parse(box.dataset.ladder || ''); } catch { return; }
  const draw = () => {
    const html = ladderHtml(p, country(), cfg, today(), document.documentElement.lang as 'fr', words);
    const table = box.querySelector<HTMLElement>('[data-ladder-table]'), text = box.querySelector<HTMLElement>('[data-ladder-text]');
    if (table) { table.innerHTML = html; table.hidden = !html; }
    if (text) text.hidden = !!html;
  };
  draw();
  document.addEventListener('linore:country', draw);
}
