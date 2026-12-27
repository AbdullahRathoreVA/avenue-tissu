// The home panel (views/site.ts modelPanel): the fabric itself, big (Owner, 10 Dec 2026: « fabric first, everywhere »),
// with its sewing idea (a model wearing a garment sewn from it, marked « Idée couture ») in the round bubble of the corner:
// the bubble shows the model big and then the fabric to go back (a button: tap, click, Enter or Space; Escape goes back).
// It turns in 3D (a revolving panel with depth and a crossfade) to the next product every heroSeconds, on its fabric. The
// rotation follows the owner's live switches (client/shop-state.ts, core/shop-settings.ts panelList). It rests on hover,
// on focus, under a finger, in a hidden tab and off screen (no pause button: owner, 4 Dec 2026); reduced motion means no auto-advance and no 3D,
// only the buttons. Phones swipe. Only changes the visitor makes are announced. The next image loads about 2 s before
// each turn and is decoded before the panel turns, so nothing flashes and nothing moves on the page.
// Also "Our favourites" under it: the live state shows, hides and orders the baked cards when the row is off screen.
import { favouriteList, panelList, seasonEvent, type ShopItem, type ShopState } from '../core/shop-settings.ts';
import { refreshPrices } from './site.ts';
import { intl, esc } from './store.ts';
import { current, localDay, onShop } from './shop-state.ts';
import { panelSecs } from '../core/atelier.ts';
import { clearanceFor } from '../core/clearance.ts';
import { tier, demote, forced } from './tier.ts';

type Pic = { src: string; w: number; h: number; thumb?: Pic };
type Item = { id: string; /** the colour's seamless tile, for the 3D bolt */ tile?: Pic; look?: 'matte' | 'satin' | 'velvet'; /** a colour item's fabric (views/site.ts homeItems) */ pid?: string; /** the colourway shown */ vid: string; href: string; name: string; colour: string; /** the sewing idea shown in the bubble */ model?: { img: Pic; alt: string }; price: number; /** the Christmas price's normal price and last day (core/xmas.ts) */ normal?: number; until?: string; /** in a sale today: the normal price, crossed out, and the % */ was?: number; off?: number; unit: 'm' | 'piece'; g?: string; cm?: Record<string, number[]>; kind: string; alt: string; img: Pic; /** in Déstockage today (core/clearance.ts) */ dst?: 1;
  seasons: string[]; isReal?: 1; isSample?: 1; hasModel?: 1 };
type Data = { list: string[]; items: Item[]; labels: Record<string, string> };
/** The hero picture's width as laid out (views: .at-hero .mp-stage, 4:5, at most 400 px high on phones and 520 px on wide
 * screens): the browser picks the fabric's small copy or its full picture from it. */
const SIZES = '(min-width: 960px) 416px, 320px';
const sep = () => document.documentElement.lang === 'ar' ? '، ' : ', ';
const wait = (ms: number) => new Promise<void>(r => setTimeout(r, ms));
/** One quarter turn of the panel, in ms (well under the 3 s the shortest rotation leaves). */
export const TURN_MS = 950;
const RISE: Keyframe[] = [{ opacity: 0, transform: 'translateY(6px)' }, { opacity: 1, transform: 'none' }];
const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const asShop = (x: Item): ShopItem & { x: Item } => ({ id: x.id, ...(x.pid ? { pid: x.pid } : {}), real: !!x.isReal || undefined, sample: !!x.isSample || undefined, seasons: x.seasons, model: !!x.hasModel, fam: (x as { fam?: string }).fam, x });
const read = (root: ParentNode) => { try { return JSON.parse(root.querySelector('[data-mp-items]')?.textContent || 'null') as Data | null; } catch { return null; } };

export function init(root: HTMLElement) {
  const data = read(root);
  if (!data || root.dataset.ready) return;
  // a page baked during the Christmas price shows the normal price again once its last day (Paris) has passed
  const today = localDay();
  for (const x of data.items) if (x.until && x.normal && today > x.until) { x.price = x.normal; delete x.until; }
  const first = data.items.find(x => x.id === data.list[0]), pe = root.querySelector<HTMLElement>('[data-mp-price] .price');
  if (first && pe && Number(pe.dataset.eur) !== first.price) { pe.dataset.eur = String(first.price); pe.textContent = new Intl.NumberFormat(intl(), { style: 'currency', currency: 'EUR' }).format(first.price / 100); }
  root.dataset.ready = '1';
  const L = data.labels, byId = new Map(data.items.map(x => [x.id, x]));
  let items = data.items.map(asShop);
  const $ = <T extends Element>(s: string) => root.querySelector<T>(s)!;
  const stage = $<HTMLElement>('[data-mp-stage]'), spin = $<HTMLElement>('.mp-spin'), tilt = $<HTMLElement>('.mp-tilt'), info = $<HTMLElement>('[data-mp-info]');
  const live = $<HTMLElement>('[data-mp-live]');
  let [front, spare] = [...root.querySelectorAll<HTMLAnchorElement>('.mp-face')];
  const rtl = document.documentElement.dir === 'rtl', fmt = new Intl.NumberFormat(intl(), { style: 'currency', currency: 'EUR' });
  let list = data.list.map(id => byId.get(id)).filter((x): x is Item => !!x), shown = list[0], secs = Number(root.dataset.secs) || 3;
  // lastTurn: when the last turn began, so a model changes every `secs` seconds from turn to turn (the turn itself, under 1 s, included)
  let i = 0, busy = false, timer = 0, pre = 0, lastTurn = -1e9;
  const paused = { hover: false, focus: false, hidden: document.hidden, user: false, away: false };

  // the picture of a face: the fabric (whole, on white: .mp-fab), or the sewing idea when the bubble asked for it
  const setImg = (img: HTMLImageElement, x: Item, model = false) => {
    const pic = model && x.model ? x.model.img : x.img, key = `${x.id}${model && x.model ? ':m' : ''}`;
    if (img.dataset.for === key) return;
    img.dataset.for = key; img.width = pic.w; img.height = pic.h;
    if (pic.thumb) { img.sizes = SIZES; img.srcset = `${pic.thumb.src} ${pic.thumb.w}w, ${pic.src} ${pic.w}w`; } else { img.removeAttribute('srcset'); img.removeAttribute('sizes'); }
    img.src = pic.src; img.alt = model && x.model ? x.model.alt : x.alt;
    img.classList.toggle('mp-fab', !(model && x.model) && x.kind === 'photo');
  };
  front.querySelector('img')!.dataset.for = shown?.id || '';
  // the next product's fabric, and its sewing idea's small copy for the bubble
  const preload = (x: Item) => { setImg(spare.querySelector('img')!, x); spare.href = x.href; if (x.model) new Image().src = (x.model.img.thumb || x.model.img).src;
    // its tile too, once the 3D bolt runs: the next colour is on the bolt as soon as the panel has turned
    if (bolt && x.tile) bolt.warm(x.tile.src, x.tile.w, x.tile.h); };
  const bubble = $<HTMLButtonElement>('[data-mp-bubble]');
  /** Whether the sewing idea is big now (the bubble then shows the fabric); every product starts on its fabric. */
  let onModel = false;
  /** Set once the page has loaded: before it, nothing competes with the fabric's first paint (the bubble waits). */
  let loaded = false;
  const paintBubble = (x: Item) => {
    if (!loaded) return;
    bubble.hidden = !x.model;
    if (!x.model) return;
    const pic = onModel ? null : x.model.img.thumb || x.model.img, chip = bubble.querySelector('img')!, label = `${x.name}${sep()}${x.colour}`;
    // on the model, the bubble shows the fabric's own picture (its small copy) to go back
    const back = x.img.thumb || x.img;
    chip.src = (pic || back).src; chip.width = (pic || back).w; chip.height = (pic || back).h;
    bubble.querySelector('span')!.textContent = onModel ? (x.kind === 'photo' ? L.real : L.drawing) : L.idea;
    bubble.setAttribute('aria-label', (onModel ? L.realLink : L.ideaShow).split('{name}').join(label));
    bubble.setAttribute('aria-pressed', String(onModel));
    bubble.classList.toggle('mp-bubble-fab', onModel);
  };
  // The fabric in front as a 3D bolt of its own cloth (client/bolt3d.ts; home 3D, 23 Dec 2026). The picture paints first and
  // stays the page's largest paint; the bolt comes over it only once the page has loaded, never for reduced motion or
  // Save-Data, one WebGL context for the whole rotation (a turn puts the next colour's tile on the same bolt), resting
  // while a sewing idea covers it; bolt3d itself pauses off screen and in a hidden tab and steps down under load.
  let bolt: import('./bolt3d.ts').Bolt | null = null, cv: HTMLCanvasElement | null = null, bolt3dOff = false, boltFor = '';
  // the canvas lies over the panel's front (it is not moved between the two faces: moving it cost a long task per turn);
  // class has-3d on the stage shows it and fades the picture under it
  const unbolt = () => { stage.classList.remove('has-3d'); bolt?.rest(true); };
  const paintBolt = async () => {
    const x = shown;
    // a weak device, or a visitor who asked to save data: the picture panel only, nothing 3D fetched (client/tier.ts)
    if (!loaded || bolt3dOff || tier() === 'still' || reduced() || !('IntersectionObserver' in window)) return;
    if (!x?.tile || onModel || busy) return unbolt();
    const on = () => { if (shown === x && !onModel && !busy) { bolt?.rest(false); stage.classList.add('has-3d'); } };
    if (boltFor === x.id && bolt) return on();
    const m = await import('./bolt3d.ts');
    if (shown !== x || onModel || busy) return;
    boltFor = x.id;
    if (bolt) return bolt.retile(x.tile.src, x.tile.w, x.tile.h, x.look, on);
    cv = document.createElement('canvas'); cv.className = 'mp-bolt'; cv.setAttribute('aria-hidden', 'true'); tilt.append(cv);
    bolt = m.bolt3d(cv, { tile: x.tile.src, tileW: x.tile.w, tileH: x.tile.h, look: x.look, touch: false, sway: .34, restMs: 70, swayMs: 0, onReady: on, force: forced() });
    if (!bolt) { bolt3dOff = true; cv.remove(); cv = null; demote('nogl'); return; }
    // a lost context or a device the bolt found slow: the picture panel, here and for the rest of the visit
    const off = () => { bolt3dOff = true; unbolt(); bolt?.stop(); cv?.remove(); cv = null; bolt = null; };
    cv.addEventListener('bolt-lost', () => { off(); demote('lost'); }); cv.addEventListener('bolt-slow', () => { off(); demote('slow'); });
    // a tap or a click on the bolt opens the fabric, as the picture under it does (a drag with the mouse turns the bolt)
    cv.addEventListener('click', e => { if (!e.defaultPrevented) front.click(); });
  };
  /** Show the sewing idea big (true) or the fabric again (false), on the face in front; the rotation rests meanwhile. */
  const applyModel = () => {
    if (!shown) return;
    setImg(front.querySelector('img')!, shown, onModel);
    const mark = $<HTMLElement>('[data-mp-mark]');
    mark.textContent = onModel ? L.idea : shown.kind === 'drawing' ? L.drawing : L.photo; mark.classList.toggle('mp-mark-real', !onModel);
    paintBubble(shown);
    void paintBolt().catch(() => undefined);
  };
  const showModel = (on: boolean) => {
    if (!shown?.model || on === onModel) return;
    onModel = on;
    // during a turn, the product arriving takes it when the turn ends (go)
    if (!busy) applyModel();
    set('user', onModel);
  };
  bubble.addEventListener('click', () => showModel(!onModel));
  // the first fabric's full picture (it painted from its small copy, views/site.ts panelPreload): fetched as soon as the
  // browser is idle after the first paint, not at the page's load, so a slow phone does not show the small copy for
  // seconds (finisher review of 10 Dec 2026); the bubble with its sewing idea comes once the page has loaded
  const sharpen = () => {
    const fi = front.querySelector('img')!, set = fi.dataset.srcset;
    if (!set) return;
    delete fi.dataset.srcset;
    const im = new Image(); im.sizes = SIZES; im.srcset = set;
    im.decode().then(() => { if (fi.dataset.for === shown?.id && !onModel) { fi.sizes = SIZES; fi.srcset = set; } }).catch(() => undefined);
  };
  const fi0 = front.querySelector('img')!;
  const idle = () => (window as unknown as { requestIdleCallback?: (f: () => void, o?: { timeout: number }) => void }).requestIdleCallback?.(sharpen, { timeout: 1500 }) ?? setTimeout(sharpen, 200);
  if (fi0.complete) idle(); else fi0.addEventListener('load', idle, { once: true });
  const afterLoad = () => { loaded = true; sharpen(); if (shown && !busy) paintBubble(shown);
    // the 3D bolt waits for the page's load and then for an idle moment: it never competes with the first paint
    const start = () => void paintBolt().catch(() => undefined);
    (window as unknown as { requestIdleCallback?: (f: () => void, o?: { timeout: number }) => void }).requestIdleCallback?.(start, { timeout: 2500 }) ?? setTimeout(start, 600); };
  if (document.readyState === 'complete') afterLoad(); else addEventListener('load', afterLoad, { once: true });
  root.addEventListener('keydown', e => { if ((e as KeyboardEvent).key === 'Escape' && onModel) { showModel(false); bubble.focus(); } });
  const dots = () => [...root.querySelectorAll<HTMLButtonElement>('[data-mp-go]')];
  /** Name, colour, price, labels and the real-photo chip of the product now in front. */
  // a sale the server started after this page was built (client/sale-now.ts): its fabrics at the sale price, crossed out
  void import('./sale-now.ts').then(m => m.salesToday().then(on => {
    if (!on.size) return;
    for (const x of data.items) { const s = on.get(x.pid || x.id); if (s && !x.was && !x.dst) { x.was = x.normal ?? x.price; x.price = m.onSale(x.was, s); x.off = s.pct; delete x.until; } }
    if (shown) show(shown, false);
  })).catch(() => undefined);
  function show(x: Item, manual: boolean) {
    const name = $<HTMLAnchorElement>('[data-mp-name]'), link = $<HTMLAnchorElement>('[data-mp-link]'), mark = $<HTMLElement>('[data-mp-mark]');
    name.textContent = x.name; name.href = x.href;
    // the button opens the fabric on the garment of the model picture (garment, size and metres live in the Studio)
    const g = x.g && x.cm?.[x.g] ? x.g : Object.keys(x.cm || {})[0];
    link.href = `${x.href}${g ? `${x.href.includes('?') ? '&' : '?'}g=${g}` : ''}`;
    $<HTMLElement>('[data-mp-colour]').textContent = x.colour;
    $<HTMLElement>('[data-mp-price]').innerHTML = `<bdi><span class="price" data-eur="${x.price}">${esc(fmt.format(x.price / 100))}</span><span class="unit">${esc(x.unit === 'piece' ? L.piece : L.perm)}</span></bdi>${x.was ? ` <s class="was"><bdi><span class="price" data-eur="${x.was}">${esc(fmt.format(x.was / 100))}</span></bdi></s> <span class="badge badge-offer">−${x.off} %</span>` : ''}${x.dst ? ` <span class="badge badge-dst">${esc(L.dst)}</span>` : ''}`;
    $<HTMLElement>('[data-mp-note]').textContent = x.unit === 'piece' ? L.noteP : L.noteM;
    const idea = onModel || x.kind.startsWith('idea-');
    mark.textContent = idea ? L.idea : x.kind === 'drawing' ? L.drawing : L.photo; mark.classList.toggle('mp-mark-real', !idea);
    paintBubble(x);
    // the words rise in, on the compositor (Web Animations: no class toggled, no layout forced to restart a CSS animation)
    if (!reduced()) for (const el of info.children) (el as HTMLElement).animate?.(RISE, { duration: 450, easing: 'ease-out' });
    dots().forEach((d, k) => d.setAttribute('aria-pressed', String(list[k] === x)));
    void refreshPrices(info);                                       // this panel's own price only, not every price of the page
    if (manual) live.textContent = `${x.name}${sep()}${x.colour}`;
  }
  /** Turn to list[to]: the spare face gets the next picture, then the panel revolves (or fades, for reduced motion). */
  async function go(to: number, dir: 1 | -1, manual: boolean, instant = false) {
    if (busy || !list.length) return;
    const k = ((to % list.length) + list.length) % list.length, x = list[k];
    if (x === shown) { i = k; schedule(); return; }
    busy = true; clearTimeout(timer); clearTimeout(pre); lastTurn = performance.now();
    // the picture takes over while the panel revolves (the turn gets the whole frame); the bolt comes back on the next fabric
    unbolt();
    // the next product starts on its fabric; the rotation was resting only for the model shown
    if (onModel) { onModel = false; set('user', false); }
    try {
      preload(x);
      const img = spare.querySelector('img')!;
      await Promise.race([img.decode().catch(() => undefined), wait(1600)]);
      if (instant || reduced()) {
        spare.className = 'mp-face f-front'; front.className = 'mp-face f-spare';
      } else {
        const right = (dir > 0) !== rtl;
        spare.className = `mp-face ${right ? 'f-right' : 'f-left'}`;
        // The quarter turn as Web Animations with their own first and last frames (round 1, 27 Dec 2026): transform and
        // opacity only, so the compositor runs it, and no layout is forced to make a CSS transition start (it was forced
        // twice a turn). The look is the one of the CSS it replaces: 950 ms, the old face dims under its shade as the new
        // one lights up.
        const deg = right ? -90 : 90, opt = { duration: TURN_MS, fill: 'forwards' } as const, at = (a: number) => `translateZ(-50cqw) rotateY(${a}deg)`;
        const anims = [
          spin.animate([{ transform: at(0) }, { transform: at(deg) }], { ...opt, easing: 'cubic-bezier(.62,0,.32,1)' }),
          front.animate([{ opacity: 1 }, { opacity: .3 }], { ...opt, easing: 'ease' }),
          front.animate([{ opacity: 0 }, { opacity: 1 }], { ...opt, easing: 'ease', pseudoElement: '::after' }),
          spare.animate([{ opacity: .3 }, { opacity: 1 }], { ...opt, easing: 'ease' }),
        ];
        // the words change halfway, when the new face takes the front
        window.setTimeout(() => { if (shown !== x) { shown = x; i = k; show(x, manual); } }, 420);
        await Promise.race([anims[0].finished.catch(() => undefined), wait(TURN_MS + 350)]);
        // the faces change places and the animations let go in one task: the next frame is the same picture, at rest
        spare.className = 'mp-face f-front'; front.className = 'mp-face f-spare';
        for (const a of anims) a.cancel();
      }
      front.setAttribute('aria-hidden', 'true'); spare.removeAttribute('aria-hidden');
      [front, spare] = [spare, front];
      if (shown !== x) { shown = x; i = k; show(x, manual); }
    } finally {
      busy = false;
      // the bubble was pressed during the turn: the product now in front shows its sewing idea
      if (onModel) { if (shown?.model) applyModel(); else { onModel = false; set('user', false); paintBubble(shown!); } }
      void paintBolt().catch(() => undefined);
      schedule();
    }
  }
  const running = () => list.length > 1 && !reduced() && !paused.hover && !paused.focus && !paused.hidden && !paused.user && !paused.away;
  function schedule() {
    clearTimeout(timer); clearTimeout(pre);
    if (!running() || busy) return;
    const since = performance.now() - lastTurn, full = secs * 1000, next = list[(i + 1) % list.length], ms = since < full ? Math.max(1200, full - since) : full;
    pre = window.setTimeout(() => preload(next), Math.max(0, ms - 2000));
    timer = window.setTimeout(() => void go(i + 1, 1, false), ms);
  }
  const set = (k: keyof typeof paused, v: boolean) => { if (paused[k] !== v) { paused[k] = v; schedule(); } };

  // buttons, dots, keys
  root.addEventListener('click', e => {
    const b = (e.target as Element).closest<HTMLButtonElement>('[data-mp-step],[data-mp-go]');
    if (!b) return;
    if (b.dataset.mpStep) void go(i + Number(b.dataset.mpStep), Number(b.dataset.mpStep) > 0 ? 1 : -1, true);
    else if (b.dataset.mpGo) { const n = Number(b.dataset.mpGo); void go(n, n >= i ? 1 : -1, true); }
  });
  root.querySelector('.mp-nav')?.addEventListener('keydown', e => {
    const k = (e as KeyboardEvent).key;
    if (k !== 'ArrowLeft' && k !== 'ArrowRight') return;
    e.preventDefault();
    const d = (k === 'ArrowRight') !== rtl ? 1 : -1;
    void go(i + d, d, true);
  });
  // no pause button (owner, 4 Dec 2026): a finger on the panel holds it for 8 s, so it never turns under a tap
  let touchHold = 0;
  root.addEventListener('pointerdown', e => { if (e.pointerType !== 'mouse') { set('hover', true); clearTimeout(touchHold); touchHold = window.setTimeout(() => set('hover', false), 8000); } });
  // rests while the visitor looks at it, works in it, in another tab, or scrolled away
  root.addEventListener('pointerenter', e => { if (e.pointerType === 'mouse') set('hover', true); });
  root.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse') set('hover', false); });
  root.addEventListener('focusin', () => set('focus', true));
  root.addEventListener('focusout', e => { if (!root.contains(e.relatedTarget as Node | null)) set('focus', false); });
  document.addEventListener('visibilitychange', () => set('hidden', document.hidden));
  if ('IntersectionObserver' in window) new IntersectionObserver(es => set('away', !es[es.length - 1].isIntersecting), { threshold: .15 }).observe(stage);
  // phones: swipe left or right to change the product (vertical scrolling stays the page's)
  let x0 = 0, y0 = 0, touch = false;
  stage.addEventListener('pointerdown', e => { touch = e.pointerType !== 'mouse'; x0 = e.clientX; y0 = e.clientY; });
  stage.addEventListener('pointerup', e => {
    if (!touch) return;
    const dx = e.clientX - x0, dy = e.clientY - y0;
    if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy) * 1.2) { const d = (dx < 0) !== rtl ? 1 : -1; void go(i + d, d, true); }
  });
  // only a real click that ends a swipe is cancelled: the bolt's own click on the picture (front.click(), clientX 0) is not one,
  // and cancelling it left a tap on the bolt dead on every phone (live check, 26 Dec 2026)
  stage.addEventListener('click', e => { if (e.isTrusted && touch && Math.abs(e.clientX - x0) > 10) e.preventDefault(); }, true);
  // a gentle tilt towards the mouse (desktop only, never for reduced motion)
  if (matchMedia('(hover: hover) and (pointer: fine)').matches) {
    let raf = 0, px = 0, py = 0;
    stage.addEventListener('pointermove', e => {
      if (e.pointerType !== 'mouse' || reduced()) return;
      const b = stage.getBoundingClientRect(); px = (e.clientX - b.left) / b.width - .5; py = (e.clientY - b.top) / b.height - .5;
      if (!raf) raf = requestAnimationFrame(() => { raf = 0; tilt.style.setProperty('--ry', `${(px * 9).toFixed(2)}deg`); tilt.style.setProperty('--rx', `${(-py * 6).toFixed(2)}deg`); });
    });
    stage.addEventListener('pointerleave', () => { tilt.style.removeProperty('--ry'); tilt.style.removeProperty('--rx'); });
  }

  /** The owner's live state: new rotation and speed; the product in front stays when it is still in the rotation. */
  const follow = (s: ShopState) => {
    secs = panelSecs(s);
    const next = panelList(items, s, seasonEvent(s.season, localDay())).map(y => y.x);
    if (next.map(y => y.id).join(' ') !== list.map(y => y.id).join(' ')) {
      list = next;
      const nav = root.querySelector('.mp-dots');
      if (nav) nav.innerHTML = list.length <= 12 ? list.map((y, k) => `<button type="button" class="mp-dot" data-mp-go="${k}" aria-label="${esc(`${y.name}${sep()}${y.colour}`)}" aria-pressed="${y === shown}"></button>`).join('') : '';
      root.querySelector<HTMLElement>('.mp-nav')?.toggleAttribute('hidden', list.length < 2);
      const k = list.indexOf(shown!);
      if (k >= 0) i = k; else { i = 0; void go(0, 1, false, true); return; }
    }
    schedule();
  };
  // the Déstockage (core/clearance.ts clearanceFor, the rule of the cards, the product page and the checkout): the colourway's
  // clearance price, its crossed-out price only when the server allowed one, and the « Déstockage » badge; back to the
  // baked price when it leaves (finisher review of 10 Dec 2026)
  const baked = new Map(data.items.map(x => [x, { price: x.price, was: x.was, off: x.off, normal: x.normal, until: x.until }]));
  const clear = (s: ShopState | null) => {
    let changed = false;
    for (const x of data.items) {
      const e = clearanceFor(s?.clearance, x.pid || x.id, x.vid);
      if (e) {
        if (x.dst && x.price === e.minor && x.was === e.was) continue;
        Object.assign(x, { dst: 1, price: e.minor, was: e.was, off: e.was ? Math.floor(((e.was - e.minor) * 100) / e.was) : undefined, normal: undefined, until: undefined });
        changed = true;
      } else if (x.dst) { Object.assign(x, baked.get(x)!); delete x.dst; changed = true; }
    }
    if (changed && shown) show(shown, false);
  };
  const s0 = current();
  clear(s0);
  if (s0) follow(s0); else schedule();
  onShop(s => { clear(s); follow(s); });
  // a real fabric withdrawn or wholly « Épuisé » since this build leaves the rotation (as the build leaves it out)
  void orderable().then(ok => { if (!ok) return; items = items.filter(ok); const s = current(); if (s) follow(s); }).catch(() => undefined);
}
/** Which home items a shopper can still order (null: nothing changed since this build). */
async function orderable(): Promise<((x: ShopItem) => boolean) | null> {
  const a = await (await import('./live-catalogue.ts')).liveAvailability();
  return a && ((x: ShopItem) => !x.real || a.get(x.pid || x.id) === true);
}

/** "Our favourites": the baked cards shown, hidden and ordered as the live state says, only while the row is off screen
 * (otherwise the next page shows it), so nothing the visitor is looking at moves. */
export function favourites(row: HTMLElement, panel: HTMLElement | null) {
  const data = panel && read(panel), list = row.querySelector<HTMLElement>('.favs');
  if (!data || !list) return;
  let items = data.items.map(asShop);
  const apply = (s: ShopState) => {
    const ids = favouriteList(items, s, seasonEvent(s.season, localDay())).map(x => x.id);
    const cells = [...list.querySelectorAll<HTMLElement>('[data-fav]')];
    if (!ids.length || cells.filter(c => !c.hidden).map(c => c.dataset.fav).join(' ') === ids.join(' ')) return;
    if (row.getBoundingClientRect().top < innerHeight && row.getBoundingClientRect().bottom > 0) return;
    for (const id of ids) { const c = cells.find(x => x.dataset.fav === id); if (c) { c.hidden = false; list.append(c); } }
    for (const c of cells) if (!ids.includes(c.dataset.fav!)) { c.hidden = true; list.append(c); }
    list.scrollLeft = 0;
  };
  const s0 = current();
  if (s0) apply(s0);
  onShop(s => apply(s));
  void orderable().then(ok => { if (!ok) return; items = items.filter(ok); const s = current(); if (s) apply(s); }).catch(() => undefined);
}
