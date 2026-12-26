// Owner's rule of 18 Dec 2026 (via Abdullah, in Hindi): « the popup only on the home page, once, when someone comes to the
// home page, nowhere else; on the fabrics and the Blog only the Christmas timer in the corner ». It replaces the 4 Dec 2026
// order « every load of the home page and the fabric lists ». Played here with client/season-card.ts itself, in a small
// stand-in for the browser (no dependency; the page's timers fire when the test says so):
//   - the home page opens the card by itself once per visit (sessionStorage ln.evcard, written only once it really opened):
//     a reload or a return to the home page in the same visit shows none, a new visit shows it again;
//   - the fabric lists, a fabric page, the Blog, the guides, the Studio… never open it by itself; the corner timer shows
//     there as before, and a tap on it is the visitor's own choice, which always leads to the card (at once in a fabric
//     list; from any other page on the season's fabric list, which opens it on arrival: ln.evtap) and never uses up the
//     home page's card; the note of the tap is good for 15 s, and a page that comes back from the back/forward cache forgets
//     it (independent check of 18 Dec 2026: a Back before the list loaded left it, and the list opened later from the menu
//     opened the card by itself);
//   - the browser's back/forward cache never shows it twice (independent check of 18 Dec 2026: a home page left while its
//     wait was pending opened the card again on Back, after another home page had shown it);
//   - the older guards hold: the cookie banner and the advisor first, never from a search engine, never with
//     linore_noev=1, nothing on the basket, checkout or account.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CARD_SEEN_KEY, CARD_TAP_KEY, CARD_TAP_MS, tapNote, tapAsked } from '../src/core/countdown.ts';

type Fn = (e?: unknown) => void;
/** An element of the stand-in page: only what season-card.ts touches. */
class El {
  className = ''; textContent = ''; innerHTML = ''; type = ''; hidden = false; href = '';
  dataset: Record<string, string> = {};
  kids: unknown[] = [];
  parent: El | null = null;
  on: Record<string, Fn[]> = {};
  cls = new Set<string>();
  classList = { add: (c: string) => { this.cls.add(c); }, remove: (c: string) => { this.cls.delete(c); }, contains: (c: string) => this.cls.has(c) };
  setAttribute(_k: string, _v: string) {}
  removeAttribute(_k: string) {}
  getAttribute(k: string) { return k === 'href' ? this.href : null; }
  append(...xs: unknown[]) {
    for (const x of xs) {
      if (x instanceof El) { if (x.parent) x.parent.kids.splice(x.parent.kids.indexOf(x), 1); x.parent = this; }
      this.kids.push(x);
    }
  }
  prepend(...xs: unknown[]) { this.append(...xs); }
  addEventListener(t: string, f: Fn) { (this.on[t] ||= []).push(f); }
  querySelector(_s: string): El | null { return null; }
  querySelectorAll(_s: string): El[] { return []; }
  closest(_s: string): El | null { return null; }
  getClientRects() { return this.hidden ? [] : [{}]; }
  focus() {}
  remove() { if (this.parent) this.parent.kids.splice(this.parent.kids.indexOf(this), 1); this.parent = null; }
  click() { for (const f of this.on.click || []) f({ target: this }); }
}
/** The season's card (or a sale's) as views/site.ts bakes it: a dialog with its countdown, its words, its button and its ✕. */
class Dialog extends El {
  open = false;
  shows = 0;
  label = new El();
  cd = new El();
  go = new El();
  x = new El();
  title = new El();
  body = new El();
  constructor() {
    super();
    this.cd.hidden = true;
    this.cd.querySelector = (s: string) => s === '[data-cd-label]' ? this.label : null;
    this.go.href = '/fr/tissus/';
    // the sale card's words (views/site.ts saleCard), which fillSale reads
    this.dataset = { sale: JSON.stringify({ t: '{name}', p: 'Promotion', b: 'Jusqu’au {d}' }) };
  }
  showModal() { if (this.open) throw new Error('already open'); this.open = true; this.shows++; }
  close() { this.open = false; }
  querySelector(s: string) {
    return ({ '[data-cd]': this.cd, '.evc-go': this.go, '[data-evc-title]': this.title, '[data-evc-body]': this.body } as Record<string, El>)[s] || null;
  }
  querySelectorAll(s: string) { return s.includes('.evc-x') ? [this.x] : []; }
}

// the strip's words (views/site.ts facts) and the Christmas line that feeds the timer (it leads to the season's fabric list)
const CHIP = { d: '', d1: '', o: '', s: '', x: 'Masquer', cd: 'Avant {name}', end: 'Fin dans', tm: '{name} : compte à rebours', u: ['jours', 'h', 'min', 's'] };
const ORIGIN = 'https://avenuetissu.com', SEASON = '/fr/collections/fetes/';
const PATHS: Record<string, string> = { home: '/fr/', listing: '/fr/tissus/', product: '/fr/tissu/batiste-de-coton-plume/', journal: '/fr/blog/', article: '/fr/blog/combien-de-tissu-acheter/', studio: '/fr/studio-3d/' };
interface Page {
  page: string; path: string; card: Dialog | null; consent: El | null; facts: El; line: El; body: El; made: El[];
  timers: (() => void)[]; win: Record<string, Fn[]>; cookie: string; referrer: string;
}
let cur: Page;
const html = {
  dataset: {} as Record<string, string>, lang: 'fr', className: 'ev-christmas', advisor: false,
  classList: { contains: (c: string) => c === 'cg-open' && html.advisor },
  matches: (s: string) => s === `[data-page=${html.dataset.page}]`,
};
const g = globalThis as Record<string, unknown>;
g.document = {
  documentElement: html,
  hidden: false,
  get cookie() { return cur.cookie; },
  get referrer() { return cur.referrer; },
  get body() { return cur.body; },
  createElement: () => { const e = new El(); cur.made.push(e); return e; },
  createTextNode: (t: string) => ({ textContent: t }),
  querySelector: (s: string) => {
    if (s === '[data-facts]') return cur.facts;
    if (s === '.at-fact-ev[data-ev="christmas"]') return cur.line;
    // the season's card and the sale's card: the page's one dialog stands for either
    if (s.startsWith('dialog.ev-card[data-ev=')) return cur.card;
    if (s === '.consent') return cur.consent;
    if (s === 'dialog[open]') return cur.card?.open ? cur.card : null;
    return null;
  },
};
// the page's own timers and listeners: a page that comes back from the back/forward cache finds them as it left them
g.window = { setTimeout: (f: () => void) => cur.timers.push(f), setInterval: () => 0, addEventListener: (t: string, f: Fn) => { (cur.win[t] ||= []).push(f); } };
// a day of the Christmas season (the shop's ?day= test date): the timer counts to 25 Dec 00:00 Paris
const where = { search: '?day=2026-12-10', href: '', pathname: '' };
g.location = where;
g.matchMedia = () => ({ matches: false, addEventListener() {} });
g.getComputedStyle = (e: El) => ({ visibility: e.hidden ? 'hidden' : 'visible' });
// the live shop state (read once by the page script): one sale of the owners' from 12 to 19 March 2027, days with no season
const SALE = { id: 'mars', name: 'Promo de mars', from: '2027-03-12', to: '2027-03-19', pct: 20, ids: ['p-1'] };
g.fetch = async () => ({ ok: true, headers: { get: () => 'application/json' }, json: async () => ({ v: 1, samplesOnShop: true, heroSeconds: 12, season: 'auto', star: [], panel: [], sales: [SALE] }) });
const kept = new Map<string, string>();
Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => { kept.set(k, v); } } });
/** The visit's sessionStorage: a new Map is a new visit (a new tab, the browser opened again). */
let visit = new Map<string, string>();
Object.defineProperty(globalThis, 'sessionStorage', { configurable: true, get: () => ({ getItem: (k: string) => visit.get(k) ?? null, setItem: (k: string, v: string) => { visit.set(k, v); } }) });

let loads = 0;
/** A page load: the page as baked (the card only on the home page and the fabric lists), then the shop's script. */
async function load(page: string, o: { path?: string; consent?: boolean; referrer?: string; cookie?: string } = {}) {
  const line = new El();
  line.dataset = { name: 'Noël', day: '2026-12-25' }; line.href = ORIGIN + SEASON;
  const facts = new El();
  facts.dataset = { chip: JSON.stringify(CHIP) };
  const path = o.path ?? PATHS[page] ?? `/fr/${page}/`;
  cur = { page, path, card: page === 'home' || page === 'listing' ? new Dialog() : null, consent: o.consent ? new El() : null, facts, line, body: new El(), made: [], timers: [], win: {}, cookie: o.cookie ?? '', referrer: o.referrer ?? '' };
  html.dataset = { page };
  where.pathname = path; where.href = ORIGIN + path;
  const m = await import(`../src/client/season-card.ts?load-${++loads}`);
  await m.initSeason();
  const p = cur;
  return Object.assign(p, { timer: () => p.made.find(e => e.className === 'ev-timer'), tap: () => p.made.find(e => e.className === 'evt-go')!.click() });
}
/** The page's waiting timers fire: the 1.7 s wait, then each 0.6 s retry (one round per call). */
const later = (rounds = 1) => { for (let i = 0; i < rounds; i++) for (const f of cur.timers.splice(0)) f(); };
/** The visitor leaves the page (pagehide; the browser may keep it in its back/forward cache). */
const leave = (p: Page) => { for (const f of p.win.pagehide || []) f({ persisted: true }); };
/** Back to a page kept in the back/forward cache: no new load; the browser fires its pageshow (persisted), and its own
 * pending timers fire again. */
const restore = (p: Page) => {
  cur = p; html.dataset = { page: p.page }; where.pathname = p.path; where.href = ORIGIN + p.path;
  for (const f of p.win.pageshow || []) f({ persisted: true });
};
/** The note of a tap on the timer, as the visit keeps it, asks for the card on `path` now. */
const noted = (path: string) => tapAsked(visit.get(CARD_TAP_KEY) ?? null, path, Date.now());

test('the home page opens the card by itself once per visit: not on a reload, not on a return, again on a new visit', async () => {
  visit = new Map();
  let p = await load('home');
  assert.equal(p.card!.open, false, 'not at once: about 1.7 s after the load');
  assert.equal(visit.get(CARD_SEEN_KEY), undefined, 'nothing remembered before it opens');
  assert.equal(p.timer()?.parent, p.body, 'the corner timer shows');
  later();
  assert.equal(p.card!.open, true, 'it opened by itself');
  assert.equal(visit.get(CARD_SEEN_KEY), '1', 'the visit remembers it');
  p.card!.x.click(); later();
  assert.equal(p.card!.open, false, '✕ closes it');
  // a reload
  p = await load('home'); later(5);
  assert.equal(p.card!.shows, 0, 'a reload in the same visit: no card');
  assert.equal(p.timer()?.parent, p.body, 'the timer is still there');
  // a fabric list, then back to the home page
  await load('listing'); later(5);
  p = await load('home', { referrer: 'https://avenuetissu.com/fr/tissus/' }); later(5);
  assert.equal(p.card!.shows, 0, 'back on the home page in the same visit: no card');
  // a new visit
  visit = new Map();
  p = await load('home'); later();
  assert.equal(p.card!.shows, 1, 'a new visit shows it again');
  assert.equal(visit.get(CARD_SEEN_KEY), '1');
});

test('the fabric lists, a fabric page, the Blog and every other page never open it by itself; the corner timer shows there', async () => {
  for (const page of ['listing', 'product', 'clearance', 'search', 'studio', 'journal', 'article', 'guides', 'guide', 'help', 'about', 'legal']) {
    visit = new Map();
    const p = await load(page); later(5);
    assert.ok(!p.card || p.card.shows === 0, `${page}: never by itself`);
    assert.equal(visit.get(CARD_SEEN_KEY), undefined, `${page}: the home page's card is still to come in this visit`);
    const tm = p.timer();
    assert.ok(tm, `${page}: the square corner timer shows`);
    assert.equal(tm!.parent, page === 'article' ? p.facts : p.body, `${page}: in the corner (on a Blog article, in the top strip)`);
  }
});

test('a tap on the timer always leads to the card: at once in a fabric list, on the season\'s list from a fabric page or the Blog', async () => {
  visit = new Map();
  let p = await load('listing');
  p.tap();
  assert.equal(p.card!.open, true, 'a tap on the timer opens the card in a fabric list');
  assert.equal(visit.get(CARD_SEEN_KEY), undefined, 'that is not the home page\'s own showing');
  // a fabric page, a Blog article, the Blog, the Studio: no card in the page, so the tap leads to the season's fabric list,
  // which opens it on arrival (the failed check of 18 Dec: the list no longer opens it by itself, so the tap showed nothing)
  for (const from of ['product', 'article', 'journal', 'studio']) {
    p = await load(from);
    assert.equal(p.card, null, `${from}: the page carries no card`);
    p.tap();
    assert.equal(where.href, ORIGIN + SEASON, `${from}: the tap leads to the season's fabric list`);
    assert.ok(noted(SEASON), `${from}: the visit notes the card the visitor asked for, with the tap's time`);
    p = await load('listing', { path: SEASON, referrer: ORIGIN + PATHS[from] });
    assert.equal(p.card!.open, false, 'like the home page\'s, it comes once the page has settled');
    later();
    assert.equal(p.card!.shows, 1, `${from}: the season's list opens the card for them`);
    assert.equal(visit.get(CARD_TAP_KEY), '', 'the note is read once, then forgotten');
    assert.equal(visit.get(CARD_SEEN_KEY), undefined, `${from}: never the home page's own showing`);
  }
  // a reload of that list: no card (the note is gone)
  p = await load('listing', { path: SEASON }); later(5);
  assert.equal(p.card!.shows, 0, 'a reload of the season\'s list opens nothing');
  // the home page still opens its card once in that visit
  p = await load('home'); later();
  assert.equal(p.card!.shows, 1, 'the home page still opens it once in that visit');
});

test('the note of a tap opens only the page it led to, only right after the tap, and waits for the cookie banner like the home card', async () => {
  visit = new Map();
  let p = await load('product');
  p.tap();
  // the visitor went elsewhere first (another list): nothing opens there, and the note is gone
  p = await load('listing', { path: '/fr/tissus/coton/' }); later(5);
  assert.equal(p.card!.shows, 0, 'another list: no card');
  p = await load('listing', { path: SEASON }); later(5);
  assert.equal(p.card!.shows, 0, 'a later visit to the season\'s list: no card either');
  // the cookie banner first, as for the home page's card
  p = await load('article');
  p.tap();
  p = await load('listing', { path: SEASON, consent: true }); later(3);
  assert.equal(p.card!.open, false, 'it waits while the cookie banner is open');
  p.consent!.hidden = true; later();
  assert.equal(p.card!.open, true, 'it opens once the banner is answered');
  // the visitor left before it could open: a Back from the back/forward cache never opens it late
  p = await load('product');
  p.tap();
  const list = await load('listing', { path: SEASON, consent: true });
  later(2); leave(list);
  await load('product');
  restore(list); list.consent!.hidden = true; later(5);
  assert.equal(list.card!.shows, 0, 'a list left before its card opened never opens it on a Back');
  assert.equal(visit.get(CARD_SEEN_KEY), undefined);
});

test('tapAsked: the note of a tap asks for the card only on the page it led to, and only within 15 s of the tap', () => {
  const at = Date.parse('2026-12-18T15:00:00Z'), note = tapNote(SEASON, at);
  assert.equal(CARD_TAP_MS, 15_000);
  assert.equal(tapAsked(note, SEASON, at), true, 'at once');
  assert.equal(tapAsked(note, SEASON, at + 2_500), true, 'the list loaded 2.5 s after the tap');
  assert.equal(tapAsked(note, SEASON, at + 15_000), true, '15 s after the tap');
  assert.equal(tapAsked(note, SEASON, at + 15_001), false, 'older than 15 s');
  assert.equal(tapAsked(note, SEASON, at - 1), false, 'a tap still to come (the clock moved back)');
  assert.equal(tapAsked(note, '/fr/tissus/coton/', at + 1_000), false, 'another page');
  for (const n of [null, '', SEASON, String(at), `x ${SEASON}`]) assert.equal(tapAsked(n, SEASON, at), false, `not a note: ${n}`);
});

test('the note of a tap is good for 15 s: a fresh one opens the card on the season\'s list, an older one is ignored and forgotten', async () => {
  visit = new Map([[CARD_TAP_KEY, tapNote(SEASON, Date.now() - 1_000)]]);
  let p = await load('listing', { path: SEASON }); later();
  assert.equal(p.card!.shows, 1, 'a note of a tap 1 s ago opens the card on the list');
  assert.equal(visit.get(CARD_TAP_KEY), '', 'read once, then forgotten');
  assert.equal(visit.get(CARD_SEEN_KEY), undefined, 'never the home page\'s own showing');
  visit = new Map([[CARD_TAP_KEY, tapNote(SEASON, Date.now() - CARD_TAP_MS - 1_000)]]);
  p = await load('listing', { path: SEASON }); later(5);
  assert.equal(p.card!.shows, 0, 'a note of a tap 16 s ago opens nothing');
  assert.equal(visit.get(CARD_TAP_KEY), '', 'and it is forgotten');
  assert.ok(p.timer(), 'the corner timer shows as on any list');
});

test('a tap, then Back before the season\'s list loaded: the page back from the cache forgets the note, so the list opened later shows no card', async () => {
  // the independent check's steps: a tap on a fabric page's timer, Back at 0.4 s while the list was still loading
  visit = new Map();
  const p = await load('product');
  p.tap();
  assert.ok(noted(SEASON), 'the tap notes the season\'s list');
  for (const f of p.win.pageshow || []) f({ persisted: false });
  assert.ok(noted(SEASON), 'an ordinary pageshow (a first load) keeps the note');
  restore(p);
  assert.equal(visit.get(CARD_TAP_KEY), '', 'the fabric page back from the back/forward cache forgets it');
  // later in the same visit (here at once, well within 15 s), the season's list from the menu: no card by itself
  const l = await load('listing', { path: SEASON, referrer: ORIGIN + PATHS.product }); later(5);
  assert.equal(l.card!.shows, 0, 'the season\'s list opened from the menu opens no card by itself');
  assert.equal(visit.get(CARD_SEEN_KEY), undefined);
});

test('a tap on the home page\'s timer is the visit\'s one card: while it waits, and for a visitor from a search engine', async () => {
  // a tap while the card still waits (here behind the cookie banner) is its one showing
  visit = new Map();
  let p = await load('home', { consent: true });
  p.tap();
  assert.equal(p.card!.shows, 1);
  assert.equal(visit.get(CARD_SEEN_KEY), '1');
  p.card!.x.click(); later();
  p.consent!.hidden = true; later(5);
  assert.equal(p.card!.shows, 1, 'never a second time once the banner is answered');
  // a visitor from a search engine gets no card by itself; once they open it with a tap, the home page never adds a second
  visit = new Map();
  p = await load('home', { referrer: 'https://www.google.fr/' }); later(5);
  assert.equal(p.card!.shows, 0, 'never by itself for a visitor from a search engine');
  p.tap();
  assert.equal(p.card!.shows, 1, 'their own tap opens it');
  assert.equal(visit.get(CARD_SEEN_KEY), '1');
  p.card!.x.click(); later();
  p = await load('home', { referrer: ORIGIN + '/fr/tissus/' }); later(5);
  assert.equal(p.card!.shows, 0, 'back on the home page: no second card');
});

test('the back/forward cache never shows the card twice: a pending wait reads the visit again, an open card closes on leaving', async () => {
  // the independent check's steps: home page A left while its wait was pending, home page B opens the card, Back to A
  visit = new Map();
  const a = await load('home');
  leave(a);
  await load('listing'); later(5);
  const b = await load('home'); later();
  assert.equal(b.card!.shows, 1, 'home page B opens the visit\'s card');
  b.card!.x.click(); later(); leave(b);
  restore(a); later(5);
  assert.equal(a.card!.shows, 0, 'home page A, back from the cache, reads the visit first: no second card');
  // a home page left before its card opened, in a visit that has not seen it: back from the cache, it shows it once, as a
  // fresh load of the home page would
  visit = new Map();
  const c = await load('home');
  leave(c);
  await load('listing'); later(5);
  restore(c); later();
  assert.equal(c.card!.shows, 1, 'the visit\'s one card');
  assert.equal(visit.get(CARD_SEEN_KEY), '1');
  // the card was open when the visitor left (its button, a print): leaving closes it, so Back shows the page only
  visit = new Map();
  const d = await load('home'); later();
  assert.equal(d.card!.open, true);
  leave(d);
  assert.equal(d.card!.open, false, 'leaving the page closes the card');
  await load('listing'); later(5);
  restore(d); later(5);
  assert.equal(d.card!.open, false, 'Back finds the home page without its card');
  assert.equal(d.card!.shows, 1);
});

test('a sale with no season: a tap on its timer on a fabric page leads to the fabric list, which opens the sale\'s card', async (t) => {
  const was = { search: where.search, className: html.className };
  t.after(() => { where.search = was.search; html.className = was.className; });
  // 15 March 2027: no season is on (no strip line), the owners' sale runs from 12 to 19 March
  where.search = '?day=2027-03-15'; html.className = '';
  visit = new Map();
  let p = await load('product');
  assert.ok(p.timer(), 'the sale\'s timer shows');
  p.tap();
  for (let i = 0; i < 200 && where.href !== '/fr/tissus/'; i++) await new Promise(r => setTimeout(r, 5));
  assert.equal(where.href, '/fr/tissus/', 'the tap leads to the fabric list (it did nothing before)');
  assert.ok(noted('/fr/tissus/'), 'the visit notes the card the visitor asked for, with the tap\'s time');
  p = await load('listing', { path: '/fr/tissus/' }); later();
  assert.equal(p.card!.shows, 1, 'the sale\'s card opens on arrival');
  assert.equal(p.card!.title.textContent, 'Promo de mars', 'with the sale\'s name');
  assert.equal(visit.get(CARD_SEEN_KEY), undefined, 'never the home page\'s own showing');
});

test('the older guards hold: cookie banner and advisor first, never from a search engine, never with linore_noev=1, nothing on the basket', async () => {
  visit = new Map();
  let p = await load('home', { consent: true });
  later(3);
  assert.equal(p.card!.open, false, 'it waits while the cookie banner is open');
  assert.equal(visit.get(CARD_SEEN_KEY), undefined, 'nothing remembered while it waits');
  p.consent!.hidden = true; later();
  assert.equal(p.card!.open, true, 'it opens once the banner is answered');
  assert.equal(visit.get(CARD_SEEN_KEY), '1');
  // the advisor open
  visit = new Map();
  html.advisor = true;
  p = await load('home'); later(3);
  assert.equal(p.card!.open, false, 'never over the advisor');
  html.advisor = false; later();
  assert.equal(p.card!.open, true);
  // from a search engine: no card, and the visit's card is not used up
  visit = new Map();
  p = await load('home', { referrer: 'https://www.google.fr/' }); later(5);
  assert.equal(p.card!.shows, 0, 'never for a visitor from a search engine');
  assert.equal(visit.get(CARD_SEEN_KEY), undefined);
  assert.ok(p.timer(), 'the timer still shows');
  // the visitor switched seasonal messages off: no card, no timer
  p = await load('home', { cookie: 'linore_noev=1' }); later(5);
  assert.equal(p.card!.shows, 0);
  assert.equal(p.timer(), undefined);
  for (const page of ['cart', 'checkout', 'account']) {
    p = await load(page); later(5);
    assert.equal(p.timer(), undefined, `${page}: no timer, no card`);
  }
});
