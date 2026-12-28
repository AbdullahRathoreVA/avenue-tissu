// Basket, checkout, account, search results and admin-created product pages.
import { seller, termsLine } from '../config/legal.ts';
import { LS, lang, intl, cart, catalog, bakedCatalog, productHref, track, toast, loadT, esc, attribution, consent, adPixel } from './store.ts';
import type { ProductPublic } from '../core/types.ts';
import { MARKETS, market } from '../config/markets.ts';
import { lineTotal, checkQty, meterFormat, meterSign } from '../core/money.ts';
import { maxCutCm, wholeLine, wholeMetres } from '../core/cut.ts';
import { current as shopNow } from './shop-state.ts';
import { cardMediaHtml, lineThumb, shownVariant } from '../views/media.ts';
import { path } from '../config/routes.ts';
import { materialsSaid } from '../core/fabric-family.ts';
import { cleanTracking, laPosteUrl } from '../core/parcel-codes.ts';
import { isProd } from './site-mode.ts';
import { payMeans } from '../config/payment-means.ts';
// ---------- real fabrics (WS1): the owner's colour names, the real photo in lines, the model on cards ----------
const cnOf = (v: ProductPublic['variants'][number], t: (k: string) => string) => v.colourName ? v.colourName[lang()] || v.colourName.fr || v.colour : t(`cn.${v.colour}`);
const unitOf = (p: ProductPublic, v: ProductPublic['variants'][number]) => v.priceMinor ?? p.priceMinor;
/** The line's colour is in Déstockage (core/clearance.ts): the whole fabric, or this colour among those chosen. */
/** The step of « Encore … » for a fabric sold by the metre: its own step when it is whole metres or more, else one metre. */
const wholeStep = (p: ProductPublic) => Math.max(100, Math.ceil((p.incCm || 100) / 100) * 100);
/** An order number in a sentence: on one line and in its own direction (viewer test, 28 Dec 2026: in Arabic the title broke
 * as « CMD-2612- » then « 0003 »). The sentence is escaped first; NUM marks where the number goes. */
const NUM = '\uE000';
const withNumber = (s: string, n: string) => esc(s).split(NUM).join(`<bdi style="white-space:nowrap">${esc(n)}</bdi>`);
const inDst = (p: ProductPublic, vid: string) => !!p.clearance && (!p.clearance.colours || p.clearance.colours.includes(vid));

type T = Awaited<ReturnType<typeof loadT>>;
const $ = <E extends Element = HTMLElement>(s: string, r: ParentNode = document) => r.querySelector(s) as E | null;
const root = () => $('[data-app-root]')!;
// the build's mode, baked into the page (views/site.ts): the production shop never runs the in-browser demonstration server
const production = () => document.querySelector('[data-app]')?.getAttribute('data-site') === 'production';
const eur = (m: number) => new Intl.NumberFormat(intl(), { style: 'currency', currency: 'EUR' }).format(m / 100);
const len = (cm: number) => meterFormat(intl()).format(cm / 100);
const priceSpan = (m: number) => `<span class="price" data-eur="${m}">${eur(m)}</span>`;
const nm = (p: ProductPublic) => p.name[lang()] || p.name.fr || p.id;
const segOf = (k: string) => location.pathname.split('/')[2] && k;
async function refreshPrices() { (await import('./site.js' as string)).refreshPrices(); }
/** The live shop state's Christmas facts (research-4dec/CHRISTMAS_PRICE.md): `on` while a fabric really sells at the Christmas
 * price (the state carries it only then), `pay` once real payment is live. */
async function xmasFacts(): Promise<{ on: boolean; pay: boolean }> {
  try { const m = await import('./shop-state.ts'); const s = (await m.liveState()) || m.current(); return { on: !!s?.xmas, pay: !!s?.pay }; }
  catch { return { on: false, pay: false }; }
}
/** Rows 2 and 3 of CHRISTMAS_PRICE.md §2.2 directly above an order button (row 3 only while real payment is not live). */
const termsAbove = (x: { on: boolean; pay: boolean }, t: T) => x.on ? `<p class="note price-terms-sum">${esc(t('pt.note'))}</p>` : '';

export async function init(page: string) {
  const t = await loadT();
  if (page === 'cart') return cartPage(t);
  if (page === 'checkout') return checkoutPage(t);
  if (page === 'account') return accountPage(t);
  if (page === 'search') return searchPage(t);
  if (page === 'product') return dynamicProduct(t);
}
/** The owners' longest cut, live (shop setting maxMetres; 30 m when unset). */
const cutMax = () => maxCutCm(shopNow()?.maxMetres);
/**
 * A basket kept from before 4 Dec 2026 may hold 1,80 m or 50 cm: each fabric line becomes whole metres (rounded up, at most
 * the longest cut), saved, and the visitor is told once. The stock check is unchanged (a line above the stock still says so).
 */
function wholeBasket(cat: { products: ProductPublic[] }, t: T) {
  let changed = false;
  const lines = cart.all().map(l => { const p = cat.products.find(x => x.id === l.productId); if (!p) return l; const r = wholeLine(l, p.unit, cutMax()); changed ||= r.changed; return r.line; });
  if (changed) { cart.save(lines); toast(t('cart.whole', { max: String(cutMax() / 100) })); }
  return lines;
}
/** A line's colour marked « Épuisé » (or its fabric withdrawn) since it went into the basket, from the shop's live catalogue
 * (client/store.ts catalog, the same rule as the server): the browser's own price list keeps the roll it made when the line
 * was added, so its answer is corrected here and the order is blocked before the server refuses it (fixer round, 10 Dec). */
function withStock<T extends { ok: boolean; lines: { error?: string }[] }>(priced: T, cat: { products: ProductPublic[] }, lines: { productId: string; variantId: string }[]): T {
  lines.forEach((l, i) => {
    const p = cat.products.find(x => x.id === l.productId), v = p?.variants.find(x => x.id === l.variantId), line = priced.lines[i];
    if (!line) return;
    if (!p || !v) line.error ||= 'gone'; else if (v.stock === 'out') line.error = 'out';
  });
  priced.ok &&= priced.lines.every(x => !x.error);
  return priced;
}
type CatalogPriced = { ok: boolean; subtotalMinor: number; lines: { productId: string; variantId: string; qty: number; unitPriceMinor: number; totalMinor: number; onSale?: boolean; error?: string }[] };
/** The basket priced from the catalogue, with the same rules as the basket page: no simulated back end on the live shop. A
 * line in Déstockage is on sale; otherwise core/shipping.ts decides from the product (client/delivery-quote.ts basketLines). */
function catalogPrice(lines: { productId: string; variantId: string; qty: number; split?: boolean }[], cat: { products: ProductPublic[] }): Promise<CatalogPriced> {
  const out = lines.map(l => {
    const p = cat.products.find(x => x.id === l.productId), v = p?.variants.find(x => x.id === l.variantId);
    if (!p || !v) return { productId: l.productId, variantId: l.variantId, qty: l.qty, unitPriceMinor: 0, totalMinor: 0, error: 'gone' };
    const unit = unitOf(p, v), error = v.stock === 'out' ? 'out' : p.unit === 'm' && !l.split && l.qty > v.maxCm ? 'no_continuous' : undefined;
    return { productId: p.id, variantId: v.id, qty: l.qty, unitPriceMinor: unit, totalMinor: lineTotal(unit, p.unit, l.qty), ...(inDst(p, v.id) ? { onSale: true } : {}), ...(error ? { error } : {}) };
  });
  return Promise.resolve({ ok: out.every(x => !x.error), subtotalMinor: out.reduce((a, x) => a + x.totalMinor, 0), lines: out });
}
/** A line's problem under its name in the checkout summary (the basket's words). */
const lineErr = (e: string | undefined, t: T) => e === 'out' || e === 'gone' ? `<small class="warn" data-line-out>${esc(t('cart.changed', { msg: t(e === 'out' ? 'pdp.stock.out' : 'pdp.gone') }))}</small>` : '';
/** « This colour has just sold out: Cerises – Rouge. Remove it… » for the lines named (core words: co.soldOut1 / N). */
function soldOutText(ls: { productId: string; variantId: string }[], cat: { products: ProductPublic[] }, t: T) {
  const names = ls.map(l => { const p = cat.products.find(x => x.id === l.productId), v = p?.variants.find(x => x.id === l.variantId); return p && v ? `${nm(p)} – ${cnOf(v, t)}` : ''; }).filter(Boolean);
  return t(names.length > 1 ? 'co.soldOutN' : 'co.soldOut1', { names: names.join(lang() === 'ar' ? '، ' : ', ') });
}
const links = () => ({ cart: document.querySelector('.tools .cart-btn')?.getAttribute('href') || `/${lang()}/` });
const checkoutHref = () => `/${lang()}/${{ fr: 'commande', en: 'checkout', es: 'pedido', de: 'kasse', it: 'ordine', ar: 'checkout' }[lang()]}/`;

// ---------- basket ----------
// One listener per visit of the page (a redraw must not add another: a second listener would remove a second line).
let cartEvents: AbortController | null = null;
async function cartPage(t: T) {
  const [cat, xf] = await Promise.all([catalog(), xmasFacts()]), lines = wholeBasket(cat, t);
  cartEvents?.abort(); cartEvents = new AbortController();
  // a line whose fabric was withdrawn (or whose colour was taken off it) since it went in is named from the catalogue the
  // pages were built with, never by its internal id (release check of 11 Dec 2026)
  const baked = lines.some(l => !cat.products.find(x => x.id === l.productId)?.variants.some(v => v.id === l.variantId)) ? await bakedCatalog().catch(() => null) : null;
  const signal = cartEvents.signal;
  document.querySelector('[data-cartbar]')?.remove(); document.body.classList.remove('has-buybar');
  if (!lines.length) { root().innerHTML = `<div class="panel at-empty"><h2>${esc(t('at.emptyTitle'))}</h2><p>${esc(t('at.emptyText'))}</p><p><a class="btn btn-primary" href="/${lang()}/">${esc(t('cart.continue'))}</a></p></div>`; return; }
  const { lineTotal } = await import('../core/money.ts');
  type Priced = { ok: boolean; subtotalMinor: number; lines: { totalMinor: number; error?: string }[] };
  const quick = { ok: true, subtotalMinor: 0, lines: lines.map(l => {
    const p = cat.products.find(x => x.id === l.productId), v = p?.variants.find(x => x.id === l.variantId);
    if (!p || !v) return { totalMinor: 0, error: 'gone' };
    const error = v.stock === 'out' ? 'out' : p.unit === 'm' && !l.split && l.qty > v.maxCm ? 'no_continuous' : undefined;
    return { totalMinor: lineTotal(unitOf(p, v), p.unit, l.qty), error };
  }) } as Priced;
  quick.subtotalMinor = quick.lines.reduce((a, x) => a + x.totalMinor, 0); quick.ok = quick.lines.every(x => !x.error);
  // delivery: the owners' table (asked once per visit), priced with the server's own functions for the visitor's country.
  // An estimate until the order: the exact amount is the server's, shown at checkout before payment.
  const A = await import('../core/atelier.ts'), AD = await import('../core/atelier-delivery.ts'), DS = await import('./delivery-shop.ts');
  let cfg: Awaited<ReturnType<typeof DS.shopDelivery>> | null = null, words: Awaited<ReturnType<typeof DS.deliveryWords>> | null = null, last: Priced = quick;
  const L = lang() as 'fr';
  const draw = (priced: Priced) => {
    last = priced;
    const rows = lines.map((l, i) => {
      const p = cat.products.find(x => x.id === l.productId), v = p?.variants.find(x => x.id === l.variantId), pr = priced.lines[i];
      if (!p || !v) {
        const bp = baked?.products.find(x => x.id === l.productId), bv = bp?.variants.find(x => x.id === l.variantId), named = p || bp;
        const what = named && bv ? `${nm(named)} – ${cnOf(bv, t)}` : named ? nm(named) : '';
        return `<div class="line" data-line-gone><span></span><p>${what ? `<strong>${esc(what)}</strong><br>` : ''}<small class="warn" data-line-out>${esc(t(p ? 'pdp.stock.out' : 'pdp.gone'))}</small></p><button class="linklike" data-rm="${i}">${esc(t('remove'))}</button></div>`;
      }
      const err = pr.error ? `<small class="warn">${esc(t('cart.changed', { msg: pr.error === 'no_continuous' ? t('pdp.noCont', { len: len(l.qty), max: len(v.maxCm) }) : pr.error === 'out' ? t('pdp.stock.out') : pr.error === 'gone' ? t('pdp.gone') : pr.error }))}</small>` : '';
      // the pair: the fabric bought, then its sewing idea (fabric first: Owner, 10 Dec 2026)
      const model = A.modelImages(v)[0], mt = model?.thumb || model, href = productHref(cat, p.id);
      const pics = `<a class="at-line-pics" href="${href}" tabindex="-1" aria-hidden="true"><img class="lp-fabric" src="${lineThumb(v)}" alt="" width="64" height="64">${mt ? `<img class="lp-model" src="${esc(mt.src)}" alt="" width="${mt.w}" height="${mt.h}" loading="lazy" decoding="async">` : ''}</a>`;
      const qty = p.unit === 'm'
        ? `<div class="at-qty"><button type="button" data-step="-1" data-i="${i}" aria-label="${esc(t('at.less'))}"${l.qty <= 100 ? ' disabled' : ''}>−</button><label class="sr" for="q${i}">${esc(t('pdp.length'))}</label><input id="q${i}" class="mini" data-q="${i}" value="${Math.round(l.qty / 100)}" inputmode="numeric" size="3"><span aria-hidden="true">${meterSign(intl())}</span><button type="button" data-step="1" data-i="${i}" aria-label="${esc(t('at.moreLen'))}"${l.qty >= cutMax() ? ' disabled' : ''}>+</button></div>`
        : `<div class="at-qty"><label class="sr" for="q${i}">${esc(t('pdp.qty'))}</label><input id="q${i}" class="mini" data-q="${i}" value="${l.qty}" inputmode="numeric" size="3"></div>`;
      return `<div class="line at-line">${pics}<div class="at-line-main"><a href="${href}">${esc(nm(p))}</a><small>${esc(cnOf(v, t))} · ${p.unit === 'm' ? esc(t('cart.line', { len: len(l.qty), price: eur(unitOf(p, v)) })) : `× ${l.qty}`}${l.split ? ` · ${esc(t('pdp.split'))}` : ''}</small>${inDst(p, v.id) ? `<small class="at-line-dst"><span class="badge badge-dst">${esc(t('dst.name'))}</span></small>` : ''}${qty}${err}</div>
<div class="at-line-end"><strong>${priceSpan(pr.totalMinor)}</strong><button type="button" class="linklike" data-rm="${i}">${esc(t('remove'))}</button></div></div>`;
    }).join('');
    const country = DS.country(), day = DS.today(), sure = !!cfg && A.isConfirmed(cfg);
    const pl = lines.flatMap((l, i) => { const p = cat.products.find(x => x.id === l.productId); return p && !priced.lines[i].error ? [A.parcelLine(p, l.qty, priced.lines[i].totalMinor)] : []; });
    const opt = cfg && pl.length ? A.pickOption(A.quote(pl, country, day, cfg).options) : null;
    const sel = `<label class="sr" for="cart-country">${esc(t('at.t.country'))}</label><select id="cart-country" class="at-t-country" data-t-country autocomplete="country">${A.DELIVERY_COUNTRIES.map(cc => `<option value="${cc}"${cc === country ? ' selected' : ''}>${esc(AD.countryName(cc, L))}</option>`).join('')}</select>`;
    const total = priced.subtotalMinor + (opt?.priceMinor || 0);
    // « Encore … pour les mêmes frais de port » speaks of the last fabric sold by the metre, in its own whole steps (1 m: the
    // shop cuts whole metres; viewer test, 28 Dec 2026: the basket said « Encore 1,7 m »), as the product page does
    const lastM = [...lines].reverse().map(l => cat.products.find(x => x.id === l.productId)).find(p => p?.unit === 'm');
    const more = lastM ? { extra: { unit: 'm' as const, ...(lastM.gsm ? { gsm: lastM.gsm } : {}), ...(lastM.widthCm ? { widthCm: lastM.widthCm } : {}), ...(lastM.weightGm ? { weightGm: lastM.weightGm } : {}) }, stepCm: wholeStep(lastM) } : {};
    const bar = cfg && words && A.isConfirmed(cfg) && pl.length ? AD.parcelBar({ lines: pl, subtotalMinor: priced.subtotalMinor, country, cfg, day, lang: L, words, ...more }) : '';
    // « Commander »: a link to the order, or, while a line is flagged, a link that is visibly off and leads nowhere (no
    // address, so neither a tap nor the keyboard can follow it; release check of 11 Dec 2026: it looked active)
    const go = (cls: string) => priced.ok ? `<a class="${cls}" href="${checkoutHref()}">${esc(t('cart.checkout'))}</a>` : `<a class="${cls} disabled" role="link" aria-disabled="true">${esc(t('cart.checkout'))}</a>`;
    root().innerHTML = `<div class="two at-cart"><div class="panel">${rows}</div><aside class="panel sum"><p><span>${esc(t('cart.subtotal'))}</span><strong>${priceSpan(priced.subtotalMinor)}</strong></p>
<p class="at-ship"><span class="at-ship-k">${esc(t('cart.shipping'))} · ${sel}<small data-cart-days>${[sure ? '' : esc(t('at.estimLabel')), opt ? esc(AD.serviceLine({ services: { [opt.service]: t(`co.ship.${opt.service}`) }, days: t('co.days') }, country, opt.service)) : ''].filter(Boolean).join(' · ')}</small></span><strong data-cart-ship>${!cfg ? '…' : opt ? priceSpan(opt.priceMinor) : '–'}</strong></p>${cfg && !opt && pl.length ? `<p class="note">${esc(t('co.noShip'))}</p>` : ''}${bar}
<p class="grand"><span>${esc(t(opt && !sure ? 'at.totalEst' : 'cart.total'))}${market(country)?.export ? '' : ` <small>${esc(t('cart.vat'))}</small>`}</span><span data-cart-total>${priceSpan(total)}</span></p>${sure ? '' : `<p class="note">${esc(t('at.estNote'))}</p>`}${market(country)?.export ? `<p class="note duties">${esc(t('co.duties'))}</p>` : ''}${termsAbove(xf, t)}
${priced.ok ? '' : `<p class="warn" data-cart-why>${esc(t('cart.blocked'))}</p>`}${go('btn btn-primary btn-wide')}<p class="note at-pay-line" data-cart-pay>${xf.pay ? `${esc(t('co.payment'))}${lang() === 'fr' ? ' : ' : ': '}${esc(t('pdp.trust.pay', { means: payMeans(lang()) }))} · ` : ''}<a href="${path(lang() as 'fr', 'help')}#returns">${esc(t('pdp.returns'))}</a></p><a class="at-continue" href="/${lang()}/">${esc(t('cart.continue'))}</a><p class="at-ask"><button type="button" class="btn-link" data-concierge aria-haspopup="dialog"><svg class="ic" aria-hidden="true"><use href="#i-chat"></use></svg><span>${esc(t('at.ask.cart'))}</span></button></p></aside></div>`;
    // phones: the total and the way to the order stay in reach at any scroll (the page's one bottom bar)
    let fixed = document.querySelector<HTMLElement>('[data-cartbar]');
    if (!fixed) { fixed = document.createElement('div'); fixed.className = 'buybar at-cartbar'; fixed.dataset.cartbar = '1'; document.body.append(fixed); document.body.classList.add('has-buybar'); }
    fixed.innerHTML = `<span class="bb-line"><small>${esc(t(opt && !sure ? 'at.totalEst' : 'cart.total'))}</small> ${priceSpan(total)}</span>${go('btn btn-primary')}`;
    refreshPrices();
  };
  const setQty = (i: number, cm: number) => {
    const ls = cart.all(), p = cat.products.find(x => x.id === ls[i]?.productId);
    if (!p || !Number.isFinite(cm)) return void cartPage(t);
    // whole metres, rounded up, 1 m to the longest cut (Owner's list, 4 Dec 2026)
    ls[i].qty = p.unit === 'm' ? wholeMetres(cm, cutMax()) || 100 : Math.max(1, Math.round(cm));
    cart.save(ls); void cartPage(t);
  };
  root().addEventListener('click', e => {
    const el = (e.target as HTMLElement).closest<HTMLElement>('[data-rm], [data-step]');
    if (!el) return;
    if (el.dataset.rm !== undefined) { const ls = cart.all(); ls.splice(Number(el.dataset.rm), 1); cart.save(ls); void cartPage(t); return; }
    const i = Number(el.dataset.i), l = cart.all()[i], p = cat.products.find(x => x.id === l?.productId);
    if (l && p) setQty(i, l.qty + Number(el.dataset.step) * (p.unit === 'm' ? 100 : 1));
  }, { signal });
  root().addEventListener('change', e => {
    const el = e.target as HTMLInputElement | HTMLSelectElement;
    if (el.matches('[data-t-country]')) { DS.setCountry(el.value); draw(last); return; }
    if (!el.matches('[data-q]')) return;
    const i = Number((el as HTMLInputElement).dataset.q), p = cat.products.find(x => x.id === cart.all()[i]?.productId), raw = parseFloat(el.value.replace(',', '.'));
    setQty(i, p?.unit === 'm' ? raw * 100 : raw);
  }, { signal });
  draw(quick);
  // the date changed in Paris while the basket was open (delivery-shop.ts watchDay): the postage of the new day
  document.addEventListener('linore:country', () => draw(last), { signal });
  void Promise.all([DS.shopDelivery(), DS.deliveryWords()]).then(([c, w]) => { if (signal.aborted) return; cfg = c; words = w; draw(last); });
  // the live shop has no simulated back end: the basket keeps the catalogue's prices above (the server prices again)
  if (isProd()) return;
  const { priceCart } = await import('./backend.js' as string);
  const real = withStock(await priceCart(lines) as Priced, cat, lines);
  if (signal.aborted) return;
  if (JSON.stringify(real.lines.map(x => [x.totalMinor, x.error || ''])) !== JSON.stringify(quick.lines.map(x => [x.totalMinor, x.error || ''])) || real.ok !== quick.ok) draw(real);
}

// ---------- checkout ----------
/** Card payment through Stripe (worker/stripe.ts) when the shop's server says it is open; else the demonstration checkout. */
const MODE_KEY = 'ln.paymode';
/** What the server said at the pay step (« card » or « request »), kept for the reload that follows. */
const noteMode = (m: 'card' | 'request') => { try { sessionStorage.setItem(MODE_KEY, m); } catch { /* private mode */ } };
async function payMode(): Promise<'live' | 'test' | null> {
  const { decidePayMode } = await import('./pay-mode.ts');
  let forced: string | null = null;
  try { forced = sessionStorage.getItem(MODE_KEY); } catch { /* private mode */ }
  try {
    const m = await import('./shop-state.ts'), answer = await m.liveState();
    if (answer) try { sessionStorage.removeItem(MODE_KEY); } catch { /* private mode */ }
    return decidePayMode({ answer, production: production(), forced, remembered: m.current() });
  } catch { return decidePayMode({ answer: null, production: production(), forced }); }
}
const PAY_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** Back from Stripe's page: the order is confirmed only once the shop's server has Stripe's word (worker/stripe.ts finalize). */
async function paidReturn(t: T, id: string) {
  root().innerHTML = `<div class="panel" role="status"><p>${esc(t('pay.checking'))}</p></div>`;
  let s: { status?: string; number?: string; test?: boolean; purchase?: { eventId: string; valueMinor: number; ids: string[]; n: number } } = {};
  for (let i = 0; i < 8; i++) {
    try { s = await (await fetch(`/api/checkout/status?id=${encodeURIComponent(id)}`, { cache: 'no-store' })).json(); } catch { s = {}; }
    if (s.status && s.status !== 'open') break;
    await new Promise(r => setTimeout(r, 1500 + 500 * i));
  }
  history.replaceState(null, '', location.pathname);
  if (s.status === 'paid' && s.number) {
    const p = LS.get<{ id?: string; valueMinor?: number; n?: number; ids?: string[] }>('payPending', {});
    // this browser's own basket: emptied once, and the sale counted once
    if (p.id === id) {
      track('purchase', { ids: p.ids || [], valueMinor: p.valueMinor || 0, currency: 'EUR' }, s.number, { val: p.valueMinor, n: p.n });
      // a real paid order (never a Stripe test one): the Meta Pixel's Purchase with the server's own facts and event id, the
      // ones its Conversions API sends too (worker/meta-capi.ts), so Meta counts this sale once
      const buy = s.purchase;
      if (buy && !s.test) adPixel(m => m.purchase(buy));
      cart.clear(); LS.del('payPending'); LS.del('checkout');
    }
    root().innerHTML = `<div class="panel"><h2>${withNumber(t('pay.doneTitle', { n: NUM }), s.number)}</h2><p>${esc(t(s.test ? 'pay.testNote' : 'pay.doneText'))}</p><p><a class="btn btn-primary" href="${path(lang() as 'fr')}">${esc(t('pay.home'))}</a></p></div>`;
  } else {
    const wait = s.status === 'open' || s.status === 'pending';
    root().innerHTML = `<div class="panel"><h2>${esc(t(wait ? 'pay.pendingTitle' : 'pay.failTitle'))}</h2><p>${esc(t(wait ? 'pay.pendingText' : 'pay.failText'))}</p><p><a class="btn btn-primary" href="${location.pathname}">${esc(t('pay.back'))}</a></p></div>`;
  }
  window.scrollTo(0, 0);
}

async function checkoutPage(t: T) {
  // back from Stripe's payment page (?paid=<id>), or from its « back » link (?unpaid=<id>: the basket is still here)
  const ret = new URLSearchParams(location.search), paidId = ret.get('paid') || '', unpaid = ret.has('unpaid');
  if (PAY_ID.test(paidId)) return paidReturn(t, paidId);
  if (unpaid) history.replaceState(null, '', location.pathname);
  // delivery: the owner's price table and free-delivery rule (src/client/delivery-quote.ts)
  const dq = await import('./delivery-quote.ts');
  const [cat, xf, pm] = await Promise.all([catalog(), xmasFacts(), payMode()]), lines = wholeBasket(cat, t);
  // card payment not open on the real shop: the last step is an order request the team confirms on WhatsApp or by phone
  const prod = production(), ask = !pm && prod;
  if (!lines.length) return cartPage(t);
  // the live shop prices from its catalogue (the day's offers applied, client/store.ts catalog); the server prices every line
  // again at /api/checkout and /api/checkout/request. Only the demonstration shop asks its simulated back end.
  const sim = isProd() ? null : await import('./backend.js' as string) as { priceCart: (l: unknown) => Promise<CatalogPriced>; checkout: (l: unknown, f: unknown) => Promise<{ number: string; id: string }> };
  const [priced0, delivery] = await Promise.all([sim ? sim.priceCart(lines) : catalogPrice(lines, cat), dq.deliveryConfig()]);
  const priced = withStock(priced0, cat, lines);
  const basket = dq.basketLines(priced, cat.products);
  const draft = LS.get<Record<string, string>>('checkout', {});
  // only the countries the shop delivers to, named in the page's language; the visitor's own country first chosen
  const { countryName, deliveryCountry } = await import('../core/atelier-delivery.ts');
  const home = draft.country || deliveryCountry(document.cookie);
  const countries = MARKETS.filter(m => m.active).map(m => `<option value="${m.country}"${home === m.country ? ' selected' : ''}>${esc(countryName(m.country, lang() as 'fr'))}</option>`).join('');
  const field = (id: string, label: string, type = 'text', ac = '', req = true) =>
    `<div class="field"><label for="${id}">${esc(label)}${req ? '' : ''}</label><input id="${id}" name="${id}" type="${type}" autocomplete="${ac}" ${req ? 'required aria-required="true"' : ''} value="${esc(draft[id] || '')}" aria-describedby="${id}-err"><span class="err" id="${id}-err"></span></div>`;
  root().innerHTML = `${unpaid ? `<p class="warn" role="status">${esc(t('pay.cancelled'))}</p>` : ''}<p class="note">${esc(t('co.steps'))}</p><form class="two" data-co method="post" novalidate><div>
<section class="panel"><h2>${esc(t('co.contact'))}</h2><p class="note">${esc(t('co.guest'))}</p>${field('email', t('co.email'), 'email', 'email')}</section>
<section class="panel"><h2>${esc(t('co.delivery'))}</h2><div class="calc-fields">${field('first', t('co.first'), 'text', 'given-name')}${field('last', t('co.last'), 'text', 'family-name')}</div>${field('address', t('co.address'), 'text', 'street-address')}
<div class="calc-fields">${field('postcode', t('co.postcode'), 'text', 'postal-code')}${field('city', t('co.city'), 'text', 'address-level2')}</div>
<div class="field"><label for="country">${esc(t('co.country'))}</label><select id="country" name="country" autocomplete="country" aria-describedby="country-err">${countries}</select><span class="err" id="country-err"></span></div>${field('phone', t('co.phone'), 'tel', 'tel')}
<fieldset class="field"><legend>${esc(t('co.method'))}</legend><div class="ship-opts" data-methods></div><p class="note" data-ship-est>${esc(t('co.shipSim'))}</p><p class="note" data-free-note></p></fieldset></section>
<section class="panel"><h2>${esc(t('co.payment'))}</h2>${pm ? `<p class="note card-pay">${esc(t('co.cardPay', { means: payMeans(lang()) }))}${pm === 'test' ? ` ${esc(t('co.cardTest'))}` : ''}</p>` : ask ? `<p class="note card-pay">${esc(t('co.reqPay'))}</p>` : `<p class="demo-pay">${esc(t('co.demoPay'))}</p>`}
${prod ? '' : `<label class="check"><input type="checkbox" name="account"> <span>${esc(t('co.account'))}</span></label>`}<label class="check"><input type="checkbox" name="marketing"> <span>${esc(t('co.marketing'))}</span></label>
<p class="note seller">${esc(t('co.seller', { seller: seller(lang()) }))}</p><p class="note">${termsLine(t, lang())}</p>${termsAbove(xf, t)}<p class="err" data-sold-out role="status"></p><div class="pay-row"><button class="btn btn-primary btn-wide" type="submit" name="pm" value="card" data-pay></button></div><p class="err" data-form-err role="alert"></p></section></div>
<aside class="panel sum" data-summary></aside></form>`;
  const form = $<HTMLFormElement>('[data-co]')!;
  // the delivery options for the address typed so far, priced by weight with the owner's free-delivery rule
  const quote = () => dq.checkoutOptions(delivery, basket, form.country.value, form.postcode.value.trim(), priced.ok);
  const chosen = () => { const m = market(form.country.value), sel = (form.querySelector('input[name=method]:checked') as HTMLInputElement | null)?.value, o = m?.active ? quote().options : []; return o.find(x => x.service === sel) || o[0] || null; };
  const methods = () => {
    const m = market(form.country.value), box = $('[data-methods]', form)!, keep = chosen()?.service, q = m?.active ? quote() : null, opts = q?.options || [];
    // the service picked before stays picked while it is still offered, otherwise the cheapest
    box.innerHTML = opts.length ? opts.map(x => { const d = dq.daysOf(m!.country, x); return `<label class="ship-opt"><input type="radio" name="method" value="${x.service}"${x.service === keep ? ' checked' : ''}><span class="so-name">${esc(t(`co.ship.${x.service}`))}${d ? `<small>${esc(t('co.days', { a: d[0], b: d[1] }))}</small>` : ''}</span><b class="so-price">${eur(x.priceMinor)}</b></label>`; }).join('') : `<p class="warn">${esc(t('co.noShip'))}</p>`;
    // while a fabric sells at the Christmas price no line may call another price « normal » (CHRISTMAS_PRICE.md §3): those
    // fabrics count like any other, so the line drops its condition when no article of the basket is on sale, and is not
    // shown when one is
    $('[data-free-note]', form)!.textContent = !q?.free ? '' : xf.on ? (basket.some(l => l.onSale) ? '' : t('co.freeAll', { total: eur(q.free.thresholdMinor) }))
      : t(q.free.rule === 'all-full-price' ? 'co.freePolicy' : 'co.freeLines', { total: eur(q.free.thresholdMinor) });
    summary();
  };
  // the word « estimation » leaves once the owner has confirmed the delivery prices (contract C2)
  void import('./delivery-shop.ts').then(m => m.shopDelivery()).then(c => { const n = document.querySelector<HTMLElement>('[data-ship-est]'); if (n && c && c.confirmed === true) n.hidden = true; }).catch(() => {});
  const summary = () => {
    const m = market(form.country.value), pick = chosen();
    const ship = m?.active && pick ? pick.priceMinor : 0, total = priced.subtotalMinor + ship;
    // outside the EU the sale is an export: no French VAT line, the duties the buyer may pay on delivery instead (L221-5)
    const vat = m?.active ? Math.round(total * m.vatBp / (10000 + m.vatBp)) : 0;
    $('[data-summary]')!.innerHTML = `<h2>${esc(t('co.summary'))}</h2>${lines.map((l, i) => { const p = cat.products.find(x => x.id === l.productId), v = p?.variants.find(x => x.id === l.variantId); return p && v ? `<div class="line"><img src="${lineThumb(v)}" alt="" width="64" height="64"><div>${esc(nm(p))}<small>${esc(cnOf(v, t))} · ${p.unit === 'm' ? len(l.qty) : `× ${l.qty}`}</small>${lineErr(priced.lines[i].error, t)}</div><strong>${priceSpan(priced.lines[i].totalMinor)}</strong></div>` : ''; }).join('')}
<p><span>${esc(t('cart.subtotal'))}</span>${priceSpan(priced.subtotalMinor)}</p><p><span>${esc(t('cart.shipping'))}</span>${m?.active ? priceSpan(ship) : '—'}</p><p class="grand"><span>${esc(t('cart.total'))}</span>${priceSpan(total)}</p>${m?.export ? `<p class="note duties" data-duties>${esc(t('co.duties'))}</p>` : `<p class="note">${esc(t('co.vatIncl', { vat: eur(vat) }))}</p>`}`;
    $('[data-pay]', form)!.textContent = t(pm ? 'co.payCard' : ask ? 'co.reqSend' : 'co.pay', { total: eur(total) });
    // a line marked « Épuisé » (or withdrawn) since it went into the basket: named above the button, which stays off
    const off = lines.filter((_, i) => priced.lines[i]?.error === 'out' || priced.lines[i]?.error === 'gone');
    const why = off.length ? soldOutText(off, cat, t) : '', said = $('[data-form-err]', form)!.textContent;
    $('[data-sold-out]', form)!.textContent = why !== said ? why : '';
    form.querySelectorAll<HTMLButtonElement>('button[name=pm]').forEach(b => { b.disabled = !m?.active || !priced.ok || !pick; });
    refreshPrices();
  };
  form.country.addEventListener('change', methods);
  form.addEventListener('change', e => { const n = (e.target as HTMLInputElement).name; if (n === 'method') summary(); else if (n === 'postcode') methods(); LS.set('checkout', Object.fromEntries(['email', 'first', 'last', 'address', 'postcode', 'city', 'country', 'phone'].map(k => [k, (form.elements.namedItem(k) as HTMLInputElement)?.value || '']))); });
  methods();
  // a checkout left open past midnight in Paris shows the new day's postage (the server charges that one)
  void import('./delivery-shop.ts').then(m => { m.watchDay(); document.addEventListener('linore:country', () => methods()); });
  track('begin_checkout', { ids: lines.map(l => cat.products.find(p => p.id === l.productId)?.variants.find(v => v.id === l.variantId)?.sku || l.variantId), valueMinor: priced.subtotalMinor, currency: 'EUR' }, '', { cm: lines.reduce((n, l) => n + (l.qty > 20 ? l.qty : 0), 0) || undefined, val: priced.subtotalMinor, n: lines.length });
  form.addEventListener('submit', async e => {
    e.preventDefault();
    const errs: [string, string][] = [];
    for (const k of ['email', 'first', 'last', 'address', 'postcode', 'city', 'phone']) {
      const el = form.elements.namedItem(k) as HTMLInputElement;
      el.removeAttribute('aria-invalid'); $(`#${k}-err`)!.textContent = '';
      if (!el.value.trim()) errs.push([k, t('co.req')]);
      else if (k === 'email' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(el.value)) errs.push([k, t('co.badEmail')]);
      else if (k === 'phone' && el.value.replace(/\D/g, '').length < 8) errs.push([k, t('co.badPhone')]);
      else if (k === 'postcode' && !market(form.country.value)?.postcode.test(el.value.trim())) errs.push([k, t('co.badPost')]);
      else if (k === 'city' && !/\p{L}/u.test(el.value)) errs.push([k, t('co.badCity')]);
    }
    for (const [k, msg] of errs) { const el = form.elements.namedItem(k) as HTMLInputElement; el.setAttribute('aria-invalid', 'true'); $(`#${k}-err`)!.textContent = msg; }
    if (errs.length) { (form.elements.namedItem(errs[0][0]) as HTMLInputElement).focus(); return; }
    track('add_payment_info', { valueMinor: priced.subtotalMinor, currency: 'EUR' });
    if (pm || ask) {
      // card payment: the shop's server prices the basket again and opens Stripe's page for exactly that bill; the order
      // is made only when Stripe says the money is in (worker/stripe.ts)
      const pick = chosen(), first = form.first.value.trim(), last = form.last.value.trim(), email = form.email.value.trim();
      const total = priced.subtotalMinor + (pick?.priceMinor || 0), key = crypto.randomUUID();
      // the advertising category accepted (cookie banner) and not a team device: the server may report this sale to Meta's
      // Conversions API, with Meta's own cookies when the Pixel set them (worker/meta-capi.ts); otherwise nothing is sent
      const cookie = (n: string) => document.cookie.match(new RegExp(`(?:^|; )${n}=([^;]{1,300})`))?.[1] || '';
      const ad = consent.get().marketing && !LS.get('team', false) ? { consent: true, fbp: cookie('_fbp'), fbc: cookie('_fbc') } : undefined;
      const body = JSON.stringify({ method: pick?.service || '', country: form.country.value, lang: lang(), city: form.city.value.trim(), postcode: form.postcode.value.trim(), first, last: last.charAt(0), back: location.pathname, ad,
        lines: lines.map(l => ({ v: l.variantId, q: l.qty, split: !!(l as { split?: boolean }).split })),
        ...dq.parcelPayload({ name: `${first} ${last}`, address: form.address.value.trim(), phone: form.phone.value.trim(), first, last }, { shippingMinor: pick?.priceMinor || 0, totalMinor: total, email }, key) });
      const btn = $<HTMLButtonElement>('[data-pay]', form)!, said = $('[data-form-err]', form)!;
      btn.disabled = true; said.textContent = t(pm ? 'pay.redirect' : 'co.reqSending');
      // the news box: kept by the server with its wording and time (worker/crm.ts), sent before the page leaves for Stripe
      if (form.marketing.checked) void fetch('/api/newsletter', { method: 'POST', keepalive: true, headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email, consent: true, wording: t('co.marketing'), lang: lang(), page: location.pathname, hp: '' }) }).catch(() => null);
      let j: { url?: string; paid?: boolean; request?: boolean; number?: string; error?: string; variants?: unknown } = {}, status = 0;
      for (let attempt = 0; attempt < 2 && !status; attempt++) {
        // a lost answer is asked again with the same key: the server gives back the same session, never a second one
        try { const r = await fetch(pm ? '/api/checkout' : '/api/checkout/request', { method: 'POST', headers: { 'content-type': 'application/json' }, body, signal: AbortSignal.timeout(20000) }); status = r.status; j = await r.json().catch(() => ({})); }
        catch { /* network: once more */ }
      }
      if (pm && j.url && /^https:\/\/checkout\.stripe\.com\//.test(j.url)) {
        LS.set('payPending', { id: key, valueMinor: total, n: lines.length, ids: lines.map(l => cat.products.find(p => p.id === l.productId)?.variants.find(v => v.id === l.variantId)?.sku || l.variantId) });
        LS.set('me', email);
        location.assign(j.url);
        return;
      }
      if (j.paid) return paidReturn(t, key);
      if (ask && j.request && j.number) {
        // the request is in the back office: the shopper keeps its number; nothing was charged
        cart.clear(); LS.del('checkout');
        root().innerHTML = `<div class="panel"><h2>${withNumber(t('co.reqTitle', { n: NUM }), j.number)}</h2><p>${withNumber(t('co.reqText', { n: NUM, phone: `\u2068${form.phone.value.trim()}\u2069` }), j.number)}</p><p><a class="btn btn-primary" href="${path(lang() as 'fr')}">${esc(t('pay.home'))}</a></p></div>`;
        window.scrollTo(0, 0);
        return;
      }
      // card payment opened while the page was open: the page starts again with it
      if (status === 409 && j.error === 'card') { noteMode('card'); location.reload(); return; }
      // the page showed card payment without the shop's answer (a slow line) and card payment is in fact closed
      if (pm && status === 503 && j.error === 'payment is not open') { noteMode('request'); location.reload(); return; }
      btn.disabled = false;
      if (status === 409 && j.error === 'sold_out' && Array.isArray(j.variants)) {
        const out = j.variants.map(String);
        lines.forEach((l, i) => { if (out.includes(l.variantId) && priced.lines[i]) priced.lines[i].error = 'out'; });
        priced.ok = false;
        said.textContent = soldOutText(lines.filter(l => out.includes(l.variantId)), cat, t);
        summary();
        return;
      }
      said.textContent = j.error === 'cart_invalid' ? t('cart.changed', { msg: '' }) : j.error === 'no_delivery_price' ? t('pay.noDeliveryPrice') : !status || status >= 500 ? t('pay.unavailable') : t('co.sendFail');
      return;
    }
    try {
      const rates = await (await fetch('/data/rates.json')).json();
      const pm = ((e as SubmitEvent).submitter as HTMLButtonElement | null)?.value || 'card';
      const shipTo = { name: `${form.first.value.trim()} ${form.last.value.trim()}`, address: form.address.value.trim(), postcode: form.postcode.value.trim(), city: form.city.value.trim(), country: form.country.value, phone: form.phone.value.trim() };
      const pick = chosen();
      const o = await sim!.checkout(lines, { shipTo, payMethod: pm, email: form.email.value.trim(), name: `${form.first.value.trim()} ${form.last.value.trim().charAt(0)}.`, country: form.country.value,
        method: pick?.service || '', shippingMinor: pick?.priceMinor, lang: lang(), currency: LS.get('cur', 'EUR'), usdRate: rates.USD,
        createAccount: form.account.checked, marketing: form.marketing.checked, marketingWording: t('co.marketing'), attribution: attribution() });
      track('purchase', { ids: o.lines.map((l: { variantId: string }) => cat.products.find(p => p.variants.some(v => v.id === l.variantId))?.variants.find(v => v.id === l.variantId)?.sku || l.variantId), valueMinor: o.totalMinor, currency: 'EUR' }, o.number, { val: o.totalMinor, n: o.lines.length });
      // the workshop screen shows the order within seconds: only what the team needs to cut and pack it (first name,
      // surname initial, town, postcode, country, delivery and the fabrics), never e-mail or payment; the full name,
      // street, phone and e-mail go only into the parcel record, for the address label, the bill and the carrier's label
      // (owner, operations and print station only, erased after the hand-over), with a key so a repeated request is one order
      // the shop says « confirmed » only once the shop's server has the order (reviews, 4 Dec 2026: a refused or lost request
      // was confirmed all the same); one retry with the same key never makes two orders; the number the server keeps is shown
      const sent = JSON.stringify({
        number: o.number, method: pick?.service || '', country: form.country.value,
        // the page language: the review invite e-mailed after delivery is written in it
        lang: lang(),
        city: form.city.value.trim(), postcode: form.postcode.value.trim(), first: form.first.value.trim(), last: form.last.value.trim().charAt(0),
        // the confirmed order lists what was bought; whether several pieces are fine is the customer's choice in the basket
        lines: o.lines.map((l: { variantId: string; qty: number }) => ({ v: l.variantId, q: l.qty, split: !!lines.find((c: { variantId: string; split?: boolean }) => c.variantId === l.variantId)?.split })),
        ...dq.parcelPayload({ ...shipTo, first: form.first.value.trim(), last: form.last.value.trim() }, o),
      });
      let kept: string | null = null, soldOut: string[] = [];
      for (let attempt = 0; attempt < 2 && !kept; attempt++) {
        try {
          const r = await fetch('/api/orders', { method: 'POST', headers: { 'content-type': 'application/json' }, body: sent, signal: AbortSignal.timeout(12000) });
          if (r.ok) { const j = await r.json().catch(() => ({})) as { number?: string }; kept = typeof j.number === 'string' && j.number ? j.number : o.number; }
          else if (r.status === 409) { const j = await r.json().catch(() => ({})) as { error?: string; variants?: unknown }; soldOut = j.error === 'sold_out' && Array.isArray(j.variants) ? j.variants.map(String) : []; break; }
          else if (r.status < 500 && r.status !== 429) break;
        } catch { /* network: tried once more */ }
      }
      // a colour marked « Épuisé » while the shopper was typing (the server's own check, worker/workshop.ts soldOutLines)
      if (!kept && soldOut.length) {
        lines.forEach((l, i) => { if (soldOut.includes(l.variantId) && priced.lines[i]) priced.lines[i].error = 'out'; });
        priced.ok = false;
        // said once, as an alert where the button was pressed (the note above the button stays empty while it says the same)
        $('[data-form-err]', form)!.textContent = soldOutText(lines.filter(l => soldOut.includes(l.variantId)), cat, t);
        summary();
        return;
      }
      if (!kept) { $('[data-form-err]', form)!.textContent = t('co.sendFail'); return; }
      if (kept !== o.number) o.number = kept;
      cart.clear(); LS.set('me', form.email.value.trim()); LS.del('checkout');
      const { invoiceNo, openInvoice } = await import('./invoice.ts');
      root().innerHTML = `<div class="panel"><h2>${withNumber(t('done.title', { n: NUM }), o.number)}</h2><p>${esc(t('done.text'))}</p><p class="inv-sent">${esc(t('inv.ready', { n: invoiceNo(o) }))}</p><p><a class="btn btn-primary" href="${path(lang() as 'fr', 'account')}">${esc(t('done.track'))}</a> <button type="button" class="btn btn-ghost" data-inv>${esc(t('inv.pdf'))}</button></p></div>`;
      $('[data-inv]')!.addEventListener('click', () => openInvoice(o));
      window.scrollTo(0, 0);
    } catch (err) {
      const msg = (err as { code?: string; message: string }).code === 'cart_invalid' ? t('cart.changed', { msg: '' }) : (err as Error).message;
      $('[data-form-err]', form)!.textContent = msg;
    }
  });
}

// ---------- account ----------
/** An order's parcel number: a link to La Poste's tracking page when it reads as one (Colissimo or an international
 * S10 number, core/parcel-codes.ts), otherwise as written. */
const trackingLink = (raw: string) => { const n = cleanTracking(raw); return n ? `<a href="${esc(laPosteUrl(n))}" target="_blank" rel="noopener noreferrer">${esc(n)}</a>` : esc(raw); };
async function accountPage(t: T) {
  // the live shop (built with --mode=production): order tracking, requests and contact from the shop's server, never the
  // demonstration's simulated account below (client/account.ts imports nothing from client/backend.ts)
  if (document.querySelector('[data-app]')?.getAttribute('data-site') === 'production') return (await import('./account.ts')).realAccount(t, root());
  const me = LS.get<string>('me', '');
  const { ordersFor, customerFor, setMarketing, exportData, requestDeletion } = await import('./backend.js' as string);
  if (!me) {
    root().innerHTML = `<div class="two acc-start"><form class="panel signup" id="signup" data-signup><h2>${esc(t('su.title'))}</h2><p class="lead">${esc(t('su.why'))}</p>
<div class="field"><label for="su-n">${esc(t('co.first'))}</label><input id="su-n" required autocomplete="given-name"></div><div class="field"><label for="su-e">${esc(t('acc.email'))}</label><input id="su-e" type="email" required autocomplete="email"></div>
<label class="check"><input type="checkbox" id="su-m"> <span>${esc(t('co.marketing'))}</span></label><button class="btn btn-primary">${esc(t('su.go'))}</button><p class="note">${esc(t('acc.demo'))}</p></form>
<form class="panel" data-signin><h2>${esc(t('acc.signin'))}</h2><div class="field"><label for="se">${esc(t('acc.email'))}</label><input id="se" type="email" required autocomplete="email"></div><button class="btn btn-ghost">${esc(t('acc.link'))}</button></form></div>`;
    $('[data-signin]')!.addEventListener('submit', e => { e.preventDefault(); LS.set('me', $<HTMLInputElement>('#se')!.value.trim()); accountPage(t); });
    $('[data-signup]')!.addEventListener('submit', async e => {
      e.preventDefault();
      const email = $<HTMLInputElement>('#su-e')!.value.trim(), name = $<HTMLInputElement>('#su-n')!.value.trim();
      const { signup } = await import('./backend.js' as string);
      await signup({ email, name, country: document.cookie.match(/(?:^|; )linore_country=([A-Z]{2})/)?.[1] || 'FR', lang: lang(), marketing: $<HTMLInputElement>('#su-m')!.checked, wording: t('co.marketing') });
      LS.set('me', email); toast(t('su.ok', { n: name })); track('sign_up' as never, {}); accountPage(t);
    });
    if (location.hash === '#signup') { $('#signup')!.scrollIntoView({ block: 'start' }); if (matchMedia('(hover: hover)').matches) $<HTMLInputElement>('#su-n')!.focus(); }
    return;
  }
  const [orders, cust] = await Promise.all([ordersFor(me), customerFor(me)]);
  root().innerHTML = `<div class="two"><section class="panel"><h2>${esc(t('acc.orders'))}</h2>${orders.length ? orders.map((o: { number: string; date: string; status: string; totalMinor: number; lines: { name: string; qty: number; unit: string }[]; tracking?: string }) =>
    `<div class="line"><span></span><div><strong>${esc(o.number)}</strong> · ${new Date(o.date).toLocaleDateString(intl())}<small>${esc(t(`status.${o.status}`))}${o.tracking ? ` · ${trackingLink(o.tracking)}` : ''} · ${o.lines.map(l => `${esc(l.name)} (${l.unit === 'm' ? len(l.qty) : `× ${l.qty}`})`).join(', ')}</small><button type="button" class="linklike" data-reorder="${esc(JSON.stringify(o.lines.map(l => ({ productId: l.productId, variantId: l.variantId, qty: l.qty }))))}">${esc(t('acc.reorder'))}</button> · <button type="button" class="linklike" data-inv="${esc(o.number)}">${esc(t('inv.pdf'))}</button></div><strong>${priceSpan(o.totalMinor)}</strong></div>`).join('') : `<p>${esc(t('acc.noOrders'))}</p>`}</section>
<aside><section class="panel"><h2>${esc(t('acc.prefs'))}</h2><p>${esc(me)}</p><label class="check"><input type="checkbox" data-mk${cust?.marketing === 'opted_in' ? ' checked' : ''}> <span>${esc(t('acc.marketing'))}</span></label></section>
<section class="panel"><h2>${esc(t('acc.privacy'))}</h2><p><button class="btn btn-ghost" data-export>${esc(t('acc.export'))}</button></p><p><button class="linklike" data-delete>${esc(t('acc.delete'))}</button></p><p><button class="linklike" data-out>${esc(t('acc.signout'))}</button></p></section></aside></div>`;
  root().querySelectorAll<HTMLButtonElement>('[data-inv]').forEach(b => b.addEventListener('click', async () => { const o = orders.find((x: { number: string }) => x.number === b.dataset.inv); if (o) (await import('./invoice.ts')).openInvoice(o); }));
  root().querySelectorAll<HTMLButtonElement>('[data-reorder]').forEach(b => b.addEventListener('click', async () => {
    const cat = await catalog();
    const lines = JSON.parse(b.dataset.reorder!) as { productId: string; variantId: string; qty: number }[];
    let added = 0;
    for (const l of lines) { const v = cat.products.find(p => p.id === l.productId)?.variants.find(x => x.id === l.variantId); if (v && v.stock !== 'out') { cart.add({ ...l, split: l.qty > v.maxCm }); added++; } }
    toast(added ? t('pdp.added') : t('pdp.stock.out'), added ? { href: links().cart, label: t('cart.title') } : undefined);
  }));
  $('[data-mk]')!.addEventListener('change', async e => { await setMarketing(me, (e.target as HTMLInputElement).checked, t('acc.marketing')); toast(t('acc.saved')); });
  $('[data-export]')!.addEventListener('click', async () => { const blob = new Blob([JSON.stringify(await exportData(me), null, 2)], { type: 'application/json' }); const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'linore-my-data.json'; a.click(); });
  $('[data-delete]')!.addEventListener('click', async () => { await requestDeletion(me); toast(t('acc.deleted')); });
  $('[data-out]')!.addEventListener('click', () => { LS.del('me'); accountPage(t); });
  refreshPrices();
}

export function miniCard(p: ProductPublic, cat: { paths: Record<string, string>; fabricSeg: Record<string, string> }, t: T, variantId?: string) {
  // a search for a colour shows (and opens) that colourway
  const hit = variantId ? p.variants.find(x => x.id === variantId && x.stock !== 'out') : undefined;
  const v = hit || (p.real || p.variants.some(x => x.media?.length) ? shownVariant(p) : p.variants[0]), base = productHref(cat, p.id), href = base + (hit ? `${base.includes('?') ? '&' : '?'}v=${encodeURIComponent(hit.id)}` : '');
  const media = cardMediaHtml(p, v, href, { idea: t('card.idea'), photo: t('card.photo'), drawing: t('card.drawing') }) || `<a class="card-media pinked" href="${href}" tabindex="-1" aria-hidden="true"><img src="/img/sw/${v.id}.svg" alt="" width="400" height="400" loading="lazy"></a>`;
  // every colour « Épuisé » (catalog() carries the owner's live marks): the card says so, as the list's cards do (release
  // check of 11 Dec 2026: search showed a sold-out fabric as if it could be ordered)
  const out = p.variants.every(x => x.stock === 'out');
  const badges = `${p.sample ? `<span class="badge badge-sample" title="${esc(t('card.sampleTitle'))}">${esc(t('card.sample'))}</span>` : ''}${out ? `<span class="badge badge-out">${esc(t(p.comingBack ? 'card.soon' : 'card.out'))}</span>` : ''}`;
  return `<article class="card${p.real ? ' card-real' : ''}" data-id="${esc(p.id)}"${p.real ? ` data-real="1" data-stock="${out ? 'out' : 'in'}"` : ''}${p.sample ? ' data-sample="1"' : ''}>${media}<div class="card-body">${badges ? `<div class="card-badges">${badges}</div>` : ''}<h3 class="card-title"><a href="${href}">${esc(nm(p))}</a></h3><p class="card-price">${priceSpan(unitOf(p, v))}<span class="unit">${esc(t(p.unit === 'm' ? 'card.perm' : 'card.piece'))}</span></p><p class="card-meta">${esc(t('card.colours', { n: p.variants.length }))}</p></div></article>`;
}

// ---------- search results ----------
async function searchPage(t: T) {
  const q = new URLSearchParams(location.search).get('q') || '';
  const out = $('[data-search-results]')!;
  const [cat, S, rates] = await Promise.all([catalog(), import('../core/search.js' as string), fetch('/data/rates.json').then(r => r.json()).catch(() => ({ USD: 1.1 }))]);
  const photo = $<HTMLInputElement>('[data-photo]');
  const go = async () => { const f = photo?.files?.[0]; if (f) (await import('./visual.js' as string)).run(f, cat, t); };
  photo?.addEventListener('change', go);
  if (photo?.files?.length) go();
  document.documentElement.dataset.ready = '1';
  if (!q) { out.innerHTML = ''; return; }
  const r = S.search(cat.products, q, { usdRate: rates.USD });
  const word = (c: { id: string; kind: string }) => t(c.kind === 'material' ? `mat.${c.id}` : c.kind === 'colour' ? `col.${c.id}` : c.kind === 'pattern' ? `pat.${c.id}` : c.kind === 'use' ? `use.${c.id}` : c.kind === 'season' ? `season.${c.id}` : `prop.${c.id}`);
  const chips = r.parsed.concepts.map(word);
  // a material the shop does not have (« viscose », « satin »): said plainly, then its fabrics with their recorded material
  // (fix round 1, end test 4 Dec 2026: the page said « Viscose » was understood, then showed nothing)
  const lower = (s: string) => lang() === 'de' ? s : s.toLocaleLowerCase(intl());
  // « viscose » on the Peach fabrics: the supplier says privmat or fibranne (viscose); the page says so, never « none » (fix round 1, third pass)
  const noMat = r.parsed.concepts.find((c: { id: string; kind: string }) => c.kind === 'material' && r.relaxed.includes(c.id));
  const have = materialsSaid(r.matches.slice(0, 24).map((m: { product: ProductPublic }) => m.product), t, lang()).map(lower).join(', ');
  const others = r.relaxed.filter((x: string) => x !== noMat?.id).map((x: string) => { const c = r.parsed.concepts.find((k: { id: string }) => k.id === x); return c ? word(c) : x === 'price' ? `≤ ${eur(r.parsed.priceMax || 0)}` : x; });
  if (r.parsed.priceMax) chips.push(`≤ ${eur(r.parsed.priceMax)}${t('card.perm')}`);
  if (r.parsed.widthMin) chips.push(`≥ ${r.parsed.widthMin} cm`);
  track('search', { query: q }, q);
  out.innerHTML = `<p class="lead">${esc(t('search.for', { q }))}</p>${chips.length ? `<p class="note">${esc(t('search.understood'))} ${chips.map((c: string) => `<span class="badge">${esc(c)}</span>`).join(' ')}</p>` : ''}
${noMat && r.matches.length ? `<p class="note">${esc(S.peachSaid(noMat.id, r.matches) ? t('search.peachMat') : t('search.noMat', { m: lower(word(noMat)), have: have || '…' }))}</p>` : ''}${others.length ? `<p class="note">${esc(t('relaxed', { c: others.join(', ') }))}</p>` : ''}${r.matches.length ? `<div class="grid">${r.matches.slice(0, 24).map((m: { product: ProductPublic; variantId?: string }) => miniCard(m.product, cat, t, m.variantId)).join('')}</div>` : `<div class="empty"><h2>${esc(t('empty.title'))}</h2><p>${esc(t('empty.text'))}</p></div>`}`;
  refreshPrices();
}

// ---------- product created in the back office (not in the static build) ----------
async function dynamicProduct(t: T) {
  const params = new URLSearchParams(location.search), preview = params.get('preview'), design = params.get('design');
  // The owner's draft ("Preview store" in the back office) and an older ?design= link show the fabric exactly as the
  // shop shows it (the model first, the roll photo one tap away): the old one-photo "private preview" page is gone.
  let draft: ProductPublic | null = null, id = params.get('id');
  if (preview || design) {
    const { designToProduct, productIdOf, designAsset } = await import('../core/design.ts');
    if (preview) {
      const res = await fetch('/api/admin/designs/' + encodeURIComponent(preview) + '/preview', { cache: 'no-store' }).catch(() => null);
      const d = res?.ok ? (await res.json()).design : null;
      draft = d ? designToProduct(d, pid => designAsset(pid, true), undefined, 28, shopNow()?.markupPct ?? 25) : null;
      if (!draft) { root().textContent = t('notfound.text'); return; }
      id = draft.id;
    } else {
      const live = await (await import('./live-catalogue.ts')).currentLive().catch(() => null), d = live?.designs.find(x => x.id === design);
      id = d ? productIdOf(d) : design;
    }
  }
  if (document.documentElement.dataset.catalogue === 'real') { root().textContent = t('notfound.text'); return; }
  const cat = await catalog(), p = draft || cat.products.find(x => x.id === id);
  // a fabric that has its own page is shown there
  if (design && p && cat.paths[`${lang()}:${p.id}`]) {
    // a colour card's link names its colour (?v=): the fabric's own page opens on it
    const to = productHref(cat, p.id), v = new URLSearchParams(location.search).get('v');
    location.replace(v ? `${to}${to.includes('?') ? '&' : '?'}v=${encodeURIComponent(v)}` : to); return;
  }
  if (!p) { root().innerHTML = `<p>${esc(t('notfound.text'))}</p>`; return; }
  const V = await import('../views/site.js' as string);
  const ctx = { lang: lang(), t, mode: isProd() ? 'production' : 'demo', base: location.origin, products: cat.products, now: new Date().toISOString().slice(0, 10), collections: [], productPath: (x: ProductPublic) => productHref(cat, x.id), version: '' };
  const html = V.product(p, ctx, {}, cat.products.filter(x => x.id !== p.id && x.material === p.material).slice(0, 4));
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const main = document.getElementById('main')!;
  main.innerHTML = doc.getElementById('main')!.innerHTML;
  document.title = doc.title;
  (await import('./pdp.js' as string)).init();
  refreshPrices();
}
void segOf; void checkQty; void lineTotal;
