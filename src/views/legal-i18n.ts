// The terms of sale, privacy and cookie texts of the legal page in English, Spanish, German, Italian and Arabic (terms v4,
// 22 Dec 2026; owner: « the terms in all six languages »). Each is a translation of the binding French text (legal-text.ts),
// section for section, with the same anchors and the same live spans (the longest cut <span data-cgv-max>, the free-delivery
// words <span data-cgv-free>, both rewritten from the owner's live settings by worker/live-page.ts), and says at its top, in
// its own language, that only the French text is binding, with a link to it. The French text alone is what an order records
// (worker/stripe.ts termsShown, its SHA-256 pinned per version in tests/terms-version.test.ts) and what the order e-mail
// attaches, so a change to the French text is made here too, under the same new version.
// Every fact comes from where the French takes it: BRAND, config/markets.ts (countries, delays, exports), the delivery
// settings (free delivery), config/payment-means.ts (the means), core/cut.ts (the longest cut).
import type { Lang } from '../core/types.ts';
import type { ShopDelivery } from '../core/atelier.ts';
import { BRAND } from '../config/brand.ts';
import { seller } from '../config/legal.ts';
import { MARKETS } from '../config/markets.ts';
import { payMeans, payWallets } from '../config/payment-means.ts';
import { path } from '../config/routes.ts';
import { LANGS } from '../core/i18n.ts';
import { DEFAULT_DELIVERY } from '../core/shipping.ts';
import { CGV_DATE, CGV_VERSION, cgvHtml, cookiesHtml, freeLine, maxMetresText, privacyHtml, type LegalCtx } from './legal-text.ts';
import { AR } from './legal-ar.ts';
import { DE } from './legal-de.ts';
import { EN } from './legal-en.ts';
import { ES } from './legal-es.ts';
import { IT } from './legal-it.ts';

export type Other = Exclude<Lang, 'fr'>;
/** The facts a translation writes, already escaped for HTML (contact and mail are HTML). */
export interface Bits {
  site: string; seller: string; contact: string; mail: string; name: string; email: string; max: string; free: string;
  delays: string; exports: string; means: string; wallets: string; version: string; fr: string; account: string; link: string;
}
export type Service = 'home' | 'relay' | 'home_signature';
/** One language's words: how it joins a list and writes a delay, its free-delivery sentence, and its three texts. */
export interface LegalText {
  /** what goes between the next-to-last and the last item of a list (« and »), spaces included */
  and: (last: string) => string;
  sep: string;
  /** country names as running text writes them where they differ from Intl's (« the Netherlands ») */
  names?: Record<string, string>;
  days: (a: number, b: number) => string;
  groups: string;
  service: Record<Service, string>;
  free: (o: { how: string; where: string; total: string; allFull: boolean }) => string;
  cgv: (b: Bits) => string;
  privacy: (b: Bits) => string;
  cookies: (b: Bits) => string;
}
export const TEXTS: Record<Other, LegalText> = { en: EN, es: ES, de: DE, it: IT, ar: AR };

const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
const intl = (l: Lang) => LANGS[l].intl;
const list = (T: LegalText, xs: string[]) => xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(T.sep)}${T.and(xs[xs.length - 1])}${xs[xs.length - 1]}`;
const region = (l: Other) => { const dn = new Intl.DisplayNames([intl(l)], { type: 'region' }), own = TEXTS[l].names || {}; return (cc: string) => own[cc] || dn.of(cc) || cc; };
const euros = (l: Lang, minor: number) => { const d = minor % 100 ? 2 : 0; return new Intl.NumberFormat(intl(l), { style: 'currency', currency: 'EUR', minimumFractionDigits: d, maximumFractionDigits: d }).format(minor / 100); };

/** The version of the terms in the reader's language: « 22 December 2026 (v4) » (the French one is CGV_VERSION itself). */
export function versionText(l: Lang): string {
  if (l === 'fr') return CGV_VERSION;
  const day = new Intl.DateTimeFormat(intl(l), { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${CGV_DATE}T12:00:00Z`));
  return `${day}${/ \(v\d+\)$/.exec(CGV_VERSION)?.[0] || ''}`;
}
/** The delivery countries and their delays in working days, grouped as the checkout shows them, in the reader's language. */
function delays(l: Other): string {
  const T = TEXTS[l], name = region(l), groups = new Map<string, { d: [number, number]; names: string[] }>();
  for (const m of MARKETS.filter(x => x.active)) {
    const d = (m.methods.find(x => x.id === 'home') || m.methods[0])?.days;
    if (!d) continue;
    const k = `${d[0]}-${d[1]}`, g = groups.get(k) || { d: [d[0], d[1]], names: [] };
    g.names.push(name(m.country));
    groups.set(k, g);
  }
  return [...groups.values()].map(g => `${list(T, g.names)}: ${T.days(g.d[0], g.d[1])}`).join(T.groups);
}
/** The free-delivery rule exactly as the basket applies it, in the reader's language (the French one is legal-text.ts
 * freeLine); nothing when it is off. worker/live-page.ts rewrites the baked words with it from the live settings. */
export function freeLineFor(l: Lang, d: ShopDelivery | undefined): string {
  if (l === 'fr') return freeLine(d);
  const T = TEXTS[l], f = (d || DEFAULT_DELIVERY).settings.free;
  if (!f?.on || !(f.thresholdMinor > 0) || !f.countries?.length) return '';
  const name = region(l);
  const how = f.services?.length && f.services.length < 3 ? ` (${list(T, f.services.map(s => T.service[s as Service] || s))})` : '';
  return esc(T.free({ how, where: list(T, f.countries.map(name)), total: euros(l, f.thresholdMinor), allFull: f.rule === 'all-full-price' }));
}
function bits(c: LegalCtx, labels: { account?: string; cookies?: string } = {}): Bits {
  const l = c.lang as Other, T = TEXTS[l], name = region(l);
  const mail = `<a href="mailto:${esc(BRAND.email)}">${esc(BRAND.email)}</a>`;
  return {
    site: esc(BRAND.siteUrl.replace(/^https?:\/\//, '')), seller: esc(seller(l)), mail, contact: `${mail}${BRAND.phone ? `, ${esc(BRAND.phone)}` : ''}`,
    name: esc(BRAND.tradeName), email: esc(BRAND.email), max: maxMetresText(c.shop?.maxMetres), free: freeLineFor(l, c.delivery),
    delays: esc(delays(l)), exports: esc(list(T, MARKETS.filter(m => m.active && m.export).map(m => name(m.country)))),
    means: esc(payMeans(l)), wallets: esc(payWallets(l)), version: esc(versionText(l)), fr: `${path('fr', 'legal')}#cgv`,
    account: esc(labels.account || ''), link: esc(labels.cookies || ''),
  };
}
/** The terms of sale in the page's language: the binding French text, or its translation. */
export function cgvFor(c: LegalCtx): string {
  return c.lang === 'fr' ? cgvHtml(c) : TEXTS[c.lang as Other].cgv(bits(c));
}
/** The three texts of the legal page (terms of sale, privacy, cookies) in the page's language. `labels`: the account
 * page's and the consent link's names as the page itself shows them (i18n 'acc.title', 'foot.cookies'). */
export function legalTexts(c: LegalCtx, labels: { account: string; cookies: string }): string {
  if (c.lang === 'fr') return `${cgvHtml(c)}\n${privacyHtml()}\n${cookiesHtml()}`;
  const T = TEXTS[c.lang as Other], b = bits(c, labels);
  return `${T.cgv(b)}\n${T.privacy(b)}\n${T.cookies(b)}`;
}
