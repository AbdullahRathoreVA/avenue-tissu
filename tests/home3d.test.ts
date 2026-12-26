// Home 3D and the leftovers of the final test (23 Dec 2026): the home panel's fabric becomes a 3D bolt of its own cloth
// without costing the first paint, and four small faults found after the final test stay fixed.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { ensureBuilt } from './dist.ts';
import { labelColon, CRUMBS_LABEL, LANG_LIST } from '../src/core/i18n.ts';

ensureBuilt();
const src = (f: string) => readFileSync(f, 'utf8');

test('home 3D: the panel names each fabric picture\'s own tile and look; the picture stays the first paint', () => {
  const html = src('dist/fr/index.html'), m = /<script type="application\/json" data-mp-items>([\s\S]*?)<\/script>/.exec(html);
  assert.ok(m, 'the panel carries its items');
  const items = JSON.parse(m![1]).items as { kind: string; tile?: { src: string; w: number; h: number }; look?: string; img: { src: string } }[];
  for (const x of items) if (x.tile) { assert.equal(x.kind, 'photo', 'only a fabric picture becomes a bolt'); assert.ok(x.tile.w > 0 && x.tile.h > 0 && /^(matte|satin|velvet)$/.test(x.look || '')); assert.ok(existsSync(`dist${x.tile.src}`), `tile shipped: ${x.tile.src}`); }
  assert.match(html, /<link rel="preload" as="image"[^>]*fetchpriority="high">/, 'the picture is still what the page fetches first');
  assert.doesNotMatch(html, /<canvas/, 'no canvas in the built page: the script adds it after the load');
  assert.doesNotMatch(html.slice(0, html.indexOf('</head>')), /bolt3d/, 'the 3D module is not preloaded');
});

test('home 3D budget: after the load, never for reduced motion or Save-Data, one context, the picture during a turn', () => {
  const mp = src('src/client/model-panel.ts'), b = src('src/client/bolt3d.ts'), css = src('src/styles/site.css');
  assert.match(mp, /if \(!loaded \|\| bolt3dOff \|\| reduced\(\) \|\| !\('IntersectionObserver' in window\)\) return;/);
  assert.match(mp, /requestIdleCallback\?\.\(start, \{ timeout: 2500 \}\)/, 'it waits for an idle moment after the load');
  assert.match(mp, /await import\('\.\/bolt3d\.ts'\)/, 'the module is fetched only then');
  assert.match(mp, /if \(!m\.boltAllowed\(\)\) \{ bolt3dOff = true; return; \}/);
  assert.match(mp, /if \(bolt\) return bolt\.retile\(/, 'one bolt for the whole rotation: the next colour goes on the same one');
  assert.match(mp, /lastTurn = performance\.now\(\);\s*\n\s*\/\/[^\n]*\n\s*unbolt\(\);/, 'the picture takes over while the panel turns');
  assert.match(mp, /if \(bolt && x\.tile\) bolt\.warm\(x\.tile\.src\)/, 'the next tile is fetched and uploaded ahead of its turn');
  assert.match(mp, /touch: false/, 'a finger keeps the panel\'s swipe and the page\'s scroll');
  assert.match(mp, /stage\.addEventListener\('click', e => \{ if \(e\.isTrusted && touch && Math\.abs\(e\.clientX - x0\) > 10\) e\.preventDefault\(\); \}, true\);/, 'the swipe guard cancels only a real click that ends a swipe, never the bolt\'s own click on the picture: a tap on the bolt opens the fabric on phones');
  assert.match(b, /fetch\(src\)\.then\(r => r\.ok \? r\.blob\(\) : Promise\.reject\(new Error\('tile'\)\)\)\.then\(b => createImageBitmap\(b, \{ resizeWidth: S, resizeHeight: S/, 'tiles are decoded and resized off the main thread');
  assert.match(b, /getContext\('2d', \{ willReadFrequently: true \}\)/, 'the mean colour is read without a graphics read-back');
  assert.match(b, /if \(cloths\.size > 8\)/, 'graphics memory is bounded');
  assert.match(b, /rest\(on\) \{ resting = on;/);
  assert.doesNotMatch(b, /^import /m, 'still no library and no other module');
  assert.match(css, /\.has-3d \.f-front>\.mp-fab\{opacity:0\}/, 'the picture gives way only once the bolt has drawn');
});

test('a label\'s colon and the breadcrumb\'s name follow the page\'s language', () => {
  assert.equal(labelColon('fr'), ' : '); for (const l of ['en', 'de', 'es', 'it', 'ar']) assert.equal(labelColon(l), ': ');
  assert.deepEqual(Object.keys(CRUMBS_LABEL).sort(), [...LANG_LIST].sort());
  const pagesOf = (l: string) => { const out: string[] = []; const walk = (d: string, depth: number) => { for (const e of readdirSync(d, { withFileTypes: true })) { const f = `${d}/${e.name}`; if (e.isDirectory() && depth < 3) walk(f, depth + 1); else if (e.name === 'index.html') out.push(f); } }; walk(`dist/${l}`, 0); return out; };
  for (const l of LANG_LIST) {
    let crumbs = 0, legends = 0, galleries = 0;
    for (const f of pagesOf(l)) {
      const h = src(f);
      for (const m of h.matchAll(/<nav class="crumbs wrap" aria-label="([^"]*)"/g)) { crumbs++; assert.equal(m[1].replace(/&#39;|&rsquo;/g, '’'), CRUMBS_LABEL[l], f); }
      for (const m of h.matchAll(/<fieldset class="colours"><legend>([^<]*)<strong/g)) { legends++; assert.equal(/ : $/.test(m[1]), l === 'fr', `${f}: « ${m[1]} »`); assert.match(m[1], /: $/); }
      for (const m of h.matchAll(/<section class="gallery rg" aria-label="([^"]*)"/g)) { galleries++; assert.ok(m[1].includes(labelColon(l)) && (l !== 'fr' || /\S : \S/.test(m[1])), `${f}: gallery « ${m[1]} »`); }
    }
    assert.ok(crumbs > 0 && legends > 0 && galleries > 0, `${l}: ${crumbs} breadcrumbs, ${legends} colour labels, ${galleries} gallery labels checked`);
  }
});

test('phones: the consent banner is lower, and refusing is as easy as accepting', () => {
  const css = src('src/styles/site.css'), js = src('src/client/site.ts');
  assert.match(css, /@media\(max-width:719px\)\{\.consent,body\.has-buybar \.consent\{gap:3px;padding-block:5px[^}]*\}\.consent p\{font-size:\.75rem;line-height:1\.25\}\.consent \.row \.btn\{min-height:40px/);
  assert.doesNotMatch(css, /\.consent h2|\.consent details/, 'no rule left for parts the banner no longer has');
  assert.match(css, /\.consent \.row\{display:grid;grid-template-columns:1fr 1fr;gap:8px\}/, 'two equal columns');
  assert.match(js, /<button type="button" class="btn btn-ghost" data-c="reject">[^<]*<\/button><button type="button" class="btn btn-ghost" data-c="accept">/, 'same button style, refuse first');
});

test('colour choice: the product page\'s bolt takes the new colour\'s cloth and keeps its pose and context', () => {
  const gal = src('src/client/gallery.ts');
  assert.match(gal, /park\(\);\s*\n\s*track\.innerHTML = slidesHtml\(/, 'a colour change parks the bolt, it does not destroy it');
  assert.match(gal, /if \(bolt && canvas\) \{\s*\n\s*bare\(\); li\.append\(canvas\); boltFor = li; bolt\.rest\(false\);\s*\n\s*return bolt\.retile\(/);
  assert.match(gal, /const park = \(\) => \{ if \(!bolt \|\| !canvas\) return unbolt\(\); bare\(\); canvas\.remove\(\); bolt\.rest\(true\)/, 'parked: no frames drawn');
});

test('colour choice: a colour under the mouse is tried on the bolt; pictures and the chosen colour never change', () => {
  const gal = src('src/client/gallery.ts'), pdp = src('src/client/pdp.ts');
  assert.match(gal, /preview\(tile: \{ src: string; w: number; h: number \} \| null, name = ''\) \{/);
  assert.match(gal, /if \(!bolt \|\| !li\?\.classList\.contains\('has-3d'\)\) return;/, 'only while the bolt is shown');
  assert.match(gal, /hint\.textContent = tile && name \? name : root\.dataset\.boltHint/, 'the note names the colour being tried');
  assert.match(pdp, /if \(e\.pointerType !== 'mouse'\) return;/, 'a finger chooses, it does not preview');
  assert.match(pdp, /colours\?\.addEventListener\('pointerleave', \(\) => gal\?\.preview\(null\)\)/, 'leaving the colours puts the chosen one back');
});
