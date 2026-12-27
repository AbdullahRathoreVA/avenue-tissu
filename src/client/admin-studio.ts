// « Créer les photos du studio » (27 Dec 2026): the back office makes a colour's shop pictures itself, to the PC studio's
// standard (docs/PICTURES.md, « The admin's own studio »). The owner frames a square of flat cloth on the colour's photo and
// says how wide it is; the browser makes the seamless tile, the bolt and, for a printed fabric only, the two garments its
// fabric wears (cold-season idea first), runs the gate, and shows them. Only on his yes are they saved, through the shop's
// own photo routes, with the version digit 9 (worker/designs.ts). A refused tile or picture saves nothing public: the
// colour is marked « à faire par le studio » for the PC studio. The bases are owner-only packs (GET
// /api/admin/designs/studio-pack/<id>, installed by scripts/studio-packs.ts), never in the public site or in Git.
import { boltRenditions, fromRGBA, gate, LIMITS, modelRenditions, parsePack, PACK_IDS, roll, dress, studioPlan, tileFromCrop, toLin, toRGBA, GARMENT_PACKS, ROLL_PACKS,
  type Pack, type Rgb8, type StudioGarment, type TileRefusal } from '../core/studio-pictures.ts';
import { alang, trJoined } from './admin-i18n.ts';
import { GARMENT_FR } from './admin-fr.ts';
import { esc } from './admin-ui.ts';

const loc = (en: string, fr: string) => alang() === 'fr' ? fr : en;
/** A garment's name in the admin's language (« chemisier », « jupe », « robe »). */
const gname = (g: StudioGarment) => loc(g, GARMENT_FR[g]);
/** The core's refusal details and gate lines, in the admin's language (admin-fr.ts PATTERNS). */
const detailText = (d: string) => trJoined(d);
export const studioButton = () => `<button class="btn ghost" type="button" data-studio>${loc('Make the studio pictures', 'Créer les photos du studio')}</button>`;

/** What the colour's panel lends the studio: the shop's own save path (admin-designs.ts). */
export type StudioHost = {
  photo: string; ref?: string; pattern?: string; family?: string; type?: string; widthCm: number | null; name: string;
  ready: () => Promise<boolean>;
  /** a picture uploaded for the colour with its gate numbers, not yet the colour's (a garment names the new bolt); its id */
  upload: (file: Blob, kind: 'original' | 'model', qa: Record<string, unknown>, bolt?: string) => Promise<string>;
  rendition: (photo: string, size: 'thumb' | 'ai' | 'swatch' | 'zoom' | 'tile', file: Blob) => Promise<void>;
  /** one server call: the new bolt and its garments become the colour's pictures together, or nothing changes */
  switchTo: (bolt: string, models: { photo: string; garment: StudioGarment }[]) => Promise<void>;
  /** remove what a failed attempt uploaded (never a picture the colour shows) */
  discard: (photos: string[]) => Promise<void>;
  /** the colour waits for the PC studio */
  todo: () => Promise<boolean>;
  done: (text: string) => void;
};

const packs = new Map<string, Promise<Pack>>();
function pack(id: string): Promise<Pack> {
  if (!PACK_IDS.includes(id)) return Promise.reject(Error('unknown studio pack'));
  let p = packs.get(id);
  if (!p) {
    p = (async () => {
      const res = await fetch('/api/admin/designs/studio-pack/' + id);
      if (!res.ok || !res.body) throw Error(res.status === 404 ? loc('The studio’s bases are not installed yet (scripts/studio-packs.ts).', 'Les bases du studio ne sont pas encore installées (scripts/studio-packs.ts).') : 'studio pack ' + res.status);
      const raw = new Uint8Array(await new Response(res.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
      return parsePack(raw);
    })();
    p.catch(() => packs.delete(id));
    packs.set(id, p);
  }
  return p;
}

/** Why a tile was refused, and which photo would work, in the owner's words. */
export function refusalText(code: TileRefusal | 'gate', detail: string, marked = true): string {
  const why: Record<string, [string, string]> = {
    small: ['The framed cloth is too small to make a tile.', 'Le tissu encadré est trop petit pour faire une vignette.'],
    blur: ['The photo is blurred.', 'La photo est floue.'],
    uneven: ['The light is too uneven across the cloth (a roll, a fold, a shadow or its plastic).', 'La lumière est trop inégale sur le tissu (un rouleau, un pli, une ombre ou son plastique).'],
    glare: ['A reflection burns part of the cloth white (often its plastic or a flash).', 'Un reflet brûle une partie du tissu en blanc (souvent son plastique ou un flash).'],
    seam: ['The joint between two repeats would show.', 'La jonction entre deux répétitions se verrait.'],
    repeat: ['The print does not repeat evenly in the square: a roll, a fold or its plastic bends it, or the square holds less than two repeats.', 'Le motif ne se répète pas régulièrement dans le carré : un rouleau, un pli ou son plastique le déforme, ou le carré contient moins de deux répétitions.'],
    gate: ['The pictures did not pass the shop’s colour check.', 'Les photos n’ont pas passé le contrôle des couleurs de la boutique.'],
  };
  const [en, fr] = why[code] || why.gate;
  const kept = marked ? loc('the colour is marked « to do by the studio »', 'le coloris est marqué « à faire par le studio »') : loc('its current picture stays', 'son image actuelle reste');
  return loc(`${en} (${detail}) Nothing was saved on the shop: ${kept}. A photo that works: the cloth out of its plastic and laid flat (not on the roll), in daylight, without flash, the phone held parallel to the cloth, and at least one full repeat of the print in the photo, two inside the square you frame.`,
    `${fr} (${detailText(detail)}) Rien n’a été enregistré dans la boutique : ${kept}. Une photo qui convient : le tissu sorti de son plastique et posé à plat (pas sur le rouleau), à la lumière du jour, sans flash, le téléphone tenu parallèle au tissu, et au moins une répétition complète du motif sur la photo, deux dans le carré encadré.`);
}

const toBlob = (im: Rgb8, type: string, q: number) => new Promise<Blob>((ok, no) => {
  const c = document.createElement('canvas'); c.width = im.w; c.height = im.h;
  c.getContext('2d')!.putImageData(new ImageData(toRGBA(im), im.w, im.h), 0, 0);
  c.toBlob(b => b ? ok(b) : no(Error('encode')), type, q);
});
/** WebP as the PC studio saves it; a browser that cannot write WebP (it hands back PNG) saves JPEG instead. */
async function webp(im: Rgb8, q: number) {
  const b = await toBlob(im, 'image/webp', q);
  return b.type === 'image/webp' ? b : toBlob(im, 'image/jpeg', 0.92);
}
/** A copy under the server's 600 KB limit for renditions (worker/designs.ts): a large repeat (a tile up to 1320 px) at
 * JPEG 0.92 can pass it, and the save would then stop after the bolt was uploaded. */
async function underCap(im: Rgb8, q = 0.92, cap = 590_000) {
  let b = await toBlob(im, 'image/jpeg', q);
  for (const lower of [0.86, 0.8, 0.72, 0.64]) { if (b.size <= cap) break; b = await toBlob(im, 'image/jpeg', lower); }
  return b;
}
const tick = () => new Promise(r => setTimeout(r, 0));
const rand = (n: number) => crypto.getRandomValues(new Uint32Array(1))[0] / 2 ** 32 * n;

export function toggleStudio(area: HTMLElement, host: StudioHost) {
  const open = area.querySelector('[data-studio-panel]');
  if (open) { open.remove(); return; }
  const plan = studioPlan({ ref: host.ref, type: host.type, family: host.family, pattern: host.pattern });
  const panel = document.createElement('div');
  panel.dataset.studioPanel = '';
  panel.className = 'studio-panel';
  panel.innerHTML = `<p class="note">${loc(`Frame a square of flat cloth on the photo (drag on it), say how wide that square is on the cloth, then make the pictures. ${plan.plain ? 'A plain fabric gets its bolt only.' : `A printed fabric gets its bolt and the garments it wears: ${plan.garments.join(', ')}.`}`,
    `Encadrez un carré de tissu à plat sur la photo (glissez dessus), indiquez la largeur de ce carré sur le tissu, puis créez les photos. ${plan.plain ? 'Un tissu uni reçoit son rouleau seulement.' : `Un tissu imprimé reçoit son rouleau et les vêtements qu’il porte : ${plan.garments.map(gname).join(', ')}.`}`)}</p>
    <div class="studio-frame"><canvas data-studio-photo></canvas></div>
    <label class="btn ghost sm">${loc('Use another photo of the cloth', 'Prendre une autre photo du tissu')}<input type="file" accept="image/jpeg,image/png,image/webp" data-studio-file hidden></label>
    <div class="cols"><label class="f"><span>${loc('Width of the square on the cloth (cm)', 'Largeur du carré sur le tissu (cm)')}</span><input type="number" min="12" max="${LIMITS.maxCm}" step="0.5" data-studio-cm required></label>
    <label class="f"><span>${loc('Width of the fabric (cm)', 'Largeur du tissu (cm)')}</span><input type="number" min="30" max="400" step="1" data-studio-width value="${host.widthCm || ''}" required></label></div>
    <div class="actions"><button class="btn" type="button" data-studio-make>${loc('Make the pictures', 'Créer les photos')}</button></div>
    <p role="status" data-studio-status></p><div class="fashion-grid" data-studio-shots></div>`;
  area.append(panel);
  const canvas = panel.querySelector<HTMLCanvasElement>('[data-studio-photo]')!, status = panel.querySelector<HTMLElement>('[data-studio-status]')!;
  const shots = panel.querySelector<HTMLElement>('[data-studio-shots]')!;
  const say = (t: string) => { status.textContent = t; };
  // the photo at full size, shown scaled; the frame is kept in the photo's own pixels
  const img = new Image();
  let sq = { x: 0, y: 0, s: 0 }, scale = 1;
  const draw = () => {
    const g = canvas.getContext('2d')!;
    g.drawImage(img, 0, 0, canvas.width, canvas.height);
    g.strokeStyle = '#c8102e'; g.lineWidth = 2; g.setLineDash([6, 4]);
    g.strokeRect(sq.x * scale, sq.y * scale, sq.s * scale, sq.s * scale);
  };
  img.onload = () => {
    scale = Math.min(1, 640 / img.naturalWidth);
    canvas.width = Math.round(img.naturalWidth * scale); canvas.height = Math.round(img.naturalHeight * scale);
    const s = Math.round(Math.min(img.naturalWidth, img.naturalHeight) * 0.7);
    sq = { x: Math.round((img.naturalWidth - s) / 2), y: Math.round((img.naturalHeight - s) / 2), s };
    draw();
  };
  img.src = host.photo;
  // another photo of the same cloth, read here only: it never leaves the browser
  panel.querySelector<HTMLInputElement>('[data-studio-file]')!.addEventListener('change', e => {
    const f = (e.target as HTMLInputElement).files?.[0];
    if (f) img.src = URL.createObjectURL(f);
  });
  let from: [number, number] | null = null;
  const at = (e: PointerEvent): [number, number] => { const r = canvas.getBoundingClientRect(); return [(e.clientX - r.left) / r.width * img.naturalWidth, (e.clientY - r.top) / r.height * img.naturalHeight]; };
  canvas.addEventListener('pointerdown', e => { from = at(e); canvas.setPointerCapture(e.pointerId); });
  canvas.addEventListener('pointermove', e => {
    if (!from) return;
    const [x, y] = at(e), s = Math.min(Math.max(Math.abs(x - from[0]), Math.abs(y - from[1])), img.naturalWidth, img.naturalHeight);
    sq = { x: Math.round(Math.max(0, Math.min(x < from[0] ? from[0] - s : from[0], img.naturalWidth - s))), y: Math.round(Math.max(0, Math.min(y < from[1] ? from[1] - s : from[1], img.naturalHeight - s))), s: Math.round(s) };
    draw();
  });
  canvas.addEventListener('pointerup', () => { from = null; });

  panel.querySelector('[data-studio-make]')!.addEventListener('click', async ev => {
    const btn = ev.currentTarget as HTMLButtonElement;
    const cm = Number(panel.querySelector<HTMLInputElement>('[data-studio-cm]')!.value), width = Number(panel.querySelector<HTMLInputElement>('[data-studio-width]')!.value);
    if (!(cm > 0) || !(width > 0)) { say(loc('Give the width of the square and of the fabric.', 'Indiquez la largeur du carré et celle du tissu.')); return; }
    if (sq.s < 16) { say(loc('Frame the cloth first.', 'Encadrez d’abord le tissu.')); return; }
    btn.disabled = true; shots.innerHTML = '';
    const refuse = async (code: TileRefusal | 'gate', detail: string) => {
      let marked = false;
      try { marked = await host.todo(); } catch { /* nothing marked: the message says the picture stays */ }
      say(refusalText(code, detail, marked));
    };
    try {
      if (!(await host.ready())) { say(loc('Your changes could not be saved, so nothing was made.', 'Vos modifications n’ont pas pu être enregistrées : rien n’a été créé.')); return; }
      say(loc('Making the tile (up to about 20 seconds for a large square; the page waits)…', 'Création de la vignette (jusqu’à une vingtaine de secondes pour un grand carré ; la page attend)…')); await tick();
      // a phone photo can frame 6000 px: the crop is read at most 2048 px a side (25 px per cm or more up to 80 cm, above the
      // 20 px per cm the tile is made at), so the tab never holds hundreds of megabytes
      const side = Math.min(sq.s, LIMITS.maxCropPx), c = document.createElement('canvas'); c.width = side; c.height = side;
      const g = c.getContext('2d', { willReadFrequently: true })!;
      g.imageSmoothingQuality = 'high';
      g.drawImage(img, sq.x, sq.y, sq.s, sq.s, 0, 0, side, side);
      const t = tileFromCrop(fromRGBA(g.getImageData(0, 0, side, side).data, side, side), cm);
      if (!t.ok) { await refuse(t.code, t.detail); return; }
      const tile = toLin(t.tile);
      say(loc('Making the bolt…', 'Création du rouleau…')); await tick();
      const bolt = roll(await pack(ROLL_PACKS[plan.klass]), tile, width, { offset: [rand(tile.w), rand(tile.h)] });
      const br = boltRenditions(bolt.image, bolt.qa.swatch_box);
      const models: { garment: StudioGarment; out: ReturnType<typeof dress> }[] = [];
      for (const gmt of plan.garments) {
        say(loc(`Dressing the ${gmt}…`, `Habillage : ${gname(gmt)}…`)); await tick();
        const id = GARMENT_PACKS[plan.klass][gmt];
        if (!id) { await refuse('gate', `no ${plan.klass} ${gmt} photograph in the studio`); return; }
        models.push({ garment: gmt, out: dress(await pack(id), tile, { offset: [rand(tile.w), rand(tile.h)], klass: plan.klass }) });
      }
      const bad = gate({ plain: plan.plain, garments: plan.garments, bolt: { qa: bolt.qa, display: br.display, zoom: br.zoom }, models: models.map(m => ({ garment: m.garment, qa: m.out.qa, display: m.out.image })) });
      if (bad.length) { await refuse('gate', bad.join('; ')); return; }
      // shown first; saved only on the owner's yes
      const shown: [string, Rgb8][] = [[loc('Bolt', 'Rouleau'), br.display], ...models.map(m => [gname(m.garment), m.out.image] as [string, Rgb8])];
      for (const [label, im] of shown) {
        const url = URL.createObjectURL(await toBlob(im, 'image/jpeg', 0.9));
        shots.insertAdjacentHTML('beforeend', `<figure><img src="${url}" alt=""><figcaption>${esc(label)}</figcaption></figure>`);
      }
      say(loc(`Checked: bolt ΔE ${bolt.qa.de_mean}/${bolt.qa.de_median}${models.map(m => `, ${gname(m.garment)} ΔE ${m.out.qa.de_lit}/${m.out.qa.de_cast}`).join('')} (at most 2). Compare them with the cloth, then save or cancel.`,
        `Contrôlé : rouleau ΔE ${bolt.qa.de_mean}/${bolt.qa.de_median}${models.map(m => `, ${gname(m.garment)} ΔE ${m.out.qa.de_lit}/${m.out.qa.de_cast}`).join('')} (au plus 2). Comparez-les au tissu, puis enregistrez ou annulez.`));
      shots.insertAdjacentHTML('afterend', `<div class="actions" data-studio-confirm><button class="btn" type="button" data-studio-save>${loc('Save these pictures', 'Enregistrer ces photos')}</button><button class="btn ghost" type="button" data-studio-cancel>${loc('Cancel', 'Annuler')}</button></div>`);
      const confirmBar = panel.querySelector<HTMLElement>('[data-studio-confirm]')!;
      confirmBar.querySelector('[data-studio-cancel]')!.addEventListener('click', () => panel.remove());
      confirmBar.querySelector('[data-studio-save]')!.addEventListener('click', async e2 => {
        const saveBtn = e2.currentTarget as HTMLButtonElement;
        saveBtn.disabled = true;
        // every picture is uploaded first without being the colour's, then one call switches the colour to the whole set;
        // on any failure before the switch what was uploaded is removed and the colour keeps its pictures exactly as they were
        const sent: string[] = [];
        try {
          say(loc('Saving…', 'Enregistrement…'));
          const id = await host.upload(await webp(br.display, 0.84), 'original', { de_mean: bolt.qa.de_mean, de_median: bolt.qa.de_median });
          sent.push(id);
          await host.rendition(id, 'thumb', await webp(br.thumb, 0.8));
          await host.rendition(id, 'ai', await toBlob(br.ai, 'image/jpeg', 0.8));
          await host.rendition(id, 'swatch', await toBlob(br.swatch, 'image/jpeg', 0.82));
          await host.rendition(id, 'zoom', await webp(br.zoom, 0.8));
          await host.rendition(id, 'tile', await underCap(t.tile));
          const set: { photo: string; garment: StudioGarment }[] = [];
          for (const m of models) {
            const r = modelRenditions(m.out.image);
            const mid = await host.upload(await webp(r.display, 0.84), 'model', { de_lit: m.out.qa.de_lit, de_cast: m.out.qa.de_cast, scale_checked: m.out.qa.scale_checked }, id);
            sent.push(mid);
            await host.rendition(mid, 'thumb', await webp(r.thumb, 0.8));
            await host.rendition(mid, 'ai', await toBlob(r.ai, 'image/jpeg', 0.8));
            set.push({ photo: mid, garment: m.garment });
          }
          await host.switchTo(id, set);
          host.done(loc(`Studio pictures saved for ${host.name}. Publish the product again to show them on the shop.`, `Photos du studio enregistrées pour ${host.name}. Publiez à nouveau le produit pour les afficher en boutique.`));
        } catch (err) {
          try { if (sent.length) await host.discard(sent); } catch { /* left private: no colour shows them */ }
          say(loc(`Nothing was changed: the colour keeps its pictures. (${String((err as Error).message || err)})`, `Rien n’a changé : la couleur garde ses photos. (${String((err as Error).message || err)})`));
          saveBtn.disabled = false;
        }
      });
    } catch (err) { say(String((err as Error).message || err)); }
    finally { btn.disabled = false; }
  });
}
