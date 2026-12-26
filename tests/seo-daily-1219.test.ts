// Daily SEO run of 19 Dec 2026: the 3D Studio's « materials explained » list links only to pages the build makes.
// The live shop's silk fabrics all sit in a public family, so build.ts made no /fr/tissus/soie/ page and the link was a 404.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { studioMaterials } from '../src/views/site.ts';

const P = (material: string, family?: string) => ({ material, ...(family ? { family } : {}) }) as never;

test('studio materials: a material whose fabrics all sit in another public family has no link', () => {
  for (const lang of ['fr', 'en', 'es', 'de', 'it', 'ar'] as const)
    assert.ok(!studioMaterials({ lang, products: [P('silk', 'satin')], shop: undefined } as never).includes('silk'), lang);
});
test('studio materials: kept when it has its own page or a family page at the same address', () => {
  assert.deepEqual(studioMaterials({ lang: 'fr', products: [P('silk')], shop: undefined } as never), ['silk']);
  assert.deepEqual(studioMaterials({ lang: 'de', products: [P('velvet', 'velours')], shop: undefined } as never), ['velvet']);
  assert.deepEqual(studioMaterials({ lang: 'fr', products: [P('wool', 'satin'), P('wool')], shop: undefined } as never), ['wool']);
});
test('studio materials: never a private material, never one the shop does not sell', () => {
  assert.deepEqual(studioMaterials({ lang: 'fr', products: [P('peachskin'), P('cotton', 'velours')], shop: undefined } as never), []);
});

import { fitTitle } from '../src/views/site.ts';
test('page titles: a title over 70 characters drops the brand ending, never a word', () => {
  assert.equal(fitTitle('Velours · Avenue Tissu'), 'Velours · Avenue Tissu');
  const long = 'Rauten-Lochstickerei, Rosensträuße · Spitze und Stickerei · Avenue Tissu';
  assert.equal(fitTitle(long), 'Rauten-Lochstickerei, Rosensträuße · Spitze und Stickerei');
  const own = 'A'.repeat(80);
  assert.equal(fitTitle(own), own, 'a title without the brand ending is left whole');
});

import { clip } from '../src/views/site.ts';
test('meta descriptions: a 200-character one ends at a word within 160 characters', () => {
  const d = 'Stoff '.repeat(34).trim();
  const c = clip(d, 160);
  assert.ok(c.length <= 161 && c.endsWith('…') && !/\s…$/.test(c), c);
});
