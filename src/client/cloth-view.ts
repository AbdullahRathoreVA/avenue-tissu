// « Le tissu de près » (round 1, 27 Dec 2026): a tap on the live 3D roll opens it full screen, to turn it freely and move
// the lamp. There is no second WebGL context and no canvas of its own here: the gallery's own section becomes the full-screen
// layer (class rg-inspect) and the roll's canvas, left where it is, grows with it. Fetched only when a roll is tapped.
// Honest: the same cloth (the colour's own tile) under a lamp that moves; a flat face keeps the tile's colour wherever the
// lamp is (bolt3d.ts BOLT_EXP), and nothing here claims how the cloth falls, weighs or stretches.
// 5b: the colours in thumb reach (a tap chooses through the page's own swatch) and « Comparer » (two colours share one roll,
// one light, one scale; a slider moves the edge). 5c: « Ma coupe », the piece drawn flat to scale with the page's own − + and
// add button mirrored, so the length rules, the total and the stock checks stay the page's (client/pdp.ts).
import { trap } from './trap.ts';
import { lay } from '../core/cut-plan.ts';

export interface ClothView {
  /** the gallery's section */ root: HTMLElement; canvas: HTMLCanvasElement;
  bolt: { turn(rad: number): void; home(): void; free(on: boolean): void; light(deg: number): void; split(tile: string | null, tileW?: number, tileH?: number, x?: number): void };
  /** « Le tissu de près : name, colour » */ title: string;
  labels: { close: string; left: string; right: string; light: string; colours?: string; compare?: string; split?: string; keep?: string; both?: string; cut?: string; folded?: string };
  /** the fabric's colours, in the page's order (5b); the one chosen is the checked swatch of the page */
  colours?: ViewColour[];
  /** the fabric's width as the page writes it (« 150 cm »), and in cm: « Ma coupe » shows only for fabric sold by the metre */
  width?: { text: string; cm: number };
  /** the longest continuous piece of a colour, in cm, live (client/pdp.ts): a longer cut is drawn with its break */
  longest?: (id: string) => number;
  /** « Photos du coloris »: closes the view and opens the pictures' viewer (client/viewer.ts) */
  photos?: { label: string; open(): void };
  /** puts the gallery back on its slide after the layer changed size */ realign(): void;
  /** gets the focus back (or, if a colour change redrew it, the slide's opener, else the track) */ returnTo?: HTMLElement | null;
}
export interface ViewColour { id: string; name: string; out: boolean; tile: { src: string; w: number; h: number } | null }
/** How far the lamp goes to each side, in degrees, and one press of ◀ or ▶ in radians. */
export const LAMP_DEG = 60, STEP = Math.PI / 8;
/** The tiles' pixels per cm (core/tryon.ts TILE_PX_PER_CM, pinned by tests/cloth-view.test.ts): the drawn piece wears its tile at the roll's scale. */
export const CUT_PX_PER_CM = 20;
const esc = (s: string) => s.replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`);
// The view's own styles come with this module (the page's stylesheet sits on its weight budget, and nothing here is needed
// before a tap). Three classes on the layer: it has to beat the desktop rule that makes the gallery sticky.
const CSS = `html.cv-open{overflow:hidden}
html.cv-open .buybar,html.cv-open .tabbar,html.cv-open .concierge-launch,html.cv-open .ev-timer,html.cv-open .suggest-lang{visibility:hidden}
.rg.gallery.rg-inspect{position:fixed;inset:0;z-index:96;display:grid;grid-template-columns:minmax(0,1fr);grid-template-rows:auto minmax(0,1fr) auto auto auto;column-gap:0;align-items:stretch;margin:0;padding:env(safe-area-inset-top) 0 calc(12px + env(safe-area-inset-bottom));background:var(--lin)}
.rg.gallery.rg-inspect>*{grid-column:1}
.rg.gallery.rg-inspect>.cv-head{grid-row:1}
.rg.gallery.rg-inspect>.rg-main{grid-row:2;display:grid;min-height:0}
.rg.gallery.rg-inspect>.cv-tools{grid-row:3}
.rg.gallery.rg-inspect>.cv-more{grid-row:4}
.rg.gallery.rg-inspect>.rg-note{display:block;grid-row:5;margin:6px 16px 0;text-align:center}
.rg.gallery.rg-inspect>.rg-more{display:none}
.rg.gallery.rg-inspect .rg-stage{width:100%;max-width:none;height:100%;aspect-ratio:auto;margin:0;border-radius:0}
.rg.gallery.rg-inspect .rg-track{overflow:hidden}
.rg.gallery.rg-inspect .rg-slide{cursor:grab;border-radius:0}
.rg.gallery.rg-inspect .rg-bar,.rg.gallery.rg-inspect .rg-thumbs,.rg.gallery.rg-inspect .rg-nav,.rg.gallery.rg-inspect .rg-3dhint,.rg.gallery.rg-inspect .rg-cvopen{display:none}
.cv-head{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:8px 8px 8px 16px}
.cv-title{margin:0;min-width:0;font:600 1rem/1.3 var(--sans);color:var(--encre);overflow-wrap:anywhere}
.cv-x,.cv-btn{flex:none;display:grid;place-items:center;width:44px;height:44px;padding:0;border:1px solid var(--toile);border-radius:50%;background:var(--ecru);color:var(--encre);font-size:1.125rem;line-height:1;cursor:pointer;touch-action:manipulation}
.cv-tools{display:flex;align-items:center;justify-content:center;gap:12px;padding:10px 16px 0}
.cv-light{display:grid;gap:2px;flex:1;max-width:320px;text-align:center;font:600 .8125rem/1.3 var(--sans);color:var(--encre)}
.cv-light input{width:100%;height:28px;margin:0;accent-color:var(--at-burgundy)}
.cv-more{display:grid;grid-template-columns:minmax(0,1fr);gap:8px;padding:8px 16px 0;font:500 .8125rem/1.3 var(--sans);color:var(--encre)}
.cv-tray{display:flex;flex:1;min-width:0;gap:6px;overflow-x:auto;padding:3px;scrollbar-width:none}
.cv-chip{flex:none;width:40px;height:40px;padding:0;border:1px solid var(--toile);border-radius:50%;background:var(--c,#ccc) center/cover;cursor:pointer;touch-action:manipulation}
.cv-chip[aria-checked=true]{box-shadow:0 0 0 2px var(--lin),0 0 0 4px var(--at-burgundy)}
.cv-chip.cv-b{box-shadow:0 0 0 2px var(--lin),0 0 0 4px var(--at-gold,#b8893b)}
.cv-chip.cv-out{opacity:.45}
.cv-row{display:flex;align-items:center;gap:8px}
.cv-row[hidden]{display:none}
.cv-pill{flex:none;white-space:nowrap;min-height:40px;padding:0 14px;border:1px solid var(--toile);border-radius:999px;background:var(--ecru);color:var(--encre);font:600 .8125rem/1 var(--sans);cursor:pointer;touch-action:manipulation}
.cv-pill[aria-pressed=true]{background:var(--at-burgundy);border-color:var(--at-burgundy);color:#fff}
.cv-row input[type=range]{flex:1;min-width:120px;height:28px;margin:0;accent-color:var(--at-burgundy)}
.cv-cut{display:flex;align-items:center;gap:10px}
.cv-cut p{flex:0 1 auto;margin:0}
.cv-fit{flex:1;min-width:48px;height:36px;display:flex;align-items:center}
.cv-piece{position:relative;flex:none;border-radius:2px;background:var(--c,#ccc) 0 0/var(--bs) repeat;box-shadow:0 1px 3px rgb(0 0 0/.18)}
.cv-piece i{position:absolute;top:0;bottom:0;width:1px;background:rgb(255 255 255/.85);box-shadow:0 0 0 .5px rgb(0 0 0/.35)}
.cv-piece s{position:absolute;top:-1px;bottom:-1px;inset-inline-end:-1px;border:1px dashed var(--encre);border-inline-start:3px solid var(--lin);text-decoration:none}
.cv-warn{display:grid;gap:4px;margin:0}.cv-warn[hidden],.cv-warn [hidden]{display:none}
.cv-warn p{margin:0;color:var(--garance,#8a1c2b)}
.cv-check{display:flex;align-items:center;gap:8px;min-height:40px}.cv-check input{width:20px;height:20px;margin:0;accent-color:var(--at-burgundy)}
.cv-head [data-cv-photos]{margin-inline-start:auto}
.cv-buy{display:flex;align-items:center;gap:8px}
.cv-buy .btn{flex:1;min-width:0;min-height:44px;white-space:nowrap}
/* one line at phone width (viewer test, 28 Dec 2026: « Ajouter au / panier » under a lone « · » on an iPhone 14 Pro) */
@media(max-width:419px){.cv-buy .btn{padding-inline:10px;font-size:.9375rem}.cv-buy .btn .ic{display:none}}
.cv-x:focus-visible,.cv-btn:focus-visible,.cv-light input:focus-visible,.cv-chip:focus-visible,.cv-pill:focus-visible,.cv-row input:focus-visible,.cv-check input:focus-visible{outline:2px solid var(--at-burgundy);outline-offset:2px}
@media(min-width:960px){.cv-buy .btn{white-space:nowrap}.rg.gallery.rg-inspect{grid-template-columns:minmax(0,1fr) 420px;grid-template-rows:auto minmax(0,1fr) auto auto}.rg.gallery.rg-inspect>.cv-head{grid-column:1/-1}.rg.gallery.rg-inspect>.rg-main{grid-column:1;grid-row:2/4}.rg.gallery.rg-inspect>.cv-tools{grid-column:2;grid-row:2;align-self:end;padding:0 24px}.rg.gallery.rg-inspect>.cv-more{grid-column:2;grid-row:3;align-self:start;padding:16px 24px 0}.rg.gallery.rg-inspect>.rg-note{grid-column:2;grid-row:4;margin:0 24px 24px}}`;
const styles = () => { if (document.getElementById('cv-css')) return; const s = document.createElement('style'); s.id = 'cv-css'; s.textContent = CSS; document.head.append(s); };
let shut: (() => void) | null = null;
/** Is the close view open? */
export const clothViewOpen = () => !!shut;
/** Opens the close view; returns the function that closes it (also called by Esc, ×, and the back button). */
export function openClothView(o: ClothView): () => void {
  if (shut) return shut;
  const { root } = o, html = document.documentElement, rtl = html.dir === 'rtl';
  styles();
  const head = document.createElement('div'), tools = document.createElement('div');
  head.className = 'cv-head'; tools.className = 'cv-tools';
  head.innerHTML = `<p class="cv-title" id="cv-title">${esc(o.title)}</p>${o.photos ? `<button type="button" class="cv-x" data-cv-photos aria-haspopup="dialog" aria-label="${esc(o.photos.label)}" title="${esc(o.photos.label)}"><svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="2"/><path d="m4 18 5-5 4 4 3-3 4 4"/></svg></button>` : ''}<button type="button" class="cv-x" data-cv-close aria-label="${esc(o.labels.close)}">×</button>`;
  // ◀ and ▶ turn the roll without a drag; the lamp's slider is the scene's own left and right, in every language
  tools.innerHTML = `<button type="button" class="cv-btn" data-cv-turn="-1" aria-label="${esc(o.labels.left)}">◀</button>`
    + `<label class="cv-light"><span>${esc(o.labels.light)}</span><input type="range" min="${-LAMP_DEG}" max="${LAMP_DEG}" step="5" value="0" dir="ltr" data-cv-light></label>`
    + `<button type="button" class="cv-btn" data-cv-turn="1" aria-label="${esc(o.labels.right)}">▶</button>`;
  const more = document.createElement('div'); more.className = 'cv-more';
  const L = o.labels, cols = (o.colours || []).filter(c => c.tile), page = document.querySelector<HTMLFormElement>('form[data-buy]') || document;
  const pageAdd = page.querySelector<HTMLButtonElement>('button[data-add]'), qty = page.querySelector<HTMLInputElement>('#qty');
  const chosen = () => page.querySelector<HTMLInputElement>('input[name=variant]:checked')?.value || cols[0]?.id || '';
  const byId = (id: string) => cols.find(c => c.id === id);
  // the colours: each chip wears its own tile; a sold-out colour is marked and can be compared, never chosen
  const tray = cols.length > 1 ? `<div class="cv-row"><div class="cv-tray" role="radiogroup" aria-label="${esc(L.colours || '')}">${cols.map(c => `<button type="button" class="cv-chip${c.out ? ' cv-out' : ''}" role="radio" aria-checked="false" data-cv-id="${esc(c.id)}" title="${esc(c.name)}" aria-label="${esc(c.name)}"${c.out ? ' aria-disabled="true"' : ''} style="background-image:url('${esc(c.tile!.src)}')"></button>`).join('')}</div>`
    + `<button type="button" class="cv-pill" aria-pressed="false" data-cv-compare>${esc(L.compare || '')}</button></div>`
    + `<div class="cv-row" data-cv-pair hidden><input type="range" min="-20" max="20" step="1" value="0" dir="ltr" aria-label="${esc(L.split || '')}" data-cv-split><button type="button" class="cv-pill" data-cv-keep></button></div>` : '';
  // « Ma coupe »: the page's length, its own − + and its own add button (with its total), mirrored
  const cutOn = !!(o.width && qty && pageAdd && page.querySelector('[data-step]'));
  const lenNow = () => document.querySelector('.buybar [data-bb-len]')?.innerHTML || '';   // the bar sits outside the form
  // past the colour's longest piece the page asks to accept several pieces: its own words and its own box, mirrored here
  const splitBox = page.querySelector<HTMLElement>('[data-split]'), splitIn = splitBox?.querySelector<HTMLInputElement>('input[name=split]'), noCont = page.querySelector<HTMLElement>('[data-nocont]');
  const warn = cutOn ? `<div class="cv-warn" data-cv-warn hidden><p data-cv-nocont></p>${splitIn ? `<label class="cv-check" data-cv-check><input type="checkbox" data-cv-split-ok> <span>${esc(splitBox!.textContent!.trim())}</span></label>` : ''}</div>` : '';
  const cut = cutOn ? `<div class="cv-cut"><p><b>${esc(L.cut || '')}</b>${document.documentElement.lang === 'fr' ? ' : ' : ': '}<bdi>${esc(o.width!.text)} × <span data-bb-len>${lenNow()}</span></bdi> <span data-cv-folded></span></p><div class="cv-fit"><div class="cv-piece" aria-hidden="true"></div></div></div>`
    + `<div class="cv-buy"><button type="button" class="cv-btn" data-cv-step="-1" aria-label="−">−</button><button type="button" class="cv-btn" data-cv-step="1" aria-label="+">+</button><button type="button" class="btn btn-primary" data-cv-add>${pageAdd!.innerHTML}</button></div>` : '';
  more.innerHTML = tray + cut.replace('<div class="cv-buy">', `${warn}<div class="cv-buy">`) + `<p class="sr" aria-live="polite" data-cv-live></p>`;
  root.prepend(head); root.append(tools, more);
  const live = more.querySelector<HTMLElement>('[data-cv-live]')!, say = (m: string) => { live.textContent = m; };
  const titleEl = head.querySelector<HTMLElement>('#cv-title')!, nm0 = byId(chosen())?.name || '', base = nm0 && o.title.endsWith(nm0) ? o.title.slice(0, -nm0.length) : '';
  let b: ViewColour | null = null;                                    // the colour on the roll's right part while comparing
  const paint = () => {
    const id = chosen();
    // a radio group: one Tab stop (the checked chip), the arrows, Home and End move along it (keys below)
    more.querySelectorAll<HTMLElement>('.cv-chip').forEach(ch => { const on = ch.dataset.cvId === id; ch.setAttribute('aria-checked', String(on)); ch.tabIndex = on ? 0 : -1; ch.classList.toggle('cv-b', !!b && ch.dataset.cvId === b.id); });
    const c = byId(id); if (c && base) titleEl.textContent = base + c.name;
    const keep = more.querySelector<HTMLButtonElement>('[data-cv-keep]'); if (keep && b) { keep.textContent = (L.keep || '{colour}').replace('{colour}', b.name); keep.disabled = b.out; }
    if (!cutOn) return;
    const piece = more.querySelector<HTMLElement>('.cv-piece')!, q = Math.round(parseFloat(qty!.value.replace(',', '.')) * 100) || 100, tile = c?.tile;
    const plan = lay(o.width!.cm, q, Math.max(48, more.querySelector<HTMLElement>('.cv-fit')!.clientWidth || 160), 36);
    piece.style.width = `${plan.lengthPx}px`; piece.style.height = `${plan.widthPx}px`;
    if (tile) { piece.style.backgroundImage = `url('${tile.src}')`; piece.style.setProperty('--bs', `${tile.w / CUT_PX_PER_CM * plan.scale}px ${tile.h / CUT_PX_PER_CM * plan.scale}px`); }
    // longer than the colour's longest piece: the first piece is that longest one (the cut is spread over rolls from the
    // longest down, core/inventory.ts allocate), then a break, and the rest dashed: it comes in one piece or more
    const longest = o.longest?.(id) ?? 0, broken = longest > 0 && q > longest;
    piece.innerHTML = plan.ticks.map(x => `<i style="inset-inline-start:${x.toFixed(1)}px"></i>`).join('') + (broken && longest < plan.shownCm ? `<s data-cv-break style="inset-inline-start:${(longest * plan.scale).toFixed(1)}px"></s>` : '');
    const w = more.querySelector<HTMLElement>('[data-cv-warn]'), nc = noCont && !noCont.hidden ? noCont.textContent || '' : '';
    if (w) {
      w.hidden = !broken && !nc;
      const ncEl = w.querySelector<HTMLElement>('[data-cv-nocont]')!; ncEl.textContent = nc; ncEl.hidden = !nc;
      const chk = w.querySelector<HTMLElement>('[data-cv-check]'), box = w.querySelector<HTMLInputElement>('[data-cv-split-ok]');
      if (chk && box && splitIn) { chk.hidden = !splitBox || splitBox.hidden; box.checked = splitIn.checked; }
    }
    more.querySelector<HTMLElement>('[data-cv-folded]')!.textContent = plan.foldedM > 0 ? (L.folded || '+ {n} m').replace('{n}', String(plan.foldedM)) : '';
    const add = more.querySelector<HTMLButtonElement>('[data-cv-add]'); if (add) add.disabled = pageAdd!.disabled;
  };
  const compare = (on: boolean) => {
    const btn = more.querySelector<HTMLElement>('[data-cv-compare]'), pair = more.querySelector<HTMLElement>('[data-cv-pair]'), r = more.querySelector<HTMLInputElement>('[data-cv-split]');
    if (!btn || !pair || !r) return;
    if (on) { const i = cols.findIndex(c => c.id === chosen()); b = cols[(i + 1) % cols.length]; if (!b || b.id === chosen()) { b = null; return; } r.value = '0'; o.bolt.split(b.tile!.src, b.tile!.w, b.tile!.h, 0); say((L.both || '{a} {b}').replace('{a}', byId(chosen())?.name || '').replace('{b}', b.name)); }
    else { b = null; o.bolt.split(null); }
    btn.setAttribute('aria-pressed', String(on && !!b)); pair.hidden = !b; paint();
  };
  const choose = (id: string) => {
    const r = page.querySelector<HTMLInputElement>(`input[name=variant][value="${window.CSS.escape(id)}"]`);
    if (!r || r.disabled || r.checked) return;
    if (b) compare(false);
    r.click();                                                       // the page's own colour change (names, price, stock, the roll's cloth)
    o.realign();                                                     // the slides were drawn again: back to the roll
    say(byId(id)?.name || ''); paint();
  };
  paint();
  root.classList.add('rg-inspect'); html.classList.add('cv-open');
  root.setAttribute('role', 'dialog'); root.setAttribute('aria-modal', 'true'); root.setAttribute('aria-labelledby', 'cv-title');
  const touch = o.canvas.style.touchAction;
  o.canvas.style.touchAction = 'none';                              // the page behind is locked, so a finger on the roll only turns it
  o.bolt.free(true);
  o.realign();
  const release = trap(root);
  const onClick = (e: Event) => {
    const el = (e.target as Element).closest<HTMLElement>('[data-cv-close],[data-cv-turn],[data-cv-id],[data-cv-compare],[data-cv-keep],[data-cv-step],[data-cv-add],[data-cv-split-ok],[data-cv-photos]');
    if (!el) return;
    e.stopPropagation();
    const d = el.dataset;
    if (d.cvTurn) o.bolt.turn(Number(d.cvTurn) * (rtl ? -1 : 1) * STEP);
    else if (d.cvId) { const c = byId(d.cvId); if (!c) return; if (b) { if (c.id !== chosen()) { b = c; const r = more.querySelector<HTMLInputElement>('[data-cv-split]')!; o.bolt.split(c.tile!.src, c.tile!.w, c.tile!.h, Number(r.value)); say((L.both || '{a} {b}').replace('{a}', byId(chosen())?.name || '').replace('{b}', c.name)); paint(); } } else if (!c.out) choose(c.id); }
    else if (el.matches('[data-cv-compare]')) compare(!b);
    else if (el.matches('[data-cv-keep]')) { if (b && !b.out) choose(b.id); }
    else if (d.cvStep) { page.querySelector<HTMLButtonElement>(`[data-step="${Number(d.cvStep) > 0 ? 1 : -1}"]`)?.click(); paint(); say(document.querySelector('.buybar [data-bb-len]')?.textContent || ''); }
    else if (el.matches('[data-cv-add]')) { pageAdd?.click(); paint(); }
    else if (el.matches('[data-cv-split-ok]')) { if (splitIn && splitIn.checked !== (el as HTMLInputElement).checked) splitIn.click(); paint(); }   // the box has toggled already: the page's own follows
    else if (el.matches('[data-cv-photos]')) {
      // the view leaves its history entry first, then the viewer adds its own (its back button closes it, not this page)
      const open = o.photos!.open, mine = (history.state as { clothView?: number } | null)?.clothView;
      done(false);
      if (mine) { addEventListener('popstate', () => open(), { once: true }); history.back(); } else open();
    }
    else done(true);
  };
  const onInput = (e: Event) => { const r = e.target as HTMLInputElement; if (r.matches('[data-cv-light]')) o.bolt.light(Number(r.value)); else if (r.matches('[data-cv-split]') && b) o.bolt.split(b.tile!.src, b.tile!.w, b.tile!.h, Number(r.value)); };
  // the page changed (a colour chosen here or by the page, a length, the basket): the view says it again
  const onPage = () => paint();
  page.addEventListener('change', onPage); document.addEventListener('linore:cart', onPage);
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); done(true); return; }
    // the colours: Arrow keys (mirrored in Arabic), Home and End move to a chip and press it, as a radio group does
    const ch = (e.target as Element | null)?.closest?.('.cv-chip') as HTMLElement | null;
    if (!ch || !more.contains(ch)) return;
    const all = [...more.querySelectorAll<HTMLElement>('.cv-chip')], k = all.indexOf(ch), fw = e.key === 'ArrowDown' || e.key === (rtl ? 'ArrowLeft' : 'ArrowRight'), bw = e.key === 'ArrowUp' || e.key === (rtl ? 'ArrowRight' : 'ArrowLeft');
    const to = e.key === 'Home' ? 0 : e.key === 'End' ? all.length - 1 : fw ? (k + 1) % all.length : bw ? (k - 1 + all.length) % all.length : -1;
    if (to < 0) return;
    e.preventDefault(); e.stopPropagation();
    all.forEach((x, i) => { x.tabIndex = i === to ? 0 : -1; });
    all[to].focus(); all[to].click();
  };
  const onSize = () => o.realign();
  const onPop = () => done(false);
  root.addEventListener('click', onClick, true); root.addEventListener('input', onInput); document.addEventListener('keydown', onKey, true);
  addEventListener('resize', onSize); addEventListener('popstate', onPop);
  // the back button (or the back gesture) closes the view
  history.pushState({ ...(history.state || {}), clothView: 1 }, '');
  let closed = false;
  function done(back: boolean) {
    if (closed) return;
    closed = true; shut = null;
    root.removeEventListener('click', onClick, true); root.removeEventListener('input', onInput); document.removeEventListener('keydown', onKey, true);
    page.removeEventListener('change', onPage); document.removeEventListener('linore:cart', onPage);
    if (b) { b = null; o.bolt.split(null); }
    removeEventListener('resize', onSize); removeEventListener('popstate', onPop);
    release();
    head.remove(); tools.remove(); more.remove();
    root.classList.remove('rg-inspect'); html.classList.remove('cv-open');
    root.removeAttribute('role'); root.removeAttribute('aria-modal'); root.removeAttribute('aria-labelledby');
    o.canvas.style.touchAction = touch;
    o.bolt.light(0); o.bolt.free(false);
    o.realign();
    (o.returnTo?.isConnected ? o.returnTo : root.querySelector<HTMLElement>('[data-rg-open]') || root.querySelector<HTMLElement>('.rg-track'))?.focus({ preventScroll: true });
    if (back && (history.state as { clothView?: number } | null)?.clothView) history.back();
  }
  head.querySelector<HTMLElement>('[data-cv-close]')!.focus({ preventScroll: true });
  return shut = () => done(true);
}
