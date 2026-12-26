// 3D try-on (src/client/tryon3d.ts): the procedural mannequin and garments stay light, finite and drawable, the
// shaders respect the WebGL 1 rule that a uniform shared by both stages must keep one precision, the roll photos
// become clean seamless tiles, and only public facts dress the form (src/core/tryon.ts, the 3D Studio, product pages).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { tryOnGeometry, TRYON_SHADERS, TRYON_PHOTO, PHOTO_SHORT_CM } from '../src/client/tryon3d.ts';
import { tryOnVariant, wearable, sheenOf, realBeforeSamples, swatchSrc, TILE_PX_PER_CM } from '../src/core/tryon.ts';
import { fabricOf } from '../src/client/tryon-pdp.ts';
import { studioItems, studioPage, type Ctx } from '../src/views/site.ts';
import { loadCatalog, T } from '../src/data/load.ts';
import { publicCatalog } from '../src/core/catalog.ts';
import { seedDb } from '../src/data/business.ts';
import type { ProductPublic } from '../src/core/types.ts';

test('try-on geometry: under 60k vertices in total, finite, unit normals, valid 16-bit indices', () => {
  const t0 = performance.now(), g = tryOnGeometry(), ms = performance.now() - t0;
  let total = 0;
  for (const [k, meshes] of Object.entries(g)) for (const m of meshes) {
    const n = m.v.length / 9; total += n;
    assert.ok(n > 0 && n < 65536, `${k}: ${n} vertices`);
    for (let i = 0; i < m.v.length; i++) assert.ok(Number.isFinite(m.v[i]), `${k}: value ${i} is not finite`);
    for (let i = 0; i < m.v.length; i += 9) assert.ok(Math.abs(Math.hypot(m.v[i + 3], m.v[i + 4], m.v[i + 5]) - 1) < 1e-3, `${k}: normal ${i / 9} is not unit`);
    for (const x of m.i) assert.ok(x < n, `${k}: index ${x} out of range`);
    assert.equal(m.i.length % 3, 0);
  }
  assert.ok(total < 60000, `${total} vertices`);
  console.log(`try-on geometry: ${total} vertices, built in ${Math.round(ms)} ms`);
});

test('try-on garments stay outside the mannequin and the figure stands on its base', () => {
  const g = tryOnGeometry(), ys = (ms: { v: Float32Array }[]) => ms.flatMap(m => { const a: number[] = []; for (let i = 1; i < m.v.length; i += 9) a.push(m.v[i]); return a; });
  const body = ys(g.body);
  assert.ok(Math.min(...body) >= 0 && Math.max(...body) < 1.85, 'figure between the floor and 1.85 m');
  for (const k of ['dress', 'set', 'shirt'] as const) { const y = ys(g[k]); assert.ok(Math.min(...y) > .3 && Math.max(...y) < 1.56, `${k} from mid-calf to the neck`); }
});

test('try-on shaders: no uniform is declared in both stages (WebGL 1 precision rule)', () => {
  const names = (src: string) => new Set([...src.matchAll(/uniform\s+\w+\s+([^;]+);/g)].flatMap(m => m[1].split(',').map(s => s.trim())));
  const vs = names(TRYON_SHADERS.VS), fs = names(TRYON_SHADERS.FS);
  assert.ok(vs.size >= 3 && fs.size >= 8);
  assert.deepEqual([...vs].filter(n => fs.has(n)), []);
});

test('what the form wears: the real roll photo, the model picture for devices without 3D, else the drawing', () => {
  const photo = { src: '/media/p1.jpg', w: 490, h: 201, kind: 'photo', thumb: { src: '/media/p1-thumb.webp' }, swatch: { src: '/media/p1-swatch.jpg' } };
  const model = { src: '/media/m1.jpg', w: 768, h: 960, kind: 'idea-model', thumb: { src: '/media/m1-thumb.webp' } };
  assert.deepEqual(tryOnVariant({ id: 'v1', hex: '#AA3344', media: [model, photo] }, 'Rouge'), { id: 'v1', name: 'Rouge', hex: '#AA3344', texture: '/media/p1.jpg', model: '/media/m1.jpg', thumb: '/media/p1-swatch.jpg' });
  // a sample without pictures keeps its drawn swatch; a bad colour falls back to a neutral one
  assert.deepEqual(tryOnVariant({ id: 'cot-x', hex: 'red' }, 'Écru'), { id: 'cot-x', name: 'Écru', hex: '#C8B9A6', texture: swatchSrc('cot-x'), thumb: swatchSrc('cot-x') });
  // only same-site or https pictures are used
  assert.equal(tryOnVariant({ id: 'v2', media: [{ src: 'javascript:alert(1)', kind: 'photo' }] }, 'x').texture, swatchSrc('v2'));
  // an AI model alone: shown for lists too, never as the fabric texture
  const m = tryOnVariant({ id: 'v3', media: [model] }, 'x');
  assert.equal(m.texture, swatchSrc('v3')); assert.equal(m.thumb, '/media/m1-thumb.webp');
  assert.equal(sheenOf(3), 1); assert.equal(sheenOf(0), 0); assert.equal(sheenOf('x'), 0);
});

test('a real fabric whose picture is its product picture (a bolt on white) dresses the form in its fabric tile, at the tile’s own size', () => {
  // 3 December 2026: the photo became the bolt picture, and the form had cut its white background into the dress
  const bolt = { src: '/media/b1.webp', w: 1200, h: 1200, kind: 'photo', swatch: { src: '/media/b1-swatch.jpg' }, tile: { src: '/media/b1-tile.jpg', w: 692, h: 690 } };
  const v = tryOnVariant({ id: 'v4', hex: '#8899AA', media: [bolt] }, 'Gris');
  assert.equal(v.texture, '/media/b1-tile.jpg');
  assert.equal(v.tileCm, Math.round(692 / TILE_PX_PER_CM * 10) / 10);
  assert.equal(v.thumb, '/media/b1-swatch.jpg');
  // a tile from another kind of address is never used; the photo then goes through the roll-photo cleanup as before
  const bad = tryOnVariant({ id: 'v5', media: [{ ...bolt, tile: { src: 'javascript:x', w: 600 } }] }, 'x');
  assert.equal(bad.texture, '/media/b1.webp'); assert.equal(bad.tileCm, undefined);
});

test('which fabrics the dress form wears: real fabrics and garment samples, never notions or furnishing fabrics', () => {
  assert.equal(wearable({ material: 'notions', variants: [1] }), false);
  assert.equal(wearable({ material: 'home', uses: ['curtains'], variants: [1] }), false);
  assert.equal(wearable({ material: 'chiffon', uses: ['curtains'], variants: [1] }), false);
  assert.equal(wearable({ material: 'viscose', uses: ['dress', 'skirt'], variants: [1] }), true);
  assert.equal(wearable({ material: 'privmat', uses: [], real: true, variants: [1] }), true);
  assert.equal(wearable({ material: 'cotton', variants: [] }), false);
  // a product page's JSON has no uses: its clothing fabric is shown
  assert.equal(wearable({ material: 'viscose', variants: [1] }), true);
  assert.deepEqual(realBeforeSamples([{ id: 'a', real: false }, { id: 'b', real: true }, { id: 'c', real: false }, { id: 'd', real: true }]).map(x => x.id), ['b', 'd', 'a', 'c']);
});

test('the product page dresses the form from its own product JSON, in the page\'s colour names', () => {
  const t = (k: string) => ({ 'cn.noir': 'Noir', 'cn.ecru': 'Écru' }[k] || k);
  const f = fabricOf({ id: 'p', name: 'Viscose « Jardin »', material: 'viscose', sheen: 1.5, variants: [
    { id: 'v-noir', colour: 'noir', hex: '#222222' },
    { id: 'v-real', colour: 'ecru', cn: 'Framboise', hex: '#EEEEEE', media: [{ src: '/media/x.jpg', kind: 'photo' }, { src: '/media/x-m.jpg', kind: 'idea-model' }] },
  ] }, t);
  assert.equal(f.title, 'Viscose « Jardin »'); assert.equal(f.sheen, .5);
  assert.deepEqual(f.variants.map(v => [v.id, v.name, v.texture, v.model || '']), [['v-noir', 'Noir', '/img/sw/v-noir.svg', ''], ['v-real', 'Framboise', '/media/x.jpg', '/media/x-m.jpg']]);
});

const ctxFor = (products: ProductPublic[]): Ctx => ({ lang: 'fr', t: T.fr, mode: 'demo', base: 'https://example.test', products, now: '2026-12-02', collections: [], productPath: (p, l) => `/${l}/tissu/${p.id}/`, version: 'test' });
test('3D Studio: real fabrics first, then garment samples; public facts only in the page', () => {
  const db = seedDb(loadCatalog()), pub = publicCatalog(db.products, db.rolls, db.settings.lowStockCm, 28);
  // a real fabric (as the bake gives it) placed last in the catalogue still comes first
  const real = { ...pub.find(p => p.id === 'vis-jardin')!, id: 'lsv-000001', real: true as const, uses: [], variants: pub.find(p => p.id === 'vis-jardin')!.variants.map(v => ({ ...v, id: `lsv-000001-${v.id}`, media: [{ src: `/media/${v.id}.jpg`, w: 490, h: 201, kind: 'photo' as const }] })) };
  const c = ctxFor([...pub, real]), items = studioItems(c);
  assert.equal(items[0].id, 'lsv-000001'); assert.equal(items[0].real, true);
  assert.equal(items[0].variants[0].texture, `/media/${pub.find(p => p.id === 'vis-jardin')!.variants[0].id}.jpg`);
  const ids = items.map(x => x.id);
  for (const id of ['fil-essentiel', 'zip-invisible', 'occ-sommeil', 'vel-salon', 'lin-lumiere', 'enduit-orangerie', 'lai-refuge']) assert.ok(!ids.includes(id), `${id} is not a garment fabric`);
  for (const id of ['cot-prairie', 'vis-jardin', 'soie-aube', 'den-indigo']) assert.ok(ids.includes(id), `${id} is listed`);
  const html = studioPage(c), raw = html.match(/<script type="application\/json" id="studio3d-data">([\s\S]*?)<\/script>/)![1];
  const data = JSON.parse(raw) as { items: { id: string; variants: Record<string, unknown>[] }[] };
  assert.equal(data.items.length, items.length);
  assert.ok(!/costMinor|supplier|keywords|notes|purchase/i.test(raw), 'no private field in the studio data');
  for (const v of data.items.flatMap(x => x.variants)) assert.deepEqual(Object.keys(v).filter(k => !['id', 'name', 'hex', 'texture', 'model', 'thumb'].includes(k)), []);
  // the picker: one card per fabric, each a real link to the fabric's own page (works without JavaScript)
  assert.equal((html.match(/class="s3-card"/g) || []).length, items.length);
  assert.match(html, /<h3>Nos tissus<\/h3>[\s\S]*<div class="s3-group" data-sample><h3>Tissus d’exemple<\/h3>/);
  assert.ok(html.includes('href="/fr/tissu/lsv-000001/" data-fabric="lsv-000001" aria-current="true"'));
  // before the 3D runs (and without JavaScript) the stage shows a picture: the drawn dress form, or the first fabric's
  // model picture, marked "Idée couture" (never as an AI image: tests/no-ai-label.test.ts)
  assert.match(html, /<img class="s3-poster" src="\/img\/studio-poster\.svg"/);
  const withModel = { ...real, variants: real.variants.map(v => ({ ...v, media: [...v.media, { src: `/media/${v.id}-model.jpg`, w: 768, h: 960, kind: 'idea-model' as const }] })) };
  const html2 = studioPage(ctxFor([...pub, withModel]));
  assert.match(html2, /<img class="s3-poster" src="\/media\/lsv-000001-[^"]+-model\.jpg"[^>]* data-idea="1"><span class="tryon-idea s3-idea">Idée couture<\/span>/);
});

// ---------- roll photos -> clean seamless tiles ----------
// A synthetic roll photo: light ground, dark compact motifs, and the film's long bright streaks of glare.
function rollPhoto(W: number, H: number) {
  const d = new Uint8ClampedArray(W * H * 4), motif: number[] = [], streak: number[] = [];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const k = (y * W + x) * 4, cx = ((x % 40) - 20), cy = (((y + (Math.floor(x / 40) % 2) * 20) % 40) - 20), dot = cx * cx + cy * cy < 49;
    const glare = (y >= 30 && y < 38) || (y >= 92 && y < 97 && x > 60);
    let r = 214, g = 210, b = 204;
    if (dot) { r = 170; g = 30; b = 40; motif.push(y * W + x); }
    if (glare) { r = r + (255 - r) * .8; g = g + (255 - g) * .8; b = b + (255 - b) * .8; if (!dot) streak.push(y * W + x); }
    d[k] = r; d[k + 1] = g; d[k + 2] = b; d[k + 3] = 255;
  }
  return { d, motif, streak };
}
const lum = (d: Uint8ClampedArray, i: number) => (d[i * 4] * 77 + d[i * 4 + 1] * 150 + d[i * 4 + 2] * 29) / 256;
test('roll photos: the film\'s glare is lifted, the printed motifs stay', () => {
  const W = 400, H = 160, { d, motif, streak } = rollPhoto(W, H), before = streak.reduce((s, i) => s + lum(d, i), 0) / streak.length;
  TRYON_PHOTO.flatField(d, W, H); TRYON_PHOTO.deglare(d, W, H);
  const after = streak.reduce((s, i) => s + lum(d, i), 0) / streak.length, ground = 210;
  assert.ok(before > 240 && Math.abs(after - ground) < 14, `glare ${Math.round(before)} -> ${Math.round(after)}, ground about ${ground}`);
  const red = motif.filter(i => d[i * 4] > d[i * 4 + 1] + 80).length / motif.length;
  assert.ok(red > .9, `${Math.round(red * 100)} % of the motif pixels stay red`);
});
test('roll photos: a quilted tile about 26 cm square, seamless, made only of the photo\'s own pixels (portrait crops too)', () => {
  for (const [W, H] of [[400, 160], [120, 420]]) {
    // scattered motifs (no strict repeat) on a softly shaded ground: wrapping the photo as it is would leave a seam
    const make = () => {
      const d = new Uint8ClampedArray(W * H * 4), dots: number[][] = []; let r = 7;
      const rnd = () => (r = (r * 1103515245 + 12345) % 2147483648) / 2147483648;
      for (let i = 0; i < W * H / 900; i++) dots.push([rnd() * W, rnd() * H, 5 + rnd() * 5, rnd()]);
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        const k = (y * W + x) * 4, g = 200 + 12 * Math.sin(x / 23 + y / 41), hit = dots.find(([cx, cy, rr]) => (x - cx) ** 2 + (y - cy) ** 2 < rr * rr);
        const [cr, cg, cb] = hit ? (hit[3] < .5 ? [170, 40, 50] : [40, 90, 60]) : [g, g * .97, g * .92];
        d[k] = cr; d[k + 1] = cg; d[k + 2] = cb; d[k + 3] = 255;
      }
      return d;
    };
    const r = TRYON_PHOTO.photoPixels(make(), W, H), t = r.t, w = r.w, h = r.h, s = Math.min(W, H);
    // a roll's face shows about 11 cm: the tile is more than two faces wide, so motifs do not line up every few cm
    assert.ok(w === h && w >= s * 2 && w <= s * 3, `${w}x${h} from ${W}x${H}`);
    const perCm = s / PHOTO_SHORT_CM;
    assert.ok(Math.abs(r.m[0] * 100 - w / perCm) < .01 && Math.abs(r.m[1] * 100 - h / perCm) < .01 && r.m[0] > .2 && r.m[0] < .32, `${r.m[0]} m`);
    const g = (x: number, y: number) => t[(y * w + x) * 4];
    let edgeX = 0, inX = 0, edgeY = 0, inY = 0;
    for (let y = 0; y < h; y++) { edgeX += Math.abs(g(w - 1, y) - g(0, y)); for (let x = 0; x < w - 1; x++) inX += Math.abs(g(x + 1, y) - g(x, y)) / (w - 1); }
    for (let x = 0; x < w; x++) { edgeY += Math.abs(g(x, h - 1) - g(x, 0)); for (let y = 0; y < h - 1; y++) inY += Math.abs(g(x, y + 1) - g(x, y)) / (h - 1); }
    assert.ok(edgeX <= inX * 1.6 + h, `left/right edges: ${Math.round(edgeX)} vs ${Math.round(inX)} between neighbours inside`);
    assert.ok(edgeY <= inY * 1.6 + w, `top/bottom edges: ${Math.round(edgeY)} vs ${Math.round(inY)} between neighbours inside`);
    // nothing invented: every pixel of the tile is a pixel of the (cleaned) photo
    const clean = make(); TRYON_PHOTO.prep(clean, W, H);
    const seen = new Set<number>(); for (let i = 0; i < W * H; i++) seen.add(clean[i * 4] << 16 | clean[i * 4 + 1] << 8 | clean[i * 4 + 2]);
    let foreign = 0; for (let i = 0; i < w * h; i++) if (!seen.has(t[i * 4] << 16 | t[i * 4 + 1] << 8 | t[i * 4 + 2])) foreign++;
    assert.equal(foreign, 0);
    // the same photo always gives the same tile
    assert.deepEqual(TRYON_PHOTO.photoPixels(make(), W, H).t, t);
  }
});
test('roll photos: a print with a strict repeat (stripes) is cut at its own repeat, its lines unbroken', () => {
  // diagonal stripes, 24 px apart: quilting would break them at its seams
  const W = 600, H = 200, P = 24, d = new Uint8ClampedArray(W * H * 4);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const k = (y * W + x) * 4, red = (x + y) % P < P / 2; d[k] = red ? 200 : 240; d[k + 1] = red ? 40 : 232; d[k + 2] = red ? 50 : 220; d[k + 3] = 255; }
  const L = new Float32Array(W * H); for (let i = 0; i < W * H; i++) L[i] = d[i * 4 + 1];
  assert.ok(TRYON_PHOTO.periodicity(L, W, H) > .8, 'stripes repeat strictly');
  const r = TRYON_PHOTO.photoPixels(d.slice(), W, H), t = r.t, w = r.w, h = r.h;
  assert.ok(w % P === 0 && h % P === 0, `the tile (${w}x${h}) is a whole number of repeats`);
  // along a stripe every pixel matches its neighbour, across the tile's own edges too
  let breaks = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const a = (y * w + x) * 4, b = (((y + h - 1) % h) * w + (x + 1) % w) * 4; if (Math.abs(t[a + 1] - t[b + 1]) > 60) breaks++; }
  assert.ok(breaks / (w * h) < .005, `${(100 * breaks / (w * h)).toFixed(2)} % broken`);
  // the red stays red and the cream stays light (the light is evened out, not darkened)
  let red = 0, light = 0; for (let i = 0; i < w * h; i++) { if (t[i * 4] > 150 && t[i * 4 + 1] < 90) red++; if (t[i * 4 + 1] > 200) light++; }
  assert.ok(red / (w * h) > .4 && light / (w * h) > .4, `${Math.round(100 * red / (w * h))} % red, ${Math.round(100 * light / (w * h))} % light`);
});
test('roll photos: a long fold in the film along the roll is left out of the tile, the motifs are kept', () => {
  // light ground, compact red motifs, and a dark blue fold line running the whole length of the roll
  const W = 400, H = 160, d = new Uint8ClampedArray(W * H * 4);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const k = (y * W + x) * 4, cx = (x % 50) - 25, cy = ((y + (Math.floor(x / 50) % 2) * 25) % 50) - 25, dot = cx * cx + cy * cy < 64, fold = y >= 104 && y < 107;
    const [r, g, b] = fold ? [30, 40, 130] : dot ? [180, 30, 40] : [214, 210, 204];
    d[k] = r; d[k + 1] = g; d[k + 2] = b; d[k + 3] = 255;
  }
  const isFold = (a: Uint8ClampedArray, i: number) => a[i * 4 + 2] > a[i * 4] + 50 && a[i * 4 + 2] > a[i * 4 + 1] + 40;
  const isDot = (a: Uint8ClampedArray, i: number) => a[i * 4] > a[i * 4 + 1] + 80;
  const clean = d.slice(); TRYON_PHOTO.prep(clean, W, H);
  let f0 = 0, m0 = 0; for (let i = 0; i < W * H; i++) { if (isFold(clean, i)) f0++; if (isDot(clean, i)) m0++; }
  const r = TRYON_PHOTO.photoPixels(d, W, H), n = r.w * r.h;
  let f1 = 0, m1 = 0; for (let i = 0; i < n; i++) { if (isFold(r.t, i)) f1++; if (isDot(r.t, i)) m1++; }
  assert.ok(f0 / (W * H) > .015, 'the photo has its fold');
  assert.ok(f1 / n < f0 / (W * H) * .25, `fold ${(100 * f0 / (W * H)).toFixed(2)} % of the photo, ${(100 * f1 / n).toFixed(2)} % of the tile`);
  assert.ok(m1 / n > m0 / (W * H) * .7, `motifs ${(100 * m0 / (W * H)).toFixed(1)} % of the photo, ${(100 * m1 / n).toFixed(1)} % of the tile`);
});

// release 10 Dec 2026: the 3D Studio lights each family as its cloth (satin, velours, popeline); a phone's budget holds
test('the 3D cloth follows the family: satin shines along the threads, velours has a soft pile, popeline is matte', async () => {
  const { clothOf, clothSheen, CLOTH_CODE } = await import('../src/core/tryon.ts');
  assert.equal(clothOf('satin'), 'satin'); assert.equal(clothOf('velours'), 'velvet'); assert.equal(clothOf('popeline'), 'matte');
  assert.equal(clothOf('peach'), 'plain'); assert.equal(clothOf(undefined), 'plain');
  assert.ok(clothSheen('satin', .1) >= .6); assert.equal(clothSheen('matte', .8), .05); assert.equal(clothSheen('plain', .3), .3);
  const fs = TRYON_SHADERS.FS;
  assert.match(fs, /uniform float [^;]*\buKind\b/, 'the cloth kind is a fragment uniform');
  assert.ok(!/\buKind\b/.test(TRYON_SHADERS.VS));
  // one branch per pixel, one per kind, numbered as core/tryon.ts numbers them
  const g = (x: number) => String(x).replace(/^0\./, '.');
  for (const k of ['satin', 'velvet'] as const) assert.ok(fs.includes(`uKind>${g(CLOTH_CODE[k] - .5)}&&uKind<${g(CLOTH_CODE[k] + .5)}`), k);
  assert.ok(fs.includes(`uKind>${g(CLOTH_CODE.matte - .5)}`));
  // satin: an anisotropic term along the warp (Kajiya-Kay: sin(T,H)^400 = (1 - (T·H)²)^200, written exp(-200 (T·H)²) so a
  // phone's precision keeps it smooth); velours: a darker core face-on
  assert.match(fs, /dot\(T,H\)/); assert.match(fs, /float an=exp\(-200\.\*th\*th\);/); assert.match(fs, /mix\(\.58,1\.05,edge\)/);
  // phones: the branch a pixel runs adds at most four pow() calls to the plain cloth, and no texture read
  const branch = (re: RegExp) => (re.exec(fs)?.[0] || '');
  for (const re of [/if\(uKind>\.5&&uKind<1\.5\)\{[^}]*\}/, /else if\(uKind>1\.5&&uKind<2\.5\)\{[^}]*\}/, /else if\(uKind>2\.5\)\{[^}]*\}/]) {
    const b = branch(re); assert.ok(b, String(re));
    assert.ok((b.match(/pow\(/g) || []).length <= 4, b); assert.ok(!/texture2D/.test(b));
  }
  // a reference model of the light: velours darker than plain face-on and brighter at the edge; satin's peak along the threads
  const velvetGain = (nv: number) => .58 + (1.05 - .58) * Math.pow(1 - nv, 1.6);
  assert.ok(velvetGain(1) < .6 && velvetGain(.05) > 1);
  const satin = (th: number) => Math.exp(-200 * th * th);
  assert.ok(satin(0) === 1 && satin(.15) < .02, 'a narrow highlight across the threads, long along them');
  for (const th of [.05, .1, .15]) assert.ok(Math.abs(satin(th) - Math.pow(1 - th * th, 200)) < .01, 'the same lobe as Kajiya-Kay sin^400');
  // fixer round 3 (11 Dec 2026): the satin's own tone. Round 2 capped every channel under 1 before the shop's tone map, so a
  // white satin could not be white (measured 236 of 255) and its tinted highlight faded a print (82 % fewer strong reds on
  // Fraises). Now the satin's light (neutral key) goes through the shop's curve x/(1+.12x), then a soft shoulder by hue: the
  // brightest channel bends towards .97 and the others keep their ratio, so nothing clips: a white satin reaches near-white,
  // a pale satin keeps its colour (no wash-out to white), a print keeps its hue. The sheen is added in the room left (a screen
  // blend), tinted by a saturated cloth; the result is handed back through the inverse curve, so the shop's tone map gives it
  // exactly (x / (1 - .12x)).
  assert.match(fs, /vec3 y=alb\*\(vec3\(1\.75\*dk\)\+vec3\(\.78,\.85,1\.\)\*\.5\*df\+amb\*\.4\)\*ao\*1\.12\+alb\*rim\*\.4;y=y\/\(1\.\+y\*\.12\);/);
  assert.match(fs, /float m=max\(y\.r,max\(y\.g,y\.b\)\);y\*=m>\.82\?\(\.82\+\.15\*\(1\.-exp\(\(\.82-m\)\/\.15\)\)\)\/m:1\.;/);
  assert.match(fs, /float mx=max\(alb\.r,max\(alb\.g,alb\.b\)\),sat=\(mx-min\(alb\.r,min\(alb\.g,alb\.b\)\)\)\/max\(mx,\.05\);vec3 hc=mix\(vec3\(1\.\),alb\/max\(mx,\.05\),sat\*\.4\);/);
  assert.match(fs, /y\+=hc\*\(\(an\*\(\.35\+\.5\*uSheen\)\+pow\(nh,90\.\)\*\.35\)\*ao\+sh\*\.5\)\*\(1\.-y\);col=y\/\(1\.-\.12\*y\);\}/);
  // the same light in numbers (a pixel facing the key light, unshadowed, as the shader computes it)
  const lin = (c: number) => Math.pow(c / 255, 2.2), out = (y: number) => Math.round(Math.pow(y, 1 / 2.2) * 255);
  const satinPx = (srgb: number[], o: { dk?: number; df?: number; an?: number; nh?: number; sh?: number; sheen?: number } = {}) => {
    const { dk = 1, df = .5, an = 0, nh = 0, sh = 0, sheen = .6 } = o, amb = [.85, .87, .93], fill = [.78, .85, 1], alb = srgb.map(lin);
    let y = alb.map((a, i) => a * (1.75 * dk + fill[i] * .5 * df + amb[i] * .4) * 1.12).map(x => x / (1 + x * .12));
    const m = Math.max(...y); if (m > .82) y = y.map(x => x * (.82 + .15 * (1 - Math.exp((.82 - m) / .15))) / m);
    const mx = Math.max(...alb), sat = (mx - Math.min(...alb)) / Math.max(mx, .05), hc = alb.map(a => 1 + (a / Math.max(mx, .05) - 1) * sat * .4);
    const hi = an * (.35 + .5 * sheen) + Math.pow(nh, 90) * .35 + sh * .5;
    y = y.map((x, i) => x + hc[i] * hi * (1 - x));
    const col = y.map(x => x / (1 - .12 * x));
    return col.map(c => out(c / (1 + c * .12)));
  };
  const white = satinPx([255, 255, 255]), ivory = satinPx([250, 247, 240]), pale = satinPx([190, 210, 235]), red = satinPx([196, 32, 40]);
  assert.ok(Math.min(...white) >= 246, `a white satin is white where the light falls: ${white}`);
  assert.ok(ivory[2] < white[2] - 3 && Math.min(...ivory) >= 238, `ivory stays ivory, not white: ${ivory}`);
  assert.ok(Math.min(...pale) < 225 && pale[2] - pale[0] >= 25, `a pale blue satin keeps its colour at full light: ${pale}`);
  assert.ok(red[0] - red[1] > 150, `a red stays red at full light: ${red}`);
  // the sheen: a mid colour shows a clear band along the threads; a red shows it too, and half-way into the narrow band a red
  // print is still strongly red (round 2 washed the whole skirt pink: measured in Chrome, docs/AI_HANDOVER.md)
  const grey = satinPx([128, 128, 128]), greyBand = satinPx([128, 128, 128], { an: 1 }), redBand = satinPx([196, 32, 40], { an: 1 }), redHalf = satinPx([196, 32, 40], { an: satin(.06) });
  assert.ok(greyBand[0] - grey[0] > 40, `a satin band on mid grey: ${grey} -> ${greyBand}`);
  assert.ok(redBand[1] - red[1] > 60, `the band shows on a red satin: ${red} -> ${redBand}`);
  assert.ok(redHalf[0] - redHalf[1] > 120, `half-way into the band a red print stays red: ${redHalf}`);
  assert.ok(satinPx([255, 255, 255], { an: 1 })[0] >= white[0], 'the band never darkens');
  // no channel ever clips: every light level and colour stays in range and in order
  let prev = -1;
  for (let dk = 0; dk <= 2.5; dk += .05) { const v = satinPx([190, 210, 235], { dk }); assert.ok(v.every(c => c <= 255) && v[2] >= prev, `monotonic at ${dk}`); prev = v[2]; }
  // black satin still shines (its highlight is white, not black)
  assert.ok(satinPx([0, 0, 0], { an: 1 })[0] > 150, 'a black satin keeps a visible sheen');
});
