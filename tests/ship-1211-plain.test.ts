// Owner's order of 11 Dec 2026 (ship-now-1211, 2b; Poplin LOAD.md hard stop 5): a plain fabric is never called a print.
// The product page's about sentence, its meta description and its JSON-LD description use pdp.realPlain when the
// pattern is « solid », in forms that agree with any gender (« Popeline, couleur unie », never « Popeline uni »); the
// facts row « Motif : Uni » stays (it is right for a plain fabric); a print's sentence is unchanged.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { designToProduct, liveMediaUrl } from '../src/core/design.ts';
import { product } from '../src/views/site.ts';
import { T } from '../src/data/load.ts';

const LANGS = ['fr', 'en', 'es', 'de', 'it', 'ar'] as const;
const today = '2026-12-11';
const fixture = JSON.parse(readFileSync('tests/fixtures/real/catalogue.json', 'utf8')).designs as Record<string, unknown>[];
const plain = (type: string, material: string, names: Record<string, string>, id: string) => ({
  ...structuredClone(fixture[0]), id, type, family: type, material, pattern: 'solid', cover: 'photo', composition: '', compositionConfirmed: false,
  name: names.fr, nameI18n: names, widthCm: 110,
});
const POP = plain('popeline', 'peachskin', { fr: 'Popeline 110 cm', en: 'Poplin 110 cm', es: 'Popelín 110 cm', de: 'Popeline 110 cm', it: 'Popeline 110 cm', ar: 'بوبلين 110 سم' }, '0f1ce5e0-0000-4000-8000-0000000000a1');
const SAT = plain('satin', 'satin', { fr: 'Satin', en: 'Satin', es: 'Raso', de: 'Satin', it: 'Raso', ar: 'ساتان' }, '0f1ce5e0-0000-4000-8000-0000000000a2');
const VEL = plain('velours', 'velvet', { fr: 'Velours', en: 'Velvet', es: 'Terciopelo', de: 'Samt', it: 'Velluto', ar: 'مخمل' }, '0f1ce5e0-0000-4000-8000-0000000000a3');
const prods = [fixture[0], POP, SAT, VEL].map(d => designToProduct(d as never, liveMediaUrl, today)!);
const text = (h: string) => h.replace(/<[^>]+>/g, ' ').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
function page(p: (typeof prods)[number], l: string) {
  const c = { lang: l, t: T[l as 'fr'], mode: 'production', realCatalogue: true, base: 'https://avenuetissu.com', products: prods, now: today, day: today,
    collections: [], productPath: (x: { id: string }, ll: string) => `/${ll}/tissu/${x.id}/`, version: 'test' };
  const html: string = product(p, c as never, { fr: `/fr/tissu/${p.id}/` } as never, []);
  const ld = [...html.matchAll(/<script type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g)].map(m => m[1]).join('\n');
  return {
    about: text((html.match(/<section class="about">([\s\S]*?)<\/section>/) || [])[1] || ''),
    meta: text((html.match(/<meta name="description" content="([^"]*)"/) || [])[1] || ''),
    ld: [...ld.matchAll(/"description":\s*"((?:[^"\\]|\\.)*)"/g)].map(m => JSON.parse(`"${m[1]}"`) as string),
    facts: [...html.matchAll(/<tr><th scope="row">([^<]*)<\/th><td>([\s\S]*?)<\/td><\/tr>/g)].map(m => [text(m[1]), text(m[2])]),
  };
}
const PRINT = /\bmotif\b|\bprint\b|estampado|Muster|fantasia|نقشة/i;
const WANT: Record<string, string> = {
  fr: 'Popeline, couleur unie, 110 cm de large.', en: 'Poplin in a plain colour, 110 cm wide.', es: 'Popelina, color liso, 110 cm de ancho.',
  de: 'Popeline, einfarbig, 110 cm breit.', it: 'Popeline in tinta unita, larghezza 110 cm.', ar: 'قماش بوبلين سادة، بعرض 110 سم.',
};

test('ship 11 Dec: a plain poplin, satin or velvet is never called a print (about, meta, JSON-LD), in six languages', () => {
  for (const p of prods.slice(1)) for (const l of LANGS) {
    const g = page(p, l), where = `${p.type} ${l}`;
    for (const [k, s] of [['about', g.about], ['meta', g.meta], ...g.ld.map(d => ['JSON-LD', d])]) {
      assert.doesNotMatch(s, PRINT, `${where} ${k}: ${s.slice(0, 90)}`);
      assert.doesNotMatch(s, /Popeline uni\b|Popelina liso/, `${where} ${k}`);
    }
    if (p.type === 'popeline') {
      assert.ok(g.about.includes(WANT[l]), `${where} about: ${g.about.slice(0, 120)}`);
      assert.ok(g.meta.includes(WANT[l]), `${where} meta: ${g.meta.slice(0, 120)}`);
      assert.ok(g.ld.some(d => d.includes(WANT[l])), `${where} JSON-LD`);
    }
    if (l === 'fr') assert.ok(g.facts.some(([k, v]) => k === 'Motif' && v === 'Uni'), `${where}: the facts row « Motif : Uni » stays`);
  }
  assert.ok(page(prods[2], 'fr').about.includes('Satin, couleur unie, 110 cm de large.'));
  assert.ok(page(prods[3], 'es').about.includes('Terciopelo, color liso, 110 cm de ancho.'));
});

test('ship 11 Dec: a print keeps its print sentence', () => {
  assert.match(page(prods[0], 'fr').about, /motif « Alpha \(essai\) »/);
  assert.match(page(prods[0], 'en').about, /“Alpha \(test\)” print/);
});
