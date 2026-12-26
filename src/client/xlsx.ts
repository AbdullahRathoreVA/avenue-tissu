// Colourful Excel workbooks and printable PDF tables in the brand's colours, written in the browser with no library.
// An .xlsx file is a ZIP of XML parts. The look (design system, section 10): a deep burgundy title row in white bold,
// a burgundy header row (or one of five other brand accents per sheet), blush and paper zebra rows, a cream totals
// row, euro amounts with two decimals (negatives in red), dates as real dates, the header frozen with filters, A4
// landscape. Every workbook opens on a first sheet "Lisez-moi" that says in plain French what the file holds and
// how to read it. Parts are stored uncompressed, so no zlib is needed; the admin loads this file only on export.
export type Fmt = 'text' | 'money' | 'int' | 'num' | 'date';
export interface XSheet {
  name: string; title: string; note: string; accent: string; cols: { h: string; f: Fmt; w: number }[]; rows: (string | number | null)[][]; totals?: (string | number | null)[];
  /** one plain sentence for the "Lisez-moi" sheet: what this sheet shows */
  about?: string;
  /** a text sheet (the "Lisez-moi"): its lines, "# " starting a heading; cols and rows are then unused */
  readme?: string[];
}

/** The brand's accents for header rows: burgundy, gold text, success, info (white text), rose and gold (ink text). */
export const ACCENTS = ['692B2A', '7F5212', '2E5E3E', '2F4F6B', 'D29289', 'D4A265'];
export const XLSX_COLOURS = { title: '521D1D', zebra: 'F4E6E0', paper: 'FFFAF8', totals: 'EEDDCC', ink: '2E1716', muted: '6F4E4A', negative: 'A12A22', line: 'E9D3CB', gold: 'D4A265' };
const LIGHT = new Set(['D29289', 'D4A265']);
const MONEY_H = /eur|price|cost|subtotal|discount|shipping|vat|total|debit|credit|balance|amount|paid|value/i;
const SUM_H = /debit|credit|subtotal|discount|shipping|vat|total|amount|paid/i;
const ISO = /^\d{4}-\d{2}-\d{2}/;
const num = (v: unknown) => typeof v === 'number' ? v : typeof v === 'string' && /^-?\d+(\.\d+)?$/.test(v.trim()) ? Number(v) : null;

/** Turn the rows the admin already builds for CSV (first row = headers) into a styled sheet. */
export function fromRows(name: string, title: string, rows: (string | number)[][], o: { sum?: boolean; accent?: number; note?: string; about?: string } = {}): XSheet {
  const [head, ...body] = rows;
  const cols = head.map((h, i) => {
    const vals = body.map(r => r[i]).filter(v => v !== '' && v !== null && v !== undefined);
    const allNum = vals.length > 0 && vals.every(v => num(v) !== null);
    const f: Fmt = allNum && MONEY_H.test(String(h)) ? 'money' : allNum ? (vals.every(v => Number.isInteger(num(v))) ? 'int' : 'num') : vals.length && vals.every(v => ISO.test(String(v))) ? 'date' : 'text';
    const w = Math.min(48, Math.max(9, String(h).length + 2, ...vals.slice(0, 200).map(v => String(v).length + 2)));
    return { h: String(h).replace(/_/g, ' '), f, w: f === 'money' ? Math.max(w, 13) : w };
  });
  const data = body.map(r => r.map((v, i) => cols[i].f === 'money' || cols[i].f === 'num' || cols[i].f === 'int' ? num(v) ?? (v === '' ? null : v) : v));
  const totals = o.sum ? cols.map((c, i) => i === 0 ? 'Total' : c.f === 'money' && SUM_H.test(c.h) ? Math.round(data.reduce((s, r) => s + (typeof r[i] === 'number' ? r[i] as number : 0), 0) * 100) / 100 : null) : undefined;
  return { name: name.replace(/\.csv$/, ''), title, note: o.note ?? `Avenue Tissu · ${new Date().toISOString().slice(0, 10)} · ${data.length} rows`, accent: ACCENTS[(o.accent ?? 0) % ACCENTS.length] || ACCENTS[0], cols, rows: data, totals, ...(o.about ? { about: o.about } : {}) };
}
/**
 * A sheet from typed columns (the live pages build these: accounts, invoices, leads). Amounts are given in euros.
 * `sum` names the columns the totals row adds up; without it there is no totals row.
 */
export function sheet(title: string, note: string, cols: { h: string; f?: Fmt; w?: number }[], rows: (string | number | null)[][], o: { accent?: number; sum?: number[]; totalLabel?: string; about?: string } = {}): XSheet {
  const c = cols.map((k, i) => {
    const f = k.f || 'text', longest = Math.max(k.h.length, ...rows.slice(0, 300).map(r => String(r[i] ?? '').length));
    return { h: k.h, f, w: k.w || Math.min(60, Math.max(f === 'money' ? 14 : f === 'date' ? 12 : 9, longest + 2)) };
  });
  const totals = o.sum?.length ? c.map((_, i) => i === 0 ? (o.totalLabel || 'Total') : o.sum!.includes(i) ? Math.round(rows.reduce((s, r) => s + (typeof r[i] === 'number' ? r[i] as number : 0), 0) * 100) / 100 : null) : undefined;
  return { name: title, title, note, accent: ACCENTS[(o.accent ?? 0) % ACCENTS.length] || ACCENTS[0], cols: c, rows, ...(totals ? { totals } : {}), ...(o.about ? { about: o.about } : {}) };
}
const frDay = (iso: string) => iso.slice(0, 10).split('-').reverse().join('/');
/** Today on the reader's own clock (YYYY-MM-DD): a file made in the evening is not dated tomorrow or yesterday. */
export const localDay = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
/** The first sheet of every workbook, in plain French: what the file holds and how to read it. */
export function readmeSheet(sheets: XSheet[], extra: string[] = [], day = localDay()): XSheet {
  const names = sheetNames(sheets);
  const lines = [
    `Avenue Tissu · fichier créé le ${frDay(day)}`,
    '# Ce que contient ce fichier',
    ...sheets.map((s, i) => `• ${names[i]} : ${s.about || `${s.rows.length} ligne${s.rows.length > 1 ? 's' : ''}`}`),
    '# Comment le lire',
    '• Chaque feuille commence par son titre. La ligne colorée juste en dessous donne le nom des colonnes.',
    '• Les petites flèches de cette ligne servent à trier et à filtrer. Elle reste visible quand vous descendez dans la feuille.',
    '• Les montants sont en euros, avec deux décimales. Un montant négatif est écrit en rouge.',
    '• Les dates sont de vraies dates : vous pouvez les trier de la plus ancienne à la plus récente.',
    '• Quand une feuille se termine par une ligne « Total », elle additionne les colonnes de montants.',
    ...(extra.length ? ['# À savoir pour ce fichier', ...extra.map(l => l.startsWith('# ') || l.startsWith('• ') ? l : `• ${l}`)] : []),
    '# À garder en tête',
    '• Ce fichier est une copie faite à la date ci-dessus. Les chiffres à jour sont dans l’espace d’administration du site.',
    '• Vous pouvez l’imprimer : chaque feuille est prête au format A4 paysage.',
  ];
  return { name: 'Lisez-moi', title: 'Lisez-moi', note: '', accent: ACCENTS[0], cols: [{ h: '', f: 'text', w: 110 }], rows: [], readme: lines };
}

// ---------- ZIP (stored) ----------
const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
const crc32 = (b: Uint8Array) => { let c = 0xFFFFFFFF; for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; };
function zip(files: [string, string][]): Blob {
  const enc = new TextEncoder(), out: Uint8Array[] = [], dir: Uint8Array[] = [];
  let off = 0;
  for (const [name, text] of files) {
    const n = enc.encode(name), d = enc.encode(text), c = crc32(d);
    const h = new DataView(new ArrayBuffer(30));
    h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x0800, true); h.setUint16(12, 0x21, true);
    h.setUint32(14, c, true); h.setUint32(18, d.length, true); h.setUint32(22, d.length, true); h.setUint16(26, n.length, true);
    out.push(new Uint8Array(h.buffer), n, d);
    const e = new DataView(new ArrayBuffer(46));
    e.setUint32(0, 0x02014b50, true); e.setUint16(4, 20, true); e.setUint16(6, 20, true); e.setUint16(8, 0x0800, true); e.setUint16(14, 0x21, true);
    e.setUint32(16, c, true); e.setUint32(20, d.length, true); e.setUint32(24, d.length, true); e.setUint16(28, n.length, true); e.setUint32(42, off, true);
    dir.push(new Uint8Array(e.buffer), n);
    off += 30 + n.length + d.length;
  }
  const size = dir.reduce((s, x) => s + x.length, 0), end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true); end.setUint16(8, files.length, true); end.setUint16(10, files.length, true); end.setUint32(12, size, true); end.setUint32(16, off, true);
  return new Blob([...out, ...dir, new Uint8Array(end.buffer)], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
}

// ---------- workbook ----------
const x = (s: unknown) => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!)).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '');
const col = (i: number) => { let s = ''; for (i++; i; i = Math.floor((i - 1) / 26)) s = String.fromCharCode(65 + ((i - 1) % 26)) + s; return s; };
const serial = (iso: string) => (Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10)) - Date.UTC(1899, 11, 30)) / 864e5;
/** Sheet tab names: the title without the characters Excel refuses, 31 characters at most, never twice the same. */
export function sheetNames(sheets: XSheet[]): string[] {
  const seen = new Set<string>();
  return sheets.map((s, i) => {
    const base = s.title.replace(/[\\/?*[\]:']/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 28) || `Feuille${i + 1}`;
    let name = base;
    for (let n = 2; seen.has(name.toLowerCase()); n++) name = `${base.slice(0, 25)} ${n}`;
    seen.add(name.toLowerCase());
    return name;
  });
}
// cell styles: 1 title, 2 note, 3+ header per accent, then body styles (paper / zebra) per format, then totals, then the readme's two
const FMT_ID: Record<Fmt, number> = { text: 0, money: 164, int: 3, num: 4, date: 165 };
const FMTS: Fmt[] = ['text', 'money', 'int', 'num', 'date'];
const BODY = (f: Fmt, zebra: boolean) => 3 + ACCENTS.length + FMTS.indexOf(f) * 2 + (zebra ? 1 : 0);
const TOTAL = (f: Fmt) => 3 + ACCENTS.length + 10 + (f === 'money' || f === 'num' || f === 'int' ? 1 : 0);
const README_TEXT = 3 + ACCENTS.length + 12, README_HEAD = README_TEXT + 1;
const solid = (rgb: string) => `<fill><patternFill patternType="solid"><fgColor rgb="FF${rgb}"/><bgColor indexed="64"/></patternFill></fill>`;
function styles() {
  const K = XLSX_COLOURS;
  const fills = ['<fill><patternFill patternType="none"/></fill>', '<fill><patternFill patternType="gray125"/></fill>', ...ACCENTS.map(solid), solid(K.zebra), solid(K.paper), solid(K.totals), solid(K.title)];
  const zebraFill = 2 + ACCENTS.length, paperFill = zebraFill + 1, totalFill = zebraFill + 2, titleFill = zebraFill + 3;
  const xf: string[] = ['<xf numFmtId="0" fontId="0" fillId="0" borderId="0"/>',
    `<xf numFmtId="0" fontId="1" fillId="${titleFill}" borderId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment vertical="center" indent="1"/></xf>`,
    '<xf numFmtId="0" fontId="2" fillId="0" borderId="0" applyFont="1"/>',
    ...ACCENTS.map((a, i) => `<xf numFmtId="0" fontId="${LIGHT.has(a) ? 5 : 3}" fillId="${2 + i}" borderId="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf>`)];
  for (const f of FMTS) for (const z of [false, true]) xf.push(`<xf numFmtId="${FMT_ID[f]}" fontId="0" fillId="${z ? zebraFill : paperFill}" borderId="2" applyNumberFormat="1" applyFill="1" applyBorder="1"/>`);
  xf.push(`<xf numFmtId="0" fontId="4" fillId="${totalFill}" borderId="3" applyFont="1" applyFill="1" applyBorder="1"/>`, `<xf numFmtId="164" fontId="4" fillId="${totalFill}" borderId="3" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1"/>`);
  xf.push('<xf numFmtId="0" fontId="0" fillId="0" borderId="0" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf>', '<xf numFmtId="0" fontId="6" fillId="0" borderId="1" applyFont="1" applyBorder="1" applyAlignment="1"><alignment vertical="bottom"/></xf>');
  const font = (o: { b?: boolean; i?: boolean; sz: number; rgb: string }) => `<font>${o.b ? '<b/>' : ''}${o.i ? '<i/>' : ''}<sz val="${o.sz}"/><color rgb="FF${o.rgb}"/><name val="Calibri"/><family val="2"/></font>`;
  const fonts = [font({ sz: 11, rgb: K.ink }), font({ b: true, sz: 16, rgb: 'FFFFFF' }), font({ i: true, sz: 10, rgb: K.muted }), font({ b: true, sz: 11, rgb: 'FFFFFF' }), font({ b: true, sz: 11, rgb: K.ink }), font({ b: true, sz: 11, rgb: K.ink }), font({ b: true, sz: 12, rgb: ACCENTS[0] })];
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<numFmts count="2"><numFmt numFmtId="164" formatCode="#,##0.00\\ &quot;€&quot;"/><numFmt numFmtId="165" formatCode="dd/mm/yyyy"/></numFmts>
<fonts count="${fonts.length}">${fonts.join('')}</fonts>
<fills count="${fills.length}">${fills.join('')}</fills>
<borders count="4"><border><left/><right/><top/><bottom/><diagonal/></border><border><left/><right/><top/><bottom style="medium"><color rgb="FF${K.gold}"/></bottom><diagonal/></border><border><left/><right/><top/><bottom style="hair"><color rgb="FF${K.line}"/></bottom><diagonal/></border><border><left/><right/><top style="medium"><color rgb="FF${ACCENTS[0]}"/></top><bottom/><diagonal/></border></borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="${xf.length}">${xf.join('')}</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
<dxfs count="1"><dxf><font><color rgb="FF${K.negative}"/></font></dxf></dxfs></styleSheet>`;
}
const HEAD = 4;
const WS = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">';
const PAGE = '<pageMargins left="0.4" right="0.4" top="0.5" bottom="0.5" header="0.3" footer="0.3"/><pageSetup paperSize="9" orientation="landscape" fitToWidth="1" fitToHeight="0"/></worksheet>';
const text = (ref: string, v: string, st: number) => `<c r="${ref}" s="${st}" t="inlineStr"><is><t xml:space="preserve">${x(v)}</t></is></c>`;
function readmeXml(s: XSheet): string {
  const rows = [`<row r="1" ht="32" customHeight="1">${text('A1', s.title, 1)}</row>`];
  (s.readme || []).forEach((line, i) => {
    const r = i + 3, head = line.startsWith('# ');
    // a long line wraps: the row is made tall enough for it (about 105 characters fit the column)
    const tall = head ? ' ht="26" customHeight="1"' : line.length > 105 ? ` ht="${16 * Math.ceil(line.length / 105)}" customHeight="1"` : '';
    rows.push(`<row r="${r}"${tall}>${text(`A${r}`, head ? line.slice(2) : line, head ? README_HEAD : README_TEXT)}</row>`);
  });
  return `${WS}
<sheetPr><pageSetUpPr fitToPage="1"/></sheetPr><sheetViews><sheetView workbookViewId="0" showGridLines="0"/></sheetViews><sheetFormatPr defaultRowHeight="16"/>
<cols><col min="1" max="1" width="${s.cols[0]?.w || 110}" customWidth="1"/></cols><sheetData>${rows.join('')}</sheetData>
${PAGE}`;
}
function sheetXml(s: XSheet): string {
  if (s.readme) return readmeXml(s);
  const last = col(s.cols.length - 1), H = HEAD, acc = ACCENTS.indexOf(s.accent) >= 0 ? ACCENTS.indexOf(s.accent) : 0;
  const cell = (r: number, i: number, v: string | number | null, st: number, f: Fmt) => {
    const ref = `${col(i)}${r}`;
    if (v === null || v === '') return `<c r="${ref}" s="${st}"/>`;
    if (f === 'date' && typeof v === 'string' && ISO.test(v)) return `<c r="${ref}" s="${st}"><v>${serial(v)}</v></c>`;
    if (typeof v === 'number' && Number.isFinite(v)) return `<c r="${ref}" s="${st}"><v>${v}</v></c>`;
    return text(ref, String(v), st);
  };
  // the title fills the whole first row (every cell of the merged range carries the deep burgundy)
  const rows = [`<row r="1" ht="32" customHeight="1">${s.cols.map((_, i) => cell(1, i, i ? null : s.title, 1, 'text')).join('')}</row>`, `<row r="2">${cell(2, 0, s.note, 2, 'text')}</row>`,
    `<row r="${H}" ht="24" customHeight="1">${s.cols.map((c, i) => cell(H, i, c.h, 3 + acc, 'text')).join('')}</row>`,
    ...s.rows.map((r, n) => `<row r="${H + 1 + n}">${s.cols.map((c, i) => cell(H + 1 + n, i, r[i] ?? null, BODY(c.f, n % 2 === 1), c.f)).join('')}</row>`)];
  const end = H + s.rows.length;
  if (s.totals) rows.push(`<row r="${end + 1}" ht="20" customHeight="1">${s.cols.map((c, i) => cell(end + 1, i, s.totals![i] ?? null, TOTAL(typeof s.totals![i] === 'number' ? 'money' : 'text'), 'text')).join('')}</row>`);
  // negative amounts in the brand's red, on the body and the totals row
  const lastRow = end + (s.totals ? 1 : 0);
  const negatives = s.rows.length ? s.cols.map((c, i) => c.f === 'money' || c.f === 'num' ? `<conditionalFormatting sqref="${col(i)}${H + 1}:${col(i)}${lastRow}"><cfRule type="cellIs" dxfId="0" priority="${i + 1}" operator="lessThan"><formula>0</formula></cfRule></conditionalFormatting>` : '').join('') : '';
  return `${WS}
<sheetPr><pageSetUpPr fitToPage="1"/></sheetPr><sheetViews><sheetView workbookViewId="0" showGridLines="0"><pane ySplit="${H}" topLeftCell="A${H + 1}" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><sheetFormatPr defaultRowHeight="16"/>
<cols>${s.cols.map((c, i) => `<col min="${i + 1}" max="${i + 1}" width="${c.w}" customWidth="1"/>`).join('')}</cols><sheetData>${rows.join('')}</sheetData>
${s.rows.length ? `<autoFilter ref="A${H}:${last}${end}"/>` : ''}<mergeCells count="2"><mergeCell ref="A1:${last}1"/><mergeCell ref="A2:${last}2"/></mergeCells>${negatives}
${PAGE}`;
}
/** The parts of the workbook (name, XML): the "Lisez-moi" sheet first unless the caller brings its own or refuses it. */
export function workbookParts(sheets: XSheet[], o: { readme?: string[] | false } = {}): [string, string][] {
  const all = o.readme === false || sheets[0]?.readme ? sheets : [readmeSheet(sheets, o.readme || []), ...sheets];
  const names = sheetNames(all);
  return [
    ['[Content_Types].xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${all.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}</Types>`],
    ['_rels/.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>'],
    ['xl/workbook.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${names.map((n, i) => `<sheet name="${x(n)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets><definedNames>${all.map((s, i) => !s.readme && s.rows.length ? `<definedName name="_xlnm._FilterDatabase" localSheetId="${i}" hidden="1">'${x(names[i])}'!$A$${HEAD}:$${col(s.cols.length - 1)}$${HEAD + s.rows.length}</definedName>` : '').join('')}</definedNames></workbook>`],
    ['xl/_rels/workbook.xml.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${all.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId${all.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`],
    ['xl/styles.xml', styles()],
    ...all.map((s, i) => [`xl/worksheets/sheet${i + 1}.xml`, sheetXml(s)] as [string, string]),
  ];
}
export function xlsx(sheets: XSheet[], o: { readme?: string[] | false } = {}): Blob { return zip(workbookParts(sheets, o)); }
export function save(name: string, blob: Blob) { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); }

/** The same table as a branded page, printed (or saved as PDF) from a window opened inside the click. */
export function printSheet(s: XSheet, w: Window | null) {
  const fmt = (v: string | number | null, f: Fmt) => v === null || v === '' ? '' : f === 'money' && typeof v === 'number' ? new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR' }).format(v) : f === 'date' && typeof v === 'string' ? v.slice(0, 10).split('-').reverse().join('/') : typeof v === 'number' ? new Intl.NumberFormat('fr-FR').format(v) : String(v);
  const right = (f: Fmt) => f === 'money' || f === 'num' || f === 'int', neg = (v: unknown) => typeof v === 'number' && v < 0 ? ' neg' : '';
  const onAccent = LIGHT.has(s.accent) ? '#2E1716' : '#fff';
  const html = `<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>${x(s.title)}</title><style>@page{size:A4 landscape;margin:12mm}body{margin:0;font:12px/1.45 Figtree,'Segoe UI',system-ui,sans-serif;color:#2E1716;background:#F9F1EE}
header{padding:16px 24px;background:#521D1D;color:#F4E4D8;display:flex;justify-content:space-between;align-items:baseline;gap:16px}h1{margin:0;font:600 20px Figtree,'Segoe UI',system-ui,sans-serif;color:#fff}header p{margin:0;font-size:11px;color:#F4E4D8}
.sel{height:4px;background:#D4A265}table{width:calc(100% - 48px);margin:16px 24px;border-collapse:collapse}
th{background:#${s.accent};color:${onAccent};text-align:start;padding:7px 8px;font-size:11px}td{padding:6px 8px;border-bottom:1px solid #E9D3CB;background:#FFFAF8}tr:nth-child(even) td{background:#F4E6E0}.r{text-align:end;white-space:nowrap}.neg{color:#A12A22}
tfoot td{font-weight:700;border-top:2px solid #692B2A;background:#EEDDCC}button{position:fixed;right:16px;bottom:16px;padding:10px 16px;border:0;border-radius:20px;background:#692B2A;color:#fff;font-weight:600;cursor:pointer}
*{-webkit-print-color-adjust:exact;print-color-adjust:exact}@media print{button{display:none}body{background:#fff}}</style></head><body><header><h1>${x(s.title)}</h1><p>${x(s.note)}</p></header><div class="sel"></div>
<table><thead><tr>${s.cols.map(c => `<th${right(c.f) ? ' class="r"' : ''}>${x(c.h)}</th>`).join('')}</tr></thead><tbody>${s.rows.map(r => `<tr>${s.cols.map((c, i) => `<td class="${right(c.f) ? 'r' : ''}${neg(r[i])}">${x(fmt(r[i] ?? null, c.f))}</td>`).join('')}</tr>`).join('')}</tbody>
${s.totals ? `<tfoot><tr>${s.cols.map((c, i) => `<td class="${right(c.f) ? 'r' : ''}${neg(s.totals![i])}">${x(fmt(s.totals![i] ?? null, typeof s.totals![i] === 'number' ? 'money' : 'text'))}</td>`).join('')}</tr></tfoot>` : ''}</table><button type="button">Print / Save as PDF</button></body></html>`;
  if (!w) { location.href = URL.createObjectURL(new Blob([html], { type: 'text/html' })); return; }
  w.document.open(); w.document.write(html); w.document.close();
  w.document.querySelector('button')?.addEventListener('click', () => w.print());
  setTimeout(() => { try { w.focus(); w.print(); } catch { /* button stays */ } }, 400);
}
