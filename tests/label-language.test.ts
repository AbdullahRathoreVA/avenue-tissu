// Owner's desktop screenshot of 10 Dec 2026: the English page /en/fabrics/ showed « Offre de Noël » in its top menu.
// Cause: an offer of this browser's demonstration back office (localStorage `linore.offers`) was added to the public menu
// by client/offers.ts although it reaches no fabric of the shop (the copy has no `cover`), under `name[l] || name.fr`;
// and the back office's offer form copied the French name into every other language when they were left empty.
//   LL1  an offer's name is its own language's, never another one: a name saved only in French (or copied from it) is
//        French only, and another language shows its own generic word
//   LL2  an offer that reaches no fabric of this shop is never listed in the menu; one that reaches only samples goes
//        with them (data-sample)
//   LL3  every place that names an offer uses that one rule (menu, offer heading, offer page), and the back office
//        stores only the names it was given
//   LL4  a built shop, six languages: no season or offer label of another language in the menus, strip, cards and bands
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { offerLabel, offerName, offerReach } from '../src/core/offers.ts';
import type { Collection, Lang } from '../src/core/types.ts';
import fr from '../src/i18n/fr.ts';
import en from '../src/i18n/en.ts';
import es from '../src/i18n/es.ts';
import de from '../src/i18n/de.ts';
import it from '../src/i18n/it.ts';
import ar from '../src/i18n/ar.ts';

const LANGS = ['fr', 'en', 'es', 'de', 'it', 'ar'] as const;
const D: Record<Lang, Record<string, string>> = { fr, en, es, de, it, ar };
const T = (l: Lang) => (k: string) => D[l][k] ?? k;
const col = (name: Collection['name'], o: Partial<Collection> = {}): Collection => ({ id: 'offre-de-noel', name, active: true, from: '2026-12-01', to: '2026-12-26', order: 9, productIds: [], nav: true, discountPct: 20, scope: 'materials', materials: ['velvet'], ...o });

test('LL1: an offer is named in the page’s language only; a French-only name (or its copies) never reaches another language', () => {
  for (const l of LANGS) assert.ok(D[l]['offer.generic'] && D[l]['offer.generic'] !== 'offer.generic', `${l}: offer.generic`);
  assert.notEqual(D.en['offer.generic'], D.fr['offer.generic']);
  const full = col({ fr: 'Offre de Noël', en: 'Christmas offer', es: 'Oferta de Navidad', de: 'Weihnachtsangebot', it: 'Offerta di Natale', ar: 'عرض الميلاد' });
  for (const l of LANGS) assert.equal(offerName(full, l), full.name[l]);
  // saved by the old form with English left empty: every language held the French name
  const copied = col(Object.fromEntries(LANGS.map(l => [l, 'Offre de Noël'])));
  assert.equal(offerName(copied, 'fr'), 'Offre de Noël');
  for (const l of LANGS.filter(x => x !== 'fr')) {
    assert.equal(offerName(copied, l), '', `${l}: a copy of the French is not ${l}`);
    assert.equal(offerLabel(copied, l, T(l)), D[l]['offer.generic'], `${l}: the page’s own word`);
  }
  // only French given
  const frOnly = col({ fr: 'Offre de Noël' });
  assert.equal(offerLabel(frOnly, 'fr', T('fr')), 'Offre de Noël');
  for (const l of LANGS.filter(x => x !== 'fr')) assert.equal(offerLabel(frOnly, l, T(l)), D[l]['offer.generic'], l);
  // French and English given, the others empty: English on the English page, each other page its own word
  const two = col({ fr: 'Offre de Noël', en: 'Christmas offer' });
  assert.equal(offerLabel(two, 'en', T('en')), 'Christmas offer');
  assert.equal(offerLabel(two, 'de', T('de')), D.de['offer.generic']);
  // a name the same in several languages because it is a proper name stays (only a copy into all five counts as French)
  const bf = col({ fr: 'Black Friday', en: 'Black Friday', es: 'Black Friday', de: 'Black Friday', it: 'Black Friday', ar: 'الجمعة البيضاء' });
  assert.equal(offerName(bf, 'en'), 'Black Friday');
});

test('LL2: an offer that reaches no fabric of this shop is not listed; one that reaches only samples goes with them', () => {
  const real = [{ id: 'at-000001', material: 'privmat', collections: [], real: true as const }];
  const sample = { id: 'vel-opera', material: 'velvet', collections: [], sample: true as const };
  // the demonstration back office's Christmas offer (velvet, satin…): the shop of real Peach fabrics has none of them
  const sandbox = col({ fr: 'Offre de Noël' });
  assert.equal(offerReach(sandbox, real, '2026-12-10'), 'none');
  assert.equal(offerReach(sandbox, [...real, sample], '2026-12-10'), 'sample');
  // the owner's own sale reaches his real fabrics
  assert.equal(offerReach(col({ fr: '−20 %' }, { real: true, scope: 'manual', productIds: ['at-000001'] }), real, '2026-12-10'), 'real');
  // the browser decides it for an offer that came without `cover` (a copy kept by this browser's back office)
  const src = readFileSync('src/client/offers.ts', 'utf8');
  assert.match(src, /offerReach\(/, 'client/offers.ts works the reach out');
  assert.match(src, /=== 'none'/, 'and leaves an offer out when it reaches nothing');
});

test('LL3: every place that names an offer uses the one rule; the back office stores only the names it was given', () => {
  const uses: [string, RegExp][] = [['src/client/offers.ts', /offerLabel\(/], ['src/client/listing.ts', /offerLabel\(/], ['src/views/site.ts', /offerLabel\(/], ['scripts/build.ts', /offerLabel\(/]];
  for (const [f, re] of uses) assert.match(readFileSync(f, 'utf8'), re, f);
  // the fallback that put the French name on every page is gone from the public code
  for (const f of ['src/client/offers.ts', 'src/client/listing.ts', 'scripts/build.ts']) assert.doesNotMatch(readFileSync(f, 'utf8'), /\.name\[l\] \|\| (?:c|col)\.name\.fr/, f);
  const form = readFileSync('src/client/admin-offers.ts', 'utf8');
  for (const l of ['en', 'es', 'de', 'it', 'ar']) assert.match(form, new RegExp(`name="name_${l}"`), `the form asks for the ${l} name`);
  assert.doesNotMatch(form, /\|\| fr\b/, 'an empty language is not filled with the French');
  const fra = readFileSync('src/client/admin-fr.ts', 'utf8');
  for (const s of ['Name (Spanish, optional)', 'Name (German, optional)', 'Name (Italian, optional)', 'Name (Arabic, optional)']) assert.ok(fra.includes(`"${s}"`), `admin-fr: ${s}`);
});

// ---------- LL4: a built shop in six languages ----------
const OUT = '.real-test/labels';
execFileSync(process.execPath, ['--no-warnings', 'scripts/build.ts', '--real=tests/fixtures/real', `--out=${OUT}`, '--sample-models=none'], { stdio: 'pipe' });
const walk = (d: string): string[] => readdirSync(d).flatMap(f => { const p = join(d, f); return statSync(p).isDirectory() ? walk(p) : [p]; });
const unesc = (s: string) => s.replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&').replace(/<[^>]+>/g, '').trim();
/** The season and offer labels a page shows: menu offers, the season line of the strip and above the title, the cards'
 * and the band's titles, and the offer page's heading. */
const labels = (h: string) => [
  ...[...h.matchAll(/<li data-promo="[^"]+"[^>]*><a[^>]*>([\s\S]*?)<\/a>/g)].map(m => m[1]),
  ...[...h.matchAll(/<a class="at-fact at-fact-ev"[^>]*data-name="([^"]*)"[^>]*>([\s\S]*?)<\/a>/g)].flatMap(m => [m[1], m[2]]),
  ...[...h.matchAll(/<p class="at-kick"[^>]*>([\s\S]*?)<\/p>/g)].flatMap(m => unesc(m[1]).split(' · ')),
  ...[...h.matchAll(/<p class="evc-kick">[\s\S]*?<span>([\s\S]*?)<\/span>/g)].flatMap(m => unesc(m[1]).split(' · ')),
  ...[...h.matchAll(/<h2 id="evc-[^"]+" data-evc-title>([\s\S]*?)<\/h2>/g)].map(m => m[1]),
  ...[...h.matchAll(/<div class="at-season">[\s\S]*?<h2>([\s\S]*?)<\/h2>/g)].map(m => m[1]),
  ...(h.includes('data-list="collection:') ? [/<header class="wrap list-head"><h1>([\s\S]*?)<\/h1>/.exec(h)?.[1] || ''] : []),
].map(unesc).filter(Boolean);

test('LL4: a built shop shows no season or offer label of another language, in six languages', () => {
  const offers = JSON.parse(readFileSync(join(OUT, 'data/offers.json'), 'utf8')) as Collection[];
  const keys = Object.keys(fr).filter(k => /^(sea\.|at\.rib\.|tick\.|offer\.)/.test(k));
  assert.ok(keys.length > 40, `${keys.length} season and offer keys`);
  const named = (l: Lang) => [...keys.map(k => D[l][k]), ...offers.map(o => offerLabel(o, l, T(l)))];
  const pages = walk(OUT).filter(f => f.endsWith('index.html'));
  let seen = 0;
  for (const l of LANGS) {
    const own = new Set(named(l));
    const foreign = new Set(LANGS.filter(m => m !== l).flatMap(m => named(m)).filter(s => s && !own.has(s)));
    for (const f of pages.filter(x => x.replace(/\\/g, '/').includes(`/${l}/`))) {
      const h = readFileSync(f, 'utf8');
      if (!h.includes(`<html lang="${l}"`)) continue;
      for (const s of labels(h)) { seen++; assert.ok(!foreign.has(s), `${f}: « ${s} » is another language’s label`); }
    }
  }
  assert.ok(seen > 200, `${seen} labels checked`);
});
