// The remake of 27 Dec 2026 (docs/PICTURES.md). The owner found the fabric pictures « just okay » and the clothes on the
// models « fake »: every bolt and every model picture is made again by the studio tools, from the colour's own tile,
// behind a gate (scripts/swap-pictures.ts). A studio picture's id carries the version digit 8 (the seed's carry 5, the
// admin's 4), so the old pictures cannot come back unnoticed: a seed run with --update, or a hand-made statement, that
// puts one back on a remade fabric fails here before the shop is built.
// REMADE holds the item numbers done so far (inclusive ranges); it grows with each round.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';

const REMADE: [number, number][] = [[1, 15], [23, 23], [26, 43], [48, 67]];

type Pic = { id?: string; w?: number; h?: number; kind?: string; garment?: string; r?: Record<string, { w?: number; h?: number } | undefined> };
type Cat = { designs: { ref?: string; name: string; colours: { sku?: string; photo?: Pic; images?: Pic[] }[] }[] };
const CAT = '.real/catalogue.json';
const skip = existsSync(CAT) ? false : 'no pulled catalogue on this machine';
const studio = (id?: string) => (id || '')[14] === '8';
const remade = (ref?: string) => { const n = Number(/^AT-(\d+)$/.exec(ref || '')?.[1]); return REMADE.some(([a, b]) => n >= a && n <= b); };

test('remade fabrics show studio pictures only: the bolt and every model, in the shop’s shapes', { skip }, () => {
  const cat = JSON.parse(readFileSync(CAT, 'utf8')) as Cat;
  const done = cat.designs.filter(d => remade(d.ref));
  assert.ok(done.length >= 9, 'the remade fabrics are in the catalogue');
  const bad: string[] = [];
  for (const d of done) for (const c of d.colours) {
    const p = c.photo, zoom = p?.r?.zoom;
    if (!studio(p?.id)) bad.push(`${c.sku}: its bolt is not a studio picture`);
    if (p?.w !== 1200 || p?.h !== 1200 || !zoom || (zoom.w ?? 0) < 1500 || zoom.w !== zoom.h) bad.push(`${c.sku}: its bolt is ${p?.w} x ${p?.h} with a zoom of ${zoom?.w ?? 'no'} px (1200 x 1200, zoom 1500 px or more)`);
    if (!p?.r?.tile || !p.r.swatch) bad.push(`${c.sku}: its bolt lost its tile or its swatch (the 3D bolt and the item list read them)`);
    for (const i of c.images || []) {
      if (!studio(i.id)) bad.push(`${c.sku}: its ${i.garment || i.kind} is not a studio picture`);
      if (i.w !== 768 || i.h !== 960) bad.push(`${c.sku}: its ${i.garment || i.kind} is ${i.w} x ${i.h} (768 x 960)`);
    }
  }
  assert.deepEqual(bad, [], `remade fabrics that do not show their studio pictures:\n${bad.join('\n')}`);
});

// The owner's line of 27 Dec 2026: where the model pictures are shown, the page says that many other garments can be made
// with the fabric and that the models are only ideas. It is a fixed line under the gallery (it never changes with the
// picture, so the page does not move), in the six languages, and it never promises that the shop sews.
test('under the model pictures every language says the garments are only ideas, and many others can be made', () => {
  const says: Record<string, RegExp> = {
    fr: /bien d’autres modèles.*ne sont que des idées/, en: /other garments.*only ideas/, de: /andere Modelle.*nur Ideen/,
    es: /otros modelos.*solo ideas/, it: /altri modelli.*solo idee/, ar: /موديلات أخرى.*مجرد أفكار/,
  };
  for (const [l, re] of Object.entries(says)) {
    const line = /'pdp\.idea\.more': '([^'\r\n]+)'/.exec(readFileSync(`src/i18n/${l}.ts`, 'utf8'))?.[1] || '';
    assert.match(line, re, `${l}: the line under the model pictures is missing or says something else`);
    assert.doesNotMatch(line, /nous (cousons|réalisons|confectionnons)|we (sew|make|tailor)|sur mesure|made to measure|wir nähen|cosemos|cuciamo|نخيط/i, `${l}: the line must not promise a sewing service`);
  }
  const view = readFileSync('src/views/site.ts', 'utf8');
  assert.ok(view.includes("${hasIdea ? `<p class=\"note rg-more\" data-rg-more>${esc(t('pdp.idea.more'))}</p>` : ''}"), 'the gallery shows the line whenever the colour has model pictures, and only then');
});
