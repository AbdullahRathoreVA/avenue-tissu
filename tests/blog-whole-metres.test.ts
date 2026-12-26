// Fix round 6 (5 Dec 2026, checkers' problem 10, there before this round): the shop cuts whole metres from 1 m (Owner's
// list, 4 Dec 2026; core/cut.ts), every listing says « coupés en mètres entiers dès 1 m », yet the Blog still offered cuts
// under a metre: the Christmas sewing ideas « Prenez 0,6 m, soit 2,25 € » (six languages) and the nine print guides « une
// marge de 20 cm coûte 0,75 € » (six languages). Both now speak in whole metres.
//   W1  no Blog text asks for a length under a whole metre ({m:…}) or prices one ({costm:…})
//   W2  the build refuses the price of a cut under a whole metre, so it cannot come back unseen
//   W3  a built Blog: no length under a metre written in metres, in any language; the square scarf takes the shop's
//       smallest cut, 1 m, at 3,75 €
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { figure } from '../src/journal/figures.ts';

const walk = (d: string): string[] => readdirSync(d).flatMap(f => { const p = join(d, f); return statSync(p).isDirectory() ? walk(p) : [p]; });

test('W1: no Blog text asks for or prices a length under a whole metre', () => {
  const bad = walk('src/journal').filter(f => f.endsWith('.ts')).flatMap(f => [...readFileSync(f, 'utf8').matchAll(/\{(m|costm):(\d+)\}/g)].filter(m => Number(m[2]) % 100).map(m => `${f}: ${m[0]}`));
  assert.deepEqual(bad, []);
});

test('W2: the build refuses the price of a cut under a whole metre', () => {
  const f = { q: { widthCm: 110, priceMinor: 375, minCm: 100, incCm: 100, fromCatalogue: true }, lang: 'fr' as const, products: [] };
  assert.throws(() => figure('costm:20', f), /whole metre/);
  assert.throws(() => figure('costm:60', f), /whole metre/);
  assert.match(figure('costm:200', f).text, /^7,50\s€$/);
  assert.match(figure('mincost', f).text, /^3,75\s€$/);
});

const OUT = '.real-test/wholem';
execFileSync(process.execPath, ['--no-warnings', 'scripts/build.ts', '--real=tests/fixtures/omega', `--out=${OUT}`, '--sample-models=none'], { stdio: 'pipe' });

test('W3: a built Blog writes no length under a metre in metres; the square scarf takes 1 m at 3,75 €', () => {
  const blog = walk(OUT).filter(f => /[\\/]blog[\\/].*\.html$/.test(f));
  assert.ok(blog.length > 20, `${blog.length} Blog pages`);
  const SUB = /(?<![\d.,])0[.,]\d+[\s  ]?(?:m|م)(?![a-zà-ÿ²؀-ۿ])/;
  const hits = blog.flatMap(f => { const h = readFileSync(f, 'utf8').replace(/<[^>]+>/g, ''); const m = new RegExp(`.{0,40}${SUB.source}.{0,30}`).exec(h); return m ? [`${f}: ${m[0]}`] : []; });
  assert.deepEqual(hits, []);
  const S = '[\\s\\u00a0\\u202f]';
  const want: Record<string, RegExp> = {
    fr: new RegExp(`Prenez 1${S}m, soit 3,75${S}€${S}: le carré y tient largement`),
    en: new RegExp(`Buy 1${S}m, which is €3\\.75: the square fits with room to spare`),
    es: new RegExp(`Compra 1${S}m, es decir, 3,75${S}€: el cuadrado cabe de sobra`),
    de: new RegExp(`Kaufen Sie 1${S}m, das sind 3,75${S}€: Das Quadrat passt bequem hinein`),
    it: new RegExp(`Compra 1${S}m, cioè 3,75${S}€: il quadrato ci sta comodamente`),
  };
  for (const [l, re] of Object.entries(want)) {
    const f = blog.find(x => x.includes(`${l}${x.includes('\\') ? '\\' : '/'}blog`) && /fetes|festive|fiestas|festtage|feste/.test(x));
    assert.ok(f, `${l}: the Christmas sewing ideas`);
    assert.match(readFileSync(f!, 'utf8').replace(/<[^>]+>/g, ''), re, l);
  }
});
