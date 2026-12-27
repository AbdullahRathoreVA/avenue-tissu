// The admin's own studio (core/studio-pictures.ts): the browser must make the PC studio's pictures, not pictures like
// them. Each building block and the two picture makers are checked against numbers the reference itself gave
// (linore-private-media/studio/tools/golden_admin.py: compose_bolt.py, garment.py, Pillow, OpenCV) on small synthetic
// scenes, built here from the same formulas. The packs are built here too, as export_packs.py writes them; nothing here is
// a real base or a real tile. The parity on real tiles and real bases is studio/tools/parity_admin.py (private).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gaussBlur, sharpnessOf, LIMITS, toLin,
  buildPack, cubicResize, de2000, dress, fit, gate, groundOf, lab, parsePack, resize, roll, s2l, studioId, studioPlan, swatchBox, tileFromCrop, isAdminStudioId,
  type Lin, type Rgb8, type PlaneType,
} from '../src/core/studio-pictures.ts';

const G = JSON.parse(readFileSync('tests/fixtures/studio-golden.json', 'utf8'));
const f32 = Math.fround;
const near = (a: ArrayLike<number>, b: ArrayLike<number>, tol: number, what: string) => {
  assert.equal(a.length, b.length, `${what}: length`);
  let worst = 0, at = -1;
  for (let i = 0; i < a.length; i++) { const d = Math.abs(a[i] - b[i]); if (d > worst) { worst = d; at = i; } }
  assert.ok(worst <= tol, `${what}: off by ${worst} at ${at} (${a[at]} against ${b[at]})`);
};
const rgb = (w: number, h: number, f: (x: number, y: number, c: number) => number): Rgb8 => {
  const data = new Uint8Array(w * h * 3);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) for (let c = 0; c < 3; c++) data[(y * w + x) * 3 + c] = f(x, y, c);
  return { w, h, data };
};
const TILE8 = rgb(6, 5, (x, y, c) => (x * 41 + y * 67 + c * 29 + 17) % 256);
const tileLin = (): Lin => ({ w: 6, h: 5, data: Float32Array.from(TILE8.data, v => s2l(v / 255)) });

test('building blocks: Pillow LANCZOS (down, up, from a box), OpenCV cubic resize, CIELAB and CIEDE2000, the print’s ground', () => {
  const img = rgb(13, 9, (x, y, c) => (x * 37 + y * 91 + c * 53 + x * y * 7) % 256);
  assert.deepEqual(Array.from(resize(img, 5, 4).data), G.lanczos_5x4);
  assert.deepEqual(Array.from(resize(img, 17, 11).data), G.lanczos_up_17x11);
  assert.deepEqual(Array.from(resize(img, 3, 3, [2, 1, 11, 8]).data), G.lanczos_box);
  const a = new Float32Array(30);
  for (let y = 0; y < 5; y++) for (let x = 0; x < 6; x++) a[y * 6 + x] = f32(0.1 * x + 0.05 * y * y - 0.02 * x * y);
  near(cubicResize(a, 6, 5, 8, 7), G.cubic_8x7, 2e-6, 'cubic');
  near(lab([0.2, 0.4, 0.1]), G.lab, 1e-9, 'lab');
  near([de2000(lab([0.2, 0.4, 0.1]), lab([0.21, 0.38, 0.12])), de2000(lab([0.5, 0.5, 0.5]), lab([0.52, 0.49, 0.47]))], G.de2000, 1e-9, 'de2000');
  const raw: Lin = { w: 6, h: 5, data: Float32Array.from(TILE8.data, v => f32(v / 255)) };
  near(groundOf(raw), G.ground, 1e-6, 'ground');
  assert.deepEqual([fit(img, 6).w, fit(img, 6).h, fit(img, 100).w], [6, 4, 13]);
});

test('the swatch: OpenCV’s distance transform (DIST_L2, mask 5) picks the same largest square', () => {
  const m = new Uint8Array(14 * 14);
  for (let y = 3; y < 11; y++) for (let x = 2; x < 12; x++) m[y * 14 + x] = 1;
  m[6 * 14 + 6] = 0;
  const cx = G.dist_argmax % 14, cy = Math.floor(G.dist_argmax / 14), half = Math.max(Math.trunc(G.dist_max / 1.4143) - 1, 8);
  assert.deepEqual(swatchBox(m, 14), [cx - half, cy - half, cx + half, cy + half]);
});

test('packs: what export_packs.py writes is read back exactly (predicted rows, every plane type)', () => {
  const planes = (['u8', 'u16', 'i16', 'i32', 'f32'] as PlaneType[]).map((type, k) => ({ name: 'p' + k, type, w: 5, h: 3, c: 2, pred: (type === 'f32' ? 0 : k % 2 ? 2 : 1) as 0 | 1 | 2,
    data: Array.from({ length: 30 }, (_, i) => type === 'f32' ? i / 7 : type === 'i16' ? (i * 313) % 4000 - 2000 : type === 'i32' ? (i * 7919) % 5000 - 2500 : type === 'u16' ? (i * 977) % 65536 : (i * 37) % 256) }));
  const p = parsePack(buildPack({ kind: 'test', n: 1 }, planes));
  assert.deepEqual(p.meta, { kind: 'test', n: 1 });
  for (const q of planes) near(Array.from(p.planes.get(q.name)!.data), q.type === 'f32' ? q.data.map(f32) : q.data, 0, q.name);
  assert.throws(() => parsePack(new Uint8Array([1, 2, 3, 4, 0, 0, 0, 0])), /not a studio pack/);
});

// ---- the rolled bolt: the synthetic scene of golden_admin.py, packed as export_packs.py packs a real one ----
/** compose_bolt.py fill(): carry valid values into the band next to them (normalised 3 x 3 average, edges reflected). */
function fill(val: Float64Array, ok: Uint8Array, n: number, rounds: number) {
  const v = val.map((x, i) => ok[i] ? x : 0), w = Float64Array.from(ok);
  const r = (i: number) => i < 0 ? -i : i >= n ? 2 * n - 2 - i : i;
  for (let k = 0; k < rounds; k++) {
    const nv = v.slice(), nw = w.slice();
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const i = y * n + x;
      if (w[i] >= 0.5) continue;
      let vs = 0, ws = 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const j = r(y + dy) * n + r(x + dx); vs += v[j]; ws += w[j]; }
      if (ws / 9 > 1e-6) { nv[i] = vs / ws; nw[i] = 1; }
    }
    v.set(nv); w.set(nw);
  }
  return v;
}
function rollPack(klass: string) {
  const R = 8, ss = 3, S = R * ss, N = S / 2, UVS = 1 << 17, STEP = 2 ** -20;
  const U = new Int32Array(S * S), V = new Int32Array(S * S), cloth = new Uint8Array(S * S);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const i = y * S + x;
    U[i] = Math.round(f32(0.05 + 0.9 * (x + 0.5) / S) * UVS); V[i] = Math.round(f32(-(0.1 + 1.0 * (y + 0.5) / S + 0.002 * x)) * UVS);
    cloth[i] = x + y < 40 && y >= 2 ? 1 : 0;
  }
  const at = (a: Int32Array, x: number, y: number) => a[y * S + x];
  const p: Record<string, Int32Array> = {}, mask = new Uint8Array(N * N);
  for (const n of ['u00', 'v00', 'u01', 'v01', 'u10', 'v10', 'u11', 'v11']) p[n] = new Int32Array(N * N);
  for (const [A, ch] of [[U, 'u'], [V, 'v']] as const) for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const i = y * N + x, a = at(A, 2 * x, 2 * y), b = x + 1 < N ? at(A, 2 * x + 2, 2 * y) : a, c = y + 1 < N ? at(A, 2 * x, 2 * y + 2) : a, d = x + 1 < N && y + 1 < N ? at(A, 2 * x + 2, 2 * y + 2) : a;
    p[ch + '00'][i] = a; p[ch + '01'][i] = at(A, 2 * x + 1, 2 * y) - ((a + b) >> 1); p[ch + '10'][i] = at(A, 2 * x, 2 * y + 1) - ((a + c) >> 1); p[ch + '11'][i] = at(A, 2 * x + 1, 2 * y + 1) - ((a + b + c + d) >> 2);
    mask[i] = cloth[2 * y * S + 2 * x] | cloth[2 * y * S + 2 * x + 1] << 1 | cloth[(2 * y + 1) * S + 2 * x] << 2 | cloth[(2 * y + 1) * S + 2 * x + 1] << 3;
  }
  const full = new Uint8Array(R * R), none = new Uint8Array(R * R), lo = new Float64Array(R * R), hi = new Float64Array(R * R), spec = new Float64Array(R * R), fl = new Float64Array(R * R);
  for (let y = 0; y < R; y++) for (let x = 0; x < R; x++) {
    let c = 0;
    for (let j = 0; j < ss; j++) for (let k = 0; k < ss; k++) c += cloth[(y * ss + j) * S + x * ss + k];
    const i = y * R + x;
    full[i] = c / 9 > 0.999 ? 1 : 0; none[i] = c / 9 < 0.001 ? 1 : 0;
    lo[i] = f32(0.3 + 0.02 * x + 0.01 * y); hi[i] = f32(2.2 * (0.3 + 0.02 * x + 0.01 * y)); spec[i] = f32(0.05 + 0.01 * ((x * y) % 5)); fl[i] = f32(0.8 - 0.01 * x);
  }
  const q = (a: Float64Array) => Int32Array.from(a, v => Math.round(v / STEP));
  const fields = {
    Ea: fill(lo.map(v => f32(v / 0.1)), full, R, 4), Eb: fill(lo.map((v, i) => f32(f32(hi[i] / 0.8) - f32(v / 0.1))), full, R, 4), Sf: fill(spec, full, R, 4),
    ra: fill(lo, none, R, 4).map((v, i) => v / fl[i]), rb: fill(lo.map((v, i) => f32(hi[i] - v)), none, R, 4).map((v, i) => v / fl[i]),
  };
  const planes = [{ name: 'mask', type: 'u8' as const, w: N, h: N, c: 1, pred: 1 as const, data: mask },
    ...Object.entries(p).map(([name, data]) => ({ name, type: 'i32' as const, w: N, h: N, c: 1, pred: 2 as const, data })),
    ...Object.entries(fields).map(([name, a]) => ({ name, type: 'i32' as const, w: R, h: R, c: 1, pred: 2 as const, data: q(a) }))];
  return parsePack(buildPack({ kind: 'roll', klass, N, R, W: 1, rho_lo: 0.1, rho_hi: 0.8, s_top: [0.15, 0.95], uvScale: UVS, fieldStep: STEP }, planes));
}

for (const k of ['matte', 'satin', 'velvet']) test(`roll (${k}): the reference’s picture and colour check on the synthetic bolt`, () => {
  const g = G['roll_' + k], r = roll(rollPack(k), tileLin(), 1.0);
  near(r.image.data, g.image, 1, `roll ${k} pixels`);
  near([r.qa.de_mean, r.qa.de_median], [g.qa.de_mean, g.qa.de_median], 0.011, `roll ${k} ΔE`);
  assert.equal(r.qa.sheen, g.qa.sheen);
  assert.deepEqual(r.qa.swatch_box, g.qa.swatch_box);
});

// ---- the garment: golden_admin.py's synthetic photograph, packed as export_packs.py packs a real base ----
function garmentPack() {
  const W = 16, H = 20, w = 8, h = 10, n = W * H, UVS = 1 << 16, BITS = 16;
  const alpha = new Uint8Array(n), keep = new Uint8Array(n), photo = new Uint8Array(n * 3), comp = new Uint8Array(n * 3), du = new Int32Array(n), dv = new Int32Array(n);
  const Sl = new Float64Array(n), rr = new Float64Array(n), rb = new Float64Array(n), kg = (1 - 0.2126 * 1.05 - 0.0722 * 0.9) / 0.7152;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x, d = ((x - 8) / 6) ** 2 + ((y - 10) / 8) ** 2;
    alpha[i] = Math.min(255, Math.max(0, Math.floor((1 - d) * 600 + 0.5)));
    const sl = 0.6 + 0.04 * x + 0.01 * y, S = [Math.f16round(sl * 1.05), Math.f16round(sl * kg), Math.f16round(sl * 0.9)];
    Sl[i] = f32(f32(f32(S[0] * f32(0.2126)) + f32(S[1] * f32(0.7152))) + f32(S[2] * f32(0.0722)));
    rr[i] = S[0] / Sl[i]; rb[i] = S[2] / Sl[i];
    for (let c = 0; c < 3; c++) {
      photo[i * 3 + c] = (x * 13 + y * 7 + c * 50 + 30) % 256;
      comp[i * 3 + c] = x < 3 ? (x * 3 + y * 5 + 60 + c * 9) % 200 + 20 : photo[i * 3 + c];
    }
    if (alpha[i]) { du[i] = Math.round(f32(x + 0.1 * y) * UVS - x * UVS); dv[i] = Math.round(f32(y + 0.05 * x) * UVS - y * UVS); }
  }
  keep[14 * W + 8] = 255; keep[14 * W + 9] = 100;
  let slMax = 0;
  for (let i = 0; i < n; i++) if (alpha[i]) slMax = Math.max(slMax, Sl[i]);
  const l2s = (x: number) => x <= 0.0031308 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - 0.055;
  const code = Uint16Array.from(Sl, (v, i) => alpha[i] ? Math.round(l2s(Math.min(1, v / slMax)) * (2 ** BITS - 1)) : 0);
  // the light's colour at half size: the mean of each 2 x 2 over the garment
  const hr = new Float64Array(w * h), hb = new Float64Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let a = 0, b = 0, m = 0;
    for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) { const i = (2 * y + dy) * W + 2 * x + dx; if (alpha[i]) { a += rr[i]; b += rb[i]; m++; } }
    hr[y * w + x] = m ? a / m : 1.05; hb[y * w + x] = m ? b / m : 0.9;
  }
  const all = [...hr, ...hb], lo = Math.min(...all), span = Math.max(...all) - lo + 1e-9;
  const ratio = Uint8Array.from(all, v => Math.round((v - lo) / span * 255));
  const chan = (a: Uint8Array, c: number) => { const o = new Uint8Array(a.length); for (let k = 0; k < c; k++) for (let i = 0; i < a.length / c; i++) o[k * a.length / c + i] = a[i * c + k]; return o; };
  const photoKeep = photo.map((v, j) => keep[Math.floor(j / 3)] ? v : 0), backdrop = resize({ w: W, h: H, data: comp }, w, h).data;
  const meta = { kind: 'garment', id: 'synth', garment: 'blouse', klass: 'matte', ppc: 10, W, H, w, h, tint: 0.5, high: 1, buttons: [], button_r: 1.5, scale_checked: true, pieces: 0,
    uvScale: UVS, slMax, slBits: BITS, ratioLo: lo, ratioSpan: span };
  return parsePack(buildPack(meta, [
    { name: 'alpha', type: 'u8', w: W, h: H, c: 1, pred: 1, data: alpha }, { name: 'keep', type: 'u8', w: W, h: H, c: 1, pred: 1, data: keep },
    { name: 'photoKeep', type: 'u8', w: W, h: H, c: 3, pred: 1, data: chan(photoKeep, 3) }, { name: 'du', type: 'i32', w: W, h: H, c: 1, pred: 2, data: du },
    { name: 'dv', type: 'i32', w: W, h: H, c: 1, pred: 2, data: dv }, { name: 'Sl', type: 'u16', w: W, h: H, c: 1, pred: 2, data: code },
    { name: 'ratio', type: 'u8', w, h, c: 2, pred: 1, data: ratio }, { name: 'back', type: 'u8', w: W, h: H, c: 3, pred: 1, data: chan(comp, 3) },
    { name: 'backdrop', type: 'u8', w, h, c: 3, pred: 1, data: chan(backdrop, 3) },
  ]));
}

for (const k of ['matte', 'satin'] as const) test(`dress (${k}): the reference’s dressed photograph on the synthetic garment`, () => {
  const g = G['dress_' + k], r = dress(garmentPack(), tileLin(), { offset: G.dress_offset, klass: k });
  near(r.image.data, g.image, 2, `dress ${k} pixels`);
  assert.equal(r.qa.lit_share, g.qa.lit_share);
  assert.deepEqual([r.qa.kind, r.qa.scale_checked, r.qa.buttons, r.qa.pieces], [g.qa.kind, g.qa.scale_checked, g.qa.buttons, g.qa.pieces]);
});

test('gate: the shop’s numbers (ΔE 2, bolt 1200 with a zoom of 1500 or more, garments 768 x 960 in the fabric’s order, scale measured)', () => {
  const ok = { qa: { de_mean: 1.2, de_median: 1.9 }, display: { w: 1200, h: 1200 }, zoom: { w: 1600, h: 1600 } };
  const m = (garment: string, de = 1) => ({ garment, qa: { de_lit: de, de_cast: de, scale_checked: true }, display: { w: 768, h: 960 } });
  assert.deepEqual(gate({ plain: false, garments: ['blouse', 'skirt'], bolt: ok, models: [m('blouse'), m('skirt')] }), []);
  assert.deepEqual(gate({ plain: true, garments: [], bolt: ok, models: [] }), []);
  const why = (g: Parameters<typeof gate>[0]) => gate(g).join(' | ');
  assert.match(why({ plain: false, garments: ['blouse', 'skirt'], bolt: { ...ok, qa: { de_mean: 1, de_median: 2.01 } }, models: [m('blouse'), m('skirt')] }), /bolt colour off/);
  assert.match(why({ plain: false, garments: ['blouse', 'skirt'], bolt: { ...ok, zoom: { w: 1200, h: 1200 } }, models: [m('blouse'), m('skirt')] }), /zoom too small/);
  assert.match(why({ plain: false, garments: ['blouse', 'skirt'], bolt: ok, models: [m('skirt'), m('blouse')] }), /in that order/);
  assert.match(why({ plain: false, garments: ['dress'], bolt: ok, models: [m('dress', 2.4)] }), /dress colour off/);
  assert.match(why({ plain: true, garments: [], bolt: ok, models: [m('blouse')] }), /plain \(dyed\) fabric shows its bolt only/);
  assert.match(why({ plain: false, garments: ['dress'], bolt: ok, models: [{ ...m('dress'), qa: { de_lit: 1, de_cast: 1, scale_checked: false } }] }), /scale was never measured/);
  assert.match(why({ plain: false, garments: ['dress'], bolt: undefined, models: [m('dress')] }), /no bolt/);
});

test('what a fabric wears: cold-season idea first, a plain fabric its bolt only', () => {
  // studio.py WEAR and KLASS, by the shop's own fabric type
  const plan = (d: Parameters<typeof studioPlan>[0]) => { const p = studioPlan(d); return [p.klass, p.garments.join('+')].join(' '); };
  assert.equal(plan({ ref: 'AT-000001', type: 'peach', pattern: 'fruit' }), 'matte blouse+skirt');
  assert.equal(plan({ ref: 'AT-000014', type: 'viscose-challis', family: 'viscose', pattern: 'floral' }), 'matte blouse+dress');
  assert.equal(plan({ ref: 'AT-000031', type: 'crinkle', family: 'crepon', pattern: 'floral' }), 'matte blouse+dress');
  assert.equal(plan({ ref: 'AT-000026', type: 'broderie-anglaise', family: 'broderie', pattern: 'embroidered' }), 'matte blouse+skirt');
  assert.equal(plan({ ref: 'AT-000017', type: 'satin', family: 'satin', pattern: 'abstract' }), 'satin blouse+skirt');
  assert.equal(plan({ ref: 'AT-000044', type: 'satin-jacquard', family: 'jacquard', pattern: 'floral' }), 'satin blouse+skirt');
  assert.equal(plan({ ref: 'AT-000016', type: 'velours', family: 'velours', pattern: 'embroidered' }), 'velvet dress', 'printed velvet: one long-sleeved dress only');
  // plain: a solid pattern, the tone-on-tone cloqué, the striped velvet AT-000023, a plain family with no pattern said
  assert.equal(plan({ ref: 'AT-000010', type: 'velours', family: 'velours', pattern: 'solid' }), 'velvet ');
  assert.equal(plan({ ref: 'AT-000040', type: 'cloque-jacquard', family: 'jacquard', pattern: 'geometric' }), 'matte ');
  assert.equal(plan({ ref: 'AT-000023', type: 'velours', family: 'velours', pattern: 'stripe' }), 'velvet ');
  assert.equal(plan({ type: 'Popeline', family: 'popeline' }), 'matte ');
  assert.equal(plan({ type: 'Viscose challis', family: 'viscose', pattern: 'floral' }), 'matte blouse+dress', 'a type typed in words');
});

// ---- the seamless tile from the owner's square ----
const cloth = (px: number, f: (x: number, y: number, c: number) => number) => rgb(px, px, f);
const print = (x: number, y: number, c: number) => {
  const u = x % 50, v = y % 50, dot = (u - 25) ** 2 + (v - 25) ** 2 < 100;
  return dot ? [180, 40, 60][c] : [235, 228, 210][c];
};
test('tile: a flat, evenly lit photo of a print gives a seamless tile at 20 px per cm', () => {
  const t = tileFromCrop(cloth(600, print), 30);           // 20 px per cm already, a dot every 2.5 cm
  assert.ok(t.ok, t.ok ? '' : t.detail);
  if (!t.ok) return;
  assert.ok(t.tile.w >= 160 && t.tile.h >= 160, `tile ${t.tile.w} x ${t.tile.h}`);
  assert.equal(t.cm[0], t.tile.w / 20);
  assert.ok(t.seam < 1.5 && t.light < 1.1, `seam ${t.seam}, light ${t.light}`);
  // its mean colour is the photo's: the tile never changes the cloth's colour
  const mean = (im: Rgb8, c: number) => { let s = 0; for (let i = c; i < im.data.length; i += 3) s += im.data[i]; return s / (im.data.length / 3); };
  const src = cloth(600, print);
  for (let c = 0; c < 3; c++) assert.ok(Math.abs(mean(t.tile, c) - mean(src, c)) < 4, `channel ${c}`);
});
test('tile: a print whose repeat is larger than the old 34 cm window keeps its own repeat (35 x 31 cm in a 75 cm square)', () => {
  const big = (x: number, y: number, c: number) => {     // three motifs at uneven places in a 700 x 620 px repeat
    const u = x % 700, v = y % 620;
    const hit = [[90, 80, 40], [410, 150, 60], [260, 470, 50]].some(([cx, cy, r]) => (u - cx) ** 2 + (v - cy) ** 2 < r * r);
    return hit ? [40, 70, 150][c] : [232, 226, 214][c];
  };
  const t = tileFromCrop(cloth(1500, big), 75);
  assert.ok(t.ok, t.ok ? '' : t.detail);
  if (!t.ok) return;
  assert.ok(t.tile.w % 700 === 0 && t.tile.h % 620 === 0, `the tile is a whole number of repeats (${t.tile.w} x ${t.tile.h})`);
  assert.ok(t.seam < 1, `seam ${t.seam}`);
});
test('tile: at most 80 cm worked on (a tab never holds half a gigabyte), and a 65 cm repeat still found in it', () => {
  const t0 = performance.now(), big = tileFromCrop(cloth(16, print), 200);
  assert.equal(big.ok ? 'accepted' : big.code, 'small');
  assert.ok(performance.now() - t0 < 50, 'refused before any work');
  const tall = (x: number, y: number, c: number) => {     // the catalogue's largest repeat: 49 x 65 cm (988 x 1297 px)
    const u = x % 988, v = y % 1297;
    const hit = [[150, 200, 70], [700, 400, 90], [420, 900, 80], [850, 1150, 60]].some(([cx, cy, r]) => (u - cx) ** 2 + (v - cy) ** 2 < r * r);
    return hit ? [120, 30, 60][c] : [236, 230, 218][c];
  };
  const t = tileFromCrop(cloth(1600, tall), 80);
  assert.ok(t.ok, t.ok ? '' : t.detail);
  if (t.ok) assert.deepEqual([t.tile.w, t.tile.h], [988, 1297]);
});
test('tile: refused with a plain reason when the photo cannot give a good one', () => {
  const why = (r: ReturnType<typeof tileFromCrop>) => r.ok ? 'accepted' : r.code;
  assert.equal(why(tileFromCrop(cloth(600, print), 8)), 'small');                       // less than 12 cm of cloth
  assert.equal(why(tileFromCrop(cloth(150, print), 30)), 'small');                      // 5 px per cm: too blurred
  assert.equal(why(tileFromCrop(cloth(600, (x, y, c) => Math.round(print(x, y, c) * (0.45 + 0.55 * x / 600))), 30)), 'uneven');
  assert.equal(why(tileFromCrop(cloth(600, (x, y, c) => (x - 300) ** 2 + (y - 300) ** 2 < 90 ** 2 ? 255 : [120, 60, 40][c]), 30)), 'glare');
  // a colour wave that speeds up across the square (a chirp) never comes back: it has no repeat to wrap
  const drift = (x: number, y: number, c: number) => { const s = Math.sin((x / 70) ** 1.7 + (y / 90) ** 1.6); return Math.round(c === 0 ? 128 + 70 * s : c === 2 ? 128 - 70 * s : 128 - (0.2126 * 70 * s - 0.0722 * 70 * s) / 0.7152); };
  assert.equal(why(tileFromCrop(cloth(600, drift), 30)), 'repeat');
});

// a print with fine detail (dots, thin lines and a weave), as real cloth shows at 20 px per cm
const fine = (x: number, y: number, c: number) => {
  const u = x % 60, v = y % 60, dot = (u - 20) ** 2 + (v - 20) ** 2 < 64, line = Math.abs(u - v) < 2, weave = ((x >> 1) + (y >> 1)) & 1 ? 6 : -6;
  return Math.max(0, Math.min(255, (dot ? [150, 30, 50][c] : line ? [40, 60, 120][c] : [232, 226, 210][c]) + weave));
};
const blurred = (im: Rgb8, sigma: number): Rgb8 => {
  const n = im.w * im.h, out = new Uint8Array(n * 3);
  for (let c = 0; c < 3; c++) {
    const p = new Float32Array(n); for (let i = 0; i < n; i++) p[i] = im.data[i * 3 + c];
    const b = gaussBlur(p, im.w, im.h, sigma); for (let i = 0; i < n; i++) out[i * 3 + c] = Math.round(b[i]);
  }
  return { w: im.w, h: im.h, data: out };
};
test('tile: a blurred photo is refused (sigma 3 px and more at 20 px per cm), a sharp one, even photographed at 12 px per cm, is not', () => {
  const sharp = cloth(600, fine);
  const ok = tileFromCrop(sharp, 30);
  assert.ok(ok.ok, ok.ok ? '' : ok.detail);
  for (const sigma of [3, 5, 7]) {
    const t = tileFromCrop(blurred(sharp, sigma), 30);
    assert.equal(t.ok ? 'accepted' : t.code, 'blur', `sigma ${sigma}`);
    if (!t.ok) assert.match(t.detail, /^the photo is blurred \(sharpness [\d.]+; at least 0\.14\)$/);
  }
  // the same print photographed sharp at 12 px per cm (brought up to 20 by the studio) is not called blurred
  const low = tileFromCrop(cloth(360, (x, y, c) => fine(Math.floor(x * 5 / 3), Math.floor(y * 5 / 3), c)), 30);
  assert.notEqual(low.ok ? 'accepted' : low.code, 'blur', low.ok ? '' : low.detail);
  // the measure itself, on the 432 live tiles (docs/PICTURES.md): printed 0.198 at the least, sigma 3 copies 0.106 at the most
  assert.equal(LIMITS.sharp, 0.14);
  const Y = (im: Rgb8) => { const l = toLin(im), y = new Float32Array(im.w * im.h); for (let i = 0; i < y.length; i++) y[i] = l.data[i * 3] * 0.2126 + l.data[i * 3 + 1] * 0.7152 + l.data[i * 3 + 2] * 0.0722; return y; };
  assert.ok(sharpnessOf(Y(sharp), 600, 600) > 0.2 && sharpnessOf(Y(blurred(sharp, 3)), 600, 600) < 0.1);
});
// broderie anglaise (No. 28-30): white embroidered rims round dark eyelets, a sprig of print, on a light grey ground (L* < 88);
// laid 2 x 2, their live tiles were refused as glare, flat and evenly lit (28 Dec 2026)
const broderie = (x: number, y: number, c: number) => {
  const u = x % 60, v = y % 60, r = Math.hypot(u - 30, v - 30), sprig = (u - 10) ** 2 + (v - 48) ** 2 < 36;
  return r < 5 ? [70, 72, 78][c] : r < 7.5 ? 255 : sprig ? [190, 60, 120][c] : [200, 203, 210][c];
};
test('tile: white embroidery that repeats with the print is the cloth, not glare; a reflection on it, or flecks that do not repeat, are glare', () => {
  const why = (r: ReturnType<typeof tileFromCrop>) => r.ok ? 'accepted' : `${r.code}: ${r.detail}`;
  const t = tileFromCrop(cloth(600, broderie), 30);
  assert.ok(t.ok, why(t));
  if (t.ok) assert.deepEqual([t.tile.w % 60, t.tile.h % 60], [0, 0]);
  // a soft reflection over the same cloth: one solid patch
  const shine = (x: number, y: number, c: number) => Math.min(255, broderie(x, y, c) + Math.round(160 * Math.max(0, 1 - Math.hypot((x - 260) / 120, (y - 250) / 80))));
  assert.match(why(tileFromCrop(cloth(600, shine), 30)), /^glare: /);
  // thin white flecks spread evenly but at random (a sparkle of reflection on the weave): they never repeat with the print
  let seed = 7;
  const rnd = () => (seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31;
  const flecks = new Set<number>();
  while (flecks.size < 3000) flecks.add(Math.floor(rnd() * 600) * 600 + Math.floor(rnd() * 600));
  const sparkle = (x: number, y: number, c: number) => flecks.has(y * 600 + x) ? 255 : broderie(x, y, c) === 255 ? [200, 203, 210][c] : broderie(x, y, c);
  assert.match(why(tileFromCrop(cloth(600, sparkle), 30)), /^glare: /);
  assert.equal(LIMITS.clipEdge, 0.6);
  assert.equal(LIMITS.clipRepeat, 0.5);
});
test('tile: light judged after flattening: a smooth falloff passes, a hard shadow or a curved, wrapped roll does not', () => {
  const why = (r: ReturnType<typeof tileFromCrop>) => r.ok ? 'accepted' : r.code;
  // window light falling off by nearly half across the square (the old rule refused it): flattening evens it out
  const falloff = tileFromCrop(cloth(600, (x, y, c) => Math.round(print(x, y, c) * (1 - 0.25 * x / 600))), 30);
  assert.ok(falloff.ok, falloff.ok ? '' : falloff.detail);
  // a hard shadow over a third of the cloth stays after flattening
  const shadow = tileFromCrop(cloth(600, (x, y, c) => Math.round(print(x, y, c) * (x < 200 ? 0.72 : 1))), 30);
  assert.equal(why(shadow), 'uneven');
  if (!shadow.ok) assert.match(shadow.detail, /after evening out the light.+a shadow, a fold or a curved roll$/);
  // a roll in its plastic: the cloth turns away (shading across it) and a band of reflection runs along it
  const wrapped = (x: number, y: number, c: number) => {
    const a = (y - 300) / 330, shade = Math.sqrt(Math.max(0, 1 - a * a)), band = Math.exp(-(((y - 230) / 18) ** 2));
    return Math.min(255, Math.round(print(x, y, c) * (0.62 + 0.38 * shade) + 120 * band));
  };
  assert.ok(['uneven', 'glare'].includes(why(tileFromCrop(cloth(600, wrapped), 30))), why(tileFromCrop(cloth(600, wrapped), 30)));
});
test('ids: the admin’s studio gives the version digit 9, never 4, 5 or 8', () => {
  const id = studioId(new Uint8Array(16).map((_, i) => i * 17));
  assert.ok(isAdminStudioId(id), id);
  assert.equal(id[14], '9');
  assert.ok(!isAdminStudioId(crypto.randomUUID()));
});
