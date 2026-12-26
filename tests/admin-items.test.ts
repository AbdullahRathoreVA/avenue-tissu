// Item numbers page (owner's point 5 of 3 Dec 2026) and the example papers (point 7, kept on 18 Dec 2026 as built-in
// examples that need no stored order): the search understands a number typed or scanned any way, the roll and shelf
// labels carry the item number as a Code 128 barcode, the Help guide explains the barcodes and the example papers, and
// the example invoice is marked EXEMPLE with a number of its own.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findItems, examplePaper, examplePapersHtml, EXAMPLE_CHAT, ITEMS_TITLE, type ItemRow } from '../src/client/admin-items.ts';
import { ITEM_LABEL_FORMATS, itemBarcode, itemLabelsPdf } from '../src/core/documents.ts';
import { code128Decode, code128Modules } from '../src/core/pdf.ts';
import { HELP, searchHelp } from '../src/core/help.ts';
import { FR } from '../src/client/admin-fr.ts';

const row = (no: string, name: string, colour: string, kind: ItemRow['kind'] = 'colour'): ItemRow =>
  ({ no, design: no.slice(0, 9), kind, name, colour, thumb: '', stock: '', price: '', demo: false });
const ROWS = [
  row('AT-000001', 'Peach « Ondes »', '5 coloris', 'design'), row('AT-000001-01', 'Peach « Ondes »', 'Bleu'), row('AT-000001-02', 'Peach « Ondes »', 'Vert sauge'),
  row('AT-000012', 'Peach « Cerises »', '2 coloris', 'design'), row('AT-000012-01', 'Peach « Cerises »', 'Écru'), row('AT-000012-02', 'Peach « Cerises »', 'Rose poudré'),
];
const nos = (q: string) => findItems(ROWS, q).map(r => r.no);

test('search: a number typed or scanned any way, a name, a colour; a design number shows the design and its colours', () => {
  assert.equal(nos('').length, ROWS.length, 'nothing typed: everything');
  assert.deepEqual(nos('AT-000012-02'), ['AT-000012-02'], 'a scanned colour label opens that colour');
  assert.deepEqual(nos('at-000012-02 '), ['AT-000012-02'], 'lower case and a trailing space (a USB scanner)');
  assert.deepEqual(nos('AT-000012'), ['AT-000012', 'AT-000012-01', 'AT-000012-02'], 'a design number: the design and its colours');
  assert.deepEqual(nos('12'), ['AT-000012', 'AT-000012-01', 'AT-000012-02'], 'the short number');
  assert.deepEqual(nos('12-01'), ['AT-000012-01']);
  assert.deepEqual(nos('cerises'), ['AT-000012', 'AT-000012-01', 'AT-000012-02'], 'a name');
  assert.deepEqual(nos('ecru'), ['AT-000012-01'], 'a colour, without its accent');
  assert.deepEqual(nos('ondes vert'), ['AT-000001-02'], 'name and colour together');
  assert.deepEqual(nos('velours'), [], 'nothing invented');
  // a training sample that shares a number with a real fabric: the number opens the real one, the name still finds both
  const mixed = [...ROWS, { ...row('AT-000012-01', 'Exemple « Pois »', 'Noir'), demo: true }];
  assert.deepEqual(findItems(mixed, 'AT-000012-01').map(r => r.name), ['Peach « Cerises »']);
  assert.deepEqual(findItems(mixed, '12-01').map(r => r.name), ['Peach « Cerises »']);
  assert.deepEqual(findItems(mixed, 'pois').map(r => r.demo), [true]);
});

test('labels: one roll label per page at 100 x 50 mm, 24 to an A4 sheet, each with its number as Code 128', () => {
  const list = Array.from({ length: 26 }, (_, i) => ({ number: `AT-0000${String(i + 10)}-01`, name: 'Peach « Ondes »', colour: 'Bleu' }));
  const pages = (pdf: string) => (pdf.match(/\/Type \/Page\b/g) || []).length;
  const roll = itemLabelsPdf(list.slice(0, 3), 'roll'), sheet = itemLabelsPdf(list, 'a4-24'), late = itemLabelsPdf(list.slice(0, 2), 'a4-24', 24);
  assert.equal(pages(roll), 3, 'one label per page on the label printer');
  assert.equal(pages(sheet), 2, '26 labels: a full sheet of 24 and two on the next');
  assert.equal(pages(late), 2, 'starting on the last free place of a used sheet');
  const mm = (v: number) => (v * 72 / 25.4).toFixed(2);
  assert.ok(roll.includes(`${mm(100)} ${mm(50)}]`), 'the roll page is 100 x 50 mm');
  assert.equal(ITEM_LABEL_FORMATS['a4-24'].cols * ITEM_LABEL_FORMATS['a4-24'].rows, 24);
  for (const d of list) assert.ok(sheet.includes(`(${d.number}) Tj`), `${d.number} is printed under its bars`);
  assert.equal(itemBarcode(' at-000012-02 '), 'AT-000012-02');
  assert.equal(code128Decode(code128Modules(itemBarcode('AT-000012-02'))), 'AT-000012-02', 'the barcode reads back as the item number');
  assert.ok(!roll.includes('EXEMPLE') && itemLabelsPdf([{ number: 'AT-000001-01', name: 'x', demo: true }]).includes('(EXEMPLE) Tj'), 'only a sample fabric\'s label says so');
});

test('the example invoice is marked EXEMPLE: a number of its own, made-up details, never a real or test number', async () => {
  const pdf = await examplePaper('invoice');
  assert.ok(pdf.startsWith('%PDF-'));
  assert.ok(pdf.includes('EXEMPLE-0001'), 'its own number');
  assert.ok(/\((EXEMPLE - NON VALABLE|EXAMPLE - NOT VALID)\) Tj/.test(pdf), 'marked as an example');
  assert.ok(!/\(AT-20\d\d-\d{4}\)|DEMO-20\d\d/.test(pdf), 'no real invoice number and no Stripe test number');
  assert.ok(!/d\\351monstration|D\\311MONSTRATION|demonstration/i.test(pdf));
});

test('the four example buttons: invoice, cutting ticket, box sticker and chat transcript, from built-in examples', () => {
  const html = examplePapersHtml();
  for (const k of ['invoice', 'ticket', 'box']) assert.ok(html.includes(`data-example-paper="${k}"`), k);
  assert.ok(html.includes('data-example-chat') && html.includes('data-example-chat-box hidden'), 'the chat transcript, shown on demand');
  assert.equal((html.match(/<button /g) || []).length, 4);
  assert.ok(html.includes('EXEMPLE'));
  assert.deepEqual(EXAMPLE_CHAT.map(m => m.who), ['v', 'a', 'v', 's'], 'a visitor, Lina, the visitor, the team');
  for (const m of EXAMPLE_CHAT) assert.doesNotMatch(m.text, /@|\+33|\b0[67]\d{8}\b/, 'no contact detail in the example');
});

test('the menu entry and the guide: Item numbers in French, barcodes and the example papers explained in Help', () => {
  assert.equal(FR[ITEMS_TITLE], 'Numéros d’article');
  for (const id of ['item-numbers', 'barcodes', 'product-pictures', 'product-facts', 'shop-settings', 'delivery-prices', 'invoices', 'ledgers', 'example-papers'])
    assert.ok(HELP.some(t => t.id === id), `Help topic ${id}`);
  const barcodes = HELP.find(t => t.id === 'barcodes')!;
  const text = [barcodes.summary, ...(barcodes.body || []), ...(barcodes.steps || [])].join(' ');
  for (const word of ['Code 128', 'address label', 'box sticker', 'Cutting ticket', 'two scans', 'Colissimo', 'roll']) assert.ok(text.includes(word), word);
  const first = (q: string) => searchHelp(q)[0]?.id;
  assert.equal(first('how do I print a barcode label for a roll'), 'barcodes');
  assert.equal(first('numéro d’article'), 'item-numbers');
  assert.equal(first('facture'), 'invoices');
  assert.equal(first('example invoice'), 'example-papers');
  assert.ok(!HELP.some(t => t.id === 'demo-data'), 'no demonstration data left to explain');
  assert.equal(first('بارکوڈ'), 'barcodes');
});

// make-it-real A15 (ADM-31): an archived design (the old 1 Dec single-Peach draft) no longer shows next to the AT-
// designs. The Designs page folds it away under « Archived »; Item numbers leaves its numbers out of the list and the
// counts, and still finds them when one is typed or scanned (a number is never given again).
test('an archived design leaves the lists: folded away on Designs, its numbers out of Item numbers until typed', async () => {
  const { emptyDesign } = await import('../src/core/design.ts');
  const { designsPage } = await import('../src/client/admin-designs.ts');
  const { itemsPage } = await import('../src/client/admin-items.ts');
  const { emptyDb } = await import('../src/core/db.ts');
  const design = (id: string, ref: string, name: string, archived = false) => ({ id, reference: ref, updated: '2026-12-18T10:00:00Z', published: !archived,
    draft: { ...emptyDesign(), name, priceMinor: 375, sellUnit: 'm', colours: [{ id: `${id}-c1`, name: 'Rose', sku: `${ref}-01`, original: '' }], ...(archived ? { archived: '2026-12-01T10:00:00Z' } : {}) } });
  const designs = [design('d1', 'AT-000001', 'Peach « Ondes »'), design('d0', 'LIN-012832E12B1548DF', 'Ancien Peach', true)];
  const was = globalThis.fetch;
  globalThis.fetch = (async (u: unknown) => String(u).startsWith('/api/admin/designs') ? new Response(JSON.stringify({ designs, rolls: [], pending: [] })) : new Response('{}', { status: 404 })) as typeof fetch;
  try {
    const page = (await designsPage()).html, [list, folded = ''] = page.split('<details');
    assert.ok(list.includes('AT-000001') && !list.includes('LIN-012832E12B1548DF'), 'the current list holds the AT- design only');
    assert.match(folded, /class="design-archived" data-archived><summary>Archived \(1\)<\/summary>/);
    assert.ok(folded.includes('href="#/design/d0"') && folded.includes('Archived'), 'the owner can still open it');
    const items = (await itemsPage(emptyDb(), true, true)).html;
    const rows = [...items.matchAll(/<tr data-row="\d+"[^>]*>/g)].map(m => m[0]);
    assert.equal(rows.length, 4, 'two designs and their colours are on the page');
    assert.equal(rows.filter(r => r.includes(' hidden')).length, 2, 'the archived design and its colour are hidden');
    assert.ok(rows.filter(r => r.includes(' hidden')).every(r => r.includes('it-retired')));
    assert.match(items, /data-count>1 products · 1 colours</, 'the counts leave the retired numbers out');
  } finally { globalThis.fetch = was; }
  const all = [...ROWS, { ...row('LIN-012832E12B1548DF', 'Ancien Peach', '1 coloris', 'design'), design: 'LIN-012832E12B1548DF', retired: true }];
  assert.deepEqual(findItems(all, '').map(r => r.no), ROWS.map(r => r.no), 'an empty search lists the numbers in use');
  assert.deepEqual(findItems(all, 'lin-012832e12b1548df').map(r => r.no), ['LIN-012832E12B1548DF'], 'typed, a retired number is found');
});
