// The season's falling particles over the whole site (owner, 4 Dec 2026 ~11:55 PKT: « the light 3D snow that fell over the
// whole website before was lovely: bring it back; every season its own »): snow with depth at Christmas, rose petals and
// small hearts from 14 days before Valentine's Day, twinkling stars and small lanterns in Ramadan, gold sparkles at the
// Eids, nothing otherwise (config/season-look.ts particlesOn). One layer that never takes a tap, under the dialogs and the
// cookie banner; light (32 particles on phones, 56 on wide screens); every particle is one looping element.animate() of
// transform and opacity, so it runs on the compositor (as Trendify's hero ring does), paused while the tab is hidden;
// none for reduced motion, Save-Data, the checkout, or a season the owner switched off. No pause button (owner's order).
import { particlesOn, type Particles } from '../config/season-look.ts';
import type { EventId } from '../config/events.ts';
import { current, currentEvent } from './shop-state.ts';
import { clockOf } from '../core/countdown.ts';

const svg = (inner: string, vb = '0 0 24 24') => `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' viewBox='${vb}'>${inner}</svg>`)}")`;
/** The shapes, in the shop's colours only. */
const PETAL = [svg("<path d='M12 2c6 4 8 11 0 20C4 13 6 6 12 2z' fill='#D29289'/><path d='M12 5c3 3 4 8 0 14' fill='none' stroke='#EAC7BB' stroke-width='1.2'/>"), svg("<path d='M12 2c6 4 8 11 0 20C4 13 6 6 12 2z' fill='#EAC7BB'/>")];
const HEART = svg("<path d='M12 21s-8-5-8-11a4.5 4.5 0 0 1 8-2.8A4.5 4.5 0 0 1 20 10c0 6-8 11-8 11z' fill='#692B2A'/>");
const STAR = svg("<path d='M12 1l2.2 8.8L23 12l-8.8 2.2L12 23l-2.2-8.8L1 12l8.8-2.2z' fill='#D4A265'/>");
const LANTERN = svg("<path d='M11 1h2v3h-2z' fill='#D4A265'/><path d='M7 4h10l1.5 3h-13z' fill='#D4A265'/><path d='M6.5 7h11l-1 12h-9z' fill='#692B2A'/><path d='M10 9h4l-.5 8h-3z' fill='#F4E4D8'/><path d='M6 19h12l-1.5 3h-9z' fill='#D4A265'/>");

/** How many fall: fewer on phones. */
export const countFor = (kind: Particles, width: number) => { const phone = width < 720; return kind === 'snow' ? (phone ? 32 : 56) : kind === 'petals' ? (phone ? 24 : 38) : (phone ? 22 : 34); };

export function startParticles(kind: Particles, doc: Document = document): Animation[] {
  const layer = doc.createElement('div');
  layer.className = `fx-layer fx-${kind}`; layer.setAttribute('aria-hidden', 'true');
  const n = countFor(kind, innerWidth), anims: Animation[] = [];
  const rnd = (a: number, b: number) => a + Math.random() * (b - a);
  for (let i = 0; i < n; i++) {
    const p = doc.createElement('i'), z = Math.random(); // depth: 0 far, 1 near
    let size: number, dur: number, sway: number, spin = 0, twinkle = false;
    if (kind === 'snow') {
      size = 2.5 + z * 7; dur = 18 - z * 9; sway = 10 + z * 30;
      p.className = z > .78 ? 'fx-s near' : 'fx-s';
    } else if (kind === 'petals') {
      const heart = i % 4 === 0;
      size = (heart ? 9 : 11) + z * 9; dur = 16 - z * 6; sway = 30 + z * 40; spin = rnd(-300, 300);
      p.style.backgroundImage = heart ? HEART : PETAL[i % 2];
    } else {
      const lantern = kind === 'stars' && i % 6 === 0;
      size = lantern ? 14 + z * 8 : 5 + z * 8; dur = lantern ? 26 - z * 6 : 22 - z * 8; sway = lantern ? 14 : 18; twinkle = !lantern;
      p.style.backgroundImage = lantern ? LANTERN : STAR;
    }
    const x = rnd(0, 100), op = kind === 'snow' ? .5 + z * .45 : .7 + z * .3;
    Object.assign(p.style, { left: `${x}%`, width: `${size}px`, height: `${size}px` });
    const fall = (f: number, dx: number, r: number, o: number) => ({ transform: `translate3d(${dx.toFixed(1)}px, calc(${(f * 112 - 6).toFixed(1)}vh), 0) rotate(${r.toFixed(0)}deg)`, opacity: o });
    const kf = [0, .25, .5, .75, 1].map((f, j) => fall(f, Math.sin(j * Math.PI / 2) * sway, spin * f, twinkle && j % 2 ? op * .35 : op));
    layer.append(p);
    anims.push(p.animate(kf, { duration: dur * 1000, iterations: Infinity, delay: -rnd(0, dur * 1000), easing: 'linear' }));
  }
  doc.body.append(layer);
  doc.addEventListener('visibilitychange', () => { for (const a of anims) { if (doc.hidden) a.pause(); else a.play(); } });
  return anims;
}

/** Start the season's particles after the page has loaded and gone quiet, where they may fall. */
export function initParticles() {
  const page = document.documentElement.dataset.page || '';
  const nav = navigator as Navigator & { connection?: { saveData?: boolean } };
  if (page === 'checkout' || matchMedia('(prefers-reduced-motion: reduce)').matches || nav.connection?.saveData || !('animate' in Element.prototype)) return;
  const ev = currentEvent() as EventId | null, kind = particlesOn(ev, clockOf(location.search, Date.now()).day);
  if (!ev || !kind || (current()?.particlesOff || []).includes(ev) || document.querySelector('.fx-layer')) return;
  const go = () => startParticles(kind);
  const idle = (window as Window & { requestIdleCallback?: (f: () => void, o?: { timeout: number }) => number }).requestIdleCallback;
  const later = () => idle ? idle(go, { timeout: 2500 }) : window.setTimeout(go, 1200);
  if (document.readyState === 'complete') later(); else addEventListener('load', later, { once: true });
}
