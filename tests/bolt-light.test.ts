// The 3D bolt's colour truth (round 1 of 27 Dec 2026, step 3a): a matte cloth lying flat shows its tile's own colour, a
// large repeat stays sharp, and a tile is brought to the size the screen can show.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { boltDiffuse, BOLT_EXP, clothSize, CLOTH_BYTES, WIND_MS } from '../src/client/bolt3d.ts';

const b = readFileSync('src/client/bolt3d.ts', 'utf8');
const FS = b.slice(b.indexOf('const FS = `'), b.indexOf('`;', b.indexOf('const FS = `'))), VS = b.slice(b.indexOf('const VS = `'), b.indexOf('const FS = `'));

test('a flat, unshadowed matte cloth is its tile\'s colour: light x exposure = 1.00 (it was 1.37)', () => {
  const up = boltDiffuse([0, 0, 1]);
  assert.ok(Math.abs(up * BOLT_EXP - 1) <= .02, `${up} x ${BOLT_EXP}`);
  assert.ok(up > 1.3 && up < 1.45, 'the light itself is the one the bolt had');
  // no face is brighter than the flat top by more than a few per cent, and a face turned away still gets light
  let most = 0, least = 9;
  for (let a = 0; a < 360; a += 5) for (let e = -85; e <= 90; e += 5) { const c = Math.cos(e * Math.PI / 180), n = [c * Math.cos(a * Math.PI / 180), c * Math.sin(a * Math.PI / 180), Math.sin(e * Math.PI / 180)], d = boltDiffuse(n) * BOLT_EXP; most = Math.max(most, d); least = Math.min(least, d); }
  assert.ok(most <= 1.12, `brightest face ${most.toFixed(3)}`); assert.ok(least >= .1, `darkest face ${least.toFixed(3)}`);
  // the soft shoulder: white stays within 2 %, and nothing clips hard
  const shoulder = (c: number) => Math.min(c, .96) + .04 * (1 - Math.exp(-Math.max(c - .96, 0) * 25));
  assert.ok(Math.abs(shoulder(1) - 1) <= .02); assert.ok(shoulder(.5) === .5); assert.ok(shoulder(3) <= 1);
  assert.match(FS, /vec3 e=max\(col-\.96,0\.\); col=min\(col,\.96\)\+\.04\*\(1\.-exp\(-e\*25\.\)\);/);
});

test('the shader is written from the same numbers as its twin, under one exposure', () => {
  assert.match(b, /const KEY = \[-\.35, -\.45, \.82\], FILL = \[\.7, \.2, \.5\], AMB = \.34, AMB_UP = \.16, WRAP = \.35, KEY_K = \.86, FILL_K = \.22;/);
  assert.match(FS, /vec3 L0=normalize\(vec3\(\$\{KEY\.map\(f\)\}\)\), L2=normalize\(vec3\(\$\{FILL\.map\(f\)\}\)\);/);
  assert.match(FS, /wrap=max\(\(nl\+\$\{f\(WRAP\)\}\)\/\$\{f\(1 \+ WRAP\)\},0\.\)\*uExp, fill=max\(dot\(n,L2\),0\.\)\*\$\{f\(FILL_K\)\}\*uExp;/);
  assert.match(FS, /float amb=\(\$\{f\(AMB\)\}\+\$\{f\(AMB_UP\)\}\*n\.z\)\*uExp;/);
  assert.match(b, /g\.uniform1f\(U\('uExp'\), BOLT_EXP\);/);
  assert.match(FS, /vec3 lin\(vec3 c\)\{return c\*c;\} vec3 srgb\(vec3 c\)\{return sqrt\(max\(c,0\.\)\);\}/, 'the same pair in and out of linear light');
  assert.equal(b.match(/createProgram\(/g)?.length, 1, 'one program'); assert.doesNotMatch(b, /^import /m);
  // nothing about the cloth but its picture and its look: no weight, drape, stretch, composition or opacity is read
  assert.doesNotMatch(b.replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, ''), /gsm|weightG|drape|stretch|composition|opacity/i);
});

test('sharp large prints: full precision where the phone has it, and the repeat worked out per vertex', () => {
  assert.match(FS, /#ifdef GL_FRAGMENT_PRECISION_HIGH\r?\nprecision highp float;\r?\n#else\r?\nprecision mediump float;\r?\n#endif/);
  assert.match(VS, /uniform vec2 uRep, uRep2;/); assert.doesNotMatch(FS, /uRep/);
  assert.match(VS, /vUV=aK>\.5&&aK<1\.5\? vec2\(aUV\.x\*uRep\.x, aUV\.y\) : aUV\*uRep;/, 'the ends keep their distance to the core in cm');
  assert.match(FS, /vec3 tx=texture2D\(uTex,vUV\)\.rgb;/);
});

test('wind-on: a new colour winds over the one worn before in 350 ms; the old cloth is read only during the wind', () => {
  assert.equal(WIND_MS, 350);
  assert.equal(FS.match(/texture2D\(uTex2/g)?.length, 2, 'once for the wrap and the length, once for the ends; both inside the wind');
  assert.match(FS, /if\(two\) tx=mix\(tx,texture2D\(uTex2,vUV2\)\.rgb,old\)/, 'the second sampler is read inside the wind (or the compare) only');
  assert.match(FS, /bool two=uMix<1\.\|\|uSplit<50\.;/);
  assert.match(FS, /float old=uMix<1\.\? smoothstep\(uMix\*1\.12-\.12,uMix\*1\.12,vS\) : uSplit<50\.\? smoothstep\(uSplit-\.2,uSplit\+\.2,vL\.x\) : 0\.;/);
  // the edge sweeps the whole cloth: all old at 0, all new at 1
  const sm = (a: number, b2: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b2 - a))); return t * t * (3 - 2 * t); }, old = (mix: number, s: number) => mix < 1 ? sm(mix * 1.12 - .12, mix * 1.12, s) : 0;
  for (const s of [0, .2, .45, .8, 1]) { assert.equal(old(0, s), 1, `nothing wound yet at ${s}`); assert.equal(old(1, s), 0, `all wound at ${s}`); assert.ok(old(.999, s) < .01); }
  assert.ok(old(.5, .1) === 0 && old(.5, .9) === 1, 'halfway: new at the back of the roll, old at the end of the length');
  assert.match(VS, /vS=aK>1\.5\? \.45\+\.55\*vD : clamp\(\(10\.-aP\.y\)\/20\.,0\.,1\.\)\*\.45;/, 'round the roll, then down the length');
  assert.match(b, /if \(ready && now && now !== c && !reduce && !resting && !other\) \{ prev = now; prevRep = rep; prevAvg = avg; windT0 = performance\.now\(\); g\.activeTexture\(g\.TEXTURE1\); g\.bindTexture\(g\.TEXTURE_2D, prev\.tex\); g\.activeTexture\(g\.TEXTURE0\); \} else prev = null;/, 'never for reduced motion, a resting bolt or the first cloth; unit 1 is the old cloth');
  assert.match(b, /if \(prev\) \{ const wound = Math\.min\(1, \(performance\.now\(\) - windT0\) \/ WIND_MS\);\s*\n\s*if \(wound < 1\) \{[^\n]*\} else prev = null;\s*\n\s*g\.uniform1f\(U\('uMix'\), wound\); \}/);
  assert.match(b, /g\.uniform1f\(U\('uExp'\), BOLT_EXP\); if \(!prev\) g\.uniform1f\(U\('uMix'\), 1\);\s*\n\s*g\.uniform1f\(U\('uSplit'\), other \? splitX : 99\);/, 'the wind is off again once it has run (sent with the rest), and so is the compare when there is none');
  assert.match(b, /&& c !== prev && c !== other\) \{ g\.deleteTexture/, 'the cloth being covered is not dropped from the graphics card mid-wind');
  assert.match(b, /const quick = reduce \|\| !!drag \|\| vel !== 0 \|\| !!prev \|\|/, 'every frame is drawn while it winds');
});

test('a tile is brought to what the screen shows of it: 256 to 1024 per axis, a phone at most 512', () => {
  assert.deepEqual(clothSize(200, 200, 786, 512), [256, 256], 'a 10 cm repeat on a phone');
  assert.deepEqual(clothSize(600, 600, 786, 512), [512, 512], 'a 30 cm repeat on a phone: as before');
  assert.deepEqual(clothSize(1280, 1280, 786, 512), [512, 512], 'a phone never uploads 1024');
  assert.deepEqual(clothSize(1280, 640, 1120, 1024), [1024, 512], 'a 64 x 32 cm print on a desktop: each axis its own size');
  for (const [w, h, px] of [[1, 1, 300], [99999, 99999, 4000], [640, 512, 0]]) for (const s of clothSize(w, h, px)) assert.ok(s >= 256 && s <= 1024 && Number.isInteger(Math.log2(s)), `${w}x${h} on ${px}: ${s}`);
  assert.match(b, /matchMedia\('\(hover: hover\) and \(pointer: fine\)'\)\.matches \? 1024 : 512/);
  assert.equal(CLOTH_BYTES, 24 * 1024 * 1024);
  assert.match(b, /const c = put\(pic, a, SW \* SH \* 4 \* 4 \/ 3\); cloths\.set\(src, c\); trim\(src\); return c;/, 'each cloth is weighed with its mipmaps, and the oldest leave past 24 MB');
  assert.match(b, /const \[SW, SH\] = sizes\.get\(src\) \|\| \[512, 512\];/, 'a tile warmed without its size keeps 512');
});

test('the studio look (step 3c): ends of this very cloth, a still loose end, a contact shadow, satin across the threads', async () => {
  const { section, ringAt, LAYER_CM, SATIN_K } = await import('../src/client/bolt3d.ts');
  // no drawn rings, no brown core, no blob highlight
  assert.doesNotMatch(FS, /sin\(d\*26\.\)|vec3\(\.56,\.47,\.36\)|pow\(nh,18\.\)/);
  // the ends read the tile itself, a layer every LAYER_CM (16 from the core to the wrap), softened to its colours
  assert.equal(LAYER_CM * 16, 4.5);
  assert.match(FS, /float ly=vUV\.y\/\$\{f\(LAYER_CM\)\}, lay=floor\(ly\), gp=fract\(ly\);/);
  assert.match(FS, /vec3 ex=texture2D\(uTex,eu,2\.5\)\.rgb; if\(two\) ex=mix\(ex,texture2D\(uTex2,eu,2\.5\)\.rgb,old\);/, 'the other cloth on the ends only during a wind or a compare');
  assert.match(VS, /vUV=aK>\.5&&aK<1\.5\? vec2\(aUV\.x\*uRep\.x, aUV\.y\) : aUV\*uRep;/);
  // the outer ring of an end is the wrap itself, and the core is the flat segment between the two round centres
  const P = 4 * 5.5 + 2 * Math.PI * 4.5;
  for (let i = 0; i <= 72; i++) { const s = i / 72 * P, [y, z] = section(s), [y2, z2] = ringAt(s, 4.5); assert.ok(Math.abs(y - y2) < 1e-9 && Math.abs(z - z2) < 1e-9, `s=${s}`); }
  for (const s of [0, 3, 11, 15, 21.9]) { const [y, z] = ringAt(s, 0); assert.ok(Math.abs(z - 4.5) < 1e-9 && Math.abs(y) <= 5.5 + 1e-9); }
  // the loose end lies still: no clock in its folds (how this cloth falls is not known)
  const flap = VS.slice(VS.indexOf('if(aK>1.5&&aK<2.5){'), VS.indexOf('float c=cos(uYaw)'));
  assert.doesNotMatch(flap, /uT|uMove/);
  assert.doesNotMatch(VS + FS, /uT\b[^a-z]*\*/, 'nothing in the picture moves with time on its own');
  // a dark contact line where the roll meets the table, under the wide soft shadow
  assert.match(FS, /float a=min\(\.62,\.34\*\(1\.-smoothstep\(-3\.,9\.,d\)\)\+\.3\*\(1\.-smoothstep\(-\.2,1\.,d2\)\)\);/);
  // satin: a band across the threads, never on the ends; matte: no highlight
  assert.equal(SATIN_K, 26);
  assert.match(FS, /float th=dot\(normalize\(vT\+vec3\(1e-4\)\),h\), band=exp\(-\$\{f\(SATIN_K\)\}\*th\*th\)\*max\(nl\+\.25,0\.\)\*\(vK>\.5&&vK<1\.5\? 0\. : 1\.\);/);
  assert.match(FS, /if\(uLook<\.5\)\{ col\+=base\*rim\*\.06; \}/);
  // nothing reads a fact the shop has not confirmed
  assert.doesNotMatch(b.replace(/\/\/.*$/gm, ''), /gsm|weight|drape|stretch|composition|opacity/i);
});
