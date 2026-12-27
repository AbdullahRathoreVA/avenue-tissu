// « Le tissu de près » (round 1 of 27 Dec 2026, step 5a): a tap on the live 3D roll opens it full screen, to turn it and move
// the lamp, with no second WebGL context; Esc, × and the back button close it; the keyboard stays inside it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { ensureBuilt } from './dist.ts';
import { LAMP_DEG, STEP } from '../src/client/cloth-view.ts';
import { boltDiffuse, BOLT_EXP } from '../src/client/bolt3d.ts';

ensureBuilt();
const src = (f: string) => readFileSync(f, 'utf8');
const LANGS = ['fr', 'en', 'de', 'es', 'it', 'ar'];

test('one WebGL context: the close view has no canvas of its own and is fetched only on a tap', () => {
  const cv = src('src/client/cloth-view.ts').replace(/\/\/.*$/gm, ''), gal = src('src/client/gallery.ts');
  assert.doesNotMatch(cv, /getContext|createElement\('canvas'\)|bolt3d\(/, 'it borrows the roll that is on the page');
  assert.match(gal, /const m = await import\('\.\/cloth-view\.ts'\)/); assert.doesNotMatch(gal, /^import .*cloth-view/m);
  for (const f of ['pdp.ts', 'site.ts', 'model-panel.ts']) assert.doesNotMatch(src(`src/client/${f}`), /cloth-view/, `${f}: nothing at the page's load`);
  assert.match(gal, /const live3d = \(li: Element \| null \| undefined\) => !!li && li === boltFor && li\.classList\.contains\('has-3d'\) && !!bolt && !!canvas && !!root\.dataset\.cvTitle;/);
  assert.match(gal, /if \(live3d\(li\)\) void openCloth\(track\); else void openViewer\(track\);/, 'a tap on the live roll opens the close view; on a picture, the viewer, as before');
  assert.match(gal, /zoomBtn\?\.addEventListener\('click', \(\) => void openViewer\(zoomBtn\)\);/, '« Agrandir » keeps the pictures\' viewer');
  assert.match(gal, /const unbolt = \(\) => \{ closeCloth\?\.\(\); closeCloth = null;/, 'a lost context closes the view: the picture is back on the page');
});

test('opening and closing: a dialog with a name, the page locked, Esc, the back button, the focus back', () => {
  const cv = src('src/client/cloth-view.ts'), css = cv;
  assert.match(cv, /const styles = \(\) => \{ if \(document\.getElementById\('cv-css'\)\) return;/, 'its styles travel with the module');
  assert.doesNotMatch(src('src/styles/site.css'), /cv-open|rg-inspect|\.cv-/, 'and add nothing to the page\'s stylesheet');
  assert.match(cv, /root\.setAttribute\('role', 'dialog'\); root\.setAttribute\('aria-modal', 'true'\); root\.setAttribute\('aria-labelledby', 'cv-title'\);/);
  assert.match(cv, /history\.pushState\(\{ \.\.\.\(history\.state \|\| \{\}\), clothView: 1 \}, ''\);/); assert.match(cv, /addEventListener\('popstate', onPop\)/);
  assert.match(cv, /if \(e\.key === 'Escape'\) \{ e\.preventDefault\(\); e\.stopPropagation\(\); done\(true\); return; \}/);
  assert.match(cv, /\(o\.returnTo\?\.isConnected \? o\.returnTo : root\.querySelector<HTMLElement>\('\[data-rg-open\]'\) \|\| root\.querySelector<HTMLElement>\('\.rg-track'\)\)\?\.focus\(\{ preventScroll: true \}\);/, 'the focus goes back to the opener, or to the slide\'s opener when a colour change redrew it');
  assert.match(cv, /o\.canvas\.style\.touchAction = 'none';/, 'the page is locked behind, so a finger on the roll only turns it');
  assert.match(cv, /o\.canvas\.style\.touchAction = touch;/, 'and the page gets its scroll back on closing');
  assert.match(cv, /o\.bolt\.light\(0\); o\.bolt\.free\(false\);/, 'the roll goes back to its rest pose and its own light');
  assert.match(cv, /const release = trap\(root\);/);
  assert.match(css, /html\.cv-open\{overflow:hidden\}/);
  assert.match(css, /\.rg\.gallery\.rg-inspect\{position:fixed;inset:0;z-index:96;/, 'three classes: it has to beat the desktop rule that makes the gallery sticky');
  assert.match(css, /\.cv-x,\.cv-btn\{[^}]*width:44px;height:44px/, '44 px targets');
  assert.match(css, /\.cv-x:focus-visible,\.cv-btn:focus-visible,\.cv-light input:focus-visible,\.cv-chip:focus-visible,\.cv-pill:focus-visible,\.cv-row input:focus-visible,\.cv-check input:focus-visible\{outline:2px solid var\(--at-burgundy\)/, 'focus rings in burgundy');
  assert.match(css, /accent-color:var\(--at-burgundy\)/);
  const t = src('src/client/trap.ts');
  assert.match(t, /if \(e\.key !== 'Tab'\) return;/); assert.match(t, /\(e\.shiftKey \? last : first\)\.focus\(\)/);
});

test('turning and the lamp: buttons beside the drag, a slider that is the scene\'s own left and right, and an honest light', () => {
  const cv = src('src/client/cloth-view.ts'), b = src('src/client/bolt3d.ts');
  assert.equal(LAMP_DEG, 60); assert.equal(STEP, Math.PI / 8);
  assert.match(cv, /<input type="range" min="\$\{-LAMP_DEG\}" max="\$\{LAMP_DEG\}" step="5" value="0" dir="ltr" data-cv-light>/);
  assert.match(cv, /o\.bolt\.turn\(Number\(d\.cvTurn\) \* \(rtl \? -1 : 1\) \* STEP\)/, '◀ and ▶ follow the reading direction');
  assert.match(b, /vel = 0; if \(!freed\) \{\r?\n\s*if \(!timed\) yaw \+= /, 'in the close view the roll stays where it is left');
  assert.match(b, /if \(moved && e\.isTrusted\) \{ e\.stopPropagation\(\); e\.preventDefault\(\); \}/, 'a drag is not a tap, but a keyboard or scripted click after a drag still goes through');
  assert.match(b, /light\(deg\) \{ lampTo = Math\.max\(-70, Math\.min\(70, deg\)\) \* Math\.PI \/ 180; if \(reduce\) \{ lamp = lampTo; stale = true; draw\(\); \} else kick\(\); \},/, 'eased; one still frame for reduced motion');
  assert.match(b, /float cl=cos\(uLight\), sl=sin\(uLight\); vec3 L=vec3\(cl\*L0\.x-sl\*L0\.y, sl\*L0\.x\+cl\*L0\.y, L0\.z\);/, 'the lamp goes round at its own height');
  // so a face lying flat keeps the tile's colour wherever the lamp is: the light on it does not depend on the lamp's side
  assert.ok(Math.abs(boltDiffuse([0, 0, 1]) * BOLT_EXP - 1) < 1e-9);
  // nothing in the view speaks of weight, drape, stretch or fibre
  assert.doesNotMatch(cv.replace(/const CSS = `[^`]*`;/, '').replace(/\/\/.*$/gm, ''), /gsm|drape|stretch|weight|composition|soie|silk/i);
});

test('six languages: the view\'s words are on every fabric page, with no markup shown at load', async () => {
  let pages = 0;
  for (const l of LANGS) {
    const m = (await import(`../src/i18n/${l}.ts`)).default as Record<string, string>;
    for (const k of ['cv.title', 'cv.light', 'cv.left', 'cv.right']) assert.ok(m[k] && !/soie|silk|seide|seta|seda|حرير/i.test(m[k]), `${l} ${k}`);
    for (const d of readdirSync(`dist/${l}`)) for (const s of existsSync(`dist/${l}/${d}`) && !d.includes('.') ? readdirSync(`dist/${l}/${d}`) : []) {
      const f = `dist/${l}/${d}/${s}/index.html`; if (!existsSync(f)) continue;
      const h = src(f); if (!h.includes('data-buy data-real') || !h.includes('data-bolt-look')) continue;
      pages++;
      const tag = /<section[^>]*data-gallery[^>]*>/.exec(h)![0];
      for (const a of ['data-cv-title', 'data-cv-colour', 'data-cv-light', 'data-cv-left', 'data-cv-right', 'data-bolt-turn']) assert.ok(new RegExp(`${a}="[^"]+"`).test(tag), `${f}: ${a}`);
      assert.doesNotMatch(h, /class="cv-head"|class="cv-tools"|rg-inspect/, `${f}: nothing of the view in the page before a tap`);
    }
  }
  assert.ok(pages >= 6, `${pages} fabric pages`);
});

test('colours and compare (step 5b): the page\'s own swatch chooses, two colours share one roll under one light', async () => {
  const cv = src('src/client/cloth-view.ts'), b = src('src/client/bolt3d.ts'), gal = src('src/client/gallery.ts'), pdp = src('src/client/pdp.ts');
  assert.match(cv, /role="radiogroup"/); assert.match(cv, /role="radio" aria-checked="false" data-cv-id=/);
  assert.match(cv, /r\.click\(\);[^\n]*\n\s*o\.realign\(\);/, 'a chip clicks the page\'s own swatch: names, price, stock and the roll follow the page');
  assert.match(cv, /if \(!r \|\| r\.disabled \|\| r\.checked\) return;/, 'a sold-out colour is never chosen');
  assert.match(cv, /aria-disabled="true"/, 'and it is marked');
  assert.match(cv, /<input type="range" min="-20" max="20" step="1" value="0" dir="ltr" aria-label="\$\{esc\(L\.split \|\| ''\)\}" data-cv-split>/, 'the edge is a slider, the scene\'s own left and right');
  assert.match(cv, /aria-live="polite" data-cv-live/, 'colour, compare and length are said');
  assert.match(cv, /if \(b\) \{ b = null; o\.bolt\.split\(null\); \}/, 'closing gives the roll its own cloth back');
  // the roll: one more uniform, the other colour on unit 1, a clean edge across the width, never during a wind
  assert.match(b, /split\(tile, tw = 0, th = 0, x = 0\) \{/);
  assert.match(b, /const at = Math\.max\(-LX \/ 2, Math\.min\(LX \/ 2, x\)\);/);
  assert.match(b, /prev = null; other = c;/, 'a compare stops a wind');
  assert.match(b, /g\.uniform1f\(U\('uSplit'\), other \? splitX : 99\); if \(other\) \{ g\.uniform2f\(U\('uRep2'\), otherRep\[0\], otherRep\[1\]\); g\.uniform3fv\(U\('uAvg2'\), other\.avg\); \}/);
  assert.match(gal, /\.\.\.\(opts\.more\?\.\(\) \|\| \{\}\), realign: \(\) => go\(k, false\)/);
  assert.match(pdp, /find\(m => m\.kind === 'photo' && m\.tile\)\?\.tile \|\| null/, 'each chip wears its own colour\'s tile');
});

test('« Ma coupe » (step 5c): the page\'s length, steps, total and add button, mirrored, with no rule of its own', async () => {
  const cv = src('src/client/cloth-view.ts').replace(/\/\/.*$/gm, '');
  const { TILE_PX_PER_CM } = await import('../src/core/tryon.ts'), { CUT_PX_PER_CM } = await import('../src/client/cloth-view.ts');
  assert.equal(CUT_PX_PER_CM, TILE_PX_PER_CM, 'the drawn piece wears its tile at the roll\'s scale');
  assert.match(cv, /page\.querySelector<HTMLButtonElement>\(`\[data-step="\$\{Number\(d\.cvStep\) > 0 \? 1 : -1\}"\]`\)\?\.click\(\)/, '− and + are the page\'s own');
  assert.match(cv, /pageAdd\?\.click\(\)/, 'the add button is the page\'s own');
  assert.match(cv, /data-cv-add>\$\{pageAdd!\.innerHTML\}/, 'with its own words and total');
  assert.match(cv, /add\.disabled = pageAdd!\.disabled/, 'and its own checks');
  assert.match(cv, /<span data-bb-len>/, 'the length is filled by the page (pdp.ts update)');
  assert.doesNotMatch(cv, /priceMinor|lineTotal|unitPrice|maxCm|\* 100\b.*eur/i, 'no price or length rule here');
  assert.doesNotMatch(cv, /motif|raccord|ruler|règle/i, 'no print-size ruler: the tiles are not measured');
  assert.match(cv, /const cutOn = !!\(o\.width && qty && pageAdd && page\.querySelector\('\[data-step\]'\)\)/, 'only where the page sells by the metre');
});

test('six languages: the tray, compare and cut words', async () => {
  for (const l of LANGS) {
    const d = (await import(`../src/i18n/${l}.ts`)).default as Record<string, string>;
    for (const k of ['cv.compare', 'cv.split', 'cv.keep', 'cv.both', 'cv.cut', 'cv.folded']) assert.ok(d[k], `${l}: ${k}`);
    assert.match(d['cv.keep'], /\{colour\}/); assert.match(d['cv.both'], /\{a\}.*\{b\}/); assert.match(d['cv.folded'], /\{n\}/);
    for (const k of ['cv.compare', 'cv.split', 'cv.keep', 'cv.both', 'cv.cut', 'cv.folded']) assert.doesNotMatch(d[k], /soie|silk|seide|seda|seta|حرير/i);
  }
});

// fix round of 28 Dec 2026 (the independent review of round 1)
test('keyboard and screen reader: the close view has an opener that takes the focus, and Enter on the live roll opens it', () => {
  const gal = src('src/client/gallery.ts');
  assert.match(gal, /h\.className = 'rg-cvopen'; h\.dataset\.rgOpen = '';/, 'a real button, hidden until it has the focus (as a skip link)');
  assert.match(gal, /const hidden = 'position:absolute;inset-block-start:0;inset-inline-start:0;width:1px;height:1px;padding:0;margin:0;border:0;overflow:hidden;clip-path:inset\(50%\);white-space:nowrap';/);
  assert.match(gal, /h\.setAttribute\('aria-haspopup', 'dialog'\); h\.textContent = root\.dataset\.cvTitle \|\| '';/, 'named « Le tissu de près » in the page\'s language');
  assert.match(gal, /h\.style\.cssText = hidden;\r?\n\s*h\.addEventListener\('focus', \(\) => \{ h\.style\.cssText = shown; \}\); h\.addEventListener\('blur', \(\) => \{ h\.style\.cssText = hidden; \}\);/);
  assert.match(gal, /h\.addEventListener\('click', e => \{ e\.stopPropagation\(\); void openCloth\(h\); \}\);/, 'Enter, Space or a click opens the view, the focus comes back to it');
  assert.match(gal, /if \(root\.dataset\.cvTitle && !li\.querySelector\('\.rg-cvopen'\)\) li\.append\(openBtn\(\)\);/, 'only on the live roll');
  assert.match(gal, /boltFor\?\.querySelectorAll\('\.rg-3dhint,\.rg-cvopen'\)\.forEach\(x => x\.remove\(\)\)/, 'and gone with it');
  assert.match(gal, /if \(e\.key === 'Enter' \|\| e\.key === ' '\) \{ e\.preventDefault\(\); if \(live3d\(track\.children\[at\(\)\]\)\) void openCloth\(track\); else void openViewer\(track\); return; \}/, 'Enter on the track opens what the slide shows, as a tap does');
  assert.doesNotMatch(src('src/styles/site.css'), /rg-cvopen/, 'nothing added to the stylesheet (at its weight budget)');
});

test('the 3D tag\'s name begins with the words it shows (WCAG 2.5.3 label in name)', () => {
  const gal = src('src/client/gallery.ts');
  assert.match(gal, /return triedName \? `\$\{triedName\}\$\{colon\}\$\{hint\}\$\{comma\}\$\{opts\.name\}` : `\$\{hint\}\$\{colon\}\$\{opts\.name\}\$\{colourNow \? comma \+ colourNow : ''\}`;/);
  assert.match(gal, /h\.textContent = root\.dataset\.boltHint \|\| ''; h\.setAttribute\('aria-label', turnName\(\)\);/, 'shown: the hint; named: the hint, then the fabric and the colour');
  assert.match(gal, /hint\.textContent = tile && name \? name : root\.dataset\.boltHint \|\| ''; hint\.setAttribute\('aria-label', turnName\(\)\);/, 'a colour tried under the mouse: shown and named first');
  assert.match(gal, /const colon = document\.documentElement\.lang === 'fr' \? ' : ' : ': '/, 'the French spaced colon');
});

test('the colours in the view are one radio group: one Tab stop, the arrows (mirrored in Arabic), Home and End', () => {
  const cv = src('src/client/cloth-view.ts');
  assert.match(cv, /ch\.setAttribute\('aria-checked', String\(on\)\); ch\.tabIndex = on \? 0 : -1;/, 'roving tab index: the checked chip');
  assert.match(cv, /fw = e\.key === 'ArrowDown' \|\| e\.key === \(rtl \? 'ArrowLeft' : 'ArrowRight'\)/, 'mirrored in Arabic');
  assert.match(cv, /const to = e\.key === 'Home' \? 0 : e\.key === 'End' \? all\.length - 1 :/);
  assert.match(cv, /all\[to\]\.focus\(\); all\[to\]\.click\(\);/, 'moving presses it, through the same path as a tap');
  assert.match(cv, /role="radiogroup"/); assert.match(cv, /role="radio" aria-checked="false"/);
});

test('« Photos du coloris » (a picture button) in the view opens the pictures\' viewer, after the view has left its history entry', () => {
  const cv = src('src/client/cloth-view.ts'), gal = src('src/client/gallery.ts');
  assert.match(cv, /class="cv-x" data-cv-photos aria-haspopup="dialog" aria-label="\$\{esc\(o\.photos\.label\)\}" title="\$\{esc\(o\.photos\.label\)\}"><svg/, 'a 44 px picture button beside ×, named in the page\'s language (a word there squeezed the roll on a phone)');
  assert.match(cv, /done\(false\);\r?\n\s*if \(mine\) \{ addEventListener\('popstate', \(\) => open\(\), \{ once: true \}\); history\.back\(\); \} else open\(\);/);
  assert.match(gal, /photos: \{ label: t\('pdp\.photos'\), open: \(\) => void openViewer\(track\) \}/, 'an existing six-language label');
});

test('« Ma coupe » past the colour\'s longest piece: the break is drawn and the page\'s own words and box are mirrored', async () => {
  const cv = src('src/client/cloth-view.ts'), pdp = src('src/client/pdp.ts');
  assert.match(pdp, /longest: \(id: string\) => \(p\.variants\.find\(v => v\.id === id\) as V \| undefined\)\?\.maxCm \?\? 0/, 'live: the stock refresh updates maxCm');
  assert.match(cv, /const longest = o\.longest\?\.\(id\) \?\? 0, broken = longest > 0 && q > longest;/);
  assert.match(cv, /<s data-cv-break style="inset-inline-start:\$\{\(longest \* plan\.scale\)\.toFixed\(1\)\}px"><\/s>/, 'the first piece is the longest roll (core/inventory.ts takes the longest first)');
  assert.match(src('src/core/inventory.ts'), /for \(const r of \[\.\.\.c\]\.sort\(\(a, b\) => free\(b\) - free\(a\)\)\)/, 'which is how the cut is spread');
  assert.match(cv, /noCont && !noCont\.hidden \? noCont\.textContent \|\| '' : ''/, 'the page\'s own « Pas de morceau continu » words');
  assert.match(cv, /if \(splitIn && splitIn\.checked !== \(el as HTMLInputElement\)\.checked\) splitIn\.click\(\);/, 'the mirrored box ticks the page\'s own');
  assert.match(cv, /<span>\$\{esc\(splitBox!\.textContent!\.trim\(\)\)\}<\/span>/, 'with the page\'s own words');
});
