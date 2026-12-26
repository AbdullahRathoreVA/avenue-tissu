// The brand's marks drawn from the logo's own SVG (src/core/logo.ts) into the printed papers, as vectors: the papers
// follow any change to the logo or its colours, with no image and no font file. A small reader for what a logo uses:
// <svg viewBox>, <g> with transform (matrix, translate, scale, rotate), fill, stroke, stroke-width, opacity and
// fill-rule (also in a style attribute), <path>, <circle>, <ellipse>, <rect>, <line>, <polyline>, <polygon>, and <text>
// (set in Times, or Helvetica for a sans-serif family: a logo's own font is not a PDF font). Linear and radial
// gradients become their average colour (papers need no shading). Anything else is skipped, never an error.
// The mark is fitted by what it draws, not by its viewBox, so a logo with a wide margin still fills its place.
import { parsePath, textWidth, type Pdf, type Matrix, type RGB, type Segment, type Font } from './pdf.ts';

type Style = { fill: string; stroke: string; sw: number; op: number; fop: number; sop: number; rule: string; cap: string; join: string; fs: number; ff: string; fw: string; anchor: string };
type Item = { kind: 'path'; seg: Segment[]; m: Matrix; st: Style } | { kind: 'text'; text: string; x: number; y: number; m: Matrix; st: Style; len?: number };
type Parsed = { items: Item[]; grads: Map<string, RGB>; box: [number, number, number, number] | null };

const ID: Matrix = [1, 0, 0, 1, 0, 0];
/** a × b: b first, then a. */
export const mul = (a: Matrix, b: Matrix): Matrix => [a[0] * b[0] + a[2] * b[1], a[1] * b[0] + a[3] * b[1], a[0] * b[2] + a[2] * b[3], a[1] * b[2] + a[3] * b[3], a[0] * b[4] + a[2] * b[5] + a[4], a[1] * b[4] + a[3] * b[5] + a[5]];
const apply = (m: Matrix, x: number, y: number): [number, number] => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
const scaleOf = (m: Matrix) => Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2]));
const nums = (s: string) => (s.match(/[-+]?(?:\d*\.\d+|\d+\.?)(?:[eE][-+]?\d+)?/g) || []).map(Number);
/** An SVG transform list as one matrix. */
export function transform(s: string | undefined): Matrix {
  let m = ID;
  for (const [, f, a] of (s || '').matchAll(/(matrix|translate|scale|rotate|skewX|skewY)\s*\(([^)]*)\)/g)) {
    const v = nums(a);
    let t: Matrix = ID;
    if (f === 'matrix' && v.length === 6) t = v as Matrix;
    else if (f === 'translate') t = [1, 0, 0, 1, v[0] || 0, v[1] || 0];
    else if (f === 'scale') t = [v[0] ?? 1, 0, 0, v[1] ?? v[0] ?? 1, 0, 0];
    else if (f === 'rotate') {
      const r = ((v[0] || 0) * Math.PI) / 180, c = Math.cos(r), s2 = Math.sin(r), cx = v[1] || 0, cy = v[2] || 0;
      t = mul(mul([1, 0, 0, 1, cx, cy], [c, s2, -s2, c, 0, 0]), [1, 0, 0, 1, -cx, -cy]);
    } else if (f === 'skewX') t = [1, 0, Math.tan(((v[0] || 0) * Math.PI) / 180), 1, 0, 0];
    else if (f === 'skewY') t = [1, Math.tan(((v[0] || 0) * Math.PI) / 180), 0, 1, 0, 0];
    m = mul(m, t);
  }
  return m;
}
const NAMED: Record<string, RGB> = { black: [0, 0, 0], white: [1, 1, 1], red: [1, 0, 0], green: [0, 0.5, 0], blue: [0, 0, 1], gray: [0.5, 0.5, 0.5], grey: [0.5, 0.5, 0.5] };
/** '#rgb', '#rrggbb', 'rgb(…)' or a few names; null for none or an unknown paint. */
export function color(s: string | undefined, grads?: Map<string, RGB>): RGB | null {
  const v = (s || '').trim().toLowerCase();
  if (!v || v === 'none' || v === 'transparent') return null;
  const url = /^url\(\s*#([^)\s]+)\s*\)/.exec(v);
  if (url) return grads?.get(url[1]) || null;
  let h = /^#([0-9a-f]{3}|[0-9a-f]{6})$/.exec(v)?.[1];
  if (h) { if (h.length === 3) h = [...h].map(c => c + c).join(''); return [0, 2, 4].map(i => parseInt(h!.slice(i, i + 2), 16) / 255) as RGB; }
  const r = /^rgb\(([^)]*)\)$/.exec(v);
  if (r) { const x = nums(r[1]); if (x.length >= 3) return x.slice(0, 3).map(c => Math.max(0, Math.min(255, c)) / 255) as RGB; }
  return NAMED[v] || (v === 'currentcolor' ? [0, 0, 0] : null);
}
const attrs = (s: string) => {
  const o: Record<string, string> = {};
  for (const [, k, , a, b] of s.matchAll(/([^\s=/]+)\s*=\s*("([^"]*)"|'([^']*)')/g)) o[k] = a ?? b ?? '';
  // style="fill:…;stroke:…" wins over the attributes
  for (const part of (o.style || '').split(';')) { const i = part.indexOf(':'); if (i > 0) o[part.slice(0, i).trim()] = part.slice(i + 1).trim(); }
  return o;
};
/** The average colour of a gradient's stops, weighted by how much of the gradient each band covers. */
function average(stops: { o: number; c: RGB }[]): RGB | null {
  if (!stops.length) return null;
  stops.sort((a, b) => a.o - b.o);
  const sum: RGB = [0, 0, 0], add = (c: RGB, w: number) => { for (let i = 0; i < 3; i++) sum[i] += c[i] * w; };
  add(stops[0].c, stops[0].o);
  for (let i = 0; i + 1 < stops.length; i++) { const w = stops[i + 1].o - stops[i].o; add(stops[i].c, w / 2); add(stops[i + 1].c, w / 2); }
  add(stops[stops.length - 1].c, 1 - stops[stops.length - 1].o);
  return sum;
}
/** The points where a cubic curve turns back in x or in y (its extremes between its two ends). */
function cubicExtremes(p0: [number, number], p1: [number, number], p2: [number, number], p3: [number, number]): [number, number][] {
  const out: [number, number][] = [], at = (t: number): [number, number] => {
    const u = 1 - t;
    return [0, 1].map(i => u * u * u * p0[i] + 3 * u * u * t * p1[i] + 3 * u * t * t * p2[i] + t * t * t * p3[i]) as [number, number];
  };
  for (const i of [0, 1]) {
    const d0 = p1[i] - p0[i], d1 = p2[i] - p1[i], d2 = p3[i] - p2[i], A = d0 - 2 * d1 + d2, B = 2 * (d1 - d0), C = d0;
    const roots = Math.abs(A) < 1e-12 ? (Math.abs(B) < 1e-12 ? [] : [-C / B]) : (() => { const D = B * B - 4 * A * C; return D < 0 ? [] : [(-B + Math.sqrt(D)) / (2 * A), (-B - Math.sqrt(D)) / (2 * A)]; })();
    for (const t of roots) if (t > 0 && t < 1) out.push(at(t));
  }
  return out;
}
const ellipse = (cx: number, cy: number, rx: number, ry: number): Segment[] => {
  const k = 0.5523;
  return [{ op: 'M', pts: [cx + rx, cy] }, { op: 'C', pts: [cx + rx, cy + k * ry, cx + k * rx, cy + ry, cx, cy + ry] }, { op: 'C', pts: [cx - k * rx, cy + ry, cx - rx, cy + k * ry, cx - rx, cy] },
    { op: 'C', pts: [cx - rx, cy - k * ry, cx - k * rx, cy - ry, cx, cy - ry] }, { op: 'C', pts: [cx + k * rx, cy - ry, cx + rx, cy - k * ry, cx + rx, cy] }, { op: 'Z', pts: [] }];
};
const DEFAULT: Style = { fill: '#000', stroke: 'none', sw: 1, op: 1, fop: 1, sop: 1, rule: 'nonzero', cap: 'butt', join: 'miter', fs: 16, ff: 'sans-serif', fw: '400', anchor: 'start' };
function styled(parent: Style, a: Record<string, string>): Style {
  const n = (k: string, d: number) => { const v = Number.parseFloat(a[k]); return Number.isFinite(v) ? v : d; };
  return {
    fill: a.fill ?? parent.fill, stroke: a.stroke ?? parent.stroke, sw: n('stroke-width', parent.sw),
    // group opacity is applied to each shape inside it (exact for the shapes of a logo, which do not overlap in a group)
    op: parent.op * Math.max(0, Math.min(1, n('opacity', 1))), fop: Math.max(0, Math.min(1, n('fill-opacity', parent.fop))), sop: Math.max(0, Math.min(1, n('stroke-opacity', parent.sop))),
    rule: a['fill-rule'] ?? parent.rule, cap: a['stroke-linecap'] ?? parent.cap, join: a['stroke-linejoin'] ?? parent.join,
    fs: n('font-size', parent.fs), ff: a['font-family'] ?? parent.ff, fw: a['font-weight'] ?? parent.fw, anchor: a['text-anchor'] ?? parent.anchor,
  };
}
const fontOf = (st: Style): Font => (/bold|[6-9]00/.test(st.fw) ? 'B' : /serif/i.test(st.ff) && !/sans/i.test(st.ff) ? 'T' : /georgia|times|garamond|didot|bodoni|playfair/i.test(st.ff) ? 'T' : 'R');

const parsed = new Map<string, Parsed>();
/** The shapes and texts of an SVG, with their transforms and styles, and the box of what they draw. */
export function readSvg(svg: string): Parsed {
  const hit = parsed.get(svg);
  if (hit) return hit;
  const grads = new Map<string, RGB>();
  for (const [, at, body] of svg.matchAll(/<(?:linear|radial)Gradient\b([^>]*?)(?:\/>|>([\s\S]*?)<\/(?:linear|radial)Gradient>)/g)) {
    const id = attrs(at).id, stops: { o: number; c: RGB }[] = [];
    for (const [, sa] of (body || '').matchAll(/<stop\b([^>]*)>/g)) {
      const a = attrs(sa), c = color(a['stop-color'] || '#000'), off = a.offset || '0';
      if (c) stops.push({ o: Math.max(0, Math.min(1, off.endsWith('%') ? Number.parseFloat(off) / 100 : Number.parseFloat(off) || 0)), c });
    }
    const avg = average(stops);
    if (id && avg) grads.set(id, avg);
  }
  const clean = svg.replace(/<!--[\s\S]*?-->/g, '').replace(/<(defs|title|desc|style|metadata|clipPath|mask|symbol)\b[\s\S]*?<\/\1>/g, '');
  const items: Item[] = [], stack: { m: Matrix; st: Style }[] = [{ m: ID, st: DEFAULT }];
  let text: { a: Record<string, string>; m: Matrix; st: Style; s: string } | null = null;
  for (const [, close, tag, at, self, chars] of clean.matchAll(/<(\/?)([A-Za-z][\w:.-]*)([^>]*?)(\/?)>|([^<]+)/g)) {
    const top = stack[stack.length - 1];
    if (chars !== undefined) { if (text) text.s += chars; continue; }
    const name = tag.toLowerCase();
    if (close) {
      if (name === 'text' && text) {
        const s = text.s.replace(/\s+/g, ' ').trim().replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'");
        const len = Number.parseFloat(text.a.textLength);
        if (s) items.push({ kind: 'text', text: s, x: Number.parseFloat(text.a.x) || 0, y: Number.parseFloat(text.a.y) || 0, m: text.m, st: text.st, ...(Number.isFinite(len) && len > 0 ? { len } : {}) });
        text = null;
      }
      if ((name === 'g' || name === 'svg' || name === 'a') && stack.length > 1) stack.pop();
      continue;
    }
    if (name === 'tspan') continue;
    const a = attrs(at), m = mul(top.m, transform(a.transform)), st = styled(top.st, a);
    if (name === 'g' || name === 'svg' || name === 'a') { if (!self) stack.push({ m, st }); continue; }
    if (name === 'text') { if (!self) text = { a, m, st, s: '' }; continue; }
    const f = (k: string) => Number.parseFloat(a[k]) || 0;
    let seg: Segment[] | null = null;
    try {
      if (name === 'path' && a.d) seg = parsePath(a.d);
      else if (name === 'circle') seg = ellipse(f('cx'), f('cy'), f('r'), f('r'));
      else if (name === 'ellipse') seg = ellipse(f('cx'), f('cy'), f('rx'), f('ry'));
      else if (name === 'rect' && f('width') > 0 && f('height') > 0) {
        const x = f('x'), y = f('y'), w = f('width'), h = f('height'), r = Math.min(f('rx') || f('ry'), w / 2, h / 2);
        seg = r > 0 ? parsePath(`M${x + r} ${y}H${x + w - r}Q${x + w} ${y} ${x + w} ${y + r}V${y + h - r}Q${x + w} ${y + h} ${x + w - r} ${y + h}H${x + r}Q${x} ${y + h} ${x} ${y + h - r}V${y + r}Q${x} ${y} ${x + r} ${y}Z`) : parsePath(`M${x} ${y}H${x + w}V${y + h}H${x}Z`);
      } else if (name === 'line') seg = [{ op: 'M', pts: [f('x1'), f('y1')] }, { op: 'L', pts: [f('x2'), f('y2')] }];
      else if ((name === 'polyline' || name === 'polygon') && a.points) {
        const v = nums(a.points);
        seg = [];
        for (let i = 0; i + 1 < v.length; i += 2) seg.push({ op: i ? 'L' : 'M', pts: [v[i], v[i + 1]] });
        if (name === 'polygon') seg.push({ op: 'Z', pts: [] });
      }
    } catch { seg = null; /* a shape this reader cannot draw is left out */ }
    if (seg && seg.length) items.push({ kind: 'path', seg, m, st });
  }
  // the box of what is drawn: every shape to the extremes of its curves, half the line width around a stroked shape,
  // and each text from its baseline
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  const put = (x: number, y: number, r = 0) => { x0 = Math.min(x0, x - r); y0 = Math.min(y0, y - r); x1 = Math.max(x1, x + r); y1 = Math.max(y1, y + r); };
  for (const it of items) {
    if (it.kind === 'path') {
      const painted = !!color(it.st.fill, grads), stroked = !!color(it.st.stroke, grads);
      if (!painted && !stroked) continue;
      const r = stroked ? (it.st.sw * scaleOf(it.m)) / 2 : 0;
      let cx = 0, cy = 0, sx = 0, sy = 0;
      for (const g of it.seg) {
        if (g.op === 'Z') { cx = sx; cy = sy; continue; }
        const end = g.op === 'C' ? 4 : 0, P3 = apply(it.m, g.pts[end], g.pts[end + 1]);
        if (g.op === 'C') for (const [x, y] of cubicExtremes(apply(it.m, cx, cy), apply(it.m, g.pts[0], g.pts[1]), apply(it.m, g.pts[2], g.pts[3]), P3)) put(x, y, r);
        put(P3[0], P3[1], r);
        cx = g.pts[end]; cy = g.pts[end + 1];
        if (g.op === 'M') { sx = cx; sy = cy; }
      }
    } else {
      const w = it.len ?? textWidth(it.text, it.st.fs, fontOf(it.st)), left = it.st.anchor === 'middle' ? it.x - w / 2 : it.st.anchor === 'end' ? it.x - w : it.x;
      for (const [x, y] of [[left, it.y - it.st.fs * 0.72], [left + w, it.y - it.st.fs * 0.72], [left, it.y + it.st.fs * 0.2], [left + w, it.y + it.st.fs * 0.2]]) put(...apply(it.m, x, y));
    }
  }
  const out: Parsed = { items, grads, box: Number.isFinite(x0) ? [x0, y0, x1 - x0, y1 - y0] : null };
  if (parsed.size > 24) parsed.clear();
  parsed.set(svg, out);
  return out;
}

export interface SvgOpts { mono?: RGB; align?: 'left' | 'center' | 'right'; valign?: 'top' | 'middle' | 'bottom' }
/** Draw an SVG fitted into the box (x, y, w, h) in mm, keeping its proportions; `mono` paints everything in one ink
 * (a black-only thermal printer), opacity kept. Returns the size drawn, or null when the SVG draws nothing. */
export function drawSvg(p: Pdf, svg: string, x: number, y: number, w: number, h: number, o: SvgOpts = {}): { w: number; h: number } | null {
  const s = readSvg(svg);
  if (!s.box || s.box[2] <= 0 || s.box[3] <= 0) return null;
  const [bx, by, bw, bh] = s.box, k = Math.min(w / bw, h / bh), dw = bw * k, dh = bh * k;
  const ox = x + (o.align === 'left' ? 0 : o.align === 'right' ? w - dw : (w - dw) / 2), oy = y + (o.valign === 'top' ? 0 : o.valign === 'bottom' ? h - dh : (h - dh) / 2);
  const F: Matrix = [k, 0, 0, k, ox - bx * k, oy - by * k];
  const ink = (v: string) => { const c = color(v, s.grads); return c && o.mono ? o.mono : c; };
  for (const it of s.items) {
    const m = mul(F, it.m), fill = ink(it.st.fill), stroke = ink(it.st.stroke);
    if (it.kind === 'path') {
      if (!fill && !stroke) continue;
      const cap = ({ round: 1, square: 2 } as Record<string, 1 | 2>)[it.st.cap], join = ({ round: 1, bevel: 2 } as Record<string, 1 | 2>)[it.st.join];
      p.pathM(it.seg, m, { ...(fill ? { fill } : {}), ...(stroke ? { stroke, width: it.st.sw * scaleOf(m) } : {}), ...(cap ? { cap } : {}), ...(join ? { join } : {}),
        alpha: it.st.op * (fill ? it.st.fop : it.st.sop), evenOdd: it.st.rule === 'evenodd' });
    } else if (fill) {
      const font = fontOf(it.st), size = (it.st.fs * scaleOf(m) * 72) / 25.4, [tx, ty] = apply(m, it.x, it.y);
      p.text(it.text, tx, ty, { font, size, color: fill, align: it.st.anchor === 'middle' ? 'center' : it.st.anchor === 'end' ? 'right' : 'left', ...(it.len ? { fitWidth: it.len * scaleOf(m) } : {}),
        // a display serif in Times is lighter than the logo's own face: a fine outline in its colour evens that out
        ...(font === 'T' ? { weight: size * 0.022 } : {}) });
    }
  }
  return { w: dw, h: dh };
}
