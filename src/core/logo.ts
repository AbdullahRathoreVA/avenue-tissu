// The Avenue Tissu identity as SVG strings: the AT monogram (serif A and T interlaced, a rose silk ribbon as the
// A's crossbar, a gold needle and thread), the AVENUE TISSU wordmark, the round badge and the favicon mark.
// Every shape is a path (src/core/logo-art.ts, drawn by scripts/brand-art.ts), so no font is needed anywhere.
import { BRAND } from '../config/brand.ts';
import { WORD, MONO, MARK } from './logo-art.ts';

/** ink: the letters. The ribbon is the brand's rose silk and the needle its gold, except in a one-colour logo
 *  (ink, petal and heart all equal: black, white). petal and heart are kept for older callers. */
export interface LogoColours { ink: string; petal: string; heart: string }
export const LIGHT: LogoColours = { ink: '#692B2A', petal: '#D29289', heart: '#D4A265' };
export const DARK: LogoColours = { ink: '#F4E4D8', petal: '#D29289', heart: '#D4A265' };
export const MONO_BLACK: LogoColours = { ink: '#000000', petal: '#000000', heart: '#000000' };
export const MONO_WHITE: LogoColours = { ink: '#FFFFFF', petal: '#FFFFFF', heart: '#FFFFFF' };
export const WORDMARK_BOX = { x: WORD.box[0], y: WORD.box[1], w: WORD.box[2], h: WORD.box[3] };
const s = (value: string) => value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
const n = (v: number) => +v.toFixed(2);
let uid = 0;
const grad = (id: string, [x1, y1, x2, y2]: number[], stops: [string, number][]) =>
  `<linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}">${stops.map(([c, o]) => `<stop offset="${o}" stop-color="${c}"/>`).join('')}</linearGradient>`;

/** The monogram's shapes in its own units (MONO.box), in paint order. Gradient ids are unique per call. */
export function monogram(c: LogoColours): string {
  if (c.petal === c.ink && c.heart === c.ink) {
    const f = `fill="${c.ink}"`;
    return `<g ${f}><path d="${MONO.back1}" opacity=".55"/><path d="${MONO.a2}"/><path d="${MONO.t}"/><path d="${MONO.front}" opacity=".55"/><path d="${MONO.back2}" opacity=".55"/><path d="${MONO.a1}"/><path fill="none" stroke="${c.ink}" stroke-width="3.4" stroke-linecap="round" d="${MONO.thread}"/><path fill-rule="evenodd" d="${MONO.needle}"/></g>`;
  }
  const id = `at${++uid}`;
  return `<defs>${grad(`${id}f`, MONO.gFront, [['#B9736B', 0], ['#E9C3B8', 0.2], ['#D29289', 0.45], ['#E6B9AD', 0.66], ['#C47F76', 0.88], ['#D9A196', 1]])}${grad(`${id}b`, MONO.gBack1, [['#C98A80', 0], ['#A9625A', 0.55], ['#8F4F48', 1]])}${grad(`${id}c`, MONO.gBack2, [['#9F5A52', 0], ['#CB887E', 1]])}${grad(`${id}n`, MONO.gNeedle, [['#B98845', 0], ['#E6C084', 0.5], ['#C9954F', 1]])}</defs>`
    + `<path fill="url(#${id}b)" d="${MONO.back1}"/><path fill="${c.ink}" d="${MONO.a2}"/><path fill="${c.ink}" d="${MONO.t}"/><path fill="url(#${id}f)" d="${MONO.front}"/><path fill="url(#${id}c)" d="${MONO.back2}"/><path fill="${c.ink}" d="${MONO.a1}"/>`
    + `<path fill="none" stroke="#C9954F" stroke-width="3.4" stroke-linecap="round" d="${MONO.thread}"/><path fill="url(#${id}n)" fill-rule="evenodd" d="${MONO.needle}"/>`;
}
/** AVENUE TISSU as one path: cap height 100, baseline y = 0, from x = 0 to WORD.w. */
export function wordmark(fill: string): string { return `<path fill="${fill}" d="${WORD.d}"/>`; }
const svg = (vb: number[], inner: string, title?: string, extra = '') =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vb.map(n).join(' ')}"${extra}${title ? ` role="img" aria-label="${s(title)}"><title>${s(title)}</title>` : ' aria-hidden="true">'}${inner}</svg>`;

/** Monogram, then the wordmark on one line (caps 40 % of the monogram's height): headers, invoices, labels. */
export function horizontal(c: LogoColours, title = BRAND.name): string {
  const [x, y, w, h] = MONO.box, cap = h * 0.4, k = cap / 100, gap = h * 0.16;
  return svg([x, y, w + gap + WORD.w * k, h], `${monogram(c)}<g transform="translate(${n(x + w + gap)} ${n(y + h / 2 + cap / 2)}) scale(${n(k)})">${wordmark(c.ink)}</g>`, title);
}
/** Stacked: monogram, wordmark, and (when given, from scripts/brand-tagline.ts) the tagline between two gold rules. */
export function vertical(c: LogoColours, _descriptor?: string, title = BRAND.name, tagline?: { d: string; w: number }): string {
  const [x, y, w, h] = MONO.box, ww = w * 1.25, k = ww / WORD.w, cap = 100 * k, top = y + h + h * 0.12 + cap;
  let inner = `${monogram(c)}<g transform="translate(${n(x + w / 2 - ww / 2)} ${n(top)}) scale(${n(k)})">${wordmark(c.ink)}</g>`, bottom = top + cap * 0.12;
  if (tagline) {
    const tk = (cap * 0.42) / 100, tw = tagline.w * tk, ty = top + cap * 0.95, cx = x + w / 2, rule = c.petal === c.ink ? c.ink : '#C9954F';
    inner += `<g transform="translate(${n(cx - tw / 2)} ${n(ty)}) scale(${n(tk)})"><path fill="${c.ink}" d="${tagline.d}"/></g><path stroke="${rule}" stroke-width="${n(cap * 0.03)}" d="M${n(cx - ww / 2)} ${n(ty - cap * 0.15)}h${n(ww / 2 - tw / 2 - cap * 0.35)}M${n(cx + tw / 2 + cap * 0.35)} ${n(ty - cap * 0.15)}h${n(ww / 2 - tw / 2 - cap * 0.35)}"/>`;
    bottom = ty + cap * 0.2;
  }
  const left = Math.min(x, x + w / 2 - ww / 2), right = Math.max(x + w, x + w / 2 + ww / 2);
  return svg([left, y, right - left, bottom - y], inner, title);
}
/** Round burgundy badge with a fine gold ring and the monogram in cream (profile pictures, app icons, stickers). */
export function badge(title = BRAND.name, ring = true): string {
  const [x, y, w, h] = MONO.box, k = 680 / w;
  return svg([0, 0, 1000, 1000], `<circle cx="500" cy="500" r="500" fill="#692B2A"/>${ring ? '<circle cx="500" cy="500" r="466" fill="none" stroke="#D4A265" stroke-width="6" opacity=".9"/>' : ''}<g transform="translate(${n(500 - (x + w / 2) * k)} ${n(520 - (y + h / 2) * k)}) scale(${n(k)})">${monogram(DARK)}</g>`, title);
}
/** The monogram alone, centred in a square; bg 'circle' or 'square' adds the badge colour behind it. */
export function symbolOnly(c: LogoColours, bg?: string, size = 512): string {
  if (bg === 'circle') return badge().replace('<svg ', `<svg width="${size}" height="${size}" `);
  const [x, y, w, h] = MONO.box, side = Math.max(w, h) * 1.08, ox = x + w / 2 - side / 2, oy = y + h / 2 - side / 2;
  return svg([ox, oy, side, side], `${bg ? `<rect x="${n(ox)}" y="${n(oy)}" width="${n(side)}" height="${n(side)}" rx="${n(side * 0.18)}" fill="${c.ink === LIGHT.ink ? '#F9F1EE' : '#692B2A'}"/>` : ''}${monogram(c)}`, BRAND.name, ` width="${size}" height="${size}"`);
}
/** Favicon: A and T in cream on a burgundy tile with a rose band for the crossbar; strokes thickened to stay crisp at 16 px. */
export function favicon(): string {
  const ka = 0.4, kt = ka * 0.8, ax = 7.5, base = 50, tx = ax + 21.5, tb = base + 4.5, cream = '#F6E7DC';
  const at = (d: string, x: number, b: number, k: number) => `<path transform="translate(${n(x)} ${n(b)}) scale(${n(k)})" stroke-width="${n(1.6 / k)}" d="${d}"/>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="14" fill="#692B2A"/><g fill="${cream}" stroke="${cream}" stroke-linejoin="round">${at(MARK.t, tx, tb, kt)}</g><path fill="#D29289" d="M3 43C13 34 25 34 35 39S53 45 61 36L62 39.5C55 49.5 44 50.5 34.5 45.5S16 39 4.5 47Z"/><g fill="${cream}" stroke="${cream}" stroke-linejoin="round">${at(MARK.a, ax, base, ka)}</g></svg>`;
}
export function wordmarkOnly(c: LogoColours): string {
  const [x, y, w, h] = WORD.box;
  return svg([x, y, w, h], wordmark(c.ink), BRAND.name);
}
/** Older callers drew a 120 x 120 mark centred on 0,0: they now get the monogram there. */
export function flower(_petal?: string, _heart?: string): string {
  const [x, y, w, h] = MONO.box, k = 118 / Math.max(w, h);
  return `<g transform="scale(${n(k)}) translate(${n(-(x + w / 2))} ${n(-(y + h / 2))})">${monogram(LIGHT)}</g>`;
}
