// The invoice's legal small print (owner decision of 27 Dec 2026): the retention-of-title clause and « escompte : néant »
// on every invoice; the late-payment penalty and the 40 € indemnity (art. L441-10) only on a business invoice, i.e. when
// the buyer gave a company name or a VAT number (Abdullah, 27 Dec: customers pay at order).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { invoiceMentions, isBusinessBuyer, BUSINESS_MENTION, INVOICE_MENTIONS } from '../src/core/invoice-mentions.ts';
import { buildInvoice, parseInvoice, invoicePdf } from '../src/core/invoice-doc.ts';
import { billPdf, type BillDoc } from '../src/core/documents.ts';
import { makeT } from '../src/core/i18n.ts';
import fr from '../src/i18n/fr.ts';

test('mentions: two for everyone, the late-payment terms only for a company or a VAT number', () => {
  assert.equal(INVOICE_MENTIONS.length, 2);
  assert.ok(INVOICE_MENTIONS.every(m => !/L441-10|40 €/.test(m)), 'no penalty line for consumers');
  assert.match(BUSINESS_MENTION, /L441-10/); assert.match(BUSINESS_MENTION, /40 €/);
  assert.deepEqual(invoiceMentions(false), INVOICE_MENTIONS);
  assert.deepEqual(invoiceMentions(true), [...INVOICE_MENTIONS, BUSINESS_MENTION]);
  assert.equal(isBusinessBuyer({}), false); assert.equal(isBusinessBuyer({ company: '  ' }), false);
  assert.equal(isBusinessBuyer({ company: 'Atelier Rose' }), true); assert.equal(isBusinessBuyer({ vatId: 'FR00123456789' }), true);
});

const t = makeT(fr as Record<string, string>, fr as Record<string, string>);
const bill = (extra: Partial<BillDoc['buyer']> = {}): BillDoc => ({ brand: 'Avenue Tissu', number: 'CMD-2612-0001', createdAt: '2026-12-22T10:00:00Z', seller: null, service: 'home',
  buyer: { name: 'Lina Martin', line1: '3 rue des Lilas', postcode: '75011', city: 'Paris', country: 'FR', ...extra },
  lines: [{ name: 'Peach', unit: 'm', qty: 200, unitPriceMinor: 375, totalMinor: 750 }], subtotalMinor: 750, discountMinor: 0, shippingMinor: 0, shippingFree: true,
  vatBp: 2000, vatMinor: 125, totalMinor: 750, demo: false } as BillDoc);

test('the bill: a consumer gets no penalty line, a business buyer does', () => {
  assert.ok(billPdf(bill(), t).includes('Escompte pour r\\350glement anticip\\351 : n\\351ant.'));
  assert.ok(!billPdf(bill(), t).includes('L441-10'), 'consumer');
  assert.ok(billPdf(bill({ company: 'Atelier Rose' }), t).includes('L441-10'), 'company');
  assert.ok(billPdf(bill({ vatId: 'FR00123456789' }), t).includes('L441-10'), 'VAT number');
});

test('the AT- invoice: business flag from the buyer, kept through storage, and printed only then', () => {
  const src = { orderNumber: 'CMD-2612-0001', service: 'home', shippingMinor: 0, free: true, lines: [{ name: 'Peach', unit: 'm', qty: 200, unitPriceMinor: 375, totalMinor: 750 }],
    buyer: { name: 'Lina Martin', line1: '3 rue des Lilas', postcode: '75011', city: 'Paris', countryName: 'France' } } as Parameters<typeof buildInvoice>[0];
  const plain = buildInvoice(src, 'AT-2026-000001', '2026-12-22'), pro = buildInvoice({ ...src, buyer: { ...src.buyer, company: 'Atelier Rose' } }, 'AT-2026-000002', '2026-12-22');
  assert.equal(plain.business, undefined); assert.equal(pro.business, true);
  assert.equal(parseInvoice(JSON.stringify(pro))?.business, true);
  assert.equal(parseInvoice({ ...pro, business: 'yes' }), null, 'a stored flag is true or absent');
  assert.ok(!invoicePdf(plain).includes('L441-10')); assert.ok(invoicePdf(pro).includes('L441-10'));
});
