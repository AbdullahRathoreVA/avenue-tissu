// The fabrics of 18 December 2026 (Owner): what the shop needs to load them.
// - « Armani » is a registered fabric mark, like « Valentino » and « Johara »: never a family or a quality, in either script.
//   One exception (Abdullah, 18 Dec 2026): Owner's own product name « Soie Armani », in its six languages; its material is
//   « soie » and the advisor never says real, pure, natural or 100 % silk.
// - A coupon (a fixed piece, « coupon 3,30 m ») is loaded as a piece of its own length; a spec's defaults (by the metre)
//   stay for its other products.
// - The new families and types have their names in the six languages.
import { test } from 'node:test';
import { slugify } from '../src/core/catalog.ts';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { familyNameAllowed, familyPublicName, familyKey, knownFamily, productNameAllowed } from '../src/core/fabric-family.ts';
import { SILK_CLAIM } from '../src/worker/chat.ts';
import { designReady } from '../src/core/design.ts';
import { MATERIALS, MAT_SLUG } from '../src/config/routes.ts';
import { DICTS } from '../src/data/load.ts';

test('« Armani » is never a public name, in Latin or Arabic letters', () => {
  for (const n of ['Armani', 'Satin armani', 'SOIE ARMANI', 'أرماني', 'قماش ارماني']) assert.ok(!familyNameAllowed(n), n);
  for (const n of ['Satin imprimé', 'Velours rayé', 'Viscose imprimée', 'Jacquard']) assert.ok(familyNameAllowed(n), n);
});

test('the new families: jacquard, broderie anglaise and crinkle each have a public name in six languages', () => {
  for (const [key, fr] of [['jacquard', 'Jacquard'], ['broderie', 'Broderie anglaise'], ['crepon', 'Crépon']] as const) {
    assert.ok(knownFamily(key), key);
    assert.equal(familyPublicName(key, 'fr'), fr);
    for (const l of ['en', 'es', 'de', 'it', 'ar'] as const) assert.ok(familyPublicName(key, l), `${key} ${l}`);
    assert.equal(familyKey(fr), key, `« ${fr} » typed in the admin is the ${key} family`);
  }
});

test('the new types have a name in every language', () => {
  for (const k of ['type.cloque-jacquard', 'type.satin-jacquard', 'type.crinkle', 'type.broderie-anglaise', 'type.viscose-challis', 'type.velours'])
    for (const l of ['fr', 'en', 'es', 'de', 'it', 'ar'] as const) assert.ok((DICTS[l] as Record<string, string>)[k], `${k} ${l}`);
  const fr = DICTS.fr as Record<string, string>;
  assert.equal(fr['type.cloque-jacquard'], 'Jacquard cloqué'); assert.equal(fr['type.satin-jacquard'], 'Jacquard satiné'); assert.equal(fr['type.crinkle'], 'Crépon imprimé');
});

test('two new materials for fabrics whose fibre is not given: jacquard and crinkle (no fibre named)', () => {
  for (const m of ['jacquard', 'crinkle']) {
    assert.ok(MATERIALS.includes(m), m);
    for (const l of ['fr', 'en', 'es', 'de', 'it', 'ar'] as const) {
      assert.ok(MAT_SLUG[m][l], `${m} slug ${l}`);
      for (const k of [`mat.${m}`, `mat.${m}.d`]) assert.ok((DICTS[l] as Record<string, string>)[k], `${k} ${l}`);
      assert.doesNotMatch((DICTS[l] as Record<string, string>)[`mat.${m}.d`], /viscos|polyest|coton|cotton|soie|silk|seda|seta|seide/i, `${m} ${l} names no fibre`);
    }
  }
});

const DIR = resolve('.real-test/seed-coupon'), MEDIA = join(DIR, 'out');
test('a coupon is loaded as a fixed piece of its own length; the others keep the defaults (by the metre)', () => {
  rmSync(DIR, { recursive: true, force: true }); mkdirSync(MEDIA, { recursive: true });
  const sha = (b: Buffer) => createHash('sha256').update(b).digest('hex');
  const file = (name: string, w = 40, h = 50) => { const b = Buffer.from(`synthetic ${name} `.repeat(20)); writeFileSync(join(MEDIA, name), b); return { file: name, w, h, mime: name.endsWith('.jpg') ? 'image/jpeg' : 'image/webp', bytes: b.length, sha256: sha(b) }; };
  const colour = (k: string) => ({ name: 'Bordeaux', display: file(`${k}-01-display.webp`, 1200, 1200), thumb: file(`${k}-01-thumb.webp`, 480, 480), ai: file(`${k}-01-ai.jpg`, 408, 511), swatch: file(`${k}-01-swatch.jpg`, 160, 160), hex: '#5A1A2A', hex2: null, crop: [0, 0, 10, 10] });
  writeFileSync(join(MEDIA, 'media.json'), JSON.stringify({ designs: ['coupon', 'metre'].map(k => ({ key: k, sourceSha: sha(Buffer.from(k)), source: file(`${k}-source.jpg`, 720, 1280), colours: [colour(k)], models: [] })) }));
  const spec = {
    collection: 'Test', namespace: 'synthetic-coupon', date: '2026-12-18T12:00:00.000Z',
    defaults: { type: 'velours', material: 'velvet', family: 'velours', composition: '', compositionConfirmed: false, widthCm: 140, priceMinor: 400, costMinor: 222, buyUnit: 'm', sellUnit: 'm', uses: ['dress'], careCodes: [], careNote: '', care: '', cover: 'photo', stock: { mode: 'untracked', status: 'in' } },
    designs: [
      { key: 'coupon', name: 'Coupon', pattern: 'floral', priceMinor: 3000, costMinor: 1111, buyUnit: 'piece', sellUnit: 'piece', pieceCm: 330, colours: [{ name: 'Bordeaux', crop: [0, 0, 10, 10] }] },
      { key: 'metre', name: 'Metre', pattern: 'stripe', colours: [{ name: 'Bordeaux', crop: [0, 0, 10, 10] }] },
    ],
  };
  writeFileSync(join(DIR, 'spec.json'), JSON.stringify(spec));
  const out = join(DIR, 'seed.sql');
  execFileSync(process.execPath, ['--no-warnings', 'scripts/seed-real.ts', `--spec=${join(DIR, 'spec.json')}`, `--media=${MEDIA}`, `--out=${out}`], { stdio: 'pipe' });
  const db = new DatabaseSync(':memory:');
  db.exec('CREATE TABLE apparel_designs (id TEXT PRIMARY KEY, reference TEXT NOT NULL UNIQUE, draft TEXT NOT NULL, updated TEXT NOT NULL, published TEXT)');
  db.exec(readFileSync(out, 'utf8'));
  const rows = (db.prepare('SELECT draft, published FROM apparel_designs ORDER BY reference').all() as { draft: string; published: string }[]).map(r => ({ d: JSON.parse(r.draft), p: JSON.parse(r.published) }));
  const coupon = rows.find(r => r.d.name === 'Coupon')!, metre = rows.find(r => r.d.name === 'Metre')!;
  assert.equal(coupon.d.sellUnit, 'piece'); assert.equal(coupon.d.buyUnit, 'piece'); assert.equal(coupon.d.pieceCm, 330); assert.equal(coupon.d.priceMinor, 3000);
  assert.equal(coupon.p.sellUnit, 'piece'); assert.equal(coupon.p.pieceCm, 330);
  assert.ok(designReady(coupon.d), 'a coupon with its length is ready');
  assert.equal(metre.d.sellUnit, 'm'); assert.equal(metre.d.pieceCm, null);
  rmSync(DIR, { recursive: true, force: true });
});

test('« Soie Armani » (Owner’s own name) is the one product name with « Armani » in it; never a family; silk is never vouched for', () => {
  for (const n of ['Soie Armani à coups de pinceau dorés', 'Armani Silk with gilded brushstrokes', 'Seda Armani con pinceladas doradas',
    'Armani-Seide mit goldenen Pinselstrichen', 'Seta Armani con pennellate dorate', 'حرير أرماني بضربات فرشاة ذهبية', 'soie-armani-a-coups-de-pinceau-dores'])
    assert.ok(productNameAllowed(n), n);
  for (const n of ['Armani', 'Satin Armani', 'Velours Armani rayé', 'قماش ارماني', 'Velours Valentino', 'Velours johara']) assert.ok(!productNameAllowed(n), n);
  assert.ok(!familyNameAllowed('Soie Armani'), 'never a family');
  for (const t of ['C’est de la vraie soie.', 'Une soie pure et naturelle.', 'It is pure silk.', '100 % soie.', 'Seda pura.', 'Reine Seide.', 'Seta naturale.', 'حرير طبيعي', '100% silk'])
    assert.ok(SILK_CLAIM.test(t), t);
  for (const t of ['La Soie Armani est une soie imprimée au tombé fluide.', 'Armani Silk: printed silk, 150 cm wide.', 'حرير أرماني مطبوع'])
    assert.ok(!SILK_CLAIM.test(t), t);
});

test('addresses spell out œ, æ and ß (broderie anglaise: « Œillets », « Rosensträuße »)', () => {
  assert.equal(slugify("Treillis d'œillets ovales, gerbes de roses"), 'treillis-d-oeillets-ovales-gerbes-de-roses');
  assert.equal(slugify('Œillets en zigzag, bouquets de roses'), 'oeillets-en-zigzag-bouquets-de-roses');
  assert.equal(slugify('Zickzack-Lochstickerei, Rosensträuße'), 'zickzack-lochstickerei-rosenstrausse');
  assert.equal(slugify('Ex æquo'), 'ex-aequo');
  assert.equal(slugify('Velours côtelé'), 'velours-cotele');
});
