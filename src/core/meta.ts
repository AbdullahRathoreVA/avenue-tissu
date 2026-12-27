// Meta (Facebook and Instagram ads) measurement, shared by the shop's pages and the Worker (Abdullah, 27 Dec 2026:
// « make the pixel thing too »). Nothing here sends anything: client/meta-pixel.ts loads Meta's Pixel only after the
// visitor accepted the advertising category, and worker/meta-capi.ts sends one Purchase per paid order through the
// Conversions API only when that buyer had accepted it at checkout. Both copies of a purchase carry the same event_id,
// so Meta counts the sale once.
// - The dataset (pixel) « Avenue Tissu » in the business portfolio « avenuetissu »: a public id, printed in every page
//   that loads the Pixel, so it may sit here.
// - user_data is normalised and hashed exactly as Meta's « Customer information parameters » page says (read 27 Dec
//   2026): em trimmed and lower-case; ph digits only with the country code and no leading zero; fn, ln and ct lower-case
//   letters only (accents kept, UTF-8); zp lower-case without spaces or dashes; country the lower-case ISO code; each
//   SHA-256 in hex. client_ip_address, client_user_agent, fbp and fbc are never hashed.
import type { EventData, EventName } from './tracking.ts';

export const META_PIXEL_ID = '2581393902382803';
/** The Graph API version the Conversions API is called with (v27.0, released 4 Nov 2026). */
export const GRAPH_VERSION = 'v27.0';
export const GRAPH_HOST = 'https://graph.facebook.com';
/** Where the Pixel's events go: Meta's own image endpoint (the « img » form of the Meta Pixel), and nowhere else. No Meta
 * script runs on the shop's pages: Meta's fbevents.js follows a dataset config that Meta serves and changes, and the
 * independent check of 27 Dec 2026 saw it send a blinded form of the buyer's e-mail (« Privacy Preserving Data Lookup »)
 * when the order form's « Payer » was clicked. The shop builds each request itself (pixelUrl), so no setting in Events
 * Manager can make its pages send more than the fields below. The CSP therefore names one host, for images only. */
export const PIXEL_HOST = 'https://www.facebook.com';
export const PIXEL_ENDPOINT = `${PIXEL_HOST}/tr/`;
export const PIXEL_CSP = { img: PIXEL_HOST } as const;
/** The lifetime of Meta's two browser ids (_fbp, _fbc), as Meta's own Pixel sets them and the privacy text says. */
export const FB_COOKIE_DAYS = 90;

/** The shop's steps that are also Meta standard events, and only these (Search would send a typed text: never). */
export const PIXEL_EVENTS = { page_view: 'PageView', view_item: 'ViewContent', add_to_cart: 'AddToCart', begin_checkout: 'InitiateCheckout' } as const;
export type PixelStep = keyof typeof PIXEL_EVENTS;
export const isPixelStep = (n: string): n is PixelStep => Object.hasOwn(PIXEL_EVENTS, n);

/** The one event_id of an order's Purchase, in the browser (the confirmation page) and in the Worker (Conversions API). */
export const purchaseEventId = (orderId: string) => `purchase.${String(orderId).toLowerCase()}`;
/** A fresh event id for a browser-only event (PageView, ViewContent, AddToCart, InitiateCheckout). */
export const newEventId = (name: string) => `${name}.${Date.now().toString(36)}.${Math.random().toString(36).slice(2, 10)}`;

/** The back office, the workshop TV and the staff app: never a Pixel there, whatever the consent (and their CSP has no
 * Meta host either). */
export const BACK_OFFICE = /^\/(?:admin|atelier|display|equipe)(?:\/|$)/;
/** Whether this page may run the Pixel: the live shop (a production build), a shop page (every page the shop's layout
 * builds carries data-page), never a back-office address, never a team device, and only after the visitor accepted the
 * advertising category. */
export function pixelAllowed(o: { marketing: boolean; prod: boolean; page?: string | null; path: string; team?: boolean }): boolean {
  return !!(o.marketing && o.prod && o.page && !o.team && !BACK_OFFICE.test(o.path));
}

export type PixelCustom = { content_ids?: string[]; content_type?: 'product'; value?: number; currency?: string; num_items?: number; contents?: { id: string; quantity: number }[] };
/** What one step of the shop sends to the Pixel: the colour's AT- number as content_ids, the price shown as value. */
export function pixelCustom(name: PixelStep, d: EventData): PixelCustom {
  const c: PixelCustom = {};
  if (name === 'page_view') return c;
  const ids = (d.ids || []).map(String).filter(Boolean).slice(0, 50);
  if (ids.length) { c.content_ids = ids; c.content_type = 'product'; }
  if (d.items?.length && name !== 'view_item') { c.contents = d.items.slice(0, 50).map(i => ({ id: String(i.id), quantity: Number(i.quantity) || 0 })); c.num_items = d.items.length; }
  if (d.valueMinor !== undefined && Number.isFinite(d.valueMinor)) { c.value = Math.round(d.valueMinor) / 100; c.currency = 'EUR'; }
  return c;
}
/** A paid order as both copies of its Purchase describe it: the amount paid, the AT- numbers and the number of lines. */
export type PurchaseFacts = { valueMinor: number; ids: string[]; n: number };
export const purchaseCustom = (p: PurchaseFacts): Required<Pick<PixelCustom, 'content_ids' | 'content_type' | 'value' | 'currency' | 'num_items'>> =>
  ({ content_ids: p.ids.map(String).slice(0, 50), content_type: 'product', value: Math.round(p.valueMinor) / 100, currency: 'EUR', num_items: p.n });
export const isPixelName = (n: EventName | string) => isPixelStep(n) || n === 'purchase';
/** The facts of a paid order, read the same way by the confirmation page (GET /api/checkout/status) and by the Worker's
 * Conversions API: the amount Stripe took (or the bill, for a payment the owner recorded), the colours' AT- numbers, the
 * number of lines. */
export function factsFrom(paidMinor: number, lines: { sku?: string }[]): PurchaseFacts {
  return { valueMinor: Math.round(Number(paidMinor) || 0), ids: lines.map(l => String(l?.sku || '')).filter(Boolean).slice(0, 50), n: lines.length };
}

// ---------- user_data, normalised as Meta asks ----------
/** Country calling codes of the countries the shop delivers to (config/markets.ts), and whether a national number
 * starts with a trunk 0 that the international form drops (Italy keeps its 0; Spain, Portugal, Luxembourg, Qatar, Oman
 * and Tunisia have none). */
const DIAL: Record<string, [string, boolean]> = {
  FR: ['33', true], BE: ['32', true], LU: ['352', false], DE: ['49', true], ES: ['34', false], IT: ['39', false], NL: ['31', true], PT: ['351', false], IE: ['353', true],
  CH: ['41', true], SA: ['966', true], AE: ['971', true], QA: ['974', false], OM: ['968', false], JO: ['962', true], LB: ['961', true], MA: ['212', true], TN: ['216', false], GB: ['44', true],
};
const lower = (s: unknown) => String(s ?? '').normalize('NFC').trim().toLowerCase();
export const normEmail = (s: unknown) => lower(s);
/** Lower-case letters only, accents kept (« Valéry » → « valéry », « Saint-Étienne » → « saintétienne »). */
export const normLetters = (s: unknown) => lower(s).replace(/[^\p{L}]/gu, '');
export const normZip = (s: unknown) => lower(s).replace(/[\s-]/g, '');
export const normCountry = (s: unknown) => { const c = lower(s); return /^[a-z]{2}$/.test(c) ? c : ''; };
/** Digits only, with the country code, without any leading zero: « 06 11 22 33 44 » in France → 33611223344. */
export function normPhone(s: unknown, country: unknown): string {
  const raw = String(s ?? '').trim().replace(/\(0\)/g, ''), dial = DIAL[String(country || '').toUpperCase()];
  let d = raw.replace(/\D/g, '');
  if (!d) return '';
  if (raw.startsWith('+') || d.startsWith('00')) return d.replace(/^0+/, '');
  if (dial) {
    const [cc, trunk] = dial;
    if (trunk && d.startsWith('0')) d = cc + d.replace(/^0+/, '');
    else if (!(d.startsWith(cc) && d.length >= cc.length + 8)) d = cc + d;
  }
  return d.replace(/^0+/, '');
}
export async function sha256Hex(s: string): Promise<string> {
  const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return Array.from(new Uint8Array(b), x => x.toString(16).padStart(2, '0')).join('');
}
export type Contact = { email?: unknown; phone?: unknown; first?: unknown; last?: unknown; city?: unknown; postcode?: unknown; country?: unknown; externalId?: unknown };
export type HashedUser = Partial<Record<'em' | 'ph' | 'fn' | 'ln' | 'ct' | 'zp' | 'country' | 'external_id', string[]>>;
/** The buyer's contact data, normalised and hashed: nothing in the result can be read back. An empty field is left out. */
export async function hashedUser(c: Contact): Promise<HashedUser> {
  const pairs: [keyof HashedUser, string][] = [
    ['em', normEmail(c.email)], ['ph', normPhone(c.phone, c.country)], ['fn', normLetters(c.first)], ['ln', normLetters(c.last)],
    ['ct', normLetters(c.city)], ['zp', normZip(c.postcode)], ['country', normCountry(c.country)], ['external_id', lower(c.externalId)],
  ];
  const out: HashedUser = {};
  for (const [k, v] of pairs) if (v) out[k] = [await sha256Hex(v)];
  return out;
}
/** Meta's own cookies as the Pixel writes them (fb.<n>.<time>.<id>), or nothing. */
export const fbCookie = (s: unknown) => { const v = String(s ?? '').trim(); return /^fb\.\d\.\d{10,16}\.[\w.-]{1,250}$/.test(v) ? v : ''; };
/** The « subdomain index » of Meta's browser ids: 1 for avenuetissu.com, 2 for www.avenuetissu.com. */
const domainIndex = (host: string) => Math.min(9, Math.max(0, String(host).split('.').length - 1));
/** A new _fbp, in the form Meta documents for a site that makes it itself: fb.<domain index>.<creation time ms>.<random>. */
export const newFbp = (host: string, nowMs: number, random: number) => `fb.${domainIndex(host)}.${Math.round(nowMs)}.${Math.floor(Math.abs(random))}`;
/** The _fbc of a visitor who arrived from an ad: fb.<domain index>.<creation time ms>.<fbclid>, or nothing for an odd fbclid. */
export const fbcFrom = (fbclid: string | null | undefined, host: string, nowMs: number) =>
  fbclid && /^[\w-]{1,240}$/.test(fbclid) ? `fb.${domainIndex(host)}.${Math.round(nowMs)}.${fbclid}` : '';
const PIXEL_HITS: readonly string[] = [...Object.values(PIXEL_EVENTS), 'Purchase'];
/** One Pixel event as the image request the shop sends to www.facebook.com/tr: the dataset, the event and its event id,
 * the page address without its query or anchor, the event's fabrics and amount (cd[…]), Meta's two browser ids and the
 * time. Nothing else: no referrer, no ud[…] (contact data reach Meta only hashed, from the Worker, for a purchase), and
 * nothing a visitor types. An unknown event or an odd event id gives no request at all (''). */
export function pixelUrl(o: { ev: string; eid: string; page: string; custom?: PixelCustom; fbp?: string; fbc?: string; ts: number }): string {
  if (!PIXEL_HITS.includes(o.ev) || !/^[\w.-]{1,120}$/.test(o.eid)) return '';
  const q = new URLSearchParams({ id: META_PIXEL_ID, ev: o.ev });
  try { const u = new URL(o.page); if (/^https?:$/.test(u.protocol)) q.set('dl', u.origin + u.pathname); } catch { /* no page address */ }
  for (const [k, v] of Object.entries(o.custom || {})) if (v !== undefined) q.set(`cd[${k}]`, typeof v === 'object' ? JSON.stringify(v) : String(v));
  const fbp = fbCookie(o.fbp), fbc = fbCookie(o.fbc);
  if (fbp) q.set('fbp', fbp);
  if (fbc) q.set('fbc', fbc);
  q.set('eid', o.eid); q.set('ts', String(Math.round(o.ts)));
  return `${PIXEL_ENDPOINT}?${q}`;
}

/** What the Worker keeps from the checkout until the order is paid: the hashed contact data and the browser's own
 * details, only when the buyer accepted the advertising category (then erased once the event is sent or skipped). */
export type Capture = { user: HashedUser; ip: string; ua: string; fbp: string; fbc: string; url: string };
/** One Purchase for the Conversions API, as Meta's « Server event parameters » ask for a website event. */
export function capiEvent(o: { eventId: string; timeMs: number; c: Capture; facts: PurchaseFacts }) {
  const user_data: Record<string, unknown> = { ...o.c.user };
  if (o.c.ip) user_data.client_ip_address = o.c.ip;
  if (o.c.ua) user_data.client_user_agent = o.c.ua;
  if (o.c.fbp) user_data.fbp = o.c.fbp;
  if (o.c.fbc) user_data.fbc = o.c.fbc;
  return { event_name: 'Purchase', event_time: Math.floor(o.timeMs / 1000), event_id: o.eventId, action_source: 'website', event_source_url: o.c.url, user_data, custom_data: purchaseCustom(o.facts) };
}
