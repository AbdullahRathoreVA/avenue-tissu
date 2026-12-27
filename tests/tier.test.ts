// The 3D rulebook (round 1, 27 Dec 2026): who gets the 3D and who gets the still pictures, decided in one place; the bolt's
// button and keys; nothing 3D downloaded for a still device.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { tierOf } from '../src/client/tier.ts';

const src = (f: string) => readFileSync(f, 'utf8');

test('tierOf: Save-Data, reduced data, a 2g line and under 2 GB of memory get the still pictures; the stored answer wins', () => {
  assert.equal(tierOf({}), 'gl');
  assert.equal(tierOf({ saveData: true }), 'still');
  assert.equal(tierOf({ reducedData: true }), 'still');
  for (const e of ['slow-2g', '2g']) assert.equal(tierOf({ effectiveType: e }), 'still', e);
  for (const e of ['3g', '4g', undefined]) assert.equal(tierOf({ effectiveType: e }), 'gl', String(e));
  for (const m of [.25, .5, 1]) assert.equal(tierOf({ deviceMemory: m }), 'still', `${m} GB`);
  for (const m of [2, 4, 8, undefined]) assert.equal(tierOf({ deviceMemory: m }), 'gl', `${m} GB (iPhones give none)`);
  assert.equal(tierOf({ stored: 'still' }), 'still', 'demoted earlier in this visit');
  assert.equal(tierOf({ stored: 'gl', saveData: true, deviceMemory: .5 }), 'gl', 'the test override');
  assert.equal(tierOf({ stored: 'nonsense' }), 'gl');
  assert.equal(tierOf({ stored: null, saveData: false, reducedData: false, effectiveType: '4g', deviceMemory: 8 }), 'gl');
});

test('reduced motion never changes the tier, and no processor count is read', () => {
  const t = src('src/client/tier.ts'), rule = t.slice(t.indexOf('export const tierOf'), t.indexOf('const KEY'));
  assert.doesNotMatch(rule, /reduced-motion|moves\(/);
  assert.doesNotMatch(t.replace(/^\/\/.*$/gm, ''), /hardwareConcurrency/, 'Safari reports capped values');
  assert.match(t, /export const moves = \(\) => !matchMedia\('\(prefers-reduced-motion: reduce\)'\)\.matches;/, 'one helper for reduced motion');
  assert.match(t, /sessionStorage\.setItem\(KEY, 'still'\); sessionStorage\.setItem\(WHY, why\);/, 'a demotion lasts for the visit and says why');
  assert.doesNotMatch(t, /localStorage/, 'nothing is remembered about the device after the tab closes');
  assert.match(t, /export function demote\(why: 'slow' \| 'lost' \| 'nogl'\): void \{\s*\n\s*if \(forced\(\)\) return;/, 'a test override is never demoted');
});

test('every 3D surface asks the tier before it fetches or starts anything', () => {
  const gal = src('src/client/gallery.ts'), mp = src('src/client/model-panel.ts'), tp = src('src/client/tryon-pdp.ts'), st = src('src/client/studio.ts'), mo = src('src/client/motion.ts'), pdp = src('src/client/pdp.ts');
  const before = (s: string, a: string, b: string, why: string) => { const i = s.indexOf(a), j = s.indexOf(b); assert.ok(i >= 0 && j >= 0 && i < j, why); };
  before(gal, "tier() === 'still'", "await import('./bolt3d.ts')", 'product bolt');
  before(mp, "tier() === 'still'", "await import('./bolt3d.ts')", 'home bolt');
  assert.match(tp, /m\.openTryOn\(\{[^\n]*still: tier\(\) === 'still'/, 'the dress form dialog shows its picture');
  assert.match(tp, /m\.mountTryOn\(main, \{[^\n]*still: tier\(\) === 'still'/, 'the dress form in the picture frame too');
  assert.match(st, /still: tier\(\) === 'still'/, 'the Studio keeps its poster');
  before(mo, "tier() === 'still'", "await import('./drape.ts')", 'the samples\' drape');
  assert.doesNotMatch(mo, /saveData|deviceMemory/, 'the old private rule is gone: one rulebook');
  assert.doesNotMatch(pdp, /saveData/, 'and so is the product page\'s');
  const t3 = src('src/client/tryon3d.ts');
  assert.match(t3, /if \(o\.still\) return null;\s*\n\s*const gl = cv\.getContext\('webgl'/, 'still: no context is asked for, the picture fallback shows');
  // demotions: a slow start or slow first frames, a lost context, no context
  for (const [name, s] of [['gallery', gal], ['home panel', mp]] as const) {
    assert.match(s, /demote\('nogl'\)/, `${name}: no context`); assert.match(s, /demote\('lost'\)/, `${name}: lost`); assert.match(s, /'bolt-slow'/, `${name}: slow`); assert.match(s, /demote\('slow'\)/, `${name}: slow`);
  }
});

test('the bolt reports, it does not decide: import-free, a caveat flag, bolt-slow and bolt-lost', () => {
  const b = src('src/client/bolt3d.ts');
  assert.doesNotMatch(b, /^import /m);
  assert.match(b, /failIfMajorPerformanceCaveat: !opts\.force/, 'software graphics give no context (so: the picture), unless a test forces the 3D');
  assert.match(b, /export const SLOW_START_MS = 400, SLOW_FRAME_MS = 40, SLOW_FRAMES = 20;/);
  assert.match(b, /if \(!opts\.force && work > SLOW_START_MS\) slowly\(\);/, 'a start that took more than 400 ms of work');
  assert.match(b, /probe\.length === SLOW_FRAMES/, 'the median of the first 20 animated frames');
  assert.match(b, /canvas\.dispatchEvent\(new CustomEvent\('bolt-slow'\)\)/);
  assert.match(b, /turn\(rad\) \{/); assert.match(b, /home\(\) \{/);
});

test('the 3D tag is a real button: a name that follows the colour, keys that stay in the bolt, a 44 px target', async () => {
  const gal = src('src/client/gallery.ts'), css = src('src/styles/site.css');
  assert.match(gal, /const h = document\.createElement\('button'\); h\.type = 'button'; h\.className = 'rg-3dhint'; h\.dataset\.rgTurn = '';/);
  assert.match(gal, /h\.setAttribute\('aria-label', turnName\(\)\)/);
  assert.match(gal, /e\.stopPropagation\(\);[^\n]*bolt\?\.turn\(/, 'a press turns the bolt and never opens the picture');
  assert.match(gal, /Math\.PI \/ 4/, 'an eighth of a turn'); assert.match(gal, /Math\.PI \/ 12/, 'the arrow keys: 15 degrees');
  assert.match(gal, /e\.key === 'Home'/); assert.match(gal, /setInterval\([^\n]*300\)/, 'holding keeps it turning');
  assert.match(gal, /\(e\.key === 'ArrowRight'\) !== rtl/, 'mirrored in Arabic');
  assert.match(css, /\.rg-3dhint\{[^}]*cursor:pointer/); assert.match(css, /\.rg-3dhint::before\{content:"";position:absolute;inset:-10px\}/, 'the target reaches 44 px');
  assert.match(css, /\n:focus-visible\{outline:3px solid var\(--at-burgundy\);outline-offset:2px/, 'the focus ring is the site\'s own, in burgundy');
  assert.doesNotMatch(css, /\.rg-3dhint[^{]*\{[^}]*outline:(0|none)/);
  assert.doesNotMatch(css, /\.rg-3dhint\{[^}]*pointer-events:none/);
  const b = src('src/client/bolt3d.ts');
  assert.match(b, /touchAction = 'pan-y'/, 'the page still scrolls under a finger');
  assert.match(src('src/client/model-panel.ts'), /e\.isTrusted && touch/, 'the swipe guard still skips untrusted clicks');
  const { labelColon } = await import('../src/core/i18n.ts');
  for (const l of ['fr', 'en', 'de', 'es', 'it', 'ar']) {
    const m = (await import(`../src/i18n/${l}.ts`)).default as Record<string, string>, s = m['pdp.bolt.turn'];
    assert.ok(s?.includes('{name}') && s.includes('{colour}'), l);
    assert.ok(s.includes(labelColon(l)), `${l}: « ${s} »`); if (l === 'fr') assert.match(s, /\S : \{name\}/);
  }
});
