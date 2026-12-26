// Invoices (Project Omega, package A, step A5; acceptance T-A6): the VAT arithmetic adds up to the cent on a thousand
// random invoices, the paper holds every block of the brand's layout with the seller's legal facts once given (a real
// invoice is refused until they are, and nothing is ever printed in their place), and the Worker numbers invoices
// AT-YYYY-NNNN with no gap and no twin when fifty orders arrive together. One order has one number for ever; Stripe test
// orders have their own series (DEMO-) and never reach the ledgers. SELLER below is a made-up fixture, never the shop's.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { allocateHt, splitTtc, monthlyVat, rateText } from '../src/core/vat.ts';
import { buildInvoice, invoicePdf, invoiceNo, parseInvoice, sellerBlock, sellerIncomplete, useSeller, INVOICE_NO, INVOICE_COLOURS, type SellerFacts } from '../src/core/invoice-doc.ts';
import { BRAND, isTodo } from '../src/config/brand.ts';
import type { BillLine } from '../src/core/documents.ts';
import { carriesSupplierName } from './supplier-name.ts';

// a made-up seller, for the tests only (the shop's own facts stay empty until the owners give them)
const SELLER: SellerFacts = { legalName: 'Tissus Fictifs SAS', legalForm: 'SAS', shareCapital: '1 000 €', address: '1 rue Imaginaire, 75000 Paris', rcs: 'RCS Paris 000 000 000', siren: '000 000 000', vatNumber: 'FR00000000000' };

// a small seeded generator, so a failure can be replayed
function rng(seed: number) { let s = seed >>> 0; return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; }; }

test('T-A6 a thousand random invoices: Total HT + TVA = TOTAL TTC, and the lines add up to the Total HT', () => {
  const r = rng(20261203);
  for (let n = 0; n < 1000; n++) {
    const bp = [2000, 2000, 2000, 550, 1000, 2100, 1900, 0][Math.floor(r() * 8)], count = 1 + Math.floor(r() * 8);
    const lines: BillLine[] = Array.from({ length: count }, (_, i) => {
      const unitPriceMinor = 100 + Math.floor(r() * 4900), qty = 10 + Math.floor(r() * 990);
      return { name: `Tissu ${i}`, unit: 'm' as const, qty, unitPriceMinor, totalMinor: Math.round((unitPriceMinor * qty) / 100) };
    });
    const shippingMinor = r() < 0.2 ? 0 : 400 + Math.floor(r() * 2000);
    const d = buildInvoice({ orderNumber: 'LN-TEST', lines, shippingMinor, service: 'home', buyer: { name: 'A' } }, invoiceNo(2026, n + 1), '2026-12-03', { vatBp: bp });
    const ttc = lines.reduce((a, l) => a + l.totalMinor, 0) + shippingMinor;
    assert.equal(d.ttcMinor, ttc, 'the total is what the customer paid');
    assert.equal(d.htMinor + d.vatMinor, d.ttcMinor, `HT + TVA = TTC (invoice ${n})`);
    assert.equal(d.lines.reduce((a, l) => a + l.htMinor, 0), d.htMinor, `the lines add up (invoice ${n})`);
    assert.equal(d.lines.length, count + 1, 'the delivery has its own line');
    [...lines.map(l => l.totalMinor), shippingMinor].forEach((t, i) => assert.ok(Math.abs(d.lines[i].htMinor - (t * 10000) / (10000 + bp)) < 1, 'each line is within one cent of its exact value'));
    assert.ok(parseInvoice(JSON.stringify(d)), 'what is kept reads back');
  }
  assert.deepEqual(splitTtc(1200), { htMinor: 1000, vatMinor: 200, ttcMinor: 1200 });
  assert.deepEqual(allocateHt([1200, 600]), [1000, 500]);
  assert.equal(rateText(2000), '20 %');
  assert.equal(rateText(550), '5,5 %');
});

test('T-A6 the number and the paper: AT-YYYY-NNNN, every block of the layout, the seller only once given', (t) => {
  useSeller(SELLER); t.after(() => useSeller(null));
  assert.equal(invoiceNo(2026, 1), 'AT-2026-0001');
  assert.equal(invoiceNo(2027, 12345), 'AT-2027-12345');
  assert.ok(INVOICE_NO.test('AT-2026-0001') && INVOICE_NO.test('DEMO-2026-0003') && !INVOICE_NO.test('AT-26-1') && !INVOICE_NO.test('F-2612-0188'));
  const lines: BillLine[] = [{ name: 'Peach imprimé pois', detail: 'Bleu nuit · AT-000003-02', unit: 'm', qty: 250, unitPriceMinor: 480, totalMinor: 1200 }];
  const d = buildInvoice({ orderNumber: 'LN-2612-0188', lines, shippingMinor: 692, service: 'relay', buyer: { name: 'Camille Lefèvre', line1: '12 rue des Lilas', postcode: '69003', city: 'Lyon', countryName: 'France' } }, 'AT-2026-0001', '2026-12-03', { payment: 'card', deliveryDate: '2026-12-05' });
  assert.deepEqual([d.htMinor, d.vatMinor, d.ttcMinor], [1577, 315, 1892]);
  const fr = invoicePdf(d, 'fr'), en = invoicePdf(d, 'en');
  assert.ok(fr.startsWith('%PDF-1.') && fr.trimEnd().endsWith('%%EOF'));
  for (const x of ['(FACTURE) Tj', '(N\\260 AT-2026-0001) Tj', '(Date : 03/12/2026) Tj', '(Date de livraison : 05/12/2026) Tj', '(Commande : LN-2612-0188) Tj', '(FACTUR\\311 \\300) Tj', '(Camille Lef\\350vre) Tj', '(69003 Lyon) Tj',
    '(D\\351signation) Tj', '(Qt\\351) Tj', '(Prix HT) Tj', '(Total HT) Tj', '(Peach imprim\\351 pois) Tj', '(Bleu nuit \\267 AT-000003-02) Tj', '(2,50 m) Tj', '(Livraison Colissimo en point de retrait) Tj',
    '(TVA \\(20 %\\)) Tj', '(TOTAL TTC) Tj', '(18,92\\240\\200) Tj', '(15,77\\240\\200) Tj', '(3,15\\240\\200) Tj', '(Pay\\351 par carte bancaire) Tj', '(Merci pour votre commande !) Tj', 'Nom commercial : Avenue Tissu', 'Le tissu pour toutes vos cr\\351ations'])
    assert.ok(fr.includes(x), x);
  for (const x of ['(INVOICE) Tj', '(BILLED TO) Tj', '(Description) Tj', '(TOTAL incl. VAT) Tj', '(Thank you for your order!) Tj', '(Paid by bank card) Tj', 'Fabric for all your creations'])
    assert.ok(en.includes(x), x);
  // the seller, once given: the legal name heads the block, the trading name and the six legal facts under it
  const s = sellerBlock('fr');
  assert.equal(s.blanks, 0);
  assert.equal(sellerIncomplete(), false);
  assert.equal(s.name, SELLER.legalName);
  assert.equal(s.rows[0], `Nom commercial : ${BRAND.tradeName}`);
  for (const v of [SELLER.siren, SELLER.legalForm, SELLER.shareCapital, SELLER.address, SELLER.rcs, SELLER.vatNumber]) assert.ok(s.rows.some(r => r.endsWith(v)), v);
  for (const bad of [/lisiavelle/i, /linor/i]) assert.ok(!bad.test(fr) && !bad.test(en), String(bad));
  assert.ok(!carriesSupplierName(fr) && !carriesSupplierName(en), 'the supplier\'s name (known by its digest: tests/supplier-name.ts)');
  // the shop's own facts are not given yet: the block names the brand alone, prints no blank and invents nothing
  useSeller(null);
  const none = sellerBlock('fr');
  assert.equal(none.blanks, 7, 'legal name, SIREN, legal form, capital, registered office, RCS, VAT number');
  assert.equal(sellerIncomplete(), true, 'so a real invoice is refused (accounts.ts) until the owners give them');
  assert.deepEqual([none.name, none.rows], [BRAND.tradeName, []]);
  assert.ok(isTodo(BRAND.legalName) && isTodo(BRAND.siren) && isTodo(BRAND.vatNumber), 'brand.ts holds no invented identity');
  // without a payment method there is no payment line, never a guess; a Stripe test order says so in red
  const blank = invoicePdf(buildInvoice({ orderNumber: 'X', lines, shippingMinor: 0, service: 'home', free: true, demo: true, buyer: { name: 'A' } }, 'DEMO-2026-0001', '2026-12-03'), 'fr');
  for (const x of ['(TEST STRIPE - NON VALABLE) Tj', '(Offerte) Tj']) assert.ok(blank.includes(x), x);
  for (const x of ['Mode de paiement', 'Pay\\351 par', 'COMPL', 'D\\311MONSTRATION', 'd\\351monstration']) assert.ok(!blank.includes(x), x);
  // the admin's example paper is marked EXEMPLE, in English EXAMPLE
  const ex = buildInvoice({ orderNumber: 'EXEMPLE', lines, shippingMinor: 0, service: 'home', free: true, example: true, buyer: { name: 'Camille Martin' } }, 'EXEMPLE-0001', '2026-12-03');
  assert.ok(invoicePdf(ex, 'fr').includes('(EXEMPLE - NON VALABLE) Tj') && invoicePdf(ex, 'en').includes('(EXAMPLE - NOT VALID) Tj'));
  assert.equal(INVOICE_COLOURS.deep, '#521D1D');
  // a long order runs onto a second page with the header and the table head again, totals kept together
  const long = invoicePdf(buildInvoice({ orderNumber: 'X', lines: Array.from({ length: 40 }, (_, i) => ({ ...lines[0], name: `Tissu ${i}` })), shippingMinor: 692, service: 'home', buyer: { name: 'A' } }, 'AT-2026-0002', '2026-12-03'), 'fr');
  assert.ok(long.includes('(FACTURE \\(suite\\)) Tj') && long.includes('(Page 2) Tj') && (long.match(/\(D\\351signation\) Tj/g) || []).length >= 2);
  assert.equal(parseInvoice({ ...d, ttcMinor: d.ttcMinor + 1 }), null, 'totals that do not add up are not an invoice');
  assert.equal(monthlyVat([{ number: 'AT-2026-0001', day: '2026-12-03', htMinor: 1577, vatMinor: 315, ttcMinor: 1892, vatBp: 2000 }])[0].ttcMinor, 1892);
});

// ---------- through the Worker ----------
function d1() {
  const db = new DatabaseSync(':memory:');
  const stmt = (q: string, v: unknown[]) => ({
    bind: (...x: unknown[]) => stmt(q, x.map(y => { if (y === undefined) throw new TypeError('D1_TYPE_ERROR: undefined'); return typeof y === 'boolean' ? Number(y) : y; })),
    all: async () => ({ success: true, results: db.prepare(q).all(...(v as never[])).map(r => ({ ...r })) }),
    run: async () => { const r = db.prepare(q).run(...(v as never[])); return { success: true, meta: { changes: Number(r.changes) } }; },
  });
  return { raw: db, prepare: (q: string) => stmt(q, []), exec: async (q: string) => { db.exec(q); return {}; },
    batch: async (list: { run(): Promise<unknown> }[]) => { const out = []; for (const s of list) out.push(await s.run()); return out; } };
}
const { accounts } = await import('../src/worker/accounts.ts');
// the parcels table exactly as the delivery Worker creates it (read from its source, so the test follows the schema)
const SHIPMENTS = /CREATE TABLE IF NOT EXISTS \$\{SHIP\} (\([^`]+\))`/.exec(readFileSync('src/worker/delivery.ts', 'utf8'))![1];
const KEY = 'test-owner-key-0123456789abcdef', BASE = 'https://shop.test';
const mk = async () => {
  const DB = d1(), env = { DB, ADMIN_TOKEN: KEY } as never;
  DB.raw.exec(`CREATE TABLE shipments ${SHIPMENTS}`);
  DB.raw.exec('CREATE TABLE IF NOT EXISTS apparel_designs (id TEXT PRIMARY KEY, reference TEXT NOT NULL UNIQUE, draft TEXT NOT NULL, updated TEXT NOT NULL, published TEXT)');
  const call = async (path: string, o: { method?: string; body?: unknown; auth?: string | null } = {}) => {
    const url = new URL(BASE + path), auth = o.auth === undefined ? KEY : o.auth;
    const r = await accounts(new Request(url, { method: o.method || (o.body !== undefined ? 'POST' : 'GET'), headers: { ...(o.body !== undefined ? { 'content-type': 'application/json' } : {}), ...(auth ? { authorization: `Bearer ${auth}` } : {}) }, ...(o.body !== undefined ? { body: JSON.stringify(o.body) } : {}) }), env, url);
    const pdf = (r.headers.get('content-type') || '').includes('pdf');
    return { status: r.status, headers: r.headers, data: (pdf ? await r.text() : await r.json()) as never as Record<string, never> & string };
  };
  const order = (n: number, o: { demo?: number; name?: string | null; lines?: BillLine[]; ship?: number } = {}) => {
    const id = `order-${String(n).padStart(6, '0')}-abcdef`, lines = o.lines || [{ name: 'Peach pois', detail: 'Bleu nuit · AT-000003-02', unit: 'm' as const, qty: 200 + n, unitPriceMinor: 480, totalMinor: Math.round((480 * (200 + n)) / 100) }];
    const ship = o.ship ?? 692, sub = lines.reduce((a, l) => a + l.totalMinor, 0);
    DB.raw.prepare('INSERT INTO shipments (id, number, created_at, service, country, postcode, city, grams, ship_minor, free, name, line1, bill, demo) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?)')
      .run(id, `LN-2612-${String(n).padStart(4, '0')}`, new Date().toISOString(), 'home', 'FR', '75011', 'Paris', 300, ship, o.name === undefined ? `Cliente ${n}` : o.name, '1 rue du Test', JSON.stringify({ lines, subtotalMinor: sub, shippingMinor: ship, vatBp: 2000, totalMinor: sub + ship }), o.demo ?? 0);
    return id;
  };
  return { DB, call, order };
};
const YEAR = new Date().toISOString().slice(0, 4);

test('T-A6 fifty orders at once: numbers 0001 to 0050, no gap, no twin; one order keeps its number', async (t) => {
  useSeller(SELLER); t.after(() => useSeller(null));
  const { DB, call, order } = await mk();
  assert.equal((await call('/api/admin/accounts', { auth: null })).status, 401, 'the accounts are the owner’s');
  assert.equal((await call('/api/admin/invoices', { body: { order: 'order-000001-abcdef' }, auth: 'wrong-key-wrong-key-wrong-key-00' })).status, 401);
  const ids = Array.from({ length: 50 }, (_, i) => order(i + 1));
  const res = await Promise.all(ids.map(id => call('/api/admin/invoices', { body: { order: id, payment: 'card' } })));
  assert.ok(res.every(r => r.status === 201), 'every order got its invoice');
  const numbers = res.map(r => (r.data.invoice as { number: string }).number).sort();
  assert.deepEqual(numbers, Array.from({ length: 50 }, (_, i) => `AT-${YEAR}-${String(i + 1).padStart(4, '0')}`), 'sequential, no gap');
  assert.equal(new Set(numbers).size, 50, 'no twin');
  // asking again (twice at once) gives the same paper, not a new number
  const again = await Promise.all([call('/api/admin/invoices', { body: { order: ids[6] } }), call('/api/admin/invoices', { body: { order: ids[6], payment: 'cash' } })]);
  assert.ok(again.every(r => r.status === 200 && r.data.created === false));
  assert.equal((again[0].data.invoice as { number: string }).number, (res[6].data.invoice as { number: string }).number);
  assert.equal((again[1].data.invoice as { payment: string }).payment, 'card', 'an issued invoice is never rewritten');
  assert.equal((DB.raw.prepare('SELECT count(*) AS n FROM invoices').get() as { n: number }).n, 50);
  // the next one continues the series
  const next = await call('/api/admin/invoices', { body: { order: order(51), payment: 'transfer' } });
  assert.equal((next.data.invoice as { number: string }).number, `AT-${YEAR}-0051`);
  // each invoice entered its sale once in the owner's account, excl. VAT
  const acc = (await call('/api/admin/accounts')).data as unknown as { entries: { id: string; kind: string; amountMinor: number; ref: string }[]; invoices: { number: string; htMinor: number; vatMinor: number; ttcMinor: number }[]; vat: { month: string; invoices: number; htMinor: number; vatMinor: number; ttcMinor: number }[]; summary: { salesMinor: number }; orders: unknown[] };
  const sales = acc.entries.filter(e => e.kind === 'sale');
  assert.equal(sales.length, 51);
  assert.equal(new Set(sales.map(s => s.ref)).size, 51);
  assert.equal(acc.summary.salesMinor, acc.invoices.reduce((a, i) => a + i.htMinor, 0), 'sales of the owner’s account = the invoices excl. VAT');
  // the monthly VAT table is the sum of the invoices
  assert.equal(acc.vat.length, 1);
  assert.deepEqual([acc.vat[0].invoices, acc.vat[0].htMinor, acc.vat[0].vatMinor, acc.vat[0].ttcMinor], [51, ...(['htMinor', 'vatMinor', 'ttcMinor'] as const).map(k => acc.invoices.reduce((a, i) => a + i[k], 0))]);
  assert.ok(acc.invoices.every(i => i.htMinor + i.vatMinor === i.ttcMinor));
  assert.equal(acc.orders.length, 0, 'no order is left without its invoice');
});

test('T-A6 the kept paper is reprinted as issued; Stripe test orders have their own series; refusals are honest', async (t) => {
  useSeller(SELLER); t.after(() => useSeller(null));
  const { DB, call, order } = await mk();
  DB.raw.prepare('INSERT INTO apparel_designs (id, reference, draft, updated) VALUES (?, ?, ?, ?)').run('d3', 'AT-000003', JSON.stringify({ costMinor: 150 }), '2026-12-01');
  const real = order(1, { lines: [{ name: 'Peach pois', detail: 'Bleu nuit · AT-000003-02', unit: 'm', qty: 300, unitPriceMinor: 480, totalMinor: 1440 }, { name: 'Peach fleurs', detail: 'Rose · AT-000009-01', unit: 'm', qty: 100, unitPriceMinor: 480, totalMinor: 480 }] });
  const demo = order(2, { demo: 1 }), demo2 = order(3, { demo: 1 }), erased = order(4, { name: null });
  const a = await call('/api/admin/invoices', { body: { order: demo } }), b = await call('/api/admin/invoices', { body: { order: real, payment: 'transfer' } }), c = await call('/api/admin/invoices', { body: { order: demo2 } });
  assert.equal((a.data.invoice as { number: string }).number, `DEMO-${YEAR}-0001`);
  assert.equal((b.data.invoice as { number: string }).number, `AT-${YEAR}-0001`, 'a demonstration never takes a real number');
  assert.equal((c.data.invoice as { number: string }).number, `DEMO-${YEAR}-0002`);
  const acc = (await call('/api/admin/accounts')).data as unknown as { entries: { kind: string; cogsMinor: number; note?: string; amountMinor: number }[]; vat: { invoices: number }[]; invoices: unknown[]; orders: { id: string }[] };
  assert.equal(acc.entries.length, 1, 'only the real invoice is a sale');
  assert.equal(acc.entries[0].cogsMinor, 450, '3 m at 1,50 € purchase price; the fabric without a purchase price counts 0');
  assert.match(acc.entries[0].note || '', /purchase price missing/);
  assert.equal(acc.vat[0].invoices, 1, 'the VAT table counts real invoices only');
  assert.equal(acc.invoices.length, 3);
  assert.deepEqual(acc.orders.map(o => o.id), [erased], 'the order still without invoice is listed');
  // the PDF, in French and in English, comes from what was kept
  const pdf = await call(`/api/admin/invoices/AT-${YEAR}-0001.pdf`);
  assert.equal(pdf.status, 200);
  assert.match(pdf.headers.get('content-type') || '', /application\/pdf/);
  assert.match(pdf.headers.get('cache-control') || '', /no-store/);
  assert.ok(pdf.data.includes(`(N\\260 AT-${YEAR}-0001) Tj`) && pdf.data.includes('(Pay\\351 par virement) Tj') && pdf.data.includes('(Cliente 1) Tj'));
  assert.ok((await call(`/api/admin/invoices/AT-${YEAR}-0001.pdf?lang=en`)).data.includes('(INVOICE) Tj'));
  // changing the order afterwards (or the VAT setting) does not change the paper
  DB.raw.prepare('UPDATE shipments SET name = ?, bill = ? WHERE id = ?').run('Autre nom', JSON.stringify({ lines: [], totalMinor: 0 }), real);
  assert.equal((await call('/api/admin/accounts/settings', { body: { vatBp: 550 } })).status, 200);
  const kept = (await call(`/api/admin/invoices/AT-${YEAR}-0001`)).data.invoice as unknown as { buyer: { name: string }; vatBp: number; ttcMinor: number; number: string };
  assert.deepEqual([kept.buyer.name, kept.vatBp, kept.ttcMinor, kept.number], ['Cliente 1', 2000, 1440 + 480 + 692, `AT-${YEAR}-0001`]);
  assert.ok((await call(`/api/admin/invoices/DEMO-${YEAR}-0001.pdf`)).data.includes('(TEST STRIPE - NON VALABLE) Tj'));
  // a real invoice needs the seller's legal facts and the payment method: refused, never invented
  const fresh = order(5), test5 = order(6, { demo: 1 });
  // owner, 20 Dec 2026: no refusal for missing legal identity rows any more (they are left out, never invented)
  assert.equal(((await call('/api/admin/invoices', { body: { order: test5 } })).data.invoice as { number: string }).number, `DEMO-${YEAR}-0003`, 'a Stripe test order needs neither');
  useSeller(SELLER);
  const noPay = await call('/api/admin/invoices', { body: { order: fresh } });
  assert.deepEqual([noPay.status, noPay.data.error], [409, 'payment-method-missing']);
  assert.equal((DB.raw.prepare("SELECT count(*) AS n FROM invoices WHERE series = 'AT'").get() as { n: number }).n, 1, 'no number was taken by a refusal');
  // refusals
  assert.equal((await call('/api/admin/invoices', { body: { order: 'no-such-order-0000' } })).status, 404);
  assert.equal((await call('/api/admin/invoices', { body: { order: '!' } })).status, 400);
  const gone = await call('/api/admin/invoices', { body: { order: erased } });
  assert.equal(gone.status, 409);
  assert.match(String(gone.data.error), /erased/);
  assert.equal((await call(`/api/admin/invoices/AT-${YEAR}-0099.pdf`)).status, 404);
  assert.equal((await call(`/api/admin/invoices/AT-${YEAR}-0001.pdf`, { auth: null })).status, 401);
  // a sale cannot be reversed by hand: an invoice is corrected by a credit note
  const rev = await call(`/api/admin/accounts/entries/sale-AT-${YEAR}-0001/reverse`, { body: {} });
  assert.equal(rev.status, 409);
  assert.match(String(rev.data.error), /credit note/);
});
