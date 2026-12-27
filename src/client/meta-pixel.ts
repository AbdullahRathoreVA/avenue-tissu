// Meta Pixel on the live shop (Abdullah, 27 Dec 2026: « make the pixel thing too »), loaded only by a visitor who
// accepted the advertising category of the cookie banner: a visitor who refused or has not chosen never downloads this
// file. Never on the back office, the workshop TV or the staff app (core/meta.ts pixelAllowed), and never on a team device.
// - No Meta script runs here. Each event is one image request to www.facebook.com/tr that the shop builds itself
//   (core/meta.ts pixelUrl: the event, its event id, the page address without its query, the fabrics and the amount,
//   Meta's two browser ids), the « img » form of the Meta Pixel. Meta's fbevents.js was dropped after the independent
//   check of 27 Dec 2026 saw it, ruled by the dataset's config, send a blinded form of the buyer's e-mail on the order
//   form's « Payer » click: with no Meta code on the page, nothing typed in a form can reach Meta from the browser.
// - The requests leave only once the page has loaded and the browser is idle, so they never compete with its pictures.
// - Every event carries an event id; the Purchase carries the order's own (core/meta.ts purchaseEventId), the one the
//   Worker's Conversions API sends too (worker/meta-capi.ts), so Meta counts the sale once.
// - Meta's browser ids are made here in Meta's documented form and kept 90 days: _fbp, and _fbc when the visitor arrived
//   from an ad (its fbclid). Withdrawing consent (the banner's « Save » with the box unticked, or « Reject all ») stops
//   every request on this page, erases both cookies, and no later page loads this file.
import { FB_COOKIE_DAYS, PIXEL_EVENTS, fbCookie, fbcFrom, newEventId, newFbp, pixelAllowed, pixelCustom, pixelUrl, purchaseCustom, type PixelCustom, type PixelStep, type PurchaseFacts } from '../core/meta.ts';
import type { EventData } from '../core/tracking.ts';
import { LS, consent } from './store.ts';

let started = false, scheduled = false, ready = false;
const waiting: (() => void)[] = [];
/** Images in flight, kept until they answer so the browser does not drop them early. */
const inFlight = new Set<HTMLImageElement>();

const allowed = () => pixelAllowed({ marketing: consent.get().marketing, prod: document.documentElement.dataset.site === 'production',
  page: document.documentElement.dataset.page, path: location.pathname, team: LS.get('team', false) });
const readCookie = (name: string) => document.cookie.split('; ').find(c => c.startsWith(`${name}=`))?.slice(name.length + 1) || '';
const writeCookie = (name: string, value: string) => {
  document.cookie = `${name}=${value}; Max-Age=${FB_COOKIE_DAYS * 86400}; Path=/; SameSite=Lax${location.protocol === 'https:' ? '; Secure' : ''}`;
};
/** Meta's two browser ids: _fbp made once and kept 90 days from the last visit; _fbc from an ad click's fbclid. */
function browserIds(): { fbp: string; fbc: string } {
  const host = location.hostname, now = Date.now();
  let fbp = fbCookie(readCookie('_fbp'));
  if (!fbp) fbp = newFbp(host, now, 1_000_000_000 + crypto.getRandomValues(new Uint32Array(1))[0]);
  writeCookie('_fbp', fbp);
  let fbc = fbCookie(readCookie('_fbc'));
  const fbclid = new URLSearchParams(location.search).get('fbclid');
  if (fbclid && !fbc.endsWith(`.${fbclid}`)) { const made = fbcFrom(fbclid, host, now); if (made) { fbc = made; writeCookie('_fbc', fbc); } }
  return { fbp, fbc };
}
const idle = (f: () => void) => { if ('requestIdleCallback' in window) requestIdleCallback(f, { timeout: 3000 }); else setTimeout(f, 1); };
/** After the page's load event and once the browser is idle, the waiting events leave. */
function whenSettled() {
  if (scheduled) return;
  scheduled = true;
  const go = () => idle(() => { ready = true; for (const f of waiting.splice(0)) f(); });
  if (document.readyState === 'complete') go(); else addEventListener('load', go, { once: true });
}
/** One event: an image request to www.facebook.com/tr, sent only while the consent still stands. */
function hit(ev: string, eid: string, custom?: PixelCustom) {
  const send = () => {
    if (!started || !allowed()) return; // withdrawn meanwhile: nothing
    const url = pixelUrl({ ev, eid, page: location.href, custom, ...browserIds(), ts: Date.now() });
    if (!url) return;
    const img = new Image(1, 1);
    inFlight.add(img);
    img.onload = img.onerror = () => { inFlight.delete(img); };
    img.src = url;
  };
  if (ready) send(); else { waiting.push(send); whenSettled(); }
}
/** The page view, once per page (client/site.ts calls it when the visitor's consent allows it). */
export function start(): boolean {
  if (started) return true;
  if (!allowed()) return false;
  started = true;
  hit('PageView', newEventId('page_view'));
  return true;
}
/** ViewContent, AddToCart or InitiateCheckout, with the colour's AT- number and the price shown. */
export function step(name: PixelStep, d: EventData) {
  if (!start()) return;
  hit(PIXEL_EVENTS[name], newEventId(name), pixelCustom(name, d));
}
/** The Purchase of a real paid order, with the facts and the event id the shop's server gave (GET /api/checkout/status). */
export function purchase(p: PurchaseFacts & { eventId: string }) {
  if (!p.eventId || !start()) return;
  hit('Purchase', p.eventId, purchaseCustom(p));
}
/** Consent withdrawn: nothing more leaves from this page, and Meta's cookies go (_fbp, _fbc), on this host and its parents. */
export function withdraw() {
  started = false;
  waiting.length = 0;
  const parts = location.hostname.split('.'), domains = [''];
  for (let i = 0; i < parts.length - 1; i++) domains.push(`; Domain=${parts.slice(i).join('.')}`);
  for (const name of ['_fbp', '_fbc']) for (const d of domains) document.cookie = `${name}=; Max-Age=0; Path=/${d}`;
}
