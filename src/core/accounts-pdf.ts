// The whole accounts as one PDF file (owner, 23 Dec 2026): every table of « Factures et comptes » on A4 pages in the
// shop's burgundy and gold, a long table continuing on the next page under its header row. Made in the browser from the
// figures the page already shows; nothing here computes an amount.
import { Pdf, type RGB } from './pdf.ts';

export interface PdfTable {
  title: string; note?: string; head: string[]; rows: string[][];
  /** columns set to the right (amounts) */
  right?: number[];
  /** relative widths, one per column (default: the first column twice as wide) */
  widths?: number[];
  /** a last row in bold */
  total?: string[];
  /** said when the table has no row */
  empty?: string;
}

const W = 210, H = 297, M = 14, ROW = 5.6, BOTTOM = H - 16;
const BURG: RGB = [0.412, 0.169, 0.165], GOLD: RGB = [0.831, 0.635, 0.396], INK: RGB = [0.13, 0.1, 0.1], MUTED: RGB = [0.42, 0.38, 0.37];
const ZEBRA: RGB = [0.975, 0.955, 0.94], CREAM: RGB = [0.96, 0.92, 0.86], LINE: RGB = [0.85, 0.8, 0.77];

export function tablesPdf(title: string, sub: string, tables: PdfTable[], brand = 'Avenue Tissu'): string {
  const p = new Pdf(title, brand);
  let y = 0;
  const page = (first = false) => {
    p.page(W, H);
    if (first) {
      p.rect(0, 0, W, 26, { fill: BURG });
      p.text(title, M, 13, { size: 17, font: 'B', color: GOLD, maxWidth: W - 2 * M });
      p.text(sub, M, 20, { size: 9.5, color: [1, 1, 1], maxWidth: W - 2 * M });
      y = 36;
    } else { p.rect(0, 0, W, 5, { fill: BURG }); y = 16; }
  };
  page(true);
  for (const t of tables) {
    const n = t.head.length, rel = t.widths && t.widths.length === n ? t.widths : t.head.map((_, i) => (i === 0 ? 2 : 1));
    const sum = rel.reduce((a, b) => a + b, 0), cw = rel.map(r => ((W - 2 * M) * r) / sum), right = new Set(t.right || []);
    const xs = cw.map((_, i) => M + cw.slice(0, i).reduce((a, b) => a + b, 0));
    const cell = (s: string, i: number, yy: number, bold: boolean, color: RGB) => {
      const txt = p.fit(String(s ?? ''), cw[i] - 3, 8.5, bold ? 'B' : 'R');
      if (right.has(i)) p.text(txt, xs[i] + cw[i] - 1.5, yy, { size: 8.5, font: bold ? 'B' : 'R', align: 'right', color });
      else p.text(txt, xs[i] + 1.5, yy, { size: 8.5, font: bold ? 'B' : 'R', color });
    };
    const header = () => {
      p.rect(M, y, W - 2 * M, ROW + 0.6, { fill: BURG });
      t.head.forEach((h, i) => cell(h, i, y + 4.1, true, [1, 1, 1]));
      y += ROW + 0.6;
    };
    // a table never starts at the very foot of a page: its title, header and two rows stay together
    if (y + 12 + ROW * 3 > BOTTOM) page();
    p.text(t.title, M, y + 4, { size: 12, font: 'B', color: BURG, maxWidth: W - 2 * M });
    y += 7;
    if (t.note) { for (const l of p.wrap(t.note, W - 2 * M, 8.5).slice(0, 3)) { p.text(l, M, y + 2.6, { size: 8.5, color: MUTED }); y += 4; } y += 1; }
    if (!t.rows.length) { p.text(t.empty || '—', M, y + 3.4, { size: 9, color: MUTED }); y += 12; continue; }
    header();
    t.rows.forEach((r, k) => {
      if (y + ROW > BOTTOM) { page(); p.text(`${t.title} (suite)`, M, y - 3, { size: 8.5, color: MUTED }); header(); }
      if (k % 2) p.rect(M, y, W - 2 * M, ROW, { fill: ZEBRA });
      r.forEach((s, i) => { if (i < n) cell(s, i, y + 3.9, false, INK); });
      y += ROW;
    });
    if (t.total) {
      if (y + ROW > BOTTOM) { page(); header(); }
      p.rect(M, y, W - 2 * M, ROW + 0.4, { fill: CREAM });
      t.total.forEach((s, i) => { if (i < n) cell(s, i, y + 4, true, INK); });
      y += ROW + 0.4;
    }
    p.line(M, y, W - M, y, 0.2, LINE);
    y += 9;
  }
  const count = p.pageCount;
  for (let i = 0; i < count; i++) { p.goto(i); p.text(`${brand} · ${sub}`, M, H - 8, { size: 7.5, color: MUTED }); p.text(`${i + 1} / ${count}`, W - M, H - 8, { size: 7.5, color: MUTED, align: 'right' }); }
  return p.toString();
}
