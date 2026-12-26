// Owner decision, 3 December 2026: every real fabric shows its product picture (the fabric folded on a bolt, made in code
// from the real roll's own pixels, no AI) big on its page, labelled "The fabric" / « Le tissu ». A raw roll photo is never
// public again, and no public text calls the picture a photo of the roll. These tests guard against a merge bringing the
// old crop or the old wording back (any branch cut before 3 December 2026, the omega branches included).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { T } from '../src/data/load.ts';

const LANGS = ['fr', 'en', 'es', 'de', 'it', 'ar'] as const;
/** Wording that calls the fabric picture a photograph of the roll, in the six languages. */
export const ROLL_PHOTO = new RegExp([
  String.raw`real photo of the (?:fabric )?roll`, String.raw`real fabric photo`, String.raw`photo of the [^"<.]{1,60}? roll\b`, String.raw`in its protective film`,
  String.raw`photo réelle du (?:rouleau|tissu)`, String.raw`photo du rouleau`, String.raw`le tissu en photo`, String.raw`film de protection`,
  String.raw`foto real del rollo`, String.raw`foto real de la tela`, String.raw`foto del rollo`, String.raw`la tela en foto`,
  String.raw`echtes Foto der Stoffrolle`, String.raw`echtes Stofffoto`, String.raw`Foto der Rolle`,
  String.raw`foto reale del (?:rotolo|tessuto)`, String.raw`foto del rotolo`, String.raw`il tessuto in foto`,
  String.raw`صورة حقيقية للفافة`, String.raw`صورة حقيقية للقماش`, String.raw`صورة لفّ?ة`,
].join('|'), 'iu');

test('the fabric picture’s public labels, in six languages, never call it a photo of the roll', () => {
  for (const old of ['Real fabric photo', 'Real photo of the roll, still in its protective film.', 'real photo of the fabric roll', 'Real fabric: photo of the Waves roll',
    'Photo réelle du tissu', 'photo réelle du rouleau de tissu', 'Voici le tissu en photo.', 'foto real del rollo de tela', 'echtes Foto der Stoffrolle',
    'foto reale del rotolo di tessuto', 'صورة حقيقية للفافة القماش', 'القماش الحقيقي: صورة لفّة Waves'])
    assert.match(old, ROLL_PHOTO, old);
  for (const l of LANGS) for (const k of ['card.photo', 'alt.photo', 'mp.realLink', 'mp.real', 'pdp.gal.soon', 'pdp.photoNote'])
    assert.doesNotMatch(T[l](k, { name: 'Waves' }), ROLL_PHOTO, `${l} ${k}`);
  assert.equal(T.en('card.photo'), 'The fabric');
  assert.equal(T.fr('card.photo'), 'Le tissu');
});

const files = (d: string, acc: string[] = []) => { for (const f of readdirSync(d)) { const p = join(d, f); if (statSync(p).isDirectory()) files(p, acc); else acc.push(p.replace(/\\/g, '/')); } return acc; };
/** Owner and staff screens and their scripts (they handle the real roll photos on purpose). */
const STAFF = /\/(admin|atelier|display|equipe|audit)\/|\/client\/(admin[\w-]*|backend|screen|staff-app|staff-sw|ticket|invoice|xlsx)\.js$|\/core\/help\.js$/;

test('no public page, script or data file calls the fabric picture a photo of the roll', () => {
  const OUT = '.real-test/fabricpic';
  execFileSync(process.execPath, ['--no-warnings', 'scripts/build.ts', '--real=tests/fixtures/real', `--out=${OUT}`, '--sample-models=none'], { stdio: 'pipe' });
  const all = files(OUT).filter(f => /\.(html|js|json|txt|xml|webmanifest)$/.test(f) && !STAFF.test(f));
  assert.ok(all.filter(f => f.endsWith('.html')).length > 400, 'the scan sees the pages');
  const hits: string[] = [];
  for (const f of all) {
    let s = readFileSync(f, 'utf8');
    if (f.endsWith('.js')) s = s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');   // code comments are not shown
    const m = ROLL_PHOTO.exec(s); if (m) hits.push(`${f}: ${m[0]}`);
  }
  assert.deepEqual(hits, []);
});

// The private spec and the catalogue pulled from the live database exist only on the owner's machine: skipped elsewhere.
const SPEC = process.env.PEACH_SPEC || 'D:/projects/linore-private-media/peach/peach.spec.json';
test('every real colourway names its product picture in the private spec, never only a crop of the roll photo', { skip: existsSync(SPEC) ? false : 'private spec not on this machine' }, () => {
  const spec = JSON.parse(readFileSync(SPEC, 'utf8')) as { designs: { key: string; colours: { name: string; photo?: string }[] }[] };
  const missing = spec.designs.flatMap(d => d.colours.filter(c => !c.photo || !existsSync(join(dirname(SPEC), c.photo))).map(c => `${d.key}: ${c.name}`));
  assert.deepEqual(missing, []);
});

test('the catalogue pulled from the live database shows a product picture for every real colour, never a thin roll strip', { skip: existsSync('.real/catalogue.json') ? false : 'no pulled catalogue on this machine' }, () => {
  const cat = JSON.parse(readFileSync('.real/catalogue.json', 'utf8')) as { designs: { name: string; colours: { name: string; photo?: { w: number; h: number; r?: { tile?: { w: number } } } }[] }[] };
  const colours = cat.designs.flatMap(d => d.colours.map(c => ({ at: `${d.name}: ${c.name}`, p: c.photo })));
  assert.ok(colours.length >= 43, `${colours.length} colours`);
  // a product picture is square (1200 x 1200); a crop of the roll photo was a strip, about 3 to 1
  assert.deepEqual(colours.filter(c => !c.p || c.p.w / c.p.h < 0.75 || c.p.w / c.p.h > 1.34).map(c => c.at), []);
  // and every one carries its fabric tile, which the 3D dress form wears (without it the form cut the bolt picture's
  // white background into the dress)
  assert.deepEqual(colours.filter(c => !(c.p?.r?.tile?.w)).map(c => c.at), []);
});
