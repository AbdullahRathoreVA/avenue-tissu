// The remake of 27 Dec 2026 (docs/PICTURES.md). The owner found the fabric pictures « just okay » and the clothes on the
// models « fake »: every bolt and every model picture is made again by the studio tools, from the colour's own tile,
// behind a gate. A picture's id carries a version digit (id[14]): the seed's 5, a plain admin upload's 4, the PC studio's 8
// (scripts/swap-pictures.ts) and the admin's own studio 9 (core/studio-pictures.ts, client/admin-studio.ts). Both studios
// pass the same gate before anything is saved, so every fabric, today's and every one added later, must show studio
// pictures only: a seed run with --update, a hand-made statement or a photo uploaded by hand fails here before the shop is
// built. A plain (dyed) fabric shows its bolt only, never a model (the owner, 18 and 27 Dec 2026).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { studioWear } from '../src/core/studio-pictures.ts';

// every fabric remade by the studio on 27 Dec 2026 (No. 1 to 67): each must be in the catalogue, and with every later one
// shows studio pictures only
const REMADE: [number, number][] = [[1, 67]];

type Pic = { id?: string; w?: number; h?: number; kind?: string; garment?: string; r?: Record<string, { w?: number; h?: number } | undefined> };
type Cat = { designs: { ref?: string; name: string; type?: string; family?: string; pattern?: string; colours: { sku?: string; photo?: Pic; images?: Pic[] }[] }[] };
const CAT = '.real/catalogue.json';
const skip = existsSync(CAT) ? false : 'no pulled catalogue on this machine';
const studioMade = (id?: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[89][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(id || '');
const todo = 'make it again with « Créer les photos du studio » under that colour in the back office, or in the PC studio (docs/PICTURES.md)';

test('every fabric shows studio pictures only: the bolt and every model, in the shop’s shapes; a plain fabric its bolt alone', { skip }, () => {
  const cat = JSON.parse(readFileSync(CAT, 'utf8')) as Cat;
  assert.ok(cat.designs.length >= 67, 'the whole catalogue is here');
  const refs = new Set(cat.designs.map(d => d.ref));
  for (const [a0, a1] of REMADE) for (let n = a0; n <= a1; n++) assert.ok(refs.has('AT-' + String(n).padStart(6, '0')), `AT-${String(n).padStart(6, '0')} (remade on 27 Dec) is missing from the catalogue`);
  const bad: string[] = [];
  for (const d of cat.designs) for (const c of d.colours) {
    const p = c.photo, zoom = p?.r?.zoom, who = `${d.ref} ${d.name}, ${c.sku}`;
    if (!studioMade(p?.id)) bad.push(`${who}: its bolt is not a studio picture (id ${p?.id || 'none'}): ${todo}`);
    if (p?.w !== 1200 || p?.h !== 1200 || !zoom || (zoom.w ?? 0) < 1500 || zoom.w !== zoom.h) bad.push(`${who}: its bolt is ${p?.w} x ${p?.h} with a zoom of ${zoom?.w ?? 'no'} px (1200 x 1200, zoom 1500 px or more): ${todo}`);
    if (!p?.r?.tile || !p.r.swatch) bad.push(`${who}: its bolt lost its tile or its swatch (the 3D bolt and the item list read them): ${todo}`);
    // the bolt first, then exactly the garments of the studio's rule (studio.py WEAR), the cold-season idea first; a plain
    // fabric its bolt alone; printed velvet one long-sleeved dress
    const want = studioWear(d), shown = (c.images || []).map(i => i.garment || i.kind || '?');
    if (shown.join('+') !== want.join('+')) bad.push(`${who}: shows ${shown.join(', ') || 'no garment'} after its bolt; the studio's rule is ${want.join(', ') || 'its bolt only (a plain fabric)'}: ${todo}`);
    for (const i of c.images || []) {
      if (!studioMade(i.id)) bad.push(`${who}: its ${i.garment || i.kind} is not a studio picture (id ${i.id}): ${todo}`);
      if (i.w !== 768 || i.h !== 960) bad.push(`${who}: its ${i.garment || i.kind} is ${i.w} x ${i.h} (768 x 960): ${todo}`);
    }
  }
  assert.deepEqual(bad, [], `fabrics that do not show studio pictures only:\n${bad.join('\n')}`);
});

test('the version digits: the seed 5, an upload 4, the PC studio 8, the admin’s studio 9; only 8 and 9 count as studio pictures', () => {
  assert.ok(studioMade('1e2f3a4b-5c6d-8e7f-9a0b-1c2d3e4f5a6b'));
  assert.ok(studioMade('1e2f3a4b-5c6d-9e7f-9a0b-1c2d3e4f5a6b'));
  for (const v of ['4', '5', '7']) assert.ok(!studioMade(`1e2f3a4b-5c6d-${v}e7f-9a0b-1c2d3e4f5a6b`), v);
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
