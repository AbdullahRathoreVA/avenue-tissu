// Colours made for a thumb (round 1, 27 Dec 2026). A finger pressed on a colour raises a bubble above it with that colour's
// own cloth and its name; sliding sideways moves the bubble from colour to colour and, after a short rest, the 3D roll tries
// the colour under the finger; lifting chooses it. A plain tap chooses as before, and a move up or down scrolls the page and
// chooses nothing (the colours' box has touch-action: pan-y, so the browser keeps the scroll). The mouse keeps its own
// hover try-on (client/pdp.ts); the keyboard keeps the radio group.
// Honest: the bubble and the roll show the colour's own picture and tile from the page's data, never a drawn colour.
export interface ColourTry {
  /** try this colour on the 3D roll (null: put the chosen one back); only called where the roll may show it */ preview(id: string | null): void;
  /** may the roll try a colour now? (3D on, movement allowed, the roll at least half on screen) */ canTry(): boolean;
}
/** A sideways move of this many px (and more sideways than up or down) makes the press a slide. */
export const LOCK_PX = 8;
/** The bubble shows after this long on a colour, or at once on a slide; the roll tries a colour after this rest on it. */
export const PRESS_MS = 120, REST_MS = 150;
/** New colours tried on the roll in one slide, at most (each is one tile to fetch). */
export const TRIES = 3;

// the bubble's styles come with this module (the page's stylesheet sits on its weight budget)
const CSS = `.sw-loupe{position:fixed;z-index:70;inset-block-start:0;left:0;width:96px;border-radius:16px;overflow:hidden;background:var(--ecru);color:var(--encre);box-shadow:0 12px 30px -10px rgba(34,30,26,.5),0 0 0 1px var(--toile);pointer-events:none;text-align:center;font:600 .75rem/1.25 var(--sans);will-change:transform}
.sw-loupe i{display:block;width:96px;height:96px;background:linear-gradient(135deg,var(--c) 55%,var(--c2) 55%);background-size:cover;background-position:center}
.sw-loupe b{display:block;padding:4px 6px 5px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}`;

export function colourTry(box: HTMLElement, o: ColourTry): void {
  const loupe = box.querySelector<HTMLElement>('.sw-loupe');
  if (!loupe || box.dataset.try) return;
  box.dataset.try = '1';
  if (!document.getElementById('sw-css')) { const s = document.createElement('style'); s.id = 'sw-css'; s.textContent = CSS; document.head.append(s); }
  loupe.innerHTML = '<i></i><b></b>';
  const pic = loupe.firstElementChild as HTMLElement, word = loupe.lastElementChild as HTMLElement;
  type Sw = HTMLLabelElement;
  const idOf = (l: Sw | null) => l?.querySelector<HTMLInputElement>('input[name=variant]') || null;
  const swAt = (x: number, y: number) => { const el = document.elementFromPoint(x, y); return el && box.contains(el) ? el.closest<Sw>('label.sw') : null; };
  let press: { id: number; x: number; y: number; lock: boolean; sw: Sw | null } | null = null;
  let slid = false, timer = 0, rest = 0, raf = 0, at = [0, 0], tried = false, fresh = 0;
  const seen = new Set<string>();
  const show = (l: Sw | null, x: number, y: number) => {
    if (!l) { loupe.hidden = true; return; }
    const span = l.querySelector<HTMLElement>('span'), name = l.querySelector('.sr')?.textContent || '';
    if (word.textContent !== name) { pic.style.cssText = span?.getAttribute('style') || ''; word.textContent = name; }
    // above the finger, kept inside the screen; placed with a transform only (no layout)
    const w = 96, vx = Math.min(Math.max(x - w / 2, 6), innerWidth - w - 6), vy = Math.max(6, y - 150);
    loupe.style.transform = `translate3d(${Math.round(vx)}px,${Math.round(vy)}px,0)`;
    loupe.hidden = false;
  };
  const end = () => { clearTimeout(timer); clearTimeout(rest); if (raf) cancelAnimationFrame(raf); raf = 0; loupe.hidden = true; press = null; };
  const back = () => { if (tried) { tried = false; o.preview(null); } };
  box.addEventListener('pointerdown', e => {
    if (e.pointerType === 'mouse' || !e.isPrimary) return;
    const l = (e.target as Element).closest<Sw>('label.sw');
    if (!l) return;
    end(); slid = false; fresh = 0;
    press = { id: e.pointerId, x: e.clientX, y: e.clientY, lock: false, sw: l };
    timer = window.setTimeout(() => { if (press) show(press.sw, press.x, press.y); }, PRESS_MS);
  });
  box.addEventListener('pointermove', e => {
    if (!press || e.pointerId !== press.id) return;
    const dx = e.clientX - press.x, dy = e.clientY - press.y;
    if (!press.lock) {
      if (Math.abs(dx) < LOCK_PX || Math.abs(dx) <= Math.abs(dy)) return;
      press.lock = slid = true;
      try { box.setPointerCapture(e.pointerId); } catch { /* the finger is already gone */ }
    }
    at = [e.clientX, e.clientY];
    if (raf) return;
    // the colour under the finger is looked up once a frame, not once an event
    raf = requestAnimationFrame(() => {
      raf = 0;
      if (!press) return;
      const l = swAt(at[0], at[1]);
      show(l, at[0], at[1]);
      if (l === press.sw) return;
      press.sw = l; clearTimeout(rest);
      const r = idOf(l);
      if (!r || r.disabled) return;
      rest = window.setTimeout(() => {
        if (!press || press.sw !== l || !o.canTry()) return;
        if (!seen.has(r.value)) { if (fresh >= TRIES) return; fresh++; seen.add(r.value); }
        tried = true; o.preview(r.checked ? null : r.value);
      }, REST_MS);
    });
  });
  box.addEventListener('pointerup', e => {
    if (!press || e.pointerId !== press.id) return;
    const was = press, l = was.lock ? swAt(e.clientX, e.clientY) : null;
    end();
    if (!was.lock) return;                                          // a plain tap: the label's own click chooses, as before
    const r = idOf(l);
    // lifted on a colour that can be chosen: it is chosen, with one change event; anywhere else the roll goes back
    if (r && !r.disabled && !r.checked) { tried = false; r.checked = true; r.dispatchEvent(new Event('change', { bubbles: true })); } else back();
  });
  box.addEventListener('pointercancel', e => { if (press && e.pointerId === press.id) { end(); back(); } });   // the page took the move (a scroll)
  // the click that ends a slide chooses nothing more; only that one, and only a real one (a script's click is not a slide)
  box.addEventListener('click', e => { if (slid && e.isTrusted) { e.preventDefault(); e.stopPropagation(); } slid = false; }, true);
  box.addEventListener('contextmenu', e => { if (press) e.preventDefault(); });   // no long-press menu over a colour being pressed
}
