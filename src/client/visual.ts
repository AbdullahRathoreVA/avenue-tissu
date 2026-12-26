// Photo search, entirely on the device: the picture is decoded in the browser, reduced to 64 x 64 pixels,
// summarised as dominant colours and a pattern hint, and never uploaded. Similar look, not the same material.
import { hexToLab, deltaE, rgbToLab, type Lab } from '../core/colour.ts';
import { esc, productHref } from './store.ts';
import type { ProductPublic } from '../core/types.ts';
import { miniCard } from './pages.ts';

type T = (k: string, v?: Record<string, string | number>) => string;
function kmeans(px: Lab[], k: number): { c: Lab; w: number }[] {
  let cs = Array.from({ length: k }, (_, i) => px[Math.floor((i + .5) * px.length / k)]);
  let assign: number[] = [];
  for (let it = 0; it < 8; it++) {
    assign = px.map(p => { let b = 0, d = Infinity; cs.forEach((c, i) => { const e = (p[0] - c[0]) ** 2 + (p[1] - c[1]) ** 2 + (p[2] - c[2]) ** 2; if (e < d) { d = e; b = i; } }); return b; });
    cs = cs.map((c, i) => { const m = px.filter((_, j) => assign[j] === i); return m.length ? [0, 1, 2].map(a => m.reduce((s, p) => s + p[a], 0) / m.length) as Lab : c; });
  }
  return cs.map((c, i) => ({ c, w: assign.filter(a => a === i).length / px.length })).sort((a, b) => b.w - a.w);
}
/** Dominant colours and a pattern hint of a photo, and the catalogue fabrics closest to them (on the device). */
export async function match(file: Blob, products: ProductPublic[]) {
  const bmp = await createImageBitmap(file);
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(bmp, 0, 0, 64, 64); bmp.close();
  const d = ctx.getImageData(0, 0, 64, 64).data, px: Lab[] = [], gray: number[] = [];
  for (let i = 0; i < d.length; i += 4) { px.push(rgbToLab([d[i], d[i + 1], d[i + 2]])); gray.push(.299 * d[i] + .587 * d[i + 1] + .114 * d[i + 2]); }
  const pal = kmeans(px, 4);
  let gx = 0, gy = 0;
  for (let y = 1; y < 63; y++) for (let x = 1; x < 63; x++) { gx += Math.abs(gray[y * 64 + x + 1] - gray[y * 64 + x - 1]); gy += Math.abs(gray[(y + 1) * 64 + x] - gray[(y - 1) * 64 + x]); }
  const edges = (gx + gy) / (62 * 62 * 2 * 255), dirRatio = Math.max(gx, gy) / Math.max(1, Math.min(gx, gy));
  const spread = deltaE(pal[0].c, pal[1].c);
  const guess = edges < .035 && spread < 18 ? 'solid' : dirRatio > 1.9 ? 'stripe' : edges > .09 && pal[1].w > .2 ? 'floral' : 'check';
  const scored = products.filter(p => p.material !== 'notions').flatMap(p => p.variants.map(v => {
    const cols = [hexToLab(v.hex), ...(v.hex2 ? [hexToLab(v.hex2)] : [])];
    const colour = pal.reduce((s, q) => s + q.w * Math.min(...cols.map(x => deltaE(q.c, x))), 0);
    const patBonus = p.pattern === guess ? -6 : guess !== 'solid' && p.pattern !== 'solid' ? -2 : 0;
    return { p, v, s: colour + patBonus, colour };
  })).sort((a, b) => a.s - b.s);
  const seen = new Set<string>(), top = scored.filter(x => (seen.has(x.p.id) ? false : (seen.add(x.p.id), true))).slice(0, 8);
  return { pal, guess, top };
}
export async function run(file: File, cat: { products: ProductPublic[]; paths: Record<string, string>; fabricSeg: Record<string, string> }, t: T) {
  const note = document.querySelector('[data-photo-note]')!, out = document.querySelector('[data-photo-results]')!;
  let r: Awaited<ReturnType<typeof match>>;
  try { r = await match(file, cat.products); } catch { note.textContent = t('vis.fail'); return; }
  const { pal, guess, top } = r;
  note.textContent = `${t('vis.note')} ${t('vis.guess', { p: t(`pat.${guess}`) })}`;
  out.innerHTML = `<p class="note">${pal.map(q => `<span class="badge" style="color:#221E1A;background:${labHex(q.c)}">${Math.round(q.w * 100)} %</span>`).join(' ')}</p><div class="grid">${top.map(x => miniCard({ ...x.p, variants: [x.v, ...x.p.variants.filter(v => v.id !== x.v.id)] }, cat, t)).join('')}</div>`;
  void esc; void productHref;
}
function labHex([L, a, b]: Lab): string {
  const fy = (L + 16) / 116, fx = fy + a / 500, fz = fy - b / 200, inv = (f: number) => (f ** 3 > .008856 ? f ** 3 : (f - 16 / 116) / 7.787);
  const X = inv(fx) * .95047, Y = inv(fy), Z = inv(fz) * 1.08883;
  const lin = [3.2406 * X - 1.5372 * Y - .4986 * Z, -.9689 * X + 1.8758 * Y + .0415 * Z, .0557 * X - .204 * Y + 1.057 * Z];
  return `#${lin.map(c => Math.round(255 * Math.min(1, Math.max(0, c <= .0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - .055))).toString(16).padStart(2, '0')).join('')}`;
}
