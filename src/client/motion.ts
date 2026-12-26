// Motion on the storefront, all on the compositor: the 3D ring of fabric rolls on the home page and the
// moving announcement line. Drag (or the arrows) turns the ring; it pauses off screen and in a hidden tab,
// and stands still for people who ask for reduced motion.
import { refreshPrices } from './site.ts';
import { currentEvent } from './shop-state.ts';

const reduce = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
export const today = () => { const t = new Date(); return new URLSearchParams(location.search).get('day') || `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`; };
// the owner's season (html data-season, set before the first paint from GET /api/shop-state) wins over the calendar
export const activeEvent = () => currentEvent();

export function ticker() {
  const ev = activeEvent();
  document.querySelectorAll<HTMLElement>('[data-season-msg]').forEach(e => { e.hidden = e.dataset.ev !== ev; });
}

export async function hero(root: HTMLElement) {
  const canvas = root.querySelector<HTMLCanvasElement>('.dh-canvas')!, info = root.querySelector<HTMLAnchorElement>('.dh-info')!, still = root.querySelector<HTMLImageElement>('.dh-still')!;
  const items = [...(root.querySelector('template') as HTMLTemplateElement).content.children] as HTMLElement[], n = items.length;
  const label = (j: number) => { info.href = items[j].dataset.href || info.href; info.innerHTML = items[j].innerHTML; info.classList.remove('swap'); void info.offsetWidth; info.classList.add('swap'); refreshPrices(); };
  const still2d = () => { let k = 0; const set = (j: number) => { k = ((j % n) + n) % n; still.src = items[k].dataset.src || still.src; label(k); };
    root.querySelector('[data-dh-prev]')?.addEventListener('click', () => set(k - 1)); root.querySelector('[data-dh-next]')?.addEventListener('click', () => set(k + 1)); };
  const nav = navigator as Navigator & { connection?: { saveData?: boolean }; deviceMemory?: number };
  if (nav.connection?.saveData || (nav.deviceMemory && nav.deviceMemory < 2)) return still2d();
  const { drape } = await import('./drape.ts');
  const d = await drape(canvas, { fabrics: items.map(i => ({ src: i.dataset.src!, sheen: Number(i.dataset.sheen) || 0, velvet: 'velvet' in i.dataset })), aspect: .78, rep: 2.3, auto: 6500,
    onChange: label, onReady: () => root.classList.add('live') }).catch(() => null);
  if (!d) return still2d();
  root.querySelector('[data-dh-prev]')?.addEventListener('click', () => d.prev());
  root.querySelector('[data-dh-next]')?.addEventListener('click', () => d.next());
  let x0 = 0, y0 = 0;
  canvas.addEventListener('pointerdown', e => { x0 = e.clientX; y0 = e.clientY; root.classList.add('touched'); });
  canvas.addEventListener('pointerup', e => { const dx = e.clientX - x0; if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(e.clientY - y0)) { if ((dx < 0) === (document.dir !== 'rtl')) d.next(); else d.prev(); } });
}

// Cards lean towards the pointer (desktop only): a small 3D tilt that follows the mouse.
export function tilt() {
  if (!matchMedia('(hover: hover) and (pointer: fine)').matches || reduce()) return;
  let cur: HTMLElement | null = null;
  const off = () => { if (cur) { cur.classList.remove('tilting'); cur.style.removeProperty('--rx'); cur.style.removeProperty('--ry'); cur = null; } };
  document.addEventListener('pointermove', e => {
    const el = (e.target as Element).closest?.('.card, .tile, .materials a, .guide-card') as HTMLElement | null;
    if (el !== cur) off();
    if (!el) return;
    const r = el.getBoundingClientRect(), x = (e.clientX - r.left) / r.width - .5, y = (e.clientY - r.top) / r.height - .5;
    el.style.setProperty('--rx', `${(-y * 7).toFixed(2)}deg`); el.style.setProperty('--ry', `${(x * 9).toFixed(2)}deg`);
    el.classList.add('tilting'); cur = el;
  }, { passive: true });
  document.addEventListener('pointerleave', off);
}

/** Lists of cards (final test, 23 Dec 2026): each card of a fabric list rises in 3D as it enters the screen (styles/site.css,
 * lnRise). On a list of 132 cards every card carried that scroll animation at once, and a slow phone dropped to 8 frames a
 * second. Only the cards within about a screen of the viewport carry it now (class `near`); the others have none to compute. */
export function nearCards(root: ParentNode = document) {
  if (!('IntersectionObserver' in window)) return;
  const io = new IntersectionObserver(list => { for (const e of list) e.target.classList.toggle('near', e.isIntersecting); }, { rootMargin: '40% 0px 40% 0px' });
  const take = (g: Element) => { if (g.classList.contains('io')) return; g.classList.add('io'); for (const c of g.querySelectorAll(':scope > .card')) io.observe(c); };
  root.querySelectorAll('.grid').forEach(take);
  // a list redrawn by the filters or the search brings new cards: they are watched too
  new MutationObserver(ms => { for (const m of ms) for (const n of m.addedNodes) if (n instanceof Element && n.matches('.card') && n.parentElement?.classList.contains('io')) io.observe(n); }).observe(document.body, { childList: true, subtree: true });
}
