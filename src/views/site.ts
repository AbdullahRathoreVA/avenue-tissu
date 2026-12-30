// Page templates: pure functions from data to HTML strings, used by the static build.
import { CONSOLE_TAGS } from '../config/consoles.ts';
import type { Lang, MediaItem, ProductPublic, PublicVariant } from '../core/types.ts';
import type { ProductFlags, ShopSettings, ShopItem, ShopState } from '../core/shop-settings.ts';
import { DEFAULT_SHOP_SETTINGS, EVENT_SEASONS, eventFor, favouriteList, panelList, seasonEvent, seasonOpts, shopState, starFirst } from '../core/shop-settings.ts';
import { NO_HEX, coverOf, galleryOf, isIdea, photoOf } from '../core/design.ts';
import { altText, cardMediaHtml, dotsHtml, slidesHtml, thumbsHtml, shownVariant, type MediaLabels } from './media.ts';
import { CRUMBS_LABEL, LANGS, LANG_LIST, colourState, labelColon, pick } from '../core/i18n.ts';
import { money, metres } from '../core/money.ts';
import { maxCutCm, wholeMetres } from '../core/cut.ts';
import { distinctColours } from '../core/colour.ts';
import { FAMILY_PRAISE } from '../core/family-praise.ts';
import { fabricFamily, familyLead, familyPublicName, familyPublicSlug, isPrivateMaterial, isPublicFamily, leadFirst, publicFamiliesIn } from '../core/fabric-family.ts';
import { family, FAMILY_SWATCH } from '../core/colour.ts';
import { weightClass } from '../core/catalog.ts';
import { path, seg, MAT_SLUG, USE_SLUG, MATERIALS, type RouteKey } from '../config/routes.ts';
import { BRAND } from '../config/brand.ts';
import { LEGAL, legalName, contactRows, hostLine, paymentGate } from '../config/legal.ts';
import { freeWords } from '../core/shipping.ts';
import { legalTexts } from './legal-i18n.ts';
import { EVENT_IDS, OFFER_SEASONS, PRIORITY, type EventId } from '../config/events.ts';
import { MOTIF, PICKS, countdownDay, ORNAMENT, ORNAMENT_SVG, type Ornament } from '../config/season-look.ts';
import { cardPrice, offerLabel, shownOn } from '../core/offers.ts';
const buildDay = new Date().toISOString().slice(0, 10);
import { MARKETS } from '../config/markets.ts';
import { tryOnVariant, wearable, sheenOf, clothOf, realBeforeSamples, type TryOnItem, type TryOnVariantIn } from '../core/tryon.ts';
import { horizontal, LIGHT, flower } from '../core/logo.ts';
import { GUIDES, type Guide } from '../data/guides.ts';

import { GARMENTS, SIZES, DEFAULT_SIZE, garmentsOf, orderCm, coverGarment, fabricMinor, lenText, num, plaqueNo, itemNo, panelSecs, type Size, type ShopDelivery } from '../core/atelier.ts';
import type { Garment } from '../core/types.ts';
/** Meta's domain check (Business settings, Brand safety, Domains; meta-tag method), in every page head and the root page; public by design. */
const META_DOMAIN_TAG = '<meta name="facebook-domain-verification" content="musna9tcrq7ipcgv8j7046jmbe93wi">';

export type Tf = (k: string, v?: Record<string, string | number>) => string;
export interface Ctx {
  lang: Lang; t: Tf; mode: 'demo' | 'production'; realCatalogue?: boolean; base: string; products: ProductPublic[]; now: string;
  /** The build day (Paris, or --today=): the in-season family order (leadOf) follows it. */
  day?: string;
  collections: { id: string; name: Partial<Record<Lang, string>>; nav: boolean }[]; productPath: (p: ProductPublic, l: Lang) => string; version: string;
  /** The owner's switches baked into this build (core/shop-settings.ts): samplesOnShop, heroSeconds, season, star/panel flags. */
  shop?: ShopSettings;
  /** True once the Worker's list of visit events carries the Atelier names (contract C5): the pages then send them. */
  events2?: boolean;
  /** The first script of every shop page (stateScript below), set by the build, which also allows its hash in the CSP. */
  stateJs?: string;
  /** The Journal plug-in (contract C3, src/journal/index.ts), when the build found it: without it the shop has no Journal entry. */
  journal?: { home: string; label: string; cards: (limit?: number) => JournalCard[]; forProduct: (p: ProductPublic, limit?: number) => JournalCard[] };
  /** The Déstockage menu entry as baked (core/clearance.ts clearanceShown): shown, or there and hidden until the live state shows it. */
  dstShown?: boolean;
  /** The model panel's seconds as baked (core/atelier.ts panelSecs of the baked shop state). */
  panelSecs?: number;
  /** The shop forms plug-in (contract C4, src/views/contact.ts), when the build found it. Each returns HTML. */
  forms?: { contactForm: () => string; newsletterForm: () => string; formsPrivacy: () => string };
  /** The demonstration build's line about the shop on the legal page (config/demo-note.ts), given by the build in demo
   * mode only; the live shop has none. */
  demoLine?: string;
  /** The delivery configuration baked into this build (contract C2, /data/delivery.json). While `confirmed` is not true
   * no postage figure, total, ladder or parcel bar is drawn on any page. */
  delivery?: ShopDelivery;
  /** At least one fabric really sells at the Christmas price today (its cost checked; research-4dec/CHRISTMAS_PRICE.md
   * §2.1): every price then says « TTC » and the price terms (row 2, and row 3 while payment is not live) show. */
  xmasLive?: boolean;
}
export type JournalCard = { id: string; href: string; title: string; excerpt: string; minutes: number; date: string; image?: { src: string; w: number; h: number; alt: string; idea: boolean } };
/** Products the owner flagged in the admin, in shop order: star = the shop's main places (home picks, top of all fabrics),
 * panel = the home model panel. Extension point for the model-panel hero (it reads flagged(c, 'panel') and c.shop.heroSeconds). */
export const flagged = (c: Pick<Ctx, 'products' | 'shop'>, k: keyof ProductFlags) => c.products.filter(p => c.shop?.flags[p.id]?.[k]);
/** Starred products first, the rest in their usual order (real fabrics before the samples). */
export const starredFirst = (ps: ProductPublic[], c: Pick<Ctx, 'shop'>) => starFirst(ps, Object.keys(c.shop?.flags || {}).filter(id => c.shop!.flags[id].star));
/** ' data-sample="1"' on a menu entry, tile, filter or row that only the sample fabrics fill: hidden at once when the owner
 * switches them off (html.no-samples, see stateScript). Nothing when a real fabric fills it too, or when samples are off. */
const sampleOnly = (c: Pick<Ctx, 'products'>, has: (p: ProductPublic) => boolean) => c.products.some(p => p.sample && has(p)) && !c.products.some(p => !p.sample && has(p)) ? ' data-sample="1"' : '';
export interface PageMeta { title: string; desc: string; path: string; alternates: Partial<Record<Lang, string>>; xdefault?: string; jsonld?: unknown[]; noindex?: boolean; page: string; og?: string; extraHead?: string }

export const clip = (s: string, n = 158, pad = '') => { if (pad && s.length < 70) s = `${s} ${pad}`; s = s.replace(/\s+/g, ' ').trim(); return s.length <= n ? s : s.slice(0, s.lastIndexOf(' ', n - 1)).replace(/[,;:·-]+$/, '') + '…'; };
export const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
const intl = (l: Lang) => LANGS[l].intl;
export const price = (minor: number, c: Ctx, unit?: 'm' | 'piece') =>
  `<bdi><span class="price" data-eur="${minor}"${unit ? ` data-unit="${unit}"` : ''}>${esc(money(minor, 'EUR', intl(c.lang)))}</span>${unit ? `<span class="unit">${c.t(unit === 'm' ? 'card.perm' : 'card.piece')}${c.xmasLive ? ` ${c.t('cart.vat')}` : ''}</span>` : ''}</bdi>`;
export const comp = (p: ProductPublic, c: Ctx) => p.composition.map(([f, n]) => `${new Intl.NumberFormat(intl(c.lang)).format(n)} % ${c.t(`fib.${f}`)}`).join(', ');
export const swatchUrl = (variantId: string) => `/img/sw/${variantId}.svg`;
const icon = (name: string) => `<svg class="ic" aria-hidden="true" focusable="false"><use href="#i-${name}"/></svg>`;
// the icon set itself, once per page (set by the build): works on every browser, no extra request
let SPRITE = '';
// the logo's seasonal ornaments (config/season-look.ts) travel with the icon sprite, one symbol each
const ORN_KINDS = Object.keys(ORNAMENT_SVG) as Ornament[];
export const setSprite = (svg: string) => { SPRITE = svg.replace(/<\/svg>\s*$/, `${ORN_KINDS.map(k => `<symbol id="i-orn-${k}" viewBox="0 0 64 56">${ORNAMENT_SVG[k]}</symbol>`).join('')}</svg>`); };
/** The logo with its seasonal ornament (owner, 4 Dec 2026: « where A-T is written, it should wear a Christmas hat »): every
 * ornament is in the page, the first-paint script's season class (html.ev-<id>) shows the one of the season, and
 * html.orn-off (the owner's switch on the Seasons page) hides it. */
export const logoMark = (svg: string) => `<span class="logo-mk">${svg}${ORN_KINDS.map(k => `<svg class="logo-orn o-${k}" aria-hidden="true" focusable="false"><use href="#i-orn-${k}"/></svg>`).join('')}</span>`;
export const nameOf = (p: ProductPublic, l: Lang) => pick(p.name, l);
// ---------- real catalogue helpers (WS1): names typed by the owner, photos and model pictures per colourway ----------
/** A dictionary label, or the owner's own word when the dictionary has none (a raw key is never shown). */
const label = (c: Ctx, key: string, raw: string) => { const s = c.t(key); return s === key ? raw : s; };
export const colourOf = (v: PublicVariant, c: Ctx) => v.colourName ? pick(v.colourName, c.lang) : c.t(`cn.${v.colour}`);
export const typeOf = (p: ProductPublic, c: Ctx) => p.type ? label(c, `type.${p.type}`, p.type) : '';
/** A material's public name; '' for a material the shop never names in public (« Privmat », core/fabric-family.ts). */
/** The material named on a page. « Soie » is a fibre name: it is written as the MATERIAL only when the composition is
 * confirmed and holds silk; a fabric merely stated as silk shows its weave (satin) instead (final test, 23 Dec 2026). */
const silkKnown = (p: Partial<Pick<ProductPublic, 'composition' | 'compositionConfirmed'>>) => !!p.compositionConfirmed && !!p.composition?.some(([f]) => f === 'silk');
export const shownMaterial = (p: Pick<ProductPublic, 'material'> & Partial<Pick<ProductPublic, 'composition' | 'compositionConfirmed'>>) => p.material === 'silk' && !silkKnown(p) ? 'satin' : p.material;
export const materialOf = (p: Pick<ProductPublic, 'material'> & Partial<Pick<ProductPublic, 'composition' | 'compositionConfirmed'>>, c: Ctx) => p.material && !isPrivateMaterial(p.material) ? label(c, `mat.${shownMaterial(p)}`, shownMaterial(p)) : '';
export const patternOf = (p: Pick<ProductPublic, 'pattern'>, c: Ctx) => p.pattern ? label(c, `pat.${p.pattern}`, p.pattern) : '';
/** The colour family a colourway counts for in filters (a light ground with a coloured motif counts for the motif). */
// a real colour saved without its colour (core/design.ts NO_HEX) belongs to no colour family: no filter files it under grey
export const familyOf = (p: ProductPublic, v: PublicVariant) => p.real && v.hex?.toUpperCase() === NO_HEX ? '' : family(p.real ? v.hex : v.hex2 && v.hex2 !== '#FFFFFF' && family(v.hex) === 'white' ? v.hex2 : v.hex);
export const priceOfVariant = (p: ProductPublic, v: PublicVariant) => v.priceMinor ?? p.priceMinor;
export const defaultVariant = (p: ProductPublic) => shownVariant(p);
const hasMedia = (p: ProductPublic) => p.variants.some(v => !!v.media?.length);
/** The colourway a card or a tile shows (samples keep their first colour, as before). */
const cardVariant = (p: ProductPublic) => p.real || hasMedia(p) ? defaultVariant(p) : p.variants[0];
export const mediaLabels = (c: Ctx): MediaLabels => ({ idea: c.t('card.idea'), photo: c.t('card.photo'), drawing: c.t('card.drawing') });
export const altOf = (p: ProductPublic, v: PublicVariant, m: MediaItem, c: Ctx) => altText(nameOf(p, c.lang), colourOf(v, c), m, c.t);
/** The listing page of a material, or all fabrics when the shop has no page for that word. */
const matPath = (l: Lang, m: string) => MAT_SLUG[m] ? path(l, 'fabrics', MAT_SLUG[m][l]) : path(l, 'fabrics');
/** A picture standing for a product in a tile or a seasonal card: its cover (the model), else its drawn swatch. */
const tileImg = (p: ProductPublic) => { const v = cardVariant(p), m = coverOf(p, v); return m ? (m.thumb || m).src : swatchUrl(v.id); };

/** Ownership checks of the search consoles (Google Search Console URL-prefix property https://avenuetissu.com/, Bing
 * Webmaster Tools), on every page of the real shop; public by design, and kept after verification as both consoles ask. */
const CONSOLES = CONSOLE_TAGS;

export function selvedge(p: ProductPublic, c: Ctx, v?: PublicVariant, also: ProductPublic[] = []): string {
  const ws = also.filter(q => q.widthCm).map(q => cmU(q.widthCm!, c.lang));
  const parts = p.real ? [typeOf(p, c), p.widthCm ? `${cmU(p.widthCm, c.lang)}` : '', ws.length ? c.t('card.alsoWidth', { w: ws.join(', ') }) : ''].filter(Boolean)
    : p.material === 'notions' ? [c.t(`type.${p.type}`)] : [comp(p, c), p.widthCm ? `${cmU(p.widthCm, c.lang)}` : '', p.gsm ? `${p.gsm} g/m²` : ''].filter(Boolean);
  return `<p class="selvedge" aria-label="${esc(c.t('pdp.facts'))}"><span class="dots" aria-hidden="true">${(v ? [v, ...p.variants.filter(x => x !== v)] : p.variants).slice(0, 6).map(x => `<i style="--c:${p.real ? x.hex : x.hex2 || x.hex}"></i>`).join('')}</span><span>${esc(parts.join(' · '))}</span></p>`;
}
/** Lengths to order for each garment a fabric suits, by size (S to XXL), in cm: the page shows one, the browser the others. */
export const sewTable = (p: ProductPublic): Partial<Record<Garment, number[]>> => p.unit === 'm' ? Object.fromEntries(garmentsOf(p).map(g => [g, SIZES.map(z => orderCm(p, g, z))])) : {};
const garmentLabel = (g: Garment, c: Pick<Ctx, 't'>) => c.t(`at.g.${g}`);
/** The small numbered plaque of a real fabric ("N° 6"), from its item number. */
export const plaque = (p: Pick<ProductPublic, 'ref' | 'real'>, c: Pick<Ctx, 't'>) => { const n = p.real ? plaqueNo(p.ref) : null; return n ? `<span class="at-plaque">${num(c.t('at.no', { n }))}</span>` : ''; };
/** The picture area of a card: the model of the shown colourway (marked "Sewing idea") with the real photo second; a
 * sample without pictures keeps its drawn swatch. */
function cardMedia(p: ProductPublic, c: Ctx, href: string, eager?: boolean, v = cardVariant(p)): string {
  return cardMediaHtml(p, v, href, mediaLabels(c), eager) || `<a class="card-media pinked" href="${href}" tabindex="-1" aria-hidden="true"><img src="${swatchUrl(v.id)}" alt="" width="400" height="400" ${eager ? 'fetchpriority="high"' : 'loading="lazy" decoding="async"'}></a>`;
}
export function card(p: ProductPublic, c: Ctx, opts: { eager?: boolean; /** one colour of the fabric: its picture, its name and a link to it */ v?: PublicVariant; /** the same colour in other widths (listingItems) */ also?: ProductPublic[] } = {}): string {
  // a colour card (Owner's colour cards, 17 Dec 2026) is about its colour: its stock, its colour family for the filter, the
  // Déstockage only when it covers that colour, and a link that always names the colour (the fabric's first colour too, so the
  // page opens on it even if it sold out after the build); the shell's address already has a query (?id=), hence '&'
  const v = opts.v || cardVariant(p), base = c.productPath(p, c.lang), href = opts.v ? `${base}${base.includes('?') ? '&' : '?'}v=${opts.v.id}` : base, name = opts.v ? `${nameOf(p, c.lang)} · ${colourOf(opts.v, c)}` : nameOf(p, c.lang);
  // its price as the basket charges it, one rule with the live page (core/offers.ts cardPrice); a fabric card keeps the price
  // of the colour it shows
  const vs = opts.v ? [opts.v] : p.variants, cp = cardPrice(p, opts.v), dst = cp.clearance, was = cp.was;
  const stock = vs.every(x => x.stock === 'out') ? 'out' : vs.some(x => x.stock === 'low') ? 'low' : 'in';
  const fams = [...new Set(vs.map(x => familyOf(p, x)))];
  const shown = opts.v ? cp.shown : priceOfVariant(p, v);
  // facts a real fabric does not state stay empty, so no filter can match them by accident
  const data = p.real
    ? `data-id="${p.id}"${opts.v ? ` data-vid="${opts.v.id}"` : ''}${opts.also?.length ? ` data-also="${opts.also.map(q => q.id).join(' ')}"` : ''} data-real="1" data-fam="${esc(fabricFamily(p))}" data-mat="${esc(p.material)}"${shownMaterial(p) !== p.material ? ` data-mat-as="${esc(shownMaterial(p))}"` : ''} data-pat="${p.pattern}" data-uses="${p.uses.join(' ')}" data-col="${fams.join(' ')}" data-price="${shown}" data-offer="${cp.offer}"${p.normalMinor ? ' data-normal="1"' : ''}${dst ? ` data-dst="${dst.minor}:${(dst.colours || []).join(',')}"` : ''} data-gsm="${p.gsm || ''}" data-w="${p.widthCm}" data-st="${p.stretchPct > 0 ? 1 : ''}" data-op="${p.opacity || ''}" data-season="${p.seasons.join(' ')}" data-new="${p.isNew ? 1 : 0}" data-drape="${p.drape || ''}" data-stock="${stock}" data-created="${p.createdAt}"`
    : `data-id="${p.id}" data-mat="${p.material}"${shownMaterial(p) !== p.material ? ` data-mat-as="${shownMaterial(p)}"` : ''} data-pat="${p.pattern}" data-uses="${p.uses.join(' ')}" data-col="${fams.join(' ')}" data-price="${p.priceMinor}" data-offer="${p.offer?.id || ''}" data-gsm="${p.gsm}" data-w="${p.widthCm}" data-st="${p.stretchPct > 0 ? 1 : 0}" data-op="${p.opacity}" data-season="${p.seasons.join(' ')}" data-new="${p.isNew ? 1 : 0}" data-drape="${p.drape}" data-stock="${stock}" data-created="${p.createdAt}"`;
  // data-real / data-sample: hooks for the live switches (a sample card can be hidden at once when the owner turns samples off)
  return `<article class="card${p.real ? ' card-real' : ''}" ${data}${p.sample ? ' data-sample="1"' : ''}>
${cardMedia(p, c, href, opts.eager, v)}
<div class="card-body"><div class="card-badges">${p.sample ? `<span class="badge badge-sample" title="${esc(c.t('card.sampleTitle'))}">${esc(c.t('card.sample'))}</span>` : ''}${p.isNew ? `<span class="badge">${esc(c.t('card.new'))}</span>` : ''}${was ? `<span class="badge badge-offer">−${p.offer?.id === 'destockage' ? p.offer.pct : Math.round(100 - shown * 100 / was)} %</span>` : ''}${stock === 'low' ? `<span class="badge badge-low">${esc(c.t('card.low'))}</span>` : ''}${stock === 'out' ? `<span class="badge badge-out">${esc(c.t(p.comingBack ? 'card.soon' : 'card.out'))}</span>` : ''}</div>
<h3 class="card-title"><a href="${href}">${esc(name)}</a></h3>
<p class="card-price">${price(shown, c, p.unit)}${was ? ` <s class="was" title="${esc(c.t('card.was'))}">${price(was, c)}</s>` : ''}</p>${dstLine(p, c, opts.v)}
<p class="card-meta">${plaque(p, c)}<span class="sr"> · </span>${esc(c.t('card.colours', { n: p.variants.length }))}</p>${selvedge(p, c, opts.v, opts.also)}</div>
</article>`;
}
/** The Déstockage label of a card (core/clearance.ts), with the price of its colours when only some are in it. */
const dstLine = (p: ProductPublic, c: Ctx, v?: PublicVariant) => !p.clearance || (v && p.clearance.colours && !p.clearance.colours.includes(v.id)) ? '' : `<p class="card-dst"><span class="badge badge-dst">${esc(c.t('dst.name'))}</span>${p.clearance.colours && !v ? ` ${esc(c.t('dst.cardSome', { n: String(p.clearance.colours.length) }))} ${price(p.clearance.minor, c, p.unit)}` : ''}</p>`;
export const grid = (ps: (ProductPublic | ListItem)[], c: Ctx, eagerFirst = false) => `<div class="grid">${ps.map((x, i) => { const it: ListItem = 'variants' in x ? { p: x } : x; return card(it.p, c, { eager: eagerFirst && i < 2, v: it.v, also: it.also }); }).join('')}</div>`;

/** A page's <title> within the 70 characters search results show (daily SEO run, 19 Dec 2026): a title that would run over
 *  drops the « · Avenue Tissu » ending (the name stays in og:site_name and the organisation data); words are never cut. */
/** The meta description as results show it: within 170 characters, a longer one ends at a word with « … ». Structured
 *  data that repeats the description uses the same (the Journal's Article). */
export const metaDesc = (d: string) => d.length > 170 ? clip(d, 160) : d;
export const fitTitle = (t: string, max = 70) => {
  const end = ` · ${BRAND.name}`;
  if (t.length <= max) return t;
  const bare = t.endsWith(end) ? t.slice(0, -end.length) : t;
  if (bare.length <= max) return bare;
  // a headline with a subtitle keeps its head (« Guide to the Cherries print: what to sew… », daily SEO run of 20 Dec 2026);
  // the page's h1 and description keep the whole headline
  const m = bare.match(/^(.{15,}?)\s?:\s/);
  if (!m) return bare;
  const head = m[1].trim();
  return head.length + end.length <= max ? head + end : head;
};
function head(m: PageMeta, c: Ctx): string {
  // and a description within the 170 characters results show: a longer one ends at a word with « … »
  m = { ...m, title: fitTitle(m.title), desc: metaDesc(m.desc) };
  const l = c.lang, abs = (p: string) => `${c.base}${p}`;
  const alts = Object.entries(m.alternates).map(([k, v]) => `<link rel="alternate" hreflang="${k}" href="${abs(v!)}">`).join('');
  const robots = (c.mode === 'demo' || m.noindex ? '<meta name="robots" content="noindex, nofollow">' : '<meta name="robots" content="index, follow, max-image-preview:large">') + (c.mode === 'production' ? CONSOLES : '');
  // two self-hosted font files for the Latin-script languages (design system, section 3); Arabic uses the device's own faces
  const fonts = l === 'ar' ? '' : ['figtree-var', 'cormorant-garamond-600'].map(f => `<link rel="preload" href="/fonts/${f}.woff2" as="font" type="font/woff2" crossorigin>`).join('');
  const ld = (m.jsonld || []).map(j => `<script type="application/ld+json">${JSON.stringify(j).replace(/</g, '\\u003c')}</script>`).join('');
  return `<!doctype html><html lang="${l}" dir="${LANGS[l].dir}" data-page="${m.page}"${c.realCatalogue ? ' data-catalogue="real"' : ''}${c.events2 ? ' data-ev2' : ''}${c.mode === 'production' ? ' data-site="production"' : ''}><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${esc(m.title)}</title><meta name="description" content="${esc(m.desc)}">${META_DOMAIN_TAG}${robots}<link rel="canonical" href="${abs(m.path)}">${alts}${m.xdefault ? `<link rel="alternate" hreflang="x-default" href="${abs(m.xdefault)}">` : ''}
<meta property="og:type" content="${m.page === 'product' ? 'product' : 'website'}"><meta property="og:site_name" content="${BRAND.name}"><meta property="og:title" content="${esc(m.title)}"><meta property="og:description" content="${esc(m.desc)}"><meta property="og:url" content="${abs(m.path)}"><meta property="og:locale" content="${LANGS[l].og}"><meta property="og:image" content="${abs(m.og || '/brand/og-default.png')}"><meta name="twitter:card" content="summary_large_image"><meta name="twitter:image" content="${abs(m.og || '/brand/og-default.png')}">
<meta name="theme-color" content="#F9F1EE"><link rel="icon" href="/brand/favicon.svg" type="image/svg+xml"><link rel="icon" href="/brand/favicon-32.png" sizes="32x32"><link rel="apple-touch-icon" href="/brand/apple-touch-icon.png"><link rel="manifest" href="/site.webmanifest">
${fonts}<link rel="stylesheet" href="/css/site.css?v=${c.version}">
<link rel="modulepreload" href="/js/client/site.js?v=${c.version}">${m.extraHead || ''}${c.stateJs && !c.realCatalogue ? `<style id="ln-star">${starCss(bakedState(c).star)}</style><script>${c.stateJs}</script>` : ''}${ld}<script type="module" src="/js/client/site.js?v=${c.version}"></script></head>`;
}
function langMenu(m: PageMeta, c: Ctx): string {
  return `<div class="pick" data-pick="lang"><button type="button" class="pick-btn" aria-haspopup="true" aria-expanded="false">${icon('globe')}<span class="sr">${esc(c.t('lang'))} </span><span>${c.lang.toUpperCase()}</span></button>
<ul class="pick-list" role="list">${LANG_LIST.map(l => `<li><a href="${m.alternates[l] || path(l)}?lang=${l}" hreflang="${l}" lang="${l}" data-setlang="${l}"${l === c.lang ? ' aria-current="true"' : ''}>${LANGS[l].name}</a></li>`).join('')}</ul></div>
<div class="pick" data-pick="cur"><button type="button" class="pick-btn" aria-haspopup="true" aria-expanded="false"><span class="sr">${esc(c.t('currency'))} </span><span data-cur-label>EUR €</span></button>
<ul class="pick-list" role="list"><li><button type="button" data-setcur="EUR">EUR €</button></li><li><button type="button" data-setcur="USD">USD $</button></li></ul></div>`;
}
/** A product's family when it has a public name (owner's resolution of 4 Dec 2026), else ''. */
export const publicFamilyOf = (p: ProductPublic, c: Pick<Ctx, 'shop'>) => { const k = fabricFamily(p); return k && isPublicFamily(k, c.shop?.families, p.familyName) ? k : ''; };
/** The small round picture of a fabric in the menus: the small copy of its colourway's « Le tissu » picture (the
 * code-made bolt the card and the product page show; never a model picture), loaded only when the menu opens, its middle
 * shown (the CSS zooms in on the fabric). A fabric without that picture shows its colour as a dot. A real fabric's
 * picture carries its id, which the live overlay reads (client/live-catalogue.ts overlayMenus); a sample's does not. */
export function tissuPic(p: ProductPublic): string {
  const v = cardVariant(p), ph = (v.media || []).find(m => m.kind === 'photo'), s = ph && (ph.swatch || ph.thumb || ph), id = p.real ? ` data-id="${esc(p.id)}"` : '';
  return s ? `<span class="tissu-pic"${id}><img src="${esc(s.src)}" alt="" width="${s.w}" height="${s.h}" loading="lazy" decoding="async"></span>` : `<i class="tissu-dot"${id} style="--c:${esc(v.hex)}" aria-hidden="true"></i>`;
}
/** How many small pictures a family shows in the menus (Owner, 10 Dec 2026: « 2 or 3 of its designs »). */
export const FAMILY_PICS = 3;
/** The families that lead the shop on the build day (the owner's order per season, core/fabric-family.ts familyLead; winter
 * and Christmas: velours first). The live state (ShopState.lead) reorders the menus after a change (client/site.ts). */
export const leadOf = (c: Pick<Ctx, 'shop'> & { day?: string }, day = /^\d{4}-\d{2}-\d{2}$/.test(c.day || '') ? c.day! : buildDay) => familyLead(day, c.shop?.familyOrder, seasonEvent(c.shop?.season ?? 'auto', day, seasonOpts(c.shop || null, day)));
/** The leading families' fabrics as several different colours (owner, 12 Dec 2026: « in winter velvet leads every curated
 * place in several colours, each with its own bolt and name, each linking to its colour, never one family card »): the
 * colours on sale with their own picture, the most different first (core/colour.ts distinctColours), fabric by fabric in
 * the lead's order, at most n. It follows the season engine (leadOf), so spring brings its own families by itself. */
export function leadColours(c: Ctx, n: number, lead = leadOf(c)): { p: ProductPublic; v: PublicVariant }[] {
  if (!lead.length) return [];
  const ps = leadFirst(c.products.filter(p => p.real && p.status === 'published' && lead.includes(fabricFamily(p))), fabricFamily, lead);
  return ps.flatMap(p => { const vs = p.variants.filter(v => v.stock !== 'out' && photoOf(v)), d = defaultVariant(p); return distinctColours(vs, vs.length, vs.includes(d) ? d : vs[0]).map(v => ({ p, v })); }).slice(0, n);
}
/** How many colours of the leading family the hero and « Our top picks » show, and with « This week's selection ». */
const HOME_COLOURS = 3, PICK_COLOURS = 9, CHIP_COLOURS = 6, CHIPS = 9;
/** How many colours of every other plain fabric « This week's selection » shows (Owner's colour cards, 17 Dec 2026). */
const PICK_PLAIN = 4;
/** Plain fabrics, one colour all over (velvet, satin, poplin): pattern 'solid', or one of these families when the design
 * gave no pattern (a fabric entered in the admin before it asked « uni ou imprimé »). A printed satin keeps its pattern. */
const PLAIN_FAMILIES = ['velours', 'satin', 'popeline'];
export const isPlain = (p: ProductPublic) => !!p.real && (p.pattern === 'solid' || (!p.pattern && PLAIN_FAMILIES.includes(fabricFamily(p))));
export type ListItem = { p: ProductPublic; v?: PublicVariant; also?: ProductPublic[] };
/** The cards of a list (Owner, 17 Dec 2026: « the plain colours each on their own on the main pages; prints as now »): a print
 * is one card, its colourways on its page; a plain fabric is one card per colour that has its picture, in the fabric's own
 * order, each opening the fabric on that colour. One colour sold in two widths of a family (Popeline 110 cm and 150 cm carry
 * the same 23 colours, with the same pictures) is one card, of the width listed first, saying the other width. */
/** A name compared across widths: accents, case and spaces aside (« Écru » and « ecru  » are one name). */
const norm = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ').trim().toLowerCase();
/** One colour's name, the same in every width of a fabric (its French name, else its code). */
const colourKey = (v: PublicVariant) => norm(v.colourName ? pick(v.colourName, 'fr') : v.colour || v.id);
/** One plain fabric whatever its width (Popeline 110 cm and 150 cm): its family, its material and its French name without the
 * width. Another fabric of the family (a second satin, review of 18 Dec 2026) never shares it. */
const fabricKey = (p: ProductPublic) => `${fabricFamily(p)}|${p.material}|${norm(pick(p.name, 'fr')).replace(/\b\d{2,3} ?cm\b/g, '').replace(/\s+/g, ' ').trim()}`;
/** One colour of one plain fabric in any of its widths (client/live-catalogue.ts keeps a colour from showing twice with it). */
export const widthKey = (p: ProductPublic, v: PublicVariant) => `${fabricKey(p)}|${colourKey(v)}`;
/** The colours a colour card stands for: its own and the same colour in the other widths it shows (data-also). The live
 * page keeps the card in stock while one of them is (client/live-catalogue.ts cardStock, review of 18 Dec 2026). */
export const cardColours = (p: ProductPublic, v: PublicVariant, also: readonly ProductPublic[]) =>
  [v, ...also.flatMap(q => q.variants.filter(x => widthKey(q, x) === widthKey(p, v)))];
/** The same plain fabric in its other widths (Popeline 110 and 150 cm), each with, for every colour of p, that colour there:
 * the product page's width link opens on the colour being looked at (client/pdp.ts keeps it in step). */
export function otherWidths(p: ProductPublic, ps: readonly ProductPublic[]): { q: ProductPublic; map: Record<string, string> }[] {
  if (!isPlain(p) || !p.widthCm) return [];
  return ps.filter(q => q !== p && isPlain(q) && fabricKey(q) === fabricKey(p) && q.widthCm && q.widthCm !== p.widthCm).map(q => {
    const by = new Map(q.variants.map(w => [colourKey(w), w.id]));
    return { q, map: Object.fromEntries(p.variants.flatMap(v => { const w = by.get(colourKey(v)); return w ? [[v.id, w]] : []; })) };
  });
}
export function listingItems(ps: readonly ProductPublic[]): ListItem[] {
  const out: ListItem[] = [], first = new Map<string, ListItem>();
  for (const p of ps) {
    // a plain fabric none of whose colours has its picture yet stays one card with its drawn swatch, as before the colour cards
    // (review of 18 Dec 2026: it had vanished from every list)
    if (!isPlain(p) || !p.variants.some(v => photoOf(v))) { out.push({ p }); continue; }
    for (const v of p.variants) {
      if (!photoOf(v)) continue;
      const key = widthKey(p, v), f = first.get(key);
      if (f && f.p !== p && f.p.widthCm !== p.widthCm) {
        // the card leads with a width that has the colour: sold out in 110 cm and in stock in 150 cm, it is the 150 cm card
        // saying « aussi en 110 cm », in stock, in the « in stock » filter and on the home row (review of 18 Dec 2026)
        if (f.v!.stock === 'out' && v.stock !== 'out') { f.also = [f.p, ...(f.also || []).filter(q => q !== p)]; f.p = p; f.v = v; }
        else if (!f.also?.includes(p)) (f.also ||= []).push(p);
        continue;
      }
      const it: ListItem = { p, v };
      if (!f) first.set(key, it);
      out.push(it);
    }
  }
  return out;
}
/** At most n colour cards per fabric family (two widths of poplin share them), the most different on sale (core/colour.ts
 * distinctColours), in the list's order: the home's sideways row would bury the prints under 70 colours. A family with every
 * colour sold out keeps one card saying so, as its fabric's card did before the colour cards (review of 18 Dec 2026). */
export function fewColours(items: ListItem[], n: number): ListItem[] {
  const keep = new Set<PublicVariant>(), fams = new Map<string, ListItem[]>();
  for (const x of items) if (x.v) fams.set(fabricFamily(x.p), [...(fams.get(fabricFamily(x.p)) || []), x]);
  for (const xs of fams.values()) {
    const d = defaultVariant(xs[0].p), on = xs.filter(x => x.v!.stock !== 'out').map(x => x.v!);
    if (!on.length) { keep.add((xs.find(x => x.v === d) || xs[0]).v!); continue; }
    for (const v of distinctColours(on, Math.min(n, on.length), on.includes(d) ? d : on[0])) keep.add(v);
  }
  return items.filter(x => !x.v || keep.has(x.v));
}
/** A family's fabrics in the order the menus show their pictures: by number (N° …), the real ones first. */
export const byNumber = (ps: ProductPublic[]) => ps.map((p, i) => ({ p, i, n: (p.real && plaqueNo(p.ref)) || Infinity })).sort((a, b) => a.n - b.n || a.i - b.i).map(x => x.p);
// The « Tissu » lists of the drop-down and the phone menu (Owner, 10 Dec 2026, replacing the list of every fabric of
// 5 Dec): each fabric family that has a product and a public name, once, in Owner's order (core/fabric-family.ts), in the
// page's language, with small round pictures of 2 or 3 of its fabrics, leading to its page with all its designs. Then,
// when the sample fabrics are on, their materials, marked as samples (they have no family). Any number of families.
function tissuBlock(c: Ctx, withLoose = true): string {
  const names = c.shop?.families, fams = leadFirst(publicFamiliesIn(c.products, names), f => f.key, leadOf(c)), taken = new Set(fams.map(f => familyPublicSlug(f.key, c.lang, names, f.typed)));
  const loose = !withLoose ? [] : MATERIALS.filter(m => MAT_SLUG[m] && !isPrivateMaterial(m) && !taken.has(MAT_SLUG[m][c.lang]) && c.products.some(p => !publicFamilyOf(p, c) && p.material === m));
  const entry = (f: { key: string; typed: string }) => {
    const pics = byNumber(c.products.filter(p => fabricFamily(p) === f.key && p.status === 'published')).slice(0, FAMILY_PICS).map(tissuPic).join('');
    return `<li class="tissu-fam" data-fam="${esc(f.key)}"${sampleOnly(c, p => fabricFamily(p) === f.key)}><a href="${path(c.lang, 'fabrics', familyPublicSlug(f.key, c.lang, names, f.typed))}"><span class="tissu-pics">${pics}</span><span class="tissu-fname">${esc(familyPublicName(f.key, c.lang, names, f.typed))}</span></a></li>`;
  };
  return `<div class="tissu" data-tissu>${fams.length ? `<ul role="list" class="tissu-fams">${fams.map(entry).join('')}</ul>` : ''}`
    + (loose.length ? `<ul role="list" class="tissu-list tissu-loose">${loose.map(m => `<li${sampleOnly(c, p => p.material === m)}><a href="${path(c.lang, 'fabrics', MAT_SLUG[m][c.lang])}">${esc(materialOf({ material: m }, c))}</a></li>`).join('')}</ul>` : '') + '</div>';
}
/** The Tissus drop-down: the fabrics only (each family, then its fabrics), all fabrics, and the 3D Studio box. It sits
 * in the Tissus item, right after its link, so the keyboard reaches it before the rest of the bar (client/site.ts). */
function megaMenu(c: Ctx): string {
  const l = c.lang, t = c.t;
  return `<div class="mega" id="mega-fabrics" hidden><div class="mega-inner">
<div class="mega-fabrics">${tissuBlock(c)}<p class="mega-all"><a href="${path(l, 'fabrics')}">${esc(t('nav.all'))}</a></p></div>
<div class="mega-feature"><p class="mega-h">${esc(t('nav.studio'))}</p><p>${esc(t('home.studio.text'))}</p><a class="btn btn-ghost" href="${path(l, 'studio')}">${esc(t('home.studio.cta'))}</a></div>
</div></div>`;
}
// The seasons whose line is in the page, in priority order (the first-paint script shows the first one whose dates hold
// the day, so the order is the priority of config/events.ts): every season the owner did not switch off, its occurrence
// on now or next (so the admin's choice and ?event= previews show without a rebuild). The offer seasons only come with a
// real reduction (seasonLines).
export function seasonEvents(c: Pick<Ctx, 'shop'>) {
  const today = new Date().toISOString().slice(0, 10), o = seasonOpts(c.shop || null);
  return [...EVENT_IDS].sort((a, b) => PRIORITY[a] - PRIORITY[b]).filter(id => !(o.off || []).includes(id)).flatMap(id => { const e = eventFor(id, today, o); return e ? [e] : []; });
}
/** What each season may honestly say: the calendar seasons name no fabric the shop does not sell; Black Friday and the
 * sales exist only when a price really dropped, and go with the sample fabrics when only samples carry a reduction. */
export function seasonLines(c: Ctx) {
  const t = c.t, l = c.lang, ps = c.products.filter(p => p.status === 'published' && p.material !== 'notions');
  const sale = ps.filter(p => p.compareAtMinor && p.compareAtMinor > p.priceMinor), realSale = sale.some(p => !p.sample), realAny = ps.some(p => !p.sample);
  const pct = Math.max(0, ...sale.map(p => Math.round((1 - p.priceMinor / p.compareAtMinor!) * 100)));
  const fetes = ps.some(p => !p.sample && p.collections.includes('fetes'));
  const offer: Partial<Record<EventId, [string, string, boolean] | undefined>> = {
    blackfriday: sale.length ? [t('tick.bf', { p: pct }), path(l, 'collections', 'black-friday'), !realSale] : undefined,
    sales: sale.length ? [t('tick.sales'), path(l, 'fabrics'), !realSale] : undefined,
    summersales: sale.length ? [t('tick.summersales'), path(l, 'fabrics'), !realSale] : undefined,
  };
  return seasonEvents(c).flatMap(e => {
    const x = OFFER_SEASONS.includes(e.id) ? offer[e.id] : [t(`at.rib.${e.id}`), e.id === 'christmas' && fetes ? path(l, 'collections', 'fetes') : path(l, 'fabrics'), !realAny] as [string, string, boolean];
    return x ? [{ id: e.id, from: e.from, to: e.to, text: x[0], href: x[1], sample: x[2], day: countdownDay(e) }] : [];
  });
}
/** The attributes the first-paint script reads to show the message of the season that is on. */
export const seasonAttrs = (e: { id: string; from: string; to: string; sample: boolean }) => `data-season-msg data-ev="${e.id}" data-from="${e.from}" data-to="${e.to}" hidden${e.sample ? ' data-sample="1"' : ''}`;
/** The season's own prints by colourway (config/season-look.ts), those the shop sells today, at most six. */
function seasonPicks(c: Ctx, e: { id: string; from: string }) {
  const id = e.id as EventId, want = PICKS[id] || [], out: { href: string; label: string; hex: string; img?: { src: string; w: number; h: number } }[] = [], vids = new Set<string>();
  const add = (p: ProductPublic, v: PublicVariant) => { if (vids.has(v.id)) return; vids.add(v.id); const def = defaultVariant(p), ph = (v.media || []).find(m => m.kind === 'photo'); out.push({ href: `${c.productPath(p, c.lang)}${v.id !== def.id ? `?v=${v.id}` : ''}`, label: `${nameOf(p, c.lang)} · ${colourOf(v, c)}`, hex: v.hex || '#ccc', ...(ph ? { img: ph.thumb || ph } : {}) }); };
  // the season's leading family first, in several different colours (owner, 12 Dec 2026: velvet leads at Christmas)
  for (const { p, v } of leadColours(c, CHIP_COLOURS, familyLead(e.from > (c.day || buildDay) ? e.from : c.day || buildDay, c.shop?.familyOrder, id))) add(p, v);
  const cap = out.length ? CHIPS : 6;
  for (const w of want) {
    if (out.length >= cap) break;
    const [name, colour] = w.split('|');
    const p = c.products.find(x => x.real && x.status === 'published' && pick(x.name, 'fr') === name), v = p?.variants.find(x => (x.colourName ? pick(x.colourName, 'fr') : x.colour) === colour);
    if (p && v) add(p, v);
  }
  return out;
}
/** The countdown's four raised tiles (client/season-card.ts fills them; the units in the page's language). */
const cdTiles = (c: Ctx, cls: string) => `<span class="${cls}">${(['d', 'h', 'm', 's'] as const).map(k => `<span><b data-cd-${k}>00</b><small>${esc(c.t(`sea.u.${k}`))}</small></span>`).join('')}</span>`;
/** Three real prints as fabric swatches: their real product pictures (the bolt), loaded only when the card opens. */
const cardPrints = (xs: { href: string; label: string; img?: { src: string; w: number; h: number } }[]) => xs.length ? `<ul class="evc-prints" role="list">${xs.map((x, i) => `<li class="evc-p${i + 1}"><a href="${x.href}"><img data-src="${esc(x.img!.src)}" alt="" width="${x.img!.w}" height="${x.img!.h}" decoding="async"><span>${esc(x.label)}</span></a></li>`).join('')}</ul>` : '';
/** The card's face: the season's pattern, a few of its particles, the ✕ on its own row, the title, one line, the live
 * countdown to the real end (hidden until there is one), three real prints, one button and « Plus tard ». */
const cardFace = (c: Ctx, id: string, o: { kick: string; title: string; body: string; cta: string; href: string; prints: string; motif: string }) =>
  `<div class="evc-stage"><div class="evc-tilt"><div class="evc-face"><div class="evc-bg" aria-hidden="true"></div><div class="evc-fall" aria-hidden="true">${'<i></i>'.repeat(10)}</div>`
  + (ORNAMENT[id as EventId] ? `<svg class="evc-orn" aria-hidden="true" focusable="false"><use href="#i-orn-${ORNAMENT[id as EventId]}"/></svg>` : '')
  + `<div class="evc-top"><p class="evc-kick">${icon(o.motif)}<span>${esc(o.kick)}</span></p><button type="button" class="evc-x" aria-label="${esc(c.t('sea.close'))}">✕</button></div>`
  + `<h2 id="evc-${id}" data-evc-title>${esc(o.title)}</h2><p class="evc-body" data-evc-body>${esc(o.body)}</p>`
  + `<div class="evc-cd" data-cd hidden><p class="evc-cd-l" data-cd-label></p>${cdTiles(c, 'evc-tiles')}</div>${o.prints}`
  + `<p class="evc-act"><a class="btn evc-go" href="${o.href}">${esc(o.cta)}</a><button type="button" class="btn evc-later">${esc(c.t('ev.later'))}</button></p><div class="evc-shine" aria-hidden="true"></div></div></div></div>`;
/** The season's opening card (client/season-card.ts opens it by itself only on the home page, once per visit: Owner via
 * Abdullah, 18 Dec 2026; in the fabric lists a tap on the corner timer opens it, and the timer of every other page leads to
 * the season's fabric list, which opens it on arrival): a real dialog, in the shop's colours, truly 3D; it never shows a
 * price. */
const seasonCard = (c: Ctx, e: ReturnType<typeof seasonLines>[number]) => {
  const t = c.t, cal = !OFFER_SEASONS.includes(e.id), picks = cal ? seasonPicks(c, e).filter(x => x.img).slice(0, 3) : [];
  return `<dialog class="ev-card" data-ev="${e.id}" aria-labelledby="evc-${e.id}">${cardFace(c, e.id, { kick: `${BRAND.name} · ${cal ? t(`sea.${e.id}.name`) : e.text}`, title: cal ? t(`sea.${e.id}.title`) : e.text, body: cal ? t(`sea.${e.id}.body`) : '', cta: t('sea.cta'), href: e.href, prints: cardPrints(picks), motif: MOTIF[e.id] })}</dialog>`;
};
/** Every sale the owners run gets its card (owner, 4 Dec 2026 ~11:40): its name, percentage and last day, filled in by
 * client/season-card.ts from the live shop state, with the fabrics in it; never a price. In the season's look when one is on. */
const saleCard = (c: Ctx) => `<dialog class="ev-card ev-sale" data-ev="sale" aria-labelledby="evc-sale" data-sale='${esc(JSON.stringify({ t: c.t('sea.sale.title'), p: c.t('sea.sale.plain'), b: c.t('sea.sale.body') }))}'>${cardFace(c, 'sale', { kick: BRAND.name, title: '', body: '', cta: c.t('sea.sale.cta'), href: path(c.lang, 'fabrics'), prints: '<ul class="evc-prints" role="list" data-sale-prints></ul>', motif: 'tag' })}</dialog>`;
/** The season band of the home page, right under the hero: motif, title, one sentence, its prints, one button. */
const seasonBand = (c: Ctx, e: ReturnType<typeof seasonLines>[number]) => {
  const t = c.t, cal = !OFFER_SEASONS.includes(e.id), picks = cal ? seasonPicks(c, e) : [];
  return `<section class="wrap at-season-wrap" ${seasonAttrs(e)}><div class="at-season">${icon(MOTIF[e.id])}<div><h2>${esc(cal ? t(`sea.${e.id}.title`) : e.text)}</h2>${cal ? `<p>${esc(t(`sea.${e.id}.body`))}</p>` : ''}${picks.length ? `<ul class="sea-picks" role="list">${picks.map(x => `<li><a href="${x.href}"><i style="--c:${esc(x.hex)}"></i>${esc(x.label)}</a></li>`).join('')}</ul>` : ''}</div><a class="btn btn-ghost" href="${e.href}">${esc(t('sea.cta'))}</a></div></section>`;
};
// The fact strip on every page: what a visitor must know before anything else. It stays on screen while the page scrolls
// (owner, 4 Dec 2026). Below 1440 px one fact shows at a time (client/site.ts turns them every 6 s, with no pause
// button by the owner's order; reduced motion keeps the first); on wide screens they sit side by side on one line.
// The line of the season is one of the facts: it never covers the page.
function facts(c: Ctx): string {
  const t = c.t, l = c.lang;
  const ev = seasonLines(c).map(e => `<a class="at-fact at-fact-ev" ${seasonAttrs(e)}${e.day ? ` data-day="${e.day}"` : ''} data-name="${esc(OFFER_SEASONS.includes(e.id) ? e.text : t(`sea.${e.id}.name`))}" href="${e.href}">${icon(MOTIF[e.id])}${esc(e.text)}</a>`).join('');
  const chip = { d: t('sea.chip'), d1: t('sea.chip1'), o: t('sea.chip.order'), s: t('sea.chip.sale'), x: t('sea.close'), cd: t('sea.cd'), end: t('sea.cd.end'), tm: t('sea.timer'), u: (['d', 'h', 'm', 's'] as const).map(k => t(`sea.u.${k}`)) };
  return `<div class="at-facts" data-facts data-chip='${esc(JSON.stringify(chip))}' role="region" aria-label="${esc(t('at.facts'))}"><p class="at-facts-list"><span class="at-fact on">${esc(t('at.fact1'))}</span><span class="at-fact">${esc(t('at.fact2'))}</span><a class="at-fact" href="${path(l, 'help')}#delivery">${esc(t('at.fact3'))}</a>${ev}${c.mode === 'demo' ? `<span class="at-fact at-fact-demo">${esc(t('at.demo'))}</span>` : ''}</p></div>`;
}
/** What the postage ladder of the home page weighs: the shop's first real fabric sold by the metre (client/delivery-shop.ts
 * draws the table once the owners confirmed the delivery prices; until then the sentence stays). */
const ladderOf = (c: Ctx) => { const p = c.products.find(x => x.real && x.unit === 'm') || c.products.find(x => x.unit === 'm'); return p ? { unit: p.unit, widthCm: p.widthCm, incCm: p.incCm, ...(p.gsm ? { gsm: p.gsm } : {}), ...(p.weightGm ? { weightGm: p.weightGm } : {}) } : { unit: 'm' }; };
/** The garments a fabric is "ideal for", in the order of the footer's links; `top` is the blouse and shirt family. */
const GARMENT_USES = ['dress', 'skirt', 'top', 'trousers'];
const idealUses = (c: Ctx) => GARMENT_USES.filter(u => USE_SLUG[u as keyof typeof USE_SLUG] && c.products.some(p => (p.uses as string[]).includes(u)));
const useHref = (u: string, l: Lang) => path(l, 'projects', (USE_SLUG as Record<string, Record<Lang, string>>)[u][l]);
/** A collection or offer in the menu: the real fabrics are in none of them, so it goes with the samples. */
const promoSample = (c: Ctx, id: string) => c.products.some(p => p.sample) && !c.products.some(p => !p.sample && (p.collections.includes(id) || p.offer?.id === id)) ? ' data-sample="1"' : '';
/** The Déstockage entry of the top menu and the phone menu, right after « Tissus » (Owner's order of 10 Dec 2026): baked
 * hidden while it is empty (automatic) or switched off, shown and hidden live from the shop state (client/shop-state.ts). */
// `ids`: the top menu's entry lists the fabrics that have a card on the Déstockage page, so the browser counts only those
// (finisher review of 10 Dec 2026: a fabric published after the last deploy has no card)
const dstLi = (c: Ctx, ids = false) => `<li data-dst${c.dstShown ? '' : ' hidden'}${ids ? ` data-dst-ids="${esc(c.products.filter(p => p.real).map(p => p.id).join(' '))}"` : ''}><a class="dst-link" href="${path(c.lang, 'clearance')}">${esc(c.t('dst.name'))}</a></li>`;
/** The « Nouveautés » link: its page is built only while a fabric is marked new (scripts/build.ts), so the link is too. */
const newLi = (c: Ctx, l = c.lang) => c.products.some(p => p.isNew) ? `<li><a href="${path(l, 'collections', 'nouveautes')}">${esc(c.t('nav.new'))}</a></li>` : '';
function header(m: PageMeta, c: Ctx): string {
  const l = c.lang, t = c.t;
  if (c.realCatalogue) return `<a class="skip" href="#main">${esc(t('skip'))}</a><header class="site-header real-header"><div class="wrap"><a class="logo" href="${path(l)}" aria-label="${BRAND.name}">${horizontal(LIGHT)}</a><a href="${path(l,'fabrics')}">${esc(t('nav.fabrics'))}</a><nav aria-label="${esc(t('lang'))}">${LANG_LIST.map(x => `<a href="${m.alternates[x] || path(x)}?lang=${x}" hreflang="${x}" lang="${x}" data-setlang="${x}"${x === l ? ' aria-current="page"' : ''}>${x.toUpperCase()}</a>`).join('')}</nav></div></header>`;
  // the checkout is enclosed: the logo and the way back to the basket, no menu, search, advisor or fact strip
  if (m.page === 'checkout') return `<a class="skip" href="#main">${esc(t('skip'))}</a>
<header class="site-header co-header"><div class="wrap co-hdr"><a class="logo" href="${path(l)}" aria-label="${BRAND.name}, ${esc(t('home'))}">${logoMark(horizontal(LIGHT))}</a><a class="co-back" href="${path(l, 'cart')}">${esc(t('at.backCart'))}</a></div></header>`;
  const promos = c.collections.filter(x => x.nav && x.id !== 'nouveautes' && x.id !== 'maison');
  // no garment in the bar or the phone menu (owner, 5 Dec 2026: the shop sells plain fabric only); the project pages,
  // the footer's links and the product page's « Idéal pour » row stay
  const journal = c.journal ? `<li><a href="${esc(c.journal.home)}">${esc(c.journal.label)}</a></li>` : '';
  const promoLi = (cls: string) => promos.map(p => `<li data-promo="${p.id}"${shownOn(p, buildDay) ? '' : ' hidden'}${promoSample(c, p.id)}><a${cls} href="${path(l, 'collections', p.id)}">${esc(offerLabel(p, l, t))}</a></li>`).join('');
  return `<a class="skip" href="#main">${esc(t('skip'))}</a>
${m.page === 'checkout' ? '' : facts(c)}
<header class="site-header"><div class="hdr wrap">
<button type="button" class="icon-btn menu-btn" aria-controls="drawer" aria-expanded="false" aria-label="${esc(t('menu'))}">${icon('menu')}</button>
<a class="logo" href="${path(l)}" aria-label="${BRAND.name}, ${esc(pick(BRAND.tagline, l))}, ${esc(t('home'))}">${logoMark(horizontal(LIGHT))}<span class="logo-tag">${esc(pick(BRAND.tagline, l))}</span></a>
<form class="search" id="site-search" role="search" action="${path(l, 'search')}" method="get"><label class="sr" for="q">${esc(t('search.label'))}</label>
<input id="q" name="q" type="search" role="combobox" aria-expanded="false" autocomplete="off" placeholder="${esc(t('search.ph'))}" aria-controls="suggest" aria-autocomplete="list" enterkeyhint="search">
<button type="submit" class="icon-btn" aria-label="${esc(t('search.go'))}">${icon('search')}</button><a class="icon-btn photo-btn" href="${path(l, 'search')}#photo" aria-label="${esc(t('search.photo'))}">${icon('camera')}</a>
<div id="suggest" class="suggest" role="listbox" hidden></div></form>
<nav class="tools" aria-label="${esc(t('account'))}"><button type="button" class="icon-btn search-btn" data-search-toggle aria-controls="site-search" aria-expanded="false" aria-label="${esc(t('at.searchOpen'))}">${icon('search')}</button>${langMenu(m, c)}
<a class="icon-btn acc-btn" href="${path(l, 'account')}" aria-label="${esc(t('account'))}">${icon('user')}</a>
<button type="button" class="hdr-lina" data-concierge aria-haspopup="dialog">${icon('chat')}<span>${esc(t('at.advice'))}</span></button>
<a class="icon-btn cart-btn" href="${path(l, 'cart')}">${icon('bag')}<span class="sr">${esc(t('cart'))}</span><span class="count" data-cart-count hidden>0</span><span class="cart-chip" data-cart-chip hidden></span></a></nav>
</div>
<nav class="nav wrap" aria-label="${esc(t('nav.fabrics'))}"><ul role="list">
<li><a href="${path(l, 'fabrics')}" class="has-mega" aria-controls="mega-fabrics" aria-expanded="false">${esc(t('nav.fabrics'))}</a>${megaMenu(c)}</li>
${dstLi(c, true)}
${newLi(c)}
${promoLi(' class="promo"')}
${journal}
<li><a href="${path(l, 'reviews')}">${esc(t('nav.reviews'))}</a></li>
<li><a href="${path(l, 'help')}">${esc(t('foot.help'))}</a></li></ul></nav>
</header>
<div class="drawer" id="drawer" hidden><div class="drawer-panel" role="dialog" aria-modal="true" aria-label="${esc(t('menu'))}"><button type="button" class="icon-btn drawer-close" aria-label="${esc(t('close'))}">${icon('close')}</button>
<p class="mega-h">${esc(BRAND.name)}</p><ul role="list"><li><a href="${path(l, 'fabrics')}">${esc(t('nav.all'))}</a></li>${dstLi(c)}${c.journal ? `<li><a class="drawer-blog" href="${esc(c.journal.home)}">${icon('book')}<span>${esc(c.journal.label)}</span></a></li>` : ''}</ul>
<p class="mega-h">${esc(t('nav.families'))}</p>${tissuBlock(c)}
<ul role="list" class="drawer-more">${newLi(c)}${promoLi('')}</ul>
<p class="mega-h">${esc(t('foot.help'))}</p><ul role="list"><li><a href="${path(l, 'studio')}">${esc(t('nav.studio'))}</a></li><li><a href="${path(l, 'help')}">${esc(t('at.help'))}</a></li><li><a href="${path(l, 'reviews')}">${esc(t('nav.reviews'))}</a></li><li><a href="${path(l, 'account')}">${esc(t('account'))}</a></li></ul>
<div class="drawer-prefs"><p class="mega-h">${esc(t('lang'))}</p><div class="chips">${LANG_LIST.map(x => `<a href="${m.alternates[x] || path(x)}?lang=${x}" hreflang="${x}" lang="${x}" data-setlang="${x}"${x === c.lang ? ' aria-current="true"' : ''}>${LANGS[x].name}</a>`).join('')}</div><p class="mega-h">${esc(t('currency'))}</p><div class="chips"><button type="button" data-setcur="EUR">EUR €</button><button type="button" data-setcur="USD">USD $</button></div></div>
</div></div>`;
}
// The one bottom bar of a phone: five places, the advisor among them (it is no longer a floating button). Product pages
// (their buy bar), the basket (its total bar) and the checkout have their own bar instead.
const NO_TABBAR = ['product', 'product-notion', 'product-app', 'cart', 'checkout'];
function tabbar(m: PageMeta, c: Ctx): string {
  const l = c.lang, t = c.t, cur = (on: boolean) => on ? ' aria-current="page"' : '';
  const third = c.journal ? `<a href="${esc(c.journal.home)}"${cur(m.page === 'journal')}>${icon('book')}<span>${esc(c.journal.label)}</span></a>` : `<a href="${path(l, 'studio')}"${cur(m.page === 'studio')}>${icon('cube')}<span>${esc(t('nav.studio'))}</span></a>`;
  return `<nav class="tabbar" aria-label="${esc(t('at.tabs'))}"><a href="${path(l)}"${cur(m.page === 'home')}>${icon('home')}<span>${esc(t('home'))}</span></a><a href="${path(l, 'fabrics')}"${cur(m.page === 'listing')}>${icon('scissors')}<span>${esc(t('nav.fabrics'))}</span></a>${third}<button type="button" data-concierge aria-haspopup="dialog">${icon('chat')}<span>${esc(t('at.advice'))}</span></button><a href="${path(l, 'cart')}">${icon('bag')}<span>${esc(t('cart'))}</span><span class="count" data-cart-count hidden>0</span></a></nav>`;
}
/** The countries the shop delivers to, by name in the page's language (the nine configured markets, never "worldwide"). */
export const countryNames = (l: Lang) => { const dn = new Intl.DisplayNames([intl(l)], { type: 'region' }); return MARKETS.filter(m => m.active).map(m => dn.of(m.country) || m.country); };
function footer(c: Ctx, m?: PageMeta): string {
  const l = c.lang, t = c.t;
  if (m?.page === 'checkout' && !c.realCatalogue) return `<footer class="site-footer co-footer"><div class="wrap"><p>${c.mode === 'demo' ? esc(t('at.demo')) : `© ${c.now.slice(0, 4)} ${BRAND.name}`}</p><p><a href="${path(l, 'help')}#delivery">${esc(t('foot.delivery'))}</a> · <a href="${path(l, 'help')}#returns">${esc(t('foot.returns'))}</a> · <a href="${path(l, 'legal')}">${esc(t('foot.legal'))}</a> · <a href="${path(l, 'legal')}#privacy">${esc(t('foot.privacy'))}</a></p></div></footer>
<div id="toast" class="toast" role="status" aria-live="polite"></div>`;
  if (c.realCatalogue) return `<footer class="site-footer real-footer"><div class="wrap"><p>${esc(BRAND.name)} · ${esc(pick(BRAND.tagline,l))}</p><p><a href="${path(l,'reviews')}">${esc(t('nav.reviews'))}</a> · <a href="${path(l,'legal')}">${esc(t('foot.legal'))}</a> · <a href="${path(l,'legal')}#privacy">${esc(t('foot.privacy'))}</a></p></div></footer>`;
  const news = c.forms ? c.forms.newsletterForm() : `<form class="foot-news" data-newsletter><p class="foot-h">${esc(t('news.title'))}</p><label class="sr" for="news-email">${esc(t('news.email'))}</label><input id="news-email" type="email" required placeholder="${esc(t('news.email'))}" autocomplete="email"><label class="check"><input type="checkbox" required> <span>${esc(t('news.consent'))}</span></label><button class="btn btn-ghost" type="submit">${esc(t('news.cta'))}</button><p class="form-msg" role="status"></p></form>`;
  return `<footer class="site-footer"><div class="wrap foot">
<div class="foot-brand">${logoMark(horizontal({ ink: '#F4E4D8', petal: '#D29289', heart: '#D4A265' }))}<p class="tagline">${esc(pick(BRAND.tagline, l))}</p></div>
<div><p class="foot-h">${esc(t('nav.fabrics'))}</p><ul role="list"><li><a href="${path(l, 'fabrics')}">${esc(t('nav.all'))}</a></li>${newLi(c)}${idealUses(c).map(u => `<li${sampleOnly(c, p => (p.uses as string[]).includes(u))}><a href="${useHref(u, l)}">${esc(t(`at.listFor.${u}`))}</a></li>`).join('')}</ul></div>
<div><p class="foot-h">${esc(t('foot.help'))}</p><ul role="list"><li><a href="${path(l, 'studio')}">${esc(t('nav.studio'))}</a></li>${c.journal ? `<li><a href="${esc(c.journal.home)}">${esc(c.journal.label)}</a></li>` : ''}<li><a href="${path(l, 'help')}#contact">${esc(t('at.help'))}</a></li><li><a href="${path(l, 'help')}#delivery">${esc(t('foot.delivery'))}</a></li><li><a href="${path(l, 'help')}#returns">${esc(t('foot.returns'))}</a></li></ul></div>
<div><p class="foot-h">${esc(t('at.info'))}</p><ul role="list"><li><a href="${path(l, 'about')}">${esc(t('about.title'))}</a></li><li><a href="${path(l, 'legal')}">${esc(t('foot.legal'))}</a></li><li><a href="${path(l, 'legal')}#privacy">${esc(t('foot.privacy'))}</a></li><li><button type="button" class="linklike" data-open-consent>${esc(t('foot.cookies'))}</button></li><li><a href="${path(l)}#preuves">${esc(t('at.noReviews'))}</a></li></ul></div>
<div class="foot-last">${news}<p class="foot-h">${esc(t('at.countries'))}</p><p class="foot-countries">${countryNames(l).map(esc).join(' · ')}</p></div>
</div><div class="wrap foot-base"><p>${c.mode === 'demo' ? esc(t('at.demo')) : `© ${c.now.slice(0, 4)} ${BRAND.name}`}</p><p class="langs">${LANG_LIST.map(x => `<a href="${path(x)}?lang=${x}" hreflang="${x}" lang="${x}" data-setlang="${x}">${LANGS[x].name}</a>`).join(' · ')}</p></div></footer>
<div id="toast" class="toast" role="status" aria-live="polite"></div>`;
}
// The season, on the first paint. Runs while the page is still being read: it sets the theme class (ev-<id>) and shows the
// messages of the season that is on (elements carrying data-season-msg: the line in the fact strip, the card of the home
// page). The season's line leads the fact strip. Nothing opens over the page. ?event=<id> previews a season, ?day= a date. The owner's season (html data-season,
// set by the first script from GET /api/shop-state) wins over the calendar: 'none' shows no message and no theme; a chosen
// season shows on any date. A preview of Black Friday or the sales shows only when the page carries their line, that is
// while a price really dropped (seasonLines): without one it shows nothing, not even the theme (5 Dec 2026). The script's
// hash is allowed in the Content-Security-Policy.
export const POSTER_JS = "(function(){try{var O=" + JSON.stringify(OFFER_SEASONS) + ",h=document.documentElement,q=location.search,f=(q.match(/[?&]event=([a-z]+)/)||[])[1],se=h.getAttribute('data-season')||'auto',t=new Date(),d=(q.match(/[?&]day=(\\d{4}-\\d{2}-\\d{2})/)||[])[1]||t.getFullYear()+'-'+('0'+(t.getMonth()+1)).slice(-2)+'-'+('0'+t.getDate()).slice(-2);if(!f&&se==='none')return;var ev=f||(se!=='auto'?se:''),w=document.querySelectorAll('[data-season-msg]'),i,x;if(f&&O.indexOf(f)>-1){for(i=0;i<w.length&&w[i].getAttribute('data-ev')!==f;i++);if(i===w.length)return}if(!ev)for(i=0;i<w.length;i++){x=w[i];if(d>=x.getAttribute('data-from')&&d<=x.getAttribute('data-to')){ev=x.getAttribute('data-ev');break}}if(!ev)return;h.className+=' ev-'+ev;var S=window.lnShop||{};if((S.ornamentOff||[]).indexOf(ev)>-1)h.className+=' orn-off';for(i=0;i<w.length;i++)if(w[i].getAttribute('data-ev')===ev)w[i].hidden=false;var a=document.querySelector('.at-fact-ev[data-ev=\"'+ev+'\"]');if(a){var p=a.parentNode,o=p.querySelector('.at-fact.on');if(o)o.classList.remove('on');a.classList.add('on');p.insertBefore(a,p.firstChild)}}catch(err){}})();";
/** Pages that show no price: no price terms there. */
const NO_TERMS = ['legal', 'real-privacy', 'about', 'help'];
/** The price terms while a fabric sells at the Christmas price (research-4dec/CHRISTMAS_PRICE.md §2.2 rows 2 and 3): prices per
 * metre incl. VAT, delivery not included and shown before payment; while real payment is not live, orders are not open yet
 * (the build cannot know: the page's script hides that sentence once the live shop state says payment is live). */
export const priceTerms = (c: Pick<Ctx, 't'>) => `<p class="price-terms wrap" data-price-terms>${esc(c.t('pt.note'))}</p>`;
export function page(m: PageMeta, c: Ctx, body: string): string {
  const shop = !c.realCatalogue, bar = shop && !NO_TABBAR.includes(m.page || '');
  // the season's opening card lives on the home page (it opens by itself there, once per visit) and in the fabric lists (a
  // tap on the corner timer opens it, and the timer of every other page leads to the season's list, which opens it on
  // arrival; Owner via Abdullah, 18 Dec 2026); the advisor's corner button everywhere but the checkout
  const cards = shop && (m.page === 'home' || m.page === 'listing') ? seasonLines(c).map(e => seasonCard(c, e)).join('') + saleCard(c) : '';
  const launch = shop && m.page !== 'checkout' ? `<button type="button" class="concierge-launch" data-concierge aria-haspopup="dialog">${icon('chat')}<span>${esc(c.t('at.advice'))}</span></button>` : '';
  return `${head(m, c)}<body${bar ? ' class="has-tabbar"' : ''}${c.forms ? ' data-forms' : ''}>${SPRITE}${header(m, c)}<main id="main" tabindex="-1">${shop && c.xmasLive && !NO_TERMS.includes(m.page || '') ? priceTerms(c) : ''}${body}</main>${footer(c, m)}${bar ? tabbar(m, c) : ''}${launch}${cards}${shop ? `<script>${POSTER_JS}</script>` : ''}</body></html>`;
}
const crumbs = (items: [string, string?][], c: Ctx) =>
  `<nav class="crumbs wrap" aria-label="${esc(CRUMBS_LABEL[c.lang])}"><ol>${items.map(([name, href], i) => `<li>${href && i < items.length - 1 ? `<a href="${href}">${esc(name)}</a>` : `<span aria-current="page">${esc(name)}</span>`}</li>`).join('')}</ol></nav>`;
export const crumbLd = (items: [string, string][], c: Ctx) => ({ '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: items.map(([name, href], i) => ({ '@type': 'ListItem', position: i + 1, name, item: `${c.base}${href}` })) });
export const orgLd = (c: Ctx) => ({ '@context': 'https://schema.org', '@type': 'OnlineStore', '@id': `${c.base}/#org`, name: BRAND.name, url: `${c.base}/`, logo: `${c.base}/brand/logo-horizontal.png`,
  ...(legalName() ? { legalName: legalName() } : {}), description: pick(BRAND.descriptor, c.lang), slogan: pick(BRAND.tagline, c.lang), email: BRAND.email, knowsLanguage: LANG_LIST, });

// ---------- real catalogue preview ----------
const realText = {
  fr: ['Tissus d’habillement au mètre', 'Notre première collection se prépare.', 'Le tissu pour toutes vos créations.', 'Le catalogue ouvrira après vérification des références et des stocks.', 'Les commandes ne sont pas encore ouvertes.', 'Nous ne proposons aucun formulaire de commande ou d’inscription pendant la préparation du catalogue. Le site mémorise votre choix de langue sur votre appareil. Le service d’hébergement traite les informations techniques nécessaires à l’affichage des pages.'],
  en: ['Clothing fabrics by the metre', 'Our first collection is taking shape.', 'Fabric for all your creations.', 'The catalogue will open after the fabric details and stock are verified.', 'Ordering opens later.', 'There are no order or sign-up forms while the catalogue is in preparation. The site saves your language choice on your device. The hosting service processes technical information needed to deliver the pages.'],
  es: ['Telas de moda por metros', 'Estamos preparando la primera colección.', 'La tela para todas tus creaciones.', 'El catálogo abrirá después de comprobar las referencias y las existencias.', 'Los pedidos abrirán más adelante.', 'Durante la preparación del catálogo no hay formularios de pedido ni de registro. El sitio guarda tu idioma en el dispositivo. El servicio de alojamiento procesa los datos técnicos para mostrar las páginas.'],
  de: ['Bekleidungsstoffe als Meterware', 'Unsere erste Kollektion entsteht.', 'Stoffe für all Ihre Kreationen.', 'Der Katalog öffnet nach Prüfung der Stoffdetails und Bestände.', 'Bestellungen sind zu einem späteren Zeitpunkt möglich.', 'Während der Katalog vorbereitet wird, sind Bestell- und Anmeldeformulare geschlossen. Die Spracheinstellung wird auf deinem Gerät gespeichert. Der Hostingdienst verarbeitet die technischen Daten für die Seitenauslieferung.'],
  it: ['Tessuti per abbigliamento al metro', 'La nostra prima collezione prende forma.', 'Il tessuto per tutte le tue creazioni.', 'Il catalogo aprirà dopo la verifica dei dati dei tessuti e delle disponibilità.', 'Gli ordini apriranno più avanti.', 'Durante la preparazione del catalogo non sono disponibili moduli d’ordine o iscrizione. Il sito salva la lingua sul dispositivo. Il servizio di hosting elabora i dati tecnici per mostrare le pagine.'],
  ar: ['أقمشة للملابس بالمتر', 'نعمل على إعداد مجموعتنا الأولى.', 'القماش لكل إبداعاتك.', 'سنفتح الكتالوج بعد التحقق من مواصفات الأقمشة والمخزون.', 'الطلبات ستفتح لاحقًا.', 'لا توجد نماذج طلب أو تسجيل أثناء إعداد الكتالوج. يحفظ الموقع اللغة على جهازك. تعالج خدمة الاستضافة المعلومات التقنية اللازمة لعرض الصفحات.'],
};
export function realLanding(c: Ctx, alternates: PageMeta['alternates'], list: boolean) {
  const [title, intro, line, empty, closed] = realText[c.lang], href = path(c.lang,'fabrics');
  const body = list ? `<section class="wrap section real-list"><h1>${esc(title)}</h1><div data-design-release><p>${esc(empty)}</p></div><p class="note">${esc(closed)}</p></section>` :
    `<section class="hero wrap real-hero"><div class="hero-copy"><p class="kicker">${esc(title)}</p><h1>${esc(intro)}</h1><p class="lead">${esc(line)}</p><p><a class="btn btn-primary" href="${href}">${esc(c.t('hero.cta'))}</a></p></div><div class="real-weave" aria-hidden="true"><span></span><span></span><span></span></div></section><section class="wrap" data-design-release></section>`;
  return page({ title: BRAND.name + ' · ' + title, desc: intro + ' ' + line, path: list ? href : path(c.lang), alternates, noindex: true, page: list ? 'real-catalogue' : 'real-home' }, c, body);
}
export function realPrivacy(c: Ctx, alternates: PageMeta['alternates']) {
  const title = c.t('legal.title');
  return page({ title: title + ' · ' + BRAND.name, desc: realText[c.lang][5], path: path(c.lang, 'legal'), alternates, noindex: true, page: 'real-privacy' }, c, `<section class="wrap section prose legal-page"><h1>${esc(title)}</h1>${legalNotice(c)}<h2 id="privacy">${esc(c.t('foot.privacy'))}</h2><p>${esc(realText[c.lang][5])}</p></section>`);
}
// Legal notice (who publishes, who hosts) in the visitor's language. Contact details only (Abdullah, 10 Dec 2026): the e-mail,
// the phone once BRAND.phone is set, and what the shop is while real payment is locked; no seller-identity row, no blank.

function legalNotice(c: Ctx): string {
  const L = LEGAL[c.lang], row = ([k, v]: [string, string]) => `<dt>${esc(k)}</dt><dd>${v === BRAND.email ? `<a href="mailto:${esc(v)}">${esc(v)}</a>` : `<a href="tel:${esc(v.replace(/[^+\d]/g, ''))}">${esc(v)}</a>`}</dd>`;
  return `${L.authoritative ? `<p class="note">${esc(L.authoritative)}</p>` : ''}<h2 id="publisher">${esc(L.publisher)}</h2>${paymentGate().open || c.mode !== 'demo' || !c.demoLine ? '' : `<p class="legal-about">${esc(c.demoLine)}</p>`}<dl class="legal-id">${contactRows(c.lang).map(row).join('')}</dl>
<h2 id="host">${esc(L.host)}</h2><p>${esc(hostLine())}</p>`;
}

// ---------- home (WS1b, the owner's requests of 2 Dec 2026): the model panel, "Our favourites", the live switches ----------
/** The owner's switches as baked into this build: the same view as GET /api/shop-state (product ids of this shop only). */
export const bakedState = (c: Pick<Ctx, 'shop' | 'products'>, v = 0, u?: string): ShopState => shopState(c.shop || DEFAULT_SHOP_SETTINGS, v, id => c.products.some(p => p.id === id), u);
/** CSS that puts the starred cards first in a listing's "Recommended" order before any script runs (no layout shift).
 * client/listing.ts then moves the cards themselves (same order, so nothing moves) and marks the grid dom-ordered. */
export const starCss = (star: readonly string[]) => {
  const ids = star.filter(id => /^[a-z0-9-]+$/.test(id)).slice(0, 300);
  // a colour card shown in another width of the same fabric (data-also, listingItems) leads too when that width is starred
  return ids.length ? `${ids.map(id => `.results .grid:not(.dom-ordered)>[data-id="${id}"],.results .grid:not(.dom-ordered)>[data-also~="${id}"]`).join(',')}{order:-1}` : '';
};
/**
 * The first script of every shop page (scripts/build.ts allows its hash in the Content-Security-Policy). Before the first
 * paint it applies the owner's switches: the state this browser last read from GET /api/shop-state when it is newer than
 * the one baked into the page (`u`, the server's save time), else the baked one. html.no-samples hides every sample card,
 * row and menu entry at once; data-season drives the seasonal card, banner and theme; starred cards lead the listings.
 * client/shop-state.ts confirms it from the network and keeps it for the next page.
 */
export const stateScript = (s: ShopState) => `(function(){try{var d=document.documentElement,b=${JSON.stringify(s).replace(/</g, '\\u003c')},s=b,c=null;try{c=JSON.parse(localStorage.getItem('linore.shop')||'null')}catch(e){}if(c&&c.s&&typeof c.s.samplesOnShop==='boolean'&&(c.s.u||'')>(b.u||''))s=c.s;window.lnShop=s;if(s.samplesOnShop===false)d.className+=' no-samples';d.setAttribute('data-season',s.season||'auto');var st=s.star||[],r=[];for(var i=0;i<st.length&&i<300;i++)if(/^[a-z0-9-]+$/.test(st[i]))r.push('.results .grid:not(.dom-ordered)>[data-id="'+st[i]+'"]');var el=document.getElementById('ln-star');if(el)el.textContent=r.length?r.join(',')+'{order:-1}':''}catch(e){}})();`;

/** A product the home page can show, with what the choice rules need (core/shop-settings.ts) and the colourway it shows. */
type HomeItem = ShopItem & { p: ProductPublic; v: PublicVariant };
/** The model (AI) image of a colourway: the panel shows it even when the product's cards lead with the real photo. */
const modelOf = (v: PublicVariant) => (v.media || []).find(m => m.kind === 'idea-model');
/** The colourway the panel shows: the default one when it has a model image, else the first one that has. */
const panelVariant = (p: ProductPublic) => { const v = defaultVariant(p); return modelOf(v) ? v : p.variants.find(x => x.stock !== 'out' && modelOf(x)) || v; };
/** Every real fabric (shop order), and the samples the owner starred or put on the panel; the samples only when there is
 * no real fabric at all. The live state chooses among these without another request. */
export function homeItems(c: Ctx): HomeItem[] {
  const fl = c.shop?.flags || {}, flagged = (p: ProductPublic) => !!(fl[p.id]?.star || fl[p.id]?.panel);
  const pool = c.products.filter(p => p.status === 'published' && p.material !== 'notions' && p.variants.some(v => v.stock !== 'out'));
  const real = leadFirst(pool.filter(p => p.real), fabricFamily, leadOf(c));
  const ps = real.length ? [...real, ...pool.filter(p => !p.real && flagged(p))] : [...pool.filter(p => hasMedia(p)), ...pool.filter(p => !hasMedia(p))].slice(0, 24);
  const cols = real.length ? leadColours(c, HOME_COLOURS) : [], wide = new Set(cols.map(x => x.p.id));
  return [...cols.map(({ p, v }) => ({ id: `${p.id}~${v.id}`, pid: p.id, real: p.real, sample: p.sample, seasons: p.seasons, model: !!modelOf(v), fam: fabricFamily(p), p, v })),
    ...ps.filter(p => !wide.has(p.id)).map(p => { const v = panelVariant(p); return { id: p.id, real: p.real, sample: p.sample, seasons: p.seasons, model: !!modelOf(v), fam: fabricFamily(p), p, v }; })];
}
type Pic = { src: string; w: number; h: number };
const picOf = (m: MediaItem): Pic & { thumb?: Pic } => ({ src: m.src, w: m.w, h: m.h, ...(m.thumb ? { thumb: m.thumb } : {}) });
/** One product as the panel script reads it (inline JSON): names, price, the fabric's own picture (big, since Owner's
 * order of 10 Dec 2026) and its sewing idea (the model, shown in the bubble), when the colourway has one. */
function panelData(x: HomeItem, c: Ctx) {
  const { p, v } = x, fabric = photoOf(v) || coverOf(p, v), model = modelOf(v), def = defaultVariant(p);
  const img: Pic & { thumb?: Pic } = fabric ? picOf(fabric) : { src: swatchUrl(v.id), w: 400, h: 400 };
  const g = coverGarment(v);
  return { id: x.id, ...(x.pid ? { pid: x.pid } : {}), vid: v.id, href: `${c.productPath(p, c.lang)}${v.id !== def.id ? `?v=${v.id}` : ''}`, name: nameOf(p, c.lang), colour: colourOf(v, c), price: priceOfVariant(p, v), ...(p.priceUntil ? { normal: v.normalMinor ?? p.normalMinor, until: p.priceUntil } : {}), unit: p.unit, ...(g ? { g } : {}), cm: sewTable(p),
    // the colour's own seamless tile and how its family catches the light: the panel turns the picture into a 3D bolt once
    // the page has loaded (client/model-panel.ts, client/bolt3d.ts)
    ...(fabric?.kind === 'photo' && fabric.tile ? { tile: fabric.tile, look: boltLook(p) } : {}),
    kind: fabric?.kind || 'drawing', alt: fabric ? altOf(p, v, fabric, c) : `${nameOf(p, c.lang)}, ${colourOf(v, c)}: ${c.t('alt.drawing')}`, img,
    ...(model && model !== fabric ? { model: { img: picOf(model), alt: altOf(p, v, model, c) } } : {}),
    seasons: p.seasons, fam: fabricFamily(p), ...(p.real ? { isReal: 1 } : {}), ...(p.sample ? { isSample: 1 } : {}), ...(x.model ? { hasModel: 1 } : {}) };
}
const srcsetOf = (img: Pic & { thumb?: Pic }) => img.thumb ? `${img.thumb.src} ${img.thumb.w}w, ${img.src} ${img.w}w` : '';
/**
 * The home hero: the fabric itself, big (Owner, 10 Dec 2026: « fabric first, everywhere »), its sewing idea in the round
 * bubble of the top corner (a model wearing a garment sewn from it, marked « Idée couture »): a tap, a click or Enter on
 * the bubble shows the model big, and the bubble then shows the fabric to go back. A colourway without a model shows its
 * fabric and no bubble. Every heroSeconds it turns, in 3D, to the next product of the rotation (core/shop-settings.ts
 * panelList), always on its fabric; client/model-panel.ts runs it. Built with the first product in place: the fabric
 * loads first (fetchpriority high, sized, srcset), nothing moves when the script starts.
 */
function modelPanel(c: Ctx, items: HomeItem[], list: HomeItem[]): string {
  if (!list.length) return '';
  const t = c.t, L = mediaLabels(c), d0 = panelData(list[0], c), im = d0.img, set = srcsetOf(im);
  const kindLabel = (k: string) => k.startsWith('idea-') ? L.idea : k === 'drawing' ? L.drawing : L.photo;
  const note = (u: string) => t(u === 'piece' ? 'mp.unstitchedPiece' : 'mp.unstitched');
  const dots = list.length > 1 && list.length <= 12 ?`<div class="mp-dots" role="group" aria-label="${esc(t('mp.dots'))}">${list.map((x, i) => `<button type="button" class="mp-dot" data-mp-go="${i}" aria-label="${esc(`${nameOf(x.p, c.lang)}${c.lang === 'ar' ? '، ' : ', '}${colourOf(x.v, c)}`)}" aria-pressed="${i === 0}"></button>`).join('')}</div>` : '';
  const labels = { dst: t('dst.name'), idea: L.idea, photo: L.photo, drawing: L.drawing, real: t('mp.real'), realLink: t('mp.realLink'), ideaShow: t('mp.ideaShow'), noteM: t('mp.unstitched'), noteP: t('mp.unstitchedPiece'), perm: t('card.perm'), piece: t('card.piece') };
  // the button opens the fabric on the garment of the model image (no garment, size or metres outside the Studio: owner, 4 Dec)
  const x0 = list[0], g0 = (d0 as { g?: Garment }).g || garmentsOf(x0.p)[0];
  const go0 = `${d0.href}${g0 ? `${d0.href.includes('?') ? '&' : '?'}g=${g0}` : ''}`;
  const data = { list: list.map(x => x.id), items: items.map(x => panelData(x, c)), labels };
  const fab = d0.kind === 'photo' ? ' class="mp-fab"' : '', m0 = d0.model, b0 = m0 ? m0.img.thumb || m0.img : null;
  // the bubble: the sewing idea's small copy, in the corner where the fabric used to be. It is a button the script runs,
  // so the script shows it and loads its picture once the page has loaded (nothing competes with the fabric's first paint)
  const bubble = `<button type="button" class="mp-real mp-bubble" data-mp-bubble aria-pressed="false" aria-label="${esc(t('mp.ideaShow', { name: `${d0.name}${c.lang === 'ar' ? '، ' : ', '}${d0.colour}` }))}" hidden><img ${b0 ? `data-src="${esc(b0.src)}" ` : ''}alt="" width="${b0?.w || 64}" height="${b0?.h || 64}" decoding="async"><span>${esc(L.idea)}</span></button>`;
  return `<div class="mp" data-model-panel data-secs="${c.panelSecs ?? panelSecs(c.shop)}" role="region" aria-roledescription="${esc(t('mp.role'))}" aria-label="${esc(t('mp.label'))}">
<div class="mp-stage" data-mp-stage><div class="mp-tilt"><div class="mp-spin">
<a class="mp-face f-front" href="${esc(d0.href)}" tabindex="-1"><img src="${esc((im.thumb || im).src)}"${set ? ` data-srcset="${esc(set)}"` : ''} alt="${esc(d0.alt)}" width="${im.w}" height="${im.h}"${fab} fetchpriority="high"></a>
<a class="mp-face f-spare" href="${esc(d0.href)}" tabindex="-1" aria-hidden="true"><img alt="" width="${im.w}" height="${im.h}" decoding="async"></a>
</div></div><span class="mp-mark${isIdea(d0) ? '' : ' mp-mark-real'}" data-mp-mark>${esc(kindLabel(d0.kind))}</span>
${bubble}</div>
<div class="mp-info" data-mp-info><p class="mp-name"><a href="${esc(d0.href)}" data-mp-name>${esc(d0.name)}</a><span class="mp-colour">${c.lang === 'ar' ? '، ' : ', '}<span data-mp-colour>${esc(d0.colour)}</span></span></p>
<p class="mp-meta"><span data-mp-price>${price(d0.price, c, d0.unit)}</span><span aria-hidden="true"> · </span><span data-mp-note>${esc(note(d0.unit))}</span></p>
<a class="btn btn-primary mp-go" href="${esc(go0)}" data-mp-link>${esc(t('at.go'))}</a></div>
${list.length > 1 ? `<div class="mp-nav"><button type="button" class="mp-btn" data-mp-step="-1" aria-label="${esc(t('hero.prev'))}"><span aria-hidden="true">‹</span></button>${dots}<button type="button" class="mp-btn" data-mp-step="1" aria-label="${esc(t('hero.next'))}"><span aria-hidden="true">›</span></button></div>` : ''}
<p class="sr" aria-live="polite" data-mp-live></p>
<script type="application/json" data-mp-items>${JSON.stringify(data).replace(/</g, '\\u003c')}</script></div>`;
}
/** The head hint that fetches the panel's first picture, the fabric (the home page's largest paint), before the parser
 * reaches it; never the model, which waits in the bubble. The fabric paints first from its small copy (24 KB, the same
 * picture), and client/model-panel.ts brings in the full one once the page has loaded: the bolt is bigger than the model
 * picture it replaced, and Owner's order of 10 Dec 2026 asks for a first paint on phones no slower than before. */
function panelPreload(c: Ctx, first: HomeItem | undefined) {
  if (!first) return '';
  const im = panelData(first, c).img;
  return `<link rel="preload" as="image" href="${esc((im.thumb || im).src)}" fetchpriority="high">`;
}
/**
 * Runs right after "Our favourites" is read, before the first paint (its hash is in the CSP, see scripts/build.ts): it
 * applies the owner's state the page's first script chose (stars, samples) with the same rule as core/shop-settings.ts
 * favouriteList (tests/shop-settings.test.ts keeps them equal), so a returning visitor never sees the row change. With
 * 'auto' it uses the season of the build day (data-ev); client/model-panel.ts corrects it later while the row is off screen.
 */
export const FAV_JS = `(function(){try{var row=document.currentScript.previousElementSibling,s=window.lnShop,list=row&&row.querySelector('.favs');if(!s||!list)return;var E=${JSON.stringify(EVENT_SEASONS)},ev=s.season==='none'?'':s.season!=='auto'?s.season:row.getAttribute('data-ev')||'',want=E[ev]||[],star=s.star||[];var cells=[].slice.call(list.children).sort(function(a,b){return a.getAttribute('data-n')-b.getAttribute('data-n')});var shown=cells.filter(function(c){return s.samplesOnShop!==false||!c.hasAttribute('data-sample')});var out=shown.filter(function(c){return star.indexOf(c.getAttribute('data-fav'))>-1});var suits=function(c){var se=(c.getAttribute('data-se')||'').split(' ');for(var i=0;i<se.length;i++)if(want.indexOf(se[i])>-1)return true;return false};if(out.length<4){var pool=shown.filter(function(c){return out.indexOf(c)<0}),real=pool.filter(function(c){return c.hasAttribute('data-r')}),base=real.length?real:pool,ord=base.filter(suits).concat(base.filter(function(c){return !suits(c)})),lead=s.lead||[],at=function(c){var i=lead.indexOf(c.getAttribute('data-fam')||'');return i<0?lead.length:i};ord=ord.map(function(c,i){return[c,i]}).sort(function(a,b){return at(a[0])-at(b[0])||a[1]-b[1]}).map(function(e){return e[0]});for(var i=0;i<ord.length&&out.length<4;i++)out.push(ord[i])}for(var j=0;j<out.length;j++){out[j].hidden=false;list.appendChild(out[j])}for(var k=0;k<cells.length;k++)if(out.indexOf(cells[k])<0){cells[k].hidden=true;list.appendChild(cells[k])}}catch(e){}})();`;
/** "Our favourites", the first row under the hero: the starred products, filled up to four with the fabrics of the season
 * (core/shop-settings.ts favouriteList). Every candidate is in the page (the others hidden), so the live state only shows,
 * hides and orders them (FAV_JS before the first paint, client/model-panel.ts later); it is a sideways row of fixed height,
 * so nothing below it moves. */
function favouritesRow(c: Ctx, items: HomeItem[], favs: HomeItem[], ev: string | null): string {
  if (!favs.length) return '';
  const rest = items.filter(x => !favs.includes(x));
  return `<section class="wrap favs-band" aria-labelledby="favs-h" data-favs data-ev="${ev || ''}"><div class="section-head"><h2 id="favs-h">${esc(c.t('home.favs'))}</h2><a class="more" href="${path(c.lang, 'fabrics')}">${esc(c.t('all'))}</a></div>
<div class="picks favs" role="list">${[...favs, ...rest].map((x, i) => `<div role="listitem" data-fav="${x.id}" data-n="${items.indexOf(x)}"${x.real ? ' data-r="1"' : ''} data-fam="${esc(x.fam || '')}" data-se="${(x.seasons || []).join(' ')}"${x.p.sample ? ' data-sample="1"' : ''}${i < favs.length ? '' : ' hidden'}>${card(x.p, c, x.pid ? { v: x.v } : {})}</div>`).join('')}</div></section>${c.stateJs ? `<script>${FAV_JS}</script>` : ''}`;
}
function picksRow(c: Ctx, favs: HomeItem[] = []): string {
  // the leading family's other colours first (velvet in winter: those « Our top picks » does not show), one card each
  const seen = new Set(favs.filter(x => x.pid).map(x => x.v.id)), cols = leadColours(c, PICK_COLOURS).filter(x => !seen.has(x.v.id));
  const shown = [...favs.map(x => x.pid || x.id), ...cols.map(x => x.p.id)];
  const real = c.products.filter(p => p.real && p.status === 'published' && !shown.includes(p.id));
  const sale = c.products.filter(p => !p.real && p.compareAtMinor && p.compareAtMinor > p.priceMinor && p.status === 'published');
  const more = ['sat-gala', 'vel-opera', 'soie-aube', 'jer-mariniere', 'vel-sillon', 'cot-prairie', 'lai-refuge', 'den-celeste'].map(id => c.products.find(p => p.id === id)).filter((p): p is ProductPublic => !!p && !sale.includes(p));
  // the favourites row above shows the owner's stars; this row goes on with the other fabrics (none twice)
  const ps = [...real, ...sale, ...more].filter(p => !shown.includes(p.id)).slice(0, Math.max(10, real.length + 4));
  if (!ps.length && !cols.length) return '';
  // the other plain fabrics as a few of their colours each, never one card for 37 colours (Owner's colour cards, 17 Dec 2026)
  const items = fewColours(listingItems(ps), PICK_PLAIN);
  return `<section class="picks-band" aria-labelledby="picks-h"${ps.every(p => p.sample) ? ' data-sample="1"' : ''}><div class="wrap section-head"><h2 id="picks-h">${esc(c.t('home.picks'))}</h2><a class="more" href="${path(c.lang, 'fabrics')}">${esc(c.t('all'))}</a></div>
<div class="picks wrap" role="list">${cols.map(({ p, v }) => `<div role="listitem">${card(p, c, { v })}</div>`).join('')}${items.map(({ p, v, also }) => `<div role="listitem"${p.sample ? ' data-sample="1"' : ''}>${card(p, c, { v, also })}</div>`).join('')}</div></section>`;
}
/** The fabric of every print: a row of square product pictures (the fabric on its bolt), each a link to its fabric. */
export function realBand(c: Ctx, ps: ProductPublic[], id = 'tissu-reel'): string {
  const shots = ps.filter(p => p.real).flatMap(p => { const v = defaultVariant(p), m = photoOf(v); return m ? [{ p, v, m }] : []; });
  if (!shots.length) return '';
  return `<section class="at-band" id="${id}" aria-labelledby="${id}-h"><div class="wrap section-head"><h2 id="${id}-h">${esc(c.t('at.band'))}</h2></div>
<ul class="at-band-row" role="list">${shots.map(({ p, v, m }) => { const t = m.thumb || m; return `<li><a href="${c.productPath(p, c.lang)}#real"><img src="${esc(t.src)}" alt="${esc(altOf(p, v, m, c))}" width="${t.w}" height="${t.h}" loading="lazy" decoding="async"><span>${plaque(p, c)}${esc(nameOf(p, c.lang))}</span></a></li>`; }).join('')}</ul>
<p class="wrap note">${esc(c.t('at.bandNote'))} ${esc(c.t('at.legend'))}</p></section>`;
}
export function home(c: Ctx, alternates: PageMeta['alternates']): string {
  const l = c.lang, t = c.t, ps = c.products;
  // the model panel and "Our favourites" as the owner set them when this was built (the live state is applied in the browser)
  // with the in-season families of the build day, as the live state carries them (ShopState.lead), so the row the browser
  // orders again from the live state does not move
  const items = homeItems(c), st = { ...bakedState(c), lead: leadOf(c) }, ev = seasonEvent(st.season, buildDay);
  const panel = panelList(items, st, ev), favs = favouriteList(items, st, ev);
  const proof: [string, string][] = [[`#tissu-reel`, '1'], [path(l, 'fabrics'), '2'], [path(l, 'studio'), '3'], [path(l, 'cart'), '4'], [`${path(l, 'help')}#delivery`, '5'], [`${path(l, 'help')}#contact`, '6']];
  const lines = seasonLines(c), season = lines.map(e => seasonBand(c, e)).join('');
  const kick = lines.filter(e => !OFFER_SEASONS.includes(e.id)).map(e => `<p class="at-kick" ${seasonAttrs(e)}>${icon(MOTIF[e.id])}${esc(t(`sea.${e.id}.name`))} · ${esc(t(`sea.${e.id}.kick`))}</p>`).join('');
  const journal = c.journal?.cards(3) || [];
  const body = `<section class="hero hero-mp at-hero wrap">
<div class="hero-copy">${kick}<p class="at-brandline">${esc(pick(BRAND.tagline, l))}</p><h1>${esc(t('at.h1'))}</h1><p class="lead">${esc(t('hero.text'))}</p><p class="lead at-hero-go"><a class="btn btn-primary" href="${path(l, 'fabrics')}" data-hero-go>${esc(t('hero.cta'))}</a></p></div>
${modelPanel(c, items, panel)}
</section>
${season}
${favouritesRow(c, items, favs, ev)}
${picksRow(c, favs)}
<section class="wrap at-proof" id="preuves" aria-labelledby="preuves-h"><h2 id="preuves-h">${esc(t('at.proof'))}</h2>
<ul role="list">${proof.map(([href, n]) => `<li>${icon('check')}<span>${esc(t(`at.proof${n}`))} <a href="${href}">${esc(t(`at.proof${n}a`))}</a></span></li>`).join('')}</ul>
<div class="at-idea"><h3>${esc(t('at.idea'))}</h3><ol>${[1, 2, 3].map(i => `<li>${esc(t(`at.idea${i}`))}</li>`).join('')}</ol></div></section>
${realBand(c, ps)}
<section class="wrap at-post" aria-labelledby="post-h"><h2 id="post-h">${esc(t('at.postageTitle'))}</h2><div data-ladder='${JSON.stringify(ladderOf(c))}'><div class="at-ladder-box" data-ladder-table hidden></div><p data-ladder-text>${esc(t('at.postage'))}</p></div><p class="at-countries"><strong>${esc(t('at.countries'))}${labelColon(l).trimEnd()}</strong> ${countryNames(l).map(esc).join(', ')}.</p><a class="more" href="${path(l, 'help')}#delivery">${esc(t('foot.delivery'))}</a></section>
${journal.length ? `<section class="wrap section at-journal"><div class="section-head"><h2>${esc(c.journal!.label)}</h2><a class="more" href="${esc(c.journal!.home)}">${esc(t('all'))}</a></div><ul class="guides" role="list">${journal.map(j => `<li><a class="guide-card" href="${esc(j.href)}"><span class="guide-kicker">${esc(t('guide.min', { n: j.minutes }))}</span><strong>${esc(j.title)}</strong><span>${esc(j.excerpt)}</span></a></li>`).join('')}</ul></section>` : ''}`;
  return page({ title: t('meta.home.title'), desc: t('meta.home.desc'), path: path(l), alternates, xdefault: '/', page: 'home', extraHead: panelPreload(c, panel[0]), jsonld: [orgLd(c), { '@context': 'https://schema.org', '@type': 'WebSite', name: BRAND.name, url: `${c.base}${path(l)}`, inLanguage: l, potentialAction: { '@type': 'SearchAction', target: `${c.base}${path(l, 'search')}?q={q}`, 'query-input': 'required name=q' } }] }, c, body);
}
const guideCard = (g: Guide, c: Ctx) => `<li><a class="guide-card" href="${path(c.lang, 'guides', g.slug[c.lang])}"><span class="guide-kicker">${esc(c.t('guide.min', { n: g.minutes }))}</span><strong>${esc(g.title[c.lang])}</strong><span>${esc(g.desc[c.lang])}</span></a></li>`;

// ---------- listing ----------
/** Shown only once the owner has switched the sample fabrics off (html.no-samples, see stateScript): on a sample's own page
 * and on a list only samples fill, with the way to the real fabrics. client/shop-state.ts adds noindex and closes the basket. */
const sampleOff = (c: Ctx, list: boolean) => `<div class="sample-off" data-sample-off role="note"><p>${esc(c.t(list ? 'sample.offList' : 'sample.off'))}</p><a class="btn btn-primary" href="${path(c.lang, 'fabrics')}">${esc(c.t('sample.offCta'))}</a></div>`;
export interface ListingDef { kind: 'all' | 'material' | 'family' | 'use' | 'collection'; key: string; title: string; intro: string; products: ProductPublic[]; path: string; alternates: PageMeta['alternates'] }
function related(d: ListingDef, c: Ctx): string {
  const t = c.t, l = c.lang, count = (xs: string[]) => [...xs.reduce((m, x) => m.set(x, (m.get(x) || 0) + 1), new Map<string, number>())].sort((a, b) => b[1] - a[1]).map(x => x[0]);
  if ((d.kind === 'material' || d.kind === 'family') && d.key !== 'notions') {
    const uses = count(d.products.flatMap(p => p.uses)).slice(0, 3);
    return uses.length ? `<section class="wrap section"><div class="section-head"><h2>${esc(t('home.projects'))}</h2></div><ul class="guides" role="list">${uses.map(u => `<li><a class="guide-card" href="${path(l, 'projects', USE_SLUG[u][l])}"><strong>${esc(t(`use.${u}`))}</strong><span>${esc(t(`use.${u}.d`))}</span></a></li>`).join('')}</ul></section>` : '';
  }
  const names = c.shop?.families, fams = d.kind === 'use' ? publicFamiliesIn(d.products, names) : [];
  if (fams.length) {
    return `<section class="wrap section"><div class="section-head"><h2>${esc(t('nav.tissu'))}</h2></div><ul class="guides" role="list">${fams.map(f => `<li><a class="guide-card" href="${path(l, 'fabrics', familyPublicSlug(f.key, l, names, f.typed))}"><strong>${esc(familyPublicName(f.key, l, names, f.typed))}</strong></a></li>`).join('')}</ul></section>`;
  }
  if (d.kind === 'use' || d.key === 'notions') {
    const mats = (d.key === 'notions' ? ['cotton', 'linen', 'viscose'] : count(d.products.map(p => p.material)).slice(0, 3)).filter(m => MAT_SLUG[m] && !isPrivateMaterial(m) && c.products.some(p => p.material === m && !publicFamilyOf(p, c)));
    return mats.length ? `<section class="wrap section"><div class="section-head"><h2>${esc(t('home.materials'))}</h2></div><ul class="guides" role="list">${mats.map(m => `<li><a class="guide-card" href="${path(l, 'fabrics', MAT_SLUG[m][l])}"><strong>${esc(materialOf({ material: m }, c))}</strong><span>${esc(label(c, `mat.${m}.d`, ''))}</span></a></li>`).join('')}</ul></section>` : '';
  }
  return '';
}
export function listing(d: ListingDef, c: Ctx): string {
  const t = c.t, l = c.lang;
  // a filter value only the samples have goes with them when the owner switches them off (of: does this product have it)
  // `dot`: a colour shown before a value's name (the colour filter)
  const facet = (name: string, label: string, values: [string, string][], of?: (p: ProductPublic, v: string) => boolean, dot?: (v: string) => string) => values.length < 2 ? '' :
    `<fieldset class="facet"><legend>${esc(label)}</legend>${values.map(([v, txt]) => `<label class="check"${of ? sampleOnly({ products: d.products }, p => of(p, v)) : ''}><input type="checkbox" name="${name}" value="${v}"> ${dot ? `<i class="cdot" style="--c:${dot(v)}" aria-hidden="true"></i>` : ''}<span>${esc(txt)}</span> <small data-count="${name}:${v}"></small></label>`).join('')}</fieldset>`;
  const has = (fn: (p: ProductPublic) => string[]) => [...new Set(d.products.flatMap(fn))].filter(Boolean);
  // the colour families the listing really has, in the shop's colour order (core/colour.ts)
  const fams = Object.keys(FAMILY_SWATCH).filter(f => d.products.some(p => p.variants.some(v => familyOf(p, v) === f)));
  // the colours are a filter of the left column (owner, 5 Dec 2026), before « Motif »; on phones, in the Filters panel
  const filters = `<form class="filters" data-filters aria-label="${esc(t('list.filters'))}">
${d.kind !== 'material' ? facet('mat', t('f.material'), has(p => isPrivateMaterial(p.material) ? [] : [shownMaterial(p)]).map(m => [m, label(c, `mat.${m}`, m)]), (p, v) => shownMaterial(p) === v) : ''}
${facet('col', t('f.colour'), fams.map(f => [f, t(`col.${f}`)]), (p, v) => p.variants.some(x => familyOf(p, x) === v), f => FAMILY_SWATCH[f])}
${facet('pat', t('f.pattern'), has(p => [p.pattern]).map(x => [x, patternOf({ pattern: x }, c)]), (p, v) => p.pattern === v)}
${d.kind !== 'use' ? facet('use', t('f.use'), has(p => p.uses).map(u => [u, t(`use.${u}`)]), (p, v) => p.uses.includes(v)) : ''}
${facet('w', t('f.weight'), has(p => p.gsm ? [weightClass(p.gsm)] : []).map(x => [x, t(`w.${x}`)]))}
${facet('st', t('f.stretch'), has(p => p.real && !p.stretchPct ? [] : [p.stretchPct > 0 ? '1' : '0']).map(x => [x, t(x === '1' ? 'st.yes' : 'st.none')]))}
${facet('op', t('f.opacity'), has(p => p.opacity ? [p.opacity] : []).map(x => [x, `${t(`opac.${x}`)}`]))}
${facet('season', t('f.season'), has(p => p.seasons).map(x => [x, t(`season.${x}`)]), (p, v) => p.seasons.includes(v))}
<fieldset class="facet"${new Set(d.products.map(p => p.priceMinor)).size < 2 ? ' hidden' : ''}><legend>${esc(t('f.price'))}</legend><label class="range"><span class="sr">max</span><input type="range" name="pmax" min="200" max="5000" step="100" value="5000"><output data-pmax></output></label></fieldset>
<label class="check"><input type="checkbox" name="stock" value="1"> <span>${esc(t('f.stock'))}</span></label>
<button type="button" class="btn btn-ghost filters-close">${esc(t('list.show', { n: listingItems(d.products).length }))}</button></form>`;
  // the cards' picture: the fabric itself (first, since Owner's order of 10 Dec 2026), or worn (the « Par couleur » row
  // that stood above the list is gone: owner, 5 Dec 2026; the colours are in the filters)
  const twoViews = d.products.some(p => p.real && p.variants.some(v => (v.media || []).some(m => isIdea(m)) && (v.media || []).some(m => m.kind === 'photo')));
  const view = twoViews ? `<div class="at-view" role="group" aria-label="${esc(t('at.cardView'))}"><button type="button" data-view="fabric" aria-pressed="true">${esc(t('card.photo'))}</button><button type="button" data-view="worn" aria-pressed="false">${esc(t('at.worn'))}</button></div>` : '';
  // the grid and its structured list in one order: the in-season families first (a family page holds one family)
  const shownOrder = d.kind === 'family' ? d.products : leadFirst(d.products, fabricFamily, leadOf(c)), items = listingItems(shownOrder);
  const body = `${crumbs([[t('home'), path(l)], [t('nav.fabrics'), path(l, 'fabrics')], ...(d.kind === 'all' ? [] : [[d.title] as [string]])], c)}
<header class="wrap list-head"><h1>${esc(d.title)}</h1><p class="lead">${esc(d.intro)}</p>${d.products.length && d.products.every(p => p.sample) ? sampleOff(c, true) : ''}</header>
<div class="wrap list-bar"><button type="button" class="btn btn-ghost filters-open">${icon('filter')} ${esc(t('list.filters'))}</button>${view}<p class="result-count" data-result-count aria-live="polite">${esc(t('list.count', { n: items.length }))}</p>
<label class="sort">${esc(t('list.sort'))} <select data-sort><option value="rel">${esc(t('sort.relevance'))}</option><option value="new">${esc(t('sort.new'))}</option><option value="asc">${esc(t('sort.priceAsc'))}</option><option value="desc">${esc(t('sort.priceDesc'))}</option>${d.products.some(p => p.gsm) ? `<option value="light">${esc(t('sort.light'))}</option>` : ''}</select></label></div>
<div class="wrap chips-applied" data-applied aria-label="${esc(t('f.applied'))}"></div>
${d.kind === 'all' && publicFamiliesIn(c.products, c.shop?.families).length >= 2 ? `<nav class="wrap list-fams" aria-label="${esc(t('nav.families'))}">${tissuBlock(c, false)}</nav>` : ''}
<div class="wrap list-layout">${filters}<div class="results" data-list="${d.kind === 'all' ? 'all' : `${d.kind}:${esc(d.key)}`}">${grid(items, c, true)}<div class="empty" data-empty hidden><h2>${esc(t('empty.title'))}</h2><p>${esc(t('empty.text'))}</p><button class="btn btn-ghost" type="button" data-clear>${esc(t('list.clear'))}</button></div></div></div>${related(d, c)}`;
  const ld = [crumbLd([[t('home'), path(l)], [t('nav.fabrics'), path(l, 'fabrics')], ...(d.kind === 'all' ? [] : [[d.title, d.path] as [string, string]])], c),
    { '@context': 'https://schema.org', '@type': 'CollectionPage', name: d.title, description: d.intro, inLanguage: l, url: `${c.base}${d.path}`,
      mainEntity: { '@type': 'ItemList', numberOfItems: d.products.length, itemListElement: shownOrder.slice(0, 30).map((p, i) => ({ '@type': 'ListItem', position: i + 1, url: `${c.base}${c.productPath(p, l)}` })) } }];
  // a family, material or collection page shares its first fabric's own picture (Owner's order of 10 Dec 2026: the fabric
  // first wherever people look; finisher review: these pages still shared the brand image)
  const og = d.kind !== 'all' && d.kind !== 'use' && shownOrder[0] ? coverOf(shownOrder[0]) : undefined;
  return page({ title: `${d.kind === 'material' || d.kind === 'family' ? t('list.byMetre', { name: d.title }) : d.title} · ${BRAND.name}`, desc: clip(d.kind === 'collection' ? `${d.title}. ${t('meta.home.desc')}` : `${d.intro} ${t('list.count', { n: items.length })}.`, 158, `${pick(BRAND.descriptor, l)}: ${t('promise.2')}.`), path: d.path, ...(og ? { og: og.src } : {}), alternates: d.alternates, xdefault: d.alternates.fr, page: 'listing', jsonld: ld }, c, body);
}

// ---------- the Déstockage (Owner's order of 10 Dec 2026, core/clearance.ts) ----------
/**
 * The Déstockage page: the cards of the fabrics in it, at their clearance price. Every real fabric's card is baked, hidden
 * unless it is in the Déstockage of the bake, so the page follows the owner's changes live (client/shop-state.ts clearance())
 * without a deployment. While it is empty: a short honest page, kept out of search engines (noindex, no sitemap entry).
 */
export function clearancePage(products: ProductPublic[], c: Ctx, alternates: PageMeta['alternates'], o: { ids: ReadonlySet<string>; indexable: boolean }): string {
  const t = c.t, l = c.lang, title = t('dst.name'), here = path(l, 'clearance'), inIt = products.filter(p => o.ids.has(p.id));
  // only the first two cards shown are eager; a hidden card's picture never loads at high priority (finisher review, 10 Dec)
  const firstShown = new Set(inIt.slice(0, 2).map(p => p.id));
  const cards = products.map(p => { const h = card(p, c, { eager: firstShown.has(p.id) }); return o.ids.has(p.id) ? h : h.replace(/^<article class="([^"]*)"/, '<article class="$1" hidden'); }).join('');
  const body = `${crumbs([[t('home'), path(l)], [t('nav.fabrics'), path(l, 'fabrics')], [title]], c)}
<header class="wrap list-head"><h1>${esc(title)}</h1><p class="lead">${esc(t('dst.intro'))}</p><p class="note dst-note">${esc(t('dst.price'))}</p></header>
<div class="wrap" data-dst-page><div class="grid">${cards}</div>
<div class="empty dst-empty" data-dst-empty${inIt.length ? ' hidden' : ''}><h2>${esc(t('dst.emptyTitle'))}</h2><p>${esc(t('dst.emptyText'))}</p><a class="btn btn-ghost" href="${path(l, 'fabrics')}">${esc(t('nav.all'))}</a></div></div>`;
  const ld = inIt.length ? [crumbLd([[t('home'), path(l)], [t('nav.fabrics'), path(l, 'fabrics')], [title, here]], c),
    { '@context': 'https://schema.org', '@type': 'CollectionPage', name: title, description: t('dst.intro'), inLanguage: l, url: `${c.base}${here}`,
      mainEntity: { '@type': 'ItemList', numberOfItems: inIt.length, itemListElement: inIt.slice(0, 30).map((p, i) => ({ '@type': 'ListItem', position: i + 1, url: `${c.base}${c.productPath(p, l)}` })) } }] : [];
  const og = inIt[0] ? coverOf(inIt[0]) : undefined;
  return page({ title: `${title} · ${BRAND.name}`, desc: clip(`${t('dst.intro')} ${t('dst.price')}`, 158), path: here, ...(og ? { og: og.src } : {}), alternates, xdefault: alternates.fr, page: 'clearance', jsonld: ld, noindex: !o.indexable }, c, body);
}

// ---------- product ----------
export function product(p: ProductPublic, c: Ctx, alternates: PageMeta['alternates'], related: ProductPublic[]): string {
  if (p.real) return realProduct(p, c, alternates, related);
  const t = c.t, l = c.lang, name = nameOf(p, l), href = c.productPath(p, l), v0 = hasMedia(p) ? defaultVariant(p) : p.variants.find(v => v.stock !== 'out') || p.variants[0];
  const matHref = matPath(l, p.material);
  const sentence = p.material === 'notions' ? '' : t('pdp.sentence', { type: t(`type.${p.type}`), comp: comp(p, c), w: p.widthCm, g: p.gsm, drape: t(`drape.${p.drape}`), opac: t(`opac.${p.opacity}`) });
  const row = (k: string, v: string) => `<tr><th scope="row">${esc(t(k))}</th><td>${v}</td></tr>`;
  const facts = p.material === 'notions' ? row('pdp.ref', esc(v0.sku)) : [
    row('pdp.composition', esc(comp(p, c))), row('pdp.width', `${cmU(p.widthCm, c.lang)}`), row('pdp.weight', `${p.gsm} g/m² <small>(${esc(t(`w.${weightClass(p.gsm)}`))})</small>`),
    row('pdp.stretch', esc(p.stretchPct ? t('stretch.n', { p: p.stretchPct, w: p.stretchWay }) : t('stretch.0'))), row('pdp.opacity', esc(t(`opac.${p.opacity}`))),
    row('pdp.drape', `<span class="meter" role="img" aria-label="${esc(t(`drape.${p.drape}`))}">${[1, 2, 3, 4, 5].map(i => `<i class="${i <= p.drape ? 'on' : ''}"></i>`).join('')}</span> ${esc(t(`drape.${p.drape}`))}`),
    row('pdp.pattern', esc(t(`pat.${p.pattern}`)) + (p.scaleCm ? ` · ${esc(t('pdp.scale'))} ≈ ${cmU(p.scaleCm, c.lang)}` : '') + (p.repeatCm ? ` · ${esc(t('pdp.repeat'))} ${cmU(p.repeatCm, c.lang)}` : '')),
    row('pdp.direction', esc(t(`dir.${p.direction}`))), row('pdp.care', esc(p.care.map(x => t(`care.${x}`)).join(' · ') || t('pdp.unknown'))),
    row('pdp.uses', p.uses.map(u => `<a href="${path(l, 'projects', USE_SLUG[u][l])}">${esc(t(`use.${u}`))}</a>`).join(', ')),
    row('pdp.origin', esc(p.origin || t('pdp.unknown'))), row('pdp.certs', esc(p.certifications.length ? p.certifications.join(', ') : t('pdp.noCert'))), row('pdp.ref', `<span data-sku>${esc(v0.sku)}</span>`),
  ].join('');
  const draft = !p.reviewed.includes(l);
  const pub = { id: p.id, unit: p.unit, priceMinor: p.priceMinor, compareAtMinor: p.compareAtMinor, offer: p.offer, ...(p.normalMinor ? { normalMinor: p.normalMinor, priceUntil: p.priceUntil } : {}), core: p.core, collections: p.collections, incCm: p.incCm, minCm: p.minCm, pieceCm: p.pieceCm, widthCm: p.widthCm, name, variants: p.variants.map(v => ({ id: v.id, sku: v.sku, colour: v.colour, hex: v.hex, maxCm: v.maxCm, stock: v.stock, ...(v.media ? { media: v.media } : {}) })), material: p.material, sheen: p.sheen, repeatCm: p.repeatCm, direction: p.direction, fibre: p.composition[0]?.[0] || '', ...(hasMedia(p) ? { cover: p.cover } : {}) };
  // a sample shown on a model (AI): the same notice as the real fabrics, and its 3D drape stays one tap away (studio)
  const onModel = hasMedia(p) && galleryOf(p, v0).some(m => isIdea(m));
  const q0 = p.unit === 'm' ? Math.max(p.minCm, 100) : 1;
  const stepLabel = (up: boolean) => t(up ? 'at.moreLen' : 'at.less');
  const body = `${crumbs([[t('home'), path(l)], [t(`mat.${p.material}`), matHref], [name]], c)}
<div class="wrap pdp">
${hasMedia(p) ? gallery(p, v0, c, name, p.material !== 'notions' ? `<p class="links rg-3d"><a href="${path(l, 'studio')}?f=${v0.id}" data-3d-link>${icon('cube')} ${esc(t('pdp.3d'))}</a></p>` : '') : `<section class="gallery" aria-label="${esc(name)}"><figure class="main-img pinked"><img id="pdp-img" src="${swatchUrl(v0.id)}" alt="${esc(`${name}, ${t(`cn.${v0.colour}`)}`)}" width="800" height="800" fetchpriority="high"></figure>
<div class="views" role="group" aria-label="${esc(t('pdp.about'))}"><button type="button" class="view on" data-view="flat" aria-pressed="true">${esc(t('m.flat'))}</button><button type="button" class="view" data-view="drape" aria-pressed="false">${esc(t('m.drape'))} 3D</button><button type="button" class="view" data-view="macro" aria-pressed="false">${esc(t('studio.zoom'))}</button><button type="button" class="view" data-view="scale" aria-pressed="false">${esc(t('studio.scale'))}</button>${p.material !== 'notions' ? `<a class="view view-3d" href="${path(l, 'studio')}?f=${v0.id}">${icon('cube')} ${esc(t('pdp.3d'))}</a>` : ''}</div>
<p class="note">${esc(t('pdp.imgNote'))}</p></section>`}
<section class="buy">${p.sample ? sampleOff(c, false) : ''}${p.sample ? `<p class="pdp-badges"><span class="badge badge-sample" title="${esc(t('card.sampleTitle'))}">${esc(t('card.sample'))}</span></p>` : ''}<h1>${esc(name)}</h1>
<p class="buy-price">${price(p.priceMinor, c, p.unit)}${p.compareAtMinor ? ` <s class="was">${price(p.compareAtMinor, c)}</s><small class="omnibus">${esc(t('card.was'))}</small>` : ''}</p>
${onModel ? cutNotice(p, c, true) : ''}
${selvedge(p, c)}
<form class="buy-form" data-buy data-product='${esc(JSON.stringify(pub))}' method="dialog">
<fieldset class="colours"><legend>${esc(t('pdp.colour'))}${labelColon(l)}<strong data-colour-name>${esc(t(`cn.${v0.colour}`))}</strong></legend>${p.variants.map(v => { const n = v.stock === 'out' ? colourState(l, t(`cn.${v.colour}`), t('pdp.stock.out')) : t(`cn.${v.colour}`); return `<label class="sw${v.stock === 'out' ? ' sw-out' : ''}"><input type="radio" name="variant" value="${v.id}"${v.id === v0.id ? ' checked' : ''}${v.stock === 'out' ? ' disabled' : ''}><span style="--c:${v.hex};--c2:${v.hex2 || v.hex}" title="${esc(n)}"></span><span class="sr">${esc(n)}</span></label>`; }).join('')}</fieldset>
${p.unit === 'm' ? `<div class="qty"><label for="qty">${esc(t('pdp.length'))}</label><div class="stepper" data-inc><button type="button" data-step="-1" aria-label="${esc(stepLabel(false))}">−</button><input id="qty" name="qty" inputmode="numeric" pattern="[0-9]*" value="${q0 / 100}" aria-describedby="qty-help"><span class="suffix">${l === 'ar' ? 'م' : 'm'}</span><button type="button" data-step="1" aria-label="${esc(stepLabel(true))}">+</button></div>
<p id="qty-help" class="help" data-rule>${esc(t('pdp.rule', { max: String(maxCutCm(c.shop?.maxMetres) / 100) }))}</p>
<p class="help warn" data-nocont hidden></p><label class="check" data-split hidden><input type="checkbox" name="split"> <span>${esc(t('pdp.split'))}</span></label></div>`
    : `<div class="qty"><label for="qty">${esc(t('pdp.qty'))}</label><div class="stepper"><button type="button" data-step="-1" aria-label="−1">−</button><input id="qty" name="qty" inputmode="numeric" value="1"><button type="button" data-step="1" aria-label="+1">+</button></div><p class="help">${esc(p.pieceCm ? t('pdp.couponLen', { len: metres(p.pieceCm, intl(l)) }) : t('pdp.rulePiece'))}</p></div>`}
<p class="total">${esc(t('pdp.total'))} <strong data-total>${price(p.unit === 'm' ? Math.round(p.priceMinor * Math.max(p.minCm, 100) / 100) : p.priceMinor, c)}</strong> <small>${esc(t('cart.vat'))}</small></p>
<p class="stock" data-stock>${esc(t(p.comingBack ? 'pdp.stock.soon' : `pdp.stock.${v0.stock}`))}</p>${p.comingBack ? `<p class="note soon" data-soon>${esc(t('pdp.soon.text'))}</p>` : ''}
<div class="buy-actions"><button class="btn btn-primary btn-wide" type="submit" data-add>${icon('bag')} ${esc(t('pdp.add'))}</button></div>
${p.material !== 'notions' ? `<p class="links"><a href="${path(l, 'studio')}?f=${esc(v0.id)}" data-studio-link>${icon('cube')} ${esc(t('pdp.calc'))}</a></p>` : ''}
</form>
<section class="facts"><h2>${esc(t('pdp.facts'))}</h2><table>${facts}</table></section>
<section class="about"><h2>${esc(t('pdp.about'))}</h2>${p.editorial[l] ? `<p>${esc(p.editorial[l])}</p>` : ''}${sentence ? `<p>${esc(sentence)}</p>` : ''}${draft ? `<p class="badge badge-draft">${esc(t('pdp.draft'))}</p>` : ''}</section>
<details class="acc"><summary>${esc(t('pdp.delivery'))}</summary><p>${esc(t('pdp.deliveryText'))}</p></details>
<details class="acc"><summary>${esc(t('pdp.returns'))}</summary><p>${esc(t(p.unit === 'piece' ? 'pdp.returnsPiece' : 'pdp.returnsText'))}</p></details>
</section></div>
${related.length ? `<section class="wrap section"${related.every(x => x.sample) ? ' data-sample="1"' : ''}><div class="section-head"><h2>${esc(t('pdp.related'))}</h2></div>${grid(related, c)}</section>` : ''}
<div class="buybar" data-buybar hidden><span>${price(p.priceMinor, c, p.unit)}</span><button class="btn btn-primary" type="button" data-buybar-add>${esc(t('pdp.add'))}</button></div>`;
  const availability = (s: string) => s === 'out' ? 'https://schema.org/OutOfStock' : s === 'low' ? 'https://schema.org/LimitedAvailability' : 'https://schema.org/InStock';
  const offer = (v: ProductPublic['variants'][0]) => ({ '@type': 'Offer', price: (p.priceMinor / 100).toFixed(2), priceCurrency: 'EUR', availability: availability(v.stock), url: `${c.base}${href}?v=${v.id}`,
    ...(p.unit === 'm' ? { priceSpecification: { '@type': 'UnitPriceSpecification', price: (p.priceMinor / 100).toFixed(2), priceCurrency: 'EUR', referenceQuantity: { '@type': 'QuantitativeValue', value: 1, unitCode: 'MTR' } }, eligibleQuantity: { '@type': 'QuantitativeValue', minValue: p.minCm / 100, unitCode: 'MTR' } } : {}) });
  // pictures that exist: the model images when the sample has them, else its drawn swatch (the build makes SVG only)
  const pics = (v: PublicVariant) => { const g = galleryOf(p, v).filter(m => m.kind !== 'drawing'); return g.length ? g.map(m => `${c.base}${m.src}`) : [`${c.base}${swatchUrl(v.id)}`]; };
  const ld = [crumbLd([[t('home'), path(l)], [t(`mat.${p.material}`), matHref], [name, href]], c), {
    '@context': 'https://schema.org', '@type': p.variants.length > 1 ? 'ProductGroup' : 'Product', name, description: (p.editorial[l] || sentence).slice(0, 300), url: `${c.base}${href}`,
    brand: { '@type': 'Brand', name: BRAND.name }, image: pics(v0), material: comp(p, c), inLanguage: l,
    ...(p.variants.length > 1 ? { productGroupID: p.id, variesBy: 'https://schema.org/color', hasVariant: p.variants.map(v => ({ '@type': 'Product', sku: v.sku, name: `${name}, ${t(`cn.${v.colour}`)}`, color: t(`cn.${v.colour}`), image: pics(v), offers: offer(v) })) }
      : { sku: v0.sku, color: t(`cn.${v0.colour}`), offers: offer(v0) }),
    additionalProperty: p.material === 'notions' ? [] : [{ '@type': 'PropertyValue', name: t('pdp.width'), value: p.widthCm, unitCode: 'CMT' }, { '@type': 'PropertyValue', name: t('pdp.weight'), value: p.gsm, unitText: 'g/m²' }],
  }];
  const og = hasMedia(p) ? coverOf(p, v0) : undefined;
  return page({ title: `${name} · ${t(`mat.${p.material}`)} · ${BRAND.name}`, desc: clip([p.editorial[l], sentence].filter(Boolean).join(' ') || `${name}. ${t('foot.tagline')} ${t('mat.notions.d')}`), path: href, alternates, xdefault: alternates.fr, page: p.material === 'notions' ? 'product-notion' : 'product', jsonld: ld, ...(og && og.kind !== 'drawing' ? { og: og.src } : {}) }, c, body);
}
/** Lengths in the page's own words and digits ("10 cm", "10 سم"), so right-to-left text keeps them in order. */
const cmText = (n: number, l: Lang) => new Intl.NumberFormat(intl(l), { style: 'unit', unit: 'centimeter' }).format(n);
/** Near the price: the fabric comes unstitched, cut to the customer's length (or as the stated piece); when a garment is
 * shown (idea), it is a sewing idea that is not for sale. Empty for a piece without a garment. */
export function noticeText(p: ProductPublic, c: Ctx, idea: boolean): string {
  const l = c.lang, len = { min: metres(p.minCm, intl(l)), inc: cmText(p.incCm, l) };
  return p.unit === 'm' ? c.t(idea ? 'pdp.cutNotice' : 'pdp.cutOnly', len)
    : !idea ? '' : p.pieceCm ? c.t('pdp.pieceNotice', { len: metres(p.pieceCm, intl(l)) }) : c.t('pdp.ideaNotice');
}
function cutNotice(p: ProductPublic, c: Ctx, idea: boolean): string {
  const text = noticeText(p, c, idea);
  return text ? `<p class="cut-notice" data-cut-notice>${icon('scissors')}<span>${esc(text)}</span></p>` : '';
}

// ---------- product page of a real fabric: the fabric first (Owner, 10 Dec 2026), its sewing idea one tap away, the owner's facts only ----------
/**
 * The gallery: one slide per picture of the colourway (swipe on phones, arrows and thumbnails), each labelled. The
 * picture is as big as the screen allows, in one 4:5 frame for every picture, and nothing sits on it but its
 * small label: the buttons (fabric / inspiration, full screen, 3D) are in the bar under it (owner, 3 December 2026).
 * A tap or click on the picture, or the Enlarge button, opens the full-screen viewer (client/viewer.ts).
 */
/** How the 3D bolt's cloth catches the light: the fabric's family decides (velvet pile, satin sheen, matte for the rest). */
export const boltLook = (p: Pick<ProductPublic, 'family' | 'material' | 'type'>): 'velvet' | 'satin' | 'matte' => { const f = fabricFamily(p), m = p.material; return f === 'velvet' || m === 'velvet' ? 'velvet' : f === 'satin' || m === 'satin' || m === 'silk' ? 'satin' : 'matte'; };
/** The note under the gallery's pictures: the screen's colours for a fabric picture, the sewing idea's note on a model. */
const galleryNote = (p: ProductPublic, v: PublicVariant, t: Ctx['t']) => { const g = galleryOf(p, v), first = g[0]; return !g.some(m => isIdea(m)) && p.real ? t('pdp.photoNote') : isIdea(first) ? t('pdp.idea.note') : first?.kind === 'drawing' ? t('pdp.imgNote') : t('pdp.photoNote'); };
/** Phones (viewer re-test, 28 Dec 2026): the gallery's two notes stand under the colour chips, so the chips are on the first
 * screen; the gallery's own copy is hidden there (site.css), and wider screens keep it where it was. */
const phoneNotes = (p: ProductPublic, v: PublicVariant, t: Ctx['t']) =>
  `<div class="pdp-notes-m" data-notes-m><p class="note" data-rg-note-m>${esc(galleryNote(p, v, t))}</p>${galleryOf(p, v).some(m => isIdea(m)) ? `<p class="note" data-rg-more-m>${esc(t('pdp.idea.more'))}</p>` : ''}</div>`;
function gallery(p: ProductPublic, v: PublicVariant, c: Ctx, name: string, after = ''): string {
  const t = c.t, g = galleryOf(p, v), L = mediaLabels(c), first = g[0], hasIdea = g.some(m => isIdea(m)), photo = g.findIndex(m => m.kind === 'photo' || m.kind === 'drawing');
  const note = galleryNote(p, v, t);
  const nav = (k: 'prev' | 'next', d: number) => `<button type="button" class="rg-nav rg-${k}" data-rg="${d}" aria-label="${esc(t(k === 'prev' ? 'pdp.prevImg' : 'pdp.nextImg'))}"><span aria-hidden="true">${k === 'prev' ? '‹' : '›'}</span></button>`;
  // the button in the bar goes to the other kind: from the fabric (first since Owner's order of 10 Dec 2026) to its sewing
  // idea, and back (client/gallery.ts keeps it right as the visitor moves)
  const idea = g.findIndex(m => isIdea(m)), onIdea = isIdea(first);
  const jump = hasIdea && photo >= 0 && idea >= 0 ? `<button type="button" class="rg-jump" data-go="${onIdea ? photo : idea}" data-fabric="${esc(t('pdp.gal.fabric'))}" data-style="${esc(t('card.idea'))}">${esc(t(onIdea ? 'pdp.gal.fabric' : 'card.idea'))}</button>` : '';
  return `<section class="gallery rg" aria-label="${esc(`${t('pdp.photos')}${labelColon(c.lang)}${name}`)}" data-gallery data-bolt-look="${boltLook(p)}" data-bolt-hint="${esc(t('pdp.bolt3d'))}" data-bolt-turn="${esc(t('pdp.bolt.turn', { name, colour: colourOf(v, c) }))}" data-cv-title="${esc(t('cv.title'))}" data-cv-colour="${esc(colourOf(v, c))}" data-cv-light="${esc(t('cv.light'))}" data-cv-left="${esc(t('cv.left'))}" data-cv-right="${esc(t('cv.right'))}">
<div class="rg-main"><div class="rg-stage"><ul class="rg-track" role="list" tabindex="0" aria-label="${esc(t('pdp.photos'))}">${slidesHtml(p, v, m => altOf(p, v, m, c), L)}</ul>${g.length > 1 ? nav('prev', -1) + nav('next', 1) : ''}</div>
<div class="rg-bar"><span class="rg-dots" aria-hidden="true">${dotsHtml(p, v)}</span>${jump}<button type="button" class="rg-zoom" data-rg-zoom aria-haspopup="dialog" data-viewer="${esc(t('pdp.viewer'))}" data-hint="${esc(t('pdp.zoomHint'))}" data-close="${esc(t('tryon.close'))}" data-prev="${esc(t('pdp.prevImg'))}" data-next="${esc(t('pdp.nextImg'))}">${icon('expand')}<span>${esc(t('pdp.zoom'))}</span></button>${after}</div></div>
${g.length > 1 ? `<div class="rg-thumbs" role="group" aria-label="${esc(t('pdp.photos'))}">${thumbsHtml(p, v, L)}</div>` : ''}<p class="note rg-note" data-rg-note>${esc(note)}</p>${hasIdea ? `<p class="note rg-more" data-rg-more>${esc(t('pdp.idea.more'))}</p>` : ''}</section>`;
}
/**
 * Daily SEO/GEO (30 Dec 2026, Abdullah: GEO on every fabric page, and on every new one): each real fabric page asks the
 * questions shoppers and assistants ask, and answers them in a sentence from the owner's confirmed facts only: width (and
 * the cut rule), the metres a garment takes (the Studio's own whole-metre figure, size M), the colours, what it is made of
 * (only when the composition is confirmed or the material is public) and its uses. Never a price (the Worker patches live
 * prices), never a guessed fibre, weight or origin. Built from the data, so a new fabric gets it with no extra step.
 */
export function productFaq(p: ProductPublic, c: Ctx, name: string, madeOf: string): [string, string][] {
  const t = c.t, l = c.lang, out: [string, string][] = [], w = p.widthCm ? cmText(p.widthCm, l) : '';
  if (w) out.push([t('pdp.faq.wQ', { name }), `${t('pdp.faq.wA', { name, w })} ${p.unit === 'm' ? t('pdp.rule', { max: String(maxCutCm(c.shop?.maxMetres) / 100) }) : p.pieceCm ? t('pdp.couponLen', { len: metres(p.pieceCm, intl(l)) }) : ''}`.trim()]);
  const g = garmentsOf(p)[0];
  if (w && g && p.unit === 'm') { const garment = t(`c.g.${g}`), len = metres(wholeMetres(orderCm(p, g, DEFAULT_SIZE)), intl(l)); out.push([t('pdp.faq.mQ', { name, garment }), `${t('pdp.faq.mA', { name, garment, len, w })} ${t('c.verify')}`]); }
  const cols = p.variants.map(v => colourOf(v, c));
  if (cols.length) out.push([t('pdp.faq.cQ', { name }), t(cols.length === 1 ? 'pdp.faq.c1' : 'pdp.faq.cn', { name, n: String(cols.length), list: cols.join(l === 'ar' ? '، ' : ', ') })]);
  if (madeOf) out.push([t('pdp.faq.madeQ', { name }), /[.!?؟]$/.test(madeOf) ? madeOf : `${madeOf}.`]);
  const uses = p.uses.filter(u => USE_SLUG[u]).map(u => { const s = t(`use.${u}`); return l === 'de' ? s : s.toLocaleLowerCase(intl(l)); });
  if (uses.length) out.push([t('pdp.faq.uQ', { name }), t('pdp.faq.uA', { name, uses: uses.join(l === 'ar' ? '، ' : ', ') })]);
  return out;
}
function realProduct(p: ProductPublic, c: Ctx, alternates: PageMeta['alternates'], related: ProductPublic[]): string {
  const t = c.t, l = c.lang, name = nameOf(p, l), href = c.productPath(p, l), v0 = defaultVariant(p), mat = materialOf(p, c), mHref = matPath(l, p.material);
  const row = (k: string, v: string) => `<tr><th scope="row">${esc(t(k))}</th><td>${v}</td></tr>`;
  const known = p.compositionConfirmed && p.composition.length;
  // the description starts with what the fabric is made of (composition when confirmed, else the material as stated; a
  // material the shop never names in public says the composition is being confirmed), then staff's short praise of the
  // material (six languages, editable in the admin)
  const fam = publicFamilyOf(p, c), famName = fam ? familyPublicName(fam, l, c.shop?.families, p.familyName) : '', famHref = fam ? path(l, 'fabrics', familyPublicSlug(fam, l, c.shop?.families, p.familyName)) : '';
  // the breadcrumb goes through the fabric's family when it has a public one (its material then has no page of its own)
  const up: [string, string] = fam ? [famName, famHref] : mat ? [mat, mHref] : [t('nav.all'), path(l, 'fabrics')];
  const said = (k: string, v: string) => `${t(k)}${l === 'fr' ? ' : ' : ': '}${v}`;
  const madeOf = known ? said('pdp.composition', comp(p, c)) : mat ? said('pdp.material', mat) : isPrivateMaterial(p.material) ? said('pdp.composition', t('pdp.compToCome')) : '';
  const facts = [
    fam ? row('nav.tissu', `<a href="${famHref}" data-family-link>${esc(famName)}</a>`) : '',
    mat ? row('pdp.material', esc(mat)) : '', known ? row('pdp.composition', esc(comp(p, c))) : shownMaterial(p) !== p.material ? row('pdp.composition', esc(t('pdp.compToCome'))) : '', p.widthCm ? row('pdp.width', `${cmU(p.widthCm, c.lang)}`) : '',
    p.type ? row('pdp.quality', esc(typeOf(p, c))) : '', p.pattern ? row('pdp.pattern', esc(patternOf(p, c)) + (p.repeatCm ? ` · ${esc(t('pdp.repeat'))} ${cmU(p.repeatCm, c.lang)}` : '')) : '',
    p.gsm ? row('pdp.weight', `${p.gsm} g/m²`) : '', p.care.length || p.careNote ? row('pdp.care', esc([...p.care.map(x => t(`care.${x}`)), p.careNote || ''].filter(Boolean).join(' · '))) : '',
    p.uses.length ? row('pdp.uses', p.uses.filter(u => USE_SLUG[u]).map(u => `<a href="${path(l, 'projects', USE_SLUG[u][l])}">${esc(t(`use.${u}`))}</a>`).join(', ')) : '',
    p.origin ? row('pdp.origin', esc(p.origin)) : '', row('pdp.ref', `<span data-sku>${esc(itemNo(v0.sku))}</span>`),
  ].join('');
  // a plain fabric is never called a print (owner, 11 Dec 2026): no motif and no name, in words that fit any gender
  const sentence = p.widthCm ? t(p.pattern === 'solid' ? 'pdp.realPlain' : 'pdp.real', { type: typeOf(p, c), name, w: p.widthCm }) : '';
  const faq = productFaq(p, c, name, known || mat ? madeOf : '');
  const cm = (n: number) => cmText(n, l);
  const hasIdea = p.variants.some(v => galleryOf(p, v).some(m => isIdea(m))), notice = cutNotice(p, c, hasIdea);
  const draft = !p.reviewed.includes(l), unit = priceOfVariant(p, v0);
  // the Christmas price's normal price goes with it (core/xmas.ts): the page's script must never take 20 % twice; and a
  // Déstockage baked into the page with the prices it replaced (core/offers.ts effective), so the page script gives them back
  // the day the owner takes the fabric out of it (fixer round 4, 11 Dec 2026: the page kept 3,00 € while the bill said 3,75 €)
  const pub = { id: p.id, unit: p.unit, priceMinor: p.priceMinor, ...(p.normalMinor ? { normalMinor: p.normalMinor, priceUntil: p.priceUntil } : {}), ...(p.clearance ? { clearance: p.clearance } : {}), core: p.core, collections: p.collections, incCm: p.incCm, minCm: p.minCm, pieceCm: p.pieceCm, widthCm: p.widthCm, name, real: true, cover: p.cover,
    variants: p.variants.map(v => ({ id: v.id, sku: v.sku, colour: v.colour, cn: colourOf(v, c), hex: v.hex, maxCm: v.maxCm, stock: v.stock, ...(v.priceMinor ? { priceMinor: v.priceMinor } : {}), ...(v.normalMinor ? { normalMinor: v.normalMinor } : {}), media: v.media || [] })),
    material: p.material, sheen: p.sheen, ...(clothOf(fabricFamily(p)) !== 'plain' ? { cloth: clothOf(fabricFamily(p)) } : {}), repeatCm: p.repeatCm, direction: p.direction, fibre: '' };
  const sw = (v: PublicVariant) => (v.media || []).find(m => m.kind === 'photo')?.swatch;
  // a sold-out colour says so on its swatch (tooltip and screen reader), not only its name: « Gris : Épuisé »
  const swName = (v: PublicVariant) => v.stock === 'out' ? colourState(l, colourOf(v, c), t('pdp.stock.out')) : colourOf(v, c);
  // Owner's list (4 Dec 2026): the product page is simple. One length in whole metres (1 m on arrival), the amount on
  // the button, and one clear link to the 3D Studio, where the garment, the size and the metres it takes are chosen.
  const q0 = p.unit === 'm' ? Math.max(p.minCm, 100) : 1, total0 = p.unit === 'm' ? fabricMinor(unit, q0) : unit;
  const stepLabel = (up: boolean) => t(up ? 'at.moreLen' : 'at.less');
  const rolls = p.variants.flatMap(v => { const m = photoOf(v); return m ? [{ v, m }] : []; });
  // the add button sits right under the length (re-test 1: on a 1440 x 900 desktop it was below the first screen), and a
  // real fabric's stock line names only « Épuisé » or « Bientôt de retour »: its rolls are not counted on the website, so
  // « En stock » or « Stock limité » would claim what nobody checked
  const realStock = (x: typeof p, v: typeof v0) => x.comingBack ? 'pdp.stock.soon' : v.stock === 'out' ? 'pdp.stock.out' : '';
  const body = `${crumbs([[t('home'), path(l)], up, [name]], c)}
<div class="wrap pdp pdp-real at-pdp">
<header class="pdp-head"><h1>${esc(name)}</h1>
<p class="pdp-sub">${plaque(p, c)}<span data-colour-head>${esc(colourOf(v0, c))}</span></p>
<p class="buy-price">${price(unit, c, p.unit)}${p.clearance && p.compareAtMinor && p.offer ? ` <s class="was">${price(p.compareAtMinor, c)}</s> <span class="badge badge-offer">−${p.offer.pct} %</span><small class="omnibus">${esc(t('card.was'))}</small>` : ''}${p.widthCm ? `<span class="pdp-width"> · ${esc(t('at.widthLine', { w: `${cmU(p.widthCm, c.lang)}` }))}${otherWidths(p, c.products).map(({ q, map }) => { const b = c.productPath(q, c.lang), to = map[v0.id]; return ` · <a href="${b}${to ? `${b.includes('?') ? '&' : '?'}v=${to}` : ''}" data-wbase="${b}" data-wmap='${esc(JSON.stringify(map))}'>${esc(t('card.alsoWidth', { w: `${cmU(q.widthCm!, c.lang)}` }))}</a>`; }).join('')}</span>` : ''}</p>${p.clearance ? `<p class="buy-dst"><span class="badge badge-dst">${esc(t('dst.name'))}</span> ${esc(p.clearance.colours ? t('dst.some', { n: String(p.clearance.colours.length) }) : t('dst.pdp'))}</p>` : ''}</header>
${gallery(p, v0, c, name)}
<section class="buy">
${notice}
<form class="buy-form" data-buy data-real data-product='${esc(JSON.stringify(pub))}' method="dialog">
<fieldset class="colours"><legend>${esc(t('pdp.colour'))}${labelColon(l)}<strong data-colour-name>${esc(colourOf(v0, c))}</strong>${p.variants.length > 1 ? `<span class="sw-pos" data-colour-pos> · <bdi>${p.variants.indexOf(v0) + 1} / ${p.variants.length}</bdi></span>` : ''}</legend>${p.variants.map(v => `<label class="sw${v.stock === 'out' ? ' sw-out' : ''}${sw(v) ? ' sw-photo' : ''}"><input type="radio" name="variant" value="${v.id}"${v.id === v0.id ? ' checked' : ''}${v.stock === 'out' ? ' disabled' : ''}><span style="--c:${v.hex};--c2:${v.hex2 || v.hex}${sw(v) ? `;background-image:url(${sw(v)!.src})` : ''}" title="${esc(swName(v))}"></span><span class="sr">${esc(swName(v))}</span></label>`).join('')}${p.variants.length > 1 ? '<output class="sw-loupe" aria-hidden="true" hidden></output>' : ''}</fieldset>${phoneNotes(p, v0, t)}
${p.unit === 'm' ? `<div class="qty"><label for="qty">${esc(t('pdp.length'))}</label><div class="stepper" data-inc><button type="button" data-step="-1" aria-label="${esc(stepLabel(false))}">−</button><input id="qty" name="qty" inputmode="numeric" pattern="[0-9]*" value="${q0 / 100}" aria-describedby="qty-help"><span class="suffix">${l === 'ar' ? 'م' : 'm'}</span><button type="button" data-step="1" aria-label="${esc(stepLabel(true))}">+</button></div>
<p id="qty-help" class="help" data-rule>${esc(t('pdp.rule', { max: String(maxCutCm(c.shop?.maxMetres) / 100) }))}</p>
<p class="help warn" data-nocont hidden></p><label class="check" data-split hidden><input type="checkbox" name="split"> <span>${esc(t('pdp.split'))}</span></label></div>`
    : `<div class="qty"><label for="qty">${esc(t('pdp.qty'))}</label><div class="stepper"><button type="button" data-step="-1" aria-label="−1">−</button><input id="qty" name="qty" inputmode="numeric" value="1"><button type="button" data-step="1" aria-label="+1">+</button></div><p class="help">${esc(p.pieceCm ? t('pdp.couponLen', { len: metres(p.pieceCm, intl(l)) }) : t('pdp.rulePiece'))}</p></div>`}
<p class="stock" data-stock${realStock(p, v0) ? '' : ' hidden'}>${esc(realStock(p, v0) ? t(realStock(p, v0)) : '')}</p>${p.comingBack ? `<p class="note soon" data-soon>${esc(t('pdp.soon.text'))}</p>` : ''}
<p class="s3-have pdp-have" data-have aria-live="polite" hidden></p><div class="buy-actions"><button class="btn btn-primary btn-wide" type="submit" data-add>${icon('bag')} <span>${esc(t('pdp.add'))}</span><span class="add-amt" data-add-amt> · ${price(total0, c)}</span></button></div>
<ul class="buy-trust" role="list" data-buy-trust><li><a href="#pdp-ticket"><b>${esc(t('pdp.delivery'))}${labelColon(l)}</b><span data-trust-ship>${esc(t('pdp.deliveryText'))}</span></a></li><li data-trust-pay hidden></li><li><a href="#pdp-returns" data-trust-returns>${esc(t('pdp.returns'))}<span aria-hidden="true"> ›</span></a></li></ul>
<div class="at-ticket" id="pdp-ticket"><p class="total"><span>${esc(t('at.t.fabric'))}${p.unit === 'm' ? `${labelColon(l)}<span data-ticket-len>${num(lenText(q0, l))}</span>` : ''}</span> <strong data-total>${price(total0, c)}</strong> <small>${esc(t('cart.vat'))}</small></p><div data-ticket-delivery data-parcel='${JSON.stringify({ unit: p.unit, widthCm: p.widthCm, ...(p.gsm ? { gsm: p.gsm } : {}), ...(p.weightGm ? { weightGm: p.weightGm } : {}) })}'></div><p class="help" data-ticket-note>${esc(t('at.postage'))}</p></div>
${p.unit === 'm' ? `<p class="links pdp-studio"><a class="btn btn-ghost btn-wide" href="${path(l, 'studio')}?f=${esc(v0.id)}" data-studio-link>${icon('cube')} <span>${esc(t('pdp.calc'))}</span></a></p>` : ''}
<p class="at-ask"><button type="button" class="btn-link" data-concierge aria-haspopup="dialog">${icon('chat')}<span>${esc(t('at.ask'))}</span></button></p>
</form>
<section class="facts"><h2>${esc(t('pdp.facts'))}</h2><table>${facts}</table></section>
${faq.length ? `<section class="pdp-faq" data-pdp-faq><h2>${esc(t('pdp.faq'))}</h2>${faq.map(([q, a]) => `<h3>${esc(q)}</h3><p>${esc(a)}</p>`).join('')}</section>` : ''}
<section class="about"><h2>${esc(t('pdp.about'))}</h2>${madeOf ? `<p class="about-made" data-made-of>${esc(madeOf)}</p>` : ''}${FAMILY_PRAISE[fabricFamily(p)]?.[l] ? `<p data-family-praise>${esc(FAMILY_PRAISE[fabricFamily(p)][l])}</p>` : ''}${p.editorial[l] ? `<p data-praise>${esc(p.editorial[l])}</p>` : ''}${sentence ? `<p>${esc(sentence)}</p>` : ''}<p data-sold-note>${esc(t(p.variants.some(v => galleryOf(p, v).some(m => isIdea(m))) ? 'pdp.idea.note' : 'pdp.unstitched'))}</p>${draft ? `<p class="badge badge-draft">${esc(t('pdp.draft'))}</p>` : ''}</section>
<details class="acc"><summary>${esc(t('pdp.delivery'))}</summary><p>${esc(t('pdp.deliveryText'))}</p></details>
<details class="acc" id="pdp-returns"><summary>${esc(t('pdp.returns'))}</summary><p>${esc(t(p.unit === 'piece' ? 'pdp.returnsPiece' : 'pdp.returnsText'))}</p></details>
</section></div>
${rolls.length ? `<section class="at-band" id="rouleaux" aria-labelledby="rouleaux-h"><div class="wrap section-head"><h2 id="rouleaux-h">${esc(t('at.band'))}</h2></div>
<ul class="at-band-row" role="list">${rolls.map(({ v, m }) => { const th = m.thumb || m; return `<li><a href="?v=${esc(v.id)}#real" data-band-v="${esc(v.id)}"><img src="${esc(th.src)}" alt="${esc(altOf(p, v, m, c))}" width="${th.w}" height="${th.h}" loading="lazy" decoding="async"><span>${esc(colourOf(v, c))}</span></a></li>`; }).join('')}</ul>
<p class="wrap note">${esc(t('at.bandNote'))} ${esc(t('at.legend'))}</p></section>` : ''}
${related.length ? `<section class="wrap section"${related.every(x => x.sample) ? ' data-sample="1"' : ''}><div class="section-head"><h2>${esc(t('at.sameProject'))}</h2></div>${grid(related, c)}</section>` : ''}
${(reads => reads.length ? `<section class="wrap section at-journal"><div class="section-head"><h2>${esc(c.journal!.label)}</h2><a class="more" href="${esc(c.journal!.home)}">${esc(t('all'))}</a></div><ul class="guides" role="list">${reads.map(j => `<li><a class="guide-card" href="${esc(j.href)}"><span class="guide-kicker">${esc(t('guide.min', { n: j.minutes }))}</span><strong>${esc(j.title)}</strong><span>${esc(j.excerpt)}</span></a></li>`).join('')}</ul></section>` : '')(c.journal?.forProduct(p, 2) || [])}
<div class="buybar" data-buybar hidden><span class="bb-line">${p.unit === 'm' ? `<span data-bb-len>${num(lenText(q0, l))}</span> · ` : ''}<span data-bb-amt>${price(total0, c)}</span></span><button class="btn btn-primary" type="button" data-buybar-add>${esc(t('pdp.add'))}</button></div>`;
  const abs = (s: string) => `${c.base}${s}`;
  const images = (v: PublicVariant) => { const g = galleryOf(p, v).filter(m => m.kind !== 'drawing'); return [...g.filter(m => m.kind === 'photo'), ...g.filter(m => m.kind !== 'photo')].map(m => abs(m.src)); };
  const availability = (s: string) => s === 'out' ? 'https://schema.org/OutOfStock' : s === 'low' ? 'https://schema.org/LimitedAvailability' : 'https://schema.org/InStock';
  const offer = (v: PublicVariant) => { const pr = (priceOfVariant(p, v) / 100).toFixed(2); return { '@type': 'Offer', price: pr, priceCurrency: 'EUR', availability: availability(p.comingBack ? 'out' : v.stock), itemCondition: 'https://schema.org/NewCondition', url: `${c.base}${href}?v=${v.id}`,
    ...(p.unit === 'm' ? { priceSpecification: { '@type': 'UnitPriceSpecification', price: pr, priceCurrency: 'EUR', valueAddedTaxIncluded: true, billingIncrement: p.incCm / 100, referenceQuantity: { '@type': 'QuantitativeValue', value: 1, unitCode: 'MTR' } }, eligibleQuantity: { '@type': 'QuantitativeValue', minValue: p.minCm / 100, unitCode: 'MTR' } } : {}) }; };
  const ld = [crumbLd([[t('home'), path(l)], up, [name, href]], c), {
    '@context': 'https://schema.org', '@type': p.variants.length > 1 ? 'ProductGroup' : 'Product', name, description: [p.editorial[l], sentence].filter(Boolean).join(' ').slice(0, 300) || name, url: `${c.base}${href}`,
    brand: { '@type': 'Brand', name: BRAND.name }, image: images(v0), ...(p.compositionConfirmed && p.composition.length ? { material: comp(p, c) } : {}), ...(p.pattern && p.pattern !== 'solid' ? { pattern: patternOf(p, c) } : {}), inLanguage: l,
    ...(p.variants.length > 1 ? { productGroupID: itemNo(p.ref || p.id), variesBy: 'https://schema.org/color', hasVariant: p.variants.map(v => ({ '@type': 'Product', sku: itemNo(v.sku), name: `${name}, ${colourOf(v, c)}`, color: colourOf(v, c), image: images(v), offers: offer(v) })) }
      : { sku: itemNo(v0.sku), color: colourOf(v0, c), offers: offer(v0) }),
    ...(p.widthCm ? { additionalProperty: [{ '@type': 'PropertyValue', name: t('pdp.width'), value: p.widthCm, unitCode: 'CMT' }] } : {}),
  }, ...(faq.length ? [{ '@context': 'https://schema.org', '@type': 'FAQPage', inLanguage: l, mainEntity: faq.map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })) }] : [])];
  const og = coverOf(p, v0);
  // the title names the fabric once: its material (else its family) is left out when the name already is it or starts
  // with it as a whole word (« Velours », « Popeline 110 cm »), so never « Velours · Velours · Avenue Tissu »
  const kindName = mat || famName, lcName = name.toLocaleLowerCase(l), lcKind = kindName.toLocaleLowerCase(l);
  const nameSaysKind = !!lcKind && lcName.startsWith(lcKind) && !/[\p{L}\p{N}]/u.test(lcName.charAt(lcKind.length));
  return page({ title: [name, nameSaysKind ? '' : kindName, BRAND.name].filter(Boolean).join(' · '), desc: clip([p.editorial[l], sentence, noticeText(p, c, hasIdea)].filter(Boolean).join(' ')), path: href, alternates, xdefault: alternates.fr, page: 'product', jsonld: ld, ...(og ? { og: og.src } : {}) }, c, body);
}

// ---------- tools and content pages ----------
const shell = (c: Ctx, m: Omit<PageMeta, 'alternates'> & { alternates?: PageMeta['alternates']; key: RouteKey }, inner: string) =>
  page({ ...m, alternates: m.alternates || Object.fromEntries(LANG_LIST.map(x => [x, path(x, m.key)])), xdefault: path('fr', m.key) }, c, inner);
export function searchPage(c: Ctx): string {
  const t = c.t;
  return shell(c, { key: 'search', title: `${t('search.title')} · ${BRAND.name}`, desc: t('search.ph'), path: path(c.lang, 'search'), page: 'search', noindex: true },
    `<section class="wrap section"><h1>${esc(t('search.title'))}</h1><div data-search-results aria-live="polite"></div>
<section class="photo-search" id="photo"><h2>${esc(t('search.photo'))}</h2><p>${esc(t('vis.text'))}</p><p class="note">${esc(t('vis.note'))}</p>
<label class="btn btn-ghost file"><input type="file" accept="image/*" data-photo hidden> ${icon('camera')} ${esc(t('search.photo'))}</label><p class="note" data-photo-note></p><div data-photo-results></div></section></section>`);
}
// ---------- 3D Studio (WS6): the dress form of src/client/tryon3d.ts wearing the shop's clothing fabrics ----------
// The real fabrics first, then the sample fabrics (left out of the build when the owner hides them, and removed in the
// browser when /api/shop-state says so). Public facts only (src/core/tryon.ts): colour names, swatch colours, public
// pictures. Without JavaScript the list links to each fabric's page and the picture stands in for the 3D.
export const studioItems = (c: Ctx): TryOnItem[] => realBeforeSamples(c.products.filter(p => wearable(p as ProductPublic & { real?: boolean })).map(p => ({
  id: p.id, title: nameOf(p, c.lang), href: c.productPath(p, c.lang), real: !!(p as { real?: boolean }).real, sheen: sheenOf(p.sheen), ...(clothOf(fabricFamily(p)) !== 'plain' ? { cloth: clothOf(fabricFamily(p)) } : {}),
  variants: p.variants.map(v => { const cn = (v as { colourName?: Partial<Record<Lang, string>> }).colourName; return tryOnVariant(v as TryOnVariantIn, (cn && (cn[c.lang] || cn.fr)) || c.t(`cn.${v.colour}`)); }),
})));
/** What the Studio's « Mon métrage » needs per fabric (Owner's list, 4 Dec 2026: the garment, the size and the metres
 *  moved from the product page to the 3D Studio): the width, the lengths by garment and size (sewTable, whole metres), and
 *  each colourway's longest cut, stock and price. Public facts only. */
export const studioBuy = (c: Ctx, items: TryOnItem[]) => Object.fromEntries(items.flatMap(x => {
  const p = c.products.find(q => q.id === x.id);
  return p && p.unit === 'm' ? [[p.id, { w: p.widthCm, cm: sewTable(p), v: Object.fromEntries(p.variants.map(v => [v.id, { max: v.maxCm, tot: v.totalCm ?? v.maxCm, st: v.stock, pr: priceOfVariant(p, v) }])) }]] : [];
}));
/** a data block: not run as a script, so the Content-Security-Policy is unaffected */
const jsonBlock = (id: string, data: unknown) => `<script type="application/json" id="${id}">${JSON.stringify(data).replace(/</g, '\\u003c')}</script>`;
/** The materials the 3D Studio explains: only those the shop sells today (the samples may be hidden), never a private one,
 *  and only those with a page to open: a material page of their own, or a family page at the same address (build.ts makes
 *  no material page when all its fabrics sit in a public family, so « Soie » linked to a 404 until 19 Dec 2026). */
export function studioMaterials(c: Pick<Ctx, 'products' | 'shop' | 'lang'>): string[] {
  const famSlugs = new Set(publicFamiliesIn(c.products, c.shop?.families).map(f => familyPublicSlug(f.key, c.lang, c.shop?.families, f.typed)));
  return ['cotton', 'linen', 'viscose', 'silk', 'velvet', 'chiffon', 'wool'].filter(m => MAT_SLUG[m] && !isPrivateMaterial(m)
    && c.products.some(p => p.material === m) && (famSlugs.has(MAT_SLUG[m][c.lang]) || c.products.some(p => p.material === m && !publicFamilyOf(p, c))));
}
export function studioPage(c: Ctx): string {
  const t = c.t, items = studioItems(c), real = items.filter(x => x.real), samples = items.filter(x => !x.real), v0 = items[0]?.variants[0];
  const mats = studioMaterials(c);
  const card = (x: TryOnItem, i: number) => `<li><a class="s3-card" href="${esc(x.href)}" data-fabric="${esc(x.id)}"${i ? '' : ' aria-current="true"'}><img src="${esc(x.variants[0].thumb)}" alt="" width="96" height="96" loading="lazy" decoding="async"><span>${esc(x.title)}</span></a></li>`;
  const group = (k: string, xs: TryOnItem[], sample: boolean, from: number) => xs.length ? `<div class="s3-group"${sample ? ' data-sample' : ''}>${real.length ? `<h3>${esc(t(k))}</h3>` : ''}<ul class="s3-list" role="list">${xs.map((x, i) => card(x, from + i)).join('')}</ul></div>` : '';
  return shell(c, { key: 'studio', title: `${t('studio.title')} · ${BRAND.name}`, desc: t('studio.intro'), path: path(c.lang, 'studio'), page: 'studio' },
    `<section class="wrap section studio3d"><div class="s3-head"><h1>${esc(t('studio.title'))}</h1><p class="lead">${esc(t('studio.intro'))}</p></div>
<div class="s3-stage" data-studio3d>${v0 ? `<img class="s3-poster" src="${esc(v0.model || '/img/studio-poster.svg')}" alt="${esc(v0.model ? `${items[0].title}, ${v0.name}` : '')}" width="${v0.model ? 768 : 560}" height="${v0.model ? 960 : 420}" fetchpriority="high"${v0.model ? ` data-idea="1"><span class="tryon-idea s3-idea">${esc(t('tryon.idea'))}</span>` : '>'}` : ''}</div>
<section class="s3-buy" data-s3-buy aria-labelledby="s3-buy-h" data-cutmax="${maxCutCm(c.shop?.maxMetres)}" hidden></section>
<nav class="s3-pick" aria-labelledby="s3-h"><h2 id="s3-h">${esc(t('tryon.fabrics'))}</h2>${group('tryon.ours', real, false, 0)}${group('tryon.samples', samples, true, real.length)}</nav>
<p class="note">${esc(t('studio.note'))}</p>${jsonBlock('studio3d-data', { items })}${jsonBlock('studio-buy', studioBuy(c, items))}</section>
${mats.length ? `<section class="wrap section"><h2>${esc(t('home.materials'))}</h2><ul class="materials" role="list">${mats.map(m => `<li><a href="${path(c.lang, 'fabrics', MAT_SLUG[m][c.lang])}"><strong>${esc(t(`mat.${m}`))}</strong><span>${esc(t(`mat.${m}.d`))}</span></a></li>`).join('')}</ul></section>` : ''}`);
}
export const clientShell = (c: Ctx, key: RouteKey, title: string, pageId: string) =>
  shell(c, { key, title: `${title} · ${BRAND.name}`, desc: title, path: path(c.lang, key), page: pageId, noindex: true }, `<section class="wrap section" data-app="${pageId}" data-site="${c.mode}"><h1>${esc(title)}</h1><div data-app-root><p class="note">…</p></div></section>`);
export function guidesIndex(c: Ctx): string {
  const t = c.t, has = ['fr', 'en', 'es'].includes(c.lang);
  const list = (l: Lang) => `<ul class="guides" role="list">${GUIDES.map(g => guideCard(g, { ...c, lang: l })).join('')}</ul>`;
  return shell(c, { key: 'guides', title: `${t('nav.guides')} · ${BRAND.name}`, desc: clip(`${t('home.guides')}: ${GUIDES.map(g => g.title[has ? c.lang : 'en']).join(' · ')}`), path: path(c.lang, 'guides'), page: 'guides' },
    `<section class="wrap section"><h1>${esc(t('home.guides'))}</h1>${has ? list(c.lang) : `<p class="note">${esc(t('guide.only'))}</p>${list('en')}`}</section><section class="wrap split section"><div class="split-card"><div><h2>${esc(t('home.calc'))}</h2><p>${esc(t('calc.intro'))} ${esc(t('home.calc.text'))}</p><a class="btn btn-ghost" href="${path(c.lang, 'studio')}">${esc(t('pdp.calc'))}</a></div></div><div class="split-card"><div><h2>${esc(t('home.studio'))}</h2><p>${esc(t('studio.intro'))} ${esc(t('studio.note'))}</p><a class="btn btn-ghost" href="${path(c.lang, 'studio')}">${esc(t('home.studio.cta'))}</a></div></div></section>`);
}
export function guidePage(g: Guide, c: Ctx): string {
  const t = c.t, l = c.lang, alternates = Object.fromEntries(Object.entries(g.slug).map(([k, s]) => [k, path(k as Lang, 'guides', s)]));
  const prods = g.products.map(id => c.products.find(p => p.id === id)).filter((p): p is ProductPublic => !!p);
  return page({ title: `${g.title[l]} · ${BRAND.name}`, desc: g.desc[l], path: path(l, 'guides', g.slug[l]), alternates, xdefault: alternates.fr, page: 'guide',
    jsonld: [{ '@context': 'https://schema.org', '@type': 'Article', headline: g.title[l], description: g.desc[l], inLanguage: l, dateModified: c.now, author: { '@id': `${c.base}/#org`, '@type': 'Organization', name: BRAND.name }, publisher: { '@id': `${c.base}/#org` } },
      crumbLd([[t('home'), path(l)], [t('nav.guides'), path(l, 'guides')], [g.title[l], path(l, 'guides', g.slug[l])]], c)] }, c,
    `${crumbs([[t('home'), path(l)], [t('nav.guides'), path(l, 'guides')], [g.title[l]]], c)}<article class="wrap article"><h1>${esc(g.title[l])}</h1><p class="lead">${esc(g.desc[l])}</p><p class="note">${esc(t('guide.min', { n: g.minutes }))} · <time datetime="${c.now}">${c.now}</time></p>${g.body[l]}
${g.calc ? `<p><a class="btn btn-ghost" href="${path(l, 'studio')}">${esc(t('pdp.calc'))}</a></p>` : ''}</article>
${prods.length ? `<section class="wrap section"><div class="section-head"><h2>${esc(t('guide.products'))}</h2></div>${grid(prods, c)}</section>` : ''}`);
}
export function helpPage(c: Ctx): string {
  const t = c.t;
  const faq = [['help.q.cut', `${t('pdp.oneP')} ${t('pdp.rule', { max: String(maxCutCm(c.shop?.maxMetres) / 100) })}`], ['help.q.colour', t('help.a.colour')], ['help.q.account', t('help.a.account')]];
  return shell(c, { key: 'help', title: `${t('help.title')} · ${BRAND.name}`, desc: clip(`${t('help.faq')}. ${t('c.policyDelivery')}`), path: path(c.lang, 'help'), page: 'help',
    jsonld: [{ '@context': 'https://schema.org', '@type': 'FAQPage', inLanguage: c.lang, mainEntity: faq.map(([q, a]) => ({ '@type': 'Question', name: t(q), acceptedAnswer: { '@type': 'Answer', text: a } })) }] },
    `<section class="wrap section prose"><h1>${esc(t('help.title'))}</h1>
<h2 id="delivery">${esc(t('help.delivery'))}</h2><p>${esc(t('c.policyDelivery'))} <span data-free-words>${esc(freeWords(c.delivery?.settings, t, LANGS[c.lang].intl, c.lang === 'ar' ? '، ' : ', '))}</span></p>
<h2 id="returns">${esc(t('help.returns'))}</h2><p>${esc(t('c.policyReturns'))}</p>
<h2 id="faq">${esc(t('help.faq'))}</h2>${faq.map(([q, a]) => `<h3>${esc(t(q))}</h3><p>${esc(a)}</p>`).join('')}
<h2 id="contact">${esc(t('help.contact'))}</h2><p><a href="mailto:${BRAND.email}">${BRAND.email}</a> · ${esc(t('help.chatLine', { advice: t('at.advice') }))}</p></section>`);
}
/** Every published review on one page (Abdullah, 28 Dec 2026): drawn in the browser from /api/reviews/all
 * (client/reviews.ts mountAll), with the form to write one about a fabric or about the shop. */
export function reviewsPage(c: Ctx): string {
  const t = c.t;
  return shell(c, { key: 'reviews', title: `${t('rvp.title')} · ${BRAND.name}`, desc: clip(t('rvp.desc')), path: path(c.lang, 'reviews'), page: 'reviews' },
    `<section class="wrap section prose" aria-labelledby="rvp-h"><h1 id="rvp-h">${esc(t('rvp.title'))}</h1><p>${esc(t('rvp.lead'))}</p></section>
<section class="wrap section reviews" id="reviews" aria-labelledby="rvp-h" data-all-reviews><p class="rv-none">${esc(t('rvp.loading'))}</p><noscript><p>${esc(t('rvp.offline'))}</p></noscript></section>`);
}
export function aboutPage(c: Ctx): string {
  const t = c.t;
  return shell(c, { key: 'about', title: `${t('about.title')} · ${BRAND.name}`, desc: t('about.text').slice(0, 155), path: path(c.lang, 'about'), page: 'about', jsonld: [orgLd(c)] },
    `<section class="wrap section prose about-page"><svg class="about-flower" viewBox="-60 -60 120 120" aria-hidden="true">${flower()}</svg><h1>${esc(t('about.title'))}</h1><p class="lead">${esc(t('about.text'))}</p><p class="tagline">${esc(pick(BRAND.tagline, c.lang))}</p></section><section class="wrap section trust"><h2>${esc(t('home.trust'))}</h2><ul role="list">${[1, 2, 3, 4].map(i => `<li>${esc(t(`promise.${i}`))}</li>`).join('')}${[1, 2, 3, 4].map(i => `<li>${esc(t(`home.trust.${i}`))}</li>`).join('')}</ul></section>`);
}
export function legalPage(c: Ctx): string {
  const t = c.t;
  // the terms of sale, privacy and cookie texts in the page's language (terms v4, 22 Dec 2026): the binding French text
  // (legal-text.ts) on the French page, its translation on the others (legal-i18n.ts), which says at its top that only
  // the French text is binding and links to it
  return shell(c, { key: 'legal', title: `${t('legal.title')} · ${BRAND.name}`, desc: t('legal.desc'), path: path(c.lang, 'legal'), page: 'legal', noindex: true },
    `<section class="wrap section prose legal-page"><h1>${esc(t('legal.title'))}</h1>${legalNotice(c)}
<div>${legalTexts(c, { account: t('acc.title'), cookies: t('foot.cookies') })}</div></section>`);
}
export function rootPage(c: Ctx): string {
  const alternates = Object.fromEntries(LANG_LIST.map(l => [l, path(l)]));
  return `<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${BRAND.name} · ${LANG_LIST.map(l => pick(BRAND.descriptor, l)).slice(0, 3).join(' · ')}</title>
<meta name="description" content="${esc(pick(BRAND.descriptor, 'fr'))}. ${esc(pick(BRAND.descriptor, 'en'))}.">${META_DOMAIN_TAG}${c.realCatalogue || c.mode === 'demo' ? '<meta name="robots" content="noindex, nofollow">' : ''}${c.mode === 'production' ? CONSOLES : ''}<link rel="canonical" href="${c.base}/">
${Object.entries(alternates).map(([l, p]) => `<link rel="alternate" hreflang="${l}" href="${c.base}${p}">`).join('')}<link rel="alternate" hreflang="x-default" href="${c.base}/"><link rel="icon" href="/brand/favicon.svg" type="image/svg+xml"><link rel="stylesheet" href="/css/site.css?v=${c.version}"><script src="/js/root.js?v=${c.version}"></script></head>
<body class="root"><main class="root-main"><div class="root-logo">${horizontal(LIGHT)}</div><h1 class="sr">${esc(pick(BRAND.descriptor, 'fr'))}</h1><ul class="root-langs" role="list">${LANG_LIST.map(l => `<li><a href="${path(l)}?lang=${l}" hreflang="${l}" lang="${l}" data-setlang="${l}"><strong>${LANGS[l].name}</strong><span>${esc(pick(BRAND.descriptor, l))}</span></a></li>`).join('')}</ul></main></body></html>`;
}
export function notFound(c: Ctx): string {
  const t = c.t;
  return page({ title: `${t('notfound.title')} · ${BRAND.name}`, desc: t('notfound.text'), path: `/${c.lang}/404/`, alternates: {}, page: '404', noindex: true }, c,
    `<section class="wrap section prose"><h1>${esc(t('notfound.title'))}</h1><p>${esc(t('notfound.text'))}</p><form class="nf-search" role="search" action="${path(c.lang, 'search')}" method="get"><label class="sr" for="nf-q">${esc(t('search.label'))}</label><input id="nf-q" name="q" type="search" placeholder="${esc(t('search.ph'))}" enterkeyhint="search"><button type="submit" class="btn btn-primary">${esc(t('search.go'))}</button></form>
<p class="nf-links"><a href="${path(c.lang, 'fabrics')}">${esc(t('nav.all'))}</a>${c.journal ? ` · <a href="${esc(c.journal.home)}">${esc(c.journal.label)}</a>` : ''} · <a href="${path(c.lang, 'help')}">${esc(t('at.help'))}</a> · <a href="${path(c.lang)}">${esc(t('home'))}</a></p></section>`);
}
export { seg };
/** centimetres in the reader's script (Arabic pages read « سم », panels 4 Dec 2026) */
function cmU(n: number, l: string) { return l === 'ar' ? `${n} سم` : `${n} cm`; }
