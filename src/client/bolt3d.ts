// The fabric bolt as a real 3D object (final test, 22 Dec 2026, owner's point 2: « far more 3D, smooth on phones »).
// Plain WebGL 1, no library: one program, two draw calls. The colour's own seamless tile (TILE_PX_PER_CM, the same file
// the dress form wears) is wrapped around the bolt at its real size and runs on into a length unrolled on the table,
// so the print's scale is the true one. Matte, satin and velvet catch the light their own way.
// Budget rules (tests/bolt3d.test.ts, tests/home3d.test.ts): it starts only when its slide is on screen, pauses off screen
// and in a hidden tab, steps its resolution down under load (never below 1.25), draws one still frame for reduced motion,
// and is not started at all on a weak device, with Save-Data (client/tier.ts, asked by its callers) or without WebGL: the
// product picture under it stays as it is in every such case.
// Cheap on phones (27 Dec 2026, after an A/B on a slowed phone profile): only the WebGL context is asked for at once, the rest
// of the start comes in short tasks; at rest it draws 20 frames a second, woken by a timer (no frame callback in between),
// sends only the two values that move, and draws nothing at all while the page scrolls.
// A drag turns it (mouse: always; touch: only a mostly sideways drag, so the page still scrolls and the gallery still swipes
// from its edges); a tap goes through to the gallery, which opens the picture full screen.
export type BoltLook = 'matte' | 'satin' | 'velvet';
export interface BoltOpts { tile: string; tileW: number; tileH: number; look?: BoltLook; flap?: number; yaw?: number; sheen?: number; onReady?: () => void;
  /** false: a finger never turns the bolt (the home panel keeps its swipe to the next fabric); the mouse still does */ touch?: boolean;
  /** how far the resting bolt sways, in radians (0.22 when unset) */ sway?: number;
  /** the time between two resting draws, in ms (REST_MS when unset; the home panel, which also turns, rests longer) */ restMs?: number;
  /** a timed sway: how long the resting bolt sways at full pace after it is stirred (a new cloth, shown again, turned), before
   * its sway slows to a stop over SETTLE_MS where it is; then it draws nothing until stirred again (unset: it always sways) */ swayMs?: number;
  /** a test's override (client/tier.ts forced()): software graphics are accepted and a slow start is not reported */ force?: boolean;
  /** the product gallery's tall 4:5 frame: the roll is drawn in its middle, not low in it (boltView) */ centre?: boolean }
/** A mounted bolt. `retile` puts another colour's cloth on the same bolt (one WebGL context for a whole rotation of fabrics);
 * `rest` stops and starts its frames (the home panel rests it while a sewing idea covers it). */
export interface Bolt { stop(): void; redraw(): void; retile(tile: string, tileW: number, tileH: number, look?: BoltLook, onReady?: () => void): void;
  /** fetch and upload a tile ahead of its turn, at a quiet moment */ warm(tile: string, tw?: number, th?: number): void; rest(on: boolean): void;
  /** is this tile's cloth already on the graphics card (a colour seen before, or tried under the mouse)? */ has(tile: string): boolean;
  /** turn it by `rad` (the 3D button and the keys): it spins there and settles back as after a drag; one step for reduced motion */ turn(rad: number): void;
  /** back to its first view */ home(): void;
  /** the close view (client/cloth-view.ts): turned by hand, the roll stays where it is left, with no sway; false gives the rest pose back */ free(on: boolean): void;
  /** the lamp's place, in degrees to the left (-) or the right (+) of where it stands; eased, drawn only while it moves */ light(deg: number): void;
  /** compare (the close view): another colour's tile on the roll's right part, from `x` cm (-22 to 22, across the width) to its
   * end; null gives the whole roll back to its own cloth. One light, one scale, one roll. */ split(tile: string | null, tileW?: number, tileH?: number, x?: number): void }
/** When the bolt calls a device slow ('bolt-slow' on the canvas; the callers then keep the pictures for the rest of the visit,
 * client/tier.ts): more than 400 ms of work to start, or first frames slower than 25 a second (the median of 20). */
export const SLOW_START_MS = 400, SLOW_FRAME_MS = 40, SLOW_FRAMES = 20;
/** The tile's pixels per centimetre (src/core/tryon.ts TILE_PX_PER_CM; kept as a number here so the module stands alone). */
export const BOLT_PX_PER_CM = 20;
/** How long a new colour takes to wind on, in ms. */
export const WIND_MS = 350;
/** The graphics memory the kept cloths may take together (with their mipmaps). */
export const CLOTH_BYTES = 24 * 1024 * 1024;
/** The texture size for a tile of tw x th pixels (20 to the cm) on a canvas `canvasPx` wide: per axis, the power of two
 * nearest to what the screen shows of one repeat (the 44 cm roll takes about 0.7 of the canvas), from 256 to `most`. */
export function clothSize(tw: number, th: number, canvasPx: number, most = 1024): [number, number] {
  const perCm = canvasPx * .7 / 44, one = (px: number) => Math.min(most, Math.max(256, 2 ** Math.round(Math.log2(Math.max(1, px / BOLT_PX_PER_CM * perCm)))));
  return [one(tw), one(th)];
}
// The bolt's light, in one place: the shader below is written from these numbers and boltDiffuse() is its twin in script,
// so a test can say what the light does to a colour without a graphics card.
/** One layer of cloth on the roll, in cm: the ends show the rolled layers at this pitch (16 between the core and the wrap). */
export const LAYER_CM = 9 / 2 / 16;
/** How narrow the satin band is (an exponent of the band's cosine squared). */
export const SATIN_K = 26;
const KEY = [-.35, -.45, .82], FILL = [.7, .2, .5], AMB = .34, AMB_UP = .16, WRAP = .35, KEY_K = .86, FILL_K = .22;
const unit = (v: number[]) => { const l = Math.hypot(v[0], v[1], v[2]); return v.map(x => x / l); };
const f = (x: number) => x.toFixed(4).replace(/^(-?)0\./, '$1.');
/** The diffuse light a matte cloth facing `n` (a unit vector; z is up, off the table) gets, before the exposure. */
export function boltDiffuse(n: readonly number[]): number {
  const L = unit(KEY), L2 = unit(FILL), dot = (a: readonly number[], b: readonly number[]) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  return AMB + AMB_UP * n[2] + Math.max((dot(n, L) + WRAP) / (1 + WRAP), 0) * KEY_K + Math.max(dot(n, L2), 0) * FILL_K;
}
/** Colour truth (round 1, 27 Dec 2026): the exposure that makes a matte cloth lying flat and unshadowed show exactly its
 * tile's colour. Before it, the top of the roll and the drawn-out length were 1.37 times their tile in linear light: a
 * cream ground went white and a pale colour looked washed out. */
export const BOLT_EXP = 1 / boltDiffuse([0, 0, 1]);
const VS = `attribute vec3 aP; attribute vec3 aN; attribute vec2 aUV; attribute float aK;
uniform mat4 uPV; uniform float uYaw, uT, uMove, uFlap; uniform vec2 uRep, uRep2;
varying vec2 vUV, vUV2; varying vec3 vN, vW, vT; varying float vK, vD, vS; varying vec2 vL;
void main(){
  vec3 p=aP, n=aN, t=vec3(0.,-n.z,n.y); vD=0.;
  if(aK>1.5&&aK<2.5){ // the unrolled length lies still on the table, in soft folds that grow away from the bolt (it is never
    // moved as if by wind: how this cloth falls is not known, round 1 of 27 Dec 2026)
    float d=clamp((-5.5-p.y)/uFlap,0.,1.), r=smoothstep(0.,1.,d); vD=d; t=vec3(0.,1.,0.);
    float ph=p.x*.21+1.3, ph2=p.y*.33+.4;
    float a1=1.1*r, a2=.5*r;
    p.z+=a1*(.5+.5*sin(ph+d*5.))+a2*(.5+.5*sin(ph2));
    n=normalize(vec3(-a1*.5*.21*cos(ph+d*5.), -a2*.5*.33*cos(ph2), 1.));
  }
  float c=cos(uYaw), s=sin(uYaw);
  vec3 w=vec3(c*p.x-s*p.y, s*p.x+c*p.y, p.z);
  // the cloth repeats here, at the vertex shader's full precision (a large repeat was blocky where fragments are mediump)
  vN=vec3(c*n.x-s*n.y, s*n.x+c*n.y, n.z); vT=vec3(c*t.x-s*t.y, s*t.x+c*t.y, t.z); vW=w; vK=aK; vL=p.xy;
  // the ends: x = the cloth's length along the layer (in repeats), y = the distance to the core in cm
  vUV=aK>.5&&aK<1.5? vec2(aUV.x*uRep.x, aUV.y) : aUV*uRep;
  // how far along the cloth this point is, from the back of the roll (0) over its front (.45) to the end of the length (1):
  // a new colour winds on along it; the cloth it replaces keeps its own repeat until it is covered
  vUV2=aUV*uRep2; vS=aK>1.5? .45+.55*vD : clamp((10.-aP.y)/20.,0.,1.)*.45;
  gl_Position=uPV*vec4(w,1.);
}`;
const FS = `#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
uniform sampler2D uTex, uTex2; uniform vec3 uCam, uAvg, uAvg2; uniform float uLook, uSheen, uExp, uMix, uLight, uSplit;
varying vec2 vUV, vUV2; varying vec3 vN, vW, vT; varying float vK, vD, vS; varying vec2 vL;
vec3 lin(vec3 c){return c*c;} vec3 srgb(vec3 c){return sqrt(max(c,0.));}
void main(){
  if(vK>2.5){ // the table shadow: a wide soft one under the bolt, and a dark contact line where the roll meets the table
    vec2 q=abs(vL)-vec2(21.,8.5); float d=length(max(q,0.))+min(max(q.x,q.y),0.);
    vec2 q2=abs(vL)-vec2(21.6,9.6); float d2=length(max(q2,0.))+min(max(q2.x,q2.y),0.);
    float a=min(.62,.34*(1.-smoothstep(-3.,9.,d))+.3*(1.-smoothstep(-.2,1.,d2)));
    gl_FragColor=vec4(vec3(.16,.09,.08)*a,a); return;
  }
  vec3 n=normalize(vN), v=normalize(uCam-vW);
  // the lamp goes round the roll at its own height (uLight, the close view's slider): a face lying flat gets the same light
  // wherever the lamp is, so its colour stays the tile's
  vec3 L0=normalize(vec3(${KEY.map(f)})), L2=normalize(vec3(${FILL.map(f)}));
  float cl=cos(uLight), sl=sin(uLight); vec3 L=vec3(cl*L0.x-sl*L0.y, sl*L0.x+cl*L0.y, L0.z);
  vec3 base;
  // a new colour winding on (uMix from 0 to 1): old is 1 where the cloth worn before still shows; its texture is read
  // only during that wind
  // compare (uSplit < 50, the close view): the other colour from uSplit cm across the width, a clean edge 4 mm wide
  float old=uMix<1.? smoothstep(uMix*1.12-.12,uMix*1.12,vS) : uSplit<50.? smoothstep(uSplit-.2,uSplit+.2,vL.x) : 0.;
  bool two=uMix<1.||uSplit<50.;
  if(vK>.5&&vK<1.5){ // the bolt's ends: the rolled layers of this very cloth, each its own stretch of the cut edge (no drawn
    // rings, no core): a layer is LAYER_CM thick, with the faint shade of the gap to the next one; an edge seen on end shows
    // the cloth's colours softened (a coarser level of the same tile), not its motifs
    float ly=vUV.y/${f(LAYER_CM)}, lay=floor(ly), gp=fract(ly);
    vec2 eu=vec2(vUV.x+lay*.618,.02+.06*fract(lay*.37));
    vec3 ex=texture2D(uTex,eu,2.5).rgb; if(two) ex=mix(ex,texture2D(uTex2,eu,2.5).rgb,old);
    base=lin(ex)*(.86+.14*smoothstep(0.,.35,gp)*(1.-smoothstep(.8,1.,gp)));
  } else {
    vec3 tx=texture2D(uTex,vUV).rgb;
    if(two) tx=mix(tx,texture2D(uTex2,vUV2).rgb,old)*(1.-.6*old*(1.-old)); // a soft shade where the new cloth's edge lies
    base=lin(tx);
  }
  // the diffuse light (boltDiffuse in script), under the exposure that gives a flat matte cloth its tile's own colour
  float nl=dot(n,L), wrap=max((nl+${f(WRAP)})/${f(1 + WRAP)},0.)*uExp, fill=max(dot(n,L2),0.)*${f(FILL_K)}*uExp;
  float amb=(${f(AMB)}+${f(AMB_UP)}*n.z)*uExp;
  vec3 col=base*(amb+wrap*${f(KEY_K)}+fill);
  vec3 h=normalize(L+v); float nh=max(dot(n,h),0.), rim=pow(1.-max(dot(n,v),0.),3.);
  if(uLook<.5){ col+=base*rim*.06; }                                            // matte: no highlight
  // satin: a long soft band across the threads (Kajiya-Kay, written for mediump), travelling as the roll turns; not on the ends
  else if(uLook<1.5){ float th=dot(normalize(vT+vec3(1e-4)),h), band=exp(-${f(SATIN_K)}*th*th)*max(nl+.25,0.)*(vK>.5&&vK<1.5? 0. : 1.);
    col=base*(amb*.82+wrap*.74+fill)+(base*.6+.25)*band*.5*uSheen+base*pow(nh,4.)*.25+base*rim*.2; }
  else { float gr=pow(1.-max(dot(n,v),0.),1.6); col=base*(amb*.62+wrap*.5+fill*.6)+(base*1.9+.015)*gr*.95*uSheen+base*pow(1.-abs(nl),3.)*.3; } // velvet pile
  float ao=vK<.5? smoothstep(-.2,2.2,vW.z)*.3+.7 : 1.;
  if(vK>1.5) ao=.5+.5*smoothstep(0.,.3,vD);
  col*=ao;
  // a soft shoulder just under white, so a highlight on a pale cloth rolls off instead of clipping (white stays within 2 %)
  vec3 e=max(col-.96,0.); col=min(col,.96)+.04*(1.-exp(-e*25.));
  gl_FragColor=vec4(srgb(col),1.);
}`;
const LX = 44, D = 20, T = 9, R = T / 2, A = D / 2 - R, P = 4 * A + 2 * Math.PI * R;
/** A point of the bolt's section: s = distance around it in cm, from the top back edge, going over the front. */
export function section(s: number): number[] {
  s = ((s % P) + P) % P;
  if (s < 2 * A) return [A - s, T, 0, 1];                                   // top, back to front (y from +A to -A)
  s -= 2 * A;
  if (s < Math.PI * R) { const a = s / R; return [-A - R * Math.sin(a), R + R * Math.cos(a), -Math.sin(a), Math.cos(a)]; } // front round
  s -= Math.PI * R;
  if (s < 2 * A) return [-A + s, 0, 0, -1];                                 // underside
  s -= 2 * A; const a = s / R;
  return [A + R * Math.sin(a), R - R * Math.cos(a), Math.sin(a), -Math.cos(a)]; // back round
}
/** A point at distance s round the ring of radius r about the core segment (r = R is the wrap: section()). */
export function ringAt(s: number, r: number): number[] {
  if (s < 2 * A) return [A - s, R + r];
  s -= 2 * A;
  if (s < Math.PI * r) { const a = s / r; return [-A - r * Math.sin(a), R + r * Math.cos(a)]; }
  s -= Math.PI * r;
  if (s < 2 * A) return [-A + s, R - r];
  s -= 2 * A; const a = r > 0 ? s / r : 0;
  return [A + r * Math.sin(a), R - r * Math.cos(a)];
}
function mesh(tileW: number, tileL: number, flap: number) {
  const v: number[] = [], idx: number[] = []; let n = 0;
  const push = (x: number, y: number, z: number, nx: number, ny: number, nz: number, u: number, w: number, k: number) => { v.push(x, y, z, nx, ny, nz, u, w, k); return n++; };
  const quad = (a: number, b: number, c: number, d: number) => idx.push(a, b, c, a, c, d);
  // shadow
  { const a = push(-40, -34, .02, 0, 0, 1, 0, 0, 3), b = push(40, -34, .02, 0, 0, 1, 0, 0, 3), c = push(40, 26, .02, 0, 0, 1, 0, 0, 3), d = push(-40, 26, .02, 0, 0, 1, 0, 0, 3); quad(a, b, c, d); }
  // the wrap
  const NS = 72, NXS = 2;
  for (let i = 0; i <= NS; i++) { const s = i / NS * P, [y, z, ny, nz] = section(s); for (let j = 0; j <= NXS; j++) { const x = -LX / 2 + j / NXS * LX; push(x, y, z, 0, ny, nz, s / tileL, (x + LX / 2) / tileW, 0); } }
  const w0 = 4; for (let i = 0; i < NS; i++) for (let j = 0; j < NXS; j++) { const a = w0 + i * (NXS + 1) + j; quad(a, a + 1, a + NXS + 2, a + NXS + 1); }
  // the ends (kind 1): rings from the core (r = 0) out to the wrap (r = R), the same shape at every radius; u = the cloth's
  // length along the ring (in tile lengths), w = r in cm (the shader finds the layer from it)
  const NR = 6;
  for (const sx of [-1, 1]) {
    const e0 = n;
    for (let k = 0; k <= NR; k++) { const r = k / NR * R, pr = 4 * A + 2 * Math.PI * r; for (let i = 0; i <= NS; i++) { const [y, z] = ringAt(i / NS * pr, r); push(sx * LX / 2, y, z, sx, 0, 0, i / NS * pr / tileL, r, 1); } }
    for (let k = 0; k < NR; k++) for (let i = 0; i < NS; i++) { const a = e0 + k * (NS + 1) + i; quad(a, a + 1, a + NS + 2, a + NS + 1); }
  }
  // the unrolled length (kind 2): leaves the underside's front edge and lies on the table towards the viewer
  if (flap > 0) {
    const NL = 26, NW = 22, s0 = 2 * A + Math.PI * R; const f0 = n;
    for (let i = 0; i <= NL; i++) { const d = i / NL, y = -A - d * flap; for (let j = 0; j <= NW; j++) { const x = -LX / 2 + j / NW * LX; push(x + Math.sin(d * 3 + j) * .25 * d, y, .06, 0, 0, 1, 0, 0, 2); v[v.length - 3] = (s0 - d * flap) / tileL; v[v.length - 2] = (x + LX / 2) / tileW; } }
    for (let i = 0; i < NL; i++) for (let j = 0; j < NW; j++) { const a = f0 + i * (NW + 1) + j; quad(a, a + NW + 1, a + NW + 2, a + 1); }
  }
  return { v: new Float32Array(v), idx: new Uint16Array(idx) };
}
const persp = (fov: number, asp: number, n: number, f: number) => { const t = 1 / Math.tan(fov / 2); return [t / asp, 0, 0, 0, 0, t, 0, 0, 0, 0, (f + n) / (n - f), -1, 0, 0, 2 * f * n / (n - f), 0]; };
const look = (e: number[], c: number[]) => { let z = [e[0] - c[0], e[1] - c[1], e[2] - c[2]]; const zl = Math.hypot(...z); z = z.map(q => q / zl); let x = [-z[1], z[0], 0]; const xl = Math.hypot(...x); x = x.map(q => q / xl); const y = [z[1] * x[2] - z[2] * x[1], z[2] * x[0] - z[0] * x[2], z[0] * x[1] - z[1] * x[0]]; return [x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, -(x[0] * e[0] + x[1] * e[1] + x[2] * e[2]), -(y[0] * e[0] + y[1] * e[1] + y[2] * e[2]), -(z[0] * e[0] + z[1] * e[1] + z[2] * e[2]), 1]; };
const mul = (a: number[], b: number[]) => { const o = new Array(16).fill(0); for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) for (let k = 0; k < 4; k++) o[j * 4 + i] += a[k * 4 + i] * b[j * 4 + k]; return o; };
/** Where the camera stands and what it looks at (the same for every surface). */
const CAM = [-44, -64, 46], TGT = [0, -7, 3.5];
/** Where the roll and its unrolled length fall on the canvas, in clip space (-1 to 1 each way), for a projection `pv`: the
 * corners of the bolt and of the length's far end, at the two ends of the resting sway. */
export function boltBox(pv: number[], flap = 24, sway = .22): { x0: number; x1: number; y0: number; y1: number } {
  const b = { x0: 9, x1: -9, y0: 9, y1: -9 };
  for (const yaw of [-sway, 0, sway]) for (const x of [-LX / 2, LX / 2]) for (const [y, z] of [[A + R, 0], [A + R, T], [-A - R, 0], [-A - R, T], [-A - flap, 0], [-A - flap, 1.6]]) {
    const c = Math.cos(yaw), s = Math.sin(yaw), w = [c * x - s * y, s * x + c * y, z, 1], o = [0, 0, 0, 0];
    for (let i = 0; i < 4; i++) for (let k = 0; k < 4; k++) o[i] += pv[k * 4 + i] * w[k];
    const px = o[0] / o[3], py = o[1] / o[3];
    b.x0 = Math.min(b.x0, px); b.x1 = Math.max(b.x1, px); b.y0 = Math.min(b.y0, py); b.y1 = Math.max(b.y1, py);
  }
  return b;
}
/**
 * The projection of a canvas of aspect `asp` (width / height). In a tall frame (the product gallery's 4:5 stage, `centre`)
 * the roll stood in the lower half under an empty band (viewer test of 28 Dec 2026, an iPhone 14 Pro): there the picture is
 * shifted so the roll and its length sit in the middle, and enlarged only as far as the roll still fits across, sway included.
 * The camera does not move, so the roll is seen from the same angle, in the same light, at the same scale of print.
 */
export function boltView(asp: number, o: { flap?: number; sway?: number; centre?: boolean } = {}): number[] {
  const p = persp(asp < .9 ? .9 : .66, asp, 5, 400), v = look(CAM, TGT);
  if (o.centre && asp < .9) {
    const b = boltBox(mul(p, v), o.flap ?? 24, o.sway ?? .22), k = Math.min(1.08, Math.max(1, .96 / ((b.x1 - b.x0) / 2)));
    const cx = (b.x0 + b.x1) / 2, cy = (b.y0 + b.y1) / 2;
    // a lens shift: with w = -z (the eye's depth), adding s * w to x moves the picture by s on screen, at every depth
    p[0] *= k; p[5] *= k; p[8] += k * cx; p[9] += k * cy;
  }
  return mul(p, v);
}

/** A breath between two pieces of work, so the browser can paint and answer a tap in between: scheduler.yield() where it
 * exists, otherwise a posted message (it comes back sooner than a timer). */
const breath = (): Promise<void> => {
  const s = (globalThis as { scheduler?: { yield?: () => Promise<void> } }).scheduler;
  if (typeof s?.yield === 'function') return s.yield();
  return new Promise(r => {
    if (typeof MessageChannel !== 'function') { setTimeout(r, 0); return; }
    const c = new MessageChannel(); c.port1.onmessage = () => { c.port1.close(); r(); }; c.port2.postMessage(0);
  });
};
type Idle = (f: () => void, o: { timeout: number }) => number;

/** Mount a bolt on a canvas; null when WebGL is not there. A program that will not link or a lost context dispatches
 * 'bolt-lost' on the canvas (the callers then show the picture again); `stop()` frees it. */
export function bolt3d(canvas: HTMLCanvasElement, opts: BoltOpts): Bolt | null {
  let gl: WebGLRenderingContext | null = null;
  // software graphics give no context here, so the caller keeps the picture (a weak device: client/tier.ts)
  try { gl = canvas.getContext('webgl', { alpha: true, antialias: true, premultipliedAlpha: true, powerPreference: 'low-power', failIfMajorPerformanceCaveat: !opts.force }); } catch { /* none */ }
  if (!gl) return null;
  const g = gl;
  // Only the context is asked for in this call, so a caller without WebGL keeps its picture at once. The rest of the start
  // comes in short tasks with a breath between them (start() below; measured 26 Dec 2026 on a slowed phone profile, the
  // start was one task of 64-130 ms and the first cloth one of 36-53 ms): (a) the program, linked by the graphics process
  // while the page goes on and asked about once a frame, never waited for; (b) the mesh; (c) its buffers and the observers,
  // the box taken from the first ResizeObserver report instead of a forced layout; then the canvas sized to that box; then
  // the first cloth, decoded off the main thread, put on the graphics card in a task of its own and drawn in the next frame.
  let pr: WebGLProgram = null!, aniso: EXT_texture_filter_anisotropic | null = null, m = { v: new Float32Array(0), idx: new Uint16Array(0) };
  let dead = false, stopped = false, set = false, armed = () => {};
  // the start's own work, added up piece by piece (not the waits between them), and the first animated frames' intervals
  let work = 0, told = false; const probe: number[] = [];
  const slowly = () => { if (told || dead || opts.force) return; told = true; canvas.dispatchEvent(new CustomEvent('bolt-slow')); };
  const setUp = new Promise<void>(r => { armed = r; });
  // uniform places are asked once: asking on every frame is a round trip to the graphics process (measured 23 Dec 2026:
  // long tasks on a slowed phone profile)
  const places = new Map<string, WebGLUniformLocation | null>();
  const U = (n: string) => { if (!places.has(n)) places.set(n, g.getUniformLocation(pr, n)); return places.get(n)!; };
  const tileW = opts.tileH / BOLT_PX_PER_CM, tileL = opts.tileW / BOLT_PX_PER_CM;               // cm: image rows across the width, columns along the length
  // one texture per tile, kept for the tiles of a rotation while they fit in CLOTH_BYTES of graphics memory
  type Cloth = { tex: WebGLTexture; avg: number[]; bytes: number };
  // The size a tile is brought to, per axis (round 1, 27 Dec 2026): what the screen can show of it. A small repeat needs 256,
  // most tiles 512 as before, and a large print gets 1024 where a mouse leads (a desktop: sharp when looked at closely); a
  // phone stays at 512 at most, because a 1024 upload is four times the work in one task.
  const sizes = new Map<string, [number, number]>(), big = typeof matchMedia === 'function' && matchMedia('(hover: hover) and (pointer: fine)').matches ? 1024 : 512;
  const sized = (src: string, tw: number, th: number) => { if (!cloths.has(src)) sizes.set(src, clothSize(tw, th, (canvas.clientWidth || 360) * Math.min(devicePixelRatio || 1, 2), big)); };
  const cloths = new Map<string, Cloth | Promise<Cloth>>();
  let ready = false, avg = [.5, .5, .5];
  let rep = [1, 1], want = 0;
  // A tile is decoded and brought to 512 x 512 off the main thread where the browser can (createImageBitmap), and its mean
  // colour (the bolt's ends) comes from an 8 x 8 copy decoded the same way: putting the next colour on the bolt must not cost
  // a long task on a slow phone (an 8 x 8 drawImage and read-back of the big bitmap cost 4-6 ms, 26 Dec 2026). The copy is
  // made with 'low', the way a canvas draws a picture smaller, so the ends keep the colour they had (27 Dec 2026, the shop's
  // 432 tiles: 0.2 dE2000 on average and 1.3 at most; a 1 x 1 or a 'medium' copy is the true mean and moved a quarter of
  // them by more than 2, up to 9).
  let dots: CanvasRenderingContext2D | null = null;
  const meanOf = (pic: CanvasImageSource): number[] => {
    if (!dots) { const c = document.createElement('canvas'); c.width = c.height = 8; dots = c.getContext('2d', { willReadFrequently: true }); }
    const cx = dots!; cx.clearRect(0, 0, 8, 8); cx.drawImage(pic, 0, 0, 8, 8);    // a browser that kept the copy big draws it small here, as before
    const d = cx.getImageData(0, 0, 8, 8).data; let r = 0, gg = 0, b = 0; for (let i = 0; i < d.length; i += 4) { r += d[i]; gg += d[i + 1]; b += d[i + 2]; } const k = d.length / 4 * 255;
    return [r / k, gg / k, b / k];
  };
  // a tile warmed ahead of its turn goes to the graphics card at an idle moment; the one the bolt is to wear goes next
  const urgent = new Set<string>(), hurry = new Map<string, () => void>();
  /** An idle moment; true when the bolt asked for this tile meanwhile. */
  const quiet = (src: string) => new Promise<boolean>(r => {
    let done = false; const go = (asked: boolean) => { if (!done) { done = true; hurry.delete(src); r(asked); } };
    hurry.set(src, () => go(true));
    (globalThis as { requestIdleCallback?: Idle }).requestIdleCallback?.(() => go(false), { timeout: 1000 }) ?? setTimeout(() => go(false), 50);
  });
  const cloth = (src: string, soon = true): Promise<Cloth> => {
    const had = cloths.get(src);
    if (had) return Promise.resolve(had);
    const [SW, SH] = sizes.get(src) || [512, 512];
    // fetched as a blob and decoded straight to a 512 x 512 bitmap, all off the main thread (createImageBitmap of an
    // <img> decodes on the main thread: 70 ms tasks per tile on a slowed phone); an <img> and a canvas where that fails
    const viaImg = () => new Promise<[TexImageSource, number[]]>((res, rej) => {
      const img = new Image(); img.decoding = 'async'; img.onerror = () => rej(new Error('tile'));
      img.onload = () => { const c = document.createElement('canvas'); c.width = SW; c.height = SH; c.getContext('2d')!.drawImage(img, 0, 0, SW, SH); res([c, meanOf(c)]); };
      img.src = src;
    });
    const made = (typeof createImageBitmap === 'function' && typeof fetch === 'function'
      ? fetch(src).then(r => r.ok ? r.blob() : Promise.reject(new Error('tile')))
        .then(b => Promise.all([createImageBitmap(b, { resizeWidth: SW, resizeHeight: SH, resizeQuality: 'medium' }), createImageBitmap(b, { resizeWidth: 8, resizeHeight: 8, resizeQuality: 'low' })]))
        .then(([pic, dot]): [TexImageSource, number[]] => { const a = meanOf(dot); dot.close(); return [pic, a]; })
        .catch(viaImg)
      : viaImg()
    ).then(async ([pic, a]) => {
      // the upload waits for the start, then gets a task of its own (an idle one for a tile warmed ahead)
      await setUp;
      if (soon || urgent.has(src) || await quiet(src)) await breath();
      if (dead) { (pic as { close?: () => void }).close?.(); throw new Error('stopped'); }
      const c = put(pic, a, SW * SH * 4 * 4 / 3); cloths.set(src, c); trim(src); return c;
    }).catch(e => { cloths.delete(src); throw e; });
    cloths.set(src, made);
    return made;
  };
  /** The oldest cloths leave the graphics card while the ones kept weigh more than CLOTH_BYTES (never the one on the bolt,
   * the one asked for, or the one just made). */
  const trim = (keep: string) => {
    let sum = 0; for (const c of cloths.values()) if (!(c instanceof Promise)) sum += c.bytes;
    for (const [k, c] of cloths) { if (sum <= CLOTH_BYTES) break; if (k !== keep && k !== nowSrc && k !== wantSrc && !(c instanceof Promise) && c !== prev && c !== other) { g.deleteTexture(c.tex); cloths.delete(k); sizes.delete(k); sum -= c.bytes; } }
  };
  // The upload alone. The anisotropic filter was asked for once, at the start (its first call cost 6-8 ms). RGBA: an opaque
  // bitmap goes up as it is where the browser keeps its pixels as RGBA (Android), where RGB had every pixel repacked; the
  // look is the same (the tiles are opaque JPEGs) and so is the memory (graphics drivers keep RGB in 4 bytes as well).
  const put = (pic: TexImageSource, a: number[], bytes: number): Cloth => {
    const tex = g.createTexture()!;
    g.bindTexture(g.TEXTURE_2D, tex); g.texImage2D(g.TEXTURE_2D, 0, g.RGBA, g.RGBA, g.UNSIGNED_BYTE, pic); g.generateMipmap(g.TEXTURE_2D);
    g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MIN_FILTER, g.LINEAR_MIPMAP_LINEAR);
    if (aniso) g.texParameterf(g.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, 4);
    if (now) g.bindTexture(g.TEXTURE_2D, now.tex);
    (pic as { close?: () => void }).close?.();                      // the bitmap's memory goes back now, not at a collection
    return { tex, avg: a, bytes };
  };
  // the cloth on the bolt, and the one asked for last (kept too: it goes on in the next frame)
  let now: Cloth | null = null, nowSrc = '', wantSrc = '';
  // Wind-on (round 1, 27 Dec 2026): a new colour winds round the roll and down the length over the one worn before, in
  // WIND_MS, so the change cannot be missed. The old cloth sits on texture unit 1 for that time only. Nothing winds for
  // reduced motion, on a resting bolt (it is not on screen, or the picture has the stage), or on the first cloth.
  let prev: Cloth | null = null, prevRep = [1, 1], prevAvg = [.5, .5, .5], windT0 = 0;
  let other: Cloth | null = null, otherRep = [1, 1], splitX = 99, splitWant = '', wantOther = '';
  const wear = (src: string, then: () => void) => {
    const mine = ++want; wantSrc = src; urgent.add(src); hurry.get(src)?.();
    // the cloth is drawn on the bolt in the next frame, not in the task that put it on the graphics card
    cloth(src).then(c => { urgent.delete(src); if (dead || mine !== want) return;
      requestAnimationFrame(() => { if (dead || mine !== want) return;
        if (ready && now && now !== c && !reduce && !resting && !other) { prev = now; prevRep = rep; prevAvg = avg; windT0 = performance.now(); g.activeTexture(g.TEXTURE1); g.bindTexture(g.TEXTURE_2D, prev.tex); g.activeTexture(g.TEXTURE0); } else prev = null;
        now = c; nowSrc = src; avg = c.avg; stale = true; g.bindTexture(g.TEXTURE_2D, c.tex); ready = true; stir(); then(); kick(); });
    }, () => { urgent.delete(src); });
  };
  const LOOKS = { matte: 0, satin: 1, velvet: 2 };
  let lookN = LOOKS[opts.look || 'matte'] ?? 0;
  sized(opts.tile, opts.tileW, opts.tileH);
  wear(opts.tile, () => { draw(); opts.onReady?.(); });
  const cam = CAM;
  let yaw = opts.yaw ?? 0, vel = 0, drag: { x: number; y: number; yaw: number; lock: boolean } | null = null, moved = false, t0 = performance.now(), raf = 0, visible = true, last = 0;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let dpr = Math.min(devicePixelRatio || 1, 2), slow = 0;
  // the box is read when it changes (ResizeObserver), never on a frame: a read of clientWidth can force a layout. A canvas
  // taken off the page (a colour change parks it) keeps its last real size, so it is not resized twice on its way back
  let boxW = 0, boxH = 0, pv: Float32Array | null = null, pvFor = '';
  let ro: ResizeObserver | null = null, io: IntersectionObserver | null = null;
  // the first box: the canvas takes its size in a task of its own (a first resize of the drawing buffer is not free), then
  // the first cloth may go up
  const box = (w: number, h: number) => { if (!w || !h) return; boxW = w; boxH = h; if (!set) { set = true; void breath().then(() => { if (!dead) size(); return breath(); }).then(armed); } else if (reduce) draw(); };
  const size = () => { const w = Math.max(1, Math.round(boxW * dpr)), h = Math.max(1, Math.round(boxH * dpr)); if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; g.viewport(0, 0, w, h); } };
  let stale = true, drawn = 0, freed = false, lamp = 0, lampTo = 0;
  function draw(): boolean {
    if (!ready || !boxW || !boxH) return false;
    size();
    const key = canvas.width + 'x' + canvas.height;
    if (!pv || pvFor !== key) { const asp = canvas.width / canvas.height; pv = new Float32Array(boltView(asp, { flap: opts.flap, sway: opts.sway, centre: opts.centre })); pvFor = key; stale = true; g.viewport(0, 0, canvas.width, canvas.height); }
    g.clear(g.COLOR_BUFFER_BIT | g.DEPTH_BUFFER_BIT);
    // a uniform keeps its value in the program, so only the pose and the clock go on every frame; the rest goes when it
    // changes (a new cloth, a new box). Each call is a trip to the graphics process: ten of them were most of a resting
    // frame's script on a slowed phone (27 Dec 2026). The wind-on (WIND_MS) sends its own three while it runs.
    if (stale) { stale = false; g.uniformMatrix4fv(U('uPV'), false, pv); g.uniform1f(U('uMove'), reduce ? 0 : 1); g.uniform1f(U('uFlap'), opts.flap ?? 24);
      g.uniform3fv(U('uCam'), cam); g.uniform3fv(U('uAvg'), avg); g.uniform2f(U('uRep'), rep[0], rep[1]); g.uniform1f(U('uLook'), lookN); g.uniform1f(U('uSheen'), opts.sheen ?? 1); g.uniform1f(U('uLight'), lamp);
      g.uniform1f(U('uExp'), BOLT_EXP); if (!prev) g.uniform1f(U('uMix'), 1);
      g.uniform1f(U('uSplit'), other ? splitX : 99); if (other) { g.uniform2f(U('uRep2'), otherRep[0], otherRep[1]); g.uniform3fv(U('uAvg2'), other.avg); } }
    if (prev) { const wound = Math.min(1, (performance.now() - windT0) / WIND_MS);
      if (wound < 1) { g.uniform2f(U('uRep2'), prevRep[0], prevRep[1]); g.uniform3fv(U('uAvg2'), prevAvg); } else prev = null;
      g.uniform1f(U('uMix'), wound); }
    g.uniform1f(U('uYaw'), yaw); g.uniform1f(U('uT'), (performance.now() - t0) / 1000);
    g.depthMask(false); g.drawElements(g.TRIANGLES, 6, g.UNSIGNED_SHORT, 0); g.depthMask(true);
    g.drawElements(g.TRIANGLES, m.idx.length - 6, g.UNSIGNED_SHORT, 12);
    (canvas as { boltFrames?: number }).boltFrames = ++drawn;
    return true;
  }
  // At rest only the slow sway moves (about 0.1 rad/s at most, and ripples on the unrolled length): it is drawn 20 times a second,
  // in steps well under a CSS pixel, so it looks the same to the eye. Between two resting draws a timer waits, not a frame
  // callback, so the page asks for no frame at all (27 Dec 2026: drawing every other of 60 frame callbacks still cost +0.14
  // of a core at rest on a slowed phone). The sway eases by time, not by frame, so its pose at any moment is the one it had.
  // A drag, the spin it leaves, the bolt settling back (faster than 0.15 rad/s), and the first 0.6 s on a new cloth get
  // every frame; only those consecutive frames tell whether the device is slow.
  const REST_MS = 50, restMs = Math.max(REST_MS, opts.restMs ?? REST_MS);
  // The timed sway (swayMs; the home panel, round 1 of 27 Dec 2026): a roll on a table does not move by itself, and the
  // home panel's bolt drawing 14 resting frames a second still cost +0.12 of a core on a slowed phone (three quarters of it
  // the resting draws). The sway's clock slows to a stop, so the roll stops where it is with no jump; once the pose has
  // caught up with it the last frame stays on screen and no frame is asked for until a new cloth, a turn or a return.
  const SETTLE_MS = 900, timed = opts.swayMs !== undefined;
  let swayFrom = performance.now(), phase = 0, caught = true;
  const stir = () => { swayFrom = performance.now(); };
  let lastDraw = -1e9, quickUntil = 0, chain = false, napped = false, nap: ReturnType<typeof setTimeout> | 0 = 0;
  function frame(t: number) {
    raf = 0; if (!visible || dead) return;
    if (!drag && t < holdUntil) return kick();
    // the slow-device probe reads only consecutive frames (a resting gap is not a slow frame)
    if (chain && last && probe.length < SLOW_FRAMES && !drag) { probe.push(t - last); if (probe.length === SLOW_FRAMES && probe.slice().sort((a, b) => a - b)[SLOW_FRAMES >> 1] > SLOW_FRAME_MS) slowly(); }
    const dt = Math.min(100, t - (last || t)); last = t;
    if (chain) { if (dt > 34) { if (++slow > 20 && dpr > 1.25) { dpr = Math.max(1.25, dpr - .25); slow = 0; } } else slow = Math.max(0, slow - 1); }
    const y0 = yaw;
    const pace = timed ? Math.min(1, Math.max(0, 1 - (t - swayFrom - (opts.swayMs as number)) / SETTLE_MS)) : 1;
    if (drag || vel) caught = false;
    if (!drag) { yaw += vel; vel *= .94; if (Math.abs(vel) < .0004) { vel = 0; if (!freed) {
      if (!timed) yaw += (Math.sin((t - t0) / 2600) * (opts.sway ?? .22) + (opts.yaw ?? 0) - yaw) * (1 - Math.pow(.98, dt / (1000 / 60)));
      else { phase += dt * pace; const aim = Math.sin(phase / 2600) * (opts.sway ?? .22) + (opts.yaw ?? 0);
        // back from a drag or a turn it eases to the sway as before; once there it follows the sway's slowing clock exactly
        if (caught) yaw = aim; else { yaw += (aim - yaw) * (1 - Math.pow(.98, dt / (1000 / 60))); caught = Math.abs(aim - yaw) < .002; } } } } }
    // the close view's lamp eases to its place; the light goes with the rest of the uniforms, only while it moves
    const lit = Math.abs(lampTo - lamp) > .002; if (lit) { lamp += (lampTo - lamp) * .2; stale = true; }
    const quick = reduce || !!drag || vel !== 0 || !!prev || lit || t < quickUntil || Math.abs(yaw - y0) * 1000 > .15 * Math.max(dt, 1);
    // the frame the resting timer asked for always draws (its time stamp can come before the timer's own clock reading)
    if ((quick || napped || t - lastDraw > restMs - 9) && draw()) lastDraw = t;
    // a timed sway that has stopped: this pose stays on screen, and nothing is asked for until the bolt is stirred
    if (timed && !quick && pace === 0 && (caught || freed)) { if (lastDraw !== t && draw()) lastDraw = t; napped = chain = false; return; }
    napped = false;
    chain = quick;
    if (reduce) return;
    if (quick) raf = requestAnimationFrame(frame);
    else nap = setTimeout(() => { nap = 0; napped = true; kick(); }, Math.max(0, lastDraw + restMs - 9 - performance.now()));
  }
  // While the page scrolls the bolt asks for no frame at all, so the scroll has every frame to itself; it moves on 150 ms
  // after the last scroll. A drag keeps its frames.
  let holdUntil = 0, woke: ReturnType<typeof setTimeout> | 0 = 0;
  const wake = () => { woke = 0; if (dead) return; const left = holdUntil - performance.now(); if (left > 0) { woke = setTimeout(wake, left + 1); return; } last = 0; kick(); };
  const onScroll = () => { holdUntil = performance.now() + 150; if (drag) return; if (raf) { cancelAnimationFrame(raf); raf = 0; } if (nap) { clearTimeout(nap); nap = 0; } chain = false; if (!woke) woke = setTimeout(wake, 151); };
  function kick() {
    if (raf || !ready || !visible || dead) return;
    if (!drag && performance.now() < holdUntil) { if (!woke) woke = setTimeout(wake, holdUntil - performance.now() + 1); return; }
    if (nap) { clearTimeout(nap); nap = 0; }
    raf = requestAnimationFrame(frame);
  }
  canvas.addEventListener('pointerdown', e => { moved = false; if (opts.touch === false && e.pointerType !== 'mouse') return; drag = { x: e.clientX, y: e.clientY, yaw, lock: e.pointerType === 'mouse' }; if (drag.lock) canvas.setPointerCapture(e.pointerId); });
  canvas.addEventListener('pointermove', e => { if (!drag) return; const dx = e.clientX - drag.x, dy = e.clientY - drag.y; if (!drag.lock) { if (Math.abs(dx) < 8 || Math.abs(dy) > Math.abs(dx)) return; drag.lock = true; } moved = true; const ny = drag.yaw + dx * .008; vel = ny - yaw; yaw = ny; if (reduce) draw(); else kick(); });
  const up = () => { drag = null; kick(); };
  canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up);
  canvas.style.touchAction = 'pan-y';
  // a drag is not a tap: the gallery under the canvas opens the full-screen picture only on a real tap
  canvas.addEventListener('click', e => { if (moved && e.isTrusted) { e.stopPropagation(); e.preventDefault(); } }, true);
  let onScreen = true, resting = false;
  const vis = () => { if (!visible) stir(); visible = onScreen && !document.hidden && !resting; last = 0; chain = false; kick(); }, rs = () => { if (!ro) box(canvas.clientWidth, canvas.clientHeight); if (reduce) draw(); };
  /** Everything the bolt listens to and asks for, let go (stopped, lost, or a program that would not link). */
  const quit = () => { cancelAnimationFrame(raf); raf = 0; if (woke) clearTimeout(woke); woke = 0; if (nap) clearTimeout(nap); nap = 0; io?.disconnect(); ro?.disconnect(); removeEventListener('scroll', onScroll); document.removeEventListener('visibilitychange', vis); removeEventListener('resize', rs); armed(); };
  // a lost context gives the picture back (the callers listen for 'bolt-lost'); a context the bolt let go itself does not
  canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); if (stopped) return; dead = true; quit(); canvas.dispatchEvent(new CustomEvent('bolt-lost')); });
  const fail = () => { stopped = dead = true; quit(); canvas.dispatchEvent(new CustomEvent('bolt-lost')); g.getExtension('WEBGL_lose_context')?.loseContext(); };
  /** Whether the program linked: asked once a frame without waiting for the graphics process (KHR_parallel_shader_compile;
   * the blocking read cost 61 ms on a first visit), or a frame later, when the link has mostly run, where that is missing. */
  const linked = (par: KHR_parallel_shader_compile | null) => new Promise<boolean>(res => {
    const poll = () => {
      if (dead || g.isContextLost()) return res(false);
      if (par && !g.getProgramParameter(pr, par.COMPLETION_STATUS_KHR)) { requestAnimationFrame(poll); return; }
      res(!!g.getProgramParameter(pr, g.LINK_STATUS));
    };
    requestAnimationFrame(poll);
  });
  const start = async () => {
    await breath(); if (dead) return;
    let t = performance.now(); const lap = () => { const n = performance.now(); work += n - t; t = n; };
    // (a) the program; both extensions are asked for here, once
    const par = g.getExtension('KHR_parallel_shader_compile');
    aniso = g.getExtension('EXT_texture_filter_anisotropic');
    const sh = (t: number, s: string) => { const o = g.createShader(t)!; g.shaderSource(o, s); g.compileShader(o); return o; };
    pr = g.createProgram()!; g.attachShader(pr, sh(g.VERTEX_SHADER, VS)); g.attachShader(pr, sh(g.FRAGMENT_SHADER, FS)); g.linkProgram(pr); g.flush(); lap();
    const ok = await linked(par);
    if (dead) return;
    if (!ok) return fail();                                         // the picture comes back, as on a lost context
    await breath(); if (dead) return;
    // (b) the mesh, worked out in a task of its own (script only, the longest piece on a slow phone after the context)
    t = performance.now(); m = mesh(tileW, tileL, opts.flap ?? 24); lap();
    await breath(); if (dead) return;
    t = performance.now();
    // (c) its buffers and attributes, then the observers; the canvas is sized in a task of its own once the box is known
    // (box, above), and the start is complete after that
    g.useProgram(pr); g.uniform1i(g.getUniformLocation(pr, 'uTex2'), 1);     // the cloth being covered, during a wind-on
    const vb = g.createBuffer(); g.bindBuffer(g.ARRAY_BUFFER, vb); g.bufferData(g.ARRAY_BUFFER, m.v, g.STATIC_DRAW);
    const ib = g.createBuffer(); g.bindBuffer(g.ELEMENT_ARRAY_BUFFER, ib); g.bufferData(g.ELEMENT_ARRAY_BUFFER, m.idx, g.STATIC_DRAW);
    const at = (n: string, size: number, off: number) => { const l = g.getAttribLocation(pr, n); g.enableVertexAttribArray(l); g.vertexAttribPointer(l, size, g.FLOAT, false, 36, off); };
    at('aP', 3, 0); at('aN', 3, 12); at('aUV', 2, 24); at('aK', 1, 32);
    g.enable(g.DEPTH_TEST); g.enable(g.BLEND); g.blendFunc(g.ONE, g.ONE_MINUS_SRC_ALPHA); g.clearColor(0, 0, 0, 0);
    ro = typeof ResizeObserver === 'function' ? new ResizeObserver(() => box(canvas.clientWidth, canvas.clientHeight)) : null;
    if (ro) ro.observe(canvas); else box(canvas.clientWidth, canvas.clientHeight);
    io = new IntersectionObserver(es => { if (!onScreen) stir(); onScreen = es[es.length - 1].isIntersecting; visible = onScreen && !document.hidden && !resting; last = 0; chain = false; kick(); }, { threshold: .2 }); io.observe(canvas);
    addEventListener('scroll', onScroll, { passive: true });
    document.addEventListener('visibilitychange', vis); addEventListener('resize', rs);
    lap(); if (!opts.force && work > SLOW_START_MS) slowly();
  };
  start().catch(() => { if (!dead) fail(); });
  return { redraw() { draw(); },
    warm(tile, tw, th) { if (tw && th) sized(tile, tw, th); void cloth(tile, false).catch(() => undefined); },
    has(tile) { const c = cloths.get(tile); return !!c && !(c instanceof Promise); },
    retile(tile, tw, th, look, onReady) { sized(tile, tw, th); wear(tile, () => { rep = [tileL / (tw / BOLT_PX_PER_CM), tileW / (th / BOLT_PX_PER_CM)]; if (look) lookN = LOOKS[look] ?? 0; stale = true; quickUntil = performance.now() + (probe.length < SLOW_FRAMES ? 600 : 0); draw(); onReady?.(); }); },
    rest(on) { if (!on && resting) stir(); resting = on; visible = onScreen && !document.hidden && !resting; last = 0; chain = false; kick(); },
    // the spin left by a drag slows by 6 % a frame, so a push of rad * .06 carries the bolt rad further before it settles back
    turn(rad) { if (reduce) { yaw += rad; draw(); return; } stir(); vel += rad * .06; kick(); },
    home() { vel = 0; if (reduce || freed) { yaw = opts.yaw ?? 0; draw(); } else kick(); },
    free(on) { freed = on; kick(); },
    split(tile, tw = 0, th = 0, x = 0) {
      splitWant = tile || '';
      if (!tile) { if (other) { other = null; splitX = 99; stale = true; if (reduce) draw(); else kick(); } return; }
      const at = Math.max(-LX / 2, Math.min(LX / 2, x));
      if (other && wantOther === tile) { splitX = at; stale = true; if (reduce) draw(); else kick(); return; }
      if (tw && th) sized(tile, tw, th);
      void cloth(tile).then(c => { if (dead || splitWant !== tile) return;
        prev = null; other = c; wantOther = tile; otherRep = [tileL / ((tw || 400) / BOLT_PX_PER_CM), tileW / ((th || 400) / BOLT_PX_PER_CM)]; splitX = at;
        g.activeTexture(g.TEXTURE1); g.bindTexture(g.TEXTURE_2D, c.tex); g.activeTexture(g.TEXTURE0); stale = true; if (reduce) draw(); else { quickUntil = performance.now() + 300; kick(); } }, () => undefined);
    },
    light(deg) { lampTo = Math.max(-70, Math.min(70, deg)) * Math.PI / 180; if (reduce) { lamp = lampTo; stale = true; draw(); } else kick(); },
    stop() { if (stopped) return; stopped = dead = true; quit(); g.getExtension('WEBGL_lose_context')?.loseContext(); } };
}
