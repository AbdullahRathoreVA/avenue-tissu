// Product page 3D (WS6): the dress form of tryon3d.ts wearing this fabric, in the chosen colourway.
// - "See it in 3D" opens it full size (dialog): the link in the drawn samples' views row, and a button added to the
//   picture gallery of the fabrics that have pictures. Its colour chips choose the page's colourway too.
// - The "Draped 3D" view of the drawn samples shows it in the picture frame (inline()); the page's swatches dress it.
// Everything comes from the page's own product JSON (data-product), so any product page works the same way; the
// viewer itself (tryon3d.ts) loads only when one of these is used.
import { lang } from './store.ts';
import { tryOnVariant, wearable, sheenOf, type Cloth, type TryOnMediaIn } from '../core/tryon.ts';
import type { TryOn, TryOnFabric, Garment } from './tryon3d.ts';
import { tier } from './tier.ts';

type Tf = (k: string, v?: Record<string, string | number>) => string;
export interface PdpVariant { id: string; colour: string; cn?: string; hex?: string; media?: TryOnMediaIn[] }
export interface PdpProduct { id: string; name: string; material: string; sheen?: number; cloth?: Cloth; variants: PdpVariant[] }

/** What the form wears on a product page: the page's colourways, named as the page names them. */
export const fabricOf = (p: PdpProduct, t: Tf): TryOnFabric => ({ title: p.name, sheen: sheenOf(p.sheen), ...(p.cloth ? { cloth: p.cloth } : {}), variants: p.variants.map(v => tryOnVariant(v, v.cn || t(`cn.${v.colour}`))) });

let P: PdpProduct | null = null, T: Tf = k => k, FORM: HTMLFormElement | null = null, garment: Garment = 'dress', frame: TryOn | null = null;
const current = () => FORM?.querySelector<HTMLInputElement>('input[name=variant]:checked')?.value || P!.variants[0].id;
const viewer = async () => { const m = await import('./tryon3d.ts'); return { m, labels: Object.fromEntries(m.TRYON_LABELS.map(k => [k, T(`tryon.${k}`)])) }; };
const esc = (s: string) => s.replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const CUBE = '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M12 3 4 7.5v9L12 21l8-4.5v-9L12 3zM4 7.5l8 4.5 8-4.5M12 12v9"/></svg>';

export function init(form: HTMLFormElement, p: PdpProduct, t: Tf) {
  const links = [...document.querySelectorAll<HTMLAnchorElement>('a.view-3d')];
  // notions and furnishing fabrics: no dress form (and no studio link that would show another fabric)
  if (!wearable(p)) { links.forEach(a => { a.hidden = true; }); return; }
  P = p; T = t; FORM = form;
  const open = async () => {
    const { m, labels } = await viewer();
    // a weak device (client/tier.ts): the same dialog with the colour's picture, no WebGL asked for
    m.openTryOn({ ...fabricOf(p, t), startId: current(), garment, lang: lang(), labels, still: tier() === 'still',
      onGarment: g => { garment = g; frame?.setGarment(g); },
      // a colour chosen in the dialog is the page's colourway too (price, stock, reference and pictures follow)
      onVariant: id => { const r = form.querySelector<HTMLInputElement>(`input[name=variant][value="${CSS.escape(id)}"]`); if (r && !r.disabled && !r.checked) { r.checked = true; r.dispatchEvent(new Event('change', { bubbles: true })); } } });
  };
  opener = open;
  // without JavaScript, or with a modified click, the views-row link still leads to the 3D Studio on this colour
  for (const a of links) {
    a.setAttribute('aria-haspopup', 'dialog');
    a.addEventListener('click', e => { if (e.ctrlKey || e.metaKey || e.shiftKey || e.altKey || e.button) return; e.preventDefault(); void open(); });
  }
  // the picture gallery (model first, real photo one tap away) gets its own button, in the bar under the picture (nothing
  // covers the picture: owner, 3 December 2026); the plain 3D Studio link there steps aside for it
  const bar = document.querySelector<HTMLElement>('[data-gallery] .rg-bar');
  if (bar && !bar.querySelector('[data-tryon-open]')) {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'tryon-open-btn'; b.dataset.tryonOpen = ''; b.setAttribute('aria-haspopup', 'dialog');
    b.innerHTML = `${CUBE}<span>${esc(t('pdp.3d'))}</span>`;
    b.addEventListener('click', () => void open());
    bar.querySelector<HTMLElement>('.rg-3d')?.setAttribute('hidden', '');
    bar.querySelector('[data-rg-zoom]')?.before(b);
  }
  form.addEventListener('change', e => {
    if ((e.target as HTMLInputElement).name !== 'variant') return;
    const id = current(); frame?.setVariant(id);
    for (const a of links) { try { const u = new URL(a.href, location.href); u.searchParams.set('f', id); a.href = u.pathname + u.search; } catch { /* keep */ } }
  });
}

/** Open the dress form wearing this fabric as a given garment ("Voir en" when a garment has no picture). False when this fabric has no form. */
let opener: (() => Promise<void>) | null = null;
export function openAs(g: Garment): boolean { if (!opener) return false; garment = g; void opener(); return true; }

/** The dress form in the product picture frame (the "Draped 3D" view). False when this fabric has none. */
export async function inline(main: HTMLElement): Promise<boolean> {
  if (!P) return false;
  if (frame) { frame.setVariant(current()); return true; }
  const { m, labels } = await viewer();
  if (frame) return true;
  frame = m.mountTryOn(main, { ...fabricOf(P, T), startId: current(), garment, compact: true, lang: lang(), labels, still: tier() === 'still', onGarment: g => { garment = g; } });
  main.classList.add('live3d', 'form3d');
  return true;
}
