// « Make sewing ideas » (admin, 17 Dec 2026). For a colour of a plain fabric, the browser paints the shop's own sewing-idea
// pictures in that colour (core/sewing.ts: the same bases and formula as the shop's pictures of 17 December), the owner ticks
// the ones to keep, and they join the colour as model pictures with their garment, approved: the shop shows them at the next
// publish. Plain fabrics only: a print cannot be painted onto a garment from its colour.
import { SEWING_BASES, LOOKS, chipFromPhoto, lookOfFamily, parseBase, plateFromRGBA, render, toRGBA, type Base, type Look } from '../core/sewing.ts';
import { esc } from './admin-ui.ts';
import { alang } from './admin-i18n.ts';

const loc = (en: string, fr: string) => alang() === 'fr' ? fr : en;
const LOOK_NAMES: Record<Look, [string, string]> = { velvet: ['Velvet', 'Velours'], satin: ['Satin', 'Satin'], poplin: ['Poplin', 'Popeline'], matte: ['Matte', 'Mat'] };
type Loaded = { base: Base; plate: Float32Array };
const loaded = new Map<string, Promise<Loaded>>();

const canvasOf = (w: number, h: number) => Object.assign(document.createElement('canvas'), { width: w, height: h });
async function pixels(blob: Blob, w?: number, h?: number) {
  const bmp = await createImageBitmap(blob), cw = w || bmp.width, ch = h || bmp.height, c = canvasOf(cw, ch);
  const g = c.getContext('2d', { willReadFrequently: true })!;
  g.drawImage(bmp, 0, 0, cw, ch); bmp.close();
  return { data: g.getImageData(0, 0, cw, ch).data, w: cw, h: ch };
}
/** One base, fetched once per visit (owner-only route; about 1 MB each). */
function load(id: string): Promise<Loaded> {
  let p = loaded.get(id);
  if (!p) {
    p = (async () => {
      const res = await fetch('/api/admin/designs/sewing/' + id, { credentials: 'same-origin' });
      if (!res.ok || !res.body) throw Error(res.status === 404 ? loc('The sewing-idea pictures are not installed on this site yet.', 'Les images d’idées couture ne sont pas encore installées sur ce site.') : loc('Could not load the sewing-idea pictures. Try again.', 'Impossible de charger les images d’idées couture. Réessayez.'));
      const base = parseBase(new Uint8Array(await new Response(res.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()));
      const img = await pixels(new Blob([base.plate], { type: 'image/jpeg' }));
      if (img.w !== base.w || img.h !== base.h) throw Error('unexpected picture size');
      return { base, plate: plateFromRGBA(img.data) };
    })();
    p.catch(() => loaded.delete(id));
    loaded.set(id, p);
  }
  return p;
}
const validHex = (h?: string) => !!h && /^#[0-9a-f]{6}$/i.test(h);

export type SewingHost = {
  /** the colour's saved hex, if any, and its product picture (measured when there is no hex) */
  hex?: string; photo: string; family?: string;
  /** the garments this colour already has a model picture of (not refused, made from its current photo), read each time the
   * panel paints or adds: the shop shows one picture per garment */
  has?: () => readonly string[];
  /** saves unsaved edits first; false: nothing is added */
  ready: () => Promise<boolean>;
  /** uploads one picture as a model picture of this colour, tags its garment and approves it */
  add: (file: Blob, garment: string) => Promise<void>;
  done: (added: number) => void;
};
export const sewingButton = () => `<button class="btn ghost" type="button" data-sewing>${loc('Make sewing ideas', 'Créer des idées couture')}</button>`;

/** Opens the panel under a colour of the gallery (once: a second click closes it). */
export function toggleSewing(area: HTMLElement, host: SewingHost) {
  const open = area.querySelector('[data-sewing-panel]');
  if (open) { open.remove(); return; }
  const panel = document.createElement('div');
  // a garment added from this panel is taken at once: a second « Ajouter » (after a failure, or by mistake) never adds it twice
  const addedHere = new Set<string>(), taken = (g: string) => addedHere.has(g) || !!host.has?.().includes(g);
  panel.dataset.sewingPanel = '';
  panel.className = 'sewing-panel';
  panel.innerHTML = `<p class="hint">${loc('Pictures of a model wearing this colour, painted from the shop’s own sewing-idea pictures. Check the colour against the fabric, choose its look, then tick the pictures to keep.', 'Des images d’un mannequin portant ce coloris, peintes à partir des images d’idées couture de la boutique. Vérifiez la couleur face au tissu, choisissez son aspect, puis cochez les images à garder.')}</p>
    <div class="actions"><label>${loc('Colour', 'Couleur')} <input type="color" data-sew-hex></label>
    <label>${loc('Look', 'Aspect')} <select data-sew-look>${LOOKS.map(l => `<option value="${l}">${esc(loc(...LOOK_NAMES[l]))}</option>`).join('')}</select></label>
    <button class="btn" type="button" data-sew-show>${loc('Show the pictures', 'Afficher les images')}</button></div>
    <p data-sew-status role="status" aria-live="polite"></p><div class="fashion-grid" data-sew-grid></div>
    <div class="actions"><button class="btn" type="button" data-sew-add hidden>${loc('Add the ticked pictures to this colour', 'Ajouter les images cochées à ce coloris')}</button>
    <button class="btn ghost" type="button" data-sew-close>${loc('Close', 'Fermer')}</button></div>`;
  area.append(panel);
  const $ = <T extends HTMLElement>(s: string) => panel.querySelector<T>(s)!;
  const hexIn = $<HTMLInputElement>('[data-sew-hex]'), lookIn = $<HTMLSelectElement>('[data-sew-look]'), status = $('[data-sew-status]');
  const grid = $('[data-sew-grid]'), addBtn = $<HTMLButtonElement>('[data-sew-add]'), showBtn = $<HTMLButtonElement>('[data-sew-show]');
  lookIn.value = lookOfFamily(host.family);
  let made: { canvas: HTMLCanvasElement; garment: string }[] = [], busy = false;
  const say = (t: string) => { status.textContent = t; };
  if (validHex(host.hex)) hexIn.value = host.hex!.toLowerCase();
  else {
    say(loc('Measuring the colour on the product picture…', 'Mesure de la couleur sur l’image produit…'));
    fetch(host.photo, { credentials: 'same-origin' }).then(r => r.blob()).then(b => pixels(b, 160, 160))
      .then(p => { hexIn.value = chipFromPhoto(p.data, p.w, p.h).toLowerCase(); say(loc('Colour measured on the product picture: correct it if it is not the fabric’s.', 'Couleur mesurée sur l’image produit : corrigez-la si ce n’est pas celle du tissu.')); })
      .catch(() => say(loc('Choose the fabric’s colour.', 'Choisissez la couleur du tissu.')));
  }
  const show = async () => {
    if (busy) return;
    busy = true; showBtn.disabled = true; addBtn.hidden = true; grid.innerHTML = ''; made = [];
    const look = lookIn.value as Look, hex = hexIn.value.toUpperCase(), list = SEWING_BASES.filter(b => b.looks.includes(look)), ticked = new Set<string>();
    try {
      for (const [i, b] of list.entries()) {
        say(loc(`Painting picture ${i + 1} of ${list.length}…`, `Peinture de l’image ${i + 1} sur ${list.length}…`));
        await new Promise(r => setTimeout(r));   // let the status paint before the work
        const { base, plate } = await load(b.id), c = canvasOf(base.w, base.h);
        c.getContext('2d')!.putImageData(new ImageData(toRGBA(render(base, plate, hex, look)), base.w, base.h), 0, 0);
        const fig = document.createElement('figure');
        // one picture per garment, as the shop shows them (scripts/seed-real.ts refuses two): the first of each garment the colour
        // does not have yet is ticked; a garment it has stays unticked and cannot be ticked
        const isTaken = taken(b.garment), tick = !isTaken && !ticked.has(b.garment);
        if (tick) ticked.add(b.garment);
        fig.innerHTML = `<figcaption><label><input type="checkbox"${tick ? ' checked' : ''}${isTaken ? ' disabled' : ''} data-sew-pick="${made.length}" data-sew-garment="${b.garment}"> ${esc(loc(b.en, b.fr))}</label>${isTaken ? `<br><small>${esc(loc('This colour already has a picture of this garment.', 'Ce coloris a déjà une image de ce vêtement.'))}</small>` : ''}</figcaption>`;
        c.style.width = '100%'; c.style.height = 'auto'; fig.prepend(c); grid.append(fig);
        made.push({ canvas: c, garment: b.garment });
      }
      addBtn.hidden = false;
      say(loc('Untick any picture that does not look right, then add the others. The shop shows one picture per garment.', 'Décochez toute image qui ne convient pas, puis ajoutez les autres. La boutique montre une image par vêtement.'));
    } catch (e) { say(e instanceof Error ? e.message : String(e)); }
    finally { busy = false; showBtn.disabled = false; }
  };
  const add = async () => {
    const picks = made.filter((_, i) => panel.querySelector<HTMLInputElement>(`[data-sew-pick="${i}"]`)?.checked);
    if (busy || !picks.length) { if (!picks.length) say(loc('Tick at least one picture.', 'Cochez au moins une image.')); return; }
    if (new Set(picks.map(p => p.garment)).size < picks.length || picks.some(p => taken(p.garment))) { say(loc('One picture per garment: untick the extra one.', 'Une image par vêtement : décochez celle en trop.')); return; }
    busy = true; addBtn.disabled = true;
    try {
      if (!(await host.ready())) return;
      for (const [i, p] of picks.entries()) {
        say(loc(`Adding picture ${i + 1} of ${picks.length}…`, `Ajout de l’image ${i + 1} sur ${picks.length}…`));
        const blob = await new Promise<Blob | null>(r => p.canvas.toBlob(r, 'image/jpeg', 0.92));
        if (!blob) throw Error(loc('The browser could not save a picture.', 'Le navigateur n’a pas pu enregistrer une image.'));
        await host.add(blob, p.garment);
        addedHere.add(p.garment);
        panel.querySelectorAll<HTMLInputElement>(`[data-sew-garment="${p.garment}"]`).forEach(x => { x.checked = false; x.disabled = true; });
      }
      host.done(picks.length);
    } catch (e) { say(e instanceof Error ? e.message : String(e)); }
    finally { busy = false; addBtn.disabled = false; }
  };
  panel.addEventListener('click', e => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button');
    if (!b) return;
    if ('sewShow' in b.dataset) void show();
    if ('sewAdd' in b.dataset) void add();
    if ('sewClose' in b.dataset) panel.remove();
  });
  // a new colour or look makes the shown pictures stale
  panel.addEventListener('change', e => {
    const el = e.target as HTMLInputElement;
    // ticking a picture unticks the other picture of its garment (wide trousers or trousers)
    if (el.matches('[data-sew-pick]') && el.checked) panel.querySelectorAll<HTMLInputElement>(`[data-sew-garment="${el.dataset.sewGarment}"]`).forEach(x => { if (x !== el) x.checked = false; });
    if (el.matches('[data-sew-hex], [data-sew-look]')) { addBtn.hidden = true; grid.innerHTML = ''; made = []; }
  });
}
