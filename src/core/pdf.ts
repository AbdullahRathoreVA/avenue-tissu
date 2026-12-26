// A small PDF writer with no dependency, for parcel labels, bills and preparation tickets.
// - Standard fonts Helvetica, Helvetica-Bold and Times-Roman (the brand's serif wordmark) in WinAnsi encoding: French
//   accents, «», €, œ print; Arabic script and other alphabets do not (they are reduced to plain letters, or « ? »
//   when nothing close exists). Letter spacing and an exact width (horizontal scale) for display text.
// - Lines, rectangles, rounded rectangles, circles, polylines, SVG path data (the logo), dashes, colours, and Code 128
//   barcodes (code set B, or C for an even run of digits) with the modulo-103 check symbol, drawn as exact bars so any
//   USB scanner reads them.
// - The layout is in millimetres from the top-left corner; text sizes are in points. The file is plain ASCII.
// Generating a label takes a fraction of a millisecond, well inside the 10 ms of CPU a free Worker gets per request.

export type Font = 'R' | 'B' | 'T';
export type RGB = [number, number, number];

// ---------- text metrics (Adobe Core 14 AFM widths, 1/1000 em) for WinAnsi codes 32..255 ----------
const W_R = '278,278,355,556,556,889,667,191,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,278,278,584,584,584,556,1015,667,667,722,722,667,611,778,722,278,500,667,556,833,722,778,667,778,722,667,611,722,667,944,667,667,611,278,278,278,469,556,333,556,556,500,556,556,278,556,556,222,222,500,222,833,556,556,556,556,333,500,278,556,500,722,500,500,500,334,260,334,584,350,556,350,222,556,333,1000,556,556,333,1000,667,333,1000,350,611,350,350,222,222,333,333,350,556,1000,333,1000,500,333,944,350,500,667,278,333,556,556,556,556,260,556,333,737,370,556,584,333,737,333,400,584,333,333,333,556,537,278,333,333,365,556,834,834,834,611,667,667,667,667,667,667,1000,722,667,667,667,667,278,278,278,278,722,722,778,778,778,778,778,584,778,722,722,722,722,667,667,611,556,556,556,556,556,556,889,500,556,556,556,556,278,278,278,278,556,556,556,556,556,556,556,584,611,556,556,556,556,500,556,500'.split(',').map(Number);
const W_B = '278,333,474,556,556,889,722,238,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,333,333,584,584,584,611,975,722,722,722,722,667,611,778,722,278,556,722,611,833,722,778,667,778,722,667,611,722,667,944,667,667,611,333,278,333,584,556,333,556,611,556,611,556,333,611,611,278,278,556,278,889,611,611,611,611,389,556,333,611,556,778,556,556,500,389,280,389,584,350,556,350,278,556,500,1000,556,556,333,1000,667,333,1000,350,611,350,350,278,278,500,500,350,556,1000,333,1000,556,333,944,350,500,667,278,333,556,556,556,556,280,556,333,737,370,556,584,333,737,333,400,584,333,333,333,611,556,278,333,333,365,556,834,834,834,611,722,722,722,722,722,722,1000,722,667,667,667,667,278,278,278,278,722,722,778,778,778,778,778,584,778,722,722,722,722,667,667,611,556,556,556,556,556,556,889,556,556,556,556,556,278,278,278,278,611,611,611,611,611,611,611,584,611,611,611,611,611,556,611,556'.split(',').map(Number);
// Times-Roman, for the brand's serif wordmark (same WinAnsi codes 32..255)
const W_T = ('250,333,408,500,500,833,778,180,333,333,500,564,250,333,250,278,500,500,500,500,500,500,500,500,500,500,278,278,564,564,564,444,921,' +
  '722,667,667,722,611,556,722,722,333,389,722,611,889,722,722,556,722,667,556,611,722,722,944,722,722,611,333,278,333,469,500,333,' +
  '444,500,444,500,444,333,500,500,278,278,500,278,778,500,500,500,500,333,389,278,500,500,722,500,500,444,480,200,480,541,250,' +
  '500,250,333,500,444,1000,500,500,333,1000,556,333,889,250,611,250,250,333,333,444,444,350,500,1000,333,980,389,333,722,250,444,722,' +
  '250,333,500,500,500,500,200,500,333,760,276,500,564,333,760,333,400,564,300,300,333,500,453,250,333,300,310,500,750,750,750,444,' +
  '722,722,722,722,722,722,889,667,611,611,611,611,333,333,333,333,722,722,722,722,722,722,722,564,722,722,722,722,722,722,556,500,' +
  '444,444,444,444,444,444,667,444,444,444,444,444,278,278,278,278,500,500,500,500,500,500,500,564,500,500,500,500,500,500,500,500').split(',').map(Number);
const FONT_NAME: Record<Font, string> = { R: 'F1', B: 'F2', T: 'F3' };
// Unicode characters that WinAnsi places in 128..159
const CP1252: Record<number, number> = { 0x20ac: 128, 0x201a: 130, 0x0192: 131, 0x201e: 132, 0x2026: 133, 0x2020: 134, 0x2021: 135, 0x02c6: 136, 0x2030: 137, 0x0160: 138, 0x2039: 139, 0x0152: 140, 0x017d: 142,
  0x2018: 145, 0x2019: 146, 0x201c: 147, 0x201d: 148, 0x2022: 149, 0x2013: 150, 0x2014: 151, 0x02dc: 152, 0x2122: 153, 0x0161: 154, 0x203a: 155, 0x0153: 156, 0x017e: 158, 0x0178: 159,
  0x202f: 160, 0x2009: 160, 0x2007: 160, 0x2011: 45, 0x2010: 45, 0x2212: 45, 0x2192: 62 };
// letters that do not decompose into a plain letter and an accent
const PLAIN: Record<number, number> = { 0x141: 76, 0x142: 108, 0x110: 68, 0x111: 100, 0x131: 105, 0x18f: 69, 0x259: 101, 0x1e9e: 83 };
const isMark = (c: number) => c >= 0x300 && c <= 0x36f;
/** The plain letter under an accented one (ő → o, ş → s), or « ? » when there is none. */
function plain(c: number): number {
  if (PLAIN[c] !== undefined) return PLAIN[c];
  if (c > 0xffff) return 63;
  const d = String.fromCharCode(c).normalize('NFD'), b = d.charCodeAt(0);
  for (let k = 1; k < d.length; k++) if (!isMark(d.charCodeAt(k))) return 63;
  return (b >= 32 && b <= 126) || (b >= 160 && b <= 255) ? b : 63;
}
/** WinAnsi byte for each character of a text (narrow spaces become no-break spaces; other letters lose their accents,
 * then fall back to « ? »). */
export function winAnsi(s: string): number[] {
  const str = String(s ?? ''), out: number[] = [];
  for (let i = 0; i < str.length; i++) {
    let c = str.charCodeAt(i);
    if (c >= 32 && c <= 126) { out.push(c); continue; }
    if (c >= 0xd800 && c <= 0xdbff && i + 1 < str.length) { c = str.codePointAt(i)!; i++; }
    if (c >= 160 && c <= 255) { out.push(c); continue; }
    const m = CP1252[c];
    if (m !== undefined) { out.push(m); continue; }
    if (c === 9 || c === 10 || c === 13) { out.push(32); continue; }
    if (c < 32 || c === 127 || isMark(c) || (c >= 0x200b && c <= 0x200f) || c === 0xfeff) continue;
    out.push(plain(c));
  }
  return out;
}
const widthOf = (codes: number[], font: Font) => { const w = font === 'B' ? W_B : font === 'T' ? W_T : W_R; let t = 0; for (let i = 0; i < codes.length; i++) t += w[codes[i] - 32] ?? 556; return t; };
/** Width of a text in points. */
export const textWidth = (s: string, size: number, font: Font = 'R') => (widthOf(winAnsi(s), font) * size) / 1000;
/** Whether a text prints in the standard fonts without a « ? » standing for a character they cannot draw. */
export function printable(s: string): boolean {
  for (const ch of String(s ?? '')) if (ch !== '?' && winAnsi(ch)[0] === 63) return false;
  return true;
}

// ---------- Code 128 ----------
// bar/space widths of the 107 symbols (values 0..102, Start A 103, Start B 104, Start C 105, Stop 106)
export const CODE128 = ('212222,222122,222221,121223,121322,131222,122213,122312,132212,221213,221312,231212,112232,122132,122231,113222,123122,123221,223211,221132,' +
  '221231,213212,223112,312131,311222,321122,321221,312212,322112,322211,212123,212321,232121,111323,131123,131321,112313,132113,132311,211313,' +
  '231113,231311,112133,112331,132131,113123,113321,133121,313121,211331,231131,213113,213311,213131,311123,311321,331121,312113,312311,332111,' +
  '314111,221411,431111,111224,111422,121124,121421,141122,141221,112214,112412,122114,122411,142112,142211,241211,221114,413111,241112,134111,' +
  '111242,121142,121241,114212,124112,124211,411212,421112,421211,212141,214121,412121,111143,111341,131141,114113,114311,411113,411311,113141,' +
  '114131,311141,411131,211412,211214,211232,2331112').split(',');
const START_B = 104, START_C = 105, CODE_C = 99, CODE_B = 100, STOP = 106;
/** The symbol values of a Code 128 barcode: start, data, check (sum of start + position × value, modulo 103), stop.
 * Code set B for printable ASCII; code set C (pairs of digits) for runs of 4 or more digits at the start or end, and
 * 6 or more inside, which shortens the barcode. */
export function code128Values(data: string): number[] {
  const s = String(data);
  if (!s || /[^\x20-\x7e]/.test(s)) throw new Error('Code 128: printable ASCII only');
  const digitsAt = (i: number) => { let n = 0; while (i + n < s.length && s.charCodeAt(i + n) >= 48 && s.charCodeAt(i + n) <= 57) n++; return n; };
  const vals: number[] = [];
  let i = 0, set: 'B' | 'C';
  if (digitsAt(0) >= 4) { set = 'C'; vals.push(START_C); } else { set = 'B'; vals.push(START_B); }
  while (i < s.length) {
    if (set === 'C') {
      if (digitsAt(i) >= 2) { vals.push(Number(s.slice(i, i + 2))); i += 2; continue; }
      vals.push(CODE_B); set = 'B'; continue;
    }
    const run = digitsAt(i), atEnd = i + run === s.length;
    if (run >= (atEnd ? 4 : 6)) {
      // an odd run keeps its first digit in code set B
      if (run % 2) { vals.push(s.charCodeAt(i) - 32); i++; }
      vals.push(CODE_C); set = 'C'; continue;
    }
    vals.push(s.charCodeAt(i) - 32); i++;
  }
  let sum = vals[0];
  for (let k = 1; k < vals.length; k++) sum += k * vals[k];
  vals.push(sum % 103, STOP);
  return vals;
}
/** Bar and space widths in modules, starting with a bar (each symbol 11 modules, the stop 13). */
export const code128Modules = (data: string) => code128Values(data).flatMap(v => [...CODE128[v]].map(Number));
/** Read the symbol values back from bar/space widths (used by the tests and the label check). */
export function code128Decode(widths: number[]): string {
  const vals: number[] = [];
  for (let i = 0; i < widths.length;) {
    const n = vals.length && i + 7 === widths.length ? 7 : 6, key = widths.slice(i, i + n).join('');
    const v = CODE128.indexOf(key);
    if (v < 0) throw new Error(`unknown symbol ${key}`);
    vals.push(v); i += n;
  }
  if (vals.at(-1) !== STOP) throw new Error('no stop');
  const data = vals.slice(0, -2), check = vals.at(-2)!;
  let sum = data[0];
  for (let k = 1; k < data.length; k++) sum += k * data[k];
  if (sum % 103 !== check) throw new Error('bad check symbol');
  let set = data[0] === START_C ? 'C' : data[0] === START_B ? 'B' : 'A', out = '';
  for (const v of data.slice(1)) {
    if (v === CODE_C && set !== 'C') { set = 'C'; continue; }
    if (v === CODE_B && set !== 'B') { set = 'B'; continue; }
    out += set === 'C' ? String(v).padStart(2, '0') : String.fromCharCode(v + 32);
  }
  return out;
}

// ---------- the document ----------
const PT = 72 / 25.4;
const n = (x: number) => String(Math.round(x * 100) / 100);
const rgb = (c: RGB) => `${n(c[0])} ${n(c[1])} ${n(c[2])}`;
/** A PDF string of WinAnsi codes, ASCII only: ( ) \ escaped, codes above 126 in octal. */
function pdfStr(codes: number[]): string {
  let o = '(';
  for (let i = 0; i < codes.length; i++) { const c = codes[i]; o += c === 40 || c === 41 || c === 92 ? `\\${String.fromCharCode(c)}` : c > 126 ? `\\${c.toString(8)}` : String.fromCharCode(c); }
  return `${o})`;
}
const pdfString = (s: string) => pdfStr(winAnsi(s));
/** spacing: extra space after each letter, in points (letter-spaced capitals); fitWidth: stretch or squeeze the text
 * horizontally to exactly this width in mm (the wordmark); weight: an outline in points around each letter, to set a
 * standard font a little heavier (the wordmark in Times, close to the logo's Georgia). */
export interface TextOpts { size?: number; font?: Font; align?: 'left' | 'center' | 'right'; color?: RGB; maxWidth?: number; spacing?: number; fitWidth?: number; weight?: number }
/** Stroke and fill of a drawn shape. width is in mm; cap and join: 0 butt/miter, 1 round, 2 square/bevel; dash in mm;
 * alpha: opacity from 0 to 1 (a logo's see-through parts); evenOdd: the even-odd fill rule (a shape with a hole). */
export interface Paint { fill?: RGB; stroke?: RGB; width?: number; cap?: 0 | 1 | 2; join?: 0 | 1 | 2; dash?: [number, number]; alpha?: number; evenOdd?: boolean }
/** An affine transform [a, b, c, d, e, f]: (x, y) → (a·x + c·y + e, b·x + d·y + f), as in SVG. */
export type Matrix = [number, number, number, number, number, number];
export type Segment = { op: 'M' | 'L' | 'C' | 'Z'; pts: number[] };
/** SVG path data (M L H V C S Q Z, absolute or relative) as absolute segments: moves, lines, cubic curves, closes. */
export function parsePath(d: string): Segment[] {
  const tok = String(d).match(/[A-DF-Za-df-z]|[-+]?(?:\d*\.\d+|\d+\.?)(?:[eE][-+]?\d+)?/g) || [];
  const out: Segment[] = [];
  let i = 0, cmd = '', cx = 0, cy = 0, sx = 0, sy = 0, lx = 0, ly = 0;
  const num = () => { const v = Number(tok[i++]); if (!Number.isFinite(v)) throw new Error('path: number expected'); return v; };
  const isNum = () => i < tok.length && !/^[A-Za-z]$/.test(tok[i]);
  while (i < tok.length) {
    if (/^[A-Za-z]$/.test(tok[i])) cmd = tok[i++];
    else if (!cmd) throw new Error('path: command expected');
    const rel = cmd === cmd.toLowerCase(), C = cmd.toUpperCase(), ox = rel ? cx : 0, oy = rel ? cy : 0;
    if (C === 'Z') { out.push({ op: 'Z', pts: [] }); cx = sx; cy = sy; lx = cx; ly = cy; cmd = ''; continue; }
    if (C === 'M') { cx = ox + num(); cy = oy + num(); sx = cx; sy = cy; out.push({ op: 'M', pts: [cx, cy] }); cmd = rel ? 'l' : 'L'; }
    else if (C === 'L') { cx = ox + num(); cy = oy + num(); out.push({ op: 'L', pts: [cx, cy] }); }
    else if (C === 'H') { cx = ox + num(); out.push({ op: 'L', pts: [cx, cy] }); }
    else if (C === 'V') { cy = oy + num(); out.push({ op: 'L', pts: [cx, cy] }); }
    else if (C === 'C' || C === 'S') {
      let x1: number, y1: number;
      if (C === 'C') { x1 = ox + num(); y1 = oy + num(); } else { x1 = 2 * cx - lx; y1 = 2 * cy - ly; }
      const x2 = ox + num(), y2 = oy + num(); cx = ox + num(); cy = oy + num();
      out.push({ op: 'C', pts: [x1, y1, x2, y2, cx, cy] }); lx = x2; ly = y2;
      if (!isNum()) cmd = ''; continue;
    } else if (C === 'Q') {
      const qx = ox + num(), qy = oy + num(), ex = ox + num(), ey = oy + num();
      out.push({ op: 'C', pts: [cx + (2 / 3) * (qx - cx), cy + (2 / 3) * (qy - cy), ex + (2 / 3) * (qx - ex), ey + (2 / 3) * (qy - ey), ex, ey] });
      cx = ex; cy = ey; lx = cx; ly = cy; if (!isNum()) cmd = ''; continue;
    } else throw new Error(`path: unsupported command ${cmd}`);
    lx = cx; ly = cy;
    if (!isNum() && C !== 'M') cmd = '';
  }
  return out;
}

export class Pdf {
  private pages: { w: number; h: number; ops: string[] }[] = [];
  private cur = -1;
  private title: string;
  private producer: string;
  /** producer: who made the file (the shop's name), shown in the document's properties. */
  constructor(title = 'Document', producer = '') { this.title = title; this.producer = producer; }
  get pageCount() { return this.pages.length; }
  private get p() { const p = this.pages[this.cur]; if (!p) throw new Error('no page'); return p; }
  /** A new page, size in millimetres; drawing continues on it. */
  page(wMm: number, hMm: number) { this.pages.push({ w: wMm * PT, h: hMm * PT, ops: [] }); this.cur = this.pages.length - 1; return this; }
  private X = (mm: number) => n(mm * PT);
  private Y = (mm: number) => n(this.p.h - mm * PT);
  /** Text with its baseline at y (mm from the top). Shrinks to maxWidth when given, never below 60 %. */
  text(s: string, x: number, y: number, o: TextOpts = {}) {
    const font = o.font || 'R', codes = winAnsi(s), units = widthOf(codes, font), sp = o.spacing || 0;
    // natural width in mm: the glyphs plus the letter spacing between them (none after the last letter)
    const natural = (size: number) => ((units * size) / 1000 + sp * Math.max(0, codes.length - 1)) / PT;
    let size = o.size || 10, w = natural(size), scale = 100;
    if (o.maxWidth && w > o.maxWidth) { size = Math.max(size * 0.6, (size * o.maxWidth) / w); w = natural(size); }
    if (o.fitWidth && w > 0) { scale = (o.fitWidth / w) * 100; w = o.fitWidth; }
    const left = o.align === 'center' ? x - w / 2 : o.align === 'right' ? x - w : x;
    // letter spacing, horizontal scale and the outline belong to the graphics state: q … Q keeps them from leaking
    const extra = sp || scale !== 100 || o.weight, ink = o.color ? rgb(o.color) : '0 0 0';
    this.p.ops.push(`${extra ? 'q ' : ''}${o.weight ? `${ink} RG ${n(o.weight)} w 1 j ` : ''}BT ${ink} rg /${FONT_NAME[font]} ${n(size)} Tf ${o.weight ? '2 Tr ' : ''}${sp ? `${n(sp)} Tc ` : ''}${scale !== 100 ? `${n(scale)} Tz ` : ''}${this.X(left)} ${this.Y(y)} Td ${pdfStr(codes)} Tj ET${extra ? ' Q' : ''}`);
    return w;
  }
  /** Words on lines no wider than maxWidth (mm); a word longer than a line is cut. */
  wrap(s: string, maxWidth: number, size = 10, font: Font = 'R'): string[] {
    const lines: string[] = [], max = (maxWidth * PT * 1000) / size, space = widthOf([32], font);
    let cur = '', curW = 0;
    for (const word of String(s ?? '').split(/\s+/).filter(Boolean)) {
      const ww = widthOf(winAnsi(word), font);
      if (!cur && ww <= max) { cur = word; curW = ww; continue; }
      if (cur && curW + space + ww <= max) { cur += ` ${word}`; curW += space + ww; continue; }
      if (cur) lines.push(cur);
      let w = word, wW = ww;
      while (wW > max && w.length > 1) {
        let k = w.length - 1;
        while (k > 1 && widthOf(winAnsi(w.slice(0, k)), font) > max) k--;
        lines.push(w.slice(0, k)); w = w.slice(k); wW = widthOf(winAnsi(w), font);
      }
      cur = w; curW = wW;
    }
    if (cur) lines.push(cur);
    return lines;
  }
  /** Lines of text from y downwards; returns the y below the last line. At most maxLines (the last one ends with …). */
  para(s: string, x: number, y: number, maxWidth: number, o: TextOpts & { lineHeight?: number; maxLines?: number } = {}) {
    const size = o.size || 10, lh = o.lineHeight || size * 0.42;
    let lines = this.wrap(s, maxWidth, size, o.font || 'R');
    if (o.maxLines && lines.length > o.maxLines) { lines = lines.slice(0, o.maxLines); lines[o.maxLines - 1] = this.fit(`${lines[o.maxLines - 1]}…`, maxWidth, size, o.font || 'R'); }
    for (const l of lines) { this.text(l, x, y, { ...o, maxWidth: undefined }); y += lh; }
    return y;
  }
  /** Width of a text in millimetres (with the same letter spacing as `text`). */
  measure(s: string, size = 10, font: Font = 'R', spacing = 0) { return (textWidth(s, size, font) + spacing * Math.max(0, winAnsi(s).length - 1)) / PT; }
  /** Go back to a page (0-based) to add to it, e.g. « page 1/2 » once the page count is known. */
  goto(i: number) { if (!this.pages[i]) throw new Error('no such page'); this.cur = i; return this; }
  /** Cut a text with … so it fits. */
  fit(s: string, maxWidth: number, size = 10, font: Font = 'R') {
    let t = String(s ?? '');
    if (textWidth(t, size, font) / PT <= maxWidth) return t;
    while (t.length > 1 && textWidth(`${t}…`, size, font) / PT > maxWidth) t = t.slice(0, -1);
    return `${t.trimEnd()}…`;
  }
  line(x1: number, y1: number, x2: number, y2: number, width = 0.3, color: RGB = [0, 0, 0], dash = '') {
    this.p.ops.push(`${rgb(color)} RG ${n(width * PT)} w ${dash ? `[${dash}] 0 d ` : ''}${this.X(x1)} ${this.Y(y1)} m ${this.X(x2)} ${this.Y(y2)} l S${dash ? ' [] 0 d' : ''}`);
  }
  /** Rectangle from its top-left corner: filled, stroked or both (dashed with `dash`). */
  rect(x: number, y: number, w: number, h: number, o: Paint = {}) {
    this.shape(`${this.X(x)} ${this.Y(y + h)} ${n(w * PT)} ${n(h * PT)} re`, o);
  }
  /** Paint a path built from PDF operators with the given fill and stroke; dash, caps and joins stay inside q … Q. */
  private shape(ops: string, o: Paint) {
    const a = o.alpha !== undefined && o.alpha < 1 ? this.gs(o.alpha) : '';
    const own = !!(o.dash || o.cap || o.join || a);
    const setup = `${a ? `/${a} gs ` : ''}${o.fill ? `${rgb(o.fill)} rg ` : ''}${o.stroke ? `${rgb(o.stroke)} RG ${n((o.width ?? 0.3) * PT)} w ` : ''}${o.cap ? `${o.cap} J ` : ''}${o.join ? `${o.join} j ` : ''}${o.dash ? `[${n(o.dash[0] * PT)} ${n(o.dash[1] * PT)}] 0 d ` : ''}`;
    const paint = (o.fill && o.stroke ? 'B' : o.fill ? 'f' : 'S') + (o.evenOdd && o.fill ? '*' : '');
    this.p.ops.push(`${own ? 'q ' : ''}${setup}${ops} ${paint}${own ? ' Q' : ''}`);
  }
  /** The name of a graphics state with this opacity (one shared resource for every page of the file). */
  private alphas = new Map<string, string>();
  private gs(alpha: number) {
    const v = n(Math.max(0, Math.min(1, alpha)));
    let name = this.alphas.get(v);
    if (!name) { name = `GA${this.alphas.size + 1}`; this.alphas.set(v, name); }
    return name;
  }
  /** Circle centred on (cx, cy), radius r (mm), from four Bézier quarters. */
  circle(cx: number, cy: number, r: number, o: Paint = {}) {
    const k = 0.5523 * r, P = (x: number, y: number) => `${this.X(x)} ${this.Y(y)}`;
    this.shape(`${P(cx + r, cy)} m ${P(cx + r, cy - k)} ${P(cx + k, cy - r)} ${P(cx, cy - r)} c ${P(cx - k, cy - r)} ${P(cx - r, cy - k)} ${P(cx - r, cy)} c ${P(cx - r, cy + k)} ${P(cx - k, cy + r)} ${P(cx, cy + r)} c ${P(cx + k, cy + r)} ${P(cx + r, cy + k)} ${P(cx + r, cy)} c h`, o);
  }
  /** Rectangle with rounded corners (radius r, mm). */
  roundRect(x: number, y: number, w: number, h: number, r: number, o: Paint = {}) {
    r = Math.max(0, Math.min(r, w / 2, h / 2));
    const k = 0.5523 * r, P = (a: number, b: number) => `${this.X(a)} ${this.Y(b)}`, R = x + w, B = y + h;
    this.shape(`${P(x + r, y)} m ${P(R - r, y)} l ${P(R - r + k, y)} ${P(R, y + r - k)} ${P(R, y + r)} c ${P(R, B - r)} l ${P(R, B - r + k)} ${P(R - r + k, B)} ${P(R - r, B)} c ${P(x + r, B)} l ${P(x + r - k, B)} ${P(x, B - r + k)} ${P(x, B - r)} c ${P(x, y + r)} l ${P(x, y + r - k)} ${P(x + r - k, y)} ${P(x + r, y)} c h`, o);
  }
  /** Straight segments through the points ([x, y] in mm); closed with `close`. */
  poly(points: [number, number][], o: Paint & { close?: boolean } = {}) {
    if (points.length < 2) return;
    this.shape(`${points.map(([a, b], i) => `${this.X(a)} ${this.Y(b)} ${i ? 'l' : 'm'}`).join(' ')}${o.close ? ' h' : ''}`, o);
  }
  /** An SVG path (M L H V C S Q Z, absolute or relative) drawn with its origin at (x, y) mm, `scale` mm per SVG unit.
   * SVG's y axis points down like this layout's, so a logo's path data is used as it is. */
  path(d: string, x: number, y: number, scale: number, o: Paint = {}) { this.pathM(d, [scale, 0, 0, scale, x, y], o); }
  /** An SVG path (data, or segments already parsed) through an affine transform from its units to millimetres. */
  pathM(d: string | Segment[], m: Matrix, o: Paint = {}) {
    const P = (x: number, y: number) => `${this.X(m[0] * x + m[2] * y + m[4])} ${this.Y(m[1] * x + m[3] * y + m[5])}`;
    const out = (typeof d === 'string' ? parsePath(d) : d).map(g => (g.op === 'Z' ? 'h' : g.op === 'C' ? `${P(g.pts[0], g.pts[1])} ${P(g.pts[2], g.pts[3])} ${P(g.pts[4], g.pts[5])} c` : `${P(g.pts[0], g.pts[1])} ${g.op === 'M' ? 'm' : 'l'}`));
    if (out.length) this.shape(out.join(' '), o);
  }
  /** Several filled rectangles of one colour in a single path ([x, y, w, h] from their top-left corners). */
  fills(list: [number, number, number, number][], fill: RGB) {
    this.p.ops.push(`${rgb(fill)} rg ${list.map(([x, y, w, h]) => `${this.X(x)} ${this.Y(y + h)} ${n(w * PT)} ${n(h * PT)} re`).join(' ')} f`);
  }
  /** A Code 128 barcode with its top-left corner at (x, y), or centred on x with `center`. module is the narrowest bar
   * in mm (0.375 mm = 3 dots of a 203 dpi thermal printer, 4.4 of a 300 dpi one); quiet zones of 10 modules are left on
   * both sides. Returns its width with the quiet zones. */
  code128(data: string, x: number, y: number, o: { module?: number; height?: number; maxWidth?: number; center?: boolean } = {}) {
    const widths = code128Modules(data), total = widths.reduce((a, b) => a + b, 0) + 20;
    let m = o.module || 0.375;
    if (o.maxWidth && total * m > o.maxWidth) m = o.maxWidth / total;
    const h = o.height || 15, bars: string[] = [];
    let cx = (o.center ? x - (total * m) / 2 : x) + 10 * m;
    widths.forEach((w, i) => { if (i % 2 === 0) bars.push(`${n(cx * PT)} ${this.Y(y + h)} ${n(w * m * PT)} ${n(h * PT)} re`); cx += w * m; });
    this.p.ops.push(`0 0 0 rg ${bars.join(' ')} f`);
    return total * m;
  }
  /** The finished file, as a string of single-byte characters (all ASCII). */
  toString(): string {
    const objs: string[] = [];
    const add = (s: string) => { objs.push(s); return objs.length; };
    add('<< /Type /Catalog /Pages 2 0 R >>');
    add('');
    add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
    add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');
    add('<< /Type /Font /Subtype /Type1 /BaseFont /Times-Roman /Encoding /WinAnsiEncoding >>');
    const info = add(`<< /Title ${pdfString(this.title)}${this.producer ? ` /Producer ${pdfString(this.producer)}` : ''} >>`);
    // the opacities any page uses, in one shared resource
    const gstates = this.alphas.size ? add(`<< ${[...this.alphas].map(([v, k]) => `/${k} << /ca ${v} /CA ${v} >>`).join(' ')} >>`) : 0;
    const kids: number[] = [];
    for (const p of this.pages) {
      const body = p.ops.join('\n');
      const c = add(`<< /Length ${body.length} >>\nstream\n${body}\nendstream`);
      kids.push(add(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${n(p.w)} ${n(p.h)}] /Resources << /Font << /F1 3 0 R /F2 4 0 R /F3 5 0 R >>${gstates ? ` /ExtGState ${gstates} 0 R` : ''} >> /Contents ${c} 0 R >>`));
    }
    objs[1] = `<< /Type /Pages /Kids [${kids.map(k => `${k} 0 R`).join(' ')}] /Count ${kids.length} >>`;
    let out = '%PDF-1.4\n';
    const offsets: number[] = [];
    objs.forEach((o, i) => { offsets.push(out.length); out += `${i + 1} 0 obj\n${o}\nendobj\n`; });
    const xref = out.length;
    out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${offsets.map(o => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}`;
    out += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R /Info ${info} 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
    return out;
  }
  /** The file as bytes. */
  bytes(): Uint8Array { const s = this.toString(), b = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i); return b; }
}
