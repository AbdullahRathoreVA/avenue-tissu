// The roll split of the fabric editor (owner's point 3, 3 December 2026): one photo of one roll or of several rolls
// side by side becomes one crop per roll. The photo is read in this browser (src/core/roll-split.ts proposes one box per
// roll), staff move a box with a finger or the mouse, resize it by its corner, delete it or add one, say for each box
// which colourway it is (an existing one or a new one, numbered by the shop when saved), and confirm. Each crop is kept
// at up to 1600 px as the private source of that colourway: the shop never shows it, the colourway waits for its product
// picture. Nothing leaves the browser before the editor's own Save.
import { cropRect, detectRolls, fitBox, MAX_ROLLS, type Axis, type Box } from '../core/roll-split.ts';
import { esc } from './admin-ui.ts';
import { alang } from './admin-i18n.ts';

const loc = (en: string, fr: string) => alang() === 'fr' ? fr : en;
export type SplitTarget = { id: string; label: string };
export type SplitResult = { target: string; blob: Blob }[];
const MAX_BYTES = 880_000;

/** A part of an image as JPEG, as large as the server takes (900 KB): longest side 1600 px, smaller only when needed. */
export async function encodeCrop(image: CanvasImageSource & { naturalWidth: number; naturalHeight: number }, box: Box = { x: 0, y: 0, w: 1, h: 1 }): Promise<Blob> {
  for (const [max, q] of [[1600, 0.9], [1600, 0.82], [1280, 0.85], [1024, 0.82], [800, 0.8]] as const) {
    const r = cropRect(box, image.naturalWidth, image.naturalHeight, max), out = document.createElement('canvas');
    out.width = r.dw; out.height = r.dh;
    out.getContext('2d')!.drawImage(image, r.sx, r.sy, r.sw, r.sh, 0, 0, r.dw, r.dh);
    const blob = await new Promise<Blob>((ok, no) => out.toBlob(b => b ? ok(b) : no(Error('Image encoding failed')), 'image/jpeg', q));
    if (blob.size <= MAX_BYTES) return blob;
  }
  throw Error(loc('This photo is too large to keep. Try a smaller photo.', 'Cette photo est trop lourde. Essayez une photo plus petite.'));
}

/** Pixels of the photo at about 320 px, for finding the rolls. */
function sample(image: HTMLImageElement) {
  const k = Math.min(1, 320 / Math.max(image.naturalWidth, image.naturalHeight)), w = Math.max(8, Math.round(image.naturalWidth * k)), h = Math.max(8, Math.round(image.naturalHeight * k));
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d', { willReadFrequently: true })!; g.drawImage(image, 0, 0, w, h);
  return { px: g.getImageData(0, 0, w, h).data, w, h };
}

/** Opens the split in `host` for the photo at `url`; resolves with the confirmed crops, or null when staff cancel. */
export async function openSplit(host: HTMLElement, url: string, targets: SplitTarget[], count: number): Promise<SplitResult | null> {
  const image = new Image(); image.src = url; await image.decode();
  const { px, w, h } = sample(image);
  let axis: Axis | undefined, boxes: (Box & { target: string })[] = [];
  const guess = (n: number, a?: Axis) => {
    const s = detectRolls(px, w, h, n, a); axis = s.axis;
    boxes = s.boxes.map((b, i) => ({ ...b, target: targets[i]?.id || 'new' }));
  };
  guess(count);
  const options = (sel: string) => `<option value="new"${sel === 'new' ? ' selected' : ''}>${loc('New colourway (numbered when saved)', 'Nouveau coloris (numéroté à l’enregistrement)')}</option>${targets.map(t => `<option value="${esc(t.id)}"${sel === t.id ? ' selected' : ''}>${esc(t.label)}</option>`).join('')}`;
  return await new Promise(resolve => {
    host.hidden = false;
    host.innerHTML = `<section class="panel roll-split" aria-labelledby="split-h">
      <h3 id="split-h">${loc('One box per roll', 'Un cadre par rouleau')}</h3>
      <p class="hint">${loc('The shop found the rolls in the photo. Drag a box to move it, drag its round corner to resize it; under the photo, Delete box removes one. Then say which colourway each box is. The crops stay private: they are the source of the product picture.', 'La boutique a trouvé les rouleaux sur la photo. Faites glisser un cadre pour le déplacer, son coin rond pour le redimensionner ; sous la photo, Supprimer le cadre en retire un. Indiquez ensuite le coloris de chaque cadre. Les recadrages restent privés : ils servent de source à l’image produit.')}</p>
      <div class="actions"><label>${loc('Rolls in the photo', 'Rouleaux sur la photo')} <input class="with-number" type="number" min="1" max="${MAX_ROLLS}" value="${boxes.length}" data-split-count></label>
      <button type="button" class="btn ghost sm" data-split-axis aria-pressed="false"></button><button type="button" class="btn ghost sm" data-split-add>${loc('Add a box', 'Ajouter un cadre')}</button></div>
      <div class="split-stage" data-split-stage><img src="${esc(url)}" alt="${loc('Photo of the rolls', 'Photo des rouleaux')}" draggable="false"></div>
      <ol class="split-list" data-split-list></ol>
      <p class="flash" role="status" data-split-msg></p>
      <p class="actions"><button type="button" class="btn" data-split-ok>${loc('Use these crops', 'Utiliser ces recadrages')}</button><button type="button" class="btn ghost" data-split-cancel>${loc('Cancel', 'Annuler')}</button></p></section>`;
    const stage = host.querySelector<HTMLElement>('[data-split-stage]')!, list = host.querySelector<HTMLElement>('[data-split-list]')!, msg = host.querySelector<HTMLElement>('[data-split-msg]')!;
    const axisBtn = host.querySelector<HTMLButtonElement>('[data-split-axis]')!, countIn = host.querySelector<HTMLInputElement>('[data-split-count]')!;
    const pct = (v: number) => `${(v * 100).toFixed(2)}%`;
    const place = (el: HTMLElement, b: Box) => { el.style.left = pct(b.x); el.style.top = pct(b.y); el.style.width = pct(b.w); el.style.height = pct(b.h); };
    const draw = () => {
      axisBtn.textContent = axis === 'rows' ? loc('Rolls lying: switch to standing', 'Rouleaux couchés : passer à debout') : loc('Rolls standing: switch to lying', 'Rouleaux debout : passer à couchés');
      stage.querySelectorAll('.split-box').forEach(e => e.remove());
      boxes.forEach((b, i) => {
        const el = document.createElement('div'); el.className = 'split-box'; el.dataset.i = String(i); place(el, b);
        el.innerHTML = `<span class="split-no">${i + 1}</span><span class="split-grip" data-grip aria-hidden="true"></span>`;
        stage.append(el);
      });
      list.innerHTML = boxes.map((b, i) => `<li><label>${loc('Box', 'Cadre')} ${i + 1} <select data-target="${i}">${options(b.target)}</select></label><button type="button" class="btn ghost sm" data-del="${i}">${loc('Delete box', 'Supprimer le cadre')} ${i + 1}</button></li>`).join('');
      countIn.value = String(boxes.length);
    };
    draw();
    // one pointer at a time: a press on a box moves it, a press on its corner resizes it (mouse, finger or pen)
    let drag: { i: number; grip: boolean; x0: number; y0: number; b: Box; id: number } | null = null;
    stage.addEventListener('pointerdown', e => {
      const t = e.target as HTMLElement, el = t.closest<HTMLElement>('.split-box');
      if (!el) return;
      e.preventDefault(); stage.setPointerCapture(e.pointerId);
      const i = Number(el.dataset.i); drag = { i, grip: !!t.closest('[data-grip]'), x0: e.clientX, y0: e.clientY, b: { ...boxes[i] }, id: e.pointerId };
    });
    stage.addEventListener('pointermove', e => {
      if (!drag || e.pointerId !== drag.id) return;
      const r = stage.getBoundingClientRect(), dx = (e.clientX - drag.x0) / r.width, dy = (e.clientY - drag.y0) / r.height, b = drag.b;
      const next = fitBox(drag.grip ? { x: b.x, y: b.y, w: Math.min(1 - b.x, b.w + dx), h: Math.min(1 - b.y, b.h + dy) } : { ...b, x: b.x + dx, y: b.y + dy });
      Object.assign(boxes[drag.i], next);
      const el = stage.querySelector<HTMLElement>(`.split-box[data-i="${drag.i}"]`); if (el) place(el, next);
    });
    const end = () => { drag = null; };
    stage.addEventListener('pointerup', end); stage.addEventListener('pointercancel', end);
    list.addEventListener('click', e => { const d = (e.target as HTMLElement).closest<HTMLElement>('[data-del]'); if (d) { boxes.splice(Number(d.dataset.del), 1); draw(); } });
    list.addEventListener('change', e => { const s = (e.target as HTMLElement).closest<HTMLSelectElement>('[data-target]'); if (s) boxes[Number(s.dataset.target)].target = s.value; });
    countIn.addEventListener('change', () => { guess(Math.max(1, Math.min(MAX_ROLLS, Math.round(countIn.valueAsNumber) || 1)), axis); draw(); });
    axisBtn.addEventListener('click', () => { guess(boxes.length || 1, axis === 'rows' ? 'cols' : 'rows'); draw(); });
    host.querySelector('[data-split-add]')!.addEventListener('click', () => { if (boxes.length < MAX_ROLLS) { boxes.push({ x: 0.3, y: 0.3, w: 0.4, h: 0.4, target: 'new' }); draw(); } });
    const close = (v: SplitResult | null) => { host.innerHTML = ''; host.hidden = true; resolve(v); };
    host.querySelector('[data-split-cancel]')!.addEventListener('click', () => close(null));
    host.querySelector('[data-split-ok]')!.addEventListener('click', async () => {
      const used = boxes.filter(b => b.target !== 'new').map(b => b.target);
      if (!boxes.length) { msg.textContent = loc('Add at least one box.', 'Ajoutez au moins un cadre.'); return; }
      if (new Set(used).size !== used.length) { msg.textContent = loc('Two boxes point to the same colourway: choose another one, or « New colourway ».', 'Deux cadres désignent le même coloris : choisissez-en un autre, ou « Nouveau coloris ».'); return; }
      msg.textContent = loc('Preparing the crops…', 'Préparation des recadrages…');
      try { close(await Promise.all(boxes.map(async b => ({ target: b.target, blob: await encodeCrop(image, b) })))); }
      catch (err) { msg.textContent = err instanceof Error ? err.message : String(err); }
    });
  });
}
