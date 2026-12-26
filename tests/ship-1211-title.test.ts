// Ship of 11 Dec 2026, round 2: a product page's <title> never says the fabric twice (« Velours · Velours · Avenue Tissu »).
// The second part (the material, else the family's public name) is left out when the product's name already is it or
// starts with it as a whole word (« Popeline 110 cm · Avenue Tissu »); it stays otherwise (« Satinée rose · Satin · … »,
// a Peach print's « … · Peau de pêche · … »).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { designToProduct, liveMediaUrl } from '../src/core/design.ts';
import { product } from '../src/views/site.ts';
import { T } from '../src/data/load.ts';

const LANGS = ['fr', 'en', 'es', 'de', 'it', 'ar'] as const;
const today = '2026-12-12';
const fixture = JSON.parse(readFileSync('tests/fixtures/real/catalogue.json', 'utf8')).designs as Record<string, unknown>[];
const plain = (type: string, material: string, names: Record<string, string>, id: string) => ({
  ...structuredClone(fixture[0]), id, type, family: type, material, pattern: 'solid', cover: 'photo', composition: '', compositionConfirmed: false,
  name: names.fr, nameI18n: names, widthCm: 110,
});
const POP = plain('popeline', 'peachskin', { fr: 'Popeline 110 cm', en: 'Poplin 110 cm', es: 'Popelín 110 cm', de: 'Popeline 110 cm', it: 'Popeline 110 cm', ar: 'بوبلين 110 سم' }, '0f1ce5e0-0000-4000-8000-0000000000b1');
const SAT = plain('satin', 'satin', { fr: 'Satin', en: 'Satin', es: 'Raso', de: 'Satin', it: 'Raso', ar: 'ساتان' }, '0f1ce5e0-0000-4000-8000-0000000000b2');
const VEL = plain('velours', 'velvet', { fr: 'Velours', en: 'Velvet', es: 'Terciopelo', de: 'Samt', it: 'Velluto', ar: 'مخمل' }, '0f1ce5e0-0000-4000-8000-0000000000b3');
const NEAR = plain('satin', 'satin', { fr: 'Satinée rose', en: 'Satiny rose', es: 'Satinada rosa', de: 'Satinierte Rose', it: 'Satinata rosa', ar: 'وردة لامعة' }, '0f1ce5e0-0000-4000-8000-0000000000b4');
const prods = [fixture[0], POP, SAT, VEL, NEAR].map(d => designToProduct(d as never, liveMediaUrl, today)!);
const dec = (s: string) => s.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');
function titleOf(p: (typeof prods)[number], l: string): string[] {
  const c = { lang: l, t: T[l as 'fr'], mode: 'production', realCatalogue: true, base: 'https://avenuetissu.com', products: prods, now: today, day: today,
    collections: [], productPath: (x: { id: string }, ll: string) => `/${ll}/tissu/${x.id}/`, version: 'test' };
  const html: string = product(p, c as never, { fr: `/fr/tissu/${p.id}/` } as never, []);
  return dec((html.match(/<title>([^<]*)<\/title>/) || [])[1] || '').split(' · ');
}

test('ship 11 Dec round 2: a title never repeats the fabric when the name already is it or starts with it', () => {
  const [, pop, sat, vel] = prods;
  for (const l of LANGS) {
    for (const p of [pop, sat, vel]) {
      const parts = titleOf(p, l);
      assert.equal(parts.length, 2, `${l}: ${parts.join(' · ')}`);
      assert.equal(parts[1], 'Avenue Tissu', `${l}: ${parts.join(' · ')}`);
    }
  }
  assert.deepEqual(titleOf(vel, 'fr'), ['Velours', 'Avenue Tissu']);
  assert.deepEqual(titleOf(sat, 'fr'), ['Satin', 'Avenue Tissu']);
  assert.deepEqual(titleOf(pop, 'fr'), ['Popeline 110 cm', 'Avenue Tissu']);
  assert.deepEqual(titleOf(pop, 'ar'), ['بوبلين 110 سم', 'Avenue Tissu']);
});

test('ship 11 Dec round 2: the fabric stays in the title when the name does not say it as a whole word', () => {
  const near = prods[4], print = prods[0];
  for (const l of LANGS) {
    const parts = titleOf(near, l);
    assert.equal(parts.length, 3, `${l}: ${parts.join(' · ')}`);
    assert.notEqual(parts[0], parts[1]);
  }
  assert.deepEqual(titleOf(near, 'fr'), ['Satinée rose', 'Satin', 'Avenue Tissu']);
  for (const l of LANGS) {
    const parts = titleOf(print, l);
    assert.equal(parts.length, 3, `print ${l}: ${parts.join(' · ')}`);
    assert.ok(parts[1] && parts[1] !== parts[0], `print ${l}: ${parts.join(' · ')}`);
  }
});
