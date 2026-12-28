// Storefront entry: small, loaded on every page. Heavier features load only when used.
import { meterFormat } from '../core/money.ts';
import { LS, lang, intl, cart, consent, catalog, productHref, track, toast, loadT, esc, adPixel } from './store.ts';
import { LANGS, browserLang } from '../core/i18n.ts';
import type { ProductPublic } from '../core/types.ts';
import { start as shopStart } from './shop-state.ts';

const qs = new URLSearchParams(location.search);
const real = document.documentElement.dataset.catalogue === 'real';

const $ = <T extends Element = HTMLElement>(s: string, r: ParentNode = document) => r.querySelector(s) as T | null;
const $$ = <T extends Element = HTMLElement>(s: string, r: ParentNode = document) => [...r.querySelectorAll(s)] as T[];
const page = document.documentElement.dataset.page || '';

// ---------- preferences ----------
document.addEventListener('click', e => {
  const a = (e.target as Element).closest('[data-setlang]');
  if (a) { const l = a.getAttribute('data-setlang'); LS.set('lang', l); document.cookie = `linore_lang=${l}; Path=/; Max-Age=31536000; SameSite=Lax${location.protocol === 'https:' ? '; Secure' : ''}`; }
});
function suggestLanguage() {
  const saved = LS.get<string>('lang', '');
  if (saved || LS.get('langbar', false)) return;
  // only a language the browser itself lists (the server already opened the country's language; French is its default,
  // never a wish of the browser)
  const best = browserLang(navigator.languages);
  if (!best || best === lang()) return;
  const alt = $<HTMLAnchorElement>(`[data-pick="lang"] a[data-setlang="${best}"]`);
  if (!alt) return;
  const bar = document.createElement('div');
  bar.className = 'suggest-lang';
  bar.innerHTML = `<div class="wrap"><span lang="${best}" dir="auto">${esc(LANGS[best].name)}?</span><a dir="auto" href="${alt.getAttribute('href')}" data-setlang="${best}" lang="${best}">${esc(LANGS[best].name)} →</a><button type="button" class="linklike" data-x>✕</button></div>`;
  bar.querySelector('[data-x]')!.addEventListener('click', () => { LS.set('langbar', true); bar.remove(); });
  document.body.append(bar); // a bar at the bottom of the screen: nothing moves when it appears (it shifted the page by 38 px)
}
// ---------- currency ----------
let rate = 0;
// `scope`: only the prices inside it (the home panel rewrites its own price at each turn, not the page's 100 others); a
// node is written only when its text changes, so a call that changes nothing costs no style or layout work.
async function applyCurrency(scope: ParentNode = document) {
  const cur = LS.get<'EUR' | 'USD'>('cur', 'EUR');
  const put = (el: HTMLElement, s: string) => { if (el.textContent !== s) el.textContent = s; };
  if (scope === document) $$('[data-cur-label]').forEach(e => put(e, cur === 'USD' ? 'USD $' : 'EUR €'));
  if (cur === 'USD' && !rate) { try { rate = (await (await fetch('/data/rates.json')).json()).USD; } catch { rate = 1.0957; } }
  const f = new Intl.NumberFormat(intl(), { style: 'currency', currency: cur });
  $$('.price[data-eur]', scope).forEach(el => {
    const eur = Number(el.dataset.eur);
    put(el, cur === 'USD' ? `≈ ${f.format(Math.round(eur * rate) / 100)}` : f.format(eur / 100));
  });
  if (document.documentElement.dataset.cur !== cur) document.documentElement.dataset.cur = cur;
}
export const refreshPrices = applyCurrency;
// ---------- header: pickers, mega menu, drawer ----------
function header() {
  $$('[data-pick]').forEach(p => {
    const b = $<HTMLButtonElement>('.pick-btn', p)!;
    b.addEventListener('click', () => { const open = !p.classList.contains('open'); $$('[data-pick]').forEach(x => { x.classList.remove('open'); $('.pick-btn', x)!.setAttribute('aria-expanded', 'false'); }); p.classList.toggle('open', open); b.setAttribute('aria-expanded', String(open)); });
  });
  document.addEventListener('click', e => { if (!(e.target as Element).closest('[data-pick]')) $$('[data-pick]').forEach(x => x.classList.remove('open')); });
  $$('[data-setcur]').forEach(b => b.addEventListener('click', () => { LS.set('cur', b.dataset.setcur); void applyCurrency(); b.closest('[data-pick]')?.classList.remove('open'); }));
  // the « Tissu » lists follow the fabrics published, renamed or withdrawn since this build, checked the first time a menu
  // opens (client/live-catalogue.ts overlayMenus, fix round 6): a visitor who never opens one asks nothing more
  let menusLive = false;
  // the in-season family first (release 10 Dec 2026): the owner's order of today (ShopState.lead) when it differs from the build's
  const leadMenus = () => { const lead = (window as unknown as { lnShop?: { lead?: string[] } }).lnShop?.lead || []; void import('../core/fabric-family.ts').then(({ leadFirst }) => { for (const ul of $$<HTMLElement>('ul.tissu-fams')) { const lis = [...ul.children] as HTMLElement[], next = leadFirst(lis, li => li.dataset.fam || '', lead); if (next.some((li, i) => li !== lis[i])) ul.append(...next); } }).catch(() => {}); };
  const liveMenus = () => { if (menusLive) return; menusLive = true; leadMenus(); void import('./live-catalogue.ts').then(m => m.overlayMenus()).catch(() => {}); };
  const mega = $('#mega-fabrics'), trig = $<HTMLAnchorElement>('.has-mega');
  if (mega && trig) {
    let timer = 0;
    const show = (on: boolean) => { if (on) liveMenus(); mega.hidden = !on; trig.setAttribute('aria-expanded', String(on)); };
    // the panel sits in the Tissus item, right after its link: the item's hover covers both, and Tab goes through the
    // panel before the rest of the bar
    const li = trig.parentElement!;
    li.addEventListener('mouseenter', () => { clearTimeout(timer); if (matchMedia('(min-width:960px)').matches) show(true); });
    li.addEventListener('mouseleave', () => { timer = window.setTimeout(() => show(false), 160); });
    trig.addEventListener('keydown', e => {
      if (e.key === 'ArrowDown' || e.key === ' ') { e.preventDefault(); show(true); $<HTMLAnchorElement>('a', mega)?.focus(); }
      else if (e.key === 'Escape' && !mega.hidden) { e.preventDefault(); show(false); }
    });
    mega.addEventListener('keydown', e => { if (e.key === 'Escape') { show(false); trig.focus(); } });
    document.addEventListener('focusin', e => { if (!mega.contains(e.target as Node) && e.target !== trig) show(false); });
  }
  const sb = $<HTMLButtonElement>('[data-search-toggle]'), hd = $('.site-header');
  if (sb && hd) sb.addEventListener('click', () => { const on = !hd.classList.contains('search-open'); hd.classList.toggle('search-open', on); sb.setAttribute('aria-expanded', String(on)); if (on) $<HTMLInputElement>('#q')?.focus(); });
  const drawer = $('#drawer'), btn = $<HTMLButtonElement>('.menu-btn');
  if (drawer && btn) {
    const set = (on: boolean) => { if (on) liveMenus(); drawer.hidden = !on; btn.setAttribute('aria-expanded', String(on)); document.body.style.overflow = on ? 'hidden' : ''; if (on) $<HTMLElement>('.drawer-close', drawer)?.focus(); else btn.focus(); };
    btn.addEventListener('click', () => set(true));
    $('.drawer-close', drawer)?.addEventListener('click', () => set(false));
    drawer.addEventListener('click', e => { if (e.target === drawer) set(false); });
    document.addEventListener('keydown', e => { if (e.key === 'Escape' && !drawer.hidden) set(false); });
  }
}
// ---------- counts ----------
function counts() {
  const c = cart.count();
  $$('[data-cart-count]').forEach(e => { e.textContent = String(c); e.hidden = !c; });
  void chip();
}
/** The header chip: total length and fabric amount of the basket. The sum is remembered with the basket it was made for. */
async function chip() {
  const els = $$('[data-cart-chip]');
  if (!els.length) return;
  const lines = cart.all(), sig = JSON.stringify(lines.map(x => [x.variantId, x.qty]));
  const hide = () => els.forEach(e => { e.hidden = true; e.parentElement?.classList.remove('has-chip'); });
  if (!lines.length) return hide();
  let sum = LS.get<{ sig: string; cm: number; minor: number } | null>('cartsum', null);
  if (!sum || sum.sig !== sig) {
    try {
      const cat = await catalog() as { products: ProductPublic[] };
      let cm = 0, minor = 0;
      for (const x of lines) {
        const p = cat.products.find(q => q.id === x.productId), v = p?.variants.find(q => q.id === x.variantId);
        if (!p || !v) continue;
        const unit = v.priceMinor ?? p.priceMinor;
        if (p.unit === 'm') { cm += x.qty; minor += Math.round(unit * x.qty / 100); } else minor += unit * x.qty;
      }
      sum = { sig, cm, minor }; LS.set('cartsum', sum);
    } catch { return hide(); }
  }
  if (JSON.stringify(cart.all().map(x => [x.variantId, x.qty])) !== sig) return;
  const len = sum.cm ? `${meterFormat(intl()).format(sum.cm / 100)} · ` : '';
  els.forEach(e => { e.innerHTML = `<bdi class="num">${esc(len)}<span class="price" data-eur="${sum!.minor}">${esc(new Intl.NumberFormat(intl(), { style: 'currency', currency: 'EUR' }).format(sum!.minor / 100))}</span></bdi>`; e.hidden = false; e.parentElement?.classList.add('has-chip'); });
  void applyCurrency();
}
document.addEventListener('linore:cart', counts);
// ---------- search suggestions ----------
function suggest() {
  const input = $<HTMLInputElement>('#q'), box = $('#suggest');
  if (!input || !box) return;
  const params = new URLSearchParams(location.search);
  if (page === 'search' && params.get('q')) input.value = params.get('q')!;
  let timer = 0, items: HTMLAnchorElement[] = [], sel = -1;
  const close = () => { box.hidden = true; input.setAttribute('aria-expanded', 'false'); sel = -1; };
  input.addEventListener('input', () => {
    clearTimeout(timer);
    timer = window.setTimeout(async () => {
      const q = input.value.trim();
      if (q.length < 2) { close(); return; }
      const [{ suggest: sg }, cat, t] = await Promise.all([import('../core/search.js' as string), catalog(), loadT()]);
      const r = sg(cat.products, q, lang(), 5);
      const recent = LS.get<string[]>('recent', []);
      const { coverThumb } = await import('../views/media.ts');
      box.innerHTML = `${r.products.length ? `<p class="sg-h">${esc(t('search.products'))}</p>` : ''}${r.products.map((p: ProductPublic) =>
        `<a role="option" href="${productHref(cat, p.id)}"><img src="${coverThumb(p)}" alt="" width="44" height="44"><span>${esc(p.name[lang()] || p.name.fr)}<br><small>${new Intl.NumberFormat(intl(), { style: 'currency', currency: 'EUR' }).format(p.priceMinor / 100)}${p.unit === 'm' ? esc(t('card.perm')) : ''}</small></span></a>`).join('')}` +
        `${r.concepts.length ? `<p class="sg-h">${esc(t('search.ideas'))}</p>` : ''}${r.concepts.map((c: { id: string; kind: string }) => `<a role="option" href="/${lang()}/${document.querySelector('form.search')!.getAttribute('action')!.split('/')[2]}/?q=${encodeURIComponent(c.id)}">${esc(t(c.kind === 'material' ? `mat.${c.id}` : c.kind === 'colour' ? `col.${c.id}` : c.kind === 'pattern' ? `pat.${c.id}` : c.kind === 'use' ? `use.${c.id}` : c.kind === 'season' ? `season.${c.id}` : `prop.${c.id}`))}</a>`).join('')}` +
        `${!r.products.length && recent.length ? `<p class="sg-h">${esc(t('search.recent'))}</p>${recent.slice(0, 4).map(x => `<a role="option" href="${input.form!.action}?q=${encodeURIComponent(x)}">${esc(x)}</a>`).join('')}` : ''}`;
      items = $$<HTMLAnchorElement>('a', box); sel = -1;
      box.hidden = !items.length; input.setAttribute('aria-expanded', String(!!items.length));
    }, 120);
  });
  input.addEventListener('keydown', e => {
    if (box.hidden) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); sel = (sel + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length; items.forEach((a, i) => a.setAttribute('aria-selected', String(i === sel))); }
    else if (e.key === 'Enter' && sel >= 0) { e.preventDefault(); items[sel].click(); }
    else if (e.key === 'Escape') close();
  });
  input.form!.addEventListener('submit', () => { const q = input.value.trim(); if (q) { LS.set('recent', [q, ...LS.get<string[]>('recent', []).filter(x => x !== q)].slice(0, 8)); track('search', { query: q }, q); } });
  document.addEventListener('click', e => { if (!(e.target as Element).closest('form.search')) close(); });
}
// ---------- cards with two pictures (the model, then the real photo): on phones the dots follow the swipe ----------
document.addEventListener('scroll', e => {
  const el = e.target as HTMLElement;
  if (el instanceof HTMLElement && el.classList.contains('cm-track')) el.parentElement?.classList.toggle('at2', Math.abs(el.scrollLeft) > el.clientWidth / 2);
}, { capture: true, passive: true });
// ---------- consent ----------
async function consentBanner(force = false) {
  if ((consent.asked() && !force) || $('.consent')) return;
  const t = await loadT(), c = consent.get();
  const el = document.createElement('section');
  el.className = 'consent'; el.setAttribute('role', 'region'); el.setAttribute('aria-label', t('cc.title'));
  el.innerHTML = `<p>${esc(t('at.cc'))} <button type="button" class="linklike" data-c-more aria-expanded="false">${esc(t('cc.custom'))}</button></p><div class="row"><button type="button" class="btn btn-ghost" data-c="reject">${esc(t('cc.reject'))}</button><button type="button" class="btn btn-ghost" data-c="accept">${esc(t('cc.accept'))}</button></div>
<div class="cc-more" hidden><p>${esc(t('cc.text'))}</p><label class="check"><input type="checkbox" data-k="analytics"${c.analytics ? ' checked' : ''}> <span>${esc(t('cc.analytics'))}</span></label><label class="check"><input type="checkbox" data-k="marketing"${c.marketing ? ' checked' : ''}> <span>${esc(t('cc.marketing'))}</span></label><button type="button" class="btn btn-ghost" data-c="save">${esc(t('cc.save'))}</button></div>`;
  el.addEventListener('click', e => {
    const more = (e.target as HTMLElement).closest<HTMLElement>('[data-c-more]');
    if (more) { const box = $('.cc-more', el)!; box.hidden = !box.hidden; more.setAttribute('aria-expanded', String(!box.hidden)); return; }
    const k = (e.target as HTMLElement).dataset.c;
    if (!k) return;
    // « Reject all » is as easy as « Accept all »: one tap, beside it; « Save » keeps exactly the boxes ticked
    const pick = (n: string) => k === 'accept' ? true : k === 'reject' ? false : $<HTMLInputElement>(`[data-k=${n}]`, el)!.checked;
    const a = pick('analytics'), m = pick('marketing'), had = consent.get().marketing;
    consent.set({ v: 1, analytics: a, marketing: m, at: new Date().toISOString() });
    el.remove(); document.body.classList.remove('cc-open'); document.dispatchEvent(new Event('linore:consent'));
    if (a) recordVisit();
    // the advertising category: the Meta Pixel starts now (client/meta-pixel.ts), or stops here and on every later page
    if (m) adPixel(p => p.start());
    else if (had) void import('./meta-pixel.ts').then(p => p.withdraw()).catch(() => {});
  });
  // first in the page, so it is first in the tab order; it sits where the bottom bar is until answered
  document.body.prepend(el); document.body.classList.add('cc-open');
  if (force) { $('.cc-more', el)!.hidden = false; $<HTMLElement>('[data-c-more]', el)!.setAttribute('aria-expanded', 'true'); $<HTMLElement>('[data-c-more]', el)!.focus(); }
}
document.addEventListener('click', e => { if ((e.target as Element).closest('[data-open-consent]')) consentBanner(true); });
// ---------- newsletter ----------
function newsletter() {
  $$<HTMLFormElement>('[data-newsletter]').forEach(f => f.addEventListener('submit', async e => {
    e.preventDefault();
    const t = await loadT(), email = $<HTMLInputElement>('input[type=email]', f)!.value;
    const list = LS.get<unknown[]>('newsletter', []);
    list.push({ email, at: new Date().toISOString(), wording: t('news.consent'), lang: lang(), source: 'home_form' });
    LS.set('newsletter', list);
    $('.form-msg', f)!.textContent = t('news.ok');
    f.reset();
  }));
}
// ---------- start ----------
// package A's forms (contract C4) bind the newsletter and contact forms when the build has them (body[data-forms])
const formsOn = document.body.hasAttribute('data-forms');
header(); counts(); if (!real) { suggest(); if (!formsOn) newsletter(); suggestLanguage(); applyCurrency(); consentBanner(); }
if (!real && formsOn) {
  // the team's replies to a visitor who chatted in the last 30 days come back with them (docs/CONTRACT_CHAT.md)
  let chatted = false; try { const k = JSON.parse(localStorage.getItem('linore.chat.keep') || '{}') as { at?: number }; chatted = Date.now() - (k.at || 0) < 30 * 864e5; } catch { /* none */ }
  if (chatted || $('[data-newsletter],[data-contact]')) void import('./forms.js' as string).then((m: { bindShopForms(): void }) => m.bindShopForms()).catch(() => {});
}
// the owner's switches, live (samples on or off, stars, model panel, season): read once per page, kept a minute
if (!real) void shopStart();
// the home model panel (a model wearing each fabric, turning every few seconds) and "Our favourites" under it
const panel = $('[data-model-panel]');
if (panel) {
  const go = () => void import('./model-panel.ts').then(m => { m.init(panel); const fav = $('[data-favs]'); if (fav) m.favourites(fav, panel); });
  if ('requestIdleCallback' in window) requestIdleCallback(go, { timeout: 1200 }); else setTimeout(go, 300);
}
// motion: the season line of the fact strip, 3D fabric on the home page, tilting cards
import('./motion.ts').then(m => { m.ticker(); m.tilt(); m.nearCards(); const h = $('[data-drape-hero]'); if (h) { const go3d = () => void m.hero(h); if ('requestIdleCallback' in window) requestIdleCallback(go3d, { timeout: 1500 }); else setTimeout(go3d, 300); } });
// the fact strip below 1440 px: one fact at a time, every 6 s (no pause button: the owner's order of 4 Dec 2026); it
// holds still while it has the keyboard focus or the pointer, and the visitor's reduced-motion setting keeps the first fact
function factStrip() {
  const root = $('[data-facts]');
  if (!root || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const narrow = matchMedia('(max-width: 1439px)');
  let i = 0, iv = 0;
  const items = () => $$('.at-fact', root).filter(e => !e.hidden && getComputedStyle(e).display !== 'none');
  const show = (n: number) => { const xs = items(); if (!xs.length) return; i = ((n % xs.length) + xs.length) % xs.length; $$('.at-fact', root).forEach(e => e.classList.toggle('on', e === xs[i])); };
  const run = () => { clearInterval(iv); if (narrow.matches) iv = window.setInterval(() => { if (!document.hidden && !root.matches(':focus-within,:hover')) show(i + 1); }, 6000); };
  narrow.addEventListener('change', run); run();
}
factStrip();
// the season's sale card and square corner timer (honest rules in client/season-card.ts), then its falling particles
if (!real) void import('./season-card.ts').then(m => m.initSeason()).catch(() => {});
if (!real) void import('./season-fx.ts').then(m => m.initParticles()).catch(() => {});
// the season chip and the advisor's button step aside from the model panel's and the buy block's controls (fix round 1)
void import('./keep-clear.ts').then(m => m.keepClear()).catch(() => {});
// offers: the sample ones in the demo; on the real shop only when the owner has a sale running (live shop state)
if (!real) void import('./offers.ts').then(m => { void m.applyOffers(); void m.applyAvailability(); void m.applyPriceTerms(); }).catch(() => {});
// the Déstockage too (core/clearance.ts), and a card baked in it gives its normal price back once the fabric leaves it
else void import('./shop-state.ts').then(m => m.liveState()).then(s => s?.sales?.length || s?.clearance?.length || document.querySelector('.card[data-dst]') ? import('./offers.ts').then(m => m.applyOffers()) : undefined).catch(() => {});
// a sale the server started after the build (the planned sale starts by itself): the Blog's buy boxes and the structured data
void import('./sale-now.ts').then(m => m.applyPageSales()).catch(() => {});
// a real fabric sold out or withdrawn since the build: every other card of it says so or leaves (the list of fabrics does it itself)
if ($('.card[data-real]')) void import('./live-catalogue.ts').then(m => m.overlayCards()).catch(() => {});
// a consented page view also reaches the shop's own server (track() → beacon.ts: cities, live panel, journeys)
function recordVisit() { track('page_view', {}, document.title); }
if (!real && consent.get().analytics) recordVisit();
// the Meta Pixel's page view, only after the advertising category was accepted (store.ts adPixel: the live shop's pages only)
if (!real) adPixel(p => p.start());
document.addEventListener('click', e => { if ((e.target as Element).closest('[data-concierge]')) void import('./concierge-ui.js' as string).then(m => m.open()); });
const release = $('[data-design-release]');
if (release) void import('./design-store.ts').then(m => m.showPublishedDesigns(release, true));
const filterPanel = $('[data-filters]');
if (filterPanel) {
  void import('./listing.js' as string).then(m => m.init());
}
if (page === 'product' || page === 'product-notion') import('./pdp.js' as string).then(m => m.init());
// the postage ladder of the home page (contract C2): a table once the delivery prices are confirmed, else the sentence stays
const ladderBox = $('[data-ladder]');
if (ladderBox) void import('./delivery-shop.ts').then(m => m.initLadder(ladderBox)).catch(() => {});
// the shop's own steps (contract C5): one listener for the whole page, loaded once the page is idle
(window.requestIdleCallback || ((f: () => void) => setTimeout(f, 600)))(() => { void import('./measure.ts').then(m => m.init()).catch(() => {}); });
// client reviews under every fabric (published by the owner; a new one waits for the owner's check)
if (page === 'product' || page === 'product-notion' || page === 'product-app') void import('./reviews.ts').then(m => m.mount()).catch(() => {});
// every published review, and the form to write one about any fabric or about the shop
if (page === 'reviews') void import('./reviews.ts').then(m => m.mountAll()).catch(() => {});
if (['cart', 'checkout', 'account', 'search'].includes(page)) import('./pages.js' as string).then(m => m.init(page));
if (page === 'product-app') import('./pages.js' as string).then(m => m.init('product'));
if (page === 'studio') import('./studio.js' as string).then(m => m.init());
const finder = $<HTMLFormElement>('[data-finder]');
finder?.addEventListener('submit', () => { $$<HTMLInputElement>('input', finder).forEach(i => { if (i.checked && !i.value) i.disabled = true; }); });
