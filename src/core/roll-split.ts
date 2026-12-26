// Finding the rolls in one photo of several rolls side by side (owner's point 3, 3 December 2026).
// Rolls are photographed lying one above the other (rows) or standing side by side (columns). Between two rolls the
// photo has a dark seam of shadow or a change of colour; along a roll it stays alike. The direction is the one whose
// long straight edges run across the whole photo (read on two halves of the photo, so a print's own motifs do not count)
// and repeat at one roll's width; the seams are then found near an even split of the number of rolls staff counted.
// Each roll becomes one box that staff move, resize, delete or add to before anything is saved. Pure functions on RGBA
// pixels, so the browser (canvas) and the tests (made-up pixels) run the same code. Measured on the nine real photos
// of the Peach rolls (5 lying, 4 standing, labels at one end): the direction is right on all nine.

export type Box = { x: number; y: number; w: number; h: number };
export type Axis = 'rows' | 'cols';
export type Split = { axis: Axis; boxes: Box[] };
export const MAX_ROLLS = 12;

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const smooth = (a: number[], r: number) => a.map((_, i) => { let s = 0, n = 0; for (let j = Math.max(0, i - r); j <= Math.min(a.length - 1, i + r); j++) { s += a[j]; n++; } return s / n; });
const at = (axis: Axis, w: number, i: number, j: number) => 4 * (axis === 'rows' ? i * w + j : j * w + i);

/** One value per line across the rolls: how much a seam between two rolls lies on that line (dark dip plus colour change). */
export function seamProfile(px: ArrayLike<number>, w: number, h: number, axis: Axis): number[] {
  const n = axis === 'rows' ? h : w, m = axis === 'rows' ? w : h, lo = Math.floor(m * 0.1), hi = Math.max(lo + 1, Math.ceil(m * 0.9));
  const L: number[] = [], R: number[] = [], G: number[] = [], B: number[] = [];
  for (let i = 0; i < n; i++) {
    let r = 0, g = 0, b = 0;
    for (let j = lo; j < hi; j++) { const k = at(axis, w, i, j); r += px[k]; g += px[k + 1]; b += px[k + 2]; }
    const c = hi - lo; R.push(r / c); G.push(g / c); B.push(b / c); L.push((0.299 * r + 0.587 * g + 0.114 * b) / c);
  }
  const s = Math.max(1, Math.round(n / 120)), Ls = smooth(L, s), Rs = smooth(R, s), Gs = smooth(G, s), Bs = smooth(B, s);
  const win = Math.max(2, Math.round(n / 18)), gap = Math.max(2, Math.round(n / 30));
  const mean = (a: number[], from: number, to: number) => { let t = 0, c = 0; for (let i = Math.max(0, from); i <= Math.min(a.length - 1, to); i++) { t += a[i]; c++; } return c ? t / c : 0; };
  return Ls.map((l, i) => {
    let top = l;
    for (let j = Math.max(0, i - win); j <= Math.min(n - 1, i + win); j++) top = Math.max(top, Ls[j]);
    const dr = mean(Rs, i - gap, i - 1) - mean(Rs, i + 1, i + gap), dg = mean(Gs, i - gap, i - 1) - mean(Gs, i + 1, i + gap), db = mean(Bs, i - gap, i - 1) - mean(Bs, i + 1, i + gap);
    return 0.6 * (top - l) / 255 + Math.sqrt(dr * dr + dg * dg + db * db) / 441.7;
  });
}

/** Mean brightness of each line across the rolls, read on one band of the photo, without the slow light changes. */
function shading(px: ArrayLike<number>, w: number, h: number, axis: Axis, from = 0.1, to = 0.9): number[] {
  const n = axis === 'rows' ? h : w, m = axis === 'rows' ? w : h, lo = Math.floor(m * from), hi = Math.max(lo + 1, Math.ceil(m * to));
  const L: number[] = [];
  for (let i = 0; i < n; i++) { let t = 0; for (let j = lo; j < hi; j++) { const k = at(axis, w, i, j); t += 0.299 * px[k] + 0.587 * px[k + 1] + 0.114 * px[k + 2]; } L.push(t / (hi - lo)); }
  const s = smooth(L, Math.max(1, Math.round(n / 100))), slow = smooth(s, Math.max(2, Math.round(n / 6)));
  return s.map((v, i) => v - slow[i]);
}

/** Rolls of one size repeat along the axis that crosses them: the best repeat (0..1) and its length in lines. */
function repeat(x: number[]): { score: number; period: number } {
  const n = x.length, e = x.reduce((t, v) => t + v * v, 0) || 1;
  let score = 0, period = n;
  for (let lag = Math.max(2, Math.round(n / 13)); lag <= Math.round(n / 1.8); lag++) {
    let t = 0; for (let i = 0; i + lag < n; i++) t += x[i] * x[i + lag];
    const r = t / e * n / (n - lag);
    if (r > score) { score = r; period = lag; }
  }
  return { score, period };
}

/** The strongest values, at least `minGap` apart and `edge` away from both ends, strongest first. */
function peaks(S: number[], minGap: number, edge: number, limit: number): number[] {
  const order = S.map((v, i) => [v, i] as const).filter(([, i]) => i >= edge && i < S.length - edge).sort((x, y) => y[0] - x[0]);
  const out: number[] = [];
  for (const [, i] of order) { if (out.length >= limit) break; if (out.every(j => Math.abs(j - i) >= minGap)) out.push(i); }
  return out;
}

/** Long straight edges across the whole photo: an edge counts only where both halves of the photo show it. */
function lines(px: ArrayLike<number>, w: number, h: number, axis: Axis): number {
  const a = shading(px, w, h, axis, 0.06, 0.44), b = shading(px, w, h, axis, 0.56, 0.94), n = a.length, d = Math.max(1, Math.round(n / 50));
  const c = a.map((_, i) => i < d || i >= n - d ? 0 : Math.min(Math.abs(a[i + d] - a[i - d]), Math.abs(b[i + d] - b[i - d])));
  return peaks(c, Math.max(2, Math.round(n / 12)), d, 4).reduce((t, i) => t + c[i], 0);
}

/** Seams for `k` rolls: near the even split, moved to the strongest seam close by. */
function cutsFor(S: number[], k: number): number[] {
  const n = S.length, step = n / k, out: number[] = [];
  for (let j = 1; j < k; j++) {
    const g = j * step, r = Math.round(step * 0.32);
    let best = Math.round(g), bestV = -Infinity;
    for (let i = Math.max(1, Math.round(g) - r); i <= Math.min(n - 2, Math.round(g) + r); i++) {
      const v = S[i] - 0.15 * Math.abs(i - g) / step;
      if (v > bestV && (!out.length || i - out[out.length - 1] > step * 0.4)) { bestV = v; best = i; }
    }
    out.push(best);
  }
  return out;
}

/** Which way the rolls lie in the photo: 'rows' (one above the other) or 'cols' (standing side by side). */
export function rollAxis(px: ArrayLike<number>, w: number, h: number): Axis {
  const score = (axis: Axis) => lines(px, w, h, axis) * (1 + 0.3 * repeat(shading(px, w, h, axis)).score);
  return score('rows') >= score('cols') ? 'rows' : 'cols';
}

/** The rolls of one photo as boxes (fractions of the photo's width and height). `want` = the rolls staff counted (by
 *  default a guess from the repeat), `axis` = the direction staff chose (by default found in the photo). */
export function detectRolls(px: ArrayLike<number>, w: number, h: number, want?: number, axis: Axis = rollAxis(px, w, h)): Split {
  const len = axis === 'rows' ? h : w, rep = repeat(shading(px, w, h, axis));
  const k = want ? clamp(Math.round(want), 1, MAX_ROLLS) : rep.score > 0.15 ? clamp(Math.round(len / rep.period), 1, MAX_ROLLS) : 1;
  const edges = [0, ...cutsFor(seamProfile(px, w, h, axis), k).map(c => c / len), 1], pad = 0.008;
  const boxes = edges.slice(1).map((end, i) => {
    const a = edges[i] + (i ? pad : 0), b = end - (i < edges.length - 2 ? pad : 0);
    return axis === 'rows' ? { x: 0.02, y: a, w: 0.96, h: b - a } : { x: a, y: 0.02, w: b - a, h: 0.96 };
  }).filter(b => b.w > 0.02 && b.h > 0.02);
  return { axis, boxes: boxes.length ? boxes : [{ x: 0.02, y: 0.02, w: 0.96, h: 0.96 }] };
}

/** A box kept inside the photo and no smaller than 4 % a side, after staff moved or resized it. */
export function fitBox(b: Box): Box {
  const w = clamp(b.w, 0.04, 1), h = clamp(b.h, 0.04, 1);
  return { x: clamp(b.x, 0, 1 - w), y: clamp(b.y, 0, 1 - h), w, h };
}

/** The pixel rectangle of a box on a photo of `W` x `H`, and the size it is saved at (longest side at most `max`). */
export function cropRect(b: Box, W: number, H: number, max = 1600) {
  const f = fitBox(b), sx = Math.round(f.x * W), sy = Math.round(f.y * H), sw = Math.max(1, Math.min(W - sx, Math.round(f.w * W))), sh = Math.max(1, Math.min(H - sy, Math.round(f.h * H)));
  const k = Math.min(1, max / Math.max(sw, sh));
  return { sx, sy, sw, sh, dw: Math.max(1, Math.round(sw * k)), dh: Math.max(1, Math.round(sh * k)) };
}
