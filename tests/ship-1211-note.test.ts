// Poplin LOAD.md hard stop 3 (11 Dec 2026): when a visitor searches a material the shop does not sell (« coton »), the
// search page says « Aucun tissu en coton pour l'instant. Voici nos tissus, en … » and named each match's material by its
// label, a private one too: a poplin (private material key) would have been called « peau de pêche ». The note now names
// a private material by the product's public family (the Peach prints keep « peau de pêche », their family's name).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { materialsSaid } from '../src/core/fabric-family.ts';
import { search } from '../src/core/search.ts';
import { T } from '../src/data/load.ts';
import { designToProduct, liveMediaUrl } from '../src/core/design.ts';
import { poplinDesign, LANGS } from './ship-1211-poplin.ts';

const PEACH = /peau de p[êe]che|peach skin|piel de melocot[óo]n|pfirsichhaut|pelle di pesca|جلد الخوخ/i;
const fixture = JSON.parse(readFileSync('tests/fixtures/real/catalogue.json', 'utf8')).designs as Record<string, unknown>[];
const satin = { ...structuredClone(fixture[1]), id: '0f1ce5e0-0000-4000-8000-0000000000b1', type: 'satin', family: 'satin', material: 'satin', pattern: 'solid',
  name: 'Satin', nameI18n: { fr: 'Satin', en: 'Satin', es: 'Raso', de: 'Satin', it: 'Raso', ar: 'ساتان' } };
// the Peach prints as the live shop has them since release/1210: material key `peachskin` (the fixture keeps the old key)
const peach = { ...structuredClone(fixture[0]), material: 'peachskin' };
const make = (ds: Record<string, unknown>[]) => ds.map(d => designToProduct(d as never, liveMediaUrl, '2026-12-11')!);
const said = (ds: Record<string, unknown>[], l: string) => materialsSaid(search(make(ds), 'coton').matches.slice(0, 24).map(m => m.product), T[l as 'fr'], l as 'fr').sort();

test('ship 11 Dec: the « no cotton » note never calls a poplin peach skin', () => {
  const want: Record<string, string[]> = { fr: ['Popeline', 'Satin'], en: ['Poplin', 'Satin'], es: ['Popelín', 'Raso'], de: ['Popeline', 'Satin'], it: ['Popeline', 'Raso'], ar: ['بوبلين', 'ساتان'] };
  for (const l of LANGS) {
    const words = said([poplinDesign(110, 1), satin], l);
    assert.deepEqual(words, [...want[l]].sort(), l);
    assert.ok(!words.some(w => PEACH.test(w)), l);
  }
});

test('ship 11 Dec: the Peach prints are still « peau de pêche » in that note', () => {
  assert.deepEqual(said([peach], 'fr'), ['Peau de pêche']);
  assert.deepEqual(said([peach, poplinDesign(150, 2)], 'en'), ['Peach skin', 'Poplin'].sort());
});
