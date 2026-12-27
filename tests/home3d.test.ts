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
  assert.match(mp, /if \(!loaded \|\| bolt3dOff \|\| tier\(\) === 'still' \|\| reduced\(\) \|\| !\('IntersectionObserver' in window\)\) return;/);
  assert.match(mp, /requestIdleCallback\?\.\(start, \{ timeout: 2500 \}\)/, 'it waits for an idle moment after the load');
  assert.match(mp, /await import\('\.\/bolt3d\.ts'\)/, 'the module is fetched only then');
  assert.ok(mp.indexOf("tier() === 'still'") < mp.indexOf("await import('./bolt3d.ts')"), 'Save-Data or a weak device: asked before the module is fetched (client/tier.ts)');
  assert.match(mp, /if \(bolt\) return bolt\.retile\(/, 'one bolt for the whole rotation: the next colour goes on the same one');
  assert.match(mp, /lastTurn = performance\.now\(\);\s*\n\s*\/\/[^\n]*\n\s*unbolt\(\);/, 'the picture takes over while the panel turns');
  assert.match(mp, /if \(bolt && x\.tile\) bolt\.warm\(x\.tile\.src, x\.tile\.w, x\.tile\.h\)/, 'the next tile is fetched and uploaded ahead of its turn');
  assert.match(mp, /touch: false/, 'a finger keeps the panel\'s swipe and the page\'s scroll');
  assert.match(mp, /stage\.addEventListener\('click', e => \{ if \(e\.isTrusted && touch && Math\.abs\(e\.clientX - x0\) > 10\) e\.preventDefault\(\); \}, true\);/, 'the swipe guard cancels only a real click that ends a swipe, never the bolt\'s own click on the picture: a tap on the bolt opens the fabric on phones');
  assert.match(b, /fetch\(src\)\.then\(r => r\.ok \? r\.blob\(\) : Promise\.reject\(new Error\('tile'\)\)\)\s*\.then\(b => Promise\.all\(\[createImageBitmap\(b, \{ resizeWidth: SW, resizeHeight: SH, resizeQuality: 'medium' \}\), createImageBitmap\(b, \{ resizeWidth: 8, resizeHeight: 8, resizeQuality: 'low' \}\)\]\)\)/, 'tiles are decoded and resized off the main thread, and so is the 8 x 8 copy that gives the mean colour (\'low\', as a canvas draws smaller: the bolt\'s ends keep their colour)');
  assert.match(b, /const a = meanOf\(dot\); dot\.close\(\);/, 'the mean is read from that small copy');
  assert.match(b, /getContext\('2d', \{ willReadFrequently: true \}\)/, 'the mean colour is read without a graphics read-back');
  assert.match(b, /if \(sum <= CLOTH_BYTES\) break; if \(k !== keep && k !== nowSrc && k !== wantSrc && !\(c instanceof Promise\) && c !== prev && c !== other\)/, 'graphics memory is bounded (by weight since round 1 of 27 Dec 2026: tests/bolt-light.test.ts)');
  assert.match(b, /rest\(on\) \{ if \(!on && resting\) stir\(\); resting = on;/);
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
  assert.match(gal, /park\(\); tried = '';\s*\n\s*track\.innerHTML = slidesHtml\(/, 'a colour change parks the bolt, it does not destroy it');
  const change = gal.slice(gal.indexOf('if (bolt && canvas) {'), gal.indexOf('if (!calm) {'));
  assert.ok(change.length > 200 && gal.indexOf('if (bolt && canvas) {') < gal.indexOf("await import('./bolt3d.ts')"), 'the colour change is handled in the task that redrew the slides: nothing is awaited before it');
  // round 1 of 27 Dec 2026 (wind-on, tests/bolt-light.test.ts): the bolt stays on the page with the cloth it wore, and the
  // new colour winds on over it; the fetch and the upload still come after the chosen colour's first paint
  assert.match(change, /const b = bolt, c = canvas, tile = li\.dataset\.tile;\s*\n\s*let on = false, late = 0;\s*\n\s*const wear = \(\) => b\.retile\(tile, Number\(li\.dataset\.tw\), Number\(li\.dataset\.th\), look, \(\) => \{ on = true; clearTimeout\(late\); if \(boltFor === li\) \{ b\.rest\(false\); ready\(\); \} \}\);\s*\n\s*bare\(\); boltFor = li;/, 'the same bolt takes the new slide and cloth (pose and context kept)');
  assert.match(change, /li\.append\(c\); b\.rest\(false\); ready\(\);[\s\S]*?if \(b\.has\(tile\)\) \{ wear\(\); return; \}/, 'a cloth already on the graphics card (a colour tried under the mouse, or seen before) goes on without waiting');
  assert.match(change, /requestAnimationFrame\(\(\) => setTimeout\(\(\) => \{\s*\n\s*if \(bolt !== b \|\| boltFor !== li\) \{ clearTimeout\(late\); return; \}[^\n]*\n\s*wear\(\);\s*\n\s*\}, 0\)\);/, 'a new cloth: the fetch and the upload after the first paint of the chosen colour');
  assert.match(change, /late = window\.setTimeout\(\(\) => \{ if \(!on && bolt === b && boltFor === li\) \{ bare\(\); b\.rest\(true\); \} \}, LATE_MS\);/, 'a cloth that is late gives the stage to the colour\'s picture');
  assert.doesNotMatch(change, /await /, 'and nothing in it waits');
  assert.match(src('src/client/bolt3d.ts'), /has\(tile\) \{ const c = cloths\.get\(tile\); return !!c && !\(c instanceof Promise\); \},/, 'the bolt says whether a cloth is already uploaded');
  assert.match(gal, /const park = \(\) => \{ if \(!bolt \|\| !canvas\) return unbolt\(\); bare\(\); canvas\.remove\(\); bolt\.rest\(true\)/, 'parked: no frames drawn');
});

test('cheap on phones (27 Dec 2026): a split start, a link never waited for, short uploads, 20 timed frames a second at rest', () => {
  const b = src('src/client/bolt3d.ts'), gal = src('src/client/gallery.ts');
  const start = b.slice(b.indexOf('const start = async () => {'), b.indexOf('start().catch('));
  assert.ok(start.length > 200, 'bolt3d() has its start() pieces');
  // only getContext is synchronous: the program, the mesh and buffers and the observers come in start(), after breaths
  assert.match(b, /if \(!gl\) return null;\s*\n\s*const g = gl;/, 'without WebGL the caller still gets null at once and keeps the picture');
  for (const k of ['g.linkProgram(pr)', 'mesh(tileW, tileL', 'g.bufferData(', 'new ResizeObserver(', 'new IntersectionObserver(']) {
    assert.ok(start.includes(k), `${k} runs inside start()`); assert.equal(b.split(k).length, start.split(k).length, `${k} only there`);
  }
  assert.ok((start.match(/await breath\(\); if \(dead\) return;/g) || []).length >= 3, 'breaths before the program, the mesh and the buffers');
  assert.match(start, /await breath\(\); if \(dead\) return;\s*\n[^\n]*\n\s*t = performance\.now\(\); m = mesh\(tileW, tileL, opts\.flap \?\? 24\); lap\(\);\s*\n\s*await breath\(\); if \(dead\) return;/, 'the mesh is a task of its own');
  assert.match(b, /if \(!set\) \{ set = true; void breath\(\)\.then\(\(\) => \{ if \(!dead\) size\(\); return breath\(\); \}\)\.then\(armed\); \}/, 'the canvas takes its first size in a task of its own, before the first cloth');
  assert.match(b, /scheduler\?: \{ yield\?:/, 'scheduler.yield() where it exists'); assert.match(b, /new MessageChannel\(\)/, 'a posted message elsewhere');
  assert.match(b, /let boxW = 0, boxH = 0/, 'no clientWidth read at mount (it forced a layout)');
  assert.match(b, /const box = \(w: number, h: number\) => \{ if \(!w \|\| !h\) return;/, 'a canvas taken off the page keeps its size, and nothing is drawn before the box is known');
  // the link: asked about once a frame through KHR_parallel_shader_compile, never a blocking LINK_STATUS read after linkProgram
  assert.match(start, /const par = g\.getExtension\('KHR_parallel_shader_compile'\)/);
  assert.match(b, /if \(par && !g\.getProgramParameter\(pr, par\.COMPLETION_STATUS_KHR\)\) \{ requestAnimationFrame\(poll\); return; \}/);
  assert.doesNotMatch(b, /linkProgram\(pr\);\s*(g\.flush\(\);\s*)?\n?\s*if \(!g\.getProgramParameter\(pr, g\.LINK_STATUS\)\)/);
  assert.match(start, /if \(!ok\) return fail\(\);/); assert.match(b, /const fail = \(\) => \{ stopped = dead = true; quit\(\); canvas\.dispatchEvent\(new CustomEvent\('bolt-lost'\)\);/, 'a failed link gives the picture back');
  assert.match(b, /canvas\.addEventListener\('webglcontextlost', e => \{ e\.preventDefault\(\); if \(stopped\) return;/, 'a bolt stopped on purpose does not report itself lost');
  // the anisotropic filter's extension is asked for once, at the start, not on every upload
  assert.equal(b.split("getExtension('EXT_texture_filter_anisotropic')").length, 2);
  assert.match(start, /aniso = g\.getExtension\('EXT_texture_filter_anisotropic'\)/); assert.match(b, /if \(aniso\) g\.texParameterf\(/);
  // the upload has a task of its own, after the start (an idle one for a tile warmed ahead)
  assert.match(b, /await setUp;\s*\n\s*if \(soon \|\| urgent\.has\(src\) \|\| await quiet\(src\)\) await breath\(\);[^]{0,160}const c = put\(pic, a, SW \* SH \* 4 \* 4 \/ 3\);/);
  assert.doesNotMatch(b.slice(b.indexOf('const put = '), b.indexOf('let now: Cloth')), /getImageData|drawImage|getExtension/, 'the upload reads no pixels back and asks for no extension');
  assert.match(b, /cloth\(src\)\.then\(c => \{ urgent\.delete\(src\); if \(dead \|\| mine !== want\) return;\s*\n\s*requestAnimationFrame\(\(\) => \{ if \(dead \|\| mine !== want\) return;\s*\n\s*if \(ready && now && now !== c && !reduce && !resting && !other\) \{ prev = now;[^\n]*\n\s*now = c;/, 'a cloth is drawn in the frame after its upload, not in the same task');
  assert.match(b, /k !== keep && k !== nowSrc && k !== wantSrc && !\(c instanceof Promise\) && c !== prev/, 'the cloth waiting for that frame is never the one let go');
  // 20 frames a second at rest, woken by a timer (no frame callback between two resting draws); every frame while dragged,
  // spinning, settling or on a new cloth
  assert.match(b, /const REST_MS = 50, restMs = Math\.max\(REST_MS, opts\.restMs \?\? REST_MS\);/, 'never faster than 20 a second at rest');
  assert.match(src('src/client/model-panel.ts'), /sway: \.34, restMs: 70, swayMs: 0,/, 'the home panel, which turns as well, rests at about 14 a second, and its sway is timed (round 1 A/B: +0.12 core with an endless sway)');
  // the timed sway: its clock slows to a stop (no jump), the pose then follows it exactly, and once stopped no frame is asked for
  assert.match(b, /const pace = timed \? Math\.min\(1, Math\.max\(0, 1 - \(t - swayFrom - \(opts\.swayMs as number\)\) \/ SETTLE_MS\)\) : 1;/);
  assert.match(b, /phase \+= dt \* pace; const aim = Math\.sin\(phase \/ 2600\)/, 'the sway slows by its clock, so the roll stops where it is');
  assert.match(b, /if \(drag \|\| vel\) caught = false;/, 'back from a drag or a turn the roll eases to the sway first');
  assert.match(b, /if \(timed && !quick && pace === 0 && \(caught \|\| freed\)\) \{ if \(lastDraw !== t && draw\(\)\) lastDraw = t; napped = chain = false; return; \}/, 'stopped: the last pose stays, no timer and no frame callback');
  assert.match(b, /if \(!timed\) yaw \+= \(Math\.sin\(\(t - t0\) \/ 2600\) \* \(opts\.sway \?\? \.22\)/, 'the product page keeps its endless sway');
  for (const w of [/ready = true; stir\(\); then\(\); kick\(\);/, /rest\(on\) \{ if \(!on && resting\) stir\(\);/, /turn\(rad\) \{ if \(reduce\) \{ yaw \+= rad; draw\(\); return; \} stir\(\);/, /const vis = \(\) => \{ if \(!visible\) stir\(\);/, /io = new IntersectionObserver\(es => \{ if \(!onScreen\) stir\(\);/])
    assert.match(b, w, 'a new cloth, a return from rest, a turn, a shown tab and a scroll back stir the sway again');
  assert.match(b, /const quick = reduce \|\| !!drag \|\| vel !== 0 \|\| !!prev \|\| lit \|\| t < quickUntil \|\| Math\.abs\(yaw - y0\) \* 1000 > \.15 \* Math\.max\(dt, 1\);/);
  assert.match(b, /if \(\(quick \|\| napped \|\| t - lastDraw > restMs - 9\) && draw\(\)\) lastDraw = t;/);
  assert.match(b, /nap = setTimeout\(\(\) => \{ nap = 0; napped = true; kick\(\); \}/, 'the frame the timer asked for draws: no extra frame callback that draws nothing');
  assert.match(b, /if \(quick\) raf = requestAnimationFrame\(frame\);\s*\n\s*else nap = setTimeout\(/, 'at rest the next frame is asked for by a timer, not by every frame callback');
  assert.match(b, /if \(nap\) \{ clearTimeout\(nap\); nap = 0; \}\s*\n\s*raf = requestAnimationFrame\(frame\);/, 'a drag or a new cloth does not wait for the resting timer');
  assert.match(b, /quickUntil = performance\.now\(\) \+ \(probe\.length < SLOW_FRAMES \? 600 : 0\); draw\(\);/, 'the first cloth gets every frame for a moment (the slow-device probe); a wind has its own frames');
  assert.match(b, /if \(!drag\) \{ yaw \+= vel; vel \*= \.94;/, 'a spin still slows frame by frame (it has every frame)');
  assert.match(b, /\* \(1 - Math\.pow\(\.98, dt \/ \(1000 \/ 60\)\)\)/, 'the sway eases by time: the same pose as when it eased every 60 Hz frame');
  assert.match(b, /if \(chain\) \{ if \(dt > 34\)/, 'only consecutive frames say the device is slow (a resting gap is not a slow frame)');
  // only the pose and the clock go to the graphics process on every frame
  const drw = b.slice(b.indexOf('function draw(): boolean {'), b.indexOf('const REST_MS'));
  assert.match(drw, /if \(stale\) \{ stale = false; g\.uniformMatrix4fv\(U\('uPV'\)/);
  assert.equal((drw.slice(drw.indexOf('g.uniform1f(U(\'uYaw\')')).match(/g\.uniform/g) || []).length, 2, 'two uniform calls per resting frame');
  for (const k of ['avg = c.avg; stale = true;', 'lookN = LOOKS[look] ?? 0; stale = true;', 'pvFor = key; stale = true;']) assert.ok(b.includes(k), `${k}: a change sends the rest again`);
  // nothing drawn while the page scrolls; back 150 ms after the last scroll
  assert.match(b, /if \(!drag && t < holdUntil\) return kick\(\);/);
  assert.match(b, /if \(!drag && performance\.now\(\) < holdUntil\) \{ if \(!woke\) woke = setTimeout\(wake, holdUntil - performance\.now\(\) \+ 1\); return; \}/);
  // the product page: the first bolt waits for the load and an idle moment; a colour change paints first
  assert.match(gal, /if \(!calm\) \{/);
  assert.match(gal, /requestIdleCallback\?\.\(start, \{ timeout: 2500 \}\) \?\? setTimeout\(start, 600\)/, 'the first mount waits for an idle moment');
  assert.match(gal, /if \(document\.readyState === 'complete'\) idle\(\); else addEventListener\('load', idle, \{ once: true \}\);/, 'and for the page\'s load');
  assert.match(gal, /li\.classList\.add\('rg-now'\); li\.append\(c\); b\.rest\(false\); ready\(\);/, 'the roll stays on the page through a colour change, over a picture that does not fade');
  assert.match(gal, /requestAnimationFrame\(\(\) => setTimeout\(\(\) => \{\s*\n[^\n]*\n\s*wear\(\);/, 'a new cloth is fetched and uploaded after the chosen colour has painted (the canvas itself stays on the page: round 1)');
});

test('colour choice: a colour under the mouse is tried on the bolt; pictures and the chosen colour never change', () => {
  const gal = src('src/client/gallery.ts'), pdp = src('src/client/pdp.ts');
  assert.match(gal, /preview\(tile: \{ src: string; w: number; h: number \} \| null, name = ''\) \{/);
  assert.match(gal, /if \(!bolt \|\| !li\?\.classList\.contains\('has-3d'\)\) return;/, 'only while the bolt is shown');
  assert.match(gal, /if \(!tile && !tried\) return;[^\n]*\n\s*const x = tile \|\| \{ src: li\.dataset\.tile!, w: Number\(li\.dataset\.tw\), h: Number\(li\.dataset\.th\) \};\s*\n\s*tried = tile \? tile\.src : '';\s*\n\s*bolt\.retile\(x\.src, x\.w, x\.h\);/, 'the chosen colour is put back only after another was tried: a finger lifting off a colour draws nothing before its tap paints');
  assert.match(gal, /hint\.textContent = tile && name \? name : root\.dataset\.boltHint/, 'the note names the colour being tried');
  assert.match(pdp, /if \(e\.pointerType !== 'mouse'\) return;/, 'a finger chooses, it does not preview');
  assert.match(pdp, /colours\?\.addEventListener\('pointerleave', \(\) => gal\?\.preview\(null\)\)/, 'leaving the colours puts the chosen one back');
});
