// Know before you add (round 1 of 27 Dec 2026): delivery, payment and returns in three short lines under « Ajouter ».
// Only facts the shop already states elsewhere: the postage is the ticket's own number, the means of payment come from
// the one list (config/payment-means.ts) and show only while card payment is live, and the returns line opens the returns
// text the page already carries. No stars, countdowns, viewer counts or delivery dates.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { ensureBuilt } from './dist.ts';
import { payMeans } from '../src/config/payment-means.ts';
import { labelColon } from '../src/core/i18n.ts';

ensureBuilt();
const src = (f: string) => readFileSync(f, 'utf8');
const LANGS = ['fr', 'en', 'de', 'es', 'it', 'ar'] as const;

test('built fabric pages, six languages: three lines under the add button, no amount and no means of payment baked in', async () => {
  let pages = 0;
  for (const l of LANGS) {
    const m = (await import(`../src/i18n/${l}.ts`)).default as Record<string, string>;
    for (const d of readdirSync(`dist/${l}`)) for (const s of existsSync(`dist/${l}/${d}`) && !d.includes('.') ? readdirSync(`dist/${l}/${d}`) : []) {
      const f = `dist/${l}/${d}/${s}/index.html`; if (!existsSync(f)) continue;
      const h = src(f); if (!h.includes('data-buy data-real')) continue;
      pages++;
      const ul = /<ul class="buy-trust" role="list" data-buy-trust>([\s\S]*?)<\/ul>/.exec(h)?.[1];
      assert.ok(ul, f);
      assert.equal((ul!.match(/<li/g) || []).length, 3, f);
      assert.ok(h.indexOf('data-add>') < h.indexOf('data-buy-trust') && h.indexOf('data-buy-trust') < h.indexOf('class="at-ticket"'), `${f}: right under the add button, above the ticket`);
      assert.ok(ul!.includes(`<b>${m['pdp.delivery']}${labelColon(l)}</b><span data-trust-ship>`), `${f}: « ${m['pdp.delivery']}${labelColon(l)}»`);
      assert.match(ul!, /<li data-trust-pay hidden><\/li>/, `${f}: the payment line is empty until the shop says card payment is live`);
      assert.doesNotMatch(ul!, /€|\d|Stripe|PayPal|Apple Pay/i, `${f}: no figure and no means in the built page`);
      assert.match(ul!, /<a href="#pdp-returns" data-trust-returns>/); assert.match(h, /<details class="acc" id="pdp-returns">/); assert.match(h, /<div class="at-ticket" id="pdp-ticket">/);
    }
  }
  assert.ok(pages >= 6, `${pages} fabric pages`);
});

test('the wording: the one list of means, never PayPal; French keeps its spaced colon', async () => {
  for (const l of LANGS) {
    const m = (await import(`../src/i18n/${l}.ts`)).default as Record<string, string>, pay = m['pdp.trust.pay'];
    assert.ok(pay?.includes('{means}') && pay.includes('Stripe'), l); assert.ok(m['pdp.trust.est'], l);
    const said = pay.replace('{means}', payMeans(l));
    assert.doesNotMatch(said, /paypal/i, l); assert.ok(said.includes('Apple Pay') && said.includes('Google Pay'), `${l}: ${said}`);
    for (const k of ['pdp.trust.pay', 'pdp.trust.est']) assert.doesNotMatch(m[k], /\d|€|soie|silk|seide|seta|seda|حرير/i, `${l} ${k}`);
  }
  const p = src('src/client/pdp.ts');
  assert.match(p, /if \(!\(s as \{ pay\?: boolean \} \| null\)\?\.pay\) return;/, 'named only while card payment is live');
  assert.match(p, /pm\.payMeans\(lang\(\) as 'fr'\)/); assert.match(p, /\$\{lang\(\) === 'fr' \? ' : ' : ': '\}/);
  assert.match(p, /post = tBox\.querySelector\('\[data-t-postage\]'\)/, 'the postage is the number the ticket just drew');
  assert.match(p, /\$\{estimate \? ` \(\$\{esc\(t\('pdp\.trust\.est'\)\)\}\)` : ''\}/, 'and it says so while it is an estimate');
  assert.match(p, /e\.preventDefault\(\); d\.open = true; d\.querySelector\('summary'\)\?\.focus\(\);/, 'the returns line opens the returns text and puts the focus there');
  const css = src('src/styles/site.css');
  assert.match(css, /\.buy-trust a\{display:inline-block;min-height:24px;color:inherit\}/, 'links 24 px high at least; the focus ring is the site\'s own burgundy one');
  assert.match(css, /\n:focus-visible\{outline:3px solid var\(--at-burgundy\)/); assert.doesNotMatch(css, /\.buy-trust[^{]*\{[^}]*outline:(0|none)/);
});
