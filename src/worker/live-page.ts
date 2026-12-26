// A product page as the owner has it NOW (release of 10 Dec 2026, « every admin change reaches the site »). Pages are baked
// at each deploy; when the owner later marks a colour « Épuisé » (or sells it again) or withdraws the fabric, the Worker,
// which already serves every language page (wrangler.jsonc run_worker_first), patches that product's page on the way out:
// the structured data says OutOfStock for each colour that is out (InStock again once it sells), the colour's swatch is
// greyed and cannot be chosen, the product data the page script reads carries the same marks (so the basket refuses it
// even without the live overlay), and the stock line names « Épuisé » in the page's language. Never a quantity: a colour
// is either orderable up to the longest cut or « Épuisé » (core/design.ts colourStock).
// Cost: nothing while the catalogue version in D1 is not newer than the baked one (worker/live-catalogue.ts, one tiny
// SELECT at most every 30 s); then only the pages of the fabrics that changed are read and rewritten.
// Prices (fixer round 4, 11 Dec 2026): a build bakes the Déstockage and the Christmas price of its day into the pages. When
// the shop applies others today (the owner took a fabric out of the Déstockage, put one in, or the Christmas price ended), the
// bill changed at once while the page kept the baked price: 3,00 € shown, 3,75 € charged. The Worker now rewrites that
// product's prices as the server charges them (core/offers.ts effective, the rule of the orders): each colour's structured
// data offer, the price under the title, the amounts of the first length, the Déstockage label and the page script's data.
// A sale is not baked (its crossed-out price is drawn by the page script from the live shop state), so it is not here either.
import type { Collection, Lang, ProductPublic } from '../core/types.ts';
import { shopCatalogue } from './live-catalogue.ts';
import { colourState, LANGS, makeT } from '../core/i18n.ts';
import { effective } from '../core/offers.ts';
import { markupOf, parisDay } from '../core/pricing.ts';
import { fabricMinor } from '../core/atelier.ts';
import { money } from '../core/money.ts';
import type { Env } from './chat.ts';
import type { ShopSettings } from '../core/shop-settings.ts';
import { freeWords, type DeliverySettings } from '../core/shipping.ts';
import { maxMetresText } from '../views/legal-text.ts';
import { freeLineFor } from '../views/legal-i18n.ts';
import { seg } from '../config/routes.ts';
import fr from '../i18n/fr.ts';
import en from '../i18n/en.ts';
import es from '../i18n/es.ts';
import de from '../i18n/de.ts';
import it from '../i18n/it.ts';
import ar from '../i18n/ar.ts';

const OUT_LABEL: Record<string, string> = { fr: 'Épuisé', en: 'Sold out', es: 'Agotado', de: 'Ausverkauft', it: 'Esaurito', ar: 'نفد' };
const AVAIL = { out: 'https://schema.org/OutOfStock', in: 'https://schema.org/InStock', low: 'https://schema.org/LimitedAvailability' } as const;
const unesc = (s: string) => s.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
const esc = (s: string) => s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));

/** Each colour's state now: 'out' for a colour marked « Épuisé », withdrawn or gone from the fabric, else its live mark. */
export function stockNow(variantIds: string[], live: ProductPublic | null): Record<string, 'in' | 'low' | 'out'> {
  const by = new Map((live?.variants || []).map(v => [v.id, v.stock]));
  return Object.fromEntries(variantIds.map(id => [id, live ? by.get(id) ?? 'out' : 'out']));
}

/** The baked page of one product with each colour's state now. Pure text in, text out (tests run it without a Worker). */
export function patchProductPage(html: string, live: ProductPublic | null, lang: string, version = 0): string {
  const ids = [...html.matchAll(/<input type="radio" name="variant" value="([^"]+)"/g)].map(m => m[1]);
  if (!ids.length) return html;
  const now = stockNow(ids, live);
  // the catalogue version these marks come from: the page script never undoes them with an older copy (client/pdp.ts)
  if (version) html = html.replace(/<form class="buy-form" data-buy(?: data-live-v="\d+")?/, `<form class="buy-form" data-buy data-live-v="${version}"`);
  // structured data: each Offer names its colour in its url (…?v=<colour id>)
  let out = html.replace(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g, (whole, body: string) => {
    let j: unknown;
    try { j = JSON.parse(body); } catch { return whole; }
    let touched = false;
    const walk = (x: unknown) => {
      if (Array.isArray(x)) { x.forEach(walk); return; }
      if (!x || typeof x !== 'object') return;
      const o = x as Record<string, unknown>;
      if (o['@type'] === 'Offer' && typeof o.url === 'string') {
        const id = /[?&]v=([^&#]+)/.exec(o.url)?.[1];
        if (id && now[id]) { const a = AVAIL[now[id]]; if (o.availability !== a) { o.availability = a; touched = true; } }
      }
      for (const v of Object.values(o)) if (v && typeof v === 'object') walk(v);
    };
    walk(j);
    return touched ? `<script type="application/ld+json">${JSON.stringify(j).replace(/</g, '\\u003c')}</script>` : whole;
  });
  // the swatches: an « Épuisé » colour is greyed, cannot be chosen and says « Gris : Épuisé » to its tooltip and to a screen
  // reader (release check of 11 Dec 2026: only its colour name); one sold again can be chosen and is named only
  const word = OUT_LABEL[lang] || OUT_LABEL.fr, suffix = colourState(lang, '', word);
  out = out.replace(/<label class="sw([^"]*)"><input type="radio" name="variant" value="([^"]+)"([^>]*)><span style="([^"]*)" title="([^"]*)"><\/span><span class="sr">([^<]*)<\/span><\/label>/g, (whole, cls: string, id: string, rest: string, style: string, _title: string, sr: string) => {
    const isOut = now[id] === 'out', c = cls.replace(/ sw-out\b/g, ''), r = rest.replace(/ disabled\b/g, '');
    const plain = unesc(sr).endsWith(suffix) ? unesc(sr).slice(0, -suffix.length) : unesc(sr), name = esc(isOut ? colourState(lang, plain, word) : plain);
    return `<label class="sw${isOut ? ' sw-out' : ''}${c}"><input type="radio" name="variant" value="${id}"${r}${isOut ? ' disabled' : ''}><span style="${style}" title="${name}"></span><span class="sr">${name}</span></label>`;
  });
  // the data the page script reads (basket, buy button)
  out = out.replace(/data-product='([^']*)'/, (whole, attr: string) => {
    try {
      const p = JSON.parse(unesc(attr)) as { variants?: { id: string; stock?: string; maxCm?: number }[] };
      for (const v of p.variants || []) { const s = now[v.id]; if (!s) continue; if (s === 'out') { v.stock = 'out'; v.maxCm = 0; } else if (v.stock === 'out') { v.stock = s; v.maxCm = live?.variants.find(x => x.id === v.id)?.maxCm || 4000; } }
      return `data-product='${esc(JSON.stringify(p))}'`;
    } catch { return whole; }
  });
  // the stock line under the colours names the first colour shown (the checked one)
  const shown = /<input type="radio" name="variant" value="([^"]+)"[^>]* checked/.exec(out)?.[1] || ids[0];
  out = out.replace(/<p class="stock" data-stock( hidden)?>([^<]*)<\/p>/, (whole, _h, text: string) => {
    if (now[shown] === 'out') return `<p class="stock" data-stock>${esc(OUT_LABEL[lang] || OUT_LABEL.fr)}</p>`;
    return text === OUT_LABEL[lang] ? '<p class="stock" data-stock hidden></p>' : whole;
  });
  return out;
}

const DICTS: Record<Lang, Record<string, string>> = { fr, en, es, de, it, ar };
/** What a page says about a product's prices (the signature compared before rewriting anything). */
const priceSig = (p: ProductPublic) => JSON.stringify([p.priceMinor, p.normalMinor ?? null, p.priceUntil ?? null, p.clearance ?? null, p.variants.map(v => [v.id, v.priceMinor ?? null, v.normalMinor ?? null])]);
/** The price span right after `marker` (the next one within a few characters), at `minor`, written as the page writes it. */
function priceAfter(html: string, marker: string, minor: number, lang: Lang): string {
  const at = html.indexOf(marker);
  if (at < 0) return html;
  const i = html.indexOf('<span class="price" data-eur="', at + marker.length);
  if (i < 0 || i - at - marker.length > 40) return html;
  const re = /<span class="price" data-eur="\d+"([^>]*)>[^<]*<\/span>/y;
  re.lastIndex = i;
  const m = re.exec(html);
  return m ? html.slice(0, i) + `<span class="price" data-eur="${minor}"${m[1]}>${esc(money(minor, 'EUR', LANGS[lang].intl))}</span>` + html.slice(i + m[0].length) : html;
}

/**
 * The baked page of one product with its prices as the shop charges them now (`now`: core/offers.ts effective over the baked
 * product with today's Déstockage and Christmas price): each colour's structured-data offer and unit price, the price under
 * the title and the amounts of the first length (the colour shown first: the checked one), the Déstockage label in the page's
 * language, and the page script's data (so it neither keeps nor takes off a reduction twice). Pure text in, text out.
 */
export function patchProductPrices(html: string, now: ProductPublic, lang: string): string {
  const l: Lang = lang in DICTS ? lang as Lang : 'fr', t = makeT(DICTS[l], fr);
  const vp = (id: string) => { const v = now.variants.find(x => x.id === id); return v?.priceMinor ?? now.priceMinor; };
  let out = html.replace(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g, (whole, body: string) => {
    let j: unknown;
    try { j = JSON.parse(body); } catch { return whole; }
    let touched = false;
    const walk = (x: unknown) => {
      if (Array.isArray(x)) { x.forEach(walk); return; }
      if (!x || typeof x !== 'object') return;
      const o = x as Record<string, unknown>;
      if (o['@type'] === 'Offer' && typeof o.url === 'string') {
        const id = /[?&]v=([^&#]+)/.exec(o.url)?.[1];
        if (id && now.variants.some(v => v.id === id)) {
          const pr = (vp(id) / 100).toFixed(2), spec = o.priceSpecification as Record<string, unknown> | undefined;
          if (o.price !== pr) { o.price = pr; touched = true; }
          if (spec && typeof spec === 'object' && spec.price !== pr) { spec.price = pr; touched = true; }
        }
      }
      for (const v of Object.values(o)) if (v && typeof v === 'object') walk(v);
    };
    walk(j);
    return touched ? `<script type="application/ld+json">${JSON.stringify(j).replace(/</g, '\\u003c')}</script>` : whole;
  });
  const ids = [...out.matchAll(/<input type="radio" name="variant" value="([^"]+)"/g)].map(m => m[1]);
  const shown = /<input type="radio" name="variant" value="([^"]+)"[^>]* checked/.exec(out)?.[1] || ids[0];
  const unit = shown ? vp(shown) : now.priceMinor, total = now.unit === 'm' ? fabricMinor(unit, Math.max(now.minCm, 100)) : unit;
  out = priceAfter(out, '<p class="buy-price"><bdi>', unit, l);
  for (const marker of ['data-add-amt> · <bdi>', '<strong data-total><bdi>', '<span data-bb-amt><bdi>']) out = priceAfter(out, marker, total, l);
  // the Déstockage label under the price: gone with the Déstockage, added with it, its colours counted again
  out = out.replace(/<p class="buy-dst">[\s\S]*?<\/p>/, '');
  if (now.clearance) {
    const label = `<p class="buy-dst"><span class="badge badge-dst">${esc(t('dst.name'))}</span> ${esc(now.clearance.colours ? t('dst.some', { n: String(now.clearance.colours.length) }) : t('dst.pdp'))}</p>`;
    out = out.replace(/<p class="buy-price">[\s\S]*?<\/p>/, m => m + label);
  }
  // the data the page script reads (its own re-pricing, the basket)
  out = out.replace(/data-product='([^']*)'/, (whole, attr: string) => {
    try {
      const p = JSON.parse(unesc(attr)) as Record<string, unknown> & { variants?: Record<string, unknown>[] };
      p.priceMinor = now.priceMinor;
      for (const k of ['normalMinor', 'priceUntil', 'clearance'] as const) { if (now[k] !== undefined) p[k] = now[k]; else delete p[k]; }
      for (const v of p.variants || []) {
        const n = now.variants.find(x => x.id === v.id);
        if (!n) continue;
        if (n.priceMinor !== undefined) v.priceMinor = n.priceMinor; else delete v.priceMinor;
        if (n.normalMinor !== undefined) v.normalMinor = n.normalMinor; else delete v.normalMinor;
      }
      return `data-product='${esc(JSON.stringify(p))}'`;
    } catch { return whole; }
  });
  return out;
}

/** The free-delivery words of the terms of sale (CGV art. 5, <span data-cgv-free>, in the page's language since terms v4) and
 * of the help page (<span data-free-words>) as the owner's Delivery settings say them now (make-it-real review, 19 Dec 2026): both are baked at each deploy, and the
 * threshold, the rule or the services can change in Admin › Delivery later, when the baked terms would promise what the
 * basket no longer applies. The same functions write them as the build does. Pure text in, text out. */
export function patchFreeWords(html: string, settings: DeliverySettings, lang: Lang): string {
  const t = makeT(DICTS[lang], DICTS.fr);
  return html
    .replace(/<span data-cgv-free>[^<]*<\/span>/, () => `<span data-cgv-free>${freeLineFor(lang, { settings, prices: [] })}</span>`)
    .replace(/<span data-free-words>[^<]*<\/span>/, () => `<span data-free-words>${esc(freeWords(settings, t, LANGS[lang].intl, lang === 'ar' ? '، ' : ', '))}</span>`);
}
/** The longest cut of the terms of sale (CGV art. 2, <span data-cgv-max>) as the owner's shop settings set it now (review of
 * 19 Dec 2026): baked at each deploy like the free-delivery words, while the basket cuts at most what the settings say
 * today, and an order the archive keeps records these words (worker/stripe.ts termsShown). Pure text in, text out. */
export function patchCutMax(html: string, maxMetres: number | undefined): string {
  return html.replace(/<span data-cgv-max>[^<]*<\/span>/, () => `<span data-cgv-max>${maxMetresText(maxMetres)}</span>`);
}
/** The owner's delivery settings now, a minute per isolate; null without a database. A failed read throws, so the page keeps
 * its baked words rather than the defaults. */
let freeSettings: { at: number; settings: DeliverySettings } | null = null;
async function settingsNow(env: Env): Promise<DeliverySettings | null> {
  if (freeSettings && Date.now() - freeSettings.at < 60_000) return freeSettings.settings;
  const { publicDelivery } = await import('./delivery.ts');
  const d = await publicDelivery(env);
  if (!d) return null;
  freeSettings = { at: Date.now(), settings: d.settings };
  return d.settings;
}
/** The legal page or the help page with today's free-delivery words and longest cut (the baked answer when nothing changed
 * or on a failure). */
async function freePage(env: Env, lang: Lang, res: Response): Promise<Response> {
  // no validator of the asset layer goes out with these pages, changed or not: a browser holding the baked page's etag
  // would be answered « 304 Not Modified » by the asset layer and keep words the owner has changed since
  const out = (body: BodyInit | null) => {
    const h = new Headers(res.headers);
    h.delete('content-length'); h.delete('etag'); h.delete('last-modified');
    h.set('cache-control', 'public, max-age=60, must-revalidate');
    return new Response(body, { status: res.status, statusText: res.statusText, headers: h });
  };
  let settings: DeliverySettings | null = null;
  try { settings = await settingsNow(env); } catch (err) { console.error('free words: settings unavailable', (err as Error)?.name); }
  if (!settings) return out(res.body);
  let baked: string;
  try { baked = await res.text(); } catch (err) { console.error('free words: page unreadable', (err as Error)?.name); return out(null); }
  let page = baked;
  try { page = patchFreeWords(baked, settings, lang); } catch (err) { console.error('free words failed', (err as Error)?.name); }
  // the longest cut, from the shop settings the basket applies (worker/shop.ts, a minute per isolate); unread: as baked
  if (page.includes('<span data-cgv-max>')) {
    try { page = patchCutMax(page, (await (await import('./shop.ts')).shopSettings(env)).maxMetres); } catch (err) { console.error('longest cut failed', (err as Error)?.name); }
  }
  return out(page);
}

/** The reductions a build bakes into the pages (scripts/build.ts: the Déstockage, without the crossed-out price the page
 * script adds from the live shop state, and the Christmas price), as the shop applies them today. A minute per isolate. */
let reductions: { key: string; at: number; cols: Collection[] } | null = null;
async function reductionsNow(env: Env, s: ShopSettings): Promise<Collection[]> {
  const key = `${parisDay()}|${markupOf(s)}|${JSON.stringify(s.clearance || [])}|${JSON.stringify(s.xmasPrice || null)}|${JSON.stringify(s.costChecked || {})}`;
  if (reductions && reductions.key === key && Date.now() - reductions.at < 60_000) return reductions.cols;
  const { clearanceOffers, xmasOffers } = await import('./shop.ts');
  const [dst, xmas] = await Promise.all([clearanceOffers(env, s), xmasOffers(env, s)]);
  const cols = [...dst.map(c => ({ ...c, clearance: Object.fromEntries(Object.entries(c.clearance || {}).map(([id, e]) => { const { was: _was, ...kept } = e; return [id, kept]; })) })), ...xmas];
  reductions = { key, at: Date.now(), cols };
  return cols;
}
/** A baked fabric as the shop prices it today, or null when its page already says so (nothing to rewrite). */
async function pricedNow(env: Env, baked: ProductPublic): Promise<ProductPublic | null> {
  const { shopSettings } = await import('./shop.ts');
  const s = await shopSettings(env);
  const bakedAny = !!baked.clearance || baked.normalMinor !== undefined || baked.variants.some(v => v.normalMinor !== undefined);
  if (!s.clearance?.length && !s.xmasPrice && !bakedAny) return null;
  const now = effective(baked, await reductionsNow(env, s), parisDay());
  return priceSig(now) === priceSig(baked) ? null : now;
}

/** The page answer, patched when its product changed in the admin after the bake or its prices are not the ones the shop
 * charges today (else the answer as it was). */
export async function livePage(req: Request, env: Env, url: URL, res: Response): Promise<Response> {
  // A browser revalidating a fabric page it holds (the page goes out with its ETag and « max-age=0, must-revalidate », so it
  // asks again with If-None-Match on every visit) is answered « 304 Not Modified » by the asset layer, which knows nothing
  // of the live stock or of the prices of the day: a fabric sold out or repriced since the visitor's first look kept its
  // old page in that browser (seen live on 19 Dec 2026). The page is asked again without the validator and checked like
  // any other; the 304 stays only when nothing is to change.
  if (res.status === 304 && req.method === 'GET' && env.DB && env.ASSETS && /^\/(fr|en|es|de|it|ar)\/[^/]+\/[^/]+\/$/.test(url.pathname)) {
    const h = new Headers(req.headers);
    h.delete('if-none-match'); h.delete('if-modified-since');
    const plain = new Request(req.url, { method: 'GET', headers: h });
    const full = await env.ASSETS.fetch(plain).catch(() => null);
    if (!full || full.status !== 200) return res;
    const out = await livePage(plain, env, url, full);
    if (out !== full) return out;
    void full.body?.cancel().catch(() => {});
    return res;
  }
  if (req.method !== 'GET' || res.status !== 200 || !/text\/html/.test(res.headers.get('content-type') || 'text/html')) return res;
  // the legal page and the help page: the free-delivery words as the owner's Delivery settings say them now
  const two = /^\/(fr|en|es|de|it|ar)\/([^/]+)\/$/.exec(url.pathname);
  if (two) {
    const l = two[1] as Lang;
    return env.DB && (two[2] === seg('legal', l) || two[2] === seg('help', l)) ? freePage(env, l, res) : res;
  }
  const m = /^\/(fr|en|es|de|it|ar)\/([^/]+)\/([^/]+)\/$/.exec(url.pathname);
  if (!m || !env.DB) return res;
  try {
    const c = await shopCatalogue(env, req.url);
    const [, lang, seg, slug] = m;
    if (c.fabricSeg[lang] !== seg) return res;
    const key = Object.keys(c.paths).find(k => k.startsWith(`${lang}:`) && c.paths[k] === slug);
    const id = key?.slice(lang.length + 1);
    if (!id) return res;
    const stock = c.changed.includes(id) || c.gone.includes(id), baked = c.gone.includes(id) ? undefined : c.products.find(p => p.id === id && p.real);
    const now = baked ? await pricedNow(env, baked) : null;
    if (!stock && !now) return res;
    let html = await res.text();
    if (stock) html = patchProductPage(html, c.products.find(p => p.id === id) || null, lang, c.version);
    if (now) html = patchProductPrices(html, now, lang);
    const h = new Headers(res.headers);
    h.delete('content-length'); h.delete('etag');
    h.set('cache-control', 'public, max-age=60, must-revalidate');
    return new Response(html, { status: 200, headers: h });
  } catch (err) {
    console.error('live page failed', (err as Error)?.name);
    return res;
  }
}
