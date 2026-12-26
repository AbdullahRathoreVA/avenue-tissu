// Poplin LOAD.md hard stop 6 (11 Dec 2026): a colour search opens the colourway asked for. The search read a colour word
// as a colour family and opened the first colourway whose hex fell in it, and matched a colourway's own name only for
// words that are not colour words; the family classifier also filed four poplin colours wrongly. Now a colourway's own
// name (any language) wins, and Turquoise is teal, Gris perle grey, Vert pomme green and Taupe brown. Every colourway
// published on 11 Dec 2026 (the nine prints) and the three fabrics of this ship keep a pinned family, so a prototype
// change never moves one silently (held: Framboise red, the two Pois écrus; decided: Rouille brown).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { search } from '../src/core/search.ts';
import { family } from '../src/core/colour.ts';
import { shopProducts, POPLIN_COLOURS, LANGS } from './ship-1211-poplin.ts';

const prods = shopProducts(), pops = prods.filter(p => p.type === 'popeline');
const opened = (q: string) => pops.map(p => {
  const m = search(prods, q).matches.find(x => x.product.id === p.id);
  return m ? p.variants.findIndex(v => v.id === (m.variantId || p.variants[0].id)) : -1;
});

test('ship 11 Dec: each poplin colourway’s own name opens it on both widths, in six languages', () => {
  assert.equal(pops.length, 2);
  for (const p of pops) assert.deepEqual(p.variants.map(v => v.hex.toUpperCase()), POPLIN_COLOURS.map(c => c.hex));
  const miss: string[] = [];
  for (const [i, c] of POPLIN_COLOURS.entries()) for (const l of LANGS) {
    const got = opened(c.names[l]);
    if (got.some(x => x !== i)) miss.push(`${l} « ${c.names[l]} » -> ${got.map(x => x < 0 ? 'no card' : POPLIN_COLOURS[x].names.fr).join(' / ')}`);
  }
  assert.deepEqual(miss, []);
});

test('ship 11 Dec: colour words open a colourway of that colour on both poplins', () => {
  const fr = (i: number) => POPLIN_COLOURS[i].names.fr;
  for (const q of ['gris', 'grey', 'grau', 'grigio', 'رمادي']) for (const i of opened(q)) assert.match(fr(i), /^Gris/, q);
  for (const [q, want] of [['gris perle', 'Gris perle'], ['pearl grey', 'Gris perle'], ['vert pomme', 'Vert pomme'], ['apple green', 'Vert pomme'],
    ['rose', 'Rose'], ['pink', 'Rose'], ['crème', 'Crème'], ['cream', 'Crème'], ['tissu turquoise', 'Turquoise'], ['bleu roi', 'Bleu roi']])
    assert.deepEqual(opened(q).map(fr), [want, want], q);
});

test('ship 11 Dec: the four poplin colours are in their family; every published colourway keeps its pinned family', () => {
  assert.deepEqual(['#06C1B7', '#D4CFCC', '#93C749', '#755856'].map(family), ['teal', 'grey', 'green', 'brown']);
  const PIN = `
  8D4A5B:red 755E7B:purple 555D7F:blue 9B494A:red 705A75:purple 487C76:teal 7B7A75:grey 8F7C9E:grey A27C65:brown
  667691:blue 36547D:blue 823E57:red 973234:red 616158:grey 3F6D5F:green 98788B:grey C7B9A0:beige 86BAB2:grey
  77807D:grey 6E4A43:brown 8A3033:red 404F77:blue 6C4D6F:purple 2D574A:green 81324E:red 959596:grey 625584:purple
  954A44:red 406088:blue 202537:navy 262325:black 8D745F:brown 524844:grey 956B67:brown 8A9ABB:blue AF7C95:grey
  C2AB99:beige C4938E:pink A99678:grey C8C0BC:beige 312630:black DFDFDF:white 36322F:black 76020B:red 270226:black
  03091C:black 262324:black 022429:black 022112:black 3C020D:black 743D03:brown 706B02:green A7BDDF:blue D9BB7D:beige
  E3B59A:pink D9BD15:yellow 6A4438:brown 3F4D85:blue DADAE1:white A31D1B:red 3CA1A6:teal 7B172E:red F8F5F4:white
  D26611:orange 4E4C52:grey 366E4B:green 88D3B1:sage 153795:navy 57278F:purple DEBAD1:purple 1062B3:blue 7C7A3E:sage
  A2A7B1:grey EAAE96:pink C8B28F:beige 95CEE9:blue B1325C:red A3B31C:green 328544:green A089CE:purple 93AF96:sage
  D1A23E:yellow AA899D:grey CDDFE5:blue A1808F:grey 30668E:blue B3BAD7:blue D2C5CA:grey C76145:brown 06C1B7:teal
  89102E:red FC988B:pink 9FECC9:sage E41928:red D2B1F4:purple 96CBF9:blue E9207A:pink 9451BE:purple FCEA8C:yellow
  046C2D:green E9D8B4:beige 92929B:grey E7E6EF:white F8734D:orange F3C51B:yellow 263FA0:navy EF93B6:pink 93C749:green
  755856:brown 494B50:grey D4CFCC:grey 848695:grey`;
  const moved = PIN.trim().split(/\s+/).map(x => x.split(':')).filter(([h, f]) => family('#' + h) !== f).map(([h, f]) => `#${h} ${f} -> ${family('#' + h)}`);
  assert.deepEqual(moved, []);
});
