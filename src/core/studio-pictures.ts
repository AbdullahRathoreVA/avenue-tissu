// The admin's own studio (27 Dec 2026). The owner adds a product by hand, uploads a photo of the cloth and frames a square
// of it: the browser makes the same pictures as the PC studio (linore-private-media/studio/tools, the reference), to the
// same standard (docs/PICTURES.md), and the gate refuses a weak one before anything is saved.
//   tileFromCrop  the framed square -> the colour's seamless tile at 20 px per cm, or a plain refusal
//   roll          compose_bolt.py: the tile laid on the rendered passes of a rolled bolt (matte, satin, velvet), 1800 px
//   dress         garment.py dress_image: a photographed garment dressed in the tile, 768 x 960
//   gate          studio.py gate_of and scripts/swap-pictures.ts gateProblems, on the numbers and shapes
// The passes and the garment photographs are owner-only packs (export_packs.py in the studio folder, scripts/studio-packs.ts
// installs them in D1). Pure functions over typed arrays: no DOM, so node tests run them as they are.

// ---------- colour (as compose_bolt.py: CIELAB with its constants, CIEDE2000) ----------
export type RGB = [number, number, number];
export const s2l = (x: number) => x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
export const l2s = (x: number) => { x = x < 0 ? 0 : x > 1 ? 1 : x; return x <= 0.0031308 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - 0.055; };
const LUT_S2L = Float32Array.from({ length: 256 }, (_, i) => s2l(i / 255));
/** CIELAB of a linear-light colour, with compose_bolt.py's constants (0.008856, 7.787). */
export function lab(c: ArrayLike<number>): RGB {
  const X = (0.4124564 * c[0] + 0.3575761 * c[1] + 0.1804375 * c[2]) / 0.95047;
  const Y = 0.2126729 * c[0] + 0.7151522 * c[1] + 0.0721750 * c[2];
  const Z = (0.0193339 * c[0] + 0.1191920 * c[1] + 0.9503041 * c[2]) / 1.08883;
  const f = (t: number) => t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116;
  const fx = f(X), fy = f(Y), fz = f(Z);
  return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)];
}
export function de2000(p: RGB, q: RGB): number {
  const [L1, a1, b1] = p, [L2, a2, b2] = q, R = Math.PI / 180;
  const Cm = (Math.hypot(a1, b1) + Math.hypot(a2, b2)) / 2, G = 0.5 * (1 - Math.sqrt(Cm ** 7 / (Cm ** 7 + 25 ** 7)));
  const a1p = (1 + G) * a1, a2p = (1 + G) * a2, C1p = Math.hypot(a1p, b1), C2p = Math.hypot(a2p, b2);
  const h1 = ((Math.atan2(b1, a1p) / R) % 360 + 360) % 360, h2 = ((Math.atan2(b2, a2p) / R) % 360 + 360) % 360;
  const dL = L2 - L1, dC = C2p - C1p;
  let dh = h2 - h1;
  if (C1p * C2p === 0) dh = 0; else if (dh > 180) dh -= 360; else if (dh < -180) dh += 360;
  const dH = 2 * Math.sqrt(C1p * C2p) * Math.sin(dh * R / 2), Lm = (L1 + L2) / 2, Cpm = (C1p + C2p) / 2;
  let hm: number;
  if (C1p * C2p === 0) hm = h1 + h2; else if (Math.abs(h1 - h2) <= 180) hm = (h1 + h2) / 2; else hm = h1 + h2 < 360 ? (h1 + h2 + 360) / 2 : (h1 + h2 - 360) / 2;
  const T = 1 - 0.17 * Math.cos((hm - 30) * R) + 0.24 * Math.cos(2 * hm * R) + 0.32 * Math.cos((3 * hm + 6) * R) - 0.20 * Math.cos((4 * hm - 63) * R);
  const Sl = 1 + 0.015 * (Lm - 50) ** 2 / Math.sqrt(20 + (Lm - 50) ** 2), Sc = 1 + 0.045 * Cpm, Sh = 1 + 0.015 * Cpm * T;
  const Rt = -2 * Math.sqrt(Cpm ** 7 / (Cpm ** 7 + 25 ** 7)) * Math.sin(60 * Math.exp(-(((hm - 275) / 25) ** 2)) * R);
  return Math.sqrt((dL / Sl) ** 2 + (dC / Sc) ** 2 + (dH / Sh) ** 2 + Rt * (dC / Sc) * (dH / Sh));
}
const round2 = (x: number) => Math.round(x * 100) / 100;
/** Python's round() for a pixel position: half to even. */
const pyRound = (x: number) => { const f = Math.floor(x), d = x - f; return d > 0.5 || (d === 0.5 && f % 2 !== 0) ? f + 1 : f; };
function median(a: Float64Array | Float32Array | number[]): number {
  const s = Float64Array.from(a).sort(), n = s.length;
  return !n ? NaN : n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2;
}

// ---------- pictures ----------
/** 8-bit sRGB pixels, 3 per pixel (row-major). */
export type Rgb8 = { w: number; h: number; data: Uint8Array };
/** Linear light, 3 floats per pixel. */
export type Lin = { w: number; h: number; data: Float32Array };
export const toLin = (im: Rgb8): Lin => ({ w: im.w, h: im.h, data: Float32Array.from(im.data, v => LUT_S2L[v]) });
export function fromRGBA(rgba: ArrayLike<number>, w: number, h: number): Rgb8 {
  const data = new Uint8Array(w * h * 3);
  for (let i = 0, j = 0; i < w * h; i++, j += 4) { data[i * 3] = rgba[j]; data[i * 3 + 1] = rgba[j + 1]; data[i * 3 + 2] = rgba[j + 2]; }
  return { w, h, data };
}
export function toRGBA(im: Rgb8): Uint8ClampedArray {
  const out = new Uint8ClampedArray(im.w * im.h * 4);
  for (let i = 0; i < im.w * im.h; i++) { out[i * 4] = im.data[i * 3]; out[i * 4 + 1] = im.data[i * 3 + 1]; out[i * 4 + 2] = im.data[i * 3 + 2]; out[i * 4 + 3] = 255; }
  return out;
}
/** A linear value as the studio saves it: (l2s(x) * 255 + 0.5) cut to a byte. */
const byte = (x: number) => Math.floor(l2s(x) * 255 + 0.5);

// PIL's LANCZOS resize (Pillow Resample.c, 8 bits per channel: horizontal pass, then vertical, 22-bit fixed point), so a
// rendition cut here is the one studio.py saves.
const lanczos = (x: number) => {
  const sinc = (t: number) => t === 0 ? 1 : Math.sin(t * Math.PI) / (t * Math.PI);
  return x >= -3 && x < 3 ? sinc(x) * sinc(x / 3) : 0;
};
function coeffs(inSize: number, in0: number, in1: number, outSize: number) {
  const scale = (in1 - in0) / outSize, fs = Math.max(scale, 1), support = 3 * fs, ksize = Math.ceil(support) * 2 + 1;
  const kk = new Int32Array(outSize * ksize), bounds = new Int32Array(outSize * 2), k = new Float64Array(ksize);
  for (let xx = 0; xx < outSize; xx++) {
    const center = in0 + (xx + 0.5) * scale;
    let ww = 0, xmin = Math.trunc(center - support + 0.5), xmax = Math.trunc(center + support + 0.5);
    if (xmin < 0) xmin = 0;
    if (xmax > inSize) xmax = inSize;
    xmax -= xmin;
    for (let x = 0; x < xmax; x++) { const w = lanczos((x + xmin - center + 0.5) / fs); k[x] = w; ww += w; }
    for (let x = 0; x < xmax; x++) {
      const v = ww !== 0 ? k[x] / ww : k[x];
      kk[xx * ksize + x] = v < 0 ? Math.trunc(-0.5 + v * 4194304) : Math.trunc(0.5 + v * 4194304);
    }
    bounds[xx * 2] = xmin; bounds[xx * 2 + 1] = xmax;
  }
  return { kk, bounds, ksize };
}
const clip8 = (v: number) => v >= 1073741824 ? 255 : v <= 0 ? 0 : (v >> 22);
/** Resize like PIL's Image.resize(size, LANCZOS), optionally from a box of the source (Image.crop(box).resize). */
export function resize(im: Rgb8, w: number, h: number, box?: [number, number, number, number]): Rgb8 {
  const [x0, y0, x1, y1] = box || [0, 0, im.w, im.h];
  // a crop first (PIL crops, then resizes the cropped picture), filled with black outside the source as Image.crop does
  let src = im;
  if (box) {
    const cw = x1 - x0, ch = y1 - y0, d = new Uint8Array(cw * ch * 3);
    for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) {
      const sx = x + x0, sy = y + y0;
      if (sx < 0 || sy < 0 || sx >= im.w || sy >= im.h) continue;
      d.set(im.data.subarray((sy * im.w + sx) * 3, (sy * im.w + sx) * 3 + 3), (y * cw + x) * 3);
    }
    src = { w: cw, h: ch, data: d };
  }
  if (src.w === w && src.h === h) return { w, h, data: src.data.slice() };
  const H = coeffs(src.w, 0, src.w, w), V = coeffs(src.h, 0, src.h, h);
  const yFirst = V.bounds[0], yLast = V.bounds[h * 2 - 2] + V.bounds[h * 2 - 1];
  // horizontal pass (only the rows the vertical pass reads)
  let tmp: Uint8Array, tmpRows: number, tmpOff: number;
  if (w !== src.w) {
    tmpRows = yLast - yFirst; tmpOff = yFirst; tmp = new Uint8Array(w * tmpRows * 3);
    for (let y = 0; y < tmpRows; y++) {
      const row = (y + yFirst) * src.w * 3;
      for (let xx = 0; xx < w; xx++) {
        const xmin = H.bounds[xx * 2], xmax = H.bounds[xx * 2 + 1], kb = xx * H.ksize;
        let r = 2097152, g = 2097152, b = 2097152;
        for (let x = 0; x < xmax; x++) { const c = H.kk[kb + x], p = row + (x + xmin) * 3; r += src.data[p] * c; g += src.data[p + 1] * c; b += src.data[p + 2] * c; }
        const o = (y * w + xx) * 3; tmp[o] = clip8(r); tmp[o + 1] = clip8(g); tmp[o + 2] = clip8(b);
      }
    }
  } else { tmp = src.data; tmpRows = src.h; tmpOff = 0; }
  if (h === tmpRows && tmpOff === 0 && h === src.h) return { w, h, data: tmp === src.data ? tmp.slice() : tmp };
  const out = new Uint8Array(w * h * 3);
  for (let yy = 0; yy < h; yy++) {
    const ymin = V.bounds[yy * 2] - tmpOff, ymax = V.bounds[yy * 2 + 1], kb = yy * V.ksize;
    for (let xx = 0; xx < w; xx++) {
      let r = 2097152, g = 2097152, b = 2097152;
      for (let y = 0; y < ymax; y++) { const c = V.kk[kb + y], p = ((y + ymin) * w + xx) * 3; r += tmp[p] * c; g += tmp[p + 1] * c; b += tmp[p + 2] * c; }
      const o = (yy * w + xx) * 3; out[o] = clip8(r); out[o + 1] = clip8(g); out[o + 2] = clip8(b);
    }
  }
  return { w, h, data: out };
}
/** real-media.py fit(): the longest side brought down to `box` (never up). */
export function fit(im: Rgb8, box: number): Rgb8 {
  const s = Math.min(1, box / Math.max(im.w, im.h));
  return s >= 1 ? im : resize(im, Math.max(1, pyRound(im.w * s)), Math.max(1, pyRound(im.h * s)));
}

// OpenCV's resize with INTER_CUBIC on one float channel (A = -0.75, centres aligned, edges repeated).
function cubicW(x: number, c: Float64Array) {
  const A = -0.75;
  c[0] = ((A * (x + 1) - 5 * A) * (x + 1) + 8 * A) * (x + 1) - 4 * A;
  c[1] = ((A + 2) * x - (A + 3)) * x * x + 1;
  c[2] = ((A + 2) * (1 - x) - (A + 3)) * (1 - x) * (1 - x) + 1;
  c[3] = 1 - c[0] - c[1] - c[2];
}
export function cubicResize(src: Float32Array, sw: number, sh: number, dw: number, dh: number): Float32Array {
  const tab = (sn: number, dn: number) => {
    const idx = new Int32Array(dn * 4), wt = new Float64Array(dn * 4), c = new Float64Array(4), sc = sn / dn;
    for (let d = 0; d < dn; d++) {
      const f = (d + 0.5) * sc - 0.5, s = Math.floor(f);
      cubicW(f - s, c);
      for (let k = 0; k < 4; k++) { idx[d * 4 + k] = Math.min(sn - 1, Math.max(0, s - 1 + k)); wt[d * 4 + k] = c[k]; }
    }
    return { idx, wt };
  };
  const X = tab(sw, dw), Y = tab(sh, dh), tmp = new Float64Array(dw * sh), out = new Float32Array(dw * dh);
  for (let y = 0; y < sh; y++) for (let x = 0; x < dw; x++) {
    let s = 0;
    for (let k = 0; k < 4; k++) s += src[y * sw + X.idx[x * 4 + k]] * X.wt[x * 4 + k];
    tmp[y * dw + x] = s;
  }
  for (let y = 0; y < dh; y++) for (let x = 0; x < dw; x++) {
    let s = 0;
    for (let k = 0; k < 4; k++) s += tmp[Y.idx[y * 4 + k] * dw + x] * Y.wt[y * 4 + k];
    out[y * dw + x] = s;
  }
  return out;
}

/** cv2.remap(INTER_LINEAR) on a tile padded by one wrapped pixel: bilinear, the position rounded to 1/32 pixel. */
function sampleWrap(t: Lin, x: number, y: number, out: Float64Array, o = 0) {
  const X = Math.round(x * 32), Y = Math.round(y * 32), fx = (X & 31) / 32, fy = (Y & 31) / 32;
  const w = t.w, h = t.h;
  let x0 = (X >> 5) % w, y0 = (Y >> 5) % h;
  if (x0 < 0) x0 += w;
  if (y0 < 0) y0 += h;
  const x1 = x0 + 1 === w ? 0 : x0 + 1, y1 = y0 + 1 === h ? 0 : y0 + 1, d = t.data;
  const a = (y0 * w + x0) * 3, b = (y0 * w + x1) * 3, c = (y1 * w + x0) * 3, e = (y1 * w + x1) * 3;
  const w00 = (1 - fy) * (1 - fx), w01 = (1 - fy) * fx, w10 = fy * (1 - fx), w11 = fy * fx;
  for (let k = 0; k < 3; k++) out[o + k] = d[a + k] * w00 + d[b + k] * w01 + d[c + k] * w10 + d[e + k] * w11;
}
const mod = (a: number, n: number) => { const r = a % n; return r < 0 ? r + n : r; };
export function meanOf(t: Lin): RGB {
  const s = [0, 0, 0], n = t.w * t.h;
  for (let i = 0; i < n; i++) { s[0] += t.data[i * 3]; s[1] += t.data[i * 3 + 1]; s[2] += t.data[i * 3 + 2]; }
  return [s[0] / n, s[1] / n, s[2] / n];
}

// ---------- packs (export_packs.py writes them; this reads them) ----------
// 'ATSP', u32 header length, header JSON { v, meta, planes: [{ name, type, w, h, c, pred }] }, then each plane's values
// (little endian, channel after channel (a 3-channel plane holds all its red, then green, then blue), rows predicted: 1 = from the left, 2 = from the two on the left), each plane
// starting on a multiple of 4 bytes. The whole file travels gzipped.
export type PlaneType = 'u8' | 'u16' | 'i16' | 'i32' | 'f32';
export type Plane = { w: number; h: number; c: number; data: Uint8Array | Uint16Array | Int16Array | Int32Array | Float32Array };
export type Pack = { meta: Record<string, unknown>; planes: Map<string, Plane> };
type PlaneHead = { name: string; type: PlaneType; w: number; h: number; c: number; pred: 0 | 1 | 2 };
const SIZE: Record<PlaneType, number> = { u8: 1, u16: 2, i16: 2, i32: 4, f32: 4 };
export function parsePack(raw: Uint8Array): Pack {
  const dv = new DataView(raw.buffer, raw.byteOffset, raw.byteLength);
  if (raw.length < 8 || String.fromCharCode(raw[0], raw[1], raw[2], raw[3]) !== 'ATSP') throw new Error('not a studio pack');
  const hl = dv.getUint32(4, true), head = JSON.parse(new TextDecoder().decode(raw.subarray(8, 8 + hl))) as { v: number; meta: Record<string, unknown>; planes: PlaneHead[] };
  if (head.v !== 1) throw new Error('unknown studio pack version');
  let off = 8 + hl;
  const planes = new Map<string, Plane>();
  for (const p of head.planes) {
    off = (off + 3) & ~3;
    const n = p.w * p.h * p.c, bytes = n * SIZE[p.type];
    if (off + bytes > raw.length) throw new Error('studio pack cut short');
    const buf = raw.slice(off, off + bytes).buffer;
    const data = p.type === 'u8' ? new Uint8Array(buf) : p.type === 'u16' ? new Uint16Array(buf) : p.type === 'i16' ? new Int16Array(buf) : p.type === 'i32' ? new Int32Array(buf) : new Float32Array(buf);
    if (p.pred) for (let r = 0; r < p.h * p.c; r++) {
      const o = r * p.w;
      if (p.pred === 1) for (let x = 1; x < p.w; x++) data[o + x] = data[o + x] + data[o + x - 1];
      else { if (p.w > 1) data[o + 1] = data[o + 1] + data[o]; for (let x = 2; x < p.w; x++) data[o + x] = data[o + x] + 2 * data[o + x - 1] - data[o + x - 2]; }
    }
    planes.set(p.name, { w: p.w, h: p.h, c: p.c, data });
    off += bytes;
  }
  return { meta: head.meta, planes };
}
/** The writer (tests build small packs with it; export_packs.py writes the same bytes). */
export function buildPack(meta: Record<string, unknown>, planes: { name: string; type: PlaneType; w: number; h: number; c: number; pred: 0 | 1 | 2; data: ArrayLike<number> }[]): Uint8Array {
  const head = new TextEncoder().encode(JSON.stringify({ v: 1, meta, planes: planes.map(({ data: _d, ...p }) => p) }));
  let size = 8 + head.length;
  for (const p of planes) size = ((size + 3) & ~3) + p.w * p.h * p.c * SIZE[p.type];
  const out = new Uint8Array(size), dv = new DataView(out.buffer);
  out.set([65, 84, 83, 80]); dv.setUint32(4, head.length, true); out.set(head, 8);
  let off = 8 + head.length;
  for (const p of planes) {
    off = (off + 3) & ~3;
    const n = p.w * p.h * p.c, enc = new Float64Array(n);
    for (let r = 0; r < p.h * p.c; r++) for (let x = 0; x < p.w; x++) {
      const i = r * p.w + x, a = Number(p.data[i]);
      enc[i] = !p.pred || x === 0 ? a : p.pred === 1 || x === 1 ? a - Number(p.data[i - 1]) : a - 2 * Number(p.data[i - 1]) + Number(p.data[i - 2]);
    }
    for (let i = 0; i < n; i++) {
      const at = off + i * SIZE[p.type];
      if (p.type === 'u8') out[at] = enc[i] & 255; else if (p.type === 'u16') dv.setUint16(at, enc[i] & 65535, true); else if (p.type === 'i16') dv.setInt16(at, enc[i], true);
      else if (p.type === 'i32') dv.setInt32(at, enc[i] | 0, true); else dv.setFloat32(at, enc[i], true);
    }
    off += n * SIZE[p.type];
  }
  return out;
}
const plane = (p: Pack, name: string) => { const x = p.planes.get(name); if (!x) throw new Error(`studio pack: no ${name}`); return x; };

// ---------- which pictures a fabric gets (studio.py KLASS, GARMENT_BASE, WEAR) ----------
export type Klass = 'matte' | 'satin' | 'velvet';
export type StudioGarment = 'blouse' | 'skirt' | 'dress';
/** The packs the admin can use: the rolled-bolt passes of each class, and the garment photographs studio.py dresses. */
export const ROLL_PACKS: Record<Klass, string> = { matte: 'roll-matte', satin: 'roll-satin', velvet: 'roll-velvet' };
export const GARMENT_PACKS: Record<Klass, Partial<Record<StudioGarment, string>>> = {
  matte: { blouse: 'blouse-a', skirt: 'skirt-b', dress: 'dress-b' },
  satin: { blouse: 'satin-blouse-a', skirt: 'satin-skirt-a' },
  velvet: { dress: 'velvet-dress-a' },
};
export const PACK_IDS = [...Object.values(ROLL_PACKS), ...Object.values(GARMENT_PACKS).flatMap(g => Object.values(g))] as string[];
// The studio's rules, exactly as linore-private-media/studio/tools/studio.py states them (KLASS, WEAR, garments_of), so the
// admin's studio, the server's switch (worker/designs.ts) and the guard (tests/studio-pictures.test.ts) read one rule.
/** The cloth's optical class by the shop's own fabric type (studio.py KLASS). */
export const KLASS_BY_TYPE: Record<string, Klass> = {
  peach: 'matte', popeline: 'matte', 'viscose-challis': 'matte', 'broderie-anglaise': 'matte', crinkle: 'matte', 'cloque-jacquard': 'matte',
  velours: 'velvet', satin: 'satin', 'satin-jacquard': 'satin',
};
/** What a printed fabric wears, cold-season idea FIRST (the owner, 27 Dec 2026: France is cold), studio.py WEAR; peach keeps
 * the pair it shows (garments_of: a type WEAR does not name keeps its garments). Velvet is a cold-season cloth: one
 * long-sleeved dress only. */
export const WEAR: Record<string, StudioGarment[]> = {
  'viscose-challis': ['blouse', 'dress'], crinkle: ['blouse', 'dress'], 'broderie-anglaise': ['blouse', 'skirt'],
  satin: ['blouse', 'skirt'], 'satin-jacquard': ['blouse', 'skirt'], velours: ['dress'], peach: ['blouse', 'skirt'],
};
/** Dyed and tone-on-tone fabrics with a pattern word of their own: their bolt only (the owner, 18 and 27 Dec 2026). */
export const PLAIN_REFS = ['AT-000023', 'AT-000039', 'AT-000040', 'AT-000041', 'AT-000042', 'AT-000043'];
const PLAIN_FAMILIES = ['velours', 'satin', 'popeline'];
export type StudioFabric = { ref?: string; type?: string; family?: string; pattern?: string };
const typeKey = (t = '') => t.toLowerCase().trim().replace(/\s+/g, '-');
/** A plain fabric shows its bolt only: a solid pattern, the tone-on-tone cloqué, the listed ones, or (no pattern said) a plain
 * family, as the shop's colour cards decide it (views/site.ts isPlain). */
export function isPlainFabric(d: StudioFabric): boolean {
  if (PLAIN_REFS.includes(d.ref || '') || typeKey(d.type) === 'cloque-jacquard') return true;
  return d.pattern ? d.pattern === 'solid' : PLAIN_FAMILIES.includes((d.family || '').toLowerCase());
}
/** The optical class: by fabric type first, then by the words of its family and type. */
export function klassOf(family = '', type = ''): Klass {
  const k = KLASS_BY_TYPE[typeKey(type)];
  if (k) return k;
  const f = `${family} ${type}`.toLowerCase();
  if (/velo|velv/.test(f)) return 'velvet';
  if (/satin|family-7|family-8/.test(f)) return 'satin';
  return 'matte';
}
/** The pictures a colour shows, in order after its bolt: none for a plain fabric, else WEAR by type; a type the studio has no
 * rule for wears a long-sleeved blouse then a skirt (the first printed fabrics' pair), velvet one dress. */
export function studioWear(d: StudioFabric): StudioGarment[] {
  if (isPlainFabric(d)) return [];
  const w = WEAR[typeKey(d.type)];
  if (w) return [...w];
  const klass = klassOf(d.family, d.type), f = `${d.family || ''} ${d.type || ''}`.toLowerCase();
  return klass === 'velvet' ? ['dress'] : /viscose|crepon|crinkle|crépon/.test(f) ? ['blouse', 'dress'] : ['blouse', 'skirt'];
}
export function studioPlan(d: StudioFabric): { klass: Klass; garments: StudioGarment[]; plain: boolean } {
  return { klass: klassOf(d.family, d.type), garments: studioWear(d), plain: isPlainFabric(d) };
}

// ---------- the rolled bolt (compose_bolt.py) ----------
// sheen per optical class: ks how strong the sheen pass is, tint how much it takes the cloth's colour, share the most of the
// lit top face's look the sheen may be; satin: its own model (share of the look is sheen, `white` the pale gloss)
const CLASSES: Record<Klass, { ks: number; tint: number; share: number; white?: number; satin?: true }> = {
  matte: { ks: 0, tint: 0.7, share: 0 },
  satin: { ks: 0, tint: 0, share: 0.5, white: 0.22, satin: true },
  velvet: { ks: 0.85, tint: 1, share: 0.45 },
};
const A_MAX = 0.86;
export type RollQa = { de_mean: number; de_median: number; sheen: number; swatch_box: [number, number, number, number] };
/** The bolt's 1800 px master and its colour check. `offset`: which part of the print lies on top (texels). */
export function roll(pack: Pack, tile: Lin, widthCm: number, opt: { offset?: [number, number]; pxPerCm?: number; shadow?: number } = {}): { image: Rgb8; qa: RollQa } {
  const m = pack.meta as { kind: string; klass: Klass; N: number; R: number; W: number; rho_hi: number; rho_lo: number; s_top: [number, number]; uvScale: number; fieldStep: number; steps?: Record<string, number> };
  if (m.kind !== 'roll') throw new Error('not a roll pack');
  const N = m.N, R = m.R, k = CLASSES[m.klass], shadow = opt.shadow ?? 1;
  const scale = (widthCm / 2) * (opt.pxPerCm ?? 20), [ox, oy] = opt.offset || [0, 0], tw = tile.w, th = tile.h;
  const mask = plane(pack, 'mask').data as Uint8Array, us = 1 / m.uvScale;
  const q = (n: string) => plane(pack, n).data as Int32Array | Int16Array;
  const u00 = q('u00'), v00 = q('v00'), res = { u01: q('u01'), v01: q('v01'), u10: q('u10'), v10: q('v10'), u11: q('u11'), v11: q('v11') };
  // the albedo of each pixel: the mean of its cloth samples (2 x 2 of the scene's sample grid)
  const rho = new Float32Array(N * N * 3), cov = new Float32Array(N * N), smp = new Float64Array(3);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const i = y * N + x, bits = mask[i];
    if (!bits) continue;
    const a = u00[i], b = x + 1 < N ? u00[i + 1] : a, c = y + 1 < N ? u00[i + N] : a, d = x + 1 < N && y + 1 < N ? u00[i + N + 1] : a;
    const va = v00[i], vb = x + 1 < N ? v00[i + 1] : va, vc = y + 1 < N ? v00[i + N] : va, vd = x + 1 < N && y + 1 < N ? v00[i + N + 1] : va;
    const pos: [number, number][] = [
      [a, va],
      [((a + b) >> 1) + res.u01[i], ((va + vb) >> 1) + res.v01[i]],
      [((a + c) >> 1) + res.u10[i], ((va + vc) >> 1) + res.v10[i]],
      [((a + b + c + d) >> 2) + res.u11[i], ((va + vb + vc + vd) >> 2) + res.v11[i]],
    ];
    let n = 0, r0 = 0, r1 = 0, r2 = 0;
    for (let s = 0; s < 4; s++) {
      if (!(bits >> s & 1)) continue;
      const mx = mod(pos[s][0] * us * scale + ox, tw), my = mod(pos[s][1] * us * scale + oy, th);
      sampleWrap(tile, mx, my, smp);
      r0 += smp[0]; r1 += smp[1]; r2 += smp[2]; n++;
    }
    cov[i] = n / 4;
    rho[i * 3] = r0 / n; rho[i * 3 + 1] = r1 / n; rho[i * 3 + 2] = r2 / n;
  }
  const tmean = meanOf(tile), mean = tmean.map(v => v * A_MAX), t = mean.map(v => (v - m.rho_lo) / (m.rho_hi - m.rho_lo));
  const field = (n: string) => { const p = plane(pack, n), st = m.steps?.[n] ?? m.fieldStep, src = new Float32Array(p.data.length); for (let i = 0; i < src.length; i++) src[i] = p.data[i] * st; return cubicResize(src, R, R, N, N); };
  // the light passes, carried over the cloth's edge at their own size (export_packs.py), brought to the picture's size
  const Ea = field('Ea'), Eb = field('Eb'), S = field('Sf'), Ra = field('ra'), Rb = field('rb');
  for (let i = 0; i < S.length; i++) if (S[i] < 0) S[i] = 0;
  // the lit top face of the bolt shows the tile's own colour
  const top = new Uint8Array(N * N), Ev = [[], [], []] as number[][], Sv: number[] = [];
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const i = y * N + x;
    if (mask[i] !== 15) continue;
    const v = v00[i] * us * m.W, u = u00[i] * us;
    if (-v > m.s_top[0] + 0.02 && -v < m.s_top[1] - 0.02 && u > 0.12 && u < 0.88) {
      top[i] = 1;
      for (let c = 0; c < 3; c++) Ev[c].push(Math.max(Ea[i] + Eb[i] * t[c], 0));
      Sv.push(S[i]);
    }
  }
  const Eref = Ev.map(median), Sref = median(Sv), hat = (c: ArrayLike<number>) => { const mx = Math.max(c[0], c[1], c[2], 1e-4); return [c[0] / mx, c[1] / mx, c[2] / mx]; };
  const out = new Float32Array(N * N * 3), ksTop: number[] = [];
  for (let i = 0; i < N * N; i++) {
    const cv = cov[i], E = [0, 1, 2].map(c => Math.max(Ea[i] + Eb[i] * t[c], 0) / Eref[c]);
    const cl = [0, 0, 0];
    if (cv > 0) {
      const r = [rho[i * 3], rho[i * 3 + 1], rho[i * 3 + 2]];
      if (k.satin) {
        const sRel = S[i] / Math.max(Sref, 1e-6), gloss = k.white! * Math.max(sRel - 1, 0);
        for (let c = 0; c < 3; c++) cl[c] = r[c] * ((1 - k.share) * E[c] + k.share * sRel) + gloss;
      } else {
        const hr = hat(r), mix = hr.map(h => k.tint * h + (1 - k.tint));
        let room = Infinity;
        for (let c = 0; c < 3; c++) if (mix[c] > 1e-4) room = Math.min(room, r[c] / Math.max(mix[c], 1e-4));
        const ks = Math.min(k.ks, k.share * room / Math.max(Sref, 1e-6));
        for (let c = 0; c < 3; c++) {
          const b = 1 - ks * Sref * mix[c] / Math.max(r[c], 1e-4);
          cl[c] = r[c] * E[c] * b + ks * S[i] * mix[c];
        }
        if (top[i]) ksTop.push(ks);
      }
    }
    for (let c = 0; c < 3; c++) {
      // the table: its passes over the floor pass, kept as their ratio (export_packs.py)
      let tab = cv < 1 ? Math.min(1, Math.max(0, Ra[i] + Rb[i] * t[c])) : 0;
      if (shadow !== 1) tab = tab ** shadow;
      out[i * 3 + c] = cv * cl[c] + (1 - cv) * tab;
    }
  }
  // the check: the lit top face against the cloth laid on those very pixels, in linear light
  const sum = [0, 0, 0], laid = [0, 0, 0], ch = [[], [], []] as number[][], lc = [[], [], []] as number[][];
  let n = 0;
  for (let i = 0; i < N * N; i++) {
    if (!top[i]) continue;
    n++;
    for (let c = 0; c < 3; c++) { sum[c] += out[i * 3 + c]; laid[c] += rho[i * 3 + c]; ch[c].push(out[i * 3 + c]); lc[c].push(rho[i * 3 + c]); }
  }
  const de = n ? de2000(lab(sum.map(v => v / n)), lab(laid.map(v => v / n))) : Infinity;
  const dm = n ? de2000(lab(ch.map(median)), lab(lc.map(median))) : Infinity;
  const ks = k.satin ? k.share / Math.max(Sref, 1e-6) : ksTop.length ? median(ksTop) : 0;
  const img = new Uint8Array(N * N * 3);
  for (let i = 0; i < img.length; i++) img[i] = byte(out[i]);
  return { image: { w: N, h: N, data: img }, qa: { de_mean: round2(de), de_median: round2(dm), sheen: Math.round(ks * Sref * 1000) / 1000, swatch_box: swatchBox(top, N) } };
}
/** The largest square wholly on the lit top face: cv2.distanceTransform(DIST_L2, 5) with its fixed-point weights
 * (1, 1.4, 2.1969 in 1/65536), the picture's outside far away, the first largest distance in row order. */
export function swatchBox(top: Uint8Array, N: number): [number, number, number, number] {
  const INF = 1 << 29, d = new Int32Array(N * N), a = 65536, b = 91750, c = 143976;
  for (let i = 0; i < N * N; i++) d[i] = top[i] ? INF : 0;
  const at = (x: number, y: number) => x < 0 || y < 0 || x >= N || y >= N ? INF : d[y * N + x];
  const fw: [number, number, number][] = [[-1, -2, c], [1, -2, c], [-2, -1, c], [-1, -1, b], [0, -1, a], [1, -1, b], [2, -1, c], [-1, 0, a]];
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const i = y * N + x;
    if (!d[i]) continue;
    let v = d[i];
    for (const [dx, dy, w] of fw) v = Math.min(v, at(x + dx, y + dy) + w);
    d[i] = v;
  }
  for (let y = N - 1; y >= 0; y--) for (let x = N - 1; x >= 0; x--) {
    const i = y * N + x;
    if (!d[i]) continue;
    let v = d[i];
    for (const [dx, dy, w] of fw) v = Math.min(v, at(x - dx, y - dy) + w);
    d[i] = v;
  }
  let best = 0, bi = 0;
  for (let i = 0; i < N * N; i++) if (d[i] > best) { best = d[i]; bi = i; }
  const cy = Math.floor(bi / N), cx = bi % N, half = Math.max(Math.trunc(Math.fround(best / 65536) / 1.4143) - 1, 8);
  return [cx - half, cy - half, cx + half, cy + half];
}

// ---------- the garment (garment.py dress_image) ----------
export type DressQa = { lit_share: number; ppc: number; kind: string; scale_checked: boolean; buttons: number; pieces: number; de_lit?: number; whole_l?: number; de_cast?: number };
const SHINE: Record<Klass, number> = { matte: 0, satin: 0.5, velvet: 0 };
const LUMW = [0.2126, 0.7152, 0.0722];
/** The print's ground: the colour that covers most of the tile (garment.py ground_of). */
export function groundOf(tile: Lin): RGB {
  const n = tile.w * tile.h, key = new Int32Array(n), count = new Map<number, number>();
  for (let i = 0; i < n; i++) {
    const qz = (v: number) => Math.min(15, Math.max(0, Math.trunc(Math.fround(Math.fround(l2s(v)) * 15.99))));
    const kk = qz(tile.data[i * 3]) * 256 + qz(tile.data[i * 3 + 1]) * 16 + qz(tile.data[i * 3 + 2]);
    key[i] = kk; count.set(kk, (count.get(kk) || 0) + 1);
  }
  let best = -1, bc = -1;
  for (const [kk, c] of [...count].sort((p, q) => p[0] - q[0])) if (c > bc) { bc = c; best = kk; }
  const s = [0, 0, 0];
  for (let i = 0; i < n; i++) if (key[i] === best) for (let c = 0; c < 3; c++) s[c] += tile.data[i * 3 + c];
  return [s[0] / bc, s[1] / bc, s[2] / bc];
}
/** cv2.blur with a k x k box on a repeating tile (garment.py blurs a 3 x 3 repeat and keeps its middle). */
function boxWrap(t: Lin, k: number): Lin {
  const { w, h } = t, a = Math.floor(k / 2), tmp = new Float32Array(w * h * 3), out = new Float32Array(w * h * 3);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) for (let c = 0; c < 3; c++) {
    let s = 0;
    for (let j = -a; j < k - a; j++) s += t.data[(y * w + mod(x + j, w)) * 3 + c];
    tmp[(y * w + x) * 3 + c] = s / k;
  }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) for (let c = 0; c < 3; c++) {
    let s = 0;
    for (let j = -a; j < k - a; j++) s += tmp[(mod(y + j, h) * w + x) * 3 + c];
    out[(y * w + x) * 3 + c] = s / k;
  }
  return { w, h, data: out };
}
/** The garment photograph dressed in the tile: 768 x 960, and its colour check. `offset`: the print's position (texels). */
export function dress(pack: Pack, tile: Lin, opt: { offset?: [number, number]; klass?: Klass; pxPerCm?: number } = {}): { image: Rgb8; qa: DressQa } {
  const m = pack.meta as { kind: string; id: string; garment: string; klass: Klass; ppc: number; W: number; H: number; w: number; h: number; tint: number; high: number; glint?: number;
    buttons: [number, number][]; button_r: number; scale_checked: boolean; pieces: number; uvScale: number; slMax: number; slBits: number; ratioLo: number; ratioSpan: number; sprite?: number };
  if (m.kind !== 'garment') throw new Error('not a garment pack');
  const { W, H, w, h } = m, n = W * H, kl = opt.klass || m.klass, shiny = SHINE[kl] > 0, glint = m.glint ?? 1.1;
  const alpha = plane(pack, 'alpha').data as Uint8Array, keep = plane(pack, 'keep').data as Uint8Array;
  const pk = plane(pack, 'photoKeep').data as Uint8Array, du = plane(pack, 'du').data as Int32Array, dv = plane(pack, 'dv').data as Int32Array;
  const slc = plane(pack, 'Sl').data as Uint16Array, rat = plane(pack, 'ratio').data as Uint8Array, back8 = plane(pack, 'back').data as Uint8Array, bdrop = plane(pack, 'backdrop').data as Uint8Array;
  const [ox, oy] = opt.offset || [0, 0], sc = (opt.pxPerCm ?? 20) / m.ppc;
  const tileS = sc > 1.3 ? boxWrap(tile, Math.ceil(sc)) : tile;
  const mean = meanOf(tile), lumMean = mean[0] * LUMW[0] + mean[1] * LUMW[1] + mean[2] * LUMW[2];
  const gamma = 1 + 0.45 * (1 - Math.sqrt(lumMean)), slMax = (1 << m.slBits) - 1;
  // the chroma of the photograph's light, kept at the picture's size: brought to the working size (cv2 INTER_LINEAR)
  const ratioAt = (x: number, y: number, c: number) => {
    const fx = Math.min(Math.max((x + 0.5) / 2 - 0.5, 0), w - 1), fy = Math.min(Math.max((y + 0.5) / 2 - 0.5, 0), h - 1);
    const x0 = Math.floor(fx), y0 = Math.floor(fy), x1 = Math.min(x0 + 1, w - 1), y1 = Math.min(y0 + 1, h - 1), ax = fx - x0, ay = fy - y0, o = c * w * h;
    const v = (rat[o + y0 * w + x0] * (1 - ax) + rat[o + y0 * w + x1] * ax) * (1 - ay) + (rat[o + y1 * w + x0] * (1 - ax) + rat[o + y1 * w + x1] * ax) * ay;
    return m.ratioLo + v / 255 * m.ratioSpan;
  };
  const alb = new Float32Array(n * 3), shade = new Float32Array(n * 3), cloth = new Float32Array(n * 3), Sn = new Float32Array(n), smp = new Float64Array(3);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x;
    if (!alpha[i]) continue;
    const u = x + du[i] / m.uvScale, v = y + dv[i] / m.uvScale;
    sampleWrap(tileS, mod(u * sc + ox, tile.w), mod(v * sc + oy, tile.h), smp);
    const Sl = s2l(slc[i] / slMax) * m.slMax, rr = ratioAt(x, y, 0), rb = ratioAt(x, y, 1), rg = (1 - LUMW[0] * rr - LUMW[2] * rb) / LUMW[1];
    const sn = Sl / m.high, base = Math.min(Math.max(sn, 0), 1.25) ** gamma, rt = [rr, rg, rb];
    Sn[i] = sn;
    const am = Math.max(smp[0], smp[1], smp[2], 0.05);
    for (let c = 0; c < 3; c++) {
      const sh = base * Math.max(rt[c], 0) ** m.tint;
      alb[i * 3 + c] = smp[c]; shade[i * 3 + c] = sh;
      let cl = smp[c] * sh;
      if (shiny) cl += Math.max(sn - glint, 0) * SHINE[kl] * (0.45 + 0.55 * smp[c] / am);
      cloth[i * 3 + c] = cl;
    }
  }
  sewButtons(cloth, shade, W, H, m, groundOf(tile), pack);
  // the garment's metal snaps, buckle or ring, as photographed; then the photograph's background behind the soft edge
  const g8 = new Uint8Array(n * 3), out = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const A = alpha[i] / 255;
    if (!alpha[i]) { g8[i * 3] = back8[i]; g8[i * 3 + 1] = back8[n + i]; g8[i * 3 + 2] = back8[2 * n + i]; continue; }
    const K = keep[i] / 255;
    for (let c = 0; c < 3; c++) {
      let cl = cloth[i * 3 + c];
      if (K) cl = cl * (1 - K) + LUT_S2L[pk[c * n + i]] * K;
      cloth[i * 3 + c] = cl;
      const o = A * cl + (1 - A) * LUT_S2L[back8[c * n + i]];
      out[i * 3 + c] = o; g8[i * 3 + c] = byte(o);
    }
  }
  // the picture: PIL's LANCZOS to 768 x 960 near the garment; elsewhere the photograph's own copy at that size
  const half = resize({ w: W, h: H, data: g8 }, w, h), img = new Uint8Array(w * h * 3), near = nearGarment(alpha, W, H, w, h);
  for (let i = 0; i < w * h; i++) for (let c = 0; c < 3; c++) img[i * 3 + c] = near[i] ? half.data[i * 3 + c] : bdrop[c * w * h + i];
  // the check, at the working size: where the photograph's light is the reference white the cloth shows the tile's colour
  let full = 0, lit = 0;
  const so = [0, 0, 0], sa = [0, 0, 0], fo = [0, 0, 0], fa = [0, 0, 0], flat = [0, 0, 0], sAlb = [0, 0, 0];
  let seen = 0;
  for (let i = 0; i < n; i++) {
    if (alpha[i] / 255 <= 0.99) continue;
    full++;
    const lsh = shade[i * 3] * LUMW[0] + shade[i * 3 + 1] * LUMW[1] + shade[i * 3 + 2] * LUMW[2];
    for (let c = 0; c < 3; c++) { fo[c] += Math.min(1, Math.max(0, out[i * 3 + c])); fa[c] += alb[i * 3 + c]; }
    if (Sn[i] > 0.93 && Sn[i] < 1.07) { lit++; for (let c = 0; c < 3; c++) { so[c] += Math.min(1, Math.max(0, out[i * 3 + c])); sa[c] += alb[i * 3 + c]; } }
    if (lsh > 0.12 && (!shiny || Sn[i] <= glint) && keep[i] < 3) {
      seen++;
      for (let c = 0; c < 3; c++) { flat[c] += Math.min(1.2, Math.max(0, cloth[i * 3 + c] / lsh)); sAlb[c] += alb[i * 3 + c]; }
    }
  }
  const qa: DressQa = { lit_share: Math.round(lit / Math.max(full, 1) * 1000) / 1000, ppc: m.ppc, kind: m.garment, scale_checked: !!m.scale_checked, buttons: m.buttons.length, pieces: m.pieces };
  if (lit > 500) {
    const avg = (s: number[], k: number) => s.map(v => v / k);
    qa.de_lit = round2(de2000(lab(avg(so, lit)), lab(avg(sa, lit))));
    qa.whole_l = Math.round((lab(avg(fo, full))[0] - lab(avg(fa, full))[0]) * 10) / 10;
    qa.de_cast = round2(de2000(lab(avg(flat, seen)), lab(avg(sAlb, seen))));
  }
  return { image: { w, h, data: img }, qa };
}
/** Output pixels whose LANCZOS window reaches the garment (a picture's own copy is exact everywhere else). */
export function nearGarment(alpha: Uint8Array, W: number, H: number, w: number, h: number): Uint8Array {
  const col = new Uint8Array(W * h), out = new Uint8Array(w * h), V = coeffs(H, 0, H, h), Hc = coeffs(W, 0, W, w);
  for (let yy = 0; yy < h; yy++) {
    const y0 = V.bounds[yy * 2], y1 = y0 + V.bounds[yy * 2 + 1];
    for (let x = 0; x < W; x++) { let a = 0; for (let y = y0; y < y1 && !a; y++) a = alpha[y * W + x]; col[yy * W + x] = a ? 1 : 0; }
  }
  for (let yy = 0; yy < h; yy++) for (let xx = 0; xx < w; xx++) {
    const x0 = Hc.bounds[xx * 2], x1 = x0 + Hc.bounds[xx * 2 + 1];
    let a = 0;
    for (let x = x0; x < x1 && !a; x++) a = col[yy * W + x];
    out[yy * w + xx] = a;
  }
  return out;
}
/** garment.py sew_buttons: the garment's buttons where the photograph has them, tone on tone with the print's ground. */
function sewButtons(cloth: Float32Array, shade: Float32Array, W: number, H: number, m: { buttons: [number, number][]; button_r: number; sprite?: number }, ground: RGB, pack: Pack) {
  if (!m.buttons.length || m.button_r < 2 || !m.sprite) return;
  const sp = plane(pack, 'sprite'), sw = sp.w, shh = sp.h, sd = sp.data as Float32Array, gain = 0, cover = sw * shh, thread = 2 * sw * shh, sh = 3 * sw * shh;
  const lum = ground[0] * LUMW[0] + ground[1] * LUMW[1] + ground[2] * LUMW[2], lift = lum < 0.5 ? 0.10 : 0.05;
  const body = ground.map(g => g * 0.88 + lift), thr = ground.map(g => g * 0.55);
  for (const [bx, by] of m.buttons) {
    const x0 = pyRound(bx) - Math.floor(sw / 2), y0 = pyRound(by) - Math.floor(shh / 2);
    if (x0 < 0 || y0 < 0 || x0 + sw > W || y0 + shh > H) continue;
    const ci = ((y0 + Math.floor(shh / 2)) * W + x0 + Math.floor(sw / 2)) * 3;
    const s = Math.min(1.2, Math.max(0.35, (shade[ci] + shade[ci + 1] + shade[ci + 2]) / 3));
    for (let y = 0; y < shh; y++) for (let x = 0; x < sw; x++) {
      const j = y * sw + x, i = ((y0 + y) * W + x0 + x) * 3, cv = sd[cover + j], th = sd[thread + j];
      for (let c = 0; c < 3; c++) {
        const reg = cloth[i + c] * (1 - 0.42 * sd[sh + j] * (1 - cv));
        const col = body[c] * sd[gain + j] * s * (1 - th) + thr[c] * s * th;
        cloth[i + c] = reg * (1 - cv) + col * cv;
      }
    }
  }
}

// ---------- the gate (studio.py gate_of, scripts/swap-pictures.ts gateProblems) ----------
export const GATE = { deMax: 2, bolt: 1200, zoom: 1600, zoomMin: 1500, model: [768, 960] as const };
export type GateInput = {
  plain: boolean; garments: StudioGarment[];
  bolt?: { qa: { de_mean: number; de_median: number }; display: { w: number; h: number }; zoom?: { w: number; h: number } };
  models: { garment: string; qa: { de_lit?: number; de_cast?: number; scale_checked?: boolean }; display: { w: number; h: number } }[];
};
/** Why these pictures may not go to the shop, one plain line each (none: they may). */
export function gate(g: GateInput): string[] {
  const out: string[] = [], num = (v: unknown) => typeof v === 'number' && Number.isFinite(v) ? v : Infinity;
  const b = g.bolt;
  if (!b) out.push('no bolt');
  else {
    if (Math.max(num(b.qa.de_mean), num(b.qa.de_median)) > GATE.deMax) out.push(`bolt colour off (ΔE ${b.qa.de_mean}/${b.qa.de_median}, at most ${GATE.deMax})`);
    if (b.display.w !== GATE.bolt || b.display.h !== GATE.bolt) out.push(`bolt is not ${GATE.bolt} x ${GATE.bolt}`);
    if (!b.zoom || b.zoom.w < GATE.zoomMin || b.zoom.w !== b.zoom.h) out.push('bolt zoom too small');
  }
  if (g.plain && g.models.length) out.push('a plain (dyed) fabric shows its bolt only, never a model');
  const want = g.plain ? [] : g.garments, have = g.models.map(x => x.garment);
  if (!g.plain && (have.length !== want.length || have.some((x, i) => x !== want[i]))) out.push(`garments ${have.join(', ') || 'none'}: this fabric wears ${want.join(', ')}, in that order`);
  for (const x of g.models) {
    if (Math.max(num(x.qa.de_lit), num(x.qa.de_cast)) > GATE.deMax) out.push(`${x.garment} colour off (ΔE ${x.qa.de_lit}/${x.qa.de_cast})`);
    if (x.display.w !== GATE.model[0] || x.display.h !== GATE.model[1]) out.push(`${x.garment} is not ${GATE.model[0]} x ${GATE.model[1]}`);
    if (x.qa.scale_checked !== true) out.push(`${x.garment}: the photograph's scale was never measured`);
  }
  return out;
}

// ---------- the seamless tile from the owner's framed square ----------
export const TILE_PPC = 20;
export type TileRefusal = 'small' | 'uneven' | 'glare' | 'seam' | 'repeat' | 'blur';
export type TileResult = { ok: true; tile: Rgb8; cm: [number, number]; light: number; seam: number } | { ok: false; code: TileRefusal; detail: string };
// thresholds calibrated on the shop's own tiles (docs/PICTURES.md « The admin's own studio »)
// SHARP_MIN, 28 Dec 2026: the 283 printed live tiles measure 0.198 at the least (No. 17-02, brushed strokes; No. 7 0.258),
// the 149 plain ones 0.381; the same tiles blurred with sigma 3 px at 20 px per cm 0.106 at the most (plain 0.126)
const RESIDUAL_MAX = 1.15, SHARP_MIN = 0.14;
// maxCm: the largest square worked on (80 cm is 1600 px at 20 px per cm, about 30 MB a plane: a browser tab copes; 200 cm
// would be 4000 px and half a gigabyte), still two thirds more than the largest repeat in the catalogue (65 cm)
export const LIMITS = { minCm: 12, maxCm: 80, maxCropPx: 2048, minPpc: 10, minTileCm: 8, maxTileCm: 66, uneven: 2.5, residual: RESIDUAL_MAX, sharp: SHARP_MIN, hotspot: 1.3, clipped: 0.004, clipEdge: 0.6, clipRepeat: 0.5, seam: 1.5, repeat: 0.5 };
/** A seamless tile at 20 px per cm from a square of the owner's photo (`crop`, sRGB) that measures `cm` across on the cloth.
 * Slow light changes are measured on the print's ground only and flattened; the tile is wrapped with a least-error seam in
 * both directions (as peach/bolts/make_tiles.py). Refuses, with the reason, rather than give a weak tile. */
export function tileFromCrop(crop: Rgb8, cm: number): TileResult {
  const side = Math.min(crop.w, crop.h);
  if (!(cm >= LIMITS.minCm)) return { ok: false, code: 'small', detail: `the framed square is ${cm} cm across; frame at least ${LIMITS.minCm} cm of cloth` };
  if (cm > LIMITS.maxCm) return { ok: false, code: 'small', detail: `the framed square is ${cm} cm across; frame at most ${LIMITS.maxCm} cm of cloth` };
  if (side / cm < LIMITS.minPpc) return { ok: false, code: 'small', detail: `the photo shows the cloth at ${(side / cm).toFixed(1)} px per cm; at least ${LIMITS.minPpc} are needed (come closer or use a sharper photo)` };
  const S = Math.round(cm * TILE_PPC), sq = side === crop.w && side === crop.h ? crop : resize(crop, side, side, [Math.floor((crop.w - side) / 2), Math.floor((crop.h - side) / 2), Math.floor((crop.w - side) / 2) + side, Math.floor((crop.h - side) / 2) + side]);
  const im = toLin(resize(sq, S, S));
  // glare: blown-out pixels on a cloth whose ground is not white
  const ground = groundOf(im), gL = lab(ground)[0];
  let clipped = 0;
  const clipMask = new Uint8Array(S * S);
  for (let i = 0; i < S * S; i++) if (Math.min(im.data[i * 3], im.data[i * 3 + 1], im.data[i * 3 + 2]) >= 0.955) { clipMask[i] = 1; clipped++; }
  // white embroidery on a light ground (broderie anglaise, No. 28-30) is white too: thin threads spread evenly over the cloth
  // and repeating with the print, where a reflection is one soft patch; such white waits for the print's period, below
  const burnt = gL < 88 && clipped / (S * S) > LIMITS.clipped;
  const glare: TileResult = { ok: false, code: 'glare', detail: `${(clipped / S / S * 100).toFixed(1)} % of the cloth is burnt white by a reflection` };
  if (burnt && !fineAndEven(clipMask, S, clipped)) return glare;
  // the light: the ground's brightness, smoothed (where the print covers most of the cloth, the whole cloth's)
  const gLab = lab(ground), Y = new Float32Array(S * S), onG = new Float32Array(S * S);
  let gn = 0;
  for (let i = 0; i < S * S; i++) {
    const c = [im.data[i * 3], im.data[i * 3 + 1], im.data[i * 3 + 2]];
    Y[i] = c[0] * LUMW[0] + c[1] * LUMW[1] + c[2] * LUMW[2];
    const L = lab(c);
    if (Math.hypot(L[1] - gLab[1], L[2] - gLab[2]) < 10 && Math.abs(L[0] - gLab[0]) < 25) { onG[i] = 1; gn++; }
  }
  const hasGround = gn >= 0.25 * S * S;
  if (!hasGround) onG.fill(1);
  const sigma = S / 6, light = maskedBlur(Y, onG, S, sigma);
  let lo = Infinity, hi = 0;
  const vals: number[] = [];
  const m0 = Math.round(S * 0.08);
  for (let y = m0; y < S - m0; y += 2) for (let x = m0; x < S - m0; x += 2) { const v = light[y * S + x]; lo = Math.min(lo, v); hi = Math.max(hi, v); vals.push(v); }
  const med = median(vals), ratio = hi / Math.max(lo, 1e-6);
  if (hi / med > LIMITS.hotspot && lo / med > 0.85) return { ok: false, code: 'glare', detail: `a bright reflection: one part of the cloth is ${Math.round((hi / med - 1) * 100)} % lighter than the rest` };
  // the raw falloff only stops a photo whose dark side is too dark to bring back (flattening multiplies its noise); what
  // decides is the unevenness left after flattening, below
  if (hasGround && ratio > LIMITS.uneven) return { ok: false, code: 'uneven', detail: `one side of the square gets ${Math.round(ratio * 10) / 10} times less light than the other (at most ${LIMITS.uneven})` };
  for (let i = 0; i < S * S; i++) { const f = med / Math.max(light[i], 1e-6); for (let c = 0; c < 3; c++) im.data[i * 3 + c] = Math.min(1, im.data[i * 3 + c] * f); }
  const Yf = new Float32Array(S * S);
  for (let i = 0; i < S * S; i++) Yf[i] = im.data[i * 3] * LUMW[0] + im.data[i * 3 + 1] * LUMW[1] + im.data[i * 3 + 2] * LUMW[2];
  // sharpness, on the flattened cloth at 20 px per cm, or at the photo's own resolution when it has fewer pixels (a sharp photo
  // at 12 px per cm, brought up to 20, is not blurred); calibrated on the shop's own tiles (docs/PICTURES.md)
  const own = Math.round(S * Math.min(1, side / cm / TILE_PPC));
  const sharp = own < S ? sharpnessOf(shrink(Yf, S, own), own, own) : sharpnessOf(Yf, S, S);
  if (sharp < LIMITS.sharp) return { ok: false, code: 'blur', detail: `the photo is blurred (sharpness ${sharp.toFixed(2)}; at least ${LIMITS.sharp})` };
  // the tile: the size at which the cloth matches itself best across the joint, then a least-error seam each way
  const ov = Math.round(Math.max(2, Math.min(6, cm * 0.15)) * TILE_PPC), d = Math.round(Math.max(1, Math.min(4, cm * 0.1)) * TILE_PPC);
  const T0 = Math.min(Math.round(LIMITS.maxTileCm * TILE_PPC), S - ov - d - 2), Tmin = Math.round(LIMITS.minTileCm * TILE_PPC);
  if (T0 - d < Tmin) return { ok: false, code: 'small', detail: `the square leaves a tile of ${((T0 - d) / TILE_PPC).toFixed(1)} cm; frame a larger square (about ${Math.ceil(LIMITS.minTileCm + 2 * (ov + d) / TILE_PPC)} cm or more)` };
  const g = new Float32Array(S * S * 3);
  for (let i = 0; i < S * S; i++) { const L = lab([im.data[i * 3], im.data[i * 3 + 1], im.data[i * 3 + 2]]); g[i * 3] = L[0]; g[i * 3 + 1] = L[1]; g[i * 3 + 2] = L[2]; }
  let best: [number, number, number, number, number, number, number] | null = null;
  for (const fy of [0, 0.5, 1]) for (const fx of [0, 0.5, 1]) {
    const x0 = Math.trunc((S - T0 - ov - d - 1) * fx), y0 = Math.trunc((S - T0 - ov - d - 1) * fy);
    const [tx, ex, mx] = bestT(g, S, x0, y0, T0, Tmin, ov, 0), [ty, ey, my] = bestT(g, S, x0, y0, T0, Tmin, ov, 1);
    if (tx && ty && (!best || ex + ey < best[0])) best = [ex + ey, x0, y0, tx, ty, mx, my];
  }
  if (!best) return { ok: false, code: 'small', detail: 'the square is too small to find a repeat' };
  const [, x0, y0, tx, ty, mx, my] = best;
  // what the flattening cannot even out (a hard shadow, a fold, the band of reflection on a roll in its plastic): the photo
  // averaged over one period of the print is its light alone, whatever the print; a smooth light (a window's falloff, the lens's
  // vignetting) fits a quadratic surface and is what the flattening corrects, the rest stays on the cloth
  const px = period(g, S, tx, 0), py = period(g, S, ty, 1);
  const periodic = shiftErr(g, S, px, 0) <= PERIOD_ERR && shiftErr(g, S, py, 1) <= PERIOD_ERR;
  if (burnt && !(periodic && clipRepeat(clipMask, S, px, py) >= LIMITS.clipRepeat)) return glare;
  const resid = periodic ? lightResidual(Y, S, px, py) : 1;
  if (resid > LIMITS.residual) return { ok: false, code: 'uneven', detail: `after evening out the light, one part of the cloth is still ${Math.round((resid - 1) * 100)} % lighter than another (at most ${Math.round((LIMITS.residual - 1) * 100)} %): a shadow, a fold or a curved roll` };
  // the repeat must hold over the whole square, not only where it was measured: a print that never repeats (a
  // placement print, or one larger than the square) can match itself in one band and would be wrapped at a false size
  const fit = Math.max(repeatFit(g, S, tx, 0, mx), repeatFit(g, S, ty, 1, my));
  if (fit > LIMITS.repeat) return { ok: false, code: 'repeat', detail: `the print does not repeat itself within the square (${fit.toFixed(2)}; at most ${LIMITS.repeat}): frame at least two repeats of the print` };
  const cw = tx + ov, chh = ty + ov, cropLab = new Float32Array(cw * chh * 3), cropLin = new Float32Array(cw * chh * 3);
  for (let y = 0; y < chh; y++) for (let x = 0; x < cw; x++) for (let c = 0; c < 3; c++) {
    cropLab[(y * cw + x) * 3 + c] = g[((y0 + y) * S + x0 + x) * 3 + c]; cropLin[(y * cw + x) * 3 + c] = im.data[((y0 + y) * S + x0 + x) * 3 + c];
  }
  const a = wrapX(cropLin, cropLab, cw, chh, tx, ov);
  const b = wrapX(transpose(a.lin, tx, chh), transpose(a.lab, tx, chh), chh, tx, ty, ov);
  const lin = transpose(b.lin, ty, tx);
  const seam = Math.max(a.cost, b.cost);
  if (seam > LIMITS.seam) return { ok: false, code: 'seam', detail: `the joint would show (${seam.toFixed(1)} times the cloth's own contrast; at most ${LIMITS.seam})` };
  const tile = new Uint8Array(tx * ty * 3);
  for (let i = 0; i < tile.length; i++) tile[i] = byte(lin[i]);
  return { ok: true, tile: { w: tx, h: ty, data: tile }, cm: [tx / TILE_PPC, ty / TILE_PPC], light: Math.round(ratio * 100) / 100, seam: Math.round(seam * 100) / 100 };
}
/** White that may be the cloth's own (thin embroidery threads, eyelets' rims): most burnt pixels touch an unburnt one, and every
 * cell of a 4 x 4 grid holds at least a quarter of its share. A reflection is a solid patch in a few cells. Measured on the live
 * tiles of No. 28-30 laid 2 x 2: edge share 0.95 or more, all 16 cells; a glare patch: 0.03, 8 cells. */
export function fineAndEven(mask: Uint8Array, S: number, n: number): boolean {
  const G = 4, cells = new Array<number>(G * G).fill(0);
  let edge = 0;
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const i = y * S + x;
    if (!mask[i]) continue;
    cells[Math.floor(y * G / S) * G + Math.floor(x * G / S)]++;
    if (x === 0 || y === 0 || x === S - 1 || y === S - 1 || !mask[i - 1] || !mask[i + 1] || !mask[i - S] || !mask[i + S]) edge++;
  }
  return edge / Math.max(n, 1) >= LIMITS.clipEdge && Math.min(...cells) >= n / (G * G) / 4;
}
/** The share of burnt pixels found again (within 2 px) one period of the print away, along x and along y (the smaller of the
 * two): the cloth's own white repeats with its print; flecks of reflection do not. */
export function clipRepeat(mask: Uint8Array, S: number, px: number, py: number): number {
  const along = (p: number, axis: 0 | 1) => {
    let n = 0, hit = 0;
    for (let y = 0; y < (axis ? S - p - 2 : S); y++) for (let x = 0; x < (axis ? S : S - p - 2); x++) {
      if (!mask[y * S + x]) continue;
      n++;
      const X = axis ? x : x + p, Y = axis ? y + p : y;
      found: for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
        const xx = X + dx, yy = Y + dy;
        if (xx >= 0 && yy >= 0 && xx < S && yy < S && mask[yy * S + xx]) { hit++; break found; }
      }
    }
    return n ? hit / n : 0;
  };
  return Math.min(along(px, 0), along(py, 1));
}
/** A square plane brought down from S to s pixels a side by area averaging. */
function shrink(src: Float32Array, S: number, s: number): Float32Array {
  const out = new Float32Array(s * s), k = S / s;
  for (let y = 0; y < s; y++) for (let x = 0; x < s; x++) {
    const y0 = y * k, y1 = y0 + k, x0 = x * k, x1 = x0 + k;
    let a = 0, w = 0;
    for (let yy = Math.floor(y0); yy < Math.min(S, Math.ceil(y1)); yy++) {
      const wy = Math.min(y1, yy + 1) - Math.max(y0, yy);
      for (let xx = Math.floor(x0); xx < Math.min(S, Math.ceil(x1)); xx++) { const ww = wy * (Math.min(x1, xx + 1) - Math.max(x0, xx)); a += src[yy * S + xx] * ww; w += ww; }
    }
    out[y * s + x] = a / w;
  }
  return out;
}
/** How far the cloth (L* plane of g) differs from itself shifted by s px along an axis, sampled every 3 px. */
function shiftErr(g: Float32Array, S: number, s: number, axis: 0 | 1): number {
  let e = 0, n = 0;
  for (let y = 0; y < (axis ? S - s : S); y += 3) for (let x = 0; x < (axis ? S : S - s); x += 3) {
    e += Math.abs(g[(y * S + x) * 3] - g[((axis ? y + s : y) * S + (axis ? x : x + s)) * 3]); n++;
  }
  return n ? e / n : Infinity;
}
/** The print's own period along an axis: the tile size T found by the seam search may be several periods; the smallest
 * T / k (at least 1 cm) that matches itself about as well as T is the period. */
export function period(g: Float32Array, S: number, T: number, axis: 0 | 1): number {
  const e0 = shiftErr(g, S, T, axis);
  for (let k = 8; k >= 2; k--) { const s = Math.round(T / k); if (s >= TILE_PPC && shiftErr(g, S, s, axis) <= 1.25 * e0 + 0.5) return s; }
  return T;
}
/** A shift by a period leaves the print's L* within this (mean absolute difference) on a flat photo; above it the cloth does
 * not repeat by that shift (a roll, a print larger than half the square) and its light cannot be told from its print. */
const PERIOD_ERR = 4;
/** The light left after flattening: the photo's mean over one period (w x h) of the print at every 4 px, against the best
 * quadratic surface through it (in log), as the largest ratio between the two. */
export function lightResidual(Y: Float32Array, S: number, w: number, h: number): number {
  const W = S + 1, I = new Float64Array(W * W);
  for (let y = 0; y < S; y++) { let row = 0; for (let x = 0; x < S; x++) { row += Y[y * S + x]; I[(y + 1) * W + x + 1] = I[y * W + x + 1] + row; } }
  const pts: [number, number, number][] = [];
  for (let y = 0; y + h <= S; y += 4) for (let x = 0; x + w <= S; x += 4) {
    const m = I[(y + h) * W + x + w] - I[y * W + x + w] - I[(y + h) * W + x] + I[y * W + x];
    if (m > 0) pts.push([(x + w / 2) / S - 0.5, (y + h / 2) / S - 0.5, Math.log(m / (w * h))]);
  }
  if (pts.length < 12) return 1;
  // least squares for v = a + b x + c y + d x² + e y² + f x y (normal equations, Gaussian elimination)
  const basis = (x: number, y: number) => [1, x, y, x * x, y * y, x * y];
  const A = Array.from({ length: 6 }, () => new Float64Array(7));
  for (const [x, y, v] of pts) { const f = basis(x, y); for (let i = 0; i < 6; i++) { for (let j = 0; j < 6; j++) A[i][j] += f[i] * f[j]; A[i][6] += f[i] * v; } }
  for (let i = 0; i < 6; i++) A[i][i] += 1e-9;
  for (let c = 0; c < 6; c++) {
    let p = c; for (let r = c + 1; r < 6; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r;
    [A[c], A[p]] = [A[p], A[c]];
    for (let r = 0; r < 6; r++) if (r !== c) { const k = A[r][c] / A[c][c]; for (let j = c; j < 7; j++) A[r][j] -= k * A[c][j]; }
  }
  const coef = A.map((row, i) => row[6] / row[i]);
  let worst = 0;
  for (const [x, y, v] of pts) { const f = basis(x, y); let fit = 0; for (let i = 0; i < 6; i++) fit += coef[i] * f[i]; worst = Math.max(worst, Math.abs(v - fit)); }
  return Math.exp(worst);
}
/** A Gaussian blur of a w x h plane (reflected edges), separable. */
export function gaussBlur(src: Float32Array, w: number, h: number, sigma: number): Float32Array {
  const r = Math.max(1, Math.ceil(sigma * 3)), k = new Float32Array(2 * r + 1);
  let sum = 0;
  for (let i = -r; i <= r; i++) sum += k[i + r] = Math.exp(-(i * i) / (2 * sigma * sigma));
  for (let i = 0; i < k.length; i++) k[i] /= sum;
  const ref = (p: number, n: number) => { while (p < 0 || p >= n) p = p < 0 ? -p : 2 * n - 2 - p; return p; };
  const tmp = new Float32Array(w * h), out = new Float32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let a = 0; for (let j = -r; j <= r; j++) a += src[y * w + ref(x + j, w)] * k[j + r]; tmp[y * w + x] = a; }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let a = 0; for (let j = -r; j <= r; j++) a += tmp[ref(y + j, h) * w + x] * k[j + r]; out[y * w + x] = a; }
  return out;
}
/** How sharp a cloth is at 20 px per cm, from its luminance (linear Y): the detail finer than 1 px (L* minus its 1 px blur)
 * against the detail between 1 and 6 px. A blurred photo loses the first far more than the second, whatever the print's
 * contrast; a soft print (No. 7, brushed on purpose) keeps its weave and its fine edges. */
export function sharpnessOf(Y: Float32Array, w: number, h: number): number {
  const L = new Float32Array(w * h);
  for (let i = 0; i < L.length; i++) { const v = Y[i]; L[i] = v > 0.008856 ? 116 * Math.cbrt(v) - 16 : 903.3 * v; }
  const g1 = gaussBlur(L, w, h, 1), g6 = gaussBlur(g1, w, h, Math.sqrt(35));
  let fine = 0, coarse = 0;
  for (let i = 0; i < L.length; i++) { fine += Math.abs(L[i] - g1[i]); coarse += Math.abs(g1[i] - g6[i]); }
  return fine / Math.max(coarse, 1e-6);
}
function maskedBlur(v: Float32Array, m: Float32Array, S: number, sigma: number): Float32Array {
  // the light is smooth (sigma = a sixth of the square), so it is measured on a grid of at most ~160 cells a side and
  // brought back by bilinear steps: the same field in a few milliseconds instead of minutes in the browser
  const f = Math.max(1, Math.floor(S / 160)), C = Math.ceil(S / f), sg = sigma / f;
  const num = new Float64Array(C * C), den = new Float64Array(C * C);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const i = y * S + x, k = Math.floor(y / f) * C + Math.floor(x / f); num[k] += v[i] * m[i]; den[k] += m[i]; }
  const r = Math.ceil(sg * 3), kern = Float64Array.from({ length: 2 * r + 1 }, (_, i) => Math.exp(-((i - r) ** 2) / (2 * sg * sg)));
  const pass = (src: Float64Array, horiz: boolean) => {
    const out = new Float64Array(C * C);
    for (let y = 0; y < C; y++) for (let x = 0; x < C; x++) {
      let acc = 0;
      for (let j = -r; j <= r; j++) {
        let p = (horiz ? x : y) + j;
        while (p < 0 || p >= C) p = p < 0 ? -p : 2 * C - 2 - p;   // reflected at the edges
        acc += src[horiz ? y * C + p : p * C + x] * kern[j + r];
      }
      out[y * C + x] = acc;
    }
    return out;
  };
  const a = pass(pass(num, true), false), b = pass(pass(den, true), false), q = new Float64Array(C * C);
  for (let k = 0; k < C * C; k++) q[k] = a[k] / Math.max(b[k], 1e-9);
  const out = new Float32Array(S * S);
  for (let y = 0; y < S; y++) {
    const fy = Math.min(Math.max((y + 0.5) / f - 0.5, 0), C - 1), y0 = Math.floor(fy), y1 = Math.min(y0 + 1, C - 1), wy = fy - y0;
    for (let x = 0; x < S; x++) {
      const fx = Math.min(Math.max((x + 0.5) / f - 0.5, 0), C - 1), x0 = Math.floor(fx), x1 = Math.min(x0 + 1, C - 1), wx = fx - x0;
      out[y * S + x] = (q[y0 * C + x0] * (1 - wx) + q[y0 * C + x1] * wx) * (1 - wy) + (q[y1 * C + x0] * (1 - wx) + q[y1 * C + x1] * wx) * wy;
    }
  }
  return out;
}
function bestT(g: Float32Array, S: number, x0: number, y0: number, T0: number, Tmin: number, ov: number, axis: 0 | 1): [number, number, number] {
  // how well the cloth T px further on matches its start, for every T from the smallest tile to the window; the tile is
  // the largest T whose match is as good as the best one (a whole number of repeats when the print has one, so the 3D
  // bolt repeats as rarely as the photo allows), then the exact best T next to it
  // compared over as deep a band as the square allows (up to a third of the window), not only the joint's width: on a sparse
  // print a narrow band can fall on plain ground and match at a size that is not the print's repeat
  const start = axis === 0 ? x0 : y0, Bmax = Math.max(ov, Math.round(T0 / 3));
  const err = (T: number, step: number) => {
    const B = Math.min(Bmax, S - start - T);
    if (B < ov) return Infinity;
    let e = 0, n = 0;
    for (let a = 0; a < T0; a += step) for (let o = 0; o < B; o += step) {
      const ax = axis === 0 ? x0 + T + o : x0 + a, ay = axis === 0 ? y0 + a : y0 + T + o;
      if (ax >= S || ay >= S) return Infinity;
      const bx = axis === 0 ? x0 + o : x0 + a, by = axis === 0 ? y0 + a : y0 + o;
      const p = (ay * S + ax) * 3, q = (by * S + bx) * 3;
      e += (g[p] - g[q]) ** 2 + (g[p + 1] - g[q + 1]) ** 2 + (g[p + 2] - g[q + 2]) ** 2; n++;
    }
    return n ? e / n : Infinity;
  };
  const Ts: number[] = [], es: number[] = [];
  for (let T = Tmin; T <= T0; T += 2) { Ts.push(T); es.push(err(T, 6)); }
  const fin = es.filter(Number.isFinite);
  if (!fin.length) return [0, Infinity, 0];
  const lo = Math.min(...fin), mid = median(fin), cut = lo + 0.1 * (mid - lo);
  let k = es.length - 1;
  while (k > 0 && !(es[k] <= cut)) k--;
  let k0 = k;
  while (k0 > 0 && es[k0 - 1] <= cut) k0--;                // the whole run of sizes under the cut around it
  let km = k;
  for (let j = k0; j <= k; j++) if (es[j] < es[km]) km = j;   // that run's own best size, then exactly to the pixel
  let best: [number, number, number] = [0, Infinity, mid];
  for (let T = Math.max(Tmin, Ts[km] - 3); T <= Math.min(T0, Ts[km] + 3); T++) { const e = err(T, 2); if (e < best[1]) best = [T, e, mid]; }
  return best;
}
function transpose(a: Float32Array, w: number, h: number): Float32Array {
  const out = new Float32Array(a.length);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) for (let c = 0; c < 3; c++) out[(x * h + y) * 3 + c] = a[(y * w + x) * 3 + c];
  return out;
}
/** make_tiles.py wrap_x: the columns past the tile's right edge replace its first columns up to a least-difference seam;
 * `cost`: the seam's mean difference against the cloth's own neighbour-to-neighbour difference. */
function repeatFit(g: Float32Array, S: number, T: number, axis: 0 | 1, mid: number): number {
  // every pixel against the one a tile further on, over the whole square, as a share of the cloth's usual mismatch
  let e = 0, n = 0;
  for (let y = 0; y < (axis === 1 ? S - T : S); y += 3) for (let x = 0; x < (axis === 0 ? S - T : S); x += 3) {
    const p = (y * S + x) * 3, q = axis === 0 ? p + T * 3 : p + T * S * 3;
    e += (g[p] - g[q]) ** 2 + (g[p + 1] - g[q + 1]) ** 2 + (g[p + 2] - g[q + 2]) ** 2; n++;
  }
  return n && mid > 0 ? Math.sqrt(e / n / mid) : 0;
}
function wrapX(lin: Float32Array, labA: Float32Array, w: number, h: number, T: number, ov: number) {
  const E = new Float64Array(h * ov);
  for (let y = 0; y < h; y++) for (let x = 0; x < ov; x++) {
    const p = (y * w + T + x) * 3, q = (y * w + x) * 3;
    E[y * ov + x] = (labA[p] - labA[q]) ** 2 + (labA[p + 1] - labA[q + 1]) ** 2 + (labA[p + 2] - labA[q + 2]) ** 2;
  }
  const C = Float64Array.from(E), back = new Int8Array(h * ov);
  for (let y = 1; y < h; y++) for (let x = 0; x < ov; x++) {
    let k = 0, v = C[(y - 1) * ov + x];
    if (x > 0 && C[(y - 1) * ov + x - 1] < v) { v = C[(y - 1) * ov + x - 1]; k = -1; }
    if (x < ov - 1 && C[(y - 1) * ov + x + 1] < v) { v = C[(y - 1) * ov + x + 1]; k = 1; }
    C[y * ov + x] += v; back[y * ov + x] = k;
  }
  const path = new Int32Array(h);
  let bx = 0;
  for (let x = 1; x < ov; x++) if (C[(h - 1) * ov + x] < C[(h - 1) * ov + bx]) bx = x;
  path[h - 1] = bx;
  for (let y = h - 1; y > 0; y--) path[y - 1] = path[y] + back[y * ov + path[y]];
  const outLin = new Float32Array(h * T * 3), outLab = new Float32Array(h * T * 3);
  let seamE = 0, nat = 0, nn = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < T; x++) {
    const src = x < path[y] ? y * w + T + x : y * w + x;
    for (let c = 0; c < 3; c++) { outLin[(y * T + x) * 3 + c] = lin[src * 3 + c]; outLab[(y * T + x) * 3 + c] = labA[src * 3 + c]; }
  }
  for (let y = 0; y < h; y++) {
    seamE += E[y * ov + path[y]];
    for (let x = 0; x < T - 1; x += 3) { const p = (y * T + x) * 3, q = p + 3; nat += (outLab[p] - outLab[q]) ** 2 + (outLab[p + 1] - outLab[q + 1]) ** 2 + (outLab[p + 2] - outLab[q + 2]) ** 2; nn++; }
  }
  return { lin: outLin, lab: outLab, cost: Math.sqrt((seamE / h) / Math.max(nat / nn, 1e-6)) };
}

// ---------- the renditions a picture is saved as (studio.py make, real-media.py) ----------
/** The bolt's copies: display 1200, zoom 1600, thumb 480, ai 511 and the 160 px swatch cut from the lit top face. */
export function boltRenditions(master: Rgb8, box: [number, number, number, number]) {
  return { display: fit(master, GATE.bolt), zoom: fit(master, GATE.zoom), thumb: fit(master, 480), ai: fit(master, 511), swatch: resize(master, 160, 160, box) };
}
/** A garment's copies: display 768 x 960, thumb and ai. */
export const modelRenditions = (img: Rgb8) => ({ display: img, thumb: fit(img, 480), ai: fit(img, 511) });
/** A picture id the admin's studio gives: the version digit 9 (the seed's ids carry 5, an upload's 4, the PC studio's 8). */
export function studioId(random: Uint8Array): string {
  const h = Array.from(random.subarray(0, 16), b => b.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-9${h.slice(13, 16)}-${'89ab'[parseInt(h[16], 16) & 3]}${h.slice(17, 20)}-${h.slice(20, 32)}`;
}
export const isAdminStudioId = (id: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-9[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(id);
