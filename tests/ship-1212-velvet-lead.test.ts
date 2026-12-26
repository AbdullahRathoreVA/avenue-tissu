// Owner's order of 12 Dec 2026: « in winter velvet sells most ». Velvet leads every curated place of the home page as
// several different colours, each with its own picture and name and each linking to its colour, never one family card:
// the opening Christmas card, the hero slideshow, « Our top picks », « This week's selection » and the « Sew your
// Christmas now » chips. The prints follow. It comes from the season engine (core/fabric-family.ts familyLead: winter
// and Christmas lead with velours), so spring changes it by itself. The card's words fit a plain fabric (never « print »).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';

const ROOT = '.real-test/ship-1212-velvet', FIX = 'tests/fixtures/real';
const fixture = JSON.parse(readFileSync(join(FIX, 'catalogue.json'), 'utf8'));
const base = fixture.designs[0], VID = 'lsv-900003';
const COLOURS = [['Test red', '#76020B'], ['Test navy', '#03091C'], ['Test green', '#022112'], ['Test amber', '#743D03']] as const;
const velvet = { ...base, id: '0f1ce5e0-0000-4000-8000-0000000000a0', ref: 'LSV-900003', name: 'Velours (essai)', type: 'velours', family: 'velours', material: 'velvet', pattern: 'solid', cover: 'photo', seasons: [],
  nameI18n: { fr: 'Velours (essai)', en: 'Velvet (test)', es: 'Terciopelo (prueba)', de: 'Samt (Test)', it: 'Velluto (prova)', ar: 'مخمل (اختبار)' },
  colours: COLOURS.map(([en, hex], i) => ({ ...base.colours[0], id: `0f1ce5e0-0000-4000-8000-0000000000b${i}`, sku: `LSV-900003-0${i + 1}`, name: en, hex, images: [], isDefault: i === 0,
    nameI18n: { fr: en, en, es: en, de: en, it: en, ar: en } })) };

function home(name: string, day: string): string {
  const real = join(ROOT, `${name}-real`), out = join(ROOT, name);
  rmSync(real, { recursive: true, force: true });
  cpSync(FIX, real, { recursive: true });
  writeFileSync(join(real, 'catalogue.json'), JSON.stringify({ ...fixture, settings: { ...fixture.settings, flags: {} }, designs: [...fixture.designs, velvet] }));
  execFileSync(process.execPath, ['--no-warnings', 'scripts/build.ts', `--real=${real}`, `--out=${out}`, '--sample-models=none', '--samples=off', `--today=${day}`], { stdio: 'pipe' });
  return readFileSync(join(out, 'en/index.html'), 'utf8');
}
const one = (re: RegExp, s: string, what: string) => { const m = re.exec(s); assert.ok(m, `${what} is on the page`); return m[1]; };
const isVelvet = (label: string) => label.startsWith('Velvet (test)');

test('ship 12 Dec: at Christmas velvet leads the card, the hero, the top picks, the selection and the chips in several colours', () => {
  const h = home('xmas', '2026-12-12');
  // 1. the opening card: three different velvet colours with their pictures, each linking to its colour; no « print »
  const card = one(/<dialog class="ev-card" data-ev="christmas"[^>]*>([\s\S]*?)<\/dialog>/, h, 'the Christmas card');
  const tiles = [...card.matchAll(/<li class="evc-p\d"><a href="([^"]+)"><img data-src="[^"]+"[^>]*><span>([^<]+)<\/span>/g)];
  assert.equal(tiles.length, 3);
  assert.ok(tiles.every(t => isVelvet(t[2])), tiles.map(t => t[2]).join(' | '));
  assert.equal(new Set(tiles.map(t => t[2])).size, 3, 'three different colours');
  assert.equal(new Set(tiles.map(t => t[1])).size, 3, 'each links to its own colour');
  assert.doesNotMatch(one(/<p class="evc-body" data-evc-body>([^<]*)</, card, 'the card text'), /print/i);
  // 2. the hero: its first slides are different velvet colours (each its own item), then the prints
  const data = JSON.parse(one(/<script type="application\/json" data-mp-items>([\s\S]*?)<\/script>/, h, 'the hero data')) as { list: string[]; items: { id: string; pid?: string; vid: string }[] };
  const slide = (id: string) => data.items.find(x => x.id === id)!;
  const lead = data.list.slice(0, 3).map(slide);
  assert.ok(lead.every(x => x.pid === VID && x.id === `${VID}~${x.vid}`), JSON.stringify(data.list));
  assert.equal(new Set(lead.map(x => x.vid)).size, 3);
  assert.ok(data.list.length > 3 && slide(data.list[3]).pid === undefined, 'the prints follow');
  // 3. « Our top picks »: velvet colours first, then a print; never the one velvet card
  const favs = [...one(/<div class="picks favs" role="list">([\s\S]*?)<\/section>/, h, 'the top picks').matchAll(/<div role="listitem" data-fav="([^"]+)"[^>]*?( hidden)?>/g)].filter(m => !m[2]).map(m => m[1]);
  assert.equal(favs.length, 4);
  assert.ok(favs.slice(0, 3).every(id => id.startsWith(`${VID}~`)) && !favs[3].startsWith(VID), favs.join(' '));
  assert.ok(!favs.includes(VID));
  // 4. « This week's selection »: the other velvet colour first, then the prints; no velvet family card
  const picks = one(/<section class="picks-band"[^>]*>([\s\S]*?)<\/section>/, h, 'the selection');
  const titles = [...picks.matchAll(/<h3 class="card-title"><a href="([^"]+)">([^<]+)<\/a>/g)];
  assert.ok(titles.length >= 2 && isVelvet(titles[0][2]) && titles[0][1].includes('?v='), titles.map(t => t[2]).join(' | '));
  assert.ok(!titles.slice(1).some(t => isVelvet(t[2])), 'one card per colour, never the family card');
  const seen = [...favs.slice(0, 3).map(id => id.split('~')[1]), new URL(titles[0][1], 'https://x/').searchParams.get('v')];
  assert.equal(new Set(seen).size, 4, 'the selection shows a colour the top picks did not');
  // 5. the « Sew your Christmas now » chips: velvet colours first
  const chips = [...one(/data-ev="christmas"[^>]*><div class="at-season">[\s\S]*?<ul class="sea-picks" role="list">([\s\S]*?)<\/ul>/, h, 'the chips').matchAll(/<a href="[^"]+"><i style="[^"]*"><\/i>([^<]+)<\/a>/g)].map(m => m[1]);
  assert.ok(chips.length >= 4 && chips.slice(0, 4).every(isVelvet), chips.join(' | '));
});

test('ship 12 Dec: in spring the season engine leads with other families, velvet is no longer split into colours', () => {
  const h = home('spring', '2027-04-12');
  assert.ok(!h.includes(`${VID}~`), 'no velvet colour item in the hero or the top picks');
});
