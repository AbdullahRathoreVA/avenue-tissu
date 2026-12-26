// Terms of sale v4 (22 Dec 2026). The terms, privacy and cookie texts were French only on all six legal pages; the owner
// asked for « Saudi Arabia and the other countries we made the website for », so they are now in the page's language:
// the binding French text on the French page (legal-text.ts), a translation on the others (legal-i18n.ts) that says at its
// top, in its own language, that only the French text is binding, and links to it. No French is left on the other pages.
// v4 also drops the currency sentence (owner, 20 Dec 2026) and PayPal (Owner, 22 Dec 2026), and says what a delivery
// outside the EU means: the same price, an export without French VAT (art. 262 I du CGI), the CN23 with the parcel, and
// duties and local taxes paid by the buyer on delivery.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ensureBuilt } from './dist.ts';
import { BRAND } from '../src/config/brand.ts';
import { MARKETS } from '../src/config/markets.ts';
import { payMeans } from '../src/config/payment-means.ts';
import { path } from '../src/config/routes.ts';
import { LANGS as LANG_INFO } from '../src/core/i18n.ts';
import { DEFAULT_SETTINGS } from '../src/core/shipping.ts';
import { DICTS } from '../src/data/load.ts';
import { CGV_DATE, CGV_SECTIONS, CGV_VERSION, cgvHtml, cookiesHtml, privacyHtml } from '../src/views/legal-text.ts';
import { cgvFor, freeLineFor, legalTexts, versionText } from '../src/views/legal-i18n.ts';
import { patchCutMax, patchFreeWords } from '../src/worker/live-page.ts';
import { termsVersion } from '../src/worker/order-mail.ts';

const OTHERS = ['en', 'es', 'de', 'it', 'ar'] as const;
const LANGS = ['fr', ...OTHERS] as const;
const labels = (l: typeof LANGS[number]) => ({ account: DICTS[l]['acc.title'], cookies: DICTS[l]['foot.cookies'] });
const text = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/&#39;/g, '\'').replace(/&amp;/g, '&');
const ids = (html: string) => [...html.matchAll(/\sid="([^"]+)"/g)].map(m => m[1]);
// words only the French text has: a translation that left any behind, or a French block, shows them
const FRENCH = /\b(?:vous|nous|avec|dans|jours|commande|livraison|rétractation|consommateur|conseillère|traceurs)\b|Confidentialit|Préférences cookies|toutes taxes|Code de la consommation|Conditions générales/i;
// the words no shop page may say (tests/omega-words.test.ts, real-only.test.ts), in the five languages
const NEVER = [/\badmin(?![a-z]*@)/i, /to be confirmed|por confirmar|pendientes? de confirmar|zu bestätigen|da confermare|بانتظار التأكيد/i,
  /worldwide|world-wide|todo el mundo|weltweit|tutto il mondo|حول العالم|جميع أنحاء العالم/i, /curtain|cortina|vorh[aä]ng|gardine|\btend[ae]\b|ستائر|furnishing|upholster|tapicer|polster|arredamento|tappezz|مفروشات/i,
  /to be completed|por completar|zu ergänzen|da completare|يُستكمل|تُستكمل|قيد الاستكمال|legal identity/i, /Entwurf|bozza|borrador|مسودة/i,
  /payment is taken yet|noch keine Zahlung|ancora incassato|no se cobra ningún pago|لا يُحصَّل أي دفع/, /PayPal/];
const BINDING: Record<typeof OTHERS[number], RegExp> = {
  en: /Only the French text is binding/, es: /Solo el texto francés es vinculante/, de: /Verbindlich ist allein der französische Text/,
  it: /Solo il testo francese è vincolante/, ar: /النص الفرنسي وحده هو الملزم/,
};

test('v4 is dated 22 December 2026, and every language writes the same version, as the order e-mails do', () => {
  assert.equal(CGV_VERSION, '22 décembre 2026 (v4)');
  assert.equal(CGV_DATE, '2026-12-22');
  const fr = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${CGV_DATE}T12:00:00Z`));
  assert.equal(`${fr} (v4)`, CGV_VERSION, 'CGV_DATE is the day CGV_VERSION names');
  assert.deepEqual(LANGS.map(versionText), ['22 décembre 2026 (v4)', '22 December 2026 (v4)', '22 de diciembre de 2026 (v4)', '22. Dezember 2026 (v4)', '22 dicembre 2026 (v4)', '22 ديسمبر 2026 (v4)']);
  for (const l of LANGS) assert.equal(versionText(l), termsVersion(CGV_VERSION, l).text, `${l}: the page and the order e-mail name the version alike`);
});

test('the French text v4: no currency sentence, no PayPal, and what a delivery outside the EU means', () => {
  const cgv = cgvHtml({ lang: 'fr' }), all = cgv + privacyHtml() + cookiesHtml();
  assert.doesNotMatch(all, /sélecteur de devise|toujours en euros|montant indicatif|PayPal/);
  const exp = /<p id="cgv-export">([\s\S]*?)<\/p>/.exec(cgv)?.[1] || '';
  for (const s of ['même prix', 'exonérée de TVA française (article 262 I du Code général des impôts)', 'la facture l’indique', 'droits de douane', 'à votre charge', 'à la livraison'])
    assert.ok(exp.includes(s), `art. 3, export: ${s}`);
  const ship = /<h3 id="cgv-livraison">[\s\S]*?(?=<h3 id="cgv-retractation")/.exec(cgv)?.[0] || '';
  for (const s of ['Colissimo International', 'CN23', 'Arabie saoudite', 'Maroc', 'Suisse', '(article 3)']) assert.ok(ship.includes(s), `art. 5: ${s}`);
  assert.match(cgv, /Si vous résidez dans un autre pays, vous gardez la protection des dispositions impératives de la loi de votre pays de résidence\./);
  assert.match(privacyHtml(), /<li><b>Livraison hors de l’Union européenne<\/b>[^<]*CN23[^<]*article 49, paragraphe 1, b\)/);
  assert.match(cgv, /Version du 22 décembre 2026 \(v4\)\./);
});

test('each translation: the French sections in the same order, its binding notice first, and the facts of the French text', () => {
  const fr = legalTexts({ lang: 'fr' }, labels('fr'));
  const frBox = (/<div class="cgv-box"[\s\S]*?<\/div>/.exec(fr)?.[0].match(/<p>/g) || []).length;
  const frForm = (/<div class="cgv-form">[\s\S]*?<\/div>/.exec(fr)?.[0].match(/<p>/g) || []).length;
  assert.equal(frBox, 17); assert.equal(frForm, 9);
  for (const l of OTHERS) {
    const h = legalTexts({ lang: l }, labels(l)), words = text(h);
    assert.deepEqual(ids(h), ids(fr), `${l}: the French anchors, in order`);
    for (const id of [...CGV_SECTIONS, 'cgv', 'cgv-export', 'cgv-archivage', 'privacy', 'cookies']) assert.ok(h.includes(`id="${id}"`), `${l}: ${id}`);
    // the notice comes first, in the page's language, with a link to the French text
    const at = h.indexOf('class="note legal-binding"');
    assert.ok(at > 0 && at < h.indexOf('id="cgv-champ"') && at < h.indexOf('class="cgv-version"'), `${l}: the binding notice at the top`);
    const notice = /<p class="note legal-binding">([\s\S]*?)<\/p>/.exec(h)?.[1] || '';
    assert.match(notice, BINDING[l], `${l}: the notice says only the French text binds`);
    assert.ok(notice.includes(`<a href="${path('fr', 'legal')}#cgv" hreflang="fr">`), `${l}: the notice links to the French terms`);
    assert.ok(h.includes(versionText(l)), `${l}: the version`);
    // the live spans, where worker/live-page.ts rewrites them
    assert.match(h, /<span data-cgv-max>30<\/span>/, `${l}: the longest cut`);
    const free = /<span data-cgv-free>([^<]*)<\/span>/.exec(h)?.[1] || '';
    assert.ok(free.trim() && free === freeLineFor(l, undefined), `${l}: the free-delivery words: ${free}`);
    // the facts, as the French text has them
    for (const s of [BRAND.email, payMeans(l), '262 I', 'CN23', 'Colissimo International', 'Stripe', 'L213-1', 'D213-2', 'L216-1', 'L221-28', 'L217-3', '1641', 'L. 241-5', 'R631-3', '120', '30', '14', '90', '400', 'cnil.fr'])
      assert.ok(words.includes(s), `${l}: ${s}`);
    const dn = new Intl.DisplayNames([LANG_INFO[l].intl], { type: 'region' });
    for (const m of MARKETS.filter(x => x.active && x.export)) {
      const n = dn.of(m.country)!;
      assert.ok(words.includes(n), `${l}: ${m.country} (${n}) among the countries outside the EU`);
    }
    assert.equal((/<div class="cgv-box"[\s\S]*?<\/div>/.exec(h)?.[0].match(/<p>/g) || []).length, frBox, `${l}: the whole guarantee box`);
    assert.equal((/<div class="cgv-form">[\s\S]*?<\/div>/.exec(h)?.[0].match(/<p>/g) || []).length, frForm, `${l}: the whole model form`);
    assert.ok(h.includes('href="#privacy"'), `${l}: art. 8 points to the privacy text`);
    // the account page and the consent link as the page's own menu and footer name them
    const cookies = /<h2 id="cookies">[\s\S]*$/.exec(h)?.[0] || '';
    assert.ok(cookies.includes(labels(l).account) && cookies.includes(labels(l).cookies), `${l}: the account and consent link names`);
    // no French left, no currency sentence, nothing the shop never says
    assert.doesNotMatch(words, FRENCH, `${l}: French words`);
    assert.doesNotMatch(h, /\slang="fr"/, `${l}: no French block`);
    for (const bad of NEVER) assert.doesNotMatch(words, bad, `${l}: ${bad}`);
    assert.doesNotMatch(words, /always in euros|immer in Euro|siempre en euros|sempre in euro|دائمًا باليورو/i, `${l}: no currency note`);
  }
});

test('the free-delivery words follow the owner’s settings in every language, and the live page rewrites them to the same text', () => {
  type DS = typeof DEFAULT_SETTINGS;
  const withFree = (free: Partial<DS['free']>): DS => ({ ...DEFAULT_SETTINGS, free: { ...DEFAULT_SETTINGS.free, ...free } });
  for (const l of LANGS) {
    const d = (s: DS) => ({ settings: s, prices: [] });
    assert.equal(freeLineFor(l, d(withFree({ on: false }))), '', `${l}: off, no words`);
    assert.match(freeLineFor(l, d(withFree({ thresholdMinor: 9500 }))), /95/, `${l}: the threshold`);
    assert.notEqual(freeLineFor(l, d(withFree({ rule: 'all-full-price' } as Partial<DS['free']>))), freeLineFor(l, d(DEFAULT_SETTINGS)), `${l}: the rule`);
    // baked at the deploy with that day's settings; the owner changes them afterwards
    const baked = cgvFor({ lang: l, shop: { maxMetres: 30 }, delivery: d(withFree({ thresholdMinor: 10000 })) });
    for (const [maxMetres, s] of [[20, DEFAULT_SETTINGS], [12, withFree({ thresholdMinor: 9500 })], [30, withFree({ on: false })]] as [number, DS][])
      assert.equal(patchCutMax(patchFreeWords(baked, s, l), maxMetres), cgvFor({ lang: l, shop: { maxMetres }, delivery: d(s) }), `${l}: ${maxMetres} m, ${JSON.stringify(s.free)}`);
  }
});

test('the built legal pages: French on the French page, the page’s own language everywhere else, no French block left', () => {
  ensureBuilt();
  for (const l of LANGS) {
    const html = readFileSync(join('dist', path(l, 'legal'), 'index.html'), 'utf8');
    const section = /<section class="wrap section prose legal-page">[\s\S]*?<\/section>/.exec(html)?.[0] || '';
    assert.ok(section.includes('id="cgv-export"') && section.includes(versionText(l)), `${l}: terms v4`);
    if (l === 'fr') { assert.match(section, /Le contrat est conclu en français\./); assert.ok(!section.includes('legal-binding'), 'fr: the binding text needs no notice'); continue; }
    assert.ok(section.includes('class="note legal-binding"'), `${l}: the binding notice`);
    assert.doesNotMatch(text(section), FRENCH, `${l}: French words on the page`);
    assert.doesNotMatch(section, /\slang="fr"|legal-fr-only|legal-archive/, `${l}: no French block`);
    assert.match(html, new RegExp(`<html lang="${l}"`), `${l}: the page's language`);
  }
});
