// The owner's rule, checked on 5 Dec 2026: the word « Privmat » never appears on the public site. It was on every
// product page (the title, a « Matière » row and « Matière : Privmat » under « À propos »), in the care article, and in
// the other languages as Privmat, Privmat, Privmat and privmat. The family « Peach » names these fabrics;
// what they are made of is said only once the supplier confirms it in writing.
//   B1  no public page, sitemap or text file of a built shop names it, in any language (data-* keys are not text)
//   B2  a product page: titled with its family, no « Matière » row, « Composition : … being confirmed » under « À propos »
//   B3  no public dictionary text names it: a search, a suggestion or the rules advisor shows « Peach »
//   B4  the AI advisor is never given the word, and an answer that uses it is refused
//   B5  the staff praise drafts: never given the word, and a draft that uses it is refused
//   B6  the search does not know the word (no shipped file spells it): typed, it is never said to mean « Peau de pêche »
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { familyPublicName } from '../src/core/fabric-family.ts';
import { PRIVATE_WORDS, isPrivateMaterial } from '../src/worker/private-material.ts';
import { pick } from '../src/core/i18n.ts';
import { system, check } from '../src/worker/chat.ts';
import { praiseOk, factsText } from '../src/worker/praise.ts';
import { search } from '../src/core/search.ts';
import type { ProductPublic } from '../src/core/types.ts';
import fr from '../src/i18n/fr.ts';
import en from '../src/i18n/en.ts';
import es from '../src/i18n/es.ts';
import de from '../src/i18n/de.ts';
import it from '../src/i18n/it.ts';
import ar from '../src/i18n/ar.ts';

const OUT = '.real-test/privmat';
execFileSync(process.execPath, ['--no-warnings', 'scripts/build.ts', '--real=tests/fixtures/omega', `--out=${OUT}`, '--sample-models=none'], { stdio: 'pipe' });
const walk = (d: string): string[] => readdirSync(d).flatMap(f => { const p = join(d, f); return statSync(p).isDirectory() ? walk(p) : [p]; });
const pub = walk(OUT).filter(f => /\.(html|xml|txt|webmanifest)$/.test(f) && !/[\\/](admin|atelier|display|equipe|audit)[\\/]/.test(f));
/** What a visitor can read: the page without its data-* attributes (machine keys; since the second check of 11 Dec 2026 no
 * public file carries the word at all, tests/public-files.test.ts P1). */
const text = (f: string) => readFileSync(f, 'utf8').replace(/\sdata-[\w-]+=("[^"]*"|'[^']*')/g, '');
const cat = JSON.parse(readFileSync(join(OUT, 'data/catalog.json'), 'utf8')) as { products: ProductPublic[]; paths: Record<string, string>; fabricSeg: Record<string, string> };
const real = cat.products.filter(p => p.real);
const LANGS = ['fr', 'en', 'es', 'de', 'it', 'ar'] as const;
const DICTS: Record<string, Record<string, string>> = { fr, en, es, de, it, ar };

test('the private words: every spelling the shop and the checks met', () => {
  for (const w of ['Privmat', 'privmat', 'priv-mat', 'Privmat', 'Privmat', 'privmat', 'privmat', 'Privmat', 'privmat', 'privmat', 'privmat'])
    assert.match(w, PRIVATE_WORDS, w);
  for (const ok of ['Peach', 'un fil polyester ordinaire', 'ordinary polyester thread', 'ein gewöhnliches Polyestergarn', 'Coton', 'Popeline de coton'])
    assert.doesNotMatch(ok, PRIVATE_WORDS, ok);
  assert.equal(isPrivateMaterial('peachskin'), true, 'the neutral key (second check, 11 Dec 2026)');
  assert.equal(isPrivateMaterial('privmat'), true, 'a key or a typed word from before');
  assert.equal(isPrivateMaterial('cotton'), false);
  assert.equal(isPrivateMaterial(''), false);
});

test('B1: no public page, sitemap or text file names the private material, in any language', () => {
  assert.ok(pub.length > 100, `${pub.length} files`);
  assert.ok(real.length >= 2 && real.every(p => p.material === 'peachskin'), 'the fixture has the Peach fabrics');
  const hits = pub.flatMap(f => { const m = new RegExp(`.{0,50}(?:${PRIVATE_WORDS.source}).{0,30}`, 'i').exec(text(f)); return m ? [`${f}: ${m[0]}`] : []; });
  assert.deepEqual(hits, []);
});

test('B2: a product page is titled with its family, has no « Matière » row, and says the composition is being confirmed', () => {
  const ROW: Record<string, string> = { fr: 'Matière', en: 'Material', es: 'Material', de: 'Material', it: 'Materiale', ar: 'الخامة' };
  for (const l of LANGS) for (const p of real) {
    const h = readFileSync(join(OUT, l, cat.fabricSeg[l], cat.paths[`${l}:${p.id}`], 'index.html'), 'utf8');
    // the family's name in the page's language since Owner's order of 10 Dec 2026 (« Peau de pêche », « Peach skin »…)
    assert.ok(h.includes(`<title>${pick(p.name, l)} · ${familyPublicName('peach', l)} · Avenue Tissu</title>`), `${l} ${p.id}: the title names the family`);
    assert.ok(!h.includes(`<th scope="row">${ROW[l]}</th>`), `${l} ${p.id}: no material row`);
    const made = /<p class="about-made" data-made-of>([^<]+)<\/p>/.exec(h)?.[1] || '';
    assert.ok(made.startsWith(DICTS[l]['pdp.composition']) && made.endsWith(DICTS[l]['pdp.compToCome']), `${l} ${p.id}: ${made}`);
  }
  // a fact, or nothing, in the facts table (Atelier): no placeholder row there
  const h = readFileSync(join(OUT, 'fr', cat.fabricSeg.fr, cat.paths[`fr:${real[0].id}`], 'index.html'), 'utf8');
  assert.ok(!h.slice(h.indexOf('<table'), h.indexOf('</table>')).includes(fr['pdp.compToCome']));
});

test('B3: no public dictionary text names it; the material key reads the family’s name wherever a search or the advisor shows it', () => {
  for (const l of LANGS) {
    const bad = Object.entries(DICTS[l]).filter(([, v]) => PRIVATE_WORDS.test(v)).map(([k]) => k);
    assert.deepEqual(bad, [], l);
    // since Owner's order of 10 Dec 2026 (each language its own name; finisher review): the family's name in that language
    assert.equal(DICTS[l]['mat.peachskin'], DICTS[l]['type.peach'], l);
    assert.ok(DICTS[l]['pdp.compToCome'], `${l}: the « being confirmed » words`);
  }
});

test('B4: the AI advisor is never given the word, and an answer that uses it is refused', () => {
  const prompt = system(cat.products, [], 'fr', 'FR', '2026-12-05');
  const lines = prompt.split('\n').filter(x => /^[a-z0-9-]+ \| OUR OWN FABRIC \| /.test(x));
  assert.ok(lines.length >= 2);
  for (const x of lines) { assert.doesNotMatch(x, PRIVATE_WORDS, x); assert.match(x, /composition being confirmed by the supplier/); }
  assert.doesNotMatch(prompt, PRIVATE_WORDS);
  for (const [l, a] of [['fr', 'Ce tissu Peach est un privmat doux, parfait pour une robe.'], ['en', 'This Peach fabric is a privmat, soft and easy to sew.'], ['ar', 'هذا القماش privmat ناعم ومناسب للفساتين.']] as const)
    assert.equal(check(a, cat.products, l).ok, false, a);
  assert.equal(check('Ce tissu Peach a un toucher peau de pêche ; sa composition exacte est en cours de confirmation.', cat.products, 'fr').ok, true);
});

test('B5: the staff praise drafts are never given the word, and a draft that uses it is refused', () => {
  assert.ok(!praiseOk('Un privmat doux et facile à coudre, agréable à porter au quotidien.', ''));
  assert.ok(!praiseOk('Ein weicher Privmat, angenehm zu tragen und leicht zu nähen.', ''));
  assert.ok(praiseOk('Un tissu doux au toucher peau de pêche, agréable à porter au quotidien.', ''));
  const facts = factsText({ family: 'Fibrane peach', material: 'Privmat', composition: '', widthCm: 110 });
  assert.doesNotMatch(facts, PRIVATE_WORDS);
  assert.match(facts, /family: Fibrane peach/);
  assert.match(factsText({ family: '', material: 'Coton', composition: '', widthCm: null }), /material: Coton/, 'other materials are still given');
});

test('B6: the search does not know the word (it is in no shipped file), so a visitor who types it is never told it means « Peau de pêche »', () => {
  // release check of 11 Dec 2026: the search kept the spellings backwards in core/lexicon.ts and answered « Nous avons compris :
  // Peau de pêche », which told anyone the private material of the Peach fabrics
  // typed, it reads like any word the search has no entry for: the same answer as with another first letter (23 Dec 2026:
  // compared with that word rather than with a fibre, so the test says nothing of what the word holds)
  for (const q of ['privmat', 'privmat', 'priv mat', 'privmat']) {
    const r = search(real, q), plain = search(real, 'x' + q.slice(1));
    assert.ok(!r.parsed.concepts.some(c => c.id === 'peachskin' || c.id === 'peach'), q);
    assert.deepEqual(r.parsed.concepts.map(c => c.id), plain.parsed.concepts.map(c => c.id), `${q}: read as any unknown word`);
    assert.deepEqual(r.matches.map(m => m.product.id), plain.matches.map(m => m.product.id), `${q}: answered as any unknown word`);
  }
  for (const q of ['peau de pêche', 'peach']) assert.equal(search(real, q).matches.length, real.length, `${q}: the shop's own words still find them`);
});
