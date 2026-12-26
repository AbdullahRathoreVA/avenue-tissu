// Delivery and printing, pure parts: the free-delivery rule (only full-price articles count), the price table (weight
// band and date), parcel weight, Code 128 (patterns, check symbol, code sets), Colissimo numbers and GeoLabel with their
// check digit (and a scanner set to the wrong keyboard), the PDF writer's file structure and the three documents.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as S from '../src/core/shipping.ts';
import { parseScan, colissimoKey, s10Key, cleanTracking } from '../src/core/parcel-codes.ts';
import { Pdf, code128Values, code128Modules, code128Decode, CODE128, winAnsi, printable, textWidth } from '../src/core/pdf.ts';
import { labelPdf, billPdf, ticketPdf, testPdf, euro, paris, senderReady, boxPdf, renderDocs, paperOf, STICKER_FORMATS, type BoxDoc } from '../src/core/documents.ts';
import { decodeRow, decodeImage, valuesToText, runs } from '../src/core/scan128.ts';
import fr from '../src/i18n/fr.ts';
import { makeT } from '../src/core/i18n.ts';
import { BRAND } from '../src/config/brand.ts';

const set = S.DEFAULT_SETTINGS, P = S.SEED_PRICES, day = '2026-12-01';
const opts = (country: string, grams: number, full: number, d = day, postcode = '75011') => S.deliveryOptions({ country, postcode, grams, fullPriceMinor: full, day: d }, set, P);
const price = (o: S.DeliveryOption[], s: string) => o.find(x => x.service === s)?.priceMinor;

test('free delivery counts full-price articles only; sale lines never count', () => {
  const lines = [{ totalMinor: 6000 }, { totalMinor: 5000, onSale: true }];
  assert.equal(S.fullPriceTotal(lines), 6000);
  assert.equal(S.freeMissing(set, S.fullPriceTotal(lines)), 2000);
  // 110 € basket, only 60 € at full price: not free
  assert.equal(price(opts('FR', 800, S.fullPriceTotal(lines)), 'home'), 959);
  // threshold edges: 79,99 € pays, 80,00 € is free, on home and relay but not with signature
  assert.equal(price(opts('FR', 800, 7999), 'home'), 959);
  const at = opts('FR', 800, 8000);
  assert.deepEqual([price(at, 'home'), price(at, 'relay'), price(at, 'home_signature')], [0, 0, 1289]);
  assert.equal(at.find(o => o.service === 'home')!.regularMinor, 959);
  // a product in an offer or marked down by hand is "on sale"
  assert.equal(S.onSale({ priceMinor: 300, offer: { id: 'bf', pct: 20 } }), true);
  assert.equal(S.onSale({ priceMinor: 300, compareAtMinor: 400 }), true);
  assert.equal(S.onSale({ priceMinor: 300 }), false);
  assert.equal(S.freeMissing(set, 9000), 0);
});

test('free delivery covers metropolitan France only by default; the owner switches it, a broken basket never gets it', () => {
  assert.equal(price(opts('BE', 800, 20000), 'home_signature'), 1939);
  assert.equal(opts('FR', 800, 20000, day, '97110').length, 0, 'overseas: no online price');
  assert.equal(S.zoneOf('FR', '20000'), 'FR', 'Corsica is metropolitan');
  assert.equal(S.zoneOf('GB'), null);
  const off = { ...set, free: { ...set.free, on: false } };
  assert.equal(S.deliveryOptions({ country: 'FR', grams: 800, fullPriceMinor: 20000, day }, off, P)[0].priceMinor, 959);
  const be = { ...set, free: { ...set.free, countries: ['FR', 'BE'], services: ['home', 'relay', 'home_signature'] as S.Service[] } };
  assert.equal(S.deliveryOptions({ country: 'BE', grams: 800, fullPriceMinor: 8000, day }, be, P)[0].priceMinor, 0);
  assert.equal(S.deliveryOptions({ country: 'FR', grams: 800, fullPriceMinor: 20000, ok: false, day }, set, P)[0].priceMinor, 959);
});

test('price table: smallest weight band that holds the parcel, the newest row that has started', () => {
  assert.equal(price(opts('FR', 250, 0), 'home'), 549);
  assert.equal(price(opts('FR', 251, 0), 'home'), 759);
  assert.equal(price(opts('FR', 2001, 0), 'home'), 1739);
  assert.equal(price(opts('FR', 4990, 0), 'relay'), 1669);
  assert.equal(price(opts('FR', 5010, 0), 'relay'), undefined, 'relay stops at 5 kg');
  assert.equal(opts('FR', 30010, 0).length, 0, 'over 30 kg: no online price');
  assert.equal(price(opts('DE', 300, 0), 'home_signature'), 1499, 'abroad the first band is 500 g');
  assert.equal(price(opts('FR', 250, 0, '2026-12-31'), 'home'), 549);
  assert.equal(price(opts('FR', 250, 0, '2027-01-01'), 'relay'), 509, '2027 grid from 1 January');
  assert.equal(price(opts('FR', 3000, 0, '2027-01-01'), 'home'), 1739, 'a band without a 2027 row keeps its 2026 price');
  assert.equal(S.fromPrice(P, 'FR', day), 479);
  // order of services follows the owner's setting
  assert.deepEqual(opts('FR', 800, 0).map(o => o.service), ['home', 'relay', 'home_signature']);
  assert.deepEqual(opts('BE', 800, 0).map(o => o.service), ['home_signature']);
});

test('parcel weight: g/m² × width when known, the owner estimate otherwise, plus packaging', () => {
  assert.deepEqual(S.parcelWeight([{ unit: 'm', qty: 250, gsm: 120, widthCm: 140 }], set), { grams: 570, estimated: false }); // 150 + 420
  assert.deepEqual(S.parcelWeight([{ unit: 'm', qty: 300 }], set), { grams: 750, estimated: true }); // 150 + 3 × 200
  assert.deepEqual(S.parcelWeight([{ unit: 'piece', qty: 2 }, { unit: 'm', qty: 105, gsm: 95, widthCm: 110 }], set), { grams: 320, estimated: true }); // 150 + 60 + 109.7, rounded up
  assert.equal(S.parcelWeight([], { ...set, packagingGrams: 0 }).grams, 10);
});

test('owner settings and price rows are checked before they are stored', () => {
  const s = S.cleanSettings({ free: { on: true, thresholdMinor: -5, countries: ['fr', 'XX', 'BE'], services: ['home', 'drone'] }, services: [], gramsPerMetre: 99999 }, ['FR', 'BE']);
  assert.deepEqual(s.free, { on: true, thresholdMinor: 0, countries: ['FR', 'BE'], services: ['home'], rule: 'full-price-lines' });
  assert.equal(S.cleanSettings({ free: { rule: 'all-full-price' } }, ['FR']).free.rule, 'all-full-price');
  assert.equal(S.cleanSettings({ free: { rule: 'anything' } }, ['FR']).free.rule, 'full-price-lines');
  assert.deepEqual(s.services, ['home'], 'at least one service stays on');
  assert.equal(s.gramsPerMetre, 5000);
  assert.deepEqual(S.cleanSettings(undefined, ['FR']), S.DEFAULT_SETTINGS);
  assert.deepEqual(S.cleanRow({ service: 'relay', zone: 'fr', maxGrams: '500', priceMinor: 689, validFrom: '2026-01-01', note: '<b>x</b>' }), { service: 'relay', zone: 'FR', maxGrams: 500, priceMinor: 689, validFrom: '2026-01-01', note: 'bx/b' });
  assert.equal(S.cleanRow({ service: 'relay', zone: 'FR', maxGrams: 500, priceMinor: 1.5, validFrom: '2026-01-01' }), null);
  assert.equal(S.cleanRow({ service: 'drone', zone: 'FR', maxGrams: 500, priceMinor: 100, validFrom: '2026-01-01' }), null);
  assert.equal(S.cleanRow({ service: 'home', zone: 'FR', maxGrams: 500, priceMinor: 100, validFrom: '2026-13-01' }), null);
});

test('Code 128: the 107 patterns, the check symbol and the code sets', () => {
  assert.equal(CODE128.length, 107);
  CODE128.forEach((p, i) => assert.equal([...p].reduce((a, b) => a + Number(b), 0), i === 106 ? 13 : 11, `symbol ${i}`));
  assert.deepEqual([CODE128[0], CODE128[103], CODE128[104], CODE128[105], CODE128[106]], ['212222', '211412', '211214', '211232', '2331112']);
  // worked by hand: Start B, T E S T -, Code C, 12 34 56; check (104 + 1×52 + 2×37 + 3×51 + 4×52 + 5×13 + 6×99 + 7×12 + 8×34 + 9×56) mod 103 = 50
  assert.deepEqual(code128Values('TEST-123456'), [104, 52, 37, 51, 52, 13, 99, 12, 34, 56, 50, 106]);
  assert.deepEqual(code128Values('123456'), [105, 12, 34, 56, 44, 106]);
  for (const s of ['LN-2612-0188', 'LN-2612-0188-2', 'TEST-123456', '12345', 'A1234567B', '%0010000119V0000148195226250']) assert.equal(code128Decode(code128Modules(s)), s, s);
  const m = code128Modules('LN-2612-0188');
  assert.equal(m.reduce((a, b) => a + b, 0) % 11, 2, 'symbols of 11 modules plus the 13-module stop');
  const broken = [...m]; [broken[7], broken[8]] = [broken[8], broken[7]];
  assert.throws(() => code128Decode(broken));
  assert.throws(() => code128Values('é'));
});

test('Colissimo numbers: check digit, GeoLabel, international numbers, and a scanner on the wrong keyboard', () => {
  // La Poste's worked example: 0000148195 → key 2, ID13 9V00001481952
  assert.equal(colissimoKey('0000148195'), 2);
  assert.deepEqual(parseScan('%0010000119V0000148195226250'), { kind: 'carrier', tracking: '9V00001481952', product: '9V', source: 'geolabel', postcode: '10000', service: '226', country: '250', garbled: false });
  assert.equal(parseScan('9V00001481952').kind, 'carrier');
  assert.deepEqual(parseScan('9V00001481953'), { kind: 'unknown', text: '9V00001481953', reason: 'check', garbled: false });
  assert.equal(s10Key('12345678'), 5);
  assert.equal(cleanTracking(' cp123456785fr '), 'CP123456785FR');
  assert.equal(cleanTracking('CP123456784FR'), null);
  assert.deepEqual(parseScan('LN-2612-0188'), { kind: 'order', code: 'LN-2612-0188', garbled: false });
  assert.deepEqual(parseScan('TEST-093012\r\n'), { kind: 'order', code: 'TEST-093012', garbled: false });
  assert.equal(parseScan('hello').kind, 'unknown');
  assert.equal(parseScan('   ').kind, 'unknown');
  // a US-keyboard scanner on a French AZERTY computer types digits as &é"'(-è_çà
  const qwertyOnAzerty = (s: string) => [...s].map(c => ({ '1': '&', '2': 'é', '3': '"', '4': "'", '5': '(', '6': '-', '7': 'è', '8': '_', '9': 'ç', '0': 'à', '-': ')', '%': '5', A: 'Q', Q: 'A', Z: 'W', W: 'Z', M: '?' } as Record<string, string>)[c] ?? c).join('');
  assert.deepEqual(parseScan(qwertyOnAzerty('LN-2612-0188')), { kind: 'order', code: 'LN-2612-0188', garbled: true });
  const geo = parseScan(qwertyOnAzerty('%0010000116A0000148195226250'));
  assert.equal(geo.kind === 'carrier' && geo.tracking, '6A00001481952');
  assert.equal(geo.garbled, true);
});

const pdfCheck = (s: string) => {
  assert.ok(s.startsWith('%PDF-1.4\n') && s.endsWith('%%EOF\n'));
  assert.ok(/^[\x09\x0a\x0d\x20-\x7e]*$/.test(s), 'plain ASCII');
  const start = Number(/startxref\n(\d+)\n%%EOF\n$/.exec(s)![1]);
  assert.equal(s.slice(start, start + 4), 'xref');
  const [, count] = /xref\n0 (\d+)\n/.exec(s.slice(start))!;
  const entries = s.slice(start).split('\n').slice(3, 2 + Number(count));
  entries.forEach((e, i) => { assert.equal(e.length, 19); assert.ok(s.startsWith(`${i + 1} 0 obj\n`, Number(e.slice(0, 10))), `object ${i + 1}`); });
  for (const m of s.matchAll(/<< \/Length (\d+) >>\nstream\n/g)) assert.equal(s.slice(m.index! + m[0].length + Number(m[1]), m.index! + m[0].length + Number(m[1]) + 10), '\nendstream');
  return Number(/\/Count (\d+)/.exec(s)![1]);
};

test('the PDF writer makes a valid file: header, objects at their xref offsets, stream lengths, WinAnsi text', () => {
  const p = new Pdf('Essai (1)').page(100, 150);
  p.text('Zoë paie 12,40 € « œuvre »', 5, 20, { size: 10 });
  p.rect(5, 30, 20, 10, { fill: [1, 0, 0], stroke: [0, 0, 0] });
  p.code128('LN-2612-0188', 50, 50, { center: true });
  const s = p.toString();
  assert.equal(pdfCheck(s), 1);
  assert.match(s, /\/MediaBox \[0 0 283\.46 425\.2\]/);
  assert.ok(s.includes('(Zo\\353 paie 12,40 \\200 \\253 \\234uvre \\273) Tj'), 'WinAnsi octal escapes');
  assert.ok(s.includes('/Title (Essai \\(1\\))'));
  assert.deepEqual(winAnsi('é€œ '), [233, 128, 156, 160]);
  assert.deepEqual(winAnsi('Łódź'), [76, 243, 100, 122]);
  assert.equal(printable('Zoë Œuvre'), true);
  assert.equal(printable('محمد'), false);
  assert.ok(Math.abs(textWidth('Hello', 10) - 22.78) < 0.01);
});

const t = makeT(fr, fr);
const sender = { name: 'Avenue Tissu', line1: '1 rue Test', postcode: '69003', city: 'Lyon', country: 'France' };
const to = { name: 'Camille Lefèvre', line1: '5 rue du Tissu', postcode: '75011', city: 'Paris', country: 'FR', countryName: 'France', phone: '0611223344' };
test('the three documents: label with the order barcode, bill with its totals, ticket with design and colour numbers', () => {
  const label = labelPdf({ brand: 'Avenue Tissu', number: 'LN-2612-0188', service: 'relay', createdAt: '2026-12-01T09:42:00Z', grams: 850, estimated: true, sender: null, to: { ...to, relay: 'Tabac de la Mairie' }, demo: true });
  assert.equal(pdfCheck(label), 1);
  assert.ok(label.includes('(Camille Lef\\350vre) Tj') && label.includes('(POINT RELAIS) Tj') && label.includes('Poids estim\\351 : 0,85 kg'));
  // no sender saved yet: the shop's name and e-mail, never a blank to fill in
  assert.ok(label.includes('(Avenue Tissu) Tj') && label.includes(`(${BRAND.email}) Tj`) && !/compl\\351ter|COMPL/.test(label));
  const bill = billPdf({ brand: 'Avenue Tissu', number: 'LN-2612-0188', createdAt: '2026-12-01T09:42:00Z', seller: sender, buyer: to, service: 'home', lines: [{ name: 'Peach', unit: 'm', qty: 250, unitPriceMinor: 300, totalMinor: 750 }], subtotalMinor: 750, discountMinor: 0, shippingMinor: 759, vatBp: 2000, vatMinor: 251, totalMinor: 1509, demo: true }, t);
  assert.equal(pdfCheck(bill), 1);
  for (const x of ['(FACTURE) Tj', '(N\\260 F-2612-0188) Tj', '(15,09\\240\\200) Tj', '(dont TVA 20 %) Tj', '(Paiement de test Stripe : aucune vente r\\351elle.) Tj']) assert.ok(bill.includes(x), x);
  assert.ok(!/d\\351monstration/i.test(bill));
  const many = billPdf({ brand: 'L', number: 'LN-2612-0189', createdAt: '2026-12-01T09:42:00Z', seller: null, buyer: to, service: 'home', lines: Array.from({ length: 20 }, () => ({ name: 'x', detail: 'y', unit: 'm' as const, qty: 100, unitPriceMinor: 300, totalMinor: 300 })), subtotalMinor: 9000, discountMinor: 0, shippingMinor: 0, shippingFree: true, vatBp: 2000, vatMinor: 1500, totalMinor: 9000, demo: false }, t);
  assert.equal(pdfCheck(many), 2);
  assert.ok(many.includes('(2 / 2) Tj') && !many.includes('test Stripe'));
  const ticket = ticketPdf({ brand: 'Avenue Tissu', number: 'LN-2612-0188', createdAt: '2026-12-01T09:42:00Z', shipBy: '2026-12-01T16:00:00Z', service: 'home', who: 'Camille L.', postcode: '75011', city: 'Paris', country: 'FR', demo: false, lines: [{ name: 'Peach', colour: 'Léopard', hex: '#C49A6C', design: '33062', colourNo: '04', unit: 'm', qty: 250, widthCm: 110 }] });
  assert.equal(pdfCheck(ticket), 1);
  for (const x of ['DESSIN 33062', 'COLORIS 04', '(COUPER 2,50 m) Tj', 'mardi 1 d\\351cembre avant 17:00']) assert.ok(ticket.includes(x), x);
  assert.equal(pdfCheck(testPdf('label', 'PC', 'Zebra', '2026-12-01T09:00:00Z')), 1);
  assert.equal(pdfCheck(testPdf('office', 'PC', '', '2026-12-01T09:00:00Z')), 1);
  assert.equal(senderReady({ ...sender, city: ' ' }), false);
});

test('French money and Paris time without Intl', () => {
  assert.equal(euro(123456), '1 234,56 €');
  assert.equal(euro(-50), '-0,50 €');
  assert.deepEqual([paris('2026-12-01T09:42:00Z').h, paris('2026-07-15T15:00:00Z').h], [10, 17]);
  assert.deepEqual([paris('2026-03-29T00:59:00Z').h, paris('2026-03-29T01:00:00Z').h], [1, 3]);
  assert.deepEqual([paris('2026-10-25T00:59:00Z').h, paris('2026-10-25T01:00:00Z').h], [2, 2]);
});

// ---------- Project Omega, package A (T-A4): delivery by parcel weight, on the shop's own Expéditions Pro grid ----------
const PRO = S.EXPEDITIONS_PRO_PRICES, proSet: S.DeliverySettings = { ...S.DEFAULT_SETTINGS, free: { ...S.DEFAULT_SETTINGS.free, on: false }, packaging: S.PRO_PACKAGING };
const proPrice = (service: S.Service, grams: number, d = '2026-12-03') => S.priceRow(PRO, service, 'FR', grams, d)?.priceMinor ?? null;

test('T-A4: the grid is the account price excl. VAT times 1.2, to the cent, upper value of each band', () => {
  assert.equal(PRO.length, 18);
  // hand-computed from the grid read on 2 Dec 2026: HT × 1.2
  const expected: Record<string, number[]> = { home: [823, 928, 1122, 1258, 1378, 1624], home_signature: [948, 1052, 1248, 1384, 1505, 1750], relay: [577, 599, 634, 737, 865, 1314] };
  for (const s of S.SERVICES) assert.deepEqual(PRO.filter(r => r.service === s).map(r => r.priceMinor), expected[s], s);
  assert.deepEqual(PRO.filter(r => r.service === 'relay').map(r => r.maxGrams), [250, 500, 1000, 2000, 3000, 5000]);
  assert.equal(S.withVat(686), 823);
  assert.equal(S.withVat(499), 599, '5.988 rounds to 5.99');
  assert.ok(PRO.every(r => r.zone === 'FR' && r.validFrom === '2026-12-02' && /^pro-/.test(r.id)));
  assert.equal(proPrice('home', 100, '2026-12-01'), null, 'not in force before the day it was read');
});

test('T-A4: band edges, one gram each side', () => {
  for (const [edge, at, above] of [[250, 577, 599], [500, 599, 634], [1000, 634, 737], [2000, 737, 865], [3000, 865, 1314]] as const) {
    assert.equal(proPrice('relay', edge - 1), at, `${edge - 1} g`);
    assert.equal(proPrice('relay', edge), at, `${edge} g`);
    assert.equal(proPrice('relay', edge + 1), above, `${edge + 1} g`);
  }
  assert.equal(proPrice('relay', 5000), 1314);
  assert.equal(proPrice('relay', 5001), null, 'above the grid: no price, the option is not offered');
  assert.equal(proPrice('home', 1), 823);
});

test('T-A4: twenty baskets, weight and price worked out by hand (weighed fabric, bag up to 1 kg of cloth, box above)', () => {
  // [metres of a 50 g/m fabric, metres of a 180 g/m fabric, expected parcel grams, relay, home]; packaging 60 g (bag) or 250 g (box)
  const cases: [number, number, number, number, number][] = [
    [0.5, 0, 90, 577, 823], [1, 0, 110, 577, 823], [2, 0, 160, 577, 823], [3, 0, 210, 577, 823], [3.8, 0, 250, 577, 823],
    [3.9, 0, 260, 599, 928], [5, 0, 310, 599, 928], [8.8, 0, 500, 599, 928], [8.9, 0, 510, 634, 1122], [10, 0, 560, 634, 1122],
    [18.8, 0, 1000, 634, 1122], [18.9, 0, 1010, 737, 1258], [20, 0, 1060, 737, 1258], [20.1, 0, 1260, 737, 1258], [35, 0, 2000, 737, 1258],
    [40, 0, 2250, 865, 1378], [0, 1, 240, 577, 823], [0, 5, 960, 634, 1122], [2, 5.5, 1340, 737, 1258], [10, 10, 2550, 865, 1378],
  ];
  assert.equal(cases.length, 20);
  for (const [light, heavy, grams, relay, home] of cases) {
    const lines: S.BasketLine[] = [...(light ? [{ unit: 'm' as const, qty: Math.round(light * 100), weightGm: 50, totalMinor: Math.round(light * 300) }] : []), ...(heavy ? [{ unit: 'm' as const, qty: Math.round(heavy * 100), weightGm: 180, totalMinor: Math.round(heavy * 900) }] : [])];
    const d = S.basketDelivery(lines, { country: 'FR', postcode: '75011' }, '2026-12-03', { settings: proSet, prices: PRO });
    assert.equal(d.grams, grams, `${light} m + ${heavy} m: grams`);
    assert.equal(d.estimated, false, 'every line was weighed');
    assert.equal(d.options.find(o => o.service === 'relay')?.priceMinor, relay, `${light} m + ${heavy} m: relay`);
    assert.equal(d.options.find(o => o.service === 'home')?.priceMinor, home, `${light} m + ${heavy} m: home`);
  }
});

test('weight of a line: the weighed grams per metre first, then g/m² × width, then the default (marked estimated)', () => {
  const s = { gramsPerMetre: 200, gramsPerPiece: 30, packagingGrams: 150 };
  assert.deepEqual(S.parcelWeight([{ unit: 'm', qty: 200, weightGm: 50, gsm: 300, widthCm: 150 }], s), { grams: 250, estimated: false });
  assert.deepEqual(S.parcelWeight([{ unit: 'm', qty: 200, gsm: 100, widthCm: 110 }], s), { grams: 370, estimated: false });
  assert.deepEqual(S.parcelWeight([{ unit: 'm', qty: 200 }], s), { grams: 550, estimated: true });
  assert.deepEqual(S.parcelWeight([{ unit: 'm', qty: 200, weightGm: 50 }], { ...s, packaging: S.PRO_PACKAGING }), { grams: 160, estimated: false });
  assert.equal(S.packagingFor(1000, { packagingGrams: 150, packaging: S.PRO_PACKAGING }), 60);
  assert.equal(S.packagingFor(1001, { packagingGrams: 150, packaging: S.PRO_PACKAGING }), 250);
  assert.equal(S.packagingFor(5000, { packagingGrams: 150 }), 150, 'without the bag-or-box setting the flat value stays');
});

test('one row set per country: its own rows win over the EU rows, service by service; France is untouched', () => {
  const rows: S.PriceRow[] = [...S.SEED_PRICES, { id: 'be-1', service: 'home_signature', zone: 'BE', maxGrams: 2000, priceMinor: 1100, validFrom: '2026-12-01' }];
  const q = (country: string) => S.deliveryOptions({ country, postcode: '1000', grams: 400, fullPriceMinor: 0, day: '2026-12-03' }, S.DEFAULT_SETTINGS, rows).find(o => o.service === 'home_signature')?.priceMinor;
  assert.equal(q('BE'), 1100);
  assert.equal(q('DE'), 1499, 'a country without its own rows keeps the zone price');
  assert.equal(S.cleanRow({ service: 'home', zone: 'be', maxGrams: 500, priceMinor: 990, validFrom: '2026-12-03' })?.zone, 'BE');
  assert.equal(S.cleanRow({ service: 'home', zone: 'US', maxGrams: 500, priceMinor: 990, validFrom: '2026-12-03' }), null, 'only countries of the delivery zone');
  assert.equal(S.deliveryOptions({ country: 'FR', postcode: '97400', grams: 400, fullPriceMinor: 0, day: '2026-12-03' }, S.DEFAULT_SETTINGS, [...S.SEED_PRICES, ...PRO]).length, 0, 'overseas has no row: never priced as mainland');
});

test('C2: the public document carries confirmed only when the owner ticked it; settings keep the packaging', () => {
  const doc = { settings: { ...S.DEFAULT_SETTINGS, packaging: { bagGrams: 70, boxGrams: 300, boxFromGrams: 900 } }, prices: S.SEED_PRICES };
  assert.equal(S.cleanPublic(doc, ['FR']).confirmed, undefined);
  assert.equal(S.cleanPublic({ ...doc, confirmed: 'yes' }, ['FR']).confirmed, undefined);
  assert.equal(S.cleanPublic({ ...doc, confirmed: true }, ['FR']).confirmed, true);
  assert.deepEqual(S.cleanPublic(doc, ['FR']).settings.packaging, { bagGrams: 70, boxGrams: 300, boxFromGrams: 900 });
  assert.equal(S.cleanSettings({}, ['FR']).packaging, undefined, 'absent stays absent');
});
