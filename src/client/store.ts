// Browser storage for the visitor's own choices. Nothing here leaves the device, except audience measurement after
// the visitor accepted it (track() → beacon.ts, to the shop's own server).
import type { Lang, ProductPublic } from '../core/types.ts';
import type { ConsentState } from '../core/tracking.ts';
import { NO_CONSENT, channelOf, metaPair, eventId, isAdEvent, type EventName, type EventData } from '../core/tracking.ts';
import { xField, type XKey } from '../core/xfield.ts';
import { makeT } from '../core/i18n.ts';
import { beacon } from './beacon.ts';
import { wholeMetres } from '../core/cut.ts';
import { isProd } from './site-mode.ts';

export const LS = {
  get<T>(k: string, d: T): T { try { const v = localStorage.getItem(`linore.${k}`); return v === null ? d : JSON.parse(v) as T; } catch { return d; } },
  set(k: string, v: unknown) { try { localStorage.setItem(`linore.${k}`, JSON.stringify(v)); } catch { /* storage full or blocked */ } },
  del(k: string) { try { localStorage.removeItem(`linore.${k}`); } catch { /* ignore */ } },
};
// The live shop keeps nothing simulated in the browser: what the demonstration version left here goes (its back office's
// copy of the shop, its offers, its event logs and its copies of chats and newsletter sign-ups).
if (isProd()) for (const k of ['db', 'real.db', 'offers', 'events', 'live', 'chats', 'newsletter']) LS.del(k);
export const lang = () => (document.documentElement.lang || 'fr') as Lang;
export const intl = () => (lang() === 'ar' ? 'ar-u-nu-latn' : { fr: 'fr-FR', en: 'en-GB', es: 'es-ES', de: 'de-DE', it: 'it-IT' }[lang() as 'fr'] || 'fr-FR');
let tPromise: Promise<(k: string, v?: Record<string, string | number>) => string> | null = null;
export function loadT() {
  return tPromise ||= (async () => {
    const fr = (await import('../i18n/fr.js' as string)).default;
    const own = lang() === 'fr' ? fr : (await import(`../i18n/${lang()}.js`)).default;
    return makeT(own, fr);
  })();
}
export interface CartLine { productId: string; variantId: string; qty: number; split?: boolean }
export const cart = {
  // a line another version of the shop wrote badly (no length, no product) is left out instead of shown as NaN
  all: (): CartLine[] => { const ls = LS.get<CartLine[]>('cart', []); return Array.isArray(ls) ? ls.filter(l => l && typeof l.productId === 'string' && typeof l.variantId === 'string' && Number.isFinite(l.qty) && l.qty > 0) : []; },
  save(lines: CartLine[]) { LS.set('cart', lines); document.dispatchEvent(new CustomEvent('linore:cart')); },
  /** `unit` 'm': fabric by the metre takes whole metres only (re-test 3: an advisor card put 2,1 m in the basket). */
  add(l: CartLine, unit?: string) {
    if (unit === 'm') l = { ...l, qty: wholeMetres(l.qty) || 100 };
    const lines = cart.all(), ex = lines.find(x => x.variantId === l.variantId && !!x.split === !!l.split);
    if (ex) ex.qty += l.qty; else lines.push(l);
    cart.save(lines);
    if (!isProd()) setTimeout(() => { void import('./backend.js' as string).then(b => b.loadDb()).catch(() => {}); }, 300);
  },
  /** One colourway brought to `qty` cm in one line (the Studio's « Mettre 4 m dans le panier »). */
  set(l: CartLine) {
    cart.save([...cart.all().filter(x => x.variantId !== l.variantId), l]);
    if (!isProd()) setTimeout(() => { void import('./backend.js' as string).then(b => b.loadDb()).catch(() => {}); }, 300);
  },
  count: () => cart.all().length,
  clear() { cart.save([]); },
};
export const consent = { get: (): ConsentState => LS.get('consent', NO_CONSENT), set(c: ConsentState) { LS.set('consent', c); }, asked: () => LS.get('consent', null) !== null };
let catalogP: Promise<{ products: ProductPublic[]; paths: Record<string, string>; fabricSeg: Record<string, string>; samplesOnShop?: boolean; realVersion?: number }> | null = null;
let bakedP: Promise<{ products: ProductPublic[]; paths: Record<string, string>; fabricSeg: Record<string, string>; samplesOnShop?: boolean; realVersion?: number }> | null = null;
/** The catalogue the pages were built with, as it was baked (no live overlay): the basket names a line whose fabric was
 * withdrawn since then from it (release check of 11 Dec 2026). One request per page, shared with catalog(). */
export const bakedCatalog = () => bakedP ||= fetch('/data/catalog.json').then(r => r.json());
export function catalog() {
  return catalogP ||= (async () => {
    const base = { ...(await bakedCatalog()) };
    const dbRaw = isProd() ? null : localStorage.getItem('linore.db');
    if (dbRaw) {
      // this browser's demo back office may have changed the sample fabrics; the owner's real fabrics always come from the
      // shop catalogue (their pictures and names), and the samples stay off when the owner switched them off
      const { publicFromSandbox } = await import('./backend.js' as string), sandbox = await publicFromSandbox() as ProductPublic[];
      const real = (base.products as ProductPublic[]).filter(p => p.real), ids = new Set(real.map(p => p.id));
      base.products = [...real, ...(base.samplesOnShop === false ? [] : sandbox.filter(p => !ids.has(p.id)).map(p => ({ ...p, sample: true as const })))];
    }
    // designs the owner published or withdrew after the last bake (live overlay, client/live-catalogue.ts): asked only
    // when the live shop state says the catalogue changed since the bake
    try {
      const [{ newerLive }, { withLive }] = await Promise.all([import('./live-catalogue.ts'), import('../core/design.ts')]);
      base.products = withLive(base.products, base.realVersion ?? Number.MAX_SAFE_INTEGER, await newerLive(), undefined, (window as unknown as { lnShop?: { markupPct?: number } }).lnShop?.markupPct ?? 25).products;
    } catch { /* the baked catalogue */ }
    // the owner's switches (client/shop-state.ts): no sample once he switched them off, his starred fabrics first (search,
    // suggestions and the advisor's cards keep that order among equally good matches)
    try {
      const [{ liveState, current }, { starFirst }] = await Promise.all([import('./shop-state.ts'), import('../core/shop-settings.ts')]);
      const s = (await liveState()) || current();
      if (s) base.products = starFirst((base.products as ProductPublic[]).filter(p => s.samplesOnShop || !p.sample), s.star);
      // the owner's sales running today (Paris) and the Christmas price (core/xmas.ts): the basket and the checkout show the
      // price the server will charge; a Christmas price baked into the pages gives the normal price back after its last day
      // and the Déstockage (core/clearance.ts), which wins over both; a Déstockage baked into the pages gives its prices back
      if (s?.sales?.length || s?.xmas || s?.clearance?.length || (base.products as ProductPublic[]).some(p => p.normalMinor !== undefined || p.clearance)) {
        const [{ effective, salesAsOffers }, { parisDay, markupOf }, { xmasAsOffer }, { clearanceAsOffers }] = await Promise.all([import('../core/offers.ts'), import('../core/pricing.ts'), import('../core/xmas.ts'), import('../core/clearance.ts')]);
        const offers = [...clearanceAsOffers(s?.clearance), ...salesAsOffers(s?.sales), ...xmasAsOffer(s?.xmas, markupOf(s), s?.xmas?.skip)], day = parisDay();
        base.products = (base.products as ProductPublic[]).map(p => p.real ? effective(p, offers, day) : p);
      }
    } catch { /* the baked catalogue */ }
    return base;
  })();
}
export const productHref = (c: { paths: Record<string, string>; fabricSeg: Record<string, string> }, id: string) => {
  const s = c.paths[`${lang()}:${id}`];
  return s ? `/${lang()}/${c.fabricSeg[lang()]}/${s}/` : `/${lang()}/${c.fabricSeg[lang()]}/?id=${encodeURIComponent(id)}`;
};
/** First-touch attribution for this visit (UTM or referrer), kept for the session only. */
export function attribution() {
  let a = null as null | { source: string; medium: string; campaign: string; channel: string };
  try { a = JSON.parse(sessionStorage.getItem('linore.attr') || 'null'); } catch { /* ignore */ }
  if (!a) {
    const q = new URLSearchParams(location.search), ref = document.referrer && !document.referrer.includes(location.host) ? new URL(document.referrer).host : '';
    a = { source: q.get('utm_source') || ref, medium: q.get('utm_medium') || '', campaign: q.get('utm_campaign') || '', channel: channelOf({ source: q.get('utm_source') || '', medium: q.get('utm_medium') || '' }, ref) };
    try { sessionStorage.setItem('linore.attr', JSON.stringify(a)); } catch { /* ignore */ }
  }
  return a;
}
/** The Meta Pixel (client/meta-pixel.ts), fetched only on the live shop's own pages, for a visitor who accepted the
 * advertising category, never on a team device: nobody else downloads a byte of it. */
export function adPixel(f: (m: typeof import('./meta-pixel.ts')) => void) {
  if (!isProd() || !consent.get().marketing || LS.get('team', false) || !document.documentElement.dataset.page) return;
  void import('./meta-pixel.ts').then(f).catch(() => {});
}
const AD_STEPS: readonly string[] = ['view_item', 'add_to_cart', 'begin_checkout'];
/** Record a measurement event only with consent: the shop's own beacon after the audience category, the Meta Pixel after
 * the advertising one (the demonstration shop only builds the Meta copies for its inspector). */
export function track(name: EventName, d: EventData = {}, label = '', x?: Partial<Record<XKey, string | number | undefined>>) {
  const c = consent.get();
  // the live shop: nothing is written before the visitor accepted, and only the consented beacon to the shop's own server
  if (isProd()) {
    if (c.marketing && AD_STEPS.includes(name)) adPixel(m => m.step(name as 'view_item', d));
    if (!c.analytics || LS.get('team', false)) return;
    if (isAdEvent(name) || name === 'sign_up' || document.documentElement.dataset.ev2 !== undefined) beacon(name, label, attribution().channel, xField(x));
    return;
  }
  const id = eventId(`${name}|${Date.now()}|${Math.random()}`);
  const log = LS.get<unknown[]>('events', []);
  const meta = metaPair(name, d, c, { url: location.href, id, time: Date.now() });
  log.push({ at: new Date().toISOString(), name, label, analytics: c.analytics, marketing: c.marketing, meta, path: location.pathname });
  LS.set('events', log.slice(-200));
  if (!c.analytics) return;
  const a = attribution();
  // the shop's own server keeps consented visits (cities, live panel, visit journeys); team devices are left out
  // a step the Worker does not know yet stays in this browser (an older Worker would count it as a page view)
  if (!LS.get('team', false) && (isAdEvent(name) || name === 'sign_up' || document.documentElement.dataset.ev2 !== undefined)) beacon(name, label, a.channel, xField(x));
  const live = LS.get<unknown[]>('live', []);
  live.push({ at: new Date().toISOString(), kind: name, label, path: location.pathname, valueMinor: d.valueMinor, consent: 'analytics', channel: a.channel, team: LS.get('team', false) });
  LS.set('live', live.slice(-500));
}
export function toast(msg: string, action?: { href: string; label: string }) {
  const el = document.getElementById('toast');
  if (!el) return;
  el.textContent = msg;
  if (action) { const a = document.createElement('a'); a.href = action.href; a.textContent = ` ${action.label}`; a.style.color = '#F2E6C9'; el.append(a); el.style.pointerEvents = 'auto'; }
  el.classList.add('show');
  clearTimeout((el as HTMLElement & { _t?: number })._t);
  (el as HTMLElement & { _t?: number })._t = window.setTimeout(() => { el.classList.remove('show'); el.style.pointerEvents = ''; }, 4200);
}
export const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
