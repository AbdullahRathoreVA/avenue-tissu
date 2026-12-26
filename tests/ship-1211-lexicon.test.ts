// Poplin LOAD.md hard stop 2 (11 Dec 2026): « popeline / poplin / popelín / بوبلين » were filed under cotton, so a search
// for them fell back to every fabric (the shop sells no cotton) and listed the two poplins last. They are now the poplin
// family's own words, which name no fibre; both poplins come first.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CONCEPTS } from '../src/core/lexicon.ts';
import { search } from '../src/core/search.ts';
import { shopProducts } from './ship-1211-poplin.ts';
import fr from '../src/i18n/fr.ts';
import en from '../src/i18n/en.ts';
import es from '../src/i18n/es.ts';
import de from '../src/i18n/de.ts';
import it from '../src/i18n/it.ts';
import ar from '../src/i18n/ar.ts';

const FIBRE = /coton|cotton|algod|baumwoll|cotone|قطن|poly|fibran|viscos|peach|pêche|peche|melocot|pfirsich|pesca|خوخ/i;

test('ship 11 Dec: the poplin words are the poplin family, never cotton, and name no fibre', () => {
  const words = (id: string) => Object.values(CONCEPTS.find(c => c.id === id)!.terms).flat();
  assert.ok(!words('cotton').some(w => /popel|poplin|بوبلين/.test(w)), 'not under cotton');
  assert.ok(words('popeline').length >= 6);
  for (const w of words('popeline')) assert.doesNotMatch(w, FIBRE, w);
  for (const [l, d] of Object.entries({ fr, en, es, de, it, ar } as Record<string, Record<string, string>>)) {
    assert.ok(d['prop.popeline'], `${l}: the « understood » chip`);
    assert.doesNotMatch(d['prop.popeline'], FIBRE, l);
  }
});

test('ship 11 Dec: « popeline », « poplin », « popelín », « بوبلين »… list both poplins first', () => {
  const prods = shopProducts();
  for (const q of ['popeline', 'poplin', 'popelín', 'popelina', 'بوبلين', 'popeline 150', 'tissu popeline', 'poplin fabric']) {
    const r = search(prods, q);
    assert.deepEqual(r.matches.slice(0, 2).map(m => m.product.type), ['popeline', 'popeline'], q);
    assert.deepEqual(r.relaxed, [], `${q}: nothing relaxed`);
  }
});
