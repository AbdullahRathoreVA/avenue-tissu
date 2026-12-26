// The owner's shop switches in the browser (core/shop-settings.ts). The first script of every page (views/site.ts
// stateScript) has already applied, before the first paint, the state this browser last read when it is newer than the
// one baked into the page. This module reads the live state (GET /api/shop-state, at most once a minute: browser storage
// first, then the Worker), keeps it for the next page and applies what changed at once where nothing visible moves:
// samples switched off disappear (the owner asked for that at once), the season's banner line and theme follow; star
// and panel changes reorder only what is off screen, the rest waits for the next page (no layout shift).
// Without the Worker (a static preview, offline, a slow answer) the page keeps the baked state.
import { SEASONS, parseShopState, sameShop, seasonEvent, type Season, type ShopState } from '../core/shop-settings.ts';
import { OFFER_SEASONS } from '../config/events.ts';
import { clearanceShownFor } from '../core/clearance.ts';

const KEY = 'linore.shop', TTL = 60_000, html = document.documentElement;
const win = window as unknown as { lnShop?: ShopState };
/** The visitor's own day (a ?day= preview link wins), as the seasonal card counts it. */
export const localDay = () => {
  const q = new URLSearchParams(location.search).get('day'), t = new Date();
  return q && /^\d{4}-\d{2}-\d{2}$/.test(q) ? q : `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`;
};
/** The state this page shows now (applied before the first paint, then by start()); null outside the shop pages. */
export const current = (): ShopState | null => win.lnShop || null;
/** The seasonal moment this page shows: a ?event= preview link, else the owner's season (html data-season) by the date. */
// the season the first-paint script chose (html class ev-<id>: the owner's choice, the calendar by priority, his dates and
// switches as baked in the page); a page without it falls back to the calendar. A preview of Black Friday or the sales that
// the script refused (no real reduction in the page, views/site.ts POSTER_JS) shows no season at all.
export const currentEvent = () => {
  const f = new URLSearchParams(location.search).get('event'), on = (html.className.match(/(?:^|\s)ev-([a-z]+)/) || [])[1];
  if (f) return on === f || !(OFFER_SEASONS as readonly string[]).includes(f) ? f : '';
  return on || seasonEvent((SEASONS as readonly string[]).includes(html.dataset.season || '') ? html.dataset.season as Season : 'auto', localDay());
};

function remembered(): { at: number; s: ShopState } | null {
  try { const k = JSON.parse(localStorage.getItem(KEY) || 'null'), s = parseShopState(k?.s); return s && typeof k.at === 'number' ? { at: k.at, s } : null; } catch { return null; }
}
let liveP: Promise<ShopState | null> | null = null;
/** The basket and the checkout read the state afresh, never this browser's copy of the last minute nor an HTTP cache: a
 * colour marked « Épuisé » a moment ago is flagged there at once (fixer round 3, 11 Dec 2026: up to a minute late). */
const fresh = () => html.dataset.page === 'cart' || html.dataset.page === 'checkout';
/** The live state: remembered when read less than a minute ago (other pages), else from the Worker; null when it cannot be
 * reached. */
export function liveState(): Promise<ShopState | null> {
  return liveP ||= (async () => {
    const k = remembered();
    if (!fresh() && k && Date.now() - k.at >= 0 && Date.now() - k.at < TTL) return k.s;
    try {
      const r = await fetch('/api/shop-state', { signal: AbortSignal.timeout(3000), ...(fresh() ? { cache: 'no-store' as RequestCache } : {}) });
      const s = r.ok && /json/.test(r.headers.get('content-type') || '') ? parseShopState(await r.json()) : null;
      if (s) try { localStorage.setItem(KEY, JSON.stringify({ at: Date.now(), s })); } catch { /* storage full or blocked */ }
      return s;
    } catch { return null; }
  })();
}

type Listener = (s: ShopState, prev: ShopState) => void;
const listeners: Listener[] = [];
/** Called when the live state differs from the one the page shows (the listing, the home panel and favourites). */
export const onShop = (fn: Listener) => { listeners.push(fn); };

/** A sample's page once the samples are off: its notice shows (CSS), search engines are told to drop it, the basket closes. */
function samplePage(off: boolean) {
  if (!document.querySelector('[data-sample-off]')) return;
  let meta = document.querySelector<HTMLMetaElement>('meta[name=robots]');
  if (off) {
    if (!meta) { meta = document.createElement('meta'); meta.name = 'robots'; document.head.append(meta); }
    if (meta.dataset.was === undefined) meta.dataset.was = meta.content;
    meta.content = 'noindex, nofollow';
  } else if (meta?.dataset.was !== undefined) { meta.content = meta.dataset.was; delete meta.dataset.was; }
  const form = document.querySelector<HTMLFormElement>('.buy [data-buy]');
  if (!form || !document.querySelector('.buy [data-sample-off]')) return;
  if (off) form.dataset.blocked = form.dataset.sampleOff = '1';
  else if (form.dataset.sampleOff) { delete form.dataset.blocked; delete form.dataset.sampleOff; }
  document.querySelectorAll<HTMLButtonElement>('.buy [data-add], [data-buybar-add]').forEach(b => { b.disabled = off; });
  // back on: the product page decides again (length, stock) as it does after every change
  if (!off) form.querySelector('#qty')?.dispatchEvent(new Event('input', { bubbles: true }));
}
/** A season changed while the page is open: the season line of the fact strip, the card of the home page and the theme
 * touches follow. Nothing opens over the page. */
function season(prev: ShopState, s: ShopState) {
  if (new URLSearchParams(location.search).has('event')) return;
  const day = localDay(), a = seasonEvent(prev.season, day), b = seasonEvent(s.season, day);
  if (a === b) return;
  if (a) html.classList.remove(`ev-${a}`);
  if (b) html.classList.add(`ev-${b}`);
  document.querySelectorAll<HTMLElement>('[data-season-msg]').forEach(e => { e.hidden = e.dataset.ev !== b; });
}

/** The Déstockage (core/clearance.ts) as the live state has it: its menu entry (the owner's switch, else only while a fabric
 * is in it) and, on its own page, the cards of the fabrics in it and the honest « nothing at the moment » line. */
function clearance(s: ShopState) {
  // only the fabrics with a card on the shop as deployed count (the top menu entry lists them: views/site.ts dstLi); a fabric
  // published after the last deploy has none, and the entry would lead to « nothing at the moment » (finisher review, 10 Dec)
  const list = document.querySelector<HTMLElement>('li[data-dst][data-dst-ids]')?.dataset.dstIds;
  const ids = new Set((s.clearance || []).map(e => e.id)), show = clearanceShownFor(s.clearanceMenu, [...ids], list === undefined ? undefined : new Set(list.split(' ').filter(Boolean)));
  document.querySelectorAll<HTMLElement>('li[data-dst]').forEach(li => { li.hidden = !show; });
  const pg = document.querySelector<HTMLElement>('[data-dst-page]');
  if (!pg) return;
  let n = 0;
  for (const c of pg.querySelectorAll<HTMLElement>('article.card[data-id]')) { const on = ids.has(c.dataset.id!); c.hidden = !on; if (on) n++; }
  const empty = pg.querySelector<HTMLElement>('[data-dst-empty]');
  if (empty) empty.hidden = n > 0;
}

let started: Promise<void> | null = null;
/** Read the live state once per page and apply it. */
export const start = () => started ||= (async () => {
  const shown = current();
  if (shown) samplePage(!shown.samplesOnShop);
  const s = await liveState();
  if (s) clearance(s);
  if (!s || !shown) { if (s) win.lnShop = s; return; }
  win.lnShop = s;
  if (sameShop(shown, s)) return;
  html.classList.toggle('no-samples', !s.samplesOnShop);
  html.dataset.season = s.season;
  samplePage(!s.samplesOnShop);
  season(shown, s);
  for (const fn of listeners) { try { fn(s, shown); } catch { /* one listener never stops the others */ } }
  document.dispatchEvent(new CustomEvent('linore:shop', { detail: s }));
})();
