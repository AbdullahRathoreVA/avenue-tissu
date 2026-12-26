// Offers in the browser: a sale that starts or ends after the last build, or one just created in the admin
// (this browser's demo back office), shows at once on cards and in the menu, with the same rule as the basket
// and the books (core/offers.ts). When nothing changed since the build, nothing is redrawn.
import { catalog, loadT, lang, esc } from './store.ts';
import { refreshPrices } from './site.ts';
import { cardPrice, effective, offerLabel, offerReach, running, salesAsOffers, shownOn } from '../core/offers.ts';
import { markupOf, parisDay } from '../core/pricing.ts';
import { xmasAsOffer } from '../core/xmas.ts';
import { clearanceAsOffers } from '../core/clearance.ts';
import { current, liveState } from './shop-state.ts';
import type { Collection } from '../core/types.ts';
import { isProd } from './site-mode.ts';

/** Today in Paris (one day for every visitor, as the server prices); a ?day= preview link wins. */
export const localDay = () => { const q = new URLSearchParams(location.search).get('day'); return q && /^\d{4}-\d{2}-\d{2}$/.test(q) ? q : parisDay(); };
let cols: Promise<Collection[]> | null = null;
const bakedOffers = async (): Promise<Collection[]> => {
  if (!isProd()) try { const s = localStorage.getItem('linore.offers'); if (s) return JSON.parse(s) as Collection[]; } catch { /* storage blocked */ }
  try { return await (await fetch('/data/offers.json')).json() as Collection[]; } catch { return []; }
};
/** The offers of the day: the baked ones (sample fabrics) and, from the live shop state (real fabrics), the Déstockage,
 * the owner's sales and the Christmas price. */
export const loadOffers = () => cols ||= (async () => {
  const [baked, st] = await Promise.all([bakedOffers(), liveState().catch(() => null)]);
  const s = st || current();
  return [...(Array.isArray(baked) ? baked : []).filter(c => !c.real), ...clearanceAsOffers(s?.clearance), ...salesAsOffers(s?.sales), ...xmasAsOffer(s?.xmas, markupOf(s), s?.xmas?.skip)];
})();
const priceHtml = (m: number, unit = '', per = '') => `<bdi><span class="price" data-eur="${m}"${unit ? ` data-unit="${unit}"` : ''}></span>${per ? `<span class="unit">${esc(per)}</span>` : ''}</bdi>`;

let done: Promise<void> | null = null;
export const applyOffers = () => done ||= (async () => {
  const all = await loadOffers(), day = localDay(), l = lang();
  // menu: only what is on today, under its own name; an offer made in the admin opens the fabric list filtered to it
  document.querySelectorAll<HTMLElement>('[data-promo]').forEach(li => { const c = all.find(x => x.id === li.dataset.promo); li.hidden = !c || !shownOn(c, day); });
  const list = document.querySelector<HTMLAnchorElement>('.nav a.has-mega')?.getAttribute('href') || `/${l}/`;
  // `cover` is baked with the offers: an offer that reaches no fabric of this shop gets no link, and one that reaches only
  // sample fabrics is hidden with them (html.no-samples). An offer that came without it (the copy this browser's
  // demonstration back office keeps in localStorage) has its reach worked out here, from the shop's own catalogue: on
  // 10 Dec 2026 such a copy put « Offre de Noël », an offer of the sample fabrics, in the real shop's English menu.
  const baked = (c: Collection) => (c as Collection & { cover?: 'real' | 'sample' | 'none' }).cover;
  const want = all.filter(x => x.nav && running(x, day) && baked(x) !== 'none' && !document.querySelector(`[data-promo="${CSS.escape(x.id)}"]`));
  if (want.length) {
    const [shop, t] = await Promise.all([want.some(x => !baked(x)) ? catalog() : null, loadT()]);
    for (const c of want) {
      const cover = baked(c) || (shop ? offerReach(c, shop.products, day) : 'none');
      if (cover === 'none') continue;
      const li = `<li data-promo="${esc(c.id)}"${cover === 'sample' ? ' data-sample="1"' : ''}><a class="promo" href="${list}?offre=${encodeURIComponent(c.id)}">${esc(offerLabel(c, l, t))}</a></li>`;
      document.querySelectorAll('a[href$="/nouveautes/"]').forEach(a => a.closest('li')?.insertAdjacentHTML('afterend', li));
    }
  }
  // prices on the product cards of this page
  const cards = [...document.querySelectorAll<HTMLElement>('article.card[data-id]')];
  const tpl = document.querySelector<HTMLTemplateElement>('[data-drape-hero] template'), heroItems = tpl ? [...tpl.content.children] as HTMLElement[] : [];
  const anyRunning = all.some(c => running(c, day)), anyBaked = cards.some(c => c.dataset.offer || c.dataset.normal || c.dataset.dst) || heroItems.some(i => i.querySelector('.dh-price s') || i.dataset.normal);
  if ((!cards.length && !heroItems.length) || (!anyRunning && !anyBaked)) return;
  const [cat, t] = await Promise.all([catalog(), loadT()]);
  // the 3D fabric's label on the home page follows the same rule (a sale that ended since the build disappears)
  const info = document.querySelector<HTMLAnchorElement>('[data-drape-hero] .dh-info');
  for (const it of heroItems) {
    const p = cat.products.find(x => x.id === it.dataset.id), pr = it.querySelector('.dh-price');
    if (!p || !pr) continue;
    const e = effective(p, all, day);
    pr.innerHTML = `${e.compareAtMinor && e.compareAtMinor > e.priceMinor ? `<s>${priceHtml(e.compareAtMinor)}</s> ` : ''}${priceHtml(e.priceMinor, p.unit, p.unit === 'm' ? t('card.perm') : t('card.piece'))}`;
    const shown = info?.getAttribute('href') === it.dataset.href ? info.querySelector('.dh-price') : null;
    if (shown) shown.innerHTML = pr.innerHTML;
  }
  for (const el of cards) {
    const p = cat.products.find(x => x.id === el.dataset.id);
    if (!p) continue;
    // a colour card (Owner's colour cards, 17 Dec 2026, views/site.ts card) shows its colour as the basket prices it today, by
    // the build's own rule (core/offers.ts cardPrice): the Déstockage only when it covers the colour, a colour priced apart at
    // its price and never under the fabric's crossed-out price; a colour taken off the fabric is left to the availability
    const e = effective(p, all, day), vid = el.dataset.vid, ev = vid ? e.variants.find(x => x.id === vid) : undefined;
    if (vid && !ev) continue;
    const { shown, was, offer, clearance: cl } = cardPrice(e, ev), dst = cl ? `${cl.minor}:${(cl.colours || []).join(',')}` : '';
    if (Number(el.dataset.price) === shown && (el.dataset.offer || '') === offer && (el.dataset.dst || '') === dst) continue;
    el.dataset.price = String(shown); el.dataset.offer = offer; el.dataset.normal = e.normalMinor ? '1' : ''; el.dataset.dst = dst;
    const pr = el.querySelector('.card-price');
    // a fabric at the Christmas price says « TTC » by its price (CHRISTMAS_PRICE.md §2.2 row 1)
    if (pr) pr.innerHTML = `${priceHtml(shown, p.unit, `${p.unit === 'm' ? t('card.perm') : t('card.piece')}${e.normalMinor ? ` ${t('cart.vat')}` : ''}`)}${was ? ` <s class="was" title="${esc(t('card.was'))}">${priceHtml(was)}</s>` : ''}`;
    const badges = el.querySelector('.card-badges');
    badges?.querySelector('.badge-offer')?.remove();
    if (badges && was) badges.insertAdjacentHTML('beforeend', `<span class="badge badge-offer">−${e.offer?.id === 'destockage' ? e.offer.pct : Math.round(100 - (shown * 100) / was)} %</span>`);
    // the Déstockage label (core/clearance.ts), and the price of its colours when only some are in it
    el.querySelector('.card-dst')?.remove();
    if (cl) el.querySelector('.card-price')?.insertAdjacentHTML('afterend', `<p class="card-dst"><span class="badge badge-dst">${esc(t('dst.name'))}</span>${cl.colours && !vid ? ` ${esc(t('dst.cardSome', { n: String(cl.colours.length) }))} ${priceHtml(cl.minor, p.unit, t('card.perm'))}` : ''}</p>`);
  }
  refreshPrices();
})();

/** In the demo, the back office of this browser may have marked a fabric finished (off the site) or back soon since the
 * pages were built: its cards follow at once here. With a real server the next publish does the same for everyone. */
export async function applyAvailability() {
  if (!localStorage.getItem('linore.db')) return;
  const cards = [...document.querySelectorAll<HTMLElement>('article.card[data-id]')];
  if (!cards.length) return;
  const [cat, t] = await Promise.all([catalog(), loadT()]);
  for (const el of cards) {
    const p = cat.products.find(x => x.id === el.dataset.id) as (typeof cat.products)[number] & { comingBack?: boolean } | undefined;
    const holder = el.parentElement?.getAttribute('role') === 'listitem' ? el.parentElement! : el;
    // finished: marked gone (the listing's filters, counts and sorting all skip it, whatever runs first)
    if (!p) { el.dataset.gone = '1'; holder.hidden = true; continue; }
    const b = el.querySelector('.card-badges');
    if (p.comingBack && b && !b.querySelector('.badge-out')) b.insertAdjacentHTML('beforeend', `<span class="badge badge-out">${esc(t('card.soon'))}</span>`);
  }
}

/** The price terms (research-4dec/CHRISTMAS_PRICE.md §2.2 rows 2 and 3) follow the live shop state, which carries the
 * Christmas price only while a fabric really sells at it: shown then on a page with prices (baked at the build, or added
 * here at the top of the page), with « orders are not open yet » only while real payment is not live; removed otherwise. */
export async function applyPriceTerms() {
  const s = (await liveState().catch(() => null)) || current();
  let el = document.querySelector<HTMLElement>('[data-price-terms]');
  if (!s?.xmas) { el?.remove(); return; }
  const main = document.getElementById('main');
  if (!el && main && main.querySelector('.price[data-eur]') && !['legal', 'real-privacy', 'about', 'help', 'cart', 'checkout'].includes(document.documentElement.dataset.page || '')) {
    const t = await loadT();
    main.insertAdjacentHTML('afterbegin', `<p class="price-terms wrap" data-price-terms>${esc(t('pt.note'))}</p>`);
    el = main.querySelector<HTMLElement>('[data-price-terms]');
  }
}
