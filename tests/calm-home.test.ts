// Round 1 of 27 Dec 2026, the quiet parts: the home panel turns without forcing a layout and rewrites only its own price;
// « Matière » names each material once; the sort by weight shows only where a fabric states a weight.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { ensureBuilt } from './dist.ts';

ensureBuilt();
const src = (f: string) => readFileSync(f, 'utf8');
const pages = (dir: string): string[] => readdirSync(dir).flatMap(f => { const p = join(dir, f); return statSync(p).isDirectory() ? pages(p) : f === 'index.html' ? [p] : []; });

test('the home panel turns on the compositor: no forced layout, transform and opacity only', () => {
  const mp = src('src/client/model-panel.ts'), css = src('src/styles/site.css');
  assert.doesNotMatch(mp, /offsetWidth|offsetHeight|getBoundingClientRect\(\)\.width;\s*spin/, 'no layout read to restart an animation');
  assert.doesNotMatch(mp, /classList\.(add|remove)\('(turning|swap)'\)/, 'no class toggled to drive the turn or the words');
  assert.doesNotMatch(css, /\.turning|\.mp-info\.swap/, 'the CSS that needed those classes is gone');
  assert.match(mp, /spin\.animate\(\[\{ transform: at\(0\) \}, \{ transform: at\(deg\) \}\], \{ \.\.\.opt, easing: 'cubic-bezier\(\.62,0,\.32,1\)' \}\)/, 'the same curve as before');
  assert.match(mp, /export const TURN_MS = 950;/, 'the same 950 ms');
  const turn = mp.slice(mp.indexOf('const anims = ['), mp.indexOf('for (const a of anims) a.cancel();'));
  const props = [...turn.matchAll(/\{ (\w+):/g)].map(m => m[1]).filter(p => p !== 'duration');
  assert.ok(props.length >= 8 && props.every(p => p === 'transform' || p === 'opacity'), `only transform and opacity are animated (${[...new Set(props)]})`);
  assert.match(turn, /pseudoElement: '::after'/, 'the old face still dims under its shade');
  assert.match(mp, /spare\.className = 'mp-face f-front'; front\.className = 'mp-face f-spare';\s*\n\s*for \(const a of anims\) a\.cancel\(\);/, 'faces swap and animations end in one task');
  assert.match(mp, /if \(instant \|\| reduced\(\)\) \{\s*\n\s*spare\.className = 'mp-face f-front'/, 'reduced motion: the faces change places, nothing turns');
  assert.match(mp, /if \(!reduced\(\)\) for \(const el of info\.children\)/, 'reduced motion: the words do not rise');
  assert.match(css, /\.mp-spin\{transform:translateZ\(-50cqw\) rotateY\(var\(--a,0deg\)\)\}/, 'the rest pose is unchanged');
  assert.match(css, /\.mp-info\{contain:layout;/, 'new words lay out inside their own box');
});

test('a turn rewrites the panel\'s own price, and a price that did not change is not written', () => {
  const mp = src('src/client/model-panel.ts'), site = src('src/client/site.ts');
  assert.match(mp, /void refreshPrices\(info\);/); assert.doesNotMatch(mp, /refreshPrices\(\);/);
  assert.match(site, /async function applyCurrency\(scope: ParentNode = document\)/);
  assert.match(site, /const put = \(el: HTMLElement, s: string\) => \{ if \(el\.textContent !== s\) el\.textContent = s; \};/);
  assert.match(site, /\$\$\('\.price\[data-eur\]', scope\)/);
  assert.match(site, /if \(document\.documentElement\.dataset\.cur !== cur\) document\.documentElement\.dataset\.cur = cur;/);
  // every other caller still refreshes the whole page
  for (const f of ['offers.ts', 'pdp.ts', 'studio.ts']) assert.match(src(`src/client/${f}`), /refreshPrices\(\)/, f);
});

test('« Matière » names each material once, and an older address still finds the fabric', () => {
  let seen = 0;
  for (const p of pages('dist')) {
    const html = src(p), boxes = [...html.matchAll(/name="mat" value="([^"]+)"[^>]*> <span>([^<]+)/g)];
    if (!boxes.length) continue;
    seen++;
    const names = boxes.map(b => b[2].trim());
    assert.equal(new Set(names).size, names.length, `${p}: ${names.join(' | ')}`);
    assert.equal(new Set(boxes.map(b => b[1])).size, boxes.length, p);
    // a card stated as one material and shown as another answers to the shown one
    for (const card of html.matchAll(/data-mat="([^"]+)" data-mat-as="([^"]+)"/g)) assert.ok(boxes.some(b => b[1] === card[2]) || boxes.length < 2, `${p}: ${card[1]} → ${card[2]}`);
  }
  assert.ok(seen > 5, `${seen} lists with a « Matière » filter`);
  const fr = src('dist/fr/tissus/index.html');
  assert.match(fr, /data-mat="silk" data-mat-as="satin"/, 'the fixture has a fabric stated as silk without a confirmed composition');
  assert.doesNotMatch(fr, /name="mat" value="silk"/);
  const l = src('src/client/listing.ts');
  assert.match(l, /case 'mat': return d\.matAs \? \[d\.matAs, d\.mat!\] : \[d\.mat!\];/);
  assert.match(l, /for \(const v of \[\.\.\.sel\.mat\]\) if \(!form\.querySelector\(`input\[name="mat"\]\[value="\$\{CSS\.escape\(v\)\}"\]`\)\)/, '?mat=silk opens the box that holds it now');
});

test('the sort by weight shows only where a fabric states a weight', () => {
  const v = src('src/views/site.ts');
  assert.match(v, /\$\{d\.products\.some\(p => p\.gsm\) \? `<option value="light">\$\{esc\(t\('sort\.light'\)\)\}<\/option>` : ''\}/);
  assert.match(src('src/client/listing.ts'), /if \(sortSel\.selectedIndex < 0\) sortSel\.selectedIndex = 0;/, 'an old ?sort=light falls back to the shop\'s order');
  let withIt = 0, without = 0;
  for (const p of pages('dist')) {
    const html = src(p);
    if (!/<select[^>]*data-sort|name="sort"/.test(html)) continue;
    const has = /<option value="light">/.test(html), weights = /data-gsm="[1-9]/.test(html);
    assert.equal(has, weights, `${p}: option ${has}, a weight on a card ${weights}`);
    has ? withIt++ : without++;
  }
  assert.ok(withIt + without > 5, `${withIt} lists with the sort, ${without} without`);
});
