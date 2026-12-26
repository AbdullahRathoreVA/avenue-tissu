// Abdullah, 20 Dec 2026: No. 52-67 went live with a flat close-up and no model, while No. 51 « Petites roses » shows its
// bolt and two sewing-idea models. Never again: every colour's product picture is the bolt, and every printed or
// patterned fabric is also worn on every colour. Dyed and tone-on-tone fabrics show the bolt only (Owner, 18 Dec 2026):
// they are listed here by number, on purpose, so a new product can only go bolt-only by a deliberate change to this list.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';

const BOLT_ONLY_PATTERNS = new Set(['solid']);
const BOLT_ONLY_REFS = new Map([
  ['AT-000023', 'striped velvet, dyed tone-on-tone'],
  ['AT-000039', 'cloqué jacquard, tone-on-tone'], ['AT-000040', 'cloqué jacquard, tone-on-tone'],
  ['AT-000041', 'cloqué jacquard, tone-on-tone'], ['AT-000042', 'cloqué jacquard, tone-on-tone'],
  ['AT-000043', 'cloqué jacquard, tone-on-tone'],
]);

type Img = { w?: number; kind?: string; r?: Record<string, unknown> };
type Cat = { designs: { ref?: string; name: string; pattern?: string; colours: { name: string; photo?: Img; images?: Img[] }[] }[] };
const CAT = '.real/catalogue.json';
const skip = existsSync(CAT) ? false : 'no pulled catalogue on this machine';

test('every real colour shows its bolt (1254 px, with a zoom), never a close-up of the card', { skip }, () => {
  const cat = JSON.parse(readFileSync(CAT, 'utf8')) as Cat;
  const bad = cat.designs.flatMap(d => d.colours.filter(c => !c.photo || (c.photo.w ?? 0) < 1200 || !c.photo.r?.zoom)
    .map(c => `${d.ref} ${d.name}: ${c.name} (${c.photo?.w ?? 'no'} px)`));
  assert.deepEqual(bad, [], `colours whose picture is not a bolt:\n${bad.join('\n')}`);
});

test('every printed or patterned fabric is worn by a model on every colour; only the listed dyed ones show the bolt alone', { skip }, () => {
  const cat = JSON.parse(readFileSync(CAT, 'utf8')) as Cat;
  const bad: string[] = [];
  for (const d of cat.designs) {
    if (BOLT_ONLY_PATTERNS.has(d.pattern ?? '') || BOLT_ONLY_REFS.has(d.ref ?? '')) continue;
    for (const c of d.colours) if (!(c.images ?? []).some(i => i.kind === 'model')) bad.push(`${d.ref} ${d.name} (${d.pattern}): ${c.name}`);
  }
  assert.deepEqual(bad, [], `colours of patterned fabrics with no model:\n${bad.join('\n')}`);
});

// Final test, 23 Dec 2026 (owner's item 3: « every product's models match its own print and colour exactly »): the nine
// first prints (No. 1-9) had AI-made models whose cloth only resembled the roll. Each colour now has a blouse and a skirt
// laid in code from that colour's own tile. Their ids are not the seed's (version 5), so the old pictures cannot come back
// unnoticed: re-running the Peach seed with --update would put the seed's models back and this test fails.
test('No. 1-9: each colour wears its own print on a blouse and a skirt made from its tile, not the seed’s AI-made models', { skip }, () => {
  const cat = JSON.parse(readFileSync(CAT, 'utf8')) as { designs: { ref?: string; colours: { sku?: string; images?: { id?: string; garment?: string; kind?: string }[] }[] }[] };
  const first = cat.designs.filter(d => /^AT-00000[1-9]$/.test(d.ref || ''));
  assert.equal(first.length, 9);
  const bad = first.flatMap(d => d.colours.filter(c => (c.images || []).map(i => i.garment).join() !== 'blouse,skirt' || (c.images || []).some(i => (i.id || '')[14] === '5')).map(c => c.sku));
  assert.deepEqual(bad, [], `colours of No. 1-9 without their own two models:\n${bad.join('\n')}`);
});

// Owner's item 11: the first dot is the ground (the largest colour of the cloth), the second the main motif colour. His
// three examples had a second dot that is not in the print at all (a near-black on a purple print, an olive for gold).
test('colour dots: the owner’s three examples carry their real motif colour as the second dot', { skip }, () => {
  const cat = JSON.parse(readFileSync(CAT, 'utf8')) as { designs: { colours: { sku?: string; hex?: string; hex2?: string }[] }[] };
  const of = (sku: string) => cat.designs.flatMap(d => d.colours).find(c => c.sku === sku);
  const hue = (hex: string) => { const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16)); return { r, g, b, sat: Math.max(r, g, b) - Math.min(r, g, b) }; };
  const purple = hue(of('AT-000015-02')?.hex2 || '#000000'), gold = hue(of('AT-000060-04')?.hex2 || '#000000'), red = hue(of('AT-000056-03')?.hex2 || '#000000');
  assert.ok(purple.sat > 50 && purple.b > purple.g, 'AT-000015-02: a purple motif, not a near-black');
  assert.ok(gold.sat > 90 && gold.r > 150 && gold.b < 100, 'AT-000060-04: gold, not a dark olive');
  assert.ok(red.sat > 80 && red.r > red.g + 60, 'AT-000056-03: the red of the flowers');
});
