// One version of the terms of sale names one text (review of the order archive, 19 Dec 2026). Each order records the
// version its shopper accepted (payments.cgv, the archived copy's « version du … »), and an order the archive keeps also
// records the SHA-256 of their exact text (worker/order-archive.ts). A version is only worth something if it never stands
// for two texts: each published one is pinned here to the SHA-256 of its terms with the shop's defaults (legal-text.ts
// cgvHtml: 30 m at most per cut, the default free-delivery rule, the seller as BRAND names it with payment closed), so
// a change to the terms without a new CGV_VERSION fails below.
// A new text is a new version: change CGV_VERSION in src/views/legal-text.ts and add its line to PINS. Never change the
// hash of a version already published: shoppers accepted that text under that name.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';

const PINS: Record<string, string> = {
  // live from 18 Dec 2026 (make-it-real)
  '19 décembre 2026': 'b9dac438fd3422308ee702fa3bb0c78ebac8704ab5c0dcbf4a14a07514ce99a0',
  // the order archive: art. 4 says what is kept and for how long (#cgv-archivage), the longest cut in a live span (never
  // published: merged with the means of payment below before its deploy)
  '19 décembre 2026 (v2)': '3a06ab14815bfcf60b2b6e4ca2894c63505d1e335cffd434b358b46061f226d1',
  // the order archive, and art. 4 names the means of payment Stripe's page offers (config/payment-means.ts: bank card,
  // Apple Pay, Google Pay), online payment « lorsqu'il est proposé »
  '19 décembre 2026 (v3)': 'dc617d40e116af38f6adb3e30fbd5804eb83e0558fb38388f064282f0cb3545b',
  // delivery outside the EU (art. 3 #cgv-export: an export without French VAT, duties paid by the buyer; art. 5: Colissimo
  // International, CN23), no currency sentence, no PayPal, art. 9 for a buyer living in any country; translated into the
  // five other languages (legal-i18n.ts, tests/terms-v4.test.ts)
  '22 décembre 2026 (v4)': '834d67579900f1160a72f797c4736142fc48d10400c089bb23ae4b3d4c02c83c',
};
const sha = (s: string) => createHash('sha256').update(s, 'utf8').digest('hex');

test('a version of the terms of sale names one text: the terms changed without a new CGV_VERSION fail here', async () => {
  const L = await import('../src/views/legal-text.ts');
  const h = sha(L.cgvHtml({ lang: 'fr' }));
  assert.ok(PINS[L.CGV_VERSION], `CGV_VERSION « ${L.CGV_VERSION} » has no line in tests/terms-version.test.ts PINS: add it with ${h}`);
  assert.equal(h, PINS[L.CGV_VERSION], `the terms of sale changed but CGV_VERSION is still « ${L.CGV_VERSION} »: give them a new version in src/views/legal-text.ts and add its line to PINS (${h}); never change the hash of a published version`);
  assert.equal(new Set(Object.values(PINS)).size, Object.keys(PINS).length, 'two versions for one text');
  // the version the page shows is the one each order records
  assert.ok(L.cgvHtml({ lang: 'fr' }).includes(`Version du ${L.CGV_VERSION}.`));
});

test('the live legal page rewrites the baked terms into exactly the text an order records with the same settings', async () => {
  const L = await import('../src/views/legal-text.ts');
  const { patchFreeWords, patchCutMax } = await import('../src/worker/live-page.ts');
  const { DEFAULT_SETTINGS } = await import('../src/core/shipping.ts');
  type DS = typeof DEFAULT_SETTINGS;
  const withFree = (free: Partial<DS['free']>): DS => ({ ...DEFAULT_SETTINGS, free: { ...DEFAULT_SETTINGS.free, ...free } });
  // baked at the deploy with that day's settings; the owner changes them afterwards
  const baked = L.cgvHtml({ lang: 'fr', shop: { maxMetres: 30 }, delivery: { settings: withFree({ thresholdMinor: 10000 }), prices: [] } });
  const cases: [number | undefined, DS][] = [[20, DEFAULT_SETTINGS], [12, withFree({ thresholdMinor: 9500 })], [30, withFree({ on: false })], [undefined, withFree({ rule: 'all-full-price' } as Partial<DS['free']>)]];
  for (const [maxMetres, s] of cases) {
    const live = patchCutMax(patchFreeWords(baked, s, 'fr'), maxMetres);
    assert.equal(live, L.cgvHtml({ lang: 'fr', shop: { maxMetres }, delivery: { settings: s, prices: [] } }), `${maxMetres} m, ${JSON.stringify(s.free)}`);
  }
  assert.match(patchCutMax(baked, 12), /de 1 m à <span data-cgv-max>12<\/span> m par coloris/);
  assert.equal(patchCutMax(baked, 30), baked, 'the same settings change nothing');
  assert.equal(patchCutMax('<p>no terms here</p>', 12), '<p>no terms here</p>');
});
