// Means of payment (Abdullah, 19 Dec 2026: only bank cards, Apple Pay, Google Pay and PayPal; PayPal once Owner has
// linked the shop's PayPal account in Stripe). Every text a buyer reads names exactly the means Stripe's page offers,
// from one list (config/payment-means.ts): the terms (L111-1), the checkout's payment step (L221-14: at the latest at the
// start of ordering), the advisor; and the bill in the parcel says which one the buyer used, when Stripe says it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DICTS } from '../src/data/load.ts';
import fr from '../src/i18n/fr.ts';
import { makeT } from '../src/core/i18n.ts';

const PM = await import('../src/config/payment-means.ts');
const { cgvHtml, privacyHtml, cookiesHtml } = await import('../src/views/legal-text.ts');
const { billPdf } = await import('../src/core/documents.ts');
const { system } = await import('../src/worker/chat.ts');

const LANGS = ['fr', 'en', 'es', 'de', 'it', 'ar'] as const;
// what Stripe's page does not offer (Dashboard › Payment methods, 19 Dec 2026: everything but these four is off)
const OFF = /Klarna|Bancontact|Amazon Pay|Satispay|MB WAY|Alma\b|Revolut Pay|Samsung Pay/;
const CARD_ONLY = /carte|card|karte|tarjeta|carta|بطاقة/i;

test('one list: bank card, Apple Pay and Google Pay today; PayPal is a one-line switch', () => {
  assert.equal(PM.PAYPAL, false, 'PayPal stays off until Owner has linked it in Stripe (and Stripe shows it)');
  assert.equal(PM.payMeans('fr'), 'carte bancaire, Apple Pay ou Google Pay');
  assert.equal(PM.payMeans('fr', true), 'carte bancaire, Apple Pay, Google Pay ou PayPal');
  assert.equal(PM.payMeans('en'), 'bank card, Apple Pay or Google Pay');
  assert.equal(PM.payMeans('en', true), 'bank card, Apple Pay, Google Pay or PayPal');
  for (const l of LANGS) {
    const now = PM.payMeans(l), later = PM.payMeans(l, true);
    assert.ok(now.includes('Apple Pay') && now.includes('Google Pay') && !now.includes('PayPal'), `${l}: ${now}`);
    assert.ok(later.includes('PayPal') && later.includes('Apple Pay'), `${l}: ${later}`);
    assert.ok(!OFF.test(later), l);
  }
});

test('the terms name exactly those means (L111-1), never a card-only payment or a means Stripe does not offer', () => {
  const html = cgvHtml({ lang: 'fr' }) + privacyHtml() + cookiesHtml();
  assert.ok(html.includes(PM.payMeans('fr')), 'the means, as one list');
  assert.ok(!/paiement par carte|payez par carte/i.test(html), 'no card-only wording left');
  assert.ok(!html.includes('PayPal'), 'PayPal is named only once it is on');
  assert.ok(!OFF.test(html), 'no means Stripe does not offer');
  assert.match(html, /Stripe/);
  assert.match(html, /Apple Pay ou Google Pay, ce service traite aussi le paiement, selon ses propres règles de confidentialité/, 'the wallets process the payment under their own privacy rules');
  assert.match(html, /gardons seulement la référence du paiement chez Stripe, son montant et le moyen utilisé/, 'what the shop keeps of a payment');
});

test('the checkout names the means at its payment step, in six languages, and its button names no single means', () => {
  for (const l of LANGS) {
    const d = DICTS[l];
    assert.ok(d['co.cardPay'].includes('{means}'), `${l}: the payment step names the means: ${d['co.cardPay']}`);
    assert.ok(!CARD_ONLY.test(d['co.cardPay'].replace('{means}', '')), `${l}: no card-only words around the list: ${d['co.cardPay']}`);
    assert.ok(d['co.payCard'].includes('{total}') && !CARD_ONLY.test(d['co.payCard']), `${l}: the pay button: ${d['co.payCard']}`);
    assert.ok(!CARD_ONLY.test(d['pay.unavailable']), `${l}: ${d['pay.unavailable']}`);
  }
  const t = makeT(fr, fr);
  assert.equal(t('co.cardPay', { means: PM.payMeans('fr') }), 'Paiement sur la page sécurisée de Stripe, par carte bancaire, Apple Pay ou Google Pay. Vous revenez ensuite ici.');
});

test('the advisor names the means once payment is live, and still sends an order request before', () => {
  const live = String(system([], [], 'fr', 'FR', '2026-12-19', false, undefined, { pay: true }));
  assert.ok(live.includes(PM.payMeans('en')), 'the means, in the advisor\'s working language');
  assert.match(live, /Stripe/);
  assert.ok(!/order request/i.test(live), 'no order request once payment is live');
  const before = String(system([], [], 'fr', 'FR', '2026-12-19', false, undefined, { pay: false }));
  assert.ok(!before.includes(PM.payMeans('en')), 'no means named while the shop takes order requests');
  assert.match(before, /order request/i);
});

test('the means the buyer used, read from Stripe\'s charge, in words for the papers and the back office', () => {
  assert.equal(PM.payMethodOf({ payment_method_details: { type: 'card', card: { brand: 'visa', wallet: null } } }), 'card');
  assert.equal(PM.payMethodOf({ payment_method_details: { type: 'card', card: { wallet: { type: 'apple_pay' } } } }), 'apple_pay');
  assert.equal(PM.payMethodOf({ payment_method_details: { type: 'card', card: { wallet: { type: 'google_pay' } } } }), 'google_pay');
  assert.equal(PM.payMethodOf({ payment_method_details: { type: 'card', card: { wallet: { type: 'link' } } } }), 'card', 'another wallet still paid by card');
  assert.equal(PM.payMethodOf({ payment_method_details: { type: 'paypal', paypal: {} } }), 'paypal');
  assert.equal(PM.payMethodOf({ payment_method_details: { type: 'klarna' } }), 'klarna', 'a means switched on later by mistake is named as Stripe names it');
  for (const x of [null, undefined, 'ch_123', {}, { payment_method_details: { type: '<b>' } }]) assert.equal(PM.payMethodOf(x), null, JSON.stringify(x));
  assert.equal(PM.payMethodLabel('card'), 'carte bancaire');
  assert.equal(PM.payMethodLabel('apple_pay'), 'carte bancaire (Apple Pay)');
  assert.equal(PM.payMethodLabel('google_pay', 'en'), 'bank card (Google Pay)');
  assert.equal(PM.payMethodLabel('paypal'), 'PayPal');
  assert.equal(PM.payMethodLabel('klarna'), 'klarna');
  assert.equal(PM.payMethodLabel(null), '');
});

test('the bill in the parcel says how it was paid when the shop knows it, and nothing more when it does not', () => {
  const t = makeT(fr, fr);
  const d = { brand: 'Avenue Tissu', number: 'CMD-2612-0001', createdAt: '2026-12-19T10:00:00Z', seller: null, buyer: { name: 'Camille T', line1: '5 rue du Tissu', postcode: '69003', city: 'Lyon', country: 'FR' }, service: 'home',
    lines: [{ name: 'Velours', unit: 'm' as const, qty: 200, unitPriceMinor: 1000, totalMinor: 2000 }], subtotalMinor: 2000, discountMinor: 0, shippingMinor: 590, vatBp: 2000, vatMinor: 432, totalMinor: 2590, demo: false };
  const apple = billPdf({ ...d, payMethod: 'apple_pay' }, t);
  assert.ok(apple.includes('CARTE BANCAIRE \\(APPLE PAY\\)'), 'the means on the paid stamp');
  const paypal = billPdf({ ...d, payMethod: 'paypal' }, t);
  assert.ok(paypal.includes('PAYPAL'));
  const none = billPdf(d, t);
  assert.ok(!/CARTE BANCAIRE|PAYPAL/.test(none), 'no means named when Stripe did not say it');
});

test('the 10-year archived copy says what the buyer paid with on Stripe\'s page, when Stripe said it (L213-1 record)', async () => {
  const { paymentText } = await import('../src/core/order-archive.ts');
  const p = { means: 'card' as const, online: true, reference: 'pi_1', paidMinor: 15000, currency: 'eur' };
  assert.equal(paymentText(p), 'Payé en ligne par carte bancaire · réf. pi_1');
  assert.equal(paymentText({ ...p, method: 'card' }), 'Payé en ligne par carte bancaire · réf. pi_1');
  assert.equal(paymentText({ ...p, method: 'apple_pay' }), 'Payé en ligne par carte bancaire (Apple Pay) · réf. pi_1');
  assert.equal(paymentText({ ...p, method: 'google_pay' }), 'Payé en ligne par carte bancaire (Google Pay) · réf. pi_1');
  assert.equal(paymentText({ ...p, means: 'paypal' as const, method: 'paypal' }), 'Payé en ligne par PayPal · réf. pi_1');
  assert.match(paymentText({ means: 'transfer', online: false, reference: '', paidMinor: 15000, currency: 'eur' }), /^Payé par virement, réglé avec l.acheteur hors du site$/);
});
