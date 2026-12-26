// Reading a Code 128 barcode from camera pixels, for phones whose browser has no BarcodeDetector (iPhone Safari): our
// own labels and box stickers print the order number as Code 128, so a row of grey levels across the barcode is enough.
// 1. Each row is cut into dark and light runs against a threshold that follows the light along the row (uneven light
//    on a parcel is fine), with edges placed between pixels: a module of 2.5 px is enough on a sharp photo.
// 2. A start symbol (A, B or C) is looked for, with a quiet zone before it; each next group of 6 runs is matched to the
//    closest of the 107 patterns, measured against its own width (a tilted phone stretches one end more than the other).
// 3. The stop symbol ends it, and the modulo-103 check symbol must agree, so a misread row gives nothing rather than a
//    wrong number. Rows are tried left to right and right to left (a label held upside down).
import { CODE128 } from './pdf.ts';

const PATTERNS = CODE128.map(p => [...p].map(Number));
const START_A = 103, START_B = 104, START_C = 105, STOP = 106;

/** The grey level between ink and paper: Otsu's split of the row's histogram, then the middle of the two sides' mean
 * levels (bars and spaces then lose or gain the same on a blurred edge). -1 when the row has no real contrast. */
export function blackPoint(row: ArrayLike<number>): number {
  const h = new Array(64).fill(0), n = row.length;
  for (let i = 0; i < n; i++) h[Math.max(0, Math.min(255, row[i] | 0)) >> 2]++;
  let total = 0;
  for (let x = 0; x < 64; x++) total += x * h[x];
  let wB = 0, sumB = 0, best = -1, split = 0;
  for (let x = 0; x < 63; x++) {
    wB += h[x]; sumB += x * h[x];
    const wF = n - wB;
    if (!wB || !wF) continue;
    const mB = sumB / wB, mF = (total - sumB) / wF, between = wB * wF * (mB - mF) * (mB - mF);
    if (between > best) { best = between; split = x; }
  }
  let a = 0, ca = 0, b = 0, cb = 0;
  for (let x = 0; x < 64; x++) if (x <= split) { a += x * h[x]; ca += h[x]; } else { b += x * h[x]; cb += h[x]; }
  if (!ca || !cb) return -1;
  const dark = (a / ca) * 4 + 2, light = (b / cb) * 4 + 2;
  return light - dark < 40 ? -1 : (dark + light) / 2;
}
/** Dark and light runs of a row, each run's width in pixels (fractions: an edge is placed where the grey level crosses
 * the threshold between two pixels); starts at the first dark run. A light -1 4 -1 sharpening keeps the narrow spaces
 * of a slightly blurred photo; `window` (px) is the stretch over which the threshold follows the light. */
export function runs(row: ArrayLike<number>, window = 41, sharpen = 0.25): number[] {
  const n = row.length, bp = n < 30 ? -1 : blackPoint(row);
  if (bp < 0) return [];
  const v = new Float64Array(n), t = new Float64Array(n), half = window >> 1;
  for (let i = 0; i < n; i++) { const l = row[Math.max(0, i - 1)], c = row[i], r = row[Math.min(n - 1, i + 1)]; v[i] = c + (2 * c - l - r) * sharpen; }
  // the threshold follows the light along the row: the middle of the darkest and lightest levels nearby, where the
  // row has contrast (inside a barcode); the whole row's black point elsewhere (a margin stays light)
  let contrast = 0;
  for (let i = 0; i < n; i++) {
    let lo = 255, hi = 0;
    for (let k = Math.max(0, i - half), e = Math.min(n - 1, i + half); k <= e; k++) { const x = row[k]; if (x < lo) lo = x; if (x > hi) hi = x; }
    t[i] = hi - lo; contrast = Math.max(contrast, hi - lo);
    v[i] -= hi - lo > 0 ? (lo + hi) / 2 : bp;
  }
  for (let i = 0; i < n; i++) if (t[i] < contrast * 0.45) v[i] = row[i] - bp;
  const edges: number[] = [];
  let dark = v[0] < 0;
  for (let i = 1; i < n; i++) {
    const d = v[i] < 0;
    if (d === dark) continue;
    // where the line between the two pixels crosses the threshold; the first edge kept is light → dark
    const at = i - 1 + -v[i - 1] / (v[i] - v[i - 1] || 1);
    if (edges.length || d) edges.push(at);
    dark = d;
  }
  const out: number[] = [];
  for (let k = 1; k < edges.length; k++) out.push(edges[k] - edges[k - 1]);
  // the run after the last edge is the margin (light) or a bar cut by the frame: neither is part of a symbol
  return out;
}

/** The closest pattern to 6 runs (or the stop's first 6), with its error in modules; -1 when nothing is close. */
function match(r: number[], i: number): { v: number; err: number; unit: number } {
  let total = 0;
  for (let k = 0; k < 6; k++) total += r[i + k];
  const unit = total / 11;
  let best = -1, bestErr = 9;
  for (let v = 0; v < 107; v++) {
    const p = PATTERNS[v];
    let err = 0;
    for (let k = 0; k < 6 && err < bestErr; k++) err += Math.abs(r[i + k] / unit - p[k]);
    if (err < bestErr) { bestErr = err; best = v; }
  }
  return { v: bestErr <= 1.6 ? best : -1, err: bestErr, unit };
}

/** Text of a list of Code 128 symbol values (start symbol first, check and stop removed). */
export function valuesToText(vals: number[]): string | null {
  let set = vals[0] === START_C ? 'C' : vals[0] === START_B ? 'B' : vals[0] === START_A ? 'A' : '';
  if (!set) return null;
  let out = '', shift = false;
  for (let i = 1; i < vals.length; i++) {
    const v = vals[i], cur = shift ? (set === 'A' ? 'B' : 'A') : set;
    shift = false;
    if (cur === 'C') {
      if (v < 100) out += String(v).padStart(2, '0');
      else if (v === 100) set = 'B'; else if (v === 101) set = 'A'; else if (v === 102) continue; else return null;
      continue;
    }
    if (v < 96) { out += cur === 'A' && v >= 64 ? String.fromCharCode(v - 64) : String.fromCharCode(v + 32); continue; }
    if (v === 98) { shift = true; continue; }
    if (v === 99) { set = 'C'; continue; }
    if (v === 100) { if (cur === 'A') set = 'B'; continue; }
    if (v === 101) { if (cur === 'B') set = 'A'; continue; }
    // FNC1 to FNC4 carry no text for us
  }
  return out;
}

/** Decode one direction of a run list; null when no complete, checked barcode is found. */
function decodeRuns(r: number[]): string | null {
  // dark runs sit at even indexes: a symbol starts on a bar
  for (let s = 0; s + 6 * 3 + 7 <= r.length; s += 2) {
    const st = match(r, s);
    if (st.v !== START_A && st.v !== START_B && st.v !== START_C) continue;
    // a quiet zone of at least 5 modules before the start (or the row's own edge)
    if (s > 0 && r[s - 1] < st.unit * 5) continue;
    const vals = [st.v];
    let i = s + 6, ok = false;
    while (i + 6 <= r.length) {
      const m = match(r, i);
      if (m.v < 0) break;
      if (m.v === STOP) {
        // the stop has a 7th run: a bar of 2 modules
        if (i + 6 < r.length && Math.abs(r[i + 6] / m.unit - 2) < 0.9) ok = true;
        break;
      }
      vals.push(m.v); i += 6;
      if (vals.length > 60) break;
    }
    if (!ok || vals.length < 3) continue;
    const check = vals.pop()!;
    let sum = vals[0];
    for (let k = 1; k < vals.length; k++) sum += k * vals[k];
    if (sum % 103 !== check) continue;
    const text = valuesToText(vals);
    if (text) return text;
  }
  return null;
}

/** A Code 128 barcode read from one row of grey levels (0 black … 255 white), either way round, or null. */
export function decodeRow(row: ArrayLike<number>): string | null {
  const r = runs(row);
  if (r.length < 25) return null;
  return decodeRuns(r) ?? decodeRuns(Array.from(runs(Array.from(row).reverse())));
}

/** Read a frame of RGBA pixels (a canvas ImageData): several rows across the middle, the answer that comes up most. */
export function decodeImage(data: ArrayLike<number>, width: number, height: number, rows = 9): string | null {
  const seen = new Map<string, number>(), row = new Uint8Array(width);
  for (let k = 0; k < rows; k++) {
    const y = Math.round(height * (0.3 + (0.4 * k) / Math.max(1, rows - 1)));
    for (let x = 0, o = y * width * 4; x < width; x++, o += 4) row[x] = (data[o] * 77 + data[o + 1] * 150 + data[o + 2] * 29) >> 8;
    const t = decodeRow(row);
    if (t) seen.set(t, (seen.get(t) || 0) + 1);
  }
  let best: string | null = null, n = 0;
  for (const [t, c] of seen) if (c > n) { best = t; n = c; }
  return best;
}
