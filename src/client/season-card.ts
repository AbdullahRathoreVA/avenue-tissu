// The season's sale card and its square corner timer (owner, 4 Dec 2026 ~11:55 and ~12:10 PKT: « a proper sale card that
// comes when the website loads, in our website's theme; in the corner a square timer: so many days, hours and seconds »).
// Honest by rule (research-4dec OFFERS_AND_LAW.md §3-5, core/countdown.ts):
// - the card and the timer count only to a real end: a running sale's last day, else (only with real payment and the legal
//   check's yes) the Christmas price's end or the last order day, else the season's own day at 00:00 Paris; a season
//   without such a day (Ramadan, the Eids) gets the card without a countdown and no timer;
// - the card never shows a price; a sale's card names the sale, its percentage and its last day (the products show their
//   crossed-out price as the pricing system computes it);
// - the card opens by itself only on the home page (every language) and only once per visit (Owner via Abdullah, 18 Dec
//   2026: « the popup only on the home page, once, when someone comes to the home page, nowhere else; on the fabrics and
//   the Blog only the Christmas timer in the corner »; it replaces the 4 Dec 2026 order « every load of the home page and
//   the fabric lists »): about 1.7 s after the load, on phones and desktops alike, as a real dialog over a soft backdrop.
//   The visit remembers it in sessionStorage (CARD_SEEN_KEY « ln.evcard », written only once the card really opened on
//   the home page), so a reload or a return to the home page shows no card while a new visit shows it again; a home page
//   that comes back from the browser's back/forward cache with its wait still pending reads that memory again first.
//   Never for a visitor from a search engine, never on the basket, checkout or account, never over the cookie banner (it
//   waits until it is answered), the advisor or another dialog; ✕, « Plus tard », Escape and the backdrop close it, and so
//   does leaving the page (a Back never finds it open again); the cookie linore_noev=1 turns card and timer off;
// - every other page (fabric lists, fabric pages, Blog, guides, Studio…) never opens it by itself: only the square corner
//   timer shows there, as before (where it has room: client/keep-clear.ts, and none on a phone's fabric page);
// - the timer's ✕ hides it for the visit; a tap on the timer is the visitor's own choice and always leads to the card: at
//   once where the page carries it (the home page and the fabric lists), else on the season's fabric list (a sale with no
//   season: the fabric list), which opens it for them on arrival (CARD_TAP_KEY « ln.evtap », good for 15 s after the tap and
//   forgotten by a page that comes back from the back/forward cache). Only on the home page does it count as the visit's
//   one showing (a tap while the card still waits, or by a visitor from a search engine).
import { current, currentEvent, liveState } from './shop-state.ts';
import { countdownTarget, cdParts, cardMayOpen, clockOf, unitWord, unitShort, tapNote, tapAsked, CARD_SEEN_KEY, CARD_TAP_KEY, type CdSale } from '../core/countdown.ts';
import type { Lang } from '../core/types.ts';

const html = document.documentElement, page = html.dataset.page || '', lang = html.lang || 'fr';
const store = (k: string, v?: string) => { try { if (v === undefined) return sessionStorage.getItem(k); sessionStorage.setItem(k, v); } catch { /* private mode */ } return null; };
const fmt = (d: string) => new Intl.DateTimeFormat(lang, { day: 'numeric', month: 'long', timeZone: 'UTC' }).format(new Date(`${d}T00:00:00Z`));
const fill = (s: string, v: Record<string, string | number>) => s.replace(/\{(\w+)\}/g, (_m, k: string) => String(v[k] ?? ''));
const two = (n: number) => String(n).padStart(2, '0');
/** About 1.7 s after load (owner: « 1.5 to 2 s »). */
export const CARD_DELAY_MS = 1700;
const reduce = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
export const clock = () => clockOf(location.search, Date.now());

export async function initSeason() {
  // a tap on the corner timer of a page without the card asked for it on the page it led to (the season's fabric list): read
  // by the very next page and forgotten there, so it never opens a later one, and good only within 15 s of the tap
  const tap = store(CARD_TAP_KEY), asked = tapAsked(tap, location.pathname, Date.now());
  if (tap) store(CARD_TAP_KEY, '');
  // a Back before that list loaded brings this page out of the browser's back/forward cache, where nothing above runs again:
  // the note is forgotten here, so the list opened later in the visit never opens the card by itself
  window.addEventListener('pageshow', e => { if (e.persisted) store(CARD_TAP_KEY, ''); });
  const ev = currentEvent();
  const noev = /(?:^|;\s*)linore_noev=1/.test(document.cookie);
  if (noev || ['cart', 'checkout', 'account'].includes(page)) return;
  const facts = document.querySelector<HTMLElement>('[data-facts]');
  let s: Record<string, string> & { u?: string[] } | null = null;
  try { s = JSON.parse(facts?.dataset.chip || 'null'); } catch { /* none */ }
  if (!s) return;
  const live = await liveState().catch(() => null), t0 = clock(), offset = t0.now - Date.now();
  const sale: CdSale | undefined = (live?.sales || []).find(x => x.from <= t0.day && t0.day <= x.to);
  if (!ev && !sale) return;
  const line = ev ? document.querySelector<HTMLAnchorElement>(`.at-fact-ev[data-ev="${ev}"]`) : null;
  const name = sale ? sale.name : line?.dataset.name || '';
  // the shop state carries the Christmas price only while a fabric really sells at it (CHRISTMAS_PRICE.md): then no countdown
  // to Christmas Day; the card keeps the Christmas look without a price, a date or a number
  const xmasLive = !!(live || current())?.xmas;
  const target = countdownTarget({ now: t0.now, day: t0.day, sales: sale ? [sale] : [], paymentLive: !!live?.pay, orderBy: live?.orderBy, seasonDay: line?.dataset.day, xmasLive });
  const card = document.querySelector<HTMLDialogElement>(sale ? 'dialog.ev-card[data-ev="sale"]' : `dialog.ev-card[data-ev="${ev}"]`);
  if (card && sale) fillSale(card, sale);
  const label = !target ? '' : target.kind === 'season' ? fill(s.cd, { name }) : s.end;
  // one second hand for the card and the timer, resting while the tab is hidden
  const ticks: ((now: number) => void)[] = [];
  const tick = () => { if (!document.hidden) { const n = Date.now() + offset; for (const f of ticks) f(n); } };
  const draw = (root: Element) => (now: number) => {
    const p = cdParts(target!.end, now);
    // each unit as the language writes it after its number (« in 20 Tagen », « 20 يومًا »); the strip's short units on phones
    const short = (root as HTMLElement).classList?.contains('in-strip') && matchMedia('(max-width: 719px)').matches;
    (['d', 'h', 'm', 's'] as const).forEach((k, i) => {
      const b = root.querySelector(`[data-cd-${k}]`), u = b?.nextElementSibling, fb = (s!.u || [])[i] || k;
      if (b) b.textContent = two(p[k]);
      if (u) u.textContent = (short ? unitShort : unitWord)(lang, k, p[k], fb);
    });
    if (now >= target!.end) root.closest('.ev-timer')?.remove();
  };
  if (target) window.setInterval(tick, 1000);

  // the card
  let openedHere = false, left = false;
  const open = () => {
    if (!card || card.open) return;
    openedHere = true;
    card.querySelectorAll<HTMLImageElement>('img[data-src]').forEach(i => { i.src = i.dataset.src!; i.removeAttribute('data-src'); });
    // the home page's card is the visit's one once it really opened there, by itself or by the visitor's tap (a throw in
    // showModal leaves it for the next home page); a tap anywhere else never uses it up
    card.showModal ? card.showModal() : card.setAttribute('open', '');
    if (page === 'home') store(CARD_SEEN_KEY, '1');
    card.querySelector<HTMLElement>('.evc-go')?.focus({ preventScroll: true });
  };
  if (card) {
    const cd = card.querySelector<HTMLElement>('[data-cd]');
    if (cd && target) { cd.hidden = false; cd.querySelector('[data-cd-label]')!.textContent = label; const f = draw(cd); ticks.push(f); f(t0.now); }
    const close = () => { card.classList.add('closing'); window.setTimeout(() => { card.classList.remove('closing'); card.close(); }, reduce() ? 0 : 180); };
    card.querySelectorAll('.evc-x, .evc-later').forEach(b => b.addEventListener('click', close));
    card.addEventListener('cancel', e => { e.preventDefault(); close(); });
    // the backdrop: a click on the dialog itself, outside its face
    card.addEventListener('click', e => { if (e.target === card || (e.target as Element).classList?.contains('evc-stage')) close(); });
    tiltOf(card);
    // leaving the page with the card open (its button, a print) closes it, so a Back that brings the page out of the
    // browser's back/forward cache shows the page, never the card a second time; a card the visitor asked for that had not
    // opened yet is forgotten with the page
    window.addEventListener('pagehide', () => { left = true; if (card.open) card.close(); });
  }
  // a page without the card (views/site.ts bakes it only into the home page and the fabric lists): the tap on the timer leads
  // to the season's fabric list (a sale with no season: the fabric list), which opens the card on arrival
  const toCard = async () => {
    const href = line?.href || (sale ? (await import('../config/routes.ts')).path(lang as Lang, 'fabrics') : '');
    if (!href) return;
    store(CARD_TAP_KEY, tapNote(new URL(href, location.href).pathname, Date.now()));
    location.href = href;
  };

  // the square corner timer
  if (target && store('ln.evchip') !== '0') {
    const tm = document.createElement('div');
    tm.className = 'ev-timer'; tm.setAttribute('role', 'region'); tm.setAttribute('aria-label', fill(s.tm, { name }));
    const go = document.createElement('button'), x = document.createElement('button');
    go.type = x.type = 'button'; go.className = 'evt-go'; x.className = 'evt-x';
    const ic = line?.querySelector('svg')?.cloneNode(true);
    const head = document.createElement('span'); head.className = 'evt-h';
    if (ic) head.append(ic);
    head.append(document.createTextNode(name));
    const grid = document.createElement('span'); grid.className = 'evt-g';
    grid.innerHTML = (['d', 'h', 'm', 's'] as const).map((k, i) => `<span><b data-cd-${k}>00</b><small>${(s!.u || [])[i] || k}</small></span>`).join('');
    go.append(head, grid);
    x.textContent = '✕'; x.setAttribute('aria-label', s.x);
    go.addEventListener('click', () => { if (card) open(); else toCard().catch(() => {}); });
    x.addEventListener('click', () => { store('ln.evchip', '0'); tm.remove(); document.body.classList.remove('has-timer'); });
    tm.append(go, x); document.body.append(tm); document.body.classList.add('has-timer');
    dockTimer(tm); stripOnRead(tm);
    const f = draw(tm); ticks.push(f); f(t0.now);
  }

  // the card by itself: only on the home page and once per visit (Owner via Abdullah, 18 Dec 2026), once nothing else is
  // open; every other page keeps only the corner timer, unless the tap on the timer of the page before asked for it here
  if (!card || !(asked || cardMayOpen({ page, referrer: document.referrer, noev, seen: store(CARD_SEEN_KEY) === '1' }))) return;
  const shown = (el: Element | null) => !!el && (el as HTMLElement).getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden';
  const free = () => !shown(document.querySelector('.consent')) && !html.classList.contains('cg-open') && !document.querySelector('dialog[open]');
  const until = Date.now() + 120_000;
  const attempt = () => {
    // never a second card: open on this page already (the visitor's tap while it waited), the home page's card seen
    // meanwhile (by another home page of the visit while this one slept in the back/forward cache), or the page left
    // before the card the visitor asked for could open
    if (openedHere || (asked ? left : store(CARD_SEEN_KEY) === '1')) return;
    if (free()) { open(); return; }
    // the cookie banner, the advisor or another dialog: wait until it is answered or closed (two minutes at most)
    if (Date.now() < until) window.setTimeout(attempt, 600);
  };
  window.setTimeout(attempt, CARD_DELAY_MS);
}

/** On a phone's home page the first screen is the model panel from edge to edge, so the bottom-left corner would meet its
 * button, dots and arrows (fix round 1 hid the timer there). While the panel is on screen the timer sits in the panel's
 * top-left corner, over the arch's empty corner and the neighbour's slice, clear of the picture's « Le tissu » badge;
 * once the panel scrolls away it goes back to the screen's corner. Wide screens keep the corner. */
export function dockTimer(tm: HTMLElement, doc: Document = document) {
  const mp = doc.querySelector<HTMLElement>('.at-hero .mp');
  if (!mp || !('IntersectionObserver' in window)) return;
  const phone = matchMedia('(max-width: 719px)');
  let seen = false;
  const place = () => {
    const dock = phone.matches && seen;
    if (dock && tm.parentElement !== mp) { mp.prepend(tm); tm.classList.add('in-panel'); }
    else if (!dock && tm.parentElement === mp) { doc.body.append(tm); tm.classList.remove('in-panel'); }
  };
  new IntersectionObserver(([e]) => { seen = e.isIntersecting && e.intersectionRatio > .4; place(); }, { threshold: [0, .4, .6] }).observe(mp);
  phone.addEventListener?.('change', place);
}

/** On a Blog article the corner timer sat over the lines and the buttons being read, as a square and then as a slim chip
 * (re-tests 3 and 4, 4 Dec 2026: the box's garment chips, « Voir la fiche du tissu », section links, at 390, 720 and 1366
 * px). There it lives in the sticky burgundy strip at the top instead (« 🎄 20 j 05 h », minutes and seconds too on wide
 * screens), so it never covers the article: still a tap to the card and ✕ to hide it. Other pages keep the square. */
export function stripOnRead(tm: HTMLElement, doc: Document = document) {
  if (!doc.documentElement.matches('[data-page=article]')) return;
  const strip = doc.querySelector<HTMLElement>('[data-facts]');
  if (!strip) return;
  tm.classList.add('in-strip');
  strip.append(tm);
  doc.body.classList.remove('has-timer');
}

/** A sale's card: its name, percentage and last day, and up to three of its fabrics with their real product pictures. */
async function fillSale(card: HTMLElement, sale: CdSale & { pct?: number; ids?: string[]; id?: string }) {
  let o: { t: string; p?: string; b: string } = { t: '{name}', b: '' };
  try { o = JSON.parse(card.dataset.sale || '{}'); } catch { /* none */ }
  // a name that is only the percentage (the planned sale's default « −20 % », the same in every language) gets the page's own
  // word for a promotion instead of repeating the figure (owner, 4 Dec 2026: point 4 of the January sale)
  const bare = /^[−-]\s?\d+\s?[%٪]$/.test(sale.name.trim()) && o.p;
  card.querySelector('[data-evc-title]')!.textContent = fill(bare ? o.p! : o.t, { name: sale.name, p: sale.pct ?? '' });
  card.querySelector('[data-evc-body]')!.textContent = fill(o.b, { d: fmt(sale.to) });
  const go = card.querySelector<HTMLAnchorElement>('.evc-go');
  if (go && sale.id) go.href = `${go.getAttribute('href')}?offre=${encodeURIComponent(`sale-${sale.id}`)}`;
  const ul = card.querySelector('[data-sale-prints]');
  if (!ul || !sale.ids?.length) return;
  try {
    const { catalog, productHref } = await import('./store.ts');
    const cat = await catalog();
    const items = sale.ids.map(id => cat.products.find(p => p.id === id)).filter(p => !!p).slice(0, 3);
    ul.innerHTML = items.map((p, i) => {
      const v = p!.variants.find(x => x.isDefault) || p!.variants[0], ph = (v.media || []).find(m => m.kind === 'photo'), im = ph?.thumb || ph;
      const nm = (p!.name as Record<string, string>)[lang] || (p!.name as Record<string, string>).fr;
      return im ? `<li class="evc-p${i + 1}"><a href="${productHref(cat, p!.id)}"><img data-src="${im.src}" alt="" width="${im.w}" height="${im.h}"><span></span></a></li>` : '';
    }).join('');
    ul.querySelectorAll('span').forEach((sp, i) => { const p = items[i]!; sp.textContent = (p.name as Record<string, string>)[lang] || (p.name as Record<string, string>).fr; });
  } catch { /* the card stands without its pictures */ }
}

/** The card's 3D: it rests with a gentle tilt that follows the pointer on a desktop; phones get a slow idle sway (CSS);
 * nothing moves for reduced motion. Compositor only (a transform on one layer). */
function tiltOf(card: HTMLElement) {
  if (reduce() || !matchMedia('(hover: hover) and (pointer: fine)').matches) return;
  const el = card.querySelector<HTMLElement>('.evc-tilt');
  if (!el) return;
  let raf = 0, x = 0, y = 0;
  card.addEventListener('pointermove', e => {
    const r = el.getBoundingClientRect();
    x = Math.max(-1, Math.min(1, (e.clientX - r.left) / r.width * 2 - 1)); y = Math.max(-1, Math.min(1, (e.clientY - r.top) / r.height * 2 - 1));
    if (!raf) raf = requestAnimationFrame(() => { raf = 0; el.style.transform = `rotateY(${(x * 7).toFixed(2)}deg) rotateX(${(-y * 5).toFixed(2)}deg)`; });
  });
  card.addEventListener('pointerleave', () => { el.style.transform = ''; });
}
