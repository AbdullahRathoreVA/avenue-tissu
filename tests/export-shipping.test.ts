// Delivery outside the European Union (owner, 20-22 Dec 2026: « we will ship to Saudi Arabia, no problem; La Poste offers
// it », and the other countries the site speaks to). Only where Colissimo International delivers, at La Poste's public
// Colissimo International tariff (laposte.fr/tarif-colissimo, read on 22 Dec 2026), never a made-up price. The sale is an
// export: the same price, no French VAT (art. 262 I du CGI), the exemption named on every paper, and the buyer told in
// their language that duties and local taxes may be asked on delivery (Code de la consommation L221-5).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as S from '../src/core/shipping.ts';
import { MARKETS, market, isExport, EXPORT_VAT_NOTE } from '../src/config/markets.ts';
import { DELIVERY_COUNTRIES } from '../src/core/atelier.ts';
import { inCountry } from '../src/core/countries.ts';
import { buildInvoice, parseInvoice, invoicePdf } from '../src/core/invoice-doc.ts';
import { billPdf, type BillDoc } from '../src/core/documents.ts';
import { archiveText, type ArchiveDoc } from '../src/core/order-archive.ts';
import { orderMail, type MailFacts } from '../src/worker/order-mail.ts';
import { makeT } from '../src/core/i18n.ts';
import type { Lang } from '../src/core/types.ts';
import fr from '../src/i18n/fr.ts';
import en from '../src/i18n/en.ts';
import de from '../src/i18n/de.ts';
import es from '../src/i18n/es.ts';
import it from '../src/i18n/it.ts';
import ar from '../src/i18n/ar.ts';

const DICTS = { fr, en, de, es, it, ar } as unknown as Record<Lang, Record<string, string>>;
const LANGS = Object.keys(DICTS) as Lang[];
const EXPORTS = ['AE', 'CH', 'JO', 'LB', 'MA', 'OM', 'QA', 'SA', 'TN'];
const opts = (country: string, grams: number, day = '2026-12-22', prices = S.SEED_PRICES, postcode = '') =>
  S.deliveryOptions({ country, postcode, grams, fullPriceMinor: 5000, day }, S.DEFAULT_SETTINGS, prices);
const home = (o: S.DeliveryOption[]) => o.find(x => x.service === 'home')?.priceMinor;

test('zones: the Gulf, Jordan and Lebanon in La Poste zone C, Morocco and Tunisia in zone B, Switzerland with the EU', () => {
  for (const c of ['SA', 'AE', 'QA', 'OM', 'JO', 'LB']) assert.equal(S.zoneOf(c), 'C', c);
  for (const c of ['MA', 'TN']) assert.equal(S.zoneOf(c), 'B', c);
  assert.equal(S.zoneOf('CH'), 'EU', 'Switzerland: La Poste « UE et Suisse » table');
  assert.equal(S.zoneOf('FR', '97100'), 'OM', 'French overseas keeps its zone');
  assert.equal(S.zoneOf('sa'), 'C', 'any case');
  for (const c of ['GB', 'US', 'KW', 'BH', 'EG', 'DZ', 'IQ', 'YE', 'CA']) assert.equal(S.zoneOf(c), null, `${c}: no delivery`);
});

test('Saudi Arabia is priced with La Poste’s public zone C tariff, by weight band and date', () => {
  assert.equal(home(opts('SA', 400)), 3519, 'up to 500 g: 35,19 €');
  assert.equal(home(opts('SA', 900)), 3919, 'up to 1 kg: 39,19 €');
  assert.equal(home(opts('SA', 1800)), 5399);
  assert.equal(home(opts('SA', 5000)), 7869);
  assert.equal(home(opts('SA', 20000)), 25689);
  assert.equal(opts('SA', 20001).length, 0, 'over 20 kg (the table ends there): no price, never a guess');
  assert.equal(home(opts('SA', 900, '2027-01-02')), 4129, 'the 2027 tariff from 1 January');
  assert.deepEqual(opts('SA', 900).map(o => o.service), ['home'], 'Colissimo Domicile International only: no pick-up point');
  assert.equal(opts('SA', 900)[0].zone, 'C');
  assert.equal(home(opts('AE', 4000)), 7869);
  assert.equal(home(opts('MA', 900)), 2839, 'zone B, 1 kg: 28,39 €');
  assert.equal(home(opts('TN', 900, '2027-03-01')), 2979);
  assert.equal(opts('CH', 900).find(o => o.service === 'home_signature')?.priceMinor, 1939, 'Switzerland: the EU and Switzerland table');
  assert.equal(opts('SA', 900)[0].free, false, 'free delivery stays France only by default');
});

test('Oman (OM) is zone C: never the French overseas rows, never own rows under the zone’s name', () => {
  const withOverseas = [...S.SEED_PRICES, { id: 'om-x', service: 'home', zone: 'OM', maxGrams: 30000, priceMinor: 1, validFrom: '2026-01-01' }] as S.PriceRow[];
  assert.equal(home(opts('OM', 900, '2026-12-22', withOverseas, '112')), 3919);
  // a country's own rows win over its zone's rows (the owner's own contract price for one country)
  const ownSa = [...S.SEED_PRICES, { id: 'sa-x', service: 'home', zone: 'SA', maxGrams: 2000, priceMinor: 3000, validFrom: '2026-12-01' }] as S.PriceRow[];
  assert.equal(home(opts('SA', 900, '2026-12-22', ownSa)), 3000);
  assert.equal(home(opts('QA', 900, '2026-12-22', ownSa)), 3919, 'only for that country');
  for (const z of ['B', 'C', 'SA', 'MA', 'CH', 'OM', 'EU', 'FR']) assert.equal(S.isPriceZone(z), true, z);
  for (const z of ['US', 'KW', 'XX', 'D']) assert.equal(S.isPriceZone(z), false, z);
  assert.equal(S.priceLine('Domicile; Zone C; 1000; 39,19; 2026-01-01; La Poste')?.zone, 'C');
  assert.equal(S.priceLine('Domicile; zone B; 1000; 28,39; 2026-01-01')?.zone, 'B');
});

test('the seeded rows are La Poste’s public tariff with its source, 2026 and 2027, every band rising', () => {
  const rows = S.INTL_PRICES();
  assert.equal(rows.length, 28);
  for (const r of rows) {
    assert.equal(r.service, 'home');
    assert.match(r.note || '', /La Poste, Colissimo International 202[67], zone [BC] \(laposte\.fr\/tarif-colissimo, lu le 22\/12\/2026\)/);
    assert.ok(S.SEED_PRICES.some(x => x.id === r.id), `${r.id} is in the seed`);
  }
  for (const z of ['B', 'C']) for (const y of ['2026-01-01', '2027-01-01']) {
    const p = rows.filter(r => r.zone === z && r.validFrom === y).sort((a, b) => a.maxGrams - b.maxGrams);
    assert.deepEqual(p.map(r => r.maxGrams), [500, 1000, 2000, 5000, 10000, 15000, 20000]);
    for (let i = 1; i < p.length; i++) assert.ok(p[i].priceMinor > p[i - 1].priceMinor, `${z} ${y} rises`);
  }
  assert.deepEqual(rows.filter(r => r.zone === 'C' && r.validFrom === '2026-01-01').map(r => r.priceMinor), [3519, 3919, 5399, 7869, 14899, 21079, 25689]);
  assert.deepEqual(rows.filter(r => r.zone === 'B' && r.validFrom === '2027-01-01').map(r => r.priceMinor), [2499, 2979, 3269, 4189, 6949, 9399, 11499]);
});

test('export markets: open, no French VAT, home delivery, named in the six languages, in the basket’s country list', () => {
  assert.deepEqual(MARKETS.filter(m => m.export).map(m => m.country).sort(), EXPORTS);
  for (const c of EXPORTS) {
    const m = market(c)!;
    assert.equal(m.active, true, c); assert.equal(m.vatBp, 0, c); assert.equal(isExport(c), true, c);
    assert.ok((DELIVERY_COUNTRIES as readonly string[]).includes(c), `${c} in the basket`);
    assert.ok(S.zoneOf(c), `${c} has a zone`);
    for (const l of LANGS) assert.notEqual(inCountry(c, l), c, `${c} ${l}: written in words`);
    assert.ok(m.methods[0].days[1] <= 8 && m.methods[0].days[0] >= 3, `${c}: Colissimo's delay`);
  }
  for (const c of ['FR', 'BE', 'DE', 'IE', 'GB', 'US', '']) assert.equal(isExport(c), false, c);
  assert.equal(isExport('sa'), true);
  assert.equal(market('GB')!.active, false, 'the United Kingdom stays closed (UK VAT registration)');
  assert.ok(market('SA')!.postcode.test('11564') && !market('SA')!.postcode.test('1156'));
  assert.ok(market('AE')!.postcode.test('00000') && market('QA')!.postcode.test('PO Box 123'));
  assert.ok(market('MA')!.postcode.test('20250') && market('TN')!.postcode.test('1002') && market('OM')!.postcode.test('112'));
});

test('checkout and basket: outside the EU the duties line in six languages replaces the VAT line', () => {
  for (const l of LANGS) {
    const d = DICTS[l]['co.duties'];
    assert.ok(d && d.length > 60, `${l}: co.duties`);
    if (l !== 'fr') assert.notEqual(d, DICTS.fr['co.duties'], `${l}: translated`);
    assert.ok(DICTS[l]['inv.exempt'] && /262 I/.test(DICTS[l]['inv.exempt']), `${l}: inv.exempt names the article`);
  }
  assert.match(fr['co.duties'], /droits de douane/i); assert.match(en['co.duties'], /customs duties/i); assert.match(de['co.duties'], /Zölle/);
  assert.match(es['co.duties'], /derechos de aduana/i); assert.match(it['co.duties'], /dazi doganali/); assert.match(ar['co.duties'], /رسوم جمركية/);
  const pages = readFileSync('src/client/pages.ts', 'utf8');
  assert.match(pages, /m\?\.export \? `<p class="note duties" data-duties>\$\{esc\(t\('co\.duties'\)\)\}<\/p>` : `<p class="note">\$\{esc\(t\('co\.vatIncl'/, 'checkout: the duties line instead of « dont TVA »');
  assert.match(pages, /market\(country\)\?\.export \? `<p class="note duties">\$\{esc\(t\('co\.duties'\)\)\}<\/p>`/, 'basket: the duties line under the estimate');
  // the delivery policy names the countries outside the EU in every language
  const SAUDI: Record<Lang, string> = { fr: 'Arabie saoudite', en: 'Saudi Arabia', de: 'Saudi-Arabien', es: 'Arabia Saudí', it: 'Arabia Saudita', ar: 'السعودية' };
  for (const l of LANGS) {
    assert.ok(DICTS[l]['c.policyDelivery'].includes(SAUDI[l]), `${l}: the help page names Saudi Arabia`);
    assert.match(DICTS[l]['at.fact3'] + DICTS[l]['at.proof5'], /9/, `${l}: 9 countries outside the EU`);
  }
});

const SRC = { orderNumber: 'CMD-2612-0001', lines: [{ name: 'Velours lisse, Bordeaux', unit: 'm' as const, qty: 300, unitPriceMinor: 1500, totalMinor: 4500 }], shippingMinor: 3919, service: 'home',
  buyer: { name: 'Nora A.', line1: 'King Fahd Road 12', postcode: '11564', city: 'Riyadh', countryName: 'Arabie saoudite' } };

test('the invoice of an export: VAT 0 whatever the ledger’s rate, the exemption named, read back unchanged', () => {
  const doc = buildInvoice(SRC, 'AT-2026-0001', '2026-12-22', { vatBp: 2000, payment: 'card', exportSale: true });
  assert.deepEqual([doc.vatBp, doc.vatMinor, doc.htMinor, doc.ttcMinor], [0, 0, 8419, 8419], 'the price paid is the total excl. VAT');
  assert.ok(doc.vatNote!.startsWith(EXPORT_VAT_NOTE), doc.vatNote);
  assert.equal(EXPORT_VAT_NOTE, 'Exonération de TVA, art. 262 I du CGI');
  assert.deepEqual(parseInvoice(JSON.stringify(doc)), doc);
  assert.equal(parseInvoice(JSON.stringify({ ...doc, vatBp: 2000, vatMinor: 1403, htMinor: 7016 })), null, 'a 20 % invoice never carries the exemption');
  const pdf = invoicePdf(doc, 'fr');
  assert.ok(pdf.includes('Exon\\351ration de TVA, art. 262 I du CGI'), 'printed on the invoice');
  assert.ok(invoicePdf(buildInvoice(SRC, 'AT-2026-0002', '2026-12-22', { payment: 'card', exportSale: true, lang: 'en' }), 'en').includes('art. 262 I du CGI'));
  const eu = buildInvoice(SRC, 'AT-2026-0003', '2026-12-22', { vatBp: 2000, payment: 'card' });
  assert.equal(eu.vatBp, 2000); assert.equal(eu.vatNote, undefined); assert.ok(!invoicePdf(eu, 'fr').includes('262 I'));
});

test('the parcel’s bill, the archive copy and the order e-mail name the exemption for an export, never for France', () => {
  const t = makeT(fr as Record<string, string>, fr as Record<string, string>);
  const bill = (country: string, vatBp: number): BillDoc => ({ brand: 'Avenue Tissu', number: 'CMD-2612-0001', createdAt: '2026-12-22T10:00:00Z', seller: null, service: 'home',
    buyer: { name: 'Nora A.', line1: 'King Fahd Road 12', postcode: '11564', city: 'Riyadh', country }, lines: SRC.lines, subtotalMinor: 4500, discountMinor: 0, shippingMinor: 3919,
    vatBp, vatMinor: vatBp ? 1403 : 0, totalMinor: 8419, demo: false });
  assert.ok(billPdf(bill('SA', 0), t).includes('Exon\\351ration de TVA, art. 262 I du CGI'));
  assert.ok(!billPdf(bill('FR', 2000), t).includes('262 I'));
  assert.ok(!billPdf(bill('FR', 0), t).includes('262 I'), 'a bill at 0 % that is not an export: no exemption claimed');
  const arch = (country: string, vatBp: number) => archiveText({ v: 1, number: 'CMD-2612-0001', paymentNumber: 'PAY-1', placedAt: '2026-12-22T10:00:00Z', concludedAt: '2026-12-22T10:01:00Z', lang: 'en',
    seller: { name: 'Avenue Tissu', rows: [] }, buyer: { name: 'Nora A.', firstName: 'Nora', lastName: 'A.', email: 'n@example.test', phone: '' },
    delivery: { method: 'home', country, line1: 'King Fahd Road 12', line2: '', postcode: '11564', city: 'Riyadh', relay: '' },
    lines: [], subtotalMinor: 4500, shippingMinor: 3919, shippingFree: false, vatBp, vatMinor: vatBp ? 1403 : 0, totalMinor: 8419, payment: { method: 'card' }, terms: { version: 'v', hash: 'h' } } as unknown as ArchiveDoc, { keepUntil: '2036-12-22' });
  assert.match(arch('SA', 0), /TVA : 0,00.€ \(Exonération de TVA, art\. 262 I du CGI\)/);
  assert.match(arch('FR', 2000), /dont TVA \(20 %\)/);
  const mail = (l: Lang, country: string, vatBp: number) => orderMail({ kind: 'confirmation', lang: l, number: 'CMD-2612-0001', at: '2026-12-22T10:00:00Z', name: 'Nora', lines: SRC.lines,
    subtotalMinor: 4500, shippingMinor: 3919, free: false, vatBp, vatMinor: vatBp ? 1403 : 0, totalMinor: 8419, service: 'home', relay: null,
    address: { line1: 'King Fahd Road 12', postcode: '11564', city: 'Riyadh', country }, means: 'card', terms: null, files: [] } as MailFacts);
  for (const l of LANGS) {
    const m = mail(l, 'SA', 0);
    assert.match(m.text, /262 I/, `${l}: the exemption in the text`);
    assert.ok(m.text.includes(DICTS[l]['co.duties'].slice(0, 30)) || m.text.includes(DICTS[l]['co.duties'].slice(0, 20).replace(/'/g, '’')), `${l}: the duties line in the text`);
    assert.match(m.html, /262 I/, `${l}: the exemption in the HTML`);
    assert.doesNotMatch(mail(l, 'FR', 2000).text, /262 I/, `${l}: never for France`);
  }
});
