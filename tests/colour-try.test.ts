// Colours made for a thumb (round 1 of 27 Dec 2026): 48 px swatches of each colour's own cloth, the colour's place in the
// list, and press-and-slide to try colours on the 3D roll (src/client/colour-try.ts).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { ensureBuilt } from './dist.ts';
import { LOCK_PX, PRESS_MS, REST_MS, TRIES } from '../src/client/colour-try.ts';

ensureBuilt();
const src = (f: string) => readFileSync(f, 'utf8');
const LANGS = ['fr', 'en', 'de', 'es', 'it', 'ar'], DIR: Record<string, string> = { fr: 'tissu', en: 'fabric', de: 'stoff', es: 'tela', it: 'tessuto', ar: 'fabric' };

test('built fabric pages, six languages: the colour\'s place, one bubble, the cloth on each swatch', () => {
  let pages = 0, many = 0;
  for (const l of LANGS) {
    const root = `dist/${l}`, dir = readdirSync(root).filter(d => !d.includes('.')).map(d => `${root}/${d}`).find(d => existsSync(d) && readdirSync(d).some(s => existsSync(`${d}/${s}/index.html`) && src(`${d}/${s}/index.html`).includes('data-buy data-real')));
    assert.ok(dir, `${l}: a folder of real fabric pages (${DIR[l]})`);
    for (const s of readdirSync(dir!)) {
      const f = `${dir}/${s}/index.html`; if (!existsSync(f)) continue;
      const h = src(f); if (!h.includes('data-buy data-real')) continue;
      pages++;
      const box = /<fieldset class="colours">[\s\S]*?<\/fieldset>/.exec(h)?.[0] || '', n = (box.match(/name="variant"/g) || []).length;
      assert.ok(n >= 1, f);
      const pos = /<span class="sw-pos" data-colour-pos> · <bdi>(\d+) \/ (\d+)<\/bdi><\/span><\/legend>/.exec(box);
      if (n < 2) { assert.ok(!pos && !box.includes('sw-loupe'), `${f}: one colour needs no counter and no bubble`); continue; }
      many++;
      assert.ok(pos, `${f}: the place of the colour in the legend`);
      assert.equal(Number(pos![2]), n, f);
      const checked = [...box.matchAll(/<input type="radio" name="variant" value="[^"]+"( checked)?/g)].findIndex(m => m[1]);
      assert.equal(Number(pos![1]), checked + 1, `${f}: the counter names the colour that is chosen`);
      assert.equal((box.match(/<output class="sw-loupe" aria-hidden="true" hidden><\/output>/g) || []).length, 1, `${f}: one bubble, hidden from readers`);
      assert.equal(/<legend>([^<]*)<strong/.exec(box)![1].endsWith(' : '), l === 'fr', `${f}: the French colon keeps its space`);
    }
  }
  assert.ok(pages >= 6 && many >= 6, `${pages} fabric pages, ${many} with several colours`);
});

test('the swatches: 48 px squares, the page keeps its scroll, nothing green', () => {
  const css = src('src/styles/site.css');
  assert.match(css, /\.pdp-real \.colours\{touch-action:pan-y;-webkit-user-select:none;user-select:none\}/);
  assert.match(css, /\.pdp-real \.colours \.sw span:first-of-type,\.pdp-real \.colours \.sw-out::after\{width:48px;height:48px;border-radius:12px\}/);
  // the bubble's styles travel with the module that shows it
  assert.doesNotMatch(css, /sw-loupe/);
  const loupe = /\.sw-loupe\{[^}]*\}/.exec(src('src/client/colour-try.ts'))![0];
  assert.match(loupe, /position:fixed/); assert.match(loupe, /pointer-events:none/); assert.match(loupe, /width:96px/);
  assert.doesNotMatch(loupe, /green|#0[a-f0-9]?[8-f]0|var\(--vert/i);
  assert.doesNotMatch(loupe, /display:/, 'so the hidden attribute keeps it hidden');
});

test('press-and-slide: an 8 px sideways lock, real touches only, one change, and a scroll chooses nothing', () => {
  const c = src('src/client/colour-try.ts');
  assert.deepEqual([LOCK_PX, PRESS_MS, REST_MS, TRIES], [8, 120, 150, 3]);
  assert.match(c, /if \(e\.pointerType === 'mouse' \|\| !e\.isPrimary\) return;/, 'the mouse keeps its hover try-on');
  assert.match(c, /if \(Math\.abs\(dx\) < LOCK_PX \|\| Math\.abs\(dx\) <= Math\.abs\(dy\)\) return;/, 'more sideways than up or down');
  assert.match(c, /box\.setPointerCapture\(e\.pointerId\)/);
  assert.match(c, /box\.addEventListener\('pointercancel', e => \{ if \(press && e\.pointerId === press\.id\) \{ end\(\); back\(\); \} \}\);/, 'the page took the move: nothing chosen, the roll back');
  assert.match(c, /if \(slid && e\.isTrusted\) \{ e\.preventDefault\(\); e\.stopPropagation\(\); \} slid = false;/, 'only the real click that ends a slide is swallowed (lesson of 27 Dec)');
  assert.match(c, /if \(!was\.lock\) return;/, 'a plain tap is left to the label');
  assert.match(c, /if \(r && !r\.disabled && !r\.checked\) \{ tried = false; r\.checked = true; r\.dispatchEvent\(new Event\('change', \{ bubbles: true \}\)\); \} else back\(\);/, 'one change; a sold-out colour is never chosen');
  assert.equal(c.match(/dispatchEvent\(/g)?.length, 1);
  assert.match(c, /if \(!r \|\| r\.disabled\) return;/, 'a sold-out colour is not tried on the roll');
  assert.match(c, /if \(!seen\.has\(r\.value\)\) \{ if \(fresh >= TRIES\) return; fresh\+\+; seen\.add\(r\.value\); \}/, 'at most three new tiles a slide');
  assert.match(c, /raf = requestAnimationFrame\(/, 'the colour under the finger is looked up once a frame');
  assert.match(c, /loupe\.style\.transform = `translate3d\(/, 'the bubble moves by transform only');
  assert.doesNotMatch(c, /^import /m, 'stands alone: fetched at an idle moment');
  // what the bubble shows is the swatch's own style (the colour's cloth from the page's data) and its name
  assert.match(c, /pic\.style\.cssText = span\?\.getAttribute\('style'\) \|\| ''; word\.textContent = name;/);
});

test('the product page: the counter follows the colour, the slide tries only where the roll may show it', () => {
  const p = src('src/client/pdp.ts');
  assert.equal(p.match(/const pos = form\.querySelector\('\[data-colour-pos\] bdi'\); if \(pos\) pos\.textContent = `\$\{p\.variants\.indexOf\(v\) \+ 1\} \/ \$\{p\.variants\.length\}`;/g)?.length, 2, 'on a change and on a colour asked for by the address');
  assert.match(p, /if \(e\.pointerType !== 'mouse'\) return;/, 'the hover try-on is still the mouse\'s');
  assert.match(p, /canTry\(\) \{ if \(!gal \|\| !stage \|\| tr\.tier\(\) !== 'gl' \|\| !tr\.moves\(\)\) return false; const r = stage\.getBoundingClientRect\(\); return Math\.min\(r\.bottom, innerHeight\) - Math\.max\(r\.top, 0\) >= r\.height \/ 2; \}/, 'no tile is asked for on a weak device, for reduced motion, or with the roll off screen');
  assert.match(p, /requestIdleCallback\?\.\(start, \{ timeout: 3000 \}\) \?\? setTimeout\(start, 800\)/, 'loaded at an idle moment');
});
