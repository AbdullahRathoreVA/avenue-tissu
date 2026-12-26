// The legal pages show contact details only (Abdullah, 10 Dec 2026 ~22:15, QUEUE.md item 7). Each test failed first.
//   LC1  no public page names a seller-identity row (raison sociale, forme juridique, capital social, siège social, SIREN,
//        immatriculation / RCS, TVA, directeur de la publication), in six languages, in its text or its structured data
//   LC2  no public page or dictionary says « à compléter », « to be completed », « identité légale à compléter » or their
//        translations (admin-only invoice drafts keep their own gap warnings)
//   LC3  the publisher block: support@avenuetissu.com, a phone row only once BRAND.phone is set (one line), the short
//        demonstration text while payments are off, and the host (Cloudflare)
//   LC4  the payment go-live gate stays locked until the seller identity is back (name, geographic address, SIREN, VAT
//        status), whatever the pages show; PAYMENT_LIVE alone never opens real payment
//   LC5  the checkout seller line and the advisor's seller answer carry no blank
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync, readdirSync, rmSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { BRAND } from '../src/config/brand.ts';
import { contactRows, paymentGate, seller } from '../src/config/legal.ts';
import { demoNote } from '../src/config/demo-note.ts';
import { path } from '../src/config/routes.ts';
import { DICTS, T } from '../src/data/load.ts';
import { paymentLive } from '../src/worker/prices.ts';
import { openPaymentGate } from './seller-gate.ts';

const LANGS = ['fr', 'en', 'es', 'de', 'it', 'ar'] as const;
const OUT = '.real-test/legal-contact';
execFileSync(process.execPath, ['--no-warnings', 'scripts/build.ts', '--real=tests/fixtures/real', `--out=${OUT}`, '--sample-models=none'], { stdio: 'pipe' });
test.after(() => rmSync(OUT, { recursive: true, force: true }));

const files = (d: string, acc: string[] = []) => { for (const f of readdirSync(d)) { const p = join(d, f); if (statSync(p).isDirectory()) files(p, acc); else acc.push(p.replace(/\\/g, '/')); } return acc; };
/** Owner and staff screens and their scripts (the admin's invoice drafts may keep their gap warnings). */
const STAFF = /\/(admin|atelier|display|equipe|audit)\/|\/client\/(admin[\w-]*|backend|screen|staff-app|staff-sw|ticket|xlsx)\.js$|\/core\/(help|invoice-doc|documents)\.js$|\/config\/brand\.js$/;
const all = files(OUT).filter(f => !STAFF.test(f));
const pages = all.filter(f => f.endsWith('.html'));
const entities: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', '#39': "'" };
const decode = (s: string) => s.replace(/&(#?\w+);/g, (m, k: string) => entities[k] ?? m);
/** What a page says: its text without scripts and styles, plus the texts in attributes. */
const said = (html: string) => decode(`${html.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/g, ' ').replace(/<[^>]+>/g, ' ')} ${[...html.matchAll(/\s(?:alt|title|aria-label|placeholder|content)="([^"]*)"/g)].map(m => m[1]).join(' ')}`);

/** A seller-identity row's label, in the six languages (the labels the legal notice used to print). */
const IDENTITY = new RegExp([
  'raison sociale', 'forme juridique', 'capital social', 'si[eè]ge social', '\\bsiren\\b', '\\bsiret\\b', 'immatriculation', '\\brcs\\b', 'tva intracommunautaire', 'n° de tva', 'directeur de la publication',
  'company name', 'legal form', 'share capital', 'registered office', 'trade and companies register', 'eu vat number', 'vat number', 'publication director',
  'raz[oó]n social', 'forma jur[ií]dica', 'domicilio social', 'registro mercantil', 'nif-iva', 'director de la publicaci[oó]n',
  'rechtsform', 'stammkapital', 'handelsregister', 'ust-idnr', 'verantwortlich f[uü]r den inhalt',
  'ragione sociale', 'forma giuridica', 'capitale sociale', 'sede legale', 'registro delle imprese', 'partita iva', 'direttore della pubblicazione',
  'اسم الشركة', 'الشكل القانوني', 'رأس المال', 'المقر الرئيسي', 'السجل التجاري', 'رقم ضريبة القيمة المضافة', 'مدير النشر',
].join('|'), 'iu');
/** A blank still to be filled in, or a « legal identity still being completed » note, in the six languages. */
const BLANK = new RegExp([
  '[àa] compl[ée]ter', 'to be completed', 'being completed', 'identit[ée] l[ée]gale', 'legal identity', '[àa] d[ée]signer',
  'por completar', 'datos legales pendientes', '«\\s*pendiente\\s*»','se est[aá]n completando', 'identidad legal',
  'zu erg[äa]nzen', 'wird erg[äa]nzt', 'werden gerade erg[äa]nzt', 'rechtliche (?:identit[äa]t|angaben)',
  'da completare', 'in via di completamento', 'identit[àa] legale',
  'قيد الاستكمال', 'يُستكمل', 'تُستكمل', 'الهوية القانونية',
].join('|'), 'iu');

test('LC1: no public page names a seller-identity row, in its text or its structured data', () => {
  assert.ok(pages.length > 400, `${pages.length} pages`);
  for (const l of LANGS) assert.ok(pages.some(f => f.endsWith(`${path(l, 'legal')}index.html`)), `${l}: the legal notice is built`);
  const hits: string[] = [], ld: string[] = [];
  for (const f of pages) {
    const html = readFileSync(f, 'utf8'), m = IDENTITY.exec(said(html));
    if (m) hits.push(`${f}: ${m[0]}`);
    for (const [, json] of html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)) {
      const k = /"(legalName|taxID|vatID|address|telephone|founder|duns|iso6523Code|leiCode)"\s*:/.exec(json);
      if (k) ld.push(`${f}: ${k[1]}`);
    }
  }
  assert.deepEqual(hits, []);
  assert.deepEqual(ld, []);
});

test('LC2: no public page, script, data file or dictionary says a legal detail is still to be completed', () => {
  const hits: string[] = [];
  for (const f of all.filter(x => /\.(html|js|json|txt|xml)$/.test(x))) {
    const s = readFileSync(f, 'utf8'), m = BLANK.exec(f.endsWith('.html') ? said(s) : s);
    if (m) hits.push(`${f}: …${s.slice(Math.max(0, m.index - 30), m.index + 40)}…`);
  }
  assert.deepEqual(hits, []);
  for (const l of LANGS) for (const [k, v] of Object.entries(DICTS[l])) assert.doesNotMatch(String(v), BLANK, `${l} ${k}`);
});

test('LC3: the publisher block shows the e-mail, the demonstration text and the host; the phone is one setting', () => {
  for (const l of LANGS) {
    const html = readFileSync(join(OUT, path(l, 'legal'), 'index.html'), 'utf8');
    const block = /<h2 id="publisher">[\s\S]*?(?=<h2 id="host">)/.exec(html)?.[0] || '';
    assert.match(block, /<a href="mailto:support@avenuetissu\.com">support@avenuetissu\.com<\/a>/, `${l}: the e-mail`);
    assert.equal((block.match(/<dt>/g) || []).length, 1, `${l}: the e-mail is the only row while no phone is set`);
    assert.ok(demoNote(l).includes('Avenue Tissu') && said(block).includes(demoNote(l)), `${l}: the demonstration text`);
    assert.match(html, /<h2 id="host">[\s\S]*?Cloudflare, Inc\./, `${l}: the host`);
    assert.doesNotMatch(html, /href="tel:/, `${l}: no phone while none is set`);
    // terms v4 (22 Dec 2026): each page shows the terms in its own language (legal-i18n.ts), the French ones binding
    assert.match(html, /<div><h2 id="cgv">/, `${l}: the terms in the page's own language`);
    assert.doesNotMatch(html, /<div lang="fr" dir="ltr">/, `${l}: no French block`);
  }
  // owner, 11 Dec 2026: no « demonstration », only what is true (tests/ship-1211-wording.test.ts)
  assert.match(demoNote('fr'), /^Avenue Tissu est une boutique en ligne de tissus d’habillement vendus au mètre\. Aucun paiement n’est encore encaissé\.$/);
  assert.match(demoNote('en'), /online shop of clothing fabric sold by the metre\. No payment is taken yet\.$/);
  for (const l of LANGS) assert.deepEqual(contactRows(l).map(r => r[1]), [BRAND.email], `${l}: e-mail only`);
  const was = BRAND.phone;
  try {
    BRAND.phone = '+33 1 00 00 00 00';
    for (const l of LANGS) assert.deepEqual(contactRows(l).map(r => r[1]), [BRAND.email, '+33 1 00 00 00 00'], `${l}: the phone row appears once set`);
  } finally { BRAND.phone = was; }
  assert.equal(BRAND.phone, '', 'no phone until Abdullah gives the number');
});

test('LC4: the payment go-live gate stays locked until the seller identity is back', () => {
  assert.deepEqual(paymentGate(), { open: false, missing: ['name', 'address', 'siren', 'vat'] });
  const full = { ...BRAND, legalName: 'Exemple SAS', address: '1 rue Exemple, 75001 Paris', siren: '000000000', vatNumber: 'FR00000000000' };
  assert.deepEqual(paymentGate(full), { open: true, missing: [] });
  for (const k of ['legalName', 'address', 'siren', 'vatNumber'] as const) assert.equal(paymentGate({ ...full, [k]: BRAND[k] }).open, false, `${k} missing keeps it locked`);
  // PAYMENT_LIVE alone never opens real payment while the gate is locked; every reader goes through paymentLive()
  assert.equal(paymentLive({ PAYMENT_LIVE: '1' }), false);
  assert.equal(paymentLive({}), false);
  const close = openPaymentGate();
  try { assert.equal(paymentLive({ PAYMENT_LIVE: '1' }), true, 'with the identity back, the switch opens it'); assert.equal(paymentLive({}), false); } finally { close(); }
  assert.equal(paymentGate().open, false);
  for (const f of files('src/worker').filter(x => x.endsWith('.ts') && !x.endsWith('/prices.ts')))
    assert.doesNotMatch(readFileSync(f, 'utf8'), /PAYMENT_LIVE\s*===/, `${f} reads PAYMENT_LIVE through paymentLive()`);
});

test('LC5: the checkout seller line and the advisor’s seller answer carry no blank', () => {
  for (const l of LANGS) {
    assert.equal(seller(l), 'Avenue Tissu', l);
    const line = T[l]('co.seller', { seller: seller(l) }), ans = T[l]('c.seller', { email: BRAND.email, countries: 'France' });
    assert.doesNotMatch(line, BLANK, l); assert.doesNotMatch(ans, BLANK, l); assert.doesNotMatch(ans, IDENTITY, l);
    assert.ok(ans.includes(BRAND.email), `${l}: the advisor gives the address`);
  }
});
