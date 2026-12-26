// The printed papers and the camera scan, pure parts: the owner's free-delivery rule, the box sticker (brand frame,
// Code 128 of the order number, item numbers; 10 × 15 label or A4 sticker sheets from any start position), the cutting
// ticket (item numbers, supplier roll references, scissors marks, one stub per line), several papers in one file,
// the PDF writer's shapes, and reading a Code 128 from camera pixels for phones without BarcodeDetector.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as S from '../src/core/shipping.ts';
import { Pdf, code128Modules, code128Decode } from '../src/core/pdf.ts';
import { ticketPdf, boxPdf, renderDocs, paperOf, logoMark, STICKER_FORMATS, type BoxDoc } from '../src/core/documents.ts';
import { decodeRow, decodeImage, valuesToText, runs } from '../src/core/scan128.ts';
import fr from '../src/i18n/fr.ts';
import { makeT } from '../src/core/i18n.ts';
import { LIGHT } from '../src/core/logo.ts';

const t = makeT(fr as Record<string, string>, fr as Record<string, string>);
const set = S.DEFAULT_SETTINGS, P = S.SEED_PRICES, day = '2026-12-01';
/** A valid file: header, every object at its xref offset, stream lengths right, plain ASCII; returns the page count. */
const pdfCheck = (s: string) => {
  assert.ok(s.startsWith('%PDF-1.4\n') && s.endsWith('%%EOF\n'));
  assert.ok(/^[\x09\x0a\x0d\x20-\x7e]*$/.test(s), 'plain ASCII');
  const start = Number(/startxref\n(\d+)\n%%EOF\n$/.exec(s)![1]);
  assert.equal(s.slice(start, start + 4), 'xref');
  const [, count] = /xref\n0 (\d+)\n/.exec(s.slice(start))!;
  s.slice(start).split('\n').slice(3, 2 + Number(count)).forEach((e, i) => { assert.equal(e.length, 19); assert.ok(s.startsWith(`${i + 1} 0 obj\n`, Number(e.slice(0, 10))), `object ${i + 1}`); });
  for (const m of s.matchAll(/<< \/Length (\d+) >>\nstream\n/g)) assert.equal(s.slice(m.index! + m[0].length + Number(m[1]), m.index! + m[0].length + Number(m[1]) + 10), '\nendstream');
  return Number(/\/Count (\d+)/.exec(s)![1]);
};
const mediaBoxes = (s: string) => [...s.matchAll(/\/MediaBox \[0 0 ([\d.]+) ([\d.]+)\]/g)].map(m => [Math.round((Number(m[1]) / 72) * 25.4), Math.round((Number(m[2]) / 72) * 25.4)]);
const sender = { name: 'Avenue Tissu', line1: '1 rue Test', postcode: '69003', city: 'Lyon', country: 'France' };
const to = { name: 'Camille Lefèvre', line1: '5 rue du Tissu', postcode: '75011', city: 'Paris', country: 'FR', countryName: 'France' };
const box = (over: Partial<BoxDoc> = {}): BoxDoc => ({ brand: 'Avenue Tissu', tagline: 'Tout est écrit sur la lisière.', number: 'LN-2612-0188', createdAt: '2026-12-01T09:42:00Z', service: 'relay', grams: 850, demo: false,
  items: [{ sku: 'LSV-000123-01', name: 'Peach « Fraises »', colour: 'Rose', unit: 'm', qty: 250 }, { sku: 'LSV-000124-03', name: 'Peach « Pois »', colour: 'Bleu nuit', unit: 'm', qty: 150 }], ...over });

test('free delivery rule chosen by the owner: full-price lines add up, or the whole basket with nothing on sale', () => {
  const lines = [{ totalMinor: 9000 }, { totalMinor: 3000, onSale: true }];
  assert.equal(S.freeBase(lines), 9000, 'default: the full-price lines reach 80 €, the sale line does not count');
  assert.equal(S.freeBase(lines, 'all-full-price'), 0, 'stricter rule: one article on sale and no free delivery');
  assert.equal(S.freeBase([{ totalMinor: 9000 }], 'all-full-price'), 9000);
  const home = (base: number) => S.deliveryOptions({ country: 'FR', postcode: '69003', grams: 600, fullPriceMinor: base, day }, set, P).find(o => o.service === 'home')!.priceMinor;
  assert.deepEqual([home(S.freeBase(lines)), home(S.freeBase(lines, 'all-full-price'))], [0, 929]);
});

test('box sticker: brand frame, order barcode and item numbers, on a 10 × 15 label or A4 sticker sheets', () => {
  const one = boxPdf([box()]);
  assert.equal(pdfCheck(one), 1);
  assert.deepEqual(mediaBoxes(one), [[100, 150]]);
  for (const x of ['(LSV-000123-01) Tj', '(2,50 m) Tj', '(COMMANDE) Tj', '(TOUT EST \\311CRIT SUR LA LISI\\310RE) Tj']) assert.ok(one.includes(x), x);
  // the logo, drawn from its own SVG in its own colours, sits at the top of the sticker (the 10 × 15 label too since 20 Dec 2026)
  const mark = new Pdf('logo').page(100, 150);
  logoMark(mark, 20, 9, 60, { align: 'center' });
  const ops = /stream\n([\s\S]*?)\nendstream/.exec(mark.toString())![1];
  assert.ok(ops.length > 200 && one.includes(ops), 'the logo is on the sticker');
  // the order number is a real Code 128: its bars decode back to the number
  assert.equal(code128Decode(code128Modules('LN-2612-0188')), 'LN-2612-0188');
  // a sheet of 8 (99.1 × 67.7 mm) started at position 7: two on the first sheet, the next three on a new one
  const many = Array.from({ length: 5 }, (_, i) => box({ number: `LN-2612-019${i}` }));
  const sheet = boxPdf(many, 'a4-8', 7);
  assert.equal(pdfCheck(sheet), 2);
  assert.deepEqual(mediaBoxes(sheet), [[210, 297], [210, 297]]);
  for (const n of many) assert.ok(sheet.includes(`(${n.number}) Tj`), n.number);
  const f = STICKER_FORMATS['a4-8'];
  assert.ok(Math.abs(f.top * 2 + f.rows * f.vp - 297) < 0.2 && Math.abs(f.left * 2 + (f.cols - 1) * f.hp + f.w - 210) < 0.2, 'the 8 stickers fill an A4 sheet exactly');
  assert.equal(pdfCheck(boxPdf(many.slice(0, 3), 'a4-4', 2)), 1, 'A6 sheet of 4 from position 2: three fit on one sheet');
  // many items: the sticker lists what fits and points to the cutting ticket for the rest
  const long = boxPdf([box({ items: Array.from({ length: 9 }, (_, i) => ({ sku: `LSV-00012${i}-01`, name: 'x', unit: 'm' as const, qty: 100 })) })]);
  assert.ok(/autres articles : voir la fiche de coupe/.test(long));
  // every sticker is in the brand colours, the 10 × 15 label too (Abdullah, 20 Dec 2026): the pinked edge in the logo's warm colour
  const warm = `${[1, 3, 5].map(i => String(Math.round((parseInt(LIGHT.heart.slice(i, i + 2), 16) / 255) * 100) / 100)).join(' ')} RG`;
  assert.ok(one.includes(warm) && sheet.includes(warm), warm);
  assert.deepEqual([paperOf('box'), paperOf('box', 'a4-8'), paperOf('bill'), paperOf('ticket')], ['label', 'office', 'office', 'label']);
});

test('box sticker: the brand border keeps clear of the sheet edge; a short order gets the brand\'s thank-you', () => {
  // an A6 sheet is cut edge to edge: its frame stays out of an office printer's unprintable margin (about 4 mm)
  assert.ok(STICKER_FORMATS['a4-4'].pad >= 4.5 && STICKER_FORMATS['a4-8'].pad >= 2.5 && STICKER_FORMATS['10x15'].pad >= 3);
  const lowest = (s: string) => Math.min(...[...s.matchAll(/([\d.]+) ([\d.]+) m /g)].map(m => Math.min(Number(m[1]), Number(m[2]))));
  assert.ok(lowest(boxPdf([box()], 'a4-4')) >= (4.5 * 72) / 25.4, 'no path starts in the outer 4.5 mm of an A6 sheet');
  const thanks = '(Merci, et belle couture !) Tj';
  assert.ok(boxPdf([box()]).includes(thanks) && boxPdf([box()], 'a4-4').includes(thanks));
  assert.ok(!boxPdf([box({ items: Array.from({ length: 6 }, (_, i) => ({ sku: `LSV-00012${i}-01`, name: 'x', unit: 'm' as const, qty: 100 })) })]).includes(thanks), 'a long order uses the room for its items');
  assert.ok(!boxPdf([box()], 'a4-8').includes(thanks), 'no room on the small sheet stickers');
});

test('cutting ticket: item number first, the supplier roll references, scissors marks and one stub per line', () => {
  const s = ticketPdf({ brand: 'Avenue Tissu', number: 'LN-2612-0188', createdAt: '2026-12-01T09:42:00Z', shipBy: '2026-12-01T16:00:00Z', service: 'relay', who: 'Camille L.', postcode: '75011', city: 'Paris', country: 'FR', demo: false,
    lines: [{ name: 'Peach', colour: 'Rose', hex: '#E7B7B0', sku: 'LSV-000123-01', design: '33062', colourNo: '04', unit: 'm', qty: 250, widthCm: 110 }, { name: 'Peach', colour: 'Bleu', sku: 'LSV-000124-03', unit: 'm', qty: 150, split: true, direction: 'one-way' }] });
  assert.equal(pdfCheck(s), 1);
  for (const x of ['(LSV-000123-01) Tj', '(Rouleau fournisseur : dessin 33062, coloris 04) Tj', '(COUPER 2,50 m) Tj', '(LN-2612-0188 \\267 LSV-000123-01 \\267 2,50 m) Tj', '(LN-2612-0188 \\267 LSV-000124-03 \\267 1,50 m) Tj', '(\\340 \\351pingler sur la coupe) Tj', 'Plusieurs morceaux accept\\351s', 'FICHE DE COUPE']) assert.ok(s.includes(x), x);
  // the dotted cut lines (dash pattern) and the drawn scissors (circles made of Bézier curves)
  assert.ok((s.match(/\] 0 d /g) || []).length >= 2 && / c /.test(s));
  // a long order continues on more pages, each line with its stub
  const long = ticketPdf({ brand: 'L', number: 'LN-2612-0189', createdAt: '2026-12-01T09:42:00Z', shipBy: '2026-12-01T16:00:00Z', service: 'home', who: 'A', postcode: '1', city: 'B', country: 'FR', demo: true, lines: Array.from({ length: 6 }, (_, i) => ({ name: 'x', colour: 'y', sku: `LSV-00000${i}-01`, unit: 'm' as const, qty: 100 })) });
  assert.ok(pdfCheck(long) >= 2);
  for (let i = 0; i < 6; i++) assert.ok(long.includes(`(LN-2612-0189 \\267 LSV-00000${i}-01 \\267 1,00 m) Tj`), `stub ${i}`);
});

test('several papers in one file, in the order of the work; shapes and letter spacing', () => {
  const ticket = { brand: 'L', number: 'LN-1', createdAt: '2026-12-01T09:42:00Z', shipBy: '2026-12-01T16:00:00Z', service: 'home', who: 'A', postcode: '1', city: 'B', country: 'FR', demo: false, lines: [{ name: 'x', colour: 'y', unit: 'm' as const, qty: 100 }] };
  const label = { brand: 'L', number: 'LN-1', service: 'home', createdAt: '2026-12-01T09:42:00Z', grams: 400, estimated: false, sender, to, demo: false };
  const bill = { brand: 'L', number: 'LN-1', createdAt: '2026-12-01T09:42:00Z', seller: sender, buyer: to, service: 'home', lines: [{ name: 'x', unit: 'm' as const, qty: 100, unitPriceMinor: 300, totalMinor: 300 }], subtotalMinor: 300, discountMinor: 0, shippingMinor: 549, vatBp: 2000, vatMinor: 142, totalMinor: 849, demo: false };
  const all = renderDocs([{ kind: 'ticket', data: ticket }, { kind: 'label', data: label }, { kind: 'box', data: box({ number: 'LN-1' }) }, { kind: 'bill', data: bill }], { t });
  assert.equal(pdfCheck(all), 4);
  assert.deepEqual(mediaBoxes(all), [[100, 150], [100, 150], [100, 150], [210, 297]]);
  // with a sticker sheet, the stickers of a batch share sheets
  const sheets = renderDocs([{ kind: 'box', data: box({ number: 'LN-1' }) }, { kind: 'label', data: label }, { kind: 'box', data: box({ number: 'LN-2' }) }], { t, boxFormat: 'a4-8', start: 1 });
  assert.deepEqual(mediaBoxes(sheets), [[210, 297], [100, 150]]);
  assert.throws(() => renderDocs([], { t }));
  const p = new Pdf().page(50, 50);
  p.path('M-38-43v59c0 14 9 25 23 25h42M5-43v54', 25, 25, 0.2, { stroke: [0, 0, 1], width: 0.5, cap: 1 });
  p.circle(10, 10, 3, { fill: [1, 0, 0] });
  p.roundRect(5, 5, 40, 40, 4, { stroke: [0, 0, 0], dash: [1, 1] });
  const w = p.text('ABC', 25, 40, { spacing: 2, align: 'center' });
  assert.ok(Math.abs(w - p.measure('ABC', 10, 'R', 2)) < 1e-9);
  const s = p.toString();
  assert.equal(pdfCheck(s), 1);
  assert.ok(/q 0 0 1 RG [\d.]+ w 1 J [\d.\s-]+m [\d.\s-]+l [\d.\s-]+c/.test(s), 'the logo path: stroke, round caps, move, line, curve');
  assert.ok(s.includes(' 2 Tc ') && s.includes('[2.83 2.83] 0 d'), 'letter spacing and a 1 mm dash');
  assert.throws(() => p.path('M0 0 A 1 1 0 0 1 2 2', 0, 0, 1), /unsupported/);
});

// a barcode as a camera row: grey levels with blur, noise, uneven light and a stretched end (a tilted phone)
function cameraRow(text: string, m0: number, m1: number, blur = 1, noise = 12, n = 1280, seed = 1) {
  const mods = code128Modules(text), total = mods.reduce((a, b) => a + b, 0), ink = new Float64Array(n);
  let x = (n - (total * (m0 + m1)) / 2) / 2, pos = 0;
  mods.forEach((w, i) => { for (let j = 0; j < w; j++) { const m = m0 + ((m1 - m0) * pos++) / total, a = x, b = x + m; if (i % 2 === 0) for (let q = Math.floor(a); q < Math.ceil(b); q++) if (q >= 0 && q < n) ink[q] += Math.min(q + 1, b) - Math.max(q, a); x = b; } });
  let r = seed;
  const rand = () => { r = (r * 16807) % 2147483647; return r / 2147483647; };
  return Array.from({ length: n }, (_, i) => { let s = 0, c = 0; for (let d = -blur; d <= blur; d++) if (i + d >= 0 && i + d < n) { s += ink[i + d]; c++; } return Math.max(0, Math.min(255, 210 - 170 * (s / c) + (i / n) * 45 + (rand() - 0.5) * noise)); });
}
test('camera scan without BarcodeDetector: Code 128 read from pixel rows, either way round, never a wrong number', () => {
  const codes = ['LN-2612-0188', 'LN-2612-0188-2', 'TEST-093012', '%0010000116A0000148195226250', '6A00001481952'];
  let read = 0, tries = 0;
  for (const c of codes) for (const [m, blur, noise] of [[2.5, 1, 10], [3, 1, 25], [4, 2, 10], [5, 1, 20]] as const) for (const seed of [1, 2]) {
    const row = cameraRow(c, m * 0.9, m * 1.1, blur, noise, 1280, seed);
    const a = decodeRow(row), b = decodeRow([...row].reverse());
    assert.ok(a === null || a === c, `wrong read ${a} for ${c}`);
    assert.ok(b === null || b === c, `wrong read ${b} for ${c} (reversed)`);
    read += Number(a === c) + Number(b === c); tries += 2;
  }
  assert.ok(read >= tries * 0.95, `${read} of ${tries} reads`);
  // no barcode, no answer: noise, a flat grey, a sine pattern
  let seed = 7;
  const noise = Array.from({ length: 1280 }, () => { seed = (seed * 16807) % 2147483647; return (seed / 2147483647) * 255; });
  for (const row of [noise, new Array(1280).fill(128), Array.from({ length: 1280 }, (_, i) => 128 + 100 * Math.sin(i / 3))]) assert.equal(decodeRow(row), null);
  assert.equal(runs([1, 2, 3]).length, 0);
  // a whole frame (RGBA): several rows, the answer most rows give
  const w = 800, h = 120, rgba = new Uint8ClampedArray(w * h * 4), line = cameraRow('LN-2612-0188', 3, 3.4, 1, 10, w);
  for (let y = 0; y < h; y++) for (let x0 = 0; x0 < w; x0++) { const o = (y * w + x0) * 4; rgba[o] = rgba[o + 1] = rgba[o + 2] = line[x0]; rgba[o + 3] = 255; }
  assert.equal(decodeImage(rgba, w, h), 'LN-2612-0188');
  // code sets: A with a shift to B, C pairs, FNC1 ignored, back to B
  assert.equal(valuesToText([103, 33, 98, 65, 99, 12, 34, 102, 100, 34]), 'Aa1234B');
  assert.equal(valuesToText([1, 2]), null);
});
