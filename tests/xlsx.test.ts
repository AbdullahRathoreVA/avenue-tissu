// Excel exports in the brand's colours (Project Omega, package A, step A7; acceptance T-A8): the workbook is a valid
// ZIP of well-formed XML parts, opens on a "Lisez-moi" sheet in plain French, and every data sheet has the deep
// burgundy title row, a brand-coloured header in white bold, blush and paper zebra rows, a cream totals row, euro
// amounts with two decimals (negatives in the brand's red), dates as real dates, a frozen header with filters and
// A4 landscape. The writer runs in the browser; here it runs under Node (Blob and TextEncoder exist in both).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ACCENTS, XLSX_COLOURS, fromRows, readmeSheet, sheet, sheetNames, workbookParts, xlsx, localDay } from '../src/client/xlsx.ts';

const ledger = sheet('Compte du propriétaire', 'Avenue Tissu · 3 écritures', [{ h: 'Date', f: 'date' }, { h: 'Quoi' }, { h: 'Qui' }, { h: 'Montant', f: 'money' }, { h: 'Note' }], [
  ['2026-11-20', 'Achat de tissu', 'Le propriétaire', 500, 'Rouleaux Peach <40 m> & co'],
  ['2026-12-01', 'Dépense', 'La boutique', -30.5, null],
  ['2026-12-02', 'Retrait', 'Le propriétaire', 100, '« test »'],
], { sum: [3], about: 'chaque écriture du compte du propriétaire, la plus ancienne en premier' });
const vat = sheet('TVA par mois', 'Avenue Tissu', [{ h: 'Mois' }, { h: 'Factures', f: 'int' }, { h: 'Total HT', f: 'money' }, { h: 'TVA', f: 'money' }, { h: 'Total TTC', f: 'money' }], [['2026-12', 2, 100, 20, 120]], { accent: 3, sum: [2, 3, 4] });
const parts = new Map(workbookParts([ledger, vat], { readme: ['Un solde négatif veut dire que le propriétaire doit de l’argent à la boutique.'] }));
const part = (name: string) => { const v = parts.get(name); assert.ok(v, name); return v!; };

// a small well-formedness check: every tag opened is closed, in order (no parser needed)
function wellFormed(xml: string) {
  const stack: string[] = [];
  for (const m of xml.replace(/<\?xml[^>]*\?>/, '').matchAll(/<(\/?)([A-Za-z_][\w:.-]*)((?:\s+[\w:.-]+="[^"<]*")*)\s*(\/?)>/g)) {
    if (m[1]) { if (stack.pop() !== m[2]) return false; }
    else if (!m[4]) stack.push(m[2]);
  }
  return stack.length === 0 && !/<(?![/?A-Za-z_])/.test(xml) && !/&(?!amp;|lt;|gt;|quot;|apos;|#\d+;)/.test(xml);
}

test('T-A8 the workbook: valid parts, the first sheet is "Lisez-moi" in plain French', () => {
  assert.deepEqual([...parts.keys()], ['[Content_Types].xml', '_rels/.rels', 'xl/workbook.xml', 'xl/_rels/workbook.xml.rels', 'xl/styles.xml', 'xl/worksheets/sheet1.xml', 'xl/worksheets/sheet2.xml', 'xl/worksheets/sheet3.xml']);
  for (const [name, xml] of parts) assert.ok(wellFormed(xml), `${name} is well-formed XML`);
  const wb = part('xl/workbook.xml');
  assert.deepEqual([...wb.matchAll(/<sheet name="([^"]+)"/g)].map(m => m[1]), ['Lisez-moi', 'Compte du propriétaire', 'TVA par mois']);
  const readme = part('xl/worksheets/sheet1.xml');
  for (const x of ['Lisez-moi', `Avenue Tissu · fichier créé le ${localDay().split('-').reverse().join('/')}`, 'Ce que contient ce fichier', '• Compte du propriétaire : chaque écriture du compte du propriétaire, la plus ancienne en premier', '• TVA par mois : 1 ligne', 'Comment le lire',
    'Un montant négatif est écrit en rouge', 'Les dates sont de vraies dates', 'À savoir pour ce fichier', '• Un solde négatif veut dire que le propriétaire doit de l’argent à la boutique.', 'A4 paysage'])
    assert.ok(readme.includes(x), x);
  assert.ok(!/autoFilter|<pane /.test(readme), 'the text sheet has no filter and no frozen row');
  assert.ok(!/\b(the|rows|sheet|file)\b/i.test(readme.replace(/<[^>]+>/g, ' ')), 'no English in the Lisez-moi');
  // the caller can bring its own first sheet, or none
  assert.equal(workbookParts([ledger], { readme: false }).length, 6);
  assert.equal(workbookParts([readmeSheet([ledger]), ledger]).length, 7);
  // tab names: Excel's forbidden characters removed, 31 characters at most, never twice the same
  const names = sheetNames([{ ...ledger, title: 'Ventes: 2026/12 [test]' }, { ...ledger, title: 'Ventes  2026 12  test' }, { ...ledger, title: 'x'.repeat(50) }, { ...ledger, title: '' }]);
  assert.deepEqual(names.slice(0, 2), ['Ventes 2026 12 test', 'Ventes 2026 12 test 2']);
  assert.ok(names.every(n => n.length <= 31 && !/[\\/?*[\]:]/.test(n)) && new Set(names).size === 4);
});

test('T-A8 the brand’s look: title, header, zebra, totals, euro, dates, negatives, freeze, filter, A4 landscape', () => {
  const st = part('xl/styles.xml'), s = part('xl/worksheets/sheet2.xml'), v = part('xl/worksheets/sheet3.xml');
  assert.deepEqual(ACCENTS, ['692B2A', '7F5212', '2E5E3E', '2F4F6B', 'D29289', 'D4A265']);
  assert.deepEqual(XLSX_COLOURS, { title: '521D1D', zebra: 'F4E6E0', paper: 'FFFAF8', totals: 'EEDDCC', ink: '2E1716', muted: '6F4E4A', negative: 'A12A22', line: 'E9D3CB', gold: 'D4A265' });
  // styles.xml: fills, fonts and number formats, read the way Excel indexes them
  const fills = [...st.matchAll(/<fill>(.*?)<\/fill>/g)].map(m => /fgColor rgb="FF(\w{6})"/.exec(m[1])?.[1] || '');
  const fonts = [.../<fonts[^>]*>(.*)<\/fonts>/.exec(st)![1].matchAll(/<font>(.*?)<\/font>/g)].map(m => ({ bold: m[1].includes('<b/>'), rgb: /rgb="FF(\w{6})"/.exec(m[1])![1], size: Number(/sz val="(\d+)"/.exec(m[1])![1]) }));
  const xfs = [.../<cellXfs[^>]*>(.*)<\/cellXfs>/.exec(st)![1].matchAll(/<xf ([^>]*?)\/?>/g)].map(m => ({ fill: fills[Number(/fillId="(\d+)"/.exec(m[1])![1])], font: fonts[Number(/fontId="(\d+)"/.exec(m[1])![1])], fmt: Number(/numFmtId="(\d+)"/.exec(m[1])![1]) }));
  assert.equal(Number(/<cellXfs count="(\d+)"/.exec(st)![1]), xfs.length);
  assert.equal(Number(/<fills count="(\d+)"/.exec(st)![1]), fills.length);
  assert.equal(Number(/<fonts count="(\d+)"/.exec(st)![1]), fonts.length);
  assert.ok(st.includes('formatCode="#,##0.00\\ &quot;€&quot;"') && st.includes('formatCode="dd/mm/yyyy"'), 'euro with two decimals, dates as dates');
  assert.ok(/<dxf><font><color rgb="FFA12A22"\/><\/font><\/dxf>/.test(st), 'the red of negative amounts');
  const style = (xml: string, ref: string) => xfs[Number(new RegExp(`<c r="${ref}" s="(\\d+)"`).exec(xml)![1])];
  // title row: deep burgundy, white bold, across the sheet
  for (const ref of ['A1', 'C1', 'E1']) assert.deepEqual([style(s, ref).fill, style(s, ref).font.rgb, style(s, ref).font.bold], ['521D1D', 'FFFFFF', true], ref);
  assert.ok(s.includes('<mergeCell ref="A1:E1"/>'));
  // header row 4: burgundy with white bold; the VAT sheet uses another brand accent
  for (const ref of ['A4', 'E4']) assert.deepEqual([style(s, ref).fill, style(s, ref).font.rgb, style(s, ref).font.bold], ['692B2A', 'FFFFFF', true], ref);
  assert.deepEqual([style(v, 'A4').fill, style(v, 'A4').font.rgb], ['2F4F6B', 'FFFFFF']);
  // light accents carry ink text, never white on rose or gold
  const light = new Map(workbookParts([{ ...ledger, accent: 'D29289' }], { readme: false })).get('xl/worksheets/sheet1.xml')!;
  assert.deepEqual([style(light, 'A4').fill, style(light, 'A4').font.rgb], ['D29289', '2E1716']);
  // zebra: paper then blush; totals: cream, bold ink
  assert.deepEqual([style(s, 'B5').fill, style(s, 'B6').fill, style(s, 'B7').fill], ['FFFAF8', 'F4E6E0', 'FFFAF8']);
  assert.deepEqual([style(s, 'A8').fill, style(s, 'D8').fill, style(s, 'D8').font.bold, style(s, 'D8').font.rgb, style(s, 'D8').fmt], ['EEDDCC', 'EEDDCC', true, '2E1716', 164]);
  assert.ok(s.includes('<c r="D8" s="') && />569\.5<\/v>/.test(s), 'the totals row adds the amounts (500 - 30,50 + 100)');
  // amounts are numbers in the euro format, dates are serial numbers in the date format
  assert.equal(style(s, 'D5').fmt, 164);
  assert.ok(/<c r="D6" s="\d+"><v>-30\.5<\/v><\/c>/.test(s));
  assert.equal(style(s, 'A5').fmt, 165);
  assert.ok(/<c r="A5" s="\d+"><v>46346<\/v><\/c>/.test(s), '20/11/2026 is day 46346 of Excel’s calendar');
  assert.ok(/<conditionalFormatting sqref="D5:D8"><cfRule type="cellIs" dxfId="0" priority="\d+" operator="lessThan"><formula>0<\/formula>/.test(s), 'negative amounts turn red, totals row included');
  // text is escaped, never broken
  assert.ok(s.includes('Rouleaux Peach &lt;40 m&gt; &amp; co'));
  // frozen header, filters on the header row, A4 landscape fitted to the page width
  assert.ok(s.includes('<pane ySplit="4" topLeftCell="A5" activePane="bottomLeft" state="frozen"/>'));
  assert.ok(s.includes('<autoFilter ref="A4:E7"/>'));
  assert.ok(part('xl/workbook.xml').includes("'Compte du propriétaire'!$A$4:$E$7"));
  assert.ok(s.includes('<pageSetup paperSize="9" orientation="landscape" fitToWidth="1" fitToHeight="0"/>') && s.includes('<pageSetUpPr fitToPage="1"/>'));
  // the order of a worksheet's parts is the one Excel requires
  const order = ['<sheetPr>', '<sheetViews>', '<sheetFormatPr', '<cols>', '<sheetData>', '<autoFilter', '<mergeCells', '<conditionalFormatting', '<pageMargins', '<pageSetup'].map(t => s.indexOf(t));
  assert.ok(order.every((p, i) => p >= 0 && (i === 0 || p > order[i - 1])), 'parts in schema order');
});

test('T-A8 the file: a ZIP whose entries read back with the right checksums; the older row export still works', async () => {
  const blob = xlsx([ledger, vat]);
  assert.equal(blob.type, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  const b = new Uint8Array(await blob.arrayBuffer()), dv = new DataView(b.buffer), dec = new TextDecoder();
  assert.equal(dv.getUint32(0, true), 0x04034b50, 'starts with a local file header');
  const end = b.length - 22;
  assert.equal(dv.getUint32(end, true), 0x06054b50, 'ends with the central directory record');
  const count = dv.getUint16(end + 10, true);
  let at = dv.getUint32(end + 16, true);
  const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc = (d: Uint8Array) => { let c = 0xFFFFFFFF; for (const x of d) c = crcTable[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; };
  const names: string[] = [];
  for (let i = 0; i < count; i++) {
    assert.equal(dv.getUint32(at, true), 0x02014b50);
    const size = dv.getUint32(at + 24, true), nameLen = dv.getUint16(at + 28, true), local = dv.getUint32(at + 42, true), name = dec.decode(b.subarray(at + 46, at + 46 + nameLen));
    const data = b.subarray(local + 30 + nameLen, local + 30 + nameLen + size);
    assert.equal(crc(data), dv.getUint32(at + 16, true), `checksum of ${name}`);
    assert.equal(dv.getUint16(at + 10, true), 0, 'stored, not compressed');
    assert.ok(dec.decode(data).startsWith('<?xml'), name);
    names.push(name);
    at += 46 + nameLen;
  }
  assert.equal(count, 8);
  assert.equal(names[0], '[Content_Types].xml');
  // the sandbox pages' export (rows as for CSV): money, whole numbers and dates recognised, a totals row on request
  const s = fromRows('orders.csv', 'Orders', [['number', 'date', 'total', 'qty'], ['LN-1', '2026-12-01', 12.5, 2], ['LN-2', '2026-12-02', 7.5, 1]], { sum: true, accent: -1 });
  assert.deepEqual(s.cols.map(c => c.f), ['text', 'date', 'money', 'int']);
  assert.deepEqual(s.totals, ['Total', null, 20, null]);
  assert.equal(s.accent, '692B2A', 'an unknown accent falls back to burgundy');
  assert.equal(s.name, 'orders');
});
