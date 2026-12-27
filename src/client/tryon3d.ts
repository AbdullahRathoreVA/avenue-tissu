// Essayage 3D (3D try-on): a tailor's dress form (linen torso, walnut neck cap and arm plates, brass pole, walnut
// tripod) wearing a sleeveless square-neck sundress, a blouse and skirt, or a shirt dress sewn from the chosen
// colourway. Hand-written WebGL 1 like drape.ts: no library, no model file, one small shader. Every surface is
// procedural (lathed torso and garments, lofted sleeves, straps and tripod legs), built once per visit in a worker
// and cached; folds are smooth radial waves with their own soft shadow. The colourway image (a real roll photo or a
// drawn swatch) is resampled into a power-of-two texture and repeated at life size.
// Resolution is capped at 2x and never drops under 1.25x on a slow device, drawing pauses while hidden or covered,
// reduced motion keeps the figure still, and without WebGL the model photo (or the fabric) is shown instead.

import { CLOTH_CODE, clothSheen, type Cloth } from '../core/tryon.ts';
export type Garment = 'dress' | 'set' | 'shirt';
/** One colourway. `texture` is the fabric image (roll photo or drawn swatch), `tileCm` the fabric width that image
 *  shows, `model` the model picture shown when 3D is not available. */
export interface TryOnVariant { id: string; name: string; texture: string; hex: string; tileCm?: number; model?: string }
export interface TryOnFabric { title: string; variants: TryOnVariant[]; startId?: string; sheen?: number; /** satin, velours or popeline light (core/tryon.ts clothOf) */ cloth?: Cloth }
export interface TryOnOpts extends TryOnFabric {
  lang: string; labels: Record<string, string>; garment?: Garment;
  /** compact: only the stage and a small garment switch (the product page's own swatches choose the colour) */ compact?: boolean;
  /** extra controls placed in the side panel (the studio's fabric list) */ side?: HTMLElement;
  /** a picture shown in the stage while the 3D loads (the 3D Studio's own picture); `idea` (a model picture) adds the "Sewing idea" label */ poster?: { src: string; idea?: boolean };
  onVariant?: (id: string) => void; onGarment?: (g: Garment) => void; /** any touch, drag, key or button */ onInteract?: () => void;
  /** the still tier (client/tier.ts): no WebGL context is asked for, the picture is shown with the « not available » line */ still?: boolean;
}
export interface TryOn { root: HTMLElement; setVariant(id: string): void; setGarment(g: Garment): void; setFabric(f: TryOnFabric): void; reset(): void; destroy(): void }

export const GARMENTS: Garment[] = ['dress', 'set', 'shirt'];
const HEM: Record<Garment, number> = { dress: .42, set: .4, shirt: .44 };
const DEF: Record<string, string> = { title: '3D try-on', hint: 'Drag to turn', dress: 'Dress', set: 'Blouse and skirt', shirt: 'Shirt dress', colour: 'Colour', close: 'Close', garment: 'Garment',
  help: 'Zoom with the wheel or two fingers. Double-click to return to the starting view.', note: 'Indicative 3D preview, motif size approximate. You receive the fabric unsewn, cut to your length: the garment is a sewing idea.', nogl: '3D is not available on this device, so here is the picture.', idea: 'Sewing idea' };
/** the i18n keys the viewer reads, as `tryon.<key>` */
export const TRYON_LABELS = Object.keys(DEF);
/** How much fabric an image shows. A roll photo is a crop of one roll's face in a phone photo of stacked rolls: its
 *  short side runs round the roll, about 11 cm of fabric (the visible face of a 40 m roll of light fabric is 11 to
 *  13 cm across, and a crop keeps 60 to 90 % of it), its
 *  long side along the roll, across the fabric's 110 cm width. The drawn swatches show 20 cm (src/core/swatch.ts).
 *  The preview says the motif size is approximate. */
export const PHOTO_SHORT_CM = 11, SWATCH_TILE_CM = 20;

// ---------- small maths ----------
type V3 = [number, number, number];
interface Mesh { v: Float32Array; i: Uint16Array; mat: number }
const FAB = 0, FORM = 1, WOOD = 2, SHADOW = 3, METAL = 4, PEARL = 5;
const PI = Math.PI, TAU = PI * 2;
const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const sstep = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const bell = (x: number, c: number, w: number) => Math.exp(-(((x - c) / w) ** 2));
const smax = (a: number, b: number, k: number) => { const h = clamp(.5 + .5 * (a - b) / k, 0, 1); return mix(b, a, h) + k * h * (1 - h); };
const hyp = (x: number, y: number, z = 0) => Math.sqrt(x * x + y * y + z * z); // Math.hypot is several times slower
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: V3): V3 => { const l = hyp(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const wrapA = (th: number) => Math.abs(Math.atan2(Math.sin(th), Math.cos(th))); // 0 at the front, PI at the back
// superellipse cross-section: th = 0 is the front (+z), th = PI / 2 the side at +x
const se = (th: number, a: number, b: number, n: number): [number, number] => { const s = Math.sin(th), c = Math.cos(th), e = 2 / n; return [a * Math.sign(s) * Math.abs(s) ** e, b * Math.sign(c) * Math.abs(c) ** e]; };
// monotone cubic through keys (no overshoot between measurements)
function pchip(xs: number[], ys: number[]) {
  const n = xs.length, h: number[] = [], d: number[] = [], m: number[] = [];
  for (let k = 0; k < n - 1; k++) { h[k] = xs[k + 1] - xs[k]; d[k] = (ys[k + 1] - ys[k]) / h[k]; }
  m[0] = d[0]; m[n - 1] = d[n - 2];
  for (let k = 1; k < n - 1; k++) m[k] = d[k - 1] * d[k] <= 0 ? 0 : (3 * h[k] + 3 * h[k - 1]) / ((2 * h[k] + h[k - 1]) / d[k - 1] + (h[k] + 2 * h[k - 1]) / d[k]);
  return (x: number) => {
    x = clamp(x, xs[0], xs[n - 1]); let k = 0; while (k < n - 2 && x > xs[k + 1]) k++;
    const t = (x - xs[k]) / h[k], t2 = t * t, t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * ys[k] + (t3 - 2 * t2 + t) * h[k] * m[k] + (3 * t2 - 2 * t3) * ys[k + 1] + (t3 - t2) * h[k] * m[k + 1];
  };
}
const lerpTab = (xs: number[], ys: number[], x: number) => {
  const n = xs.length - 1; if (x <= xs[0]) return ys[0]; if (x >= xs[n]) return ys[n];
  let lo = 0, hi = n; while (hi - lo > 1) { const md = (lo + hi) >> 1; if (xs[md] <= x) lo = md; else hi = md; }
  return mix(ys[lo], ys[hi], (x - xs[lo]) / (xs[hi] - xs[lo]));
};

// ---------- mesh builders ----------
// Rows of points (x, y, z per column) and soft shadow -> smooth normals, texture coordinates in metres along the
// surface (from the middle column and from the first row) and a winding that keeps gl_FrontFacing on the
// outside, so the inside of a garment can be shaded darker. Rows are rings around the piece.
function surface(P: number[][], A: number[][], wrap: boolean, mat: number): Mesh {
  const rows = P.length, cols = P[0].length / 3, n = rows * cols, X = new Float32Array(n * 3), Nn = new Float32Array(n * 3);
  P.forEach((r, j) => X.set(r, j * cols * 3));
  const at = (i: number, j: number) => (j * cols + i) * 3;
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
    const a = at(i < cols - 1 ? i + 1 : wrap ? 1 : i, j), b = at(i ? i - 1 : wrap ? cols - 2 : 0, j), c = at(i, j < rows - 1 ? j + 1 : j), d = at(i, j ? j - 1 : 0);
    const ux = X[a] - X[b], uy = X[a + 1] - X[b + 1], uz = X[a + 2] - X[b + 2], vx = X[c] - X[d], vy = X[c + 1] - X[d + 1], vz = X[c + 2] - X[d + 2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, l = hyp(nx, ny, nz), o = at(i, j);
    if (l > 1e-14) { Nn[o] = nx / l; Nn[o + 1] = ny / l; Nn[o + 2] = nz / l; } else Nn[o] = NaN;
  }
  // a pole (a row shrunk to one point) takes the mean normal of the next row
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
    const o = at(i, j); if (!isNaN(Nn[o])) continue;
    const jj = j < rows - 1 ? j + 1 : j - 1; let sx = 0, sy = 0, sz = 0;
    for (let q = 0; q < cols; q++) { const p = at(q, jj); if (!isNaN(Nn[p])) { sx += Nn[p]; sy += Nn[p + 1]; sz += Nn[p + 2]; } }
    const l = hyp(sx, sy, sz) || 1; Nn[o] = sx / l; Nn[o + 1] = sy / l; Nn[o + 2] = sz / l;
  }
  // outward: tested on a middle vertex against the centre of its ring
  const jm = rows >> 1, im = Math.min(cols - 2, (cols - 1) >> 1); let cx = 0, cy = 0, cz = 0;
  for (let i = 0; i < cols; i++) { const p = at(i, jm); cx += X[p]; cy += X[p + 1]; cz += X[p + 2]; }
  const pm = at(im, jm), out = (X[pm] - cx / cols) * Nn[pm] + (X[pm + 1] - cy / cols) * Nn[pm + 1] + (X[pm + 2] - cz / cols) * Nn[pm + 2] < 0 ? -1 : 1;
  const U = new Float32Array(n), W = new Float32Array(n), i0 = (cols - 1) >> 1;
  const dist = (p: number, q: number) => hyp(X[p] - X[q], X[p + 1] - X[q + 1], X[p + 2] - X[q + 2]);
  for (let j = 0; j < rows; j++) {
    for (let i = i0 + 1; i < cols; i++) U[j * cols + i] = U[j * cols + i - 1] + dist(at(i, j), at(i - 1, j));
    for (let i = i0 - 1; i >= 0; i--) U[j * cols + i] = U[j * cols + i + 1] - dist(at(i, j), at(i + 1, j));
  }
  for (let i = 0; i < cols; i++) for (let j = 1; j < rows; j++) W[j * cols + i] = W[(j - 1) * cols + i] + dist(at(i, j), at(i, j - 1));
  const down = X[at(i0, rows - 1) + 1] <= X[at(i0, 0) + 1] ? 1 : -1; // the image stays upright on the body
  const V = new Float32Array(n * 9);
  for (let j = 0, k = 0; j < rows; j++) for (let i = 0; i < cols; i++, k++) {
    const o = k * 9, p = k * 3;
    V[o] = X[p]; V[o + 1] = X[p + 1]; V[o + 2] = X[p + 2]; V[o + 3] = Nn[p] * out; V[o + 4] = Nn[p + 1] * out; V[o + 5] = Nn[p + 2] * out;
    V[o + 6] = U[k]; V[o + 7] = W[k] * down; V[o + 8] = A[j][i];
  }
  const jq = Math.min(jm, rows - 2), qa = at(im, jq), qb = at(im + 1, jq), qc = at(im, jq + 1);
  const g = cross([X[qc] - X[qa], X[qc + 1] - X[qa + 1], X[qc + 2] - X[qa + 2]], [X[qb] - X[qa], X[qb + 1] - X[qa + 1], X[qb + 2] - X[qa + 2]]);
  const flip = (g[0] * Nn[qa] + g[1] * Nn[qa + 1] + g[2] * Nn[qa + 2]) * out < 0;
  const I = new Uint16Array((cols - 1) * (rows - 1) * 6);
  for (let j = 0, k = 0; j < rows - 1; j++) for (let i = 0; i < cols - 1; i++) {
    const a = j * cols + i, b = a + 1, c = a + cols, d = c + 1;
    if (flip) { I[k++] = a; I[k++] = b; I[k++] = c; I[k++] = b; I[k++] = d; I[k++] = c; }
    else { I[k++] = a; I[k++] = c; I[k++] = b; I[k++] = b; I[k++] = c; I[k++] = d; }
  }
  return { v: V, i: I, mat };
}
// a rolled edge (hem, neckline, sleeve end): two extra rows curling inwards give the cloth a visible thickness
function lip(P: number[][], A: number[][], start: boolean, r: number) {
  const e = start ? P[0] : P[P.length - 1], q = start ? P[1] : P[P.length - 2], ae = start ? A[0] : A[A.length - 1], n = e.length / 3;
  let cx = 0, cy = 0, cz = 0; for (let k = 0; k < e.length; k += 3) { cx += e[k]; cy += e[k + 1]; cz += e[k + 2]; }
  const c: V3 = [cx / n, cy / n, cz / n], r1: number[] = [], r2: number[] = [];
  for (let k = 0; k < e.length; k += 3) {
    const p: V3 = [e[k], e[k + 1], e[k + 2]], d = unit(sub(p, [q[k], q[k + 1], q[k + 2]]));
    let w = sub(c, p); w = unit(sub(w, [d[0] * dot(w, d), d[1] * dot(w, d), d[2] * dot(w, d)]));
    r1.push(p[0] + (w[0] + d[0]) * r, p[1] + (w[1] + d[1]) * r, p[2] + (w[2] + d[2]) * r); r2.push(p[0] + w[0] * 2 * r, p[1] + w[1] * 2 * r, p[2] + w[2] * 2 * r);
  }
  if (start) { P.unshift(r2, r1); A.unshift(ae.map(x => x * .78), ae.map(x => x * .92)); } else { P.push(r1, r2); A.push(ae.map(x => x * .92), ae.map(x => x * .78)); }
}
interface Lathe { cols: number; rows: number; th0?: number; th1?: number; f: (th: number, t: number) => number[]; lipA?: number; lipB?: number; mat?: number }
function lathe(L: Lathe): Mesh {
  const th0 = L.th0 ?? -PI, th1 = L.th1 ?? PI, P: number[][] = [], A: number[][] = [];
  for (let j = 0; j <= L.rows; j++) {
    const row: number[] = [], ao: number[] = [];
    for (let i = 0; i <= L.cols; i++) { const q = L.f(mix(th0, th1, i / L.cols), j / L.rows); row.push(q[0], q[1], q[2]); ao.push(q[3] ?? 1); }
    P.push(row); A.push(ao);
  }
  if (L.lipA) lip(P, A, true, L.lipA);
  if (L.lipB) lip(P, A, false, L.lipB);
  return surface(P, A, th1 - th0 > TAU - 1e-6, L.mat ?? FAB);
}
interface Path { at(s: number): V3; len: number; knots: number[] }
function path(pts: V3[]): Path { // Catmull-Rom through the points, walked by arc length
  const P: V3[] = [], K: number[] = [], m = 30;
  for (let k = 0; k < pts.length - 1; k++) {
    const a = pts[Math.max(0, k - 1)], b = pts[k], c = pts[k + 1], d = pts[Math.min(pts.length - 1, k + 2)];
    K.push(P.length);
    for (let q = 0; q < m; q++) { const t = q / m, t2 = t * t, t3 = t2 * t; P.push([0, 1, 2].map(i => .5 * (2 * b[i] + (c[i] - a[i]) * t + (2 * a[i] - 5 * b[i] + 4 * c[i] - d[i]) * t2 + (3 * b[i] - a[i] - 3 * c[i] + d[i]) * t3)) as V3); }
  }
  K.push(P.length); P.push(pts[pts.length - 1]);
  const L = [0]; for (let k = 1; k < P.length; k++) L.push(L[k - 1] + hyp(P[k][0] - P[k - 1][0], P[k][1] - P[k - 1][1], P[k][2] - P[k - 1][2]));
  const len = L[L.length - 1];
  return { len, knots: K.map(k => L[k] / len), at(s: number) {
    const x = clamp(s, 0, 1) * len; let lo = 0, hi = L.length - 1;
    while (hi - lo > 1) { const md = (lo + hi) >> 1; if (L[md] <= x) lo = md; else hi = md; }
    const f = (x - L[lo]) / ((L[hi] - L[lo]) || 1); return [mix(P[lo][0], P[hi][0], f), mix(P[lo][1], P[hi][1], f), mix(P[lo][2], P[hi][2], f)];
  } };
}
interface Tube { p: Path; s0: number; s1: number; rows: number; cols: number; r: (s: number) => number[]; d?: (s: number, ph: number) => number; ao?: (s: number, ph: number) => number; n0: V3; lipEnd?: number; mat?: number }
function tube(k: Tube): Mesh {
  const P: number[][] = [], A: number[][] = []; let N = k.n0;
  for (let j = 0; j <= k.rows; j++) {
    const s = mix(k.s0, k.s1, j / k.rows), c = k.p.at(s), T = unit(sub(k.p.at(s + 1e-3), k.p.at(s - 1e-3)));
    N = unit(sub(N, [T[0] * dot(T, N), T[1] * dot(T, N), T[2] * dot(T, N)])); // parallel transport: no twist
    const B = cross(T, N), [rx, rz] = k.r(s), row: number[] = [], ao: number[] = [];
    for (let i = 0; i <= k.cols; i++) {
      const ph = -PI + TAU * i / k.cols, d = k.d ? k.d(s, ph) : 0, x = Math.cos(ph) * (rx + d), z = Math.sin(ph) * (rz + d); // closes on the inner side
      row.push(c[0] + N[0] * x + B[0] * z, c[1] + N[1] * x + B[1] * z, c[2] + N[2] * x + B[2] * z); ao.push(k.ao ? k.ao(s, ph) : 1);
    }
    P.push(row); A.push(ao);
  }
  if (k.lipEnd) lip(P, A, false, k.lipEnd);
  return surface(P, A, true, k.mat ?? FAB);
}
function merge(ms: Mesh[]): Mesh {
  const nv = ms.reduce((a, m) => a + m.v.length, 0), ni = ms.reduce((a, m) => a + m.i.length, 0), v = new Float32Array(nv), i = new Uint16Array(ni);
  let ov = 0, oi = 0;
  for (const m of ms) { v.set(m.v, ov); for (let k = 0; k < m.i.length; k++) i[oi + k] = m.i[k] + ov / 9; ov += m.v.length; oi += m.i.length; }
  return { v, i, mat: ms[0].mat };
}
function mirror(m: Mesh): Mesh {
  const v = m.v.slice(), i = m.i.slice();
  for (let k = 0; k < v.length; k += 9) { v[k] = -v[k]; v[k + 3] = -v[k + 3]; v[k + 6] = -v[k + 6]; }
  for (let k = 0; k < i.length; k += 3) { const t = i[k + 1]; i[k + 1] = i[k + 2]; i[k + 2] = t; }
  return { v, i, mat: m.mat };
}
// a small solid of revolution (cap, knob, pole, button) from [radius, height] rows, placed with its axis along n
function disc(prof: number[][], c: V3, n: V3, cols: number, mat: number): Mesh {
  const ax = unit(n), t = unit(cross(Math.abs(ax[1]) < .9 ? [0, 1, 0] : [1, 0, 0], ax)), b = cross(ax, t), P: number[][] = [], A: number[][] = [];
  for (const [r, h] of prof) {
    const row: number[] = [];
    for (let i = 0; i <= cols; i++) { const a = TAU * i / cols, x = Math.cos(a) * r, y = Math.sin(a) * r; row.push(c[0] + t[0] * x + b[0] * y + ax[0] * h, c[1] + t[1] * x + b[1] * y + ax[1] * h, c[2] + t[2] * x + b[2] * y + ax[2] * h); }
    P.push(row); A.push(row.filter((_, q) => q % 3 === 0).map(() => 1));
  }
  return surface(P, A, true, mat);
}

// ---------- the dress form (metres; y up, it faces +z) ----------
// torso keys: height, half width, half depth, depth offset, squareness (superellipse exponent)
const TK = [[.76, .145, .098, -.004, 2.2], [.84, .165, .11, -.011, 2.3], [.91, .172, .116, -.015, 2.3], [.98, .16, .108, -.011, 2.2], [1.04, .134, .092, -.004, 2.05],
  [1.1, .122, .086, .002, 2], [1.17, .131, .09, .006, 2.1], [1.24, .146, .094, .006, 2.3], [1.31, .152, .09, .001, 2.6], [1.37, .164, .082, -.005, 3],
  [1.405, .172, .074, -.009, 3.2], [1.427, .163, .068, -.011, 3.1], [1.447, .13, .062, -.012, 2.8], [1.463, .09, .057, -.013, 2.4], [1.478, .064, .053, -.012, 2.1],
  [1.51, .051, .049, -.008, 2], [1.61, .046, .046, .004, 2]];
const Y0 = .76, Y1 = 1.61;
/** where the linen torso ends: hips (hidden by every skirt) and the neck, under its walnut cap */
const YB = .79, YN = 1.532;
// sleeves still follow an arm's line from the shoulder, as when a dressmaker pads a sleeve on the form
const ARM: V3[] = [[.122, 1.418, -.012], [.17, 1.372, -.014], [.203, 1.245, -.022], [.216, 1.115, -.018], [.233, .985, .01], [.249, .868, .036], [.257, .8, .049], [.26, .744, .054]];
const ARM_R = [[.03, .03], [.047, .047], [.041, .043], [.032, .034], [.031, .035], [.019, .025], [.014, .036], [.012, .03]];
// the shoulders end in flat oval arm plates, as on a tailor's form
const XP = .149, PLY = 1.366, PLZ = -.007, PRY = .054, PRZ = .039;
const plateW = (y: number, zr: number) => 1 - sstep(.95, 1.4, hyp((y - PLY) / PRY, (zr - PLZ) / PRZ));
// the walnut tripod: three legs ending in brass feet on this circle
const FOOT_R = .275, LEG_A = [PI / 3, PI, 5 * PI / 3];
interface Tables { tor(y: number): { a: number; b: number; c: number; n: number }; torso(th: number, y: number, ease?: number, fill?: boolean, bust?: number, plate?: boolean): [number, number]; sOf(y: number): number; yOf(s: number): number; arm: Path; armR(s: number): number[] }
let TABLES: Tables | null = null;
function tables(): Tables {
  if (TABLES) return TABLES;
  // the measurements as a 0.5 mm table: every vertex reads it instead of evaluating four splines
  const ys = TK.map(k => k[0]), fs = [1, 2, 3, 4].map(c => pchip(ys, TK.map(k => k[c]))), NT = 1700, tab = new Float64Array((NT + 1) * 4);
  for (let k = 0; k <= NT; k++) for (let c = 0; c < 4; c++) tab[k * 4 + c] = fs[c](Y0 + (Y1 - Y0) * k / NT);
  const tor = (y: number) => {
    const f = (clamp(y, Y0, Y1) - Y0) / (Y1 - Y0) * NT, k = Math.min(NT - 1, f | 0), w = f - k, o = k * 4;
    return { a: tab[o] + (tab[o + 4] - tab[o]) * w, b: tab[o + 1] + (tab[o + 5] - tab[o + 1]) * w, c: tab[o + 2] + (tab[o + 6] - tab[o + 2]) * w, n: tab[o + 3] + (tab[o + 7] - tab[o + 3]) * w };
  };
  const bustH = (y: number, soft: number) => .03 * (y > 1.25 ? bell(y, 1.25, .075) : bell(y, 1.25, .048 + soft));
  const lobe = (th: number, fill: boolean) => { const t = Math.abs(th); return fill && t < .42 ? 1 : bell(t, .42, .3); };
  // cross-section at height y pushed out by `ease`; `fill` bridges the bust the way fabric does; `plate` cuts the
  // form's flat arm plates
  const torso = (th: number, y: number, ease = 0, fill = false, bust = 1, plate = false): [number, number] => {
    const k = tor(y), [x0, z0] = se(th, k.a + ease, k.b + ease, k.n), w = Math.atan2(Math.sin(th), Math.cos(th)), b = bustH(clamp(y, Y0, Y1), fill ? .02 : 0) * bust * lobe(w, fill);
    let x = x0 + Math.sin(th) * b; const z = z0 + Math.cos(th) * b;
    if (plate && Math.abs(x) > XP) { const f = plateW(y, z); if (f > 0) x = Math.sign(x) * mix(Math.abs(x), XP, f); }
    return [x, z + k.c];
  };
  // rows follow the silhouette, so the shoulders get as many rows as the straight parts
  const sy: number[] = [], ss: number[] = []; let s = 0, pa = 0, pf = 0;
  for (let k = 0; k <= 600; k++) {
    const y = Y0 + (Y1 - Y0) * k / 600, q = tor(y), f = q.b + q.c + bustH(y, 0);
    if (k) s += hyp((Y1 - Y0) / 600, Math.max(Math.abs(q.a - pa), Math.abs(f - pf)));
    sy.push(y); ss.push(s); pa = q.a; pf = f;
  }
  const arm = path(ARM), kn = arm.knots, rx = pchip(kn, ARM_R.map(r => r[0])), rz = pchip(kn, ARM_R.map(r => r[1]));
  const armR = (s: number) => { const tip = s > .93 ? Math.sqrt(Math.max(0, 1 - ((s - .93) / .07) ** 2)) : 1; return [rx(s) * tip, rz(s) * tip]; };
  return TABLES = { tor, torso, sOf: (y: number) => lerpTab(sy, ss, y), yOf: (v: number) => lerpTab(ss, sy, v), arm, armR };
}

function formMeshes(): Mesh[] {
  const T = tables(), s0 = T.sOf(YB), s1 = T.sOf(YN);
  // linen torso: a soft shadow under the bust and at the base of the neck
  const torso = lathe({ cols: 80, rows: 96, mat: FORM, f: (th, t) => {
    const y = T.yOf(mix(s0, s1, t)), [x, z] = T.torso(th, y, 0, false, 1, true);
    return [x, y, z, 1 - .12 * sstep(1.47, 1.53, y) * Math.max(0, Math.cos(th)) - .12 * bell(y, 1.2, .025) * bell(Math.abs(Math.sin(th)), .35, .25)];
  } });
  const cn = T.tor(YN).c, cb = T.tor(YB).c;
  // the neck cap: turned walnut with a brass finial
  const cap = disc([[0, .0172], [.022, .0172], [.044, .0158], [.053, .0132], [.0568, .0085], [.0556, .0025], [.051, -.003], [0, -.003]], [0, YN, cn], [0, 1, 0], 40, WOOD);
  const finial = disc([[0, .051], [.0055, .0498], [.0102, .0452], [.0122, .0392], [.0104, .0332], [.0062, .029], [.0048, .0232], [.0072, .0198], [.0066, .0168], [0, .0165]], [0, YN, cn], [0, 1, 0], 20, METAL);
  const bottom = disc([[0, 0], [.1, 0], [.15, .002], [.17, .004]], [0, YB - .002, cb], [0, 1, 0], 40, WOOD);
  // arm plates: linen-covered ovals set into the flat shoulder ends, with a shadowed rim
  const plate = (() => {
    const prof = [[0, .0032], [.55, .0031], [.82, .0026], [.94, .0018], [.99, .0008], [1.01, -.002]], P: number[][] = [], A: number[][] = [];
    for (const [r, h] of prof) {
      const row: number[] = [];
      for (let i = 0; i <= 36; i++) { const a = TAU * i / 36; row.push(XP + h, PLY + Math.sin(a) * PRY * .93 * r, PLZ + T.tor(PLY).c + Math.cos(a) * PRZ * .93 * r); }
      P.push(row); A.push(row.filter((_, q) => q % 3 === 0).map(() => r > .9 ? .74 : 1));
    }
    const m = surface(P, A, true, FORM);
    for (let k = 6; k < m.v.length; k += 9) m.v[k] += 1; // keeps the torso's centre-front line off the plate
    return m;
  })();
  // brass pole with a height collar and its knob, on a walnut hub
  const pole = disc([[.0082, .1], [.0082, .258], [.0148, .26], [.0166, .267], [.0166, .3], [.0148, .307], [.0082, .309], [.0082, YB + .01]], [0, 0, 0], [0, 1, 0], 24, METAL);
  const knob = disc([[0, .0275], [.0048, .0272], [.0058, .0255], [.0058, .012], [.0036, .0105], [.0036, 0]], [0, .2835, 0], [Math.sin(2.3), 0, Math.cos(2.3)], 14, METAL);
  const hub = disc([[.0105, .128], [.0165, .125], [.027, .116], [.034, .103], [.0352, .092], [.031, .08], [.021, .073], [0, .0705]], [0, 0, 0], [0, 1, 0], 32, WOOD);
  const legs: Mesh[] = [], feet: Mesh[] = [];
  for (const a of LEG_A) {
    const d: V3 = [Math.sin(a), 0, Math.cos(a)], at = (r: number, y: number): V3 => [d[0] * r, y, d[2] * r];
    const p = path([at(.012, .097), at(.08, .093), at(.16, .072), at(.226, .041), at(.262, .02), at(FOOT_R, .0118)]);
    legs.push(tube({ p, s0: 0, s1: 1, rows: 26, cols: 12, n0: [0, 1, 0], mat: WOOD, r: s => [mix(.0128, .0085, s), mix(.0108, .0076, s)] }));
    feet.push(lathe({ cols: 14, rows: 8, mat: METAL, th0: 0, th1: TAU, f: (th, t) => { const q = t * PI, r = .0118 * Math.sin(q); return [d[0] * FOOT_R + r * Math.sin(th), .0118 + .0118 * Math.cos(q), d[2] * FOOT_R + r * Math.cos(th), 1]; } }));
  }
  // the floor shadow is a quad whose texture coordinates are its own x and z (the shader draws the shadow)
  const S = .95, shadow: Mesh = { v: new Float32Array([-S, .0005, -S, 0, 1, 0, -S, -S, 1, S, .0005, -S, 0, 1, 0, S, -S, 1, -S, .0005, S, 0, 1, 0, -S, S, 1, S, .0005, S, 0, 1, 0, S, S, 1]), i: new Uint16Array([0, 2, 1, 1, 2, 3]), mat: SHADOW };
  return [shadow, torso, cap, finial, bottom, plate, mirror(plate), pole, knob, hub, merge(legs), merge(feet)];
}

// ---------- garments ----------
const softFolds = (n: number, seed: number) => (th: number, t: number) => .62 * Math.sin(n * th + seed + .5 * Math.sin(2 * th + seed) + 1.3 * t) + .28 * Math.sin((2 * n - 1) * th + seed * 2.3 - 1.7 * t) + .16 * Math.sin(3 * th + seed * .7 + 2.1 * t);
// gathered at the waistband: many small ripples that open into a few deep folds towards the hem
const gathers = (nTop: number, n: number, seed: number) => {
  const hem = softFolds(n, seed);
  // uneven, as gathers are: the spacing and depth of the small ripples wander around the waist
  return (th: number, t: number) => mix((.7 + .3 * Math.sin(5 * th + seed * 3)) * (.8 * Math.sin(nTop * th + seed + .9 * Math.sin(7 * th + seed)) + .2 * Math.sin(2 * nTop * th + 1.7 * seed)), hem(th, t), sstep(0, .5, t));
};
const pleats = (n: number) => (th: number) => { const x = n * th + .4; return .78 * (Math.sin(x) + Math.sin(2 * x) / 2 + Math.sin(3 * x) / 3); };
// raised button stand down the front centre, with two stitched edges
const placket = (x: number, z: number) => z > 0 ? .0018 * (1 - sstep(.012, .017, Math.abs(x))) : 0;
const stitch = (x: number, z: number) => z > 0 ? .16 * bell(Math.abs(x), .0145, .0018) : 0;
// the print meets itself at the centre back, as on a real garment: a soft seam line marks it
const backSeam = (th: number) => .12 * bell(wrapA(th), PI, .025);
interface Skirt { top: number; hem: number; aH: number; bH: number; ease: number; folds: (th: number, t: number) => number; amp: (t: number) => number; wave: number; placket?: boolean; cols: number; rows: number; /** under 1: fuller just below the waist (gathers), then hanging straighter */ flare?: number }
function skirt(k: Skirt) {
  const T = tables(), w0 = T.tor(k.top), aW = w0.a + k.ease - .01, bW = w0.b + k.ease - .01, aMax = k.amp(1);
  const at = (th: number, t: number) => {
    let y = mix(k.top, k.hem, t);
    const q = T.tor(Math.max(y, .8)), u = ((k.top - y) / (k.top - k.hem)) ** (k.flare ?? 1.06);
    const A = smax(q.a + k.ease, mix(aW, k.aH, u), .03), B = smax(q.b + k.ease, mix(bW, k.bH, u), .03), n = mix(q.n, 2, sstep(.95, .8, y)), cz = q.c * (1 - sstep(.9, .5, y));
    let [x, z] = se(th, A, B, n);
    const F = k.folds(th, t), d = k.amp(t) * F + (k.placket ? placket(x, z) : 0), r = hyp(x, z) || 1;
    const ao = 1 - .32 * sstep(0, 1, -F) * (k.amp(t) / aMax) - .14 * (1 - sstep(0, .04, t)) - (k.placket ? stitch(x, z) : 0) - backSeam(th);
    x += x / r * d; z += z / r * d; y += k.wave * F * sstep(.72, 1, t);
    return [x, y, z + cz, clamp(ao, .5, 1)];
  };
  return { at, mesh: lathe({ cols: k.cols, rows: k.rows, lipB: .0028, f: at }) };
}
interface Bodice { yTop: (th: number) => number; bottom: number; ease: (y: number) => number; push?: (th: number, y: number) => number; ao?: (th: number, y: number) => number; placket?: boolean; cols: number; rows: number }
function bodice(k: Bodice) {
  const T = tables(), sB = T.sOf(k.bottom);
  const at = (th: number, y: number) => {
    let [x, z] = T.torso(th, y, k.ease(y), true); const c = T.tor(y).c, xc = x, zc = z - c, r = hyp(xc, zc) || 1;
    const d = (k.push ? k.push(th, y) : 0) + (k.placket ? placket(xc, zc) : 0);
    x += xc / r * d; z += zc / r * d;
    return [x, y, z, clamp((k.ao ? k.ao(th, y) : 1) - (k.placket ? stitch(xc, zc) : 0) - backSeam(th), .5, 1)];
  };
  return { at, mesh: lathe({ cols: k.cols, rows: k.rows, lipB: .0022, f: (th, t) => at(th, T.yOf(mix(sB, T.sOf(k.yTop(th)), t))) }) };
}
// sleeves follow the arm's line from the shoulder; s1 is how far down they reach (0..1 of its length). The ease
// grows from nothing inside the shoulder, so the sleeve head rounds over the shoulder point instead of a shelf.
function sleeve(s1: number, ease: (s: number) => number, rows: number, folds = 7): Mesh {
  const T = tables();
  return tube({ p: T.arm, s0: 0, s1, rows, cols: 28, n0: [1, 0, 0], lipEnd: .0022, r: s => { const [a, b] = T.armR(s), r = Math.max(a, b) + ease(s) * sstep(0, .08, s); return [r, r]; },
    d: (s, ph) => .0024 * Math.sin(folds * ph + 5 * s) * sstep(0, s1, s), ao: (s, ph) => 1 - .14 * Math.max(0, -Math.sin(folds * ph + 5 * s)) * sstep(0, s1, s) });
}
const armAtY = (y: number) => { const T = tables(); let lo = 0, hi = 1; for (let k = 0; k < 30; k++) { const m = (lo + hi) / 2; if (T.arm.at(m)[1] > y) lo = m; else hi = m; } return (lo + hi) / 2; };
const neckLine = (front: number, side: number, back: number, v = false) => (th: number) => {
  const a = wrapA(th);
  return a < PI / 2 ? mix(front, side, v ? Math.min(1, a / 1.05) ** .9 : sstep(0, 1.5, a) ** .85) : mix(side, back, sstep(PI / 2, PI, a));
};
// A strap: a flat band lying on the shoulder where the vertical plane x = xs meets the body (eased), from the
// front at height yF over the shoulder to the back at yB. Its flat side follows the surface, so it lies on the
// sloping shoulder instead of standing up, and both ends slip under the bodice's top edge.
function strap(xs: number, yF: number, yB: number, ease: number, half: number, thick: number, rows: number): Mesh {
  const T = tables(), yc = 1.39, zc = T.tor(yc).c;
  const F = (x: number, y: number, z: number) => { const k = T.tor(y); return Math.abs(x / (k.a + ease)) ** k.n + Math.abs((z - k.c) / (k.b + ease)) ** k.n - 1; };
  const ray = (phi: number): V3 => { // the body's surface seen from the arch centre at angle phi (0 front, PI/2 up, PI back)
    const dy = Math.sin(phi), dz = Math.cos(phi); let lo = 0, hi = .3;
    for (let k = 0; k < 36; k++) { const m = (lo + hi) / 2; if (F(xs, yc + m * dy, zc + m * dz) < 0) lo = m; else hi = m; }
    const r = (lo + hi) / 2; return [xs, yc + r * dy, zc + r * dz];
  };
  const phiAt = (y: number, front: boolean) => { let lo = front ? -1.3 : PI / 2, hi = front ? PI / 2 : PI + 1.3; for (let k = 0; k < 36; k++) { const m = (lo + hi) / 2; if ((ray(m)[1] < y) === front) lo = m; else hi = m; } return (lo + hi) / 2; };
  const normal = (p: V3): V3 => { const e = 1e-4; return unit([F(p[0] + e, p[1], p[2]) - F(p[0] - e, p[1], p[2]), F(p[0], p[1] + e, p[2]) - F(p[0], p[1] - e, p[2]), F(p[0], p[1], p[2] + e) - F(p[0], p[1], p[2] - e)]); };
  const p0 = phiAt(yF, true), p1 = phiAt(yB, false), P: number[][] = [], A: number[][] = [];
  const at = (s: number) => { const p = ray(mix(p0, p1, s)); return { p, n: normal(p) }; };
  for (let j = 0; j <= rows; j++) {
    const s = j / rows, { p, n } = at(s), Tg = unit(sub(at(Math.min(1, s + .01)).p, at(Math.max(0, s - .01)).p)), B = unit(cross(Tg, n)), N = cross(B, Tg), row: number[] = [], ao: number[] = [];
    const lift = thick + .0012 - .0042 * (1 - sstep(0, .07, s) * sstep(1, .93, s));
    const c: V3 = [p[0] + N[0] * lift, p[1] + N[1] * lift, p[2] + N[2] * lift];
    for (let i = 0; i <= 14; i++) {
      const ph = -PI + TAU * i / 14, x = Math.cos(ph) * thick, z = Math.sin(ph) * half;
      row.push(c[0] + N[0] * x + B[0] * z, c[1] + N[1] * x + B[1] * z, c[2] + N[2] * x + B[2] * z); ao.push(1 - .2 * bell(Math.sin(ph), 0, .3));
    }
    P.push(row); A.push(ao);
  }
  return surface(P, A, true, FAB);
}

function dressMeshes(): Mesh[] {
  const T = tables();
  // the owner's approved model wears this: sleeveless, square neckline, wide straps, princess seams, a waistband and
  // a gathered midi skirt
  const F = 1.336, S = 1.349, H = 1.292, B = 1.324;
  const top = (th: number) => {
    const a = wrapA(th);
    if (a < .64) return mix(F, S, sstep(.5, .64, a));
    if (a < .86) return S;
    if (a < PI - .86) return S - (S - H) * Math.sin(PI * (a - .86) / (PI - 1.72)) ** .55;
    if (a < PI - .64) return S;
    return mix(S, B, sstep(PI - .64, PI - .5, a));
  };
  const seamA = (y: number) => mix(.4, .6, sstep(1.09, 1.34, y));
  const b = bodice({ cols: 128, rows: 40, bottom: 1.078, yTop: top, ease: y => mix(.0055, .008, sstep(1.4, 1.2, y)),
    push: (th, y) => .001 * bell(wrapA(th), seamA(y), .03), ao: (th, y) => 1 - .16 * bell(wrapA(th), seamA(y), .016) - .08 * bell(wrapA(th), PI - .55, .016) - .06 * bell(y, 1.19, .025) * bell(wrapA(th), .4, .3) });
  const st = strap(.117, 1.332, 1.31, .0058, .0145, .0015, 48);
  const band = lathe({ cols: 112, rows: 4, lipA: .0015, lipB: .0015, f: (th, t) => { const y = mix(1.07, 1.108, t), [x, z] = T.torso(th, y, .017, true, 0); return [x, y, z, .96]; } });
  const s = skirt({ cols: 160, rows: 56, top: 1.082, hem: HEM.dress, aH: .325, bH: .285, ease: .012, flare: .74, folds: gathers(34, 10, .7), amp: t => .0036 * sstep(0, .03, t) + .024 * sstep(0, 1, t) ** 1.1, wave: .013 });
  return [b.mesh, st, mirror(st), band, s.mesh];
}
function setMeshes(): Mesh[] {
  const T = tables();
  // the blouse is tucked in: soft gathers and a little blousing just above the skirt's waistband
  const blouse = bodice({ cols: 96, rows: 40, bottom: 1.07, yTop: neckLine(1.33, 1.476, 1.462, true), ease: y => mix(.0065, .016, sstep(1.46, 1.3, y)) - .004 * sstep(1.2, 1.1, y),
    push: (th, y) => .012 * bell(y, 1.14, .04) + .0035 * Math.sin(23 * th + 1.1) * bell(y, 1.13, .03), ao: (th, y) => 1 - .22 * Math.max(0, -Math.sin(23 * th + 1.1)) * bell(y, 1.13, .03) - .1 * bell(y, 1.11, .012) });
  // short puffed sleeves gathered into a band
  const se1 = armAtY(1.205), cuff = .026 / T.arm.len;
  const sl = sleeve(se1, s => .014 + .013 * bell(s, se1 * .55, se1 * .32) - .011 * sstep(se1 - cuff * 1.4, se1 - cuff * .6, s), 24, 9);
  const band = lathe({ cols: 96, rows: 4, lipA: .0015, lipB: .0015, f: (th, t) => { const y = mix(1.058, 1.104, t), [x, z] = T.torso(th, y, .025, true, 0); return [x, y, z, .96]; } });
  const s = skirt({ cols: 144, rows: 52, top: 1.08, hem: HEM.set, aH: .34, bH: .3, ease: .016, folds: pleats(20), amp: t => .004 + .009 * sstep(0, 1, t), wave: .004 });
  return [blouse.mesh, sl, mirror(sl), band, s.mesh];
}
function shirtMeshes(): Mesh[] {
  const T = tables(), top = neckLine(1.452, 1.477, 1.467);
  const b = bodice({ cols: 96, rows: 36, bottom: 1.083, yTop: top, ease: y => mix(.006, .012, sstep(1.46, 1.3, y)), placket: true, push: (th, y) => .0016 * Math.sin(9 * th + .5) * bell(y, 1.16, .05) });
  const s = skirt({ cols: 128, rows: 52, top: 1.09, hem: HEM.shirt, aH: .3, bH: .26, ease: .014, folds: softFolds(8, 2.1), amp: t => .011 * sstep(.08, 1, t) ** 1.1, wave: .006, placket: true });
  const se1 = armAtY(1.25), cuffLen = .032 / T.arm.len;
  const sl = sleeve(se1, s => .012 + .008 * s, 14);
  const cuff = tube({ p: T.arm, s0: se1 - cuffLen, s1: se1 + .002, rows: 4, cols: 28, n0: [1, 0, 0], lipEnd: .0016, r: q => { const [a, c] = T.armR(q), r = Math.max(a, c) + .012 + .008 * se1 + .004; return [r, r]; }, ao: () => .95 });
  // collar: a stand along the neckline, open at the front, and a fall turned down over it
  const stand = lathe({ cols: 64, rows: 4, th0: .2, th1: TAU - .2, lipB: .0014, f: (th, t) => { const y = top(th) - .004 + .034 * t, [x, z] = T.torso(th, y, .009 + .002 * (1 - t), true); return [x, y, z, .92]; } });
  const fall = lathe({ cols: 64, rows: 8, th0: .13, th1: TAU - .13, lipB: .0014, f: (th, t) => {
    const w = Math.atan2(Math.sin(th), Math.cos(th)), fr = bell(Math.abs(w), .13, .5), yT = top(th) + .032, yE = top(th) - .012 - .03 * fr;
    const [x0, z0] = T.torso(th, yT, .013, true), [x1, z1] = T.torso(th, yE, .013 + .006 * fr, true), c0 = T.tor(yT).c, c1 = T.tor(yE).c;
    const r0 = hyp(x0, z0 - c0) + .002, r1 = hyp(x1, z1 - c1) + .004, u = 1 - (1 - t) ** 1.6, r = mix(r0 + .006 * Math.sin(PI * t), r1, u), y = mix(yT + .003, yE, t * t * (1.2 - .2 * t));
    const dx = x1 / (hyp(x1, z1 - c1) || 1), dz = (z1 - c1) / (hyp(x1, z1 - c1) || 1);
    return [dx * r, y, mix(c0, c1, t) + dz * r, 1 - .2 * (1 - t)];
  } });
  const band = lathe({ cols: 96, rows: 4, lipA: .0015, lipB: .0015, f: (th, t) => { const y = mix(1.068, 1.104, t), [x, z] = T.torso(th, y, .021, true, 0); return [x, y, z, .97]; } });
  const zb = T.torso(0, 1.086, .021, true, 0)[1] + .0055;
  const buckle = (() => { // rounded rectangle ring in brushed brass
    const P: number[][] = [], A: number[][] = [];
    for (let j = 0; j <= 40; j++) {
      const u = TAU * j / 40, cu = Math.cos(u), su = Math.sin(u), c: V3 = [.027 * Math.sign(cu) * Math.abs(cu) ** .5, 1.086 + .021 * Math.sign(su) * Math.abs(su) ** .5, zb];
      const u2 = u + .01, n2: V3 = [.027 * Math.sign(Math.cos(u2)) * Math.abs(Math.cos(u2)) ** .5 - c[0], 1.086 + .021 * Math.sign(Math.sin(u2)) * Math.abs(Math.sin(u2)) ** .5 - c[1], 0];
      const out = unit(cross(unit(n2), [0, 0, 1])), row: number[] = [];
      for (let i = 0; i <= 8; i++) { const ph = TAU * i / 8, a = Math.cos(ph) * .0033, b = Math.sin(ph) * .0026; row.push(c[0] + out[0] * a, c[1] + out[1] * a, c[2] + b); }
      P.push(row); A.push(row.filter((_, q) => q % 3 === 0).map(() => 1));
    }
    return surface(P, A, true, METAL);
  })();
  const buttons: Mesh[] = [], prof = [[0, .0026], [.0045, .0024], [.0064, .0015], [.0067, .0005], [.006, 0]];
  for (const y of [1.437, 1.365, 1.29, 1.215, 1.14, .995, .92, .845, .77, .695, .62, .545]) {
    const p = y > 1.09 ? b.at(0, y) : s.at(0, (1.09 - y) / (1.09 - HEM.shirt)), q = y > 1.09 ? b.at(0, y - .01) : s.at(0, (1.09 - y + .01) / (1.09 - HEM.shirt));
    buttons.push(disc(prof, [p[0], p[1], p[2] + .0004], [0, -(q[2] - p[2]) / ((q[1] - p[1]) || -.01), 1], 12, PEARL));
  }
  return [b.mesh, s.mesh, sl, mirror(sl), cuff, mirror(cuff), stand, fall, band, buckle, merge(buttons)];
}
const BUILD: Record<'body' | Garment, () => Mesh[]> = { body: formMeshes, dress: dressMeshes, set: setMeshes, shirt: shirtMeshes };
const GEO: Partial<Record<'body' | Garment, Mesh[]>> = {}; // built once per visit, reused when the viewer opens again
const geo = (k: 'body' | Garment) => GEO[k] ||= BUILD[k]();

// ---------- shader ----------
// VS-only uniforms (uVP, uRot, uTile) and FS-only uniforms never overlap, so precisions cannot clash.
const VS = `attribute vec3 aP;attribute vec3 aN;attribute vec2 aT;attribute float aO;
uniform mat4 uVP;uniform vec2 uRot;uniform vec2 uTile;
varying vec3 vP;varying vec3 vN;varying vec2 vT;varying vec2 vM;varying float vO;varying float vY;
vec3 spin(vec3 p){return vec3(uRot.x*p.x+uRot.y*p.z,p.y,-uRot.y*p.x+uRot.x*p.z);}
void main(){vP=spin(aP);vN=spin(aN);vT=aT/uTile+.5;vM=aT;vO=aO;vY=aP.y;gl_Position=uVP*vec4(vP,1.);}`;
const f2 = (a: number) => `vec2(${(Math.sin(a) * FOOT_R).toFixed(4)},${(Math.cos(a) * FOOT_R).toFixed(4)})`;
// The fragment shader, part by part (its notes live here: a comment inside the string would ship with it).
// - leg(): the tripod's shadow: a leg from the hub to its foot, darker where it touches the floor.
// - in main(), ao: under the skirt: the pole and the tripod sit in its shade, darkest just below the hem.
// - in main(), the material branch: the cloth by family (release 10 Dec 2026). satin: a highlight stretched along the
//   warp (Kajiya-Kay on the thread direction, the form's vertical) and a narrow clear coat; velours: the pile drinks
//   the light face-on (a darker core) and catches it at the edges; popeline: matte, almost no highlight. Plain fabrics
//   keep the look they had. Fixer round 3 (11 Dec 2026): satin has its own tone. Its light (a neutral key) goes
//   through the shop's curve x/(1+.12x), then a soft shoulder by hue bends the brightest channel towards .97 and keeps
//   the others in ratio: nothing clips, so a white satin is white, a pale one keeps its colour and a print keeps its
//   hue. The sheen is a narrow band along the threads (Kajiya-Kay sin^400, written exp(-200 cos^2) so phones keep its
//   precision) that fills the room left (a screen blend), tinted 40 % by a saturated cloth; y/(1-.12y) hands it back
//   so the shop's tone map below gives exactly y.
const FS = `#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
uniform sampler2D uA;uniform sampler2D uB;uniform float uMix,uTex,uMat,uSheen,uHem,uKind;uniform vec3 uCol,uEye;
varying vec3 vP;varying vec3 vN;varying vec2 vT;varying vec2 vM;varying float vO;varying float vY;
float hsh(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hsh(i),hsh(i+vec2(1.,0.)),f.x),mix(hsh(i+vec2(0.,1.)),hsh(i+vec2(1.,1.)),f.x),f.y);}
vec3 fab(sampler2D s){return texture2D(s,vT).rgb;}
float leg(vec2 q,vec2 f){float t=clamp(dot(q,f)/dot(f,f),0.,1.);float e=length(q-f*t);return .13*(1.-smoothstep(.006,.034,e))*(.35+.65*t)+.3*(1.-smoothstep(.004,.03,length(q-f)));}
void main(){
  if(uMat>2.5&&uMat<3.5){vec2 q=vM;float r=length(q);float a=.17*(1.-smoothstep(.08,.6,r))+.12*(1.-smoothstep(.0,.07,r))+leg(q,${f2(LEG_A[0])})+leg(q,${f2(LEG_A[1])})+leg(q,${f2(LEG_A[2])});gl_FragColor=vec4(0.,0.,0.,min(a,.6));return;}
  vec3 N=normalize(vN);float back=gl_FrontFacing?0.:1.;if(back>.5)N=-N;
  vec3 V=normalize(uEye-vP);
  vec3 base=uCol;if(uTex>.5)base=mix(fab(uA),fab(uB),uMix);
  vec3 alb=pow(base,vec3(2.2));
  if(uMat>.5&&uMat<1.5){float s=vn(vM*vec2(80.,26.))*.55+vn(vM*vec2(23.,150.))*.45;alb*=.9+.17*s;alb*=1.-.3*(1.-smoothstep(.001,.003,abs(vM.x)));}
  if(uMat>1.5&&uMat<2.5){float g=vn(vec2(vM.x*30.,vM.y*2.4))*.6+vn(vec2(vM.x*110.,vM.y*9.))*.4;alb*=.72+.5*g;}
  vec3 K=normalize(vec3(-.55,.7,.85)),F=normalize(vec3(.95,.22,.45)),R=normalize(vec3(.45,.5,-.9));
  float cloth=uMat<.5?1.:0.,w=mix(.2,.5,cloth);
  float dk=max(dot(N,K)+w,0.)/(1.+w),df=max(dot(N,F)+w,0.)/(1.+w),nv=clamp(dot(N,V),0.,1.);
  float rim=pow(1.-nv,2.2)*smoothstep(-.1,.7,dot(N,R));
  vec3 amb=mix(vec3(.6,.54,.47),vec3(.85,.87,.93),N.y*.5+.5);
  float ao=vO;
  if(uMat>.5&&uMat<4.5&&vY<uHem)ao*=mix(.5,1.,smoothstep(0.,.3,uHem-vY));
  vec3 H=normalize(K+V);float nh=max(dot(N,H),0.);
  vec3 lit=alb*(vec3(1.,.95,.88)*1.75*dk+vec3(.78,.85,1.)*.5*df+amb*.4)*ao,col;
  if(uMat<.5){float sh=pow(1.-nv,4.)*uSheen;
    if(uKind>.5&&uKind<1.5){vec3 T=normalize(vec3(0.,1.,0.)-N*N.y+vec3(0.,0.,.001));float th=dot(T,H);float an=exp(-200.*th*th);
      vec3 y=alb*(vec3(1.75*dk)+vec3(.78,.85,1.)*.5*df+amb*.4)*ao*1.12+alb*rim*.4;y=y/(1.+y*.12);
      float m=max(y.r,max(y.g,y.b));y*=m>.82?(.82+.15*(1.-exp((.82-m)/.15)))/m:1.;
      float mx=max(alb.r,max(alb.g,alb.b)),sat=(mx-min(alb.r,min(alb.g,alb.b)))/max(mx,.05);vec3 hc=mix(vec3(1.),alb/max(mx,.05),sat*.4);
      y+=hc*((an*(.35+.5*uSheen)+pow(nh,90.)*.35)*ao+sh*.5)*(1.-y);col=y/(1.-.12*y);}
    else if(uKind>1.5&&uKind<2.5){float edge=pow(1.-nv,1.6);col=lit*mix(.58,1.05,edge)+mix(alb,vec3(1.),.25)*pow(1.-nv,3.)*.55*ao+alb*rim*.7;}
    else if(uKind>2.5){col=lit+vec3(1.,.97,.92)*pow(nh,8.)*.015*ao+alb*rim*.35;}
    else col=lit+vec3(1.,.97,.92)*pow(nh,12.)*(.03+.2*uSheen)*ao+alb*rim*.55+mix(alb,vec3(1.),.35)*sh*.4;
    col*=mix(1.,.42,back);}
  else if(uMat<1.5)col=lit+vec3(1.,.98,.95)*pow(nh,24.)*.05*ao+rim*vec3(1.,.97,.93)*.12;
  else if(uMat<2.5)col=lit+vec3(1.,.95,.88)*pow(nh,60.)*.4*ao+rim*.06;
  else if(uMat<4.5)col=(alb*(.3+1.5*dk+.4*df)+vec3(1.,.88,.66)*pow(nh,36.)*1.3+alb*rim*1.1)*ao;
  else col=lit+vec3(pow(nh,60.)*.45)+rim*.15;
  col=col/(1.+col*.12);
  gl_FragColor=vec4(pow(col,vec3(1./2.2)),1.);
}`;
// for tests: every mesh exactly as the viewer builds it, the two shader sources, and the form's surface
export const tryOnGeometry = () => Object.fromEntries((['body', ...GARMENTS] as ('body' | Garment)[]).map(k => [k, geo(k)])) as Record<'body' | Garment, Mesh[]>;
export const TRYON_SHADERS = { VS, FS };
/** Distance from the dress form's vertical axis to its surface at height y towards the point (x, z); null outside the torso */
export function formRadius(x: number, y: number, z: number): number | null {
  if (y < YB || y > YN) return null;
  const T = tables(), c = T.tor(y).c, want = Math.atan2(x, z - c);
  let lo = -PI, hi = PI, best = 0, err = 9; // the section is star-shaped: search the angle whose point lies on the ray
  for (let k = 0; k <= 720; k++) { const th = mix(lo, hi, k / 720), [px, pz] = T.torso(th, y, 0, false, 1, true), e = Math.abs(Math.atan2(Math.sin(Math.atan2(px, pz - c) - want), Math.cos(Math.atan2(px, pz - c) - want))); if (e < err) { err = e; best = hyp(px, pz - c); } }
  return best;
}
const persp = (fy: number, asp: number, n: number, f: number) => { const t = 1 / Math.tan(fy / 2); return [t / asp, 0, 0, 0, 0, t, 0, 0, 0, 0, (f + n) / (n - f), -1, 0, 0, 2 * f * n / (n - f), 0]; };
const look = (e: V3, c: V3) => { const z = unit(sub(e, c)), x = unit(cross([0, 1, 0], z)), y = cross(z, x); return [x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, -dot(x, e), -dot(y, e), -dot(z, e), 1]; };
const mul = (a: number[], b: number[]) => { const o = new Array(16).fill(0); for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) for (let k = 0; k < 4; k++) o[i * 4 + j] += a[k * 4 + j] * b[i * 4 + k]; return o; };
const hexRgb = (h: string): V3 => { const n = parseInt((h || '#c8b9a6').replace('#', '').slice(0, 6).padEnd(6, '0'), 16); return [(n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255]; };
const pot = (n: number) => clamp(2 ** Math.ceil(Math.log2(Math.max(1, n))), 64, 1024);
const tick = () => new Promise<void>(r => setTimeout(r, 0));

interface Engine { show(v: TryOnVariant): void; warm(vs: TryOnVariant[]): void; sheen(x: number, cloth?: Cloth): void; garment(g: Garment): void; reset(): void; destroy(): void }
interface Tex { t: WebGLTexture; tile: [number, number] }
// ---------- roll photos -> a clean, seamless tile ----------
// A roll photo is not a tile: the roll's own light lies over it, the protective film adds long white streaks of glare
// along the roll, and its edges do not meet. Four steps, each on the photo's own pixels (no colour is invented):
// 1. light: the roll's curve (each line along the roll to the same median light), then a flat-field (the light level
//    of each cell is its median brightness, motifs barely move a median), divided out;
// 2. glare: the film's reflections are bright, long and horizontal, motifs are compact. The brightness above the local
//    ground that is still there after a horizontal opening (a minimum then a maximum over about 7 % of the width) is
//    the veil; it is lifted (observed = fabric x (1 - a) + white x a), or replaced by the ground where it burnt out;
// 3. faint grey shadows of the print showing through from the layer below are evened into the ground (light grounds);
// 4. a larger seamless tile, quilted from blocks of the photo itself (quilt() below): a roll's face shows only about
//    11 cm of fabric, so a tile cut from it repeats every few centimetres and the motifs line up in columns. The
//    quilted tile is about 26 cm square, keeps every motif as photographed and repeats without a visible seam.
const lumOf = (d: Uint8ClampedArray, k: number) => (d[k] * 77 + d[k + 1] * 150 + d[k + 2] * 29) / 256;
/** the q-th share of 0..255 values, from a histogram (no sort) */
const pct = (v: Float32Array, q: number) => { const h = new Uint32Array(256); for (let i = 0; i < v.length; i++) h[clamp(v[i] | 0, 0, 255)]++; let s = 0; for (let i = 0; i < 256; i++) { s += h[i]; if (s > q * v.length) return i; } return 255; };
/** The light level of a histogram that a print cannot move much: the mean of its middle half (between the 25th and
 *  75th percentiles). A ground with a few motifs gives the ground; stripes or checks give the same mix everywhere. */
function iqm(h: Uint32Array, o: number) {
  let n = 0; for (let i = 0; i < 256; i++) n += h[o + i];
  const lo = n * .25, hi = n * .75; let c = 0, s = 0, w = 0;
  for (let i = 0; i < 256; i++) { const a = Math.max(c, lo), b = Math.min(c + h[o + i], hi); if (b > a) { s += (b - a) * i; w += b - a; } c += h[o + i]; }
  return Math.max(1, w ? s / w : 128);
}
// The roll's curve darkens its face towards both edges, the same all along the roll: each line along the roll (the
// crop's long side) is brought to the photo's median light, from its own median (motifs average out along it)
function cylinder(d: Uint8ClampedArray, W: number, H: number) {
  const along = W >= H, lines = along ? H : W, len = along ? W : H, M = new Float32Array(lines), all = new Float32Array(W * H), h = new Uint32Array(256);
  for (let i = 0; i < W * H; i++) all[i] = lumOf(d, i * 4);
  for (let j = 0; j < lines; j++) {
    h.fill(0);
    for (let i = 0; i < len; i++) h[all[along ? j * W + i : i * W + j] | 0]++;
    M[j] = iqm(h, 0);
  }
  // the curve is smooth: a running mean over a third of the face, so a streak of glare or a row of motifs leaves no band;
  // the light stays as bright on average as it was (only its curve is evened out)
  const r = Math.max(2, Math.round(lines * .16)), S = new Float32Array(lines);
  for (let j = 0; j < lines; j++) { let t = 0, c = 0; for (let i = Math.max(0, j - r); i <= Math.min(lines - 1, j + r); i++) { t += M[i]; c++; } S[j] = t / c; }
  let G = 0; for (let j = 0; j < lines; j++) G += S[j] / lines;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const g = clamp(G / S[along ? y : x], .75, 1.4), k = (y * W + x) * 4;
    d[k] = Math.min(255, d[k] * g); d[k + 1] = Math.min(255, d[k + 1] * g); d[k + 2] = Math.min(255, d[k + 2] * g);
  }
}
function flatField(d: Uint8ClampedArray, W: number, H: number) {
  const cell = Math.max(24, Math.min(W, H) / 3), gx = Math.max(1, Math.round(W / cell)), gy = Math.max(1, Math.round(H / cell));
  const hist = new Uint32Array(gx * gy * 256), M = new Float32Array(gx * gy);
  for (let y = 0; y < H; y++) for (let i = 0; i < W; i++) { const k = (y * W + i) * 4, l = lumOf(d, k) | 0; hist[(Math.min(gy - 1, (y * gy / H) | 0) * gx + Math.min(gx - 1, (i * gx / W) | 0)) * 256 + l]++; }
  let G = 0;
  for (let c = 0; c < gx * gy; c++) { M[c] = iqm(hist, c * 256); G += M[c] / (gx * gy); }
  for (let y = 0; y < H; y++) {
    const fy = clamp((y + .5) * gy / H - .5, 0, gy - 1), y0 = fy | 0, y1 = Math.min(gy - 1, y0 + 1), ty = fy - y0;
    for (let i = 0; i < W; i++) {
      const fx = clamp((i + .5) * gx / W - .5, 0, gx - 1), x0 = fx | 0, x1 = Math.min(gx - 1, x0 + 1), tx = fx - x0, k = (y * W + i) * 4;
      const m = mix(mix(M[y0 * gx + x0], M[y0 * gx + x1], tx), mix(M[y1 * gx + x0], M[y1 * gx + x1], tx), ty), g = clamp(mix(1, G / m, .85), .6, 1.6);
      d[k] = Math.min(255, d[k] * g); d[k + 1] = Math.min(255, d[k + 1] * g); d[k + 2] = Math.min(255, d[k + 2] * g);
    }
  }
}
// running minimum / maximum along rows over 2k + 1 pixels (van Herk / Gil-Werman: three passes, any k)
function rowExtreme(src: Float32Array, W: number, H: number, k: number, max: boolean): Float32Array {
  const out = new Float32Array(W * H), n = 2 * k + 1, f = new Float32Array(W), b = new Float32Array(W), sg = max ? 1 : -1;
  for (let y = 0; y < H; y++) {
    const o = y * W;
    for (let x = 0; x < W; x++) { const v = src[o + x] * sg; f[x] = x % n && f[x - 1] > v ? f[x - 1] : v; }
    for (let x = W - 1; x >= 0; x--) { const v = src[o + x] * sg; b[x] = x % n !== n - 1 && x !== W - 1 && b[x + 1] > v ? b[x + 1] : v; }
    for (let x = 0; x < W; x++) { const l = b[x > k ? x - k : 0], r = f[x + k < W ? x + k : W - 1]; out[o + x] = (l > r ? l : r) * sg; }
  }
  return out;
}
// box blur of 2r + 1 pixels along rows, then columns (running sums)
function boxBlur(a: Float32Array, W: number, H: number, r: number) {
  const t = new Float32Array(W * H);
  for (let y = 0; y < H; y++) { let s = 0, c = 0; const o = y * W;
    for (let x = 0; x < Math.min(W, r); x++) { s += a[o + x]; c++; }
    for (let x = 0; x < W; x++) { if (x + r < W) { s += a[o + x + r]; c++; } if (x - r - 1 >= 0) { s -= a[o + x - r - 1]; c--; } t[o + x] = s / c; } }
  for (let x = 0; x < W; x++) { let s = 0, c = 0;
    for (let y = 0; y < Math.min(H, r); y++) { s += t[y * W + x]; c++; }
    for (let y = 0; y < H; y++) { if (y + r < H) { s += t[(y + r) * W + x]; c++; } if (y - r - 1 >= 0) { s -= t[(y - r - 1) * W + x]; c--; } a[y * W + x] = s / c; } }
}
const transpose = (d: Uint8ClampedArray, W: number, H: number) => { const o = new Uint8ClampedArray(W * H * 4); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const s = (y * W + x) * 4, t = (x * H + y) * 4; o[t] = d[s]; o[t + 1] = d[s + 1]; o[t + 2] = d[s + 2]; o[t + 3] = 255; } return o; };
function deglare(d: Uint8ClampedArray, W: number, H: number, dbg?: Record<string, Float32Array>) {
  // the film's reflections run along the roll, which is the crop's long side: work with it lying horizontally
  if (H > W) {
    const t = transpose(d, W, H), m: Record<string, Float32Array> = {}; deglare(t, H, W, m); d.set(transpose(t, H, W));
    if (dbg) for (const [k, v] of Object.entries(m)) { if (v.length !== W * H) { dbg[k] = v; continue; } const o = new Float32Array(W * H); for (let y = 0; y < W; y++) for (let x = 0; x < H; x++) o[x * W + y] = v[y * H + x]; dbg[k] = o; }
    return;
  }
  const n = W * H, lum = new Float32Array(n), sat = new Float32Array(n);
  for (let i = 0; i < n; i++) { const k = i * 4, mx = Math.max(d[k], d[k + 1], d[k + 2]); lum[i] = lumOf(d, k); sat[i] = mx ? (mx - Math.min(d[k], d[k + 1], d[k + 2])) / mx : 0; }
  // the ground's light level: the 65th percentile across the streaks (40 % of the height, 6 % of the width), on an
  // 8x smaller grid, then back to full size; a streak of glare or a motif is a minority in that window
  const q = 8, w4 = Math.ceil(W / q), h4 = Math.ceil(H / q), s4 = new Float32Array(w4 * h4), B4 = new Float32Array(w4 * h4), B = new Float32Array(n);
  // each cell's own light end (its 80th percentile, not its mean): a ground that shares the cloth with as many motifs
  // (stripes, checks, big spots) still reads as the ground, never as a veil of glare
  const cell: number[] = [];
  for (let cy = 0; cy < h4; cy++) for (let cx = 0; cx < w4; cx++) {
    cell.length = 0;
    for (let y = cy * q; y < Math.min(H, cy * q + q); y++) for (let x = cx * q; x < Math.min(W, cx * q + q); x++) cell.push(lum[y * W + x]);
    cell.sort((p, r) => p - r); s4[cy * w4 + cx] = cell[Math.min(cell.length - 1, (cell.length * .8) | 0)];
  }
  const ry = Math.max(3, Math.round(h4 * .2)), rx = Math.max(1, Math.round(w4 * .03)), win: number[] = [];
  for (let x = 0; x < w4; x++) for (let y = 0; y < h4; y++) {
    win.length = 0;
    for (let j = Math.max(0, y - ry); j <= Math.min(h4 - 1, y + ry); j++) for (let i = Math.max(0, x - rx); i <= Math.min(w4 - 1, x + rx); i++) win.push(s4[j * w4 + i]);
    win.sort((a, b) => a - b); B4[y * w4 + x] = win[(win.length * .65) | 0];
  }
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const fx = clamp((x + .5) / q - .5, 0, w4 - 1), fy = clamp((y + .5) / q - .5, 0, h4 - 1), x0 = fx | 0, y0 = fy | 0, x1 = Math.min(w4 - 1, x0 + 1), y1 = Math.min(h4 - 1, y0 + 1);
    B[y * W + x] = mix(mix(B4[y0 * w4 + x0], B4[y0 * w4 + x1], fx - x0), mix(B4[y1 * w4 + x0], B4[y1 * w4 + x1], fx - x0), fy - y0);
  }
  // brighter than the ground and colourless: glare, or a light motif. On a light ground nothing printed is lighter
  // than the ground, so all of it is glare except specks (a 5 px opening takes those out); on a dark ground light
  // motifs are common, so only what is long along the roll and nearly white counts.
  const light = pct(lum, .75) > 150;
  const E = new Float32Array(n);
  for (let i = 0; i < n; i++) E[i] = Math.max(0, lum[i] - B[i] - 3) * (1 - sstep(.1, .3, sat[i])) * (light ? 1 : sstep(165, 200, lum[i]));
  const k = light ? 2 : Math.max(6, Math.round(W * .035));
  let open = rowExtreme(rowExtreme(E, W, H, k, false), W, H, k, true);
  if (light) { const tr = (a: Float32Array, w: number, h: number) => { const o = new Float32Array(w * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) o[x * h + y] = a[y * w + x]; return o; };
    open = tr(rowExtreme(rowExtreme(tr(open, W, H), H, W, k, false), H, W, k, true), H, W); }
  // the veil's strength, softened over a pixel or two so the correction has no hard edge
  const a = new Float32Array(n);
  for (let i = 0; i < n; i++) a[i] = clamp(open[i] / Math.max(10, 255 - B[i]), 0, 1);
  boxBlur(a, W, H, 1);
  if (dbg) Object.assign(dbg, { B, E, open, a, light: Float32Array.of(light ? 1 : 0) });
  // the ground's colour (pixels near the ground level, out of the glare): where the glare burnt the photo white
  let gr = 0, gg = 0, gb = 0, gn = 0;
  for (let i = 0; i < n; i++) if (a[i] < .05 && Math.abs(lum[i] - B[i]) < 6) { gr += d[i * 4]; gg += d[i * 4 + 1]; gb += d[i * 4 + 2]; gn++; }
  const ground = gn > 50 ? [gr / gn, gg / gn, gb / gn] : null, gl = ground ? (ground[0] * 77 + ground[1] * 150 + ground[2] * 29) / 256 : 1;
  // the ground's colour at this pixel's light level
  const at = (c: number, i: number) => ground![c] * B[i] / Math.max(1, gl);
  for (let i = 0; i < n; i++) {
    const al = a[i]; if (al < .01) continue;
    const ac = Math.min(al, .8), burnt = ground ? sstep(.55, .9, al) : 0, k4 = i * 4;
    for (let c = 0; c < 3; c++) { const lifted = (d[k4 + c] - 255 * ac) / (1 - ac); d[k4 + c] = clamp(burnt ? mix(lifted, at(c, i), burnt) : lifted, 0, 255); }
  }
  // faint grey shadows of the layer below, on light grounds only: pulled into the ground
  if (ground && light) for (let i = 0; i < n; i++) {
    const k4 = i * 4, l = lumOf(d, k4), mx = Math.max(d[k4], d[k4 + 1], d[k4 + 2]), s = mx ? (mx - Math.min(d[k4], d[k4 + 1], d[k4 + 2])) / mx : 0, dl = B[i] - l;
    if (dl > 4 && dl < 46 && s < .1) { const f = .75 * sstep(4, 12, dl) * (1 - sstep(30, 46, dl)) * (1 - s / .1); for (let c = 0; c < 3; c++) d[k4 + c] = mix(d[k4 + c], at(c, i), f); }
  }
}
// The cheapest path across a strip (len rows of wid pixels, cost per pixel): the line along which a new block meets
// what is already placed (dynamic programming, one step sideways at most per row).
function cutPath(len: number, wid: number, cost: (i: number, j: number) => number): Int32Array {
  const acc = new Float32Array(len * wid), from = new Int8Array(len * wid), path = new Int32Array(len);
  for (let j = 0; j < wid; j++) acc[j] = cost(0, j);
  for (let i = 1; i < len; i++) for (let j = 0; j < wid; j++) {
    let best = acc[(i - 1) * wid + j], f = 0;
    if (j > 0 && acc[(i - 1) * wid + j - 1] < best) { best = acc[(i - 1) * wid + j - 1]; f = -1; }
    if (j < wid - 1 && acc[(i - 1) * wid + j + 1] < best) { best = acc[(i - 1) * wid + j + 1]; f = 1; }
    acc[i * wid + j] = cost(i, j) + best; from[i * wid + j] = f;
  }
  let j = 0; for (let q = 1; q < wid; q++) if (acc[(len - 1) * wid + q] < acc[(len - 1) * wid + j]) j = q;
  for (let i = len - 1; i >= 0; i--) { path[i] = j; j += from[i * wid + j]; }
  return path;
}
// Image quilting (Efros and Freeman) on a torus: an n x n grid of b-pixel blocks taken from the photo, overlapping by
// ov pixels. Each block is the one whose overlap agrees best with what is already placed, including the tile's other
// side for the last column and row (so the tile repeats), and whose pixels are clean (`bad`: glare left, uneven light,
// a roll's foreshortened edge); a random pick among the near-best keeps it from repeating. It is joined along the
// path where old and new agree best. Every pixel of the tile is a pixel of the photo. Same photo, same tile.
function quilt(d: Uint8ClampedArray, W: number, H: number, bad: Float32Array, b: number, ov: number, n: number, seed: number): Uint8ClampedArray {
  const step = b - ov, S = n * step, out = new Uint8ClampedArray(S * S * 4);
  const I = new Float64Array((W + 1) * (H + 1));
  for (let y = 0; y < H; y++) { let r = 0; for (let x = 0; x < W; x++) { r += bad[y * W + x]; I[(y + 1) * (W + 1) + x + 1] = I[y * (W + 1) + x + 1] + r; } }
  // candidate blocks on a grid fine enough to find the print's own continuation, at most about 2400 of them
  const nx = W - b + 1, ny = H - b + 1, st = Math.max(1, Math.ceil(Math.sqrt(nx * ny / 2400))), cx: number[] = [], cy: number[] = [], cp: number[] = [];
  for (let y = 0; y < ny; y += st) for (let x = 0; x < nx; x += st) {
    cx.push(x); cy.push(y); cp.push(2000 * (I[(y + b) * (W + 1) + x + b] - I[y * (W + 1) + x + b] - I[(y + b) * (W + 1) + x] + I[y * (W + 1) + x]) / (b * b));
  }
  if (!cx.length) throw new Error('photo smaller than a block');
  let r = seed >>> 0 || 1; // mulberry32
  const rnd = () => { r = (r + 0x6D2B79F5) >>> 0; let t = r; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const SO = new Int32Array(b * b), OO = new Int32Array(b * b);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const ox = i * step, oy = j * step, L = i > 0, T = j > 0, R = i === n - 1, Bt = j === n - 1;
    const oi = (u: number, v: number) => (((oy + v) % S) * S + (ox + u) % S) * 4;
    // the overlap samples: every pixel across a strip, every other one along it
    let ns = 0;
    const add = (u: number, v: number) => { SO[ns] = (v * W + u) * 4; OO[ns] = oi(u, v); ns++; };
    for (let v = 0; v < b; v += 2) { if (L) for (let u = 0; u < ov; u++) add(u, v); if (R) for (let u = b - ov; u < b; u++) add(u, v); }
    for (let u = L ? ov : 0; u < (R ? b - ov : b); u += 2) { if (T) for (let v = 0; v < ov; v++) add(u, v); if (Bt) for (let v = b - ov; v < b; v++) add(u, v); }
    // first every candidate on one overlap sample in `sp` (quick), then the 40 best of them on all the samples
    const sp = Math.max(1, Math.floor(ns / 120)), nq = Math.ceil(ns / sp), rough = new Float32Array(cx.length);
    for (let c = 0; c < cx.length; c++) {
      const s0 = (cy[c] * W + cx[c]) * 4; let e = 0;
      for (let k = 0; k < ns; k += sp) { const p = s0 + SO[k], q = OO[k], dr = d[p] - out[q], dg = d[p + 1] - out[q + 1], db = d[p + 2] - out[q + 2]; e += dr * dr + dg * dg + db * db; }
      rough[c] = (ns ? e / nq : 0) + cp[c];
    }
    const short = ns ? [...rough.keys()].sort((p, q) => rough[p] - rough[q]).slice(0, 40) : [...rough.keys()];
    let best = Infinity; const keep: number[] = [], kc: number[] = [];
    for (const c of short) {
      const bound = best * 1.12 + 40, pc = cp[c];
      if (pc > bound) continue;
      const lim = (bound - pc) * ns, s0 = (cy[c] * W + cx[c]) * 4;
      let e = 0;
      for (let k = 0; k < ns; k++) {
        const p = s0 + SO[k], q = OO[k], dr = d[p] - out[q], dg = d[p + 1] - out[q + 1], db = d[p + 2] - out[q + 2];
        e += dr * dr + dg * dg + db * db;
        if ((k & 15) === 15 && e > lim) break;
      }
      const cost = (ns ? e / ns : 0) + pc;
      if (cost > bound) continue;
      if (cost < best) best = cost;
      keep.push(c); kc.push(cost);
    }
    const ok = keep.filter((_, k) => kc[k] <= best * 1.12 + 40), pick = ok[Math.min(ok.length - 1, (rnd() * ok.length) | 0)];
    const sx = cx[pick], sy = cy[pick];
    const diff = (u: number, v: number) => { const p = ((sy + v) * W + sx + u) * 4, q = oi(u, v); return (d[p] - out[q]) ** 2 + (d[p + 1] - out[q + 1]) ** 2 + (d[p + 2] - out[q + 2]) ** 2; };
    // the seams: the new block starts right of the left cut, left of the right one, below the top one, above the bottom one
    const cl = L ? cutPath(b, ov, (v, u) => diff(u, v)) : null, cr = R ? cutPath(b, ov, (v, u) => diff(b - ov + u, v)) : null;
    const ct = T ? cutPath(b, ov, (u, v) => diff(u, v)) : null, cb = Bt ? cutPath(b, ov, (u, v) => diff(u, b - ov + v)) : null;
    for (let v = 0; v < b; v++) for (let u = 0; u < b; u++) {
      if ((cl && u < cl[v]) || (cr && u > b - ov + cr[v]) || (ct && v < ct[u]) || (cb && v > b - ov + cb[u])) continue;
      const p = ((sy + v) * W + sx + u) * 4, q = oi(u, v);
      out[q] = d[p]; out[q + 1] = d[p + 1]; out[q + 2] = d[p + 2]; out[q + 3] = 255;
    }
  }
  return out;
}
/** steps 1 to 3 on the photo's pixels, in place; returns the ground light (B) and the glare left (a) */
function prep(d: Uint8ClampedArray, W: number, H: number) {
  cylinder(d, W, H);
  flatField(d, W, H);
  const info: Record<string, Float32Array> = {};
  deglare(d, W, H, info);
  return info;
}
const trF = (a: Float32Array, w: number, h: number) => { const o = new Float32Array(w * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) o[x * h + y] = a[y * w + x]; return o; };
/** The steps of photoTile on plain RGBA pixels (no canvas): the seamless tile and its size in metres. */
function photoPixels(d: Uint8ClampedArray, W: number, H: number): { t: Uint8ClampedArray; w: number; h: number; m: [number, number] } {
  const info = prep(d, W, H);
  // where a block should not come from: glare left, ground light far from the usual ground, the outer parts of the
  // roll's face, where its curve squeezes the motifs, and long marks along the roll (a fold in the film, a streak of
  // reflected light): a difference from the ground that lasts along the roll, where a printed motif would end
  const B = info.B, a = info.a, light = info.light[0] > 0, Bref = pct(B, light ? .5 : .2), s = Math.min(W, H), along = W >= H, bad = new Float32Array(W * H);
  // blocks over half the face across (bigger than a motif), a tile about 2.4 faces square (about 26 cm)
  const b = clamp(Math.round(s * .58), 16, 112), ov = Math.max(4, Math.round(b / 5)), n = Math.max(2, Math.round(s * 2.4 / (b - ov)));
  const dev = new Float32Array(W * H);
  for (let i = 0; i < W * H; i++) dev[i] = Math.abs(lumOf(d, i * 4) - B[i]);
  // along the roll an opening keeps only what lasts (a motif ends); across it a widening, so that a block holding even a
  // thin mark is avoided as a whole
  const k = Math.max(3, Math.round(Math.max(W, H) * .06)), r = Math.max(2, Math.round(b / 4)), open = (x: Float32Array, w: number, h: number) => rowExtreme(rowExtreme(x, w, h, k, false), w, h, k, true);
  const marks = along ? trF(rowExtreme(trF(open(dev, W, H), W, H), H, W, r, true), H, W) : rowExtreme(trF(open(trF(dev, W, H), H, W), H, W), W, H, r, true);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x, e = Math.abs((along ? y : x) / Math.max(1, s - 1) * 2 - 1);
    bad[i] = a[i] + Math.min(1, Math.abs(B[i] - Bref) / 80) + 4 * Math.max(0, e - .55) ** 2 + 3 * Math.min(1, marks[i] / 30);
  }
  // the crop's short side is a roll's face, about PHOTO_SHORT_CM of fabric
  const perM = s / (PHOTO_SHORT_CM / 100);
  // a print with a strict repeat in both directions (stripes, checks, a grid of dots, a plain colour) keeps it: the tile
  // is cut at its own repeat; quilting would break its lines
  const L = new Float32Array(W * H);
  for (let i = 0; i < W * H; i++) L[i] = lumOf(d, i * 4);
  if (Math.min(periodicity(L, W, H), periodicity(trF(L, W, H), H, W)) > .55) { const p = repeatTile(d, W, H, bad); return { ...p, m: [p.w / perM, p.h / perM] }; }
  let seed = 2166136261;
  for (let k = 0; k < d.length; k += 97) seed = Math.imul(seed ^ d[k], 16777619);
  const t = quilt(d, W, H, bad, b, ov, n, seed), w = n * (b - ov);
  return { t, w, h: w, m: [w / perM, w / perM] };
}
/** How strictly a photo repeats itself along its rows: 1 minus the difference at the best-matching shift (between 6 px
 *  and 62 % of the width) over the median difference of all those shifts. A strict repeat or a plain colour comes close
 *  to 1; scattered motifs, and a roll photo's glare, stay well under .5. */
function periodicity(L: Float32Array, W: number, H: number): number {
  const c: number[] = [];
  for (let s = 6; s <= Math.floor(W * .62); s++) {
    let e = 0, k = 0;
    for (let y = 0; y < H; y += 2) { const o = y * W; for (let x = 0; x + s < W; x += 2) { e += Math.abs(L[o + x] - L[o + x + s]); k++; } }
    c.push(e / Math.max(1, k));
  }
  if (c.length < 3) return 0;
  const med = [...c].sort((p, q) => p - q)[c.length >> 1];
  if (med < 2) return 1;
  let best = Infinity;
  for (let i = 1; i < c.length - 1; i++) if (c[i] <= c[i - 1] && c[i] <= c[i + 1] && c[i] < best) best = c[i];
  return best === Infinity ? 0 : 1 - best / med;
}
// a tile's left edge joins its right edge along the vertical cut where both strips agree best
function seamX(d: Uint8ClampedArray, W: number, H: number, O: number): Uint8ClampedArray {
  const W2 = W - O, out = new Uint8ClampedArray(W2 * H * 4);
  const cut = cutPath(H, O, (y, x) => { const a = (y * W + x) * 4, b = a + W2 * 4; return (d[a] - d[b]) ** 2 + (d[a + 1] - d[b + 1]) ** 2 + (d[a + 2] - d[b + 2]) ** 2 + (x < 2 || x > O - 3 ? 1e9 : 0); });
  for (let y = 0; y < H; y++) for (let x2 = 0; x2 < W2; x2++) {
    const sx = x2 < cut[y] ? x2 + W2 : x2, s = (y * W + sx) * 4, t = (y * W2 + x2) * 4;
    out[t] = d[s]; out[t + 1] = d[s + 1]; out[t + 2] = d[s + 2]; out[t + 3] = 255;
  }
  return out;
}
// The shift along the rows (lo..hi pixels) where the photo best matches itself over a band at its start: the print's
// repeat. The tile is that wide, so its edges meet.
function bestShift(d: Uint8ClampedArray, W: number, H: number, lo: number, hi: number): number {
  const band = Math.max(4, Math.round(W * .1)), step = H > 120 ? 2 : 1;
  let best = hi, cost = Infinity;
  for (let s = lo; s <= hi; s++) {
    let c = 0;
    for (let y = 0; y < H; y += step) for (let x = 0; x < band; x++) { const a = (y * W + x) * 4, b = (y * W + x + s) * 4; c += Math.abs(d[a] - d[b]) + Math.abs(d[a + 1] - d[b + 1]) + Math.abs(d[a + 2] - d[b + 2]); }
    if (c < cost * .995) { cost = c; best = s; } // a later shift must be clearly better to win
  }
  return best;
}
/** A print with a strict repeat: the cleanest part of the photo, cut at the print's own repeat in both directions. */
function repeatTile(d: Uint8ClampedArray, W: number, H: number, bad: Float32Array): { t: Uint8ClampedArray; w: number; h: number } {
  const I = new Float64Array((W + 1) * (H + 1));
  for (let y = 0; y < H; y++) { let row = 0; for (let x = 0; x < W; x++) { row += bad[y * W + x]; I[(y + 1) * (W + 1) + x + 1] = I[y * (W + 1) + x + 1] + row; } }
  const long = W >= H, ww = Math.round(W * (long ? .62 : .8)), wh = Math.round(H * (long ? .8 : .62));
  let bx = 0, by = 0, best = Infinity;
  for (let y = 0; y + wh <= H; y += 4) for (let x = 0; x + ww <= W; x += 4) {
    const s = I[(y + wh) * (W + 1) + x + ww] - I[y * (W + 1) + x + ww] - I[(y + wh) * (W + 1) + x] + I[y * (W + 1) + x];
    if (s < best - 1e-6) { best = s; bx = x; by = y; }
  }
  const win = new Uint8ClampedArray(ww * wh * 4);
  for (let y = 0; y < wh; y++) win.set(d.subarray(((by + y) * W + bx) * 4, ((by + y) * W + bx + ww) * 4), y * ww * 4);
  const w = bestShift(win, ww, wh, Math.round(ww * .55), Math.round(ww * .85)), h1 = seamX(win, ww, wh, ww - w);
  const tr = transpose(h1, w, wh), h = bestShift(tr, wh, w, Math.round(wh * .55), Math.round(wh * .85)), v1 = seamX(tr, wh, w, wh - h);
  return { t: transpose(v1, h, w), w, h };
}
/** for tests: the photo steps on plain RGBA pixels */
export const TRYON_PHOTO = { flatField, deglare, quilt, transpose, prep, periodicity, photoPixels };
/** A roll photo as a clean seamless tile, and its size on the body in metres. */
async function photoTile(img: HTMLImageElement, run: (px: ImageData) => Promise<TileOut | null>): Promise<{ c: HTMLCanvasElement; m: [number, number] } | null> {
  // a roll's face is rarely more than 240 pixels across; a bigger picture is reduced to keep the quilting quick
  const s = Math.min(1, 640 / Math.max(img.naturalWidth, img.naturalHeight), 240 / Math.min(img.naturalWidth, img.naturalHeight)), W = Math.max(32, Math.round(img.naturalWidth * s)), H = Math.max(32, Math.round(img.naturalHeight * s));
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const x = c.getContext('2d', { willReadFrequently: true })!; x.drawImage(img, 0, 0, W, H);
  let px: ImageData;
  try { px = x.getImageData(0, 0, W, H); } catch { return null; } // a picture from another site: used as it is
  const r = await run(px); if (!r) return null;
  const o = document.createElement('canvas'); o.width = r.w; o.height = r.h;
  o.getContext('2d')!.putImageData(new ImageData(r.t, r.w, r.h), 0, 0);
  return { c: o, m: r.m };
}

// The meshes are built in a module worker running this same file (same origin, so the CSP allows it): the page
// never waits on them. Without workers they are built here, one piece per task.
type TileOut = { t: Uint8ClampedArray; w: number; h: number; m: [number, number] };
function builder() {
  let wk: Worker | null = null, seq = 0; const asked = new Map<string, Promise<Mesh[] | null>>(), wait = new Map<string, (r: { ms?: Mesh[]; t?: ArrayBuffer; w?: number; h?: number; m?: [number, number] } | null) => void>();
  const stop = () => { wk?.terminate(); wk = null; for (const f of wait.values()) f(null); wait.clear(); };
  try {
    wk = new Worker(new URL(import.meta.url), { type: 'module' });
    wk.onmessage = (e: MessageEvent<{ k: string }>) => { wait.get(e.data.k)?.(e.data); wait.delete(e.data.k); };
    wk.onerror = () => stop();
  } catch { wk = null; }
  const get = (k: 'body' | Garment) => {
    if (GEO[k]) return Promise.resolve(GEO[k]!);
    if (!asked.has(k)) asked.set(k, new Promise<Mesh[] | null>(res => {
      if (!wk) return res(null);
      const t = setTimeout(() => { wait.delete(k); res(null); }, 8000);
      wait.set(k, r => { clearTimeout(t); res(r?.ms || null); }); wk.postMessage(k);
    }).then(async m => { if (m) return GEO[k] ||= m; await tick(); return geo(k); }));
    return asked.get(k)!;
  };
  // a roll photo's pixels -> its seamless tile, in the worker (here only when there is no worker). A worker that fails or
  // takes too long leaves the photo as it is: the page never does that work itself
  const tile = (px: ImageData) => new Promise<TileOut | null>(res => {
    if (!wk) { try { res(photoPixels(px.data, px.width, px.height)); } catch { res(null); } return; }
    const k = `p${++seq}`, t = setTimeout(() => { wait.delete(k); res(null); }, 20000);
    wait.set(k, r => { clearTimeout(t); res(r?.t ? { t: new Uint8ClampedArray(r.t), w: r.w!, h: r.h!, m: r.m! } : null); });
    wk.postMessage({ k, w: px.width, h: px.height, buf: px.data.buffer }, [px.data.buffer]);
  });
  return { get, tile, stop };
}

async function engine(cv: HTMLCanvasElement, o: TryOnOpts, st: { variant(): TryOnVariant | undefined; garment(): Garment; onReady(): void; onFail(): void; onInteract(): void }, modal: boolean): Promise<Engine | null> {
  // a weak device or a visitor saving data (client/tier.ts, asked by the callers): no context, the picture is shown
  if (o.still) return null;
  const gl = cv.getContext('webgl', { antialias: true, alpha: true, premultipliedAlpha: true }) as WebGLRenderingContext | null;
  if (!gl) return null;
  const build = builder(), html = document.documentElement;
  void build.get('body'); void build.get(st.garment());
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const sh = (type: number, src: string) => { const s = gl.createShader(type)!; gl.shaderSource(s, src); gl.compileShader(s); return s; };
  const vs = sh(gl.VERTEX_SHADER, VS), fs = sh(gl.FRAGMENT_SHADER, FS), prog = gl.createProgram()!;
  gl.attachShader(prog, vs); gl.attachShader(prog, fs);
  ['aP', 'aN', 'aT', 'aO'].forEach((a, k) => gl.bindAttribLocation(prog, k, a));
  gl.linkProgram(prog);
  // the shaders compile while the geometry is built: the first frame never waits on the compiler
  const par = gl.getExtension('KHR_parallel_shader_compile');
  if (par) for (let k = 0; k < 120 && !gl.getProgramParameter(prog, par.COMPLETION_STATUS_KHR); k++) await new Promise(r => requestAnimationFrame(r));
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) { console.warn('tryon: 3D off', gl.getProgramInfoLog(prog)); build.stop(); return null; }
  gl.useProgram(prog);
  const U: Record<string, WebGLUniformLocation | null> = {};
  for (const n of ['uVP', 'uRot', 'uTile', 'uA', 'uB', 'uMix', 'uTex', 'uMat', 'uSheen', 'uHem', 'uCol', 'uEye', 'uKind']) U[n] = gl.getUniformLocation(prog, n);
  gl.uniform1i(U.uA, 0); gl.uniform1i(U.uB, 1); gl.uniform1f(U.uSheen, clamp(clothSheen(o.cloth, o.sheen ?? .15), 0, 1)); gl.uniform1f(U.uKind, CLOTH_CODE[o.cloth || 'plain']);
  for (let k = 0; k < 4; k++) gl.enableVertexAttribArray(k);
  const aniso = gl.getExtension('EXT_texture_filter_anisotropic') || gl.getExtension('WEBKIT_EXT_texture_filter_anisotropic');
  const lose = gl.getExtension('WEBGL_lose_context');

  // geometry arrives from the builder; uploading it to the GPU is quick
  interface GMesh { vb: WebGLBuffer; ib: WebGLBuffer; n: number; mat: number }
  const up = (ms: Mesh[]): GMesh[] => ms.map(m => {
    const vb = gl.createBuffer()!, ib = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, vb); gl.bufferData(gl.ARRAY_BUFFER, m.v, gl.STATIC_DRAW);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, m.i, gl.STATIC_DRAW);
    return { vb, ib, n: m.i.length, mat: m.mat };
  });
  const parts: Partial<Record<'body' | Garment, GMesh[]>> = {}, pending: Partial<Record<'body' | Garment, Promise<void>>> = {};
  const count = () => (Object.keys(parts) as ('body' | Garment)[]).reduce((s, k) => s + GEO[k]!.reduce((a, m) => a + m.v.length / 9, 0), 0);
  const need = (k: 'body' | Garment) => pending[k] ||= (async () => { const ms = await build.get(k); if (alive) { parts[k] = up(ms); cv.dataset.verts = String(count()); } })();
  let alive = true, drawnG = st.garment(), ready = false, dressed = false;
  const born = performance.now();
  await need('body'); await need(drawnG);
  if (!alive) return null;
  // until a colourway arrives the sampler units hold one plain pixel (no "texture not bound" warnings)
  const blank = gl.createTexture()!; gl.bindTexture(gl.TEXTURE_2D, blank); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, 1, 1, 0, gl.RGB, gl.UNSIGNED_BYTE, new Uint8Array([200, 190, 175]));

  // textures: each image once (the studio swaps fabrics, so the oldest are let go beyond a dozen), resampled to a
  // power of two so mirrored repeat and mipmaps work in WebGL 1
  const texs = new Map<string, Promise<Tex | null>>();
  const load = (v: TryOnVariant) => {
    const key = `${v.texture}|${v.tileCm || ''}`;
    if (texs.has(key)) { const p = texs.get(key)!; texs.delete(key); texs.set(key, p); return p; }
    const p = (async () => {
      const img = new Image(); img.decoding = 'async'; img.src = v.texture;
      try { await img.decode(); } catch { await new Promise<void>((ok, no) => { if (img.complete && img.naturalWidth) ok(); else { img.onload = () => ok(); img.onerror = () => no(); } }).catch(() => null); }
      const svg = /\.svg(\?|$)/i.test(v.texture), ready = svg || !!v.tileCm;
      if (!alive || !img.naturalWidth && !svg) return null;
      // a roll photo becomes a clean seamless tile (photoTile); a drawn swatch or a real fabric's tile already is one
      let src: CanvasImageSource = img, w = img.naturalWidth || 512, h = img.naturalHeight || 512, m: [number, number] | null = null;
      if (!ready) { const p = await photoTile(img, build.tile).catch(() => null); if (p) { src = p.c; m = p.m; w = p.c.width; h = p.c.height; } }
      const seamless = ready || !!m;
      if (!alive) return null;
      const W = pot(w), H = pot(h), c = document.createElement('canvas'); c.width = W; c.height = H;
      const x = c.getContext('2d')!; x.imageSmoothingQuality = 'high'; x.drawImage(src, 0, 0, W, H);
      await tick();
      if (!alive) return null;
      const t = gl.createTexture()!; gl.bindTexture(gl.TEXTURE_2D, t);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, c);
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      // seamless tiles repeat like a print; a photo that could not be read (another site) repeats mirrored.
      // Texture coordinates start half a tile in, so no joint falls on the centre front or the waist seam.
      const wrap = seamless ? gl.REPEAT : gl.MIRRORED_REPEAT;
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
      if (aniso) gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(8, gl.getParameter(aniso.MAX_TEXTURE_MAX_ANISOTROPY_EXT)));
      // life size: a drawn swatch is 20 cm wide, a photo tile measured from the roll (or the size given with it)
      const L = v.tileCm ? v.tileCm / 100 : m ? m[0] : (svg ? SWATCH_TILE_CM : PHOTO_SHORT_CM * 2.4) / 100;
      return { t, tile: [L, L * h / w] as [number, number] };
    })().catch(() => null);
    texs.set(key, p);
    while (texs.size > 12) { const [k0, p0] = texs.entries().next().value!; if (p0 === p) break; texs.delete(k0); void p0.then(t => { if (t && t !== ta && t !== tb && !gl.isContextLost()) gl.deleteTexture(t.t); }); }
    return p;
  };

  // view state
  const DEF_YAW = .42, DEF_PITCH = .05;
  let yaw = DEF_YAW, pitch = DEF_PITCH, zoom = 0, vel = 0, drag = false, idle = performance.now() - 600, raf = 0, last = 0, shown = true;
  let ta: Tex | null = null, tb: Tex | null = null, fade = 1, want: TryOnVariant | undefined = st.variant(), glide: { t: number; y0: number; p0: number; z0: number; y1: number } | null = null;
  let dpr = Math.min(devicePixelRatio || 1, 2), frames: number[] = [], drawn = 0, wake = 0;
  const fit = () => {
    const r = cv.getBoundingClientRect(), W = Math.max(1, Math.round(r.width * dpr)), H = Math.max(1, Math.round(r.height * dpr));
    if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }
    cv.dataset.dpr = String(Math.round(dpr * 100) / 100); request();
  };
  const draw = () => {
    // a garment still being built keeps the previous one on the form
    const g = parts[st.garment()] ? st.garment() : drawnG, body = parts.body!, gm = parts[g]; drawnG = g;
    gl.viewport(0, 0, cv.width, cv.height); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    const asp = cv.width / Math.max(1, cv.height), z = sstep(0, 1, zoom), d = mix(3.95, 1.32, z) * Math.max(1, .56 / asp), ty = mix(.8, 1.25, z);
    const eye: V3 = [0, ty + d * Math.sin(pitch), d * Math.cos(pitch)];
    gl.uniformMatrix4fv(U.uVP, false, new Float32Array(mul(persp(.46, asp, .05, 30), look(eye, [0, ty, 0]))));
    gl.uniform2f(U.uRot, Math.cos(yaw), Math.sin(yaw)); gl.uniform3f(U.uEye, eye[0], eye[1], eye[2]); gl.uniform1f(U.uHem, HEM[g]);
    const tile = (tb || ta)?.tile || [.24, .24];
    gl.uniform2f(U.uTile, tile[0], tile[1]);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, (ta || tb)?.t || blank); gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, (tb || ta)?.t || blank);
    gl.uniform1f(U.uMix, ta && tb ? fade : 1);
    const hex = hexRgb(want?.hex || '');
    const one = (m: GMesh) => {
      gl.bindBuffer(gl.ARRAY_BUFFER, m.vb);
      gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 36, 0); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 36, 12); gl.vertexAttribPointer(2, 2, gl.FLOAT, false, 36, 24); gl.vertexAttribPointer(3, 1, gl.FLOAT, false, 36, 32);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, m.ib);
      const c = m.mat === FORM ? [.83, .77, .68] : m.mat === WOOD ? [.4, .26, .17] : m.mat === METAL ? [.7, .56, .34] : m.mat === PEARL ? [.95, .93, .89] : hex;
      gl.uniform1f(U.uMat, m.mat); gl.uniform3f(U.uCol, c[0], c[1], c[2]); gl.uniform1f(U.uTex, m.mat === FAB && (ta || tb) ? 1 : 0);
      gl.drawElements(gl.TRIANGLES, m.n, gl.UNSIGNED_SHORT, 0);
    };
    // floor shadow first, blended and without depth, then the solid figure
    gl.disable(gl.DEPTH_TEST); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false);
    one(body[0]);
    gl.disable(gl.BLEND); gl.enable(gl.DEPTH_TEST); gl.depthMask(true);
    for (let k = 1; k < body.length; k++) one(body[k]);
    if (gm) for (const m of gm) one(m);
    // the figure is shown once it wears its fabric (a plain dress would only flash first), or after 4 s in any case
    if (!ready && (dressed || performance.now() - born > 4000)) { ready = true; cv.dataset.ready = '1'; st.onReady(); }
    drawn++;
    cv.dataset.frames = String(drawn);
  };
  // an inline viewer under the open try-on dialog does not draw
  const covered = () => !modal && html.classList.contains('tryon-open');
  const request = () => { if (!raf && alive && shown && !document.hidden && !covered()) raf = requestAnimationFrame(frame); };
  const frame = (now: number) => {
    raf = 0;
    const dt = last ? Math.min(.05, (now - last) / 1000) : 1 / 60;
    let busy = drag;
    if (glide) {
      glide.t = Math.min(1, glide.t + dt / .7); const e = sstep(0, 1, glide.t);
      yaw = mix(glide.y0, glide.y1, e); pitch = mix(glide.p0, DEF_PITCH, e); zoom = mix(glide.z0, 0, e);
      if (glide.t >= 1) glide = null; busy = true;
    } else if (!drag) {
      if (Math.abs(vel) > .02) { yaw += vel * dt; vel *= Math.exp(-3.2 * dt); busy = true; }
      else if (!reduce && now - idle > 1600) { yaw += .24 * Math.min(1, (now - idle - 1600) / 1400) * dt; busy = true; vel = 0; }
    }
    if (ta && tb && fade < 1) { fade = Math.min(1, fade + dt / .45); busy = true; if (fade >= 1) ta = tb; }
    draw();
    if (busy) {
      if (last) { frames.push(now - last); if (frames.length >= 50) { const avg = frames.reduce((a, b) => a + b, 0) / frames.length; frames = []; if (avg > 26 && dpr > 1.25) { dpr = Math.max(1.25, dpr * .8); fit(); } } }
      last = now; request();
    } else {
      last = 0; frames = [];
      // still for now: wake up when the idle turntable is due
      clearTimeout(wake); if (!reduce && alive) wake = setTimeout(request, Math.max(40, idle + 1650 - performance.now()));
    }
  };
  const show = (v: TryOnVariant) => {
    want = v; request();
    void load(v).then(t => {
      if (!alive || want !== v) return;
      if (t) { if (!ta) { ta = t; tb = t; fade = 1; } else if (t !== tb) { ta = tb; tb = t; fade = reduce ? 1 : 0; if (reduce) ta = t; } }
      dressed = true; request();
    });
  };
  const garment = (g: Garment) => { void need(g).then(() => request()); };
  const touched = () => { idle = performance.now(); glide = null; cv.closest('.tryon-view')?.classList.add('touched'); st.onInteract(); };

  // pointer: drag turns (with inertia) and tilts a little; two fingers zoom; a double tap or click resets
  const pts = new Map<number, [number, number]>(); let pinch = 0, zoom0 = 0, lastT = 0, moved = 0, downT = 0, tapT = 0, tapX = 0, tapY = 0;
  const spread = () => { const [a, b] = [...pts.values()]; return hyp(a[0] - b[0], a[1] - b[1]); };
  const onDown = (e: PointerEvent) => {
    if (e.button > 0) return;
    cv.setPointerCapture?.(e.pointerId); pts.set(e.pointerId, [e.clientX, e.clientY]); touched();
    if (pts.size === 1) { drag = true; vel = 0; lastT = e.timeStamp; moved = 0; downT = e.timeStamp; } else if (pts.size === 2) { pinch = spread(); zoom0 = zoom; drag = false; }
    request();
  };
  const onMove = (e: PointerEvent) => {
    const p = pts.get(e.pointerId); if (!p) return;
    const dx = e.clientX - p[0], dy = e.clientY - p[1]; p[0] = e.clientX; p[1] = e.clientY;
    if (pts.size === 1 && drag) {
      const k = 4.2 / Math.max(320, cv.clientWidth), dts = Math.max(8, e.timeStamp - lastT) / 1000; lastT = e.timeStamp;
      yaw += dx * k; pitch = clamp(pitch + dy * .0035, -.1, .3); vel = mix(vel, dx * k / dts, .4); moved += Math.abs(dx) + Math.abs(dy);
    } else if (pts.size === 2) zoom = clamp(zoom0 + (spread() - pinch) / 260, 0, 1);
    touched(); request();
  };
  const onUp = (e: PointerEvent) => {
    if (!pts.delete(e.pointerId)) return;
    if (!pts.size) {
      drag = false; if (e.timeStamp - lastT > 90) vel = 0; vel = clamp(vel, -6, 6);
      if (moved < 8 && e.timeStamp - downT < 300) { if (e.timeStamp - tapT < 340 && hyp(e.clientX - tapX, e.clientY - tapY) < 26) { reset(); tapT = 0; } else { tapT = e.timeStamp; tapX = e.clientX; tapY = e.clientY; } }
    } else { drag = pts.size === 1; lastT = e.timeStamp; }
    touched(); request();
  };
  const onWheel = (e: WheelEvent) => {
    if (!modal && !e.ctrlKey) return; // inline, the page keeps its own scroll
    e.preventDefault(); const d = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaMode === 2 ? e.deltaY * 400 : e.deltaY;
    zoom = clamp(zoom - d * .0015, 0, 1); touched(); request();
  };
  const onKey = (e: KeyboardEvent) => {
    const k = e.key;
    if (k === 'ArrowLeft' || k === 'ArrowRight') vel = (k === 'ArrowLeft' ? -1 : 1) * (reduce ? 0 : 1.1), yaw += reduce ? (k === 'ArrowLeft' ? -.25 : .25) : 0;
    else if (k === 'ArrowUp' || k === 'ArrowDown') pitch = clamp(pitch + (k === 'ArrowUp' ? -.05 : .05), -.1, .3);
    else if (k === '+' || k === '=') zoom = clamp(zoom + .15, 0, 1);
    else if (k === '-' || k === '_') zoom = clamp(zoom - .15, 0, 1);
    else if (k === 'Home' || k === '0') reset();
    else return;
    e.preventDefault(); touched(); request();
  };
  const reset = () => {
    vel = 0; const y1 = DEF_YAW + Math.round((yaw - DEF_YAW) / TAU) * TAU;
    if (reduce) { yaw = DEF_YAW; pitch = DEF_PITCH; zoom = 0; } else glide = { t: 0, y0: yaw, p0: pitch, z0: zoom, y1 };
    idle = performance.now(); request();
  };
  cv.addEventListener('pointerdown', onDown); cv.addEventListener('pointermove', onMove); cv.addEventListener('pointerup', onUp); cv.addEventListener('pointercancel', onUp);
  cv.addEventListener('wheel', onWheel, { passive: false }); cv.addEventListener('keydown', onKey);
  const vis = () => { if (document.hidden) { cancelAnimationFrame(raf); raf = 0; last = 0; } else request(); };
  document.addEventListener('visibilitychange', vis); addEventListener('tryon:closed', request);
  const ro = new ResizeObserver(fit); ro.observe(cv);
  const io = new IntersectionObserver(([en]) => { shown = en.isIntersecting; if (shown) request(); else { cancelAnimationFrame(raf); raf = 0; last = 0; } }); io.observe(cv);
  const lost = (e: Event) => { e.preventDefault(); destroy(); st.onFail(); };
  cv.addEventListener('webglcontextlost', lost);
  const destroy = () => {
    if (!alive) return; alive = false; build.stop(); cancelAnimationFrame(raf); clearTimeout(wake); ro.disconnect(); io.disconnect(); document.removeEventListener('visibilitychange', vis); removeEventListener('tryon:closed', request);
    cv.removeEventListener('pointerdown', onDown); cv.removeEventListener('pointermove', onMove); cv.removeEventListener('pointerup', onUp); cv.removeEventListener('pointercancel', onUp);
    cv.removeEventListener('wheel', onWheel); cv.removeEventListener('keydown', onKey); cv.removeEventListener('webglcontextlost', lost);
    if (gl.isContextLost()) return;
    for (const ms of Object.values(parts)) for (const m of ms!) { gl.deleteBuffer(m.vb); gl.deleteBuffer(m.ib); }
    for (const p of texs.values()) void p.then(t => { if (t) gl.deleteTexture(t.t); });
    gl.deleteTexture(blank); gl.deleteProgram(prog); gl.deleteShader(vs); gl.deleteShader(fs); lose?.loseContext();
  };
  fit(); if (want) show(want); else dressed = true;
  setTimeout(() => { if (alive && !ready) request(); }, 4100);
  // the other colourways and garments get ready while the visitor looks, one at a time
  const idleCb = (fn: () => void) => ((window as unknown as { requestIdleCallback?: (f: () => void) => void }).requestIdleCallback || ((f: () => void) => setTimeout(f, 250)))(fn);
  let warmGen = 0;
  const warm = (vs: TryOnVariant[]) => {
    const gen = ++warmGen;
    setTimeout(async () => {
      for (const v of vs) { if (!alive || gen !== warmGen) return; await load(v); await new Promise<void>(r => idleCb(r)); }
      for (const g of GARMENTS) { if (!alive || gen !== warmGen) return; await new Promise<void>(r => idleCb(r)); if (alive) await need(g); }
    }, 700);
  };
  return { show, warm, sheen: (x, cloth) => { if (alive) { gl.useProgram(prog); gl.uniform1f(U.uSheen, clamp(clothSheen(cloth, x), 0, 1)); gl.uniform1f(U.uKind, CLOTH_CODE[cloth || 'plain']); request(); } }, garment, reset, destroy };
}

// ---------- interface ----------
const ICON: Record<string, string> = {
  dress: '<path d="M9 3.5v3.2L7.6 9.4l.9 1.1L5.4 20.5h13.2l-3.1-10 .9-1.1L15 6.7V3.5M9 6.7h6M8.5 10.5h7"/>',
  set: '<path d="M8.7 3.4 5.4 5.6 7 8.7l1.4-.6.2 3.3h6.8l.2-3.3 1.4.6 1.6-3.1-3.3-2.2c-.7 1-1.8 1.6-3.3 1.6S9.4 4.4 8.7 3.4zM8.4 13.5h7.2l3 7h-13.2z"/>',
  shirt: '<path d="M9.2 3.4 6.3 5l1.2 4.6-2 10.9h13l-2-10.9L17.7 5l-2.9-1.6L12 6zM12 6v14.5M7.3 11.4h9.4"/>',
  turn: '<path d="M4 12h16M7 9l-3 3 3 3M17 9l3 3-3 3"/>',
  close: '<path d="M6 6l12 12M18 6 6 18"/>',
};
const icon = (k: string) => `<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">${ICON[k]}</svg>`;
const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
const cssUrl = (u: string) => `url(&quot;${esc(u.replace(/["\\\n\r]/g, ''))}&quot;)`;
let seq = 0;

export function mountTryOn(host: HTMLElement, o: TryOnOpts, modal = false): TryOn {
  const L = (k: string) => o.labels[k] || DEF[k] || k, id = `tryon${++seq}`, sep = o.lang === 'fr' ? ' : ' : ': ', compact = !!o.compact;
  let fab: TryOnFabric = o, vs = o.variants, cur = Math.max(0, vs.findIndex(v => v.id === o.startId)), g: Garment = o.garment || 'dress', eng: Engine | null = null, dead = false;
  const root = document.createElement('div');
  root.className = `tryon-view${modal ? ' tryon-modal' : ''}${compact ? ' tryon-compact' : ''}`; root.dataset.garment = g; root.dataset.variant = vs[cur]?.id || '';
  const gs = `<div class="tryon-g" role="group" aria-label="${esc(L('garment'))}">${GARMENTS.map(x => `<button type="button" data-g="${x}" aria-pressed="${x === g}"${compact ? ` aria-label="${esc(L(x))}" title="${esc(L(x))}"` : ''}>${icon(x)}${compact ? '' : `<span>${esc(L(x))}</span>`}</button>`).join('')}</div>`;
  const stage = `<div class="tryon-stage" aria-busy="true"><canvas class="tryon-cv" tabindex="0" role="img" aria-describedby="${id}-hint"></canvas>
<img class="tryon-fb" alt="" hidden><span class="tryon-idea" hidden>${esc(L('idea'))}</span><p class="tryon-msg" hidden></p><p class="tryon-hint" id="${id}-hint">${icon('turn')}<span>${esc(L('hint'))}</span></p>${compact ? gs : ''}</div>`;
  root.innerHTML = compact ? `${stage}<p class="sr" aria-live="polite" data-live></p>` : `${modal ? `<button type="button" class="tryon-x" data-close aria-label="${esc(L('close'))}">${icon('close')}</button>` : ''}${stage}
<div class="tryon-side"><p class="tryon-kicker" id="${id}-k">${esc(L('title'))}</p><h2 class="tryon-h" id="${id}-t"></h2>${gs}
<fieldset class="tryon-c"><legend>${esc(L('colour'))}${sep}<strong data-name></strong></legend><div class="tryon-chips"></div></fieldset>
<div data-extra></div><p class="tryon-help">${esc(L('help'))}</p><p class="tryon-note">${esc(L('note'))}</p></div>
<p class="sr" aria-live="polite" data-live></p>`;
  host.append(root);
  const $ = <E extends Element>(s: string) => root.querySelector<E>(s);
  const cv = $<HTMLCanvasElement>('canvas')!, fb = $<HTMLImageElement>('.tryon-fb')!, msg = $<HTMLElement>('.tryon-msg')!, live = $<HTMLElement>('[data-live]')!;
  if (o.side) $<HTMLElement>('[data-extra]')?.append(o.side);
  const label = () => { cv.setAttribute('aria-label', `${L('title')}${sep}${fab.title}${vs[cur] ? `, ${vs[cur].name}` : ''}, ${L(g)}`); };
  const paint = () => {
    const h = $<HTMLElement>('.tryon-h'); if (h) h.textContent = fab.title;
    const n = $<HTMLElement>('[data-name]'); if (n) n.textContent = vs[cur]?.name || '';
    const chips = $<HTMLElement>('.tryon-chips');
    if (chips) chips.innerHTML = vs.map((v, i) => `<button type="button" class="tryon-chip" data-v="${i}" aria-pressed="${i === cur}" aria-label="${esc(v.name)}" title="${esc(v.name)}" style="--c:${esc(v.hex)};background-image:${cssUrl(v.texture)}"></button>`).join('');
    label();
  };
  // without 3D: the model picture (marked "Sewing idea") or the fabric itself
  const ideaMark = $<HTMLElement>('.tryon-idea')!, stageEl = $<HTMLElement>('.tryon-stage')!;
  const picture = () => { const v = vs[cur]; fb.src = v?.model || v?.texture || ''; fb.alt = v ? `${fab.title}, ${v.name}` : ''; fb.classList.toggle('tryon-fb-model', !!v?.model); ideaMark.hidden = !v?.model; };
  // while the 3D loads: the poster, if one was given (a quiet spinner shows in any case)
  let waiting = !!o.poster;
  if (o.poster) { fb.src = o.poster.src; fb.hidden = false; fb.classList.add('tryon-fb-poster'); fb.classList.toggle('tryon-fb-model', !!o.poster.idea); ideaMark.hidden = !o.poster.idea; }
  const settled = () => { stageEl.removeAttribute('aria-busy'); if (waiting) { waiting = false; fb.classList.remove('tryon-fb-poster', 'tryon-fb-model'); fb.hidden = true; ideaMark.hidden = true; } };
  const fallback = () => {
    if (dead) return; settled(); eng = null; root.classList.add('tryon-2d'); cv.hidden = true; $<HTMLElement>('.tryon-hint')!.hidden = true; root.querySelectorAll<HTMLElement>('.tryon-g').forEach(x => x.hidden = true);
    msg.hidden = false; msg.textContent = L('nogl'); fb.hidden = false; picture();
  };
  const setVariant = (vid: string, user = false) => {
    const i = vs.findIndex(v => v.id === vid); if (i < 0) return;
    cur = i; root.dataset.variant = vid;
    root.querySelectorAll('[data-v]').forEach((b, k) => b.setAttribute('aria-pressed', String(k === i)));
    const n = $<HTMLElement>('[data-name]'); if (n) n.textContent = vs[i].name;
    if (user) live.textContent = `${L('colour')}${sep}${vs[i].name}`;
    label();
    if (eng) eng.show(vs[i]); else if (!fb.hidden && !waiting) picture();
    if (user) o.onVariant?.(vid);
  };
  const setGarment = (x: Garment, user = false) => {
    if (!GARMENTS.includes(x)) return;
    g = x; root.dataset.garment = x;
    root.querySelectorAll('[data-g]').forEach(b => b.setAttribute('aria-pressed', String((b as HTMLElement).dataset.g === x)));
    if (user) { live.textContent = L(x); o.onGarment?.(x); }
    label(); eng?.garment(x);
  };
  const setFabric = (f: TryOnFabric) => {
    if (!f.variants.length) return;
    fab = f; vs = f.variants; cur = Math.max(0, vs.findIndex(v => v.id === f.startId)); root.dataset.variant = vs[cur].id;
    paint();
    if (eng) { eng.sheen(f.sheen ?? .15, f.cloth); eng.show(vs[cur]); eng.warm(vs); } else if (!fb.hidden && !waiting) picture();
  };
  root.addEventListener('click', e => {
    const b = (e.target as Element).closest<HTMLButtonElement>('button[data-g],button[data-v]'); if (!b) return;
    o.onInteract?.();
    if (b.dataset.g) setGarment(b.dataset.g as Garment, true); else setVariant(vs[Number(b.dataset.v)].id, true);
  });
  paint();
  if (!vs.length) fallback();
  else requestAnimationFrame(() => {
    if (dead) return;
    void engine(cv, o, { variant: () => vs[cur], garment: () => g, onReady: () => { settled(); root.classList.add('tryon-live'); }, onFail: fallback, onInteract: () => o.onInteract?.() }, modal)
      .then(e => { if (dead) e?.destroy(); else if (e) { eng = e; e.warm(vs); } else fallback(); })
      .catch(err => { console.warn('tryon', err); fallback(); });
  });
  return {
    root, setVariant: (v: string) => setVariant(v), setGarment: (x: Garment) => setGarment(x), setFabric, reset: () => eng?.reset(),
    destroy: () => { dead = true; eng?.destroy(); eng = null; root.remove(); },
  };
}

// Opens the try-on in a modal dialog: focus stays inside, Esc or the close button closes it, focus goes back.
// Inline viewers on the page stop drawing while it is open.
export function openTryOn(o: TryOnOpts): TryOn {
  const open = document.querySelector<HTMLDialogElement>('dialog.tryon[open]');
  if (open) open.close();
  const back = document.activeElement as HTMLElement | null, dlg = document.createElement('dialog'), html = document.documentElement;
  dlg.className = 'tryon'; dlg.lang = o.lang;
  document.body.append(dlg);
  const view = mountTryOn(dlg, o, true), id = view.root.querySelector('.tryon-h')!.id;
  dlg.setAttribute('aria-labelledby', `${view.root.querySelector('.tryon-kicker')!.id} ${id}`);
  const close = () => { if (dlg.open) dlg.close(); };
  dlg.addEventListener('cancel', e => { e.preventDefault(); close(); });
  dlg.addEventListener('close', () => { view.destroy(); dlg.remove(); html.classList.remove('tryon-open'); dispatchEvent(new Event('tryon:closed')); back?.focus?.(); }, { once: true });
  dlg.addEventListener('click', e => { if (e.target === dlg || (e.target as Element).closest('[data-close]')) close(); });
  dlg.addEventListener('keydown', e => {
    if (e.key === 'Escape') { e.preventDefault(); close(); return; }
    if (e.key !== 'Tab') return;
    const f = [...dlg.querySelectorAll<HTMLElement>('button:not([disabled]),a[href],[tabindex="0"]')].filter(x => !x.hidden && x.getClientRects().length);
    if (!f.length) return;
    const first = f[0], end = f[f.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); end.focus(); } else if (!e.shiftKey && document.activeElement === end) { e.preventDefault(); first.focus(); }
  });
  html.classList.add('tryon-open');
  dispatchEvent(new Event('tryon:open'));                           // the page's own 3D bolt rests under the dialog (client/gallery.ts)
  dlg.showModal();
  view.root.querySelector<HTMLElement>('.tryon-cv')?.focus({ preventScroll: true });
  return { ...view, destroy: close };
}

// When this file runs as the viewer's worker, it builds meshes and photo tiles and hands their buffers back without
// copying.
type Job = 'body' | Garment | { k: string; w: number; h: number; buf: ArrayBuffer };
const scope = globalThis as unknown as { WorkerGlobalScope?: unknown; onmessage: ((e: MessageEvent<Job>) => void) | null; postMessage(m: unknown, t: Transferable[]): void };
if (typeof scope.WorkerGlobalScope !== 'undefined') scope.onmessage = e => {
  const q = e.data;
  if (typeof q === 'string') { const ms = BUILD[q](); scope.postMessage({ k: q, ms }, ms.flatMap(m => [m.v.buffer, m.i.buffer])); return; }
  try { const r = photoPixels(new Uint8ClampedArray(q.buf), q.w, q.h); scope.postMessage({ k: q.k, t: r.t.buffer, w: r.w, h: r.h, m: r.m }, [r.t.buffer as ArrayBuffer]); }
  catch { scope.postMessage({ k: q.k }, []); }
};
