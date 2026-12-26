// Draws the Avenue Tissu monogram and wordmark as plain SVG paths and writes them to src/core/logo-art.ts.
// Letters come from Cormorant (SIL Open Font License 1.1, Christian Thalmann): the wordmark in SemiBold, the
// monogram's A and T in Bold, reshaped by hand (the A loses its crossbar to the ribbon and its thick leg is cut
// where the T bar passes through; the T's left arm becomes a swash). The silk ribbon, needle and thread are
// drawn here. Run only when the design changes (the site never needs the font):
//   FONTKIT_MODULE=<path to fontkit/dist/module.mjs> FONT_FILE=<path to Cormorant variable .ttf> node scripts/brand-art.ts
// then `node scripts/brand.ts` for the logo files.
import { writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { BRAND } from '../src/config/brand.ts';

type Pt = [number, number];
type Seg = { cmd: string; pts: Pt[] };
const env = (k: string) => { const v = process.env[k]; if (!v) throw new Error(`set ${k} (see the comment at the top of this file)`); return v; };
const fk = await import(pathToFileURL(env('FONTKIT_MODULE')).href);
const base = fk.openSync(env('FONT_FILE'));
const fonts = new Map<number, any>();
const font = (wght: number) => { if (!fonts.has(wght)) fonts.set(wght, base.getVariation({ wght })); return fonts.get(wght); };

const r1 = (n: number) => { const v = Math.round(n * 10) / 10; return Object.is(v, -0) ? '0' : String(v); };
const P = (x: number, y: number) => `${r1(x)} ${r1(y)}`.replace(/ -/g, '-');
function contours(g: any): Seg[][] {
  const out: Seg[][] = []; let cur: Seg[] | null = null;
  for (const c of g.path.commands) {
    const pts: Pt[] = []; for (let i = 0; i < c.args.length; i += 2) pts.push([c.args[i], c.args[i + 1]]);
    if (c.command === 'moveTo') { cur = [{ cmd: 'M', pts }]; out.push(cur); }
    else if (c.command === 'closePath') cur = null;
    else cur!.push({ cmd: c.command === 'lineTo' ? 'L' : c.command === 'quadraticCurveTo' ? 'Q' : 'C', pts });
  }
  return out;
}
const toD = (cs: Seg[][], f: (p: Pt) => Pt) => cs.map(c => c.map(s => s.cmd + s.pts.map(p => P(...f(p))).join(' ')).join('') + 'Z').join('');
/** Absolute M/L/Q/C/Z path data -> relative commands, rounded to `dp` decimals without drift, shortest number form. */
function compact(d: string, dp = 1): string {
  const k = 10 ** dp, rd = (n: number) => Math.round(n * k), num = (n: number) => { const s = String(n / k); return s.replace(/^(-?)0\./, '$1.'); };
  let out = '', cx = 0, cy = 0, sx = 0, sy = 0, last = '';
  for (const [, c, args] of d.matchAll(/([MLQCZ])([^MLQCZ]*)/g)) {
    if (c === 'Z') { out += 'z'; cx = sx; cy = sy; last = 'z'; continue; }
    const v = (args.match(/-?\d*\.?\d+/g) || []).map(Number).map(rd);
    const per = c === 'C' ? 6 : c === 'Q' ? 4 : 2;
    for (let i = 0; i < v.length; i += per) {
      const rel = v.slice(i, i + per).map((n, j) => n - (j % 2 ? cy : cx));
      const cmd = c.toLowerCase(), body = rel.map(num).join(' ').replace(/ -/g, '-');
      out += (cmd === last && cmd !== 'm' ? (body.startsWith('-') ? '' : ' ') : cmd) + body;
      last = cmd === 'm' ? 'l' : cmd;
      cx = v[i + per - 2]; cy = v[i + per - 1];
      if (c === 'M') { sx = cx; sy = cy; }
    }
  }
  return out;
}
const glyph = (ch: string, wght: number) => font(wght).glyphForCodePoint(ch.codePointAt(0));

/** A line of text laid out with the font's kerning plus tracking (font units), scaled so the cap height is 100. */
function line(text: string, wght: number, tracking: number) {
  const f = font(wght), run = f.layout(text), s = 100 / f.capHeight;
  let x = 0, d = '';
  run.glyphs.forEach((g: any, i: number) => {
    const pos = run.positions[i];
    if (g.path.commands.length) d += toD(contours(g), ([gx, gy]) => [(x + pos.xOffset + gx) * s, -gy * s]);
    x += pos.xAdvance + (i < run.glyphs.length - 1 ? tracking : 0);
  });
  return { d, w: +r1(x * s) };
}

// ---------- monogram (A cap height 600, A baseline y = 640) ----------
const kx = 0.88, sA = 0.95, baseA = 640, xA = 300, sT = sA * 0.76, baseT = baseA + 78, xT = xA + 300, gap = 7, barThick = 26;
const A = ([x, y]: Pt): Pt => [xA + kx * sA * x, baseA - sA * y];
const T = ([x, y]: Pt): Pt => [xT + sT * x, baseT - sT * y];
const yTop = baseT - sT * 622, yBot = yTop + barThick, toAy = (ys: number) => (baseA - ys) / sA;
// Cormorant Bold A: inner edge of the thick leg runs (506,94)-(303,495), outer edge (361,629)-(611,137)
const xri = (y: number) => 506 - (y - 94) * 203 / 401, xro = (y: number) => 361 + (629 - y) * 250 / 492;
const inX = (ys: number) => A([xri(toAy(ys)), 0])[0], outX = (ys: number) => A([xro(toAy(ys)), 0])[0];
const a = contours(glyph('A', 700))[1]; // contour 0 is the crossbar: the ribbon replaces it
const yT = toAy(yTop - gap);
const A1: Seg[] = [{ cmd: 'M', pts: [[xri(yT), yT]] }, { cmd: 'L', pts: [[303, 495]] }, { cmd: 'L', pts: [[352, 581]] }, { cmd: 'L', pts: [[153, 142]] }, ...a.slice(14, 30), { cmd: 'L', pts: [[xro(yT), yT]] }];
const t = contours(glyph('T', 700))[0];
const st = (x: number, y: number) => T([x, y]);
const X0 = inX((yTop + yBot) / 2) - gap - 14, tx = X0 - 66, ty = yBot + 100;
let dT = `M${P(...st(268, 544))}Q${P(...st(268, 566))} ${P(...st(265, 579))}Q${P(...st(261, 591))} ${P(st(268, 544)[0] - 4, yBot)}`;
dT += `L${P(X0, yBot)}C${P(X0 - 20, yBot)} ${P(tx + 22, ty - 52)} ${P(tx, ty)}C${P(tx + 2, ty - 70)} ${P(X0 - 46, yTop)} ${P(X0 - 6, yTop)}`;
dT += `L${P(...st(323, 622))}` + t.slice(15, 47).map(s => s.cmd + s.pts.map(q => P(...T(q))).join(' ')).join('') + `L${P(...st(268, 544))}Z`;

// silk ribbon: a centre line, a width that passes through zero where the ribbon twists (back face, front face, back face)
const bez = (p0: Pt, c1: Pt, c2: Pt, p1: Pt, u: number): Pt => { const v = 1 - u; return [v * v * v * p0[0] + 3 * v * v * u * c1[0] + 3 * v * u * u * c2[0] + u * u * u * p1[0], v * v * v * p0[1] + 3 * v * v * u * c1[1] + 3 * v * u * u * c2[1] + u * u * u * p1[1]]; };
const dbez = (p0: Pt, c1: Pt, c2: Pt, p1: Pt, u: number): Pt => { const v = 1 - u; return [3 * v * v * (c1[0] - p0[0]) + 6 * v * u * (c2[0] - c1[0]) + 3 * u * u * (p1[0] - c2[0]), 3 * v * v * (c1[1] - p0[1]) + 6 * v * u * (c2[1] - c1[1]) + 3 * u * u * (p1[1] - c2[1])]; };
const SEGS: [Pt, Pt, Pt, Pt][] = [
  [[118, 668], [72, 606], [104, 520], [232, 488]],
  [[232, 488], [372, 444], [530, 452], [655, 522]],
  [[655, 522], [745, 572], [862, 612], [962, 560]],
  [[962, 560], [1022, 527], [1062, 474], [1090, 420]],
];
const S: { p: Pt; n: Pt; s: number }[] = [];
SEGS.forEach((sg, i) => { for (let k = i ? 1 : 0; k <= 90; k++) { const p = bez(...sg, k / 90), d = dbez(...sg, k / 90), L = Math.hypot(d[0], d[1]) || 1; S.push({ p, n: [-d[1] / L, d[0] / L], s: 0 }); } });
let acc = 0; const lens = S.map((q, i) => (acc += i ? Math.hypot(q.p[0] - S[i - 1].p[0], q.p[1] - S[i - 1].p[1]) : 0)); S.forEach((q, i) => { q.s = lens[i] / acc; });
const smooth = (pts: Pt[]) => { let d = ''; for (let i = 0; i < pts.length - 1; i++) { const p0 = pts[Math.max(0, i - 1)], p1 = pts[i], p2 = pts[i + 1], p3 = pts[Math.min(pts.length - 1, i + 2)]; d += `C${P(p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6)} ${P(p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6)} ${P(...p2)}`; } return d; };
// about every 5th sample from s0 to s1, both ends included: at a twist the two faces meet in a point, with no gap
const band = (w: (s: number) => number, s0: number, s1: number) => {
  const i0 = S.findIndex(q => q.s >= s0 - 1e-9), i1 = S.findLastIndex(q => q.s <= s1 + 1e-9), m = Math.max(2, Math.round((i1 - i0) / 5));
  const sel = Array.from({ length: m + 1 }, (_, k) => S[Math.round(i0 + (i1 - i0) * k / m)]);
  const L = sel.map(q => [q.p[0] + q.n[0] * w(q.s) / 2, q.p[1] + q.n[1] * w(q.s) / 2] as Pt), R = sel.map(q => [q.p[0] - q.n[0] * w(q.s) / 2, q.p[1] - q.n[1] * w(q.s) / 2] as Pt).reverse();
  return `M${P(...L[0])}${smooth(L)}L${P(...R[0])}${smooth(R)}Z`;
};
// the twists sit exactly on a sample, so both faces end at the same point
const snap = (t: number) => S.reduce((b, q) => (Math.abs(q.s - t) < Math.abs(b - t) ? q.s : b), 0);
const t1 = snap(0.15), t2 = snap(0.86);
const back1 = band(s => 54 * Math.cos(Math.PI / 2 * s / t1), 0, t1);
const front = band(s => { const u = (s - t1) / (t2 - t1); return 120 * Math.sin(Math.PI * u) ** 0.75 * (1 - 0.45 * u); }, t1, t2);
const back2 = band(s => { const u = (s - t2) / (1 - t2); return 26 * Math.sin(Math.PI * u) ** 0.7 * (1 - u * 0.5); }, t2, 1);
// the thick leg below the T bar ends where the ribbon's centre line crosses it, so the ribbon hides the cut
const cross = (f: (y: number) => number) => { for (let i = 1; i < S.length; i++) { const p = S[i - 1].p, q = S[i].p; if ((p[0] - f(p[1])) * (q[0] - f(q[1])) <= 0) return (p[1] + q[1]) / 2; } throw new Error('ribbon misses the leg'); };
const legTop = yBot + gap, cutIn = cross(inX), cutOut = cross(outX);
const A2 = `M${P(inX(legTop), legTop)}L${P(outX(legTop), legTop)}L${P(outX(cutOut), cutOut)}L${P(inX(cutIn), cutIn)}Z`;
// needle (point bottom left, eye top right) and the thread looping out of the eye
const nA: Pt = [1092, 420], nB: Pt = [1190, 84];
const nl = Math.hypot(nB[0] - nA[0], nB[1] - nA[1]), ux = (nB[0] - nA[0]) / nl, uy = (nB[1] - nA[1]) / nl;
const at = (k: number, off: number): Pt => [nA[0] + ux * nl * k - uy * off, nA[1] + uy * nl * k + ux * off];
const needle = `M${P(...at(0, 0))}C${P(...at(0.35, 3.4))} ${P(...at(0.8, 6.2))} ${P(...at(0.97, 5.8))}C${P(...at(1.012, 4))} ${P(...at(1.012, -4))} ${P(...at(0.97, -5.8))}C${P(...at(0.8, -6.2))} ${P(...at(0.35, -3.4))} ${P(...at(0, 0))}Z`
  + `M${P(...at(0.865, 0))}C${P(...at(0.865, 2.3))} ${P(...at(0.955, 2.3))} ${P(...at(0.955, 0))}C${P(...at(0.955, -2.3))} ${P(...at(0.865, -2.3))} ${P(...at(0.865, 0))}Z`;
const E = at(0.91, 0);
const thread = `M${P(...E)}C${P(E[0] + 26, E[1] - 30)} ${P(E[0] + 74, E[1] - 6)} ${P(E[0] + 52, E[1] + 34)}C${P(E[0] + 34, E[1] + 66)} ${P(E[0] - 34, E[1] + 64)} ${P(E[0] - 40, E[1] + 34)}C${P(E[0] - 46, E[1] + 4)} ${P(E[0] - 2, E[1] - 4)} ${P(E[0] - 14, E[1] + 30)}C${P(E[0] - 40, E[1] + 92)} 940 150 840 176C800 186 770 200 744 218`;

// ---------- favicon letters: the same A (no crossbar) and a plain T, cap height 100 ----------
const fs = 100 / font(700).capHeight;
const markA = toD(contours(glyph('A', 700)).slice(1), ([x, y]) => [x * fs * 0.9, -y * fs]);
const markT = toD(contours(glyph('T', 700)), ([x, y]) => [x * fs, -y * fs]);

const box = (d: string, pad = 2) => { const n = (d.match(/-?\d+(\.\d+)?/g) || []).map(Number), xs = n.filter((_, i) => i % 2 === 0), ys = n.filter((_, i) => i % 2 === 1); const x0 = Math.min(...xs) - pad, y0 = Math.min(...ys) - pad; return [+r1(x0), +r1(y0), +r1(Math.max(...xs) + pad - x0), +r1(Math.max(...ys) + pad - y0)]; };
const word = line(BRAND.name.toUpperCase(), 600, 120), tagline = line(BRAND.tagline.fr, 500, 10);
const mono = { a1: toD([A1], A), a2: A2, t: dT, back1, front, back2, needle, thread };
const head = `// Generated by scripts/brand-art.ts: do not edit by hand. Letter shapes from Cormorant (SIL Open Font License 1.1,\n// Christian Thalmann), converted to paths so no font is needed; ribbon, needle and thread drawn for the brand.\n`;
const out = `${head}/** "${BRAND.name.toUpperCase()}", SemiBold, cap height 100, baseline y = 0 */
export const WORD = { d: '${compact(word.d, 0)}', w: ${word.w}, box: ${JSON.stringify(box(word.d, 1))} };
/** The AT monogram. Paint order: back1, a2, t, front, back2, a1 (the A's thin leg passes over the ribbon), thread, needle. */
export const MONO = { box: ${JSON.stringify(box(Object.values(mono).join(' '), 4))},
${Object.entries(mono).map(([k, v]) => `  ${k}: '${compact(v, k === 'a1' || k === 'a2' || k === 't' ? 0 : 1)}',`).join('\n')}
  // gradient lines (x1 y1 x2 y2) in the same units
  gFront: [200, 0, 1000, 0], gBack1: [80, 660, 240, 480], gBack2: [960, 570, 1095, 415], gNeedle: [1080, 420, 1190, 80],
};
/** Favicon letters: A without crossbar (90 % width) and T, cap height 100, baseline y = 0, each from x = 0 */
export const MARK = { a: '${compact(markA, 1)}', t: '${compact(markT, 1)}', aw: ${r1(glyph('A', 700).advanceWidth * fs * 0.9)}, tw: ${r1(glyph('T', 700).advanceWidth * fs)} };
`;
writeFileSync('src/core/logo-art.ts', out);
// the French tagline is only drawn in the logo files (vertical logo, social image), so it stays out of the site's scripts
writeFileSync('scripts/brand-tagline.ts', `${head}/** « ${BRAND.tagline.fr} », Medium, cap height 100, baseline y = 0 */\nexport const TAGLINE_FR = { d: '${compact(tagline.d, 0)}', w: ${tagline.w}, box: ${JSON.stringify(box(tagline.d, 1))} };\n`);
console.log(`src/core/logo-art.ts: ${(out.length / 1024).toFixed(1)} KB, monogram box ${JSON.stringify(box(Object.values(mono).join(' '), 4))}, wordmark ${word.w}`);
