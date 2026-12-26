// « Make sewing ideas » (admin, 17 Dec 2026): sewing-idea pictures for a plain fabric, made in the owner's browser from the
// same bases and with the same formula as the shop's own (private tools models-1217/render2.py; parity: tests/sewing.test.ts).
// A base is one private file (worker: GET /api/admin/designs/sewing/<id>): the clean background (JPEG) and, per garment layer,
// its outline (A), its folds (s: shade over the garment's median, x16384), the mid-tone pixels the colour is solved on, and
// for the product layer its satin and velvet sheen. Everything that does not depend on the colour was computed once; only
// the colour is solved here. Pure functions: no DOM, so node tests run them as they are.

export type Look = 'velvet' | 'satin' | 'poplin' | 'matte';
export const LOOKS: Look[] = ['velvet', 'satin', 'poplin', 'matte'];
export type SewingBase = { id: string; garment: 'skirt' | 'blouse' | 'trousers' | 'camisole'; en: string; fr: string; looks: Look[] };
/** The bases, in the order the pictures are offered (the first kept one becomes the colour's cover on the shop). */
export const SEWING_BASES: SewingBase[] = [
  // poplin makes only a camisole, a shameez (Abdullah, 18 Dec 2026): no other garment is painted in it
  { id: 'skirt3', garment: 'skirt', en: 'Skirt', fr: 'Jupe', looks: ['velvet', 'satin', 'matte'] },
  // a velvet shirt never reached its colour (up to ΔE 3.2 on 13 Dec 2026): light shirt cloth cannot carry velvet's shadows
  { id: 'shirt3', garment: 'blouse', en: 'Shirt', fr: 'Chemise', looks: ['satin', 'matte'] },
  { id: 'wide3', garment: 'trousers', en: 'Wide trousers', fr: 'Pantalon large', looks: ['velvet', 'satin', 'matte'] },
  { id: 'trousers3', garment: 'trousers', en: 'Trousers', fr: 'Pantalon', looks: ['velvet', 'satin', 'matte'] },
  { id: 'cami3', garment: 'camisole', en: 'Camisole (shameez)', fr: 'Caraco (shameez)', looks: ['poplin'] },
];
/** The plain companion piece (a skirt or blouse worn with the product garment): ivory, or its own light beige when the
 * product colour is itself about as light as ivory, so the product still stands out. */
export const IVORY = '#F2EEE5';
/** The look a family's fabric takes by default (the owner can change it). */
export function lookOfFamily(family = ''): Look {
  const f = family.toLowerCase();
  return /velo|velv/.test(f) ? 'velvet' : /satin/.test(f) ? 'satin' : /popel|poplin/.test(f) ? 'poplin' : 'matte';
}

// ---- colour (sRGB D65, CIELAB, CIEDE2000), as render.py ----
export type RGB = [number, number, number];
export const lin = (v: number) => v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
export const srgb = (x: number) => { x = Math.min(1, Math.max(0, x)); return x <= 0.0031308 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - 0.055; };
export function hexRgb(h: string): RGB {
  const m = /^#?([0-9a-f]{6})$/i.exec(h.trim());
  if (!m) throw new Error('invalid colour ' + h);
  const n = parseInt(m[1], 16);
  return [(n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255];
}
export const rgbHex = (c: RGB) => '#' + c.map(v => Math.round(Math.min(1, Math.max(0, v)) * 255).toString(16).padStart(2, '0')).join('').toUpperCase();
const MX = [[0.4124564, 0.3575761, 0.1804375], [0.2126729, 0.7151522, 0.0721750], [0.0193339, 0.1191920, 0.9503041]];
const WP = [0.95047, 1.0, 1.08883];
/** CIELAB of a linear-light colour. */
export function labLin(l: RGB): RGB {
  const f = (t: number) => t > 216 / 24389 ? Math.cbrt(t) : (24389 / 27 * t + 16) / 116;
  const [x, y, z] = MX.map((r, i) => f((r[0] * l[0] + r[1] * l[1] + r[2] * l[2]) / WP[i]));
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
}
/** Linear light of a CIELAB colour (for the chip measured from a photo). */
export function linLab([L, a, b]: RGB): RGB {
  const fy = (L + 16) / 116, fx = fy + a / 500, fz = fy - b / 200;
  const inv = (t: number) => t ** 3 > 216 / 24389 ? t ** 3 : (116 * t - 16) / (24389 / 27);
  const X = inv(fx) * WP[0], Y = inv(fy) * WP[1], Z = inv(fz) * WP[2];
  return [3.2404542 * X - 1.5371385 * Y - 0.4985314 * Z, -0.9692660 * X + 1.8760108 * Y + 0.0415560 * Z, 0.0556434 * X - 0.2040259 * Y + 1.0572252 * Z];
}
export function de2000(p: RGB, q: RGB): number {
  const [L1, a1, b1] = p, [L2, a2, b2] = q, rad = Math.PI / 180;
  const C1 = Math.hypot(a1, b1), C2 = Math.hypot(a2, b2), Cm = (C1 + C2) / 2;
  const G = 0.5 * (1 - Math.sqrt(Cm ** 7 / (Cm ** 7 + 25 ** 7)));
  const a1p = (1 + G) * a1, a2p = (1 + G) * a2, C1p = Math.hypot(a1p, b1), C2p = Math.hypot(a2p, b2);
  const h = (b: number, a: number) => { const v = Math.atan2(b, a) / rad; return v < 0 ? v + 360 : v; };
  const h1 = h(b1, a1p), h2 = h(b2, a2p), dL = L2 - L1, dC = C2p - C1p;
  let dh = 0;
  if (C1p * C2p) dh = Math.abs(h2 - h1) <= 180 ? h2 - h1 : h2 - h1 > 180 ? h2 - h1 - 360 : h2 - h1 + 360;
  const dH = 2 * Math.sqrt(C1p * C2p) * Math.sin(dh * rad / 2), Lm = (L1 + L2) / 2, Cpm = (C1p + C2p) / 2;
  let hm = h1 + h2;
  if (C1p * C2p) hm = Math.abs(h1 - h2) <= 180 ? (h1 + h2) / 2 : h1 + h2 < 360 ? (h1 + h2 + 360) / 2 : (h1 + h2 - 360) / 2;
  const T = 1 - 0.17 * Math.cos((hm - 30) * rad) + 0.24 * Math.cos(2 * hm * rad) + 0.32 * Math.cos((3 * hm + 6) * rad) - 0.20 * Math.cos((4 * hm - 63) * rad);
  const SL = 1 + 0.015 * (Lm - 50) ** 2 / Math.sqrt(20 + (Lm - 50) ** 2), SC = 1 + 0.045 * Cpm, SH = 1 + 0.015 * Cpm * T;
  const RT = -2 * Math.sqrt(Cpm ** 7 / (Cpm ** 7 + 25 ** 7)) * Math.sin(60 * Math.exp(-(((hm - 275) / 25) ** 2)) * rad);
  return Math.sqrt((dL / SL) ** 2 + (dC / SC) ** 2 + (dH / SH) ** 2 + RT * (dC / SC) * (dH / SH));
}
export const labHex = (h: string) => labLin(hexRgb(h).map(lin) as RGB);

// ---- a base file ----
type Slice = { off: number; len: number };
export type Layer = { role: 'product' | 'companion'; x: number; y: number; w: number; h: number; native?: string;
  A: Uint8Array; s: Uint16Array; mid: Uint8Array; hSatin?: Uint8Array; hVelvet?: Uint8Array };
export type Base = { id: string; garment: string; w: number; h: number; plate: Uint8Array; layers: Layer[] };
/** A base file, already gunzipped: b'ATSB', version 1, u32 header length, the header (JSON), then the blobs it names. */
export function parseBase(raw: Uint8Array): Base {
  if (raw.length < 9 || String.fromCharCode(...raw.subarray(0, 4)) !== 'ATSB' || raw[4] !== 1) throw new Error('not a sewing base');
  const dv = new DataView(raw.buffer, raw.byteOffset, raw.byteLength), n = dv.getUint32(5, true);
  const head = JSON.parse(new TextDecoder().decode(raw.subarray(9, 9 + n))) as { id: string; garment: string; w: number; h: number; plate: Slice;
    layers: (Omit<Layer, 'A' | 's' | 'mid' | 'hSatin' | 'hVelvet'> & { A: Slice; s: Slice; mid: Slice; hSatin?: Slice; hVelvet?: Slice })[] };
  const at = 9 + n, bytes = (s: Slice) => raw.slice(at + s.off, at + s.off + s.len);
  const u16 = (s: Slice) => { const b = bytes(s), o = new Uint16Array(b.length >> 1); for (let i = 0; i < o.length; i++) o[i] = b[2 * i] | b[2 * i + 1] << 8; return o; };
  return { id: head.id, garment: head.garment, w: head.w, h: head.h, plate: bytes(head.plate), layers: head.layers.map(l => ({
    role: l.role, x: l.x, y: l.y, w: l.w, h: l.h, ...(l.native ? { native: l.native } : {}), A: bytes(l.A), s: u16(l.s), mid: bytes(l.mid),
    ...(l.hSatin ? { hSatin: bytes(l.hSatin) } : {}), ...(l.hVelvet ? { hVelvet: bytes(l.hVelvet) } : {}) })) };
}

// ---- the formula (render.py material / sheen_colour / shoulder, render2.py paint) ----
const SHEEN: Record<Look, number> = { poplin: 0, matte: 0, satin: 0.42, velvet: 0.45 };
const shoulder = (x: number, k = 0.82) => x <= k ? x : k + (1 - k) * Math.tanh((x - k) / (1 - k));
/** light factor f for shade s (mid-tone = 1): poplin a touch deeper creases, satin more contrast, velvet deep shadows */
function light(s: number, look: Look) {
  const c = Math.min(4, Math.max(0.02, s));
  return look === 'poplin' ? c ** 1.12 : look === 'satin' ? c ** 1.35 : look === 'velvet' ? (c < 1 ? c ** 1.8 : c ** 0.8) : c;
}
function sheenColour(T: RGB, look: Look): RGB {
  if (look === 'satin') return T.map(t => 0.45 + 0.55 * Math.sqrt(Math.min(1, Math.max(0, t)))) as RGB;
  const g = T.map(t => Math.min(1, Math.max(1e-4, t)) ** 0.42), m = (g[0] + g[1] + g[2]) / 3;
  return g.map(v => 0.85 * v + 0.15 * m) as RGB;
}
/** How light a colour is, 0 for mid and dark colours rising to 1 for white (L* 80 -> 95), as render2.py light_w: a light cloth
 * is matched on its lit side and its shadows are a little softer, so white keeps its folds instead of clipping to flat paper. */
const SOFT: Record<Look, number> = { poplin: 0.15, matte: 0, satin: 0.3, velvet: 0.2 };
export const lightW = (hex: string) => Math.min(1, Math.max(0, (labHex(hex)[0] - 80) / 15));
/** numpy's default (linear) percentile of sorted values */
function pct(v: Float64Array, p: number) {
  const i = (v.length - 1) * p / 100, lo = Math.floor(i), hi = Math.min(lo + 1, v.length - 1);
  return v[lo] + (i - lo) * (v[hi] - v[lo]);
}
function median(v: Float64Array) {
  const s = v.slice().sort(), n = s.length;
  return n % 2 ? s[n >> 1] : (s[n / 2 - 1] + s[n / 2]) / 2;
}
/** Paint one layer in colour `hex` with its look over `under` (linear RGB of the whole frame, 3 per pixel), in place.
 * The colour K is solved so the median of the mid-tone pixels comes out at the chip (7 rounds, as render2.py). */
export function paint(base: Base, L: Layer, hex: string, look: Look, under: Float32Array, sPow = 1) {
  const T = hexRgb(hex).map(lin) as RGB, n = L.w * L.h, f = new Float64Array(n), h = new Float64Array(n);
  const sheen = look === 'satin' ? L.hSatin : look === 'velvet' ? L.hVelvet : undefined, w = lightW(hex), soft = 1 - SOFT[look] * w;
  for (let i = 0; i < n; i++) { f[i] = light((L.s[i] / 16384) ** sPow, look) ** soft; h[i] = sheen ? SHEEN[look] * sheen[i] / 255 : 0; }
  const mids: number[] = [];
  if (w > 0) {           // a light colour: solved on a band 20 % wide centred at 50 + 25 w (render2.py band)
    const inside: number[] = [];
    for (let i = 0; i < n; i++) if (L.A[i] >= 250) inside.push(L.s[i]);
    const v = Float64Array.from(inside).sort(), p = 50 + 25 * w, lo = pct(v, p - 10), hi = pct(v, p + 10);
    for (let i = 0; i < n; i++) if (L.A[i] >= 250 && L.s[i] >= lo && L.s[i] <= hi) mids.push(i);
  } else for (let i = 0; i < n; i++) if (L.mid[i]) mids.push(i);
  const lit = sheenColour(T, look), K: RGB = [T[0], T[1], T[2]], col = new Float64Array(mids.length);
  const value = (i: number, c: number) => { const g = K[c] * f[i]; return shoulder(g + h[i] * (Math.max(lit[c], K[c]) - g)); };
  for (let r = 0; r < 7; r++) {
    const got: number[] = [];
    for (let c = 0; c < 3; c++) { for (let j = 0; j < mids.length; j++) col[j] = value(mids[j], c); got.push(median(col)); }
    for (let c = 0; c < 3; c++) K[c] *= Math.min(2, Math.max(0.5, T[c] / Math.max(got[c], 1e-5)));
  }
  for (let yy = 0; yy < L.h; yy++) for (let xx = 0; xx < L.w; xx++) {
    const i = yy * L.w + xx, a = L.A[i] / 255;
    if (!a) continue;
    const o = ((L.y + yy) * base.w + L.x + xx) * 3;
    for (let c = 0; c < 3; c++) under[o + c] = a * value(i, c) + (1 - a) * under[o + c];
  }
}
export function companionColour(hex: string, native: string) {
  return de2000(labHex(hex), labHex(IVORY)) < 12 ? native : IVORY;
}
/** The whole picture, in linear light: the clean background, the companion pieces (matte, softer shadows), the product. */
export function render(base: Base, plate: Float32Array, hex: string, look: Look) {
  const out = plate.slice();
  for (const L of base.layers) if (L.role === 'companion') paint(base, L, companionColour(hex, L.native || IVORY), 'matte', out, 0.8);
  for (const L of base.layers) if (L.role === 'product') paint(base, L, hex, look, out);
  return out;
}
/** Linear RGB (3 per pixel) from 8-bit RGBA, as the browser decodes the background JPEG. */
export function plateFromRGBA(rgba: Uint8ClampedArray | Uint8Array) {
  const n = rgba.length >> 2, out = new Float32Array(n * 3), LUT = new Float32Array(256);
  for (let v = 0; v < 256; v++) LUT[v] = lin(v / 255);
  for (let i = 0; i < n; i++) { out[3 * i] = LUT[rgba[4 * i]]; out[3 * i + 1] = LUT[rgba[4 * i + 1]]; out[3 * i + 2] = LUT[rgba[4 * i + 2]]; }
  return out;
}
/** 8-bit RGBA of a linear picture, rounded as the Python tools round. */
export function toRGBA(linear: Float32Array, out = new Uint8ClampedArray(linear.length / 3 * 4)) {
  for (let i = 0, n = linear.length / 3; i < n; i++) {
    for (let c = 0; c < 3; c++) out[4 * i + c] = Math.floor(srgb(linear[3 * i + c]) * 255 + 0.5);
    out[4 * i + 3] = 255;
  }
  return out;
}
/** The chip of a colour from its photo (8-bit RGBA, w x h): the central half, glare and deep shadow trimmed (the top and bottom
 * 8 % of lightness), the median in Lab. The owner sees it and can change it. */
export function chipFromPhoto(rgba: Uint8ClampedArray | Uint8Array, w: number, h: number): string {
  const Ls: number[] = [], as: number[] = [], bs: number[] = [];
  for (let y = Math.floor(h / 4); y < Math.ceil(h * 3 / 4); y++) for (let x = Math.floor(w / 4); x < Math.ceil(w * 3 / 4); x++) {
    const o = 4 * (y * w + x), lab = labLin([lin(rgba[o] / 255), lin(rgba[o + 1] / 255), lin(rgba[o + 2] / 255)]);
    Ls.push(lab[0]); as.push(lab[1]); bs.push(lab[2]);
  }
  if (!Ls.length) throw new Error('empty photo');
  const order = Ls.map((_, i) => i).sort((i, j) => Ls[i] - Ls[j]), cut = Math.floor(order.length * 0.08);
  const keep = order.slice(cut, order.length - cut), med = (v: number[]) => median(Float64Array.from(keep.map(i => v[i])));
  return rgbHex(linLab([med(Ls), med(as), med(bs)]).map(srgb) as RGB);
}
