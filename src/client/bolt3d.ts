// The fabric bolt as a real 3D object (final test, 22 Dec 2026, owner's point 2: « far more 3D, smooth on phones »).
// Plain WebGL 1, no library: one program, two draw calls. The colour's own seamless tile (TILE_PX_PER_CM, the same file
// the dress form wears) is wrapped around the bolt at its real size and runs on into a length unrolled on the table,
// so the print's scale is the true one. Matte, satin and velvet catch the light their own way.
// Budget rules (tests/bolt3d.test.ts): it starts only when its slide is on screen, pauses off screen and in a hidden tab,
// steps its resolution down under load (never below 1.25), draws one still frame for reduced motion, and is not
// started at all with Save-Data or without WebGL: the product picture under it stays as it is in every such case.
// A drag turns it (mouse: always; touch: only a mostly sideways drag, so the page still scrolls and the gallery still swipes
// from its edges); a tap goes through to the gallery, which opens the picture full screen.
export type BoltLook = 'matte' | 'satin' | 'velvet';
export interface BoltOpts { tile: string; tileW: number; tileH: number; look?: BoltLook; flap?: number; yaw?: number; sheen?: number; onReady?: () => void;
  /** false: a finger never turns the bolt (the home panel keeps its swipe to the next fabric); the mouse still does */ touch?: boolean;
  /** how far the resting bolt sways, in radians (0.22 when unset) */ sway?: number }
/** A mounted bolt. `retile` puts another colour's cloth on the same bolt (one WebGL context for a whole rotation of fabrics);
 * `rest` stops and starts its frames (the home panel rests it while a sewing idea covers it). */
export interface Bolt { stop(): void; redraw(): void; retile(tile: string, tileW: number, tileH: number, look?: BoltLook, onReady?: () => void): void;
  /** fetch and upload a tile ahead of its turn, at a quiet moment */ warm(tile: string): void; rest(on: boolean): void }
/** The tile's pixels per centimetre (src/core/tryon.ts TILE_PX_PER_CM; kept as a number here so the module stands alone). */
export const BOLT_PX_PER_CM = 20;
/** May this visitor's device run the 3D bolt? (No WebGL check here: mounting returns null without it.) */
export const boltAllowed = (w: { navigator?: { connection?: { saveData?: boolean } } } = window as never) => !w.navigator?.connection?.saveData;
const VS = `attribute vec3 aP; attribute vec3 aN; attribute vec2 aUV; attribute float aK;
uniform mat4 uPV; uniform float uYaw, uT, uMove, uFlap;
varying vec2 vUV; varying vec3 vN, vW; varying float vK, vD; varying vec2 vL;
void main(){
  vec3 p=aP, n=aN; vD=0.;
  if(aK>1.5&&aK<2.5){ // the unrolled length: slow ripples that grow away from the bolt
    float d=clamp((-5.5-p.y)/uFlap,0.,1.), r=smoothstep(0.,1.,d); vD=d;
    float ph=p.x*.21+uT*.9*uMove, ph2=p.y*.33-uT*.6*uMove;
    float a1=1.1*r, a2=.5*r;
    p.z+=a1*(.5+.5*sin(ph+d*5.))+a2*(.5+.5*sin(ph2));
    n=normalize(vec3(-a1*.5*.21*cos(ph+d*5.), -a2*.5*.33*cos(ph2), 1.));
  }
  float c=cos(uYaw), s=sin(uYaw);
  vec3 w=vec3(c*p.x-s*p.y, s*p.x+c*p.y, p.z);
  vN=vec3(c*n.x-s*n.y, s*n.x+c*n.y, n.z); vW=w; vUV=aUV; vK=aK; vL=p.xy;
  gl_Position=uPV*vec4(w,1.);
}`;
const FS = `precision mediump float;
uniform sampler2D uTex; uniform vec3 uCam, uAvg; uniform vec2 uRep; uniform float uLook, uSheen;
varying vec2 vUV; varying vec3 vN, vW; varying float vK, vD; varying vec2 vL;
vec3 lin(vec3 c){return c*c;} vec3 srgb(vec3 c){return sqrt(max(c,0.));}
void main(){
  if(vK>2.5){ // the table shadow: soft, under the bolt
    vec2 q=abs(vL)-vec2(21.,8.5); float d=length(max(q,0.))+min(max(q.x,q.y),0.);
    float a=.34*(1.-smoothstep(-3.,9.,d));
    gl_FragColor=vec4(vec3(.16,.09,.08)*a,a); return;
  }
  vec3 n=normalize(vN), v=normalize(uCam-vW);
  vec3 L=normalize(vec3(-.35,-.45,.82)), L2=normalize(vec3(.7,.2,.5));
  vec3 base;
  if(vK>.5&&vK<1.5){ // the bolt's ends: the folded layers of the same cloth
    float d=vUV.x; float ring=.5+.5*sin(d*26.);
    base=lin(uAvg)*(.55+.4*ring); if(d<.35) base=vec3(.56,.47,.36);
  } else base=lin(texture2D(uTex,vUV*uRep).rgb);
  float nl=dot(n,L), wrap=max((nl+.35)/1.35,0.), fill=max(dot(n,L2),0.)*.22;
  float amb=.34+.16*n.z;
  vec3 col=base*(amb+wrap*.86+fill);
  vec3 h=normalize(L+v); float nh=max(dot(n,h),0.), rim=pow(1.-max(dot(n,v),0.),3.);
  if(uLook<.5){ col+=base*rim*.12; }                                            // matte
  else if(uLook<1.5){ float st=pow(nh,18.); col=base*(amb*.82+wrap*.74+fill)+(base*.7+.3)*st*.75*uSheen+base*pow(nh,4.)*.35+base*rim*.2; } // satin
  else { float gr=pow(1.-max(dot(n,v),0.),1.6); col=base*(amb*.62+wrap*.5+fill*.6)+(base*1.9+.015)*gr*.95*uSheen+base*pow(1.-abs(nl),3.)*.3; } // velvet pile
  float ao=vK<.5? smoothstep(-.2,2.2,vW.z)*.3+.7 : 1.;
  if(vK>1.5) ao=.5+.5*smoothstep(0.,.3,vD);
  gl_FragColor=vec4(srgb(col*ao),1.);
}`;
const LX = 44, D = 20, T = 9, R = T / 2, A = D / 2 - R, P = 4 * A + 2 * Math.PI * R;
/** A point of the bolt's section: s = distance around it in cm, from the top back edge, going over the front. */
function section(s: number): number[] {
  s = ((s % P) + P) % P;
  if (s < 2 * A) return [A - s, T, 0, 1];                                   // top, back to front (y from +A to -A)
  s -= 2 * A;
  if (s < Math.PI * R) { const a = s / R; return [-A - R * Math.sin(a), R + R * Math.cos(a), -Math.sin(a), Math.cos(a)]; } // front round
  s -= Math.PI * R;
  if (s < 2 * A) return [-A + s, 0, 0, -1];                                 // underside
  s -= 2 * A; const a = s / R;
  return [A + R * Math.sin(a), R - R * Math.cos(a), Math.sin(a), -Math.cos(a)]; // back round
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
  // the ends (kind 1): u = distance to the core, for the layers
  for (const sx of [-1, 1]) {
    const ring: number[] = [];
    for (let i = 0; i <= NS; i++) { const [y, z] = section(i / NS * P); const cy = Math.max(-A, Math.min(A, y)); ring.push(push(sx * LX / 2, y, z, sx, 0, 0, Math.hypot(y - cy, z - R), 0, 1)); }
    // fan from the core segment: two centres keep the layers straight along the flat part
    const cl = push(sx * LX / 2, -A, R, sx, 0, 0, 0, 0, 1), cr = push(sx * LX / 2, A, R, sx, 0, 0, 0, 0, 1);
    for (let i = 0; i < NS; i++) { const [y] = section((i + .5) / NS * P); const c = y < -A ? cl : y > A ? cr : null; if (c !== null) idx.push(c, ring[i], ring[i + 1]); else { const [ya] = section(i / NS * P), [yb] = section((i + 1) / NS * P); const pa = push(sx * LX / 2, ya, R, sx, 0, 0, 0, 0, 1), pb = push(sx * LX / 2, yb, R, sx, 0, 0, 0, 0, 1); quad(pa, ring[i], ring[i + 1], pb); } }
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

/** Mount a bolt on a canvas; null when WebGL is not there. `stop()` frees it (a colour change mounts a new one). */
export function bolt3d(canvas: HTMLCanvasElement, opts: BoltOpts): Bolt | null {
  let gl: WebGLRenderingContext | null = null;
  try { gl = canvas.getContext('webgl', { alpha: true, antialias: true, premultipliedAlpha: true, powerPreference: 'low-power' }); } catch { /* none */ }
  if (!gl) return null;
  const g = gl;
  const sh = (t: number, s: string) => { const o = g.createShader(t)!; g.shaderSource(o, s); g.compileShader(o); return o; };
  const pr = g.createProgram()!; g.attachShader(pr, sh(g.VERTEX_SHADER, VS)); g.attachShader(pr, sh(g.FRAGMENT_SHADER, FS)); g.linkProgram(pr);
  if (!g.getProgramParameter(pr, g.LINK_STATUS)) return null;
  g.useProgram(pr);
  // uniform places are asked once: asking on every frame is a round trip to the graphics process (measured 23 Dec 2026:
  // long tasks on a slowed phone profile)
  const places = new Map<string, WebGLUniformLocation | null>();
  const U = (n: string) => { if (!places.has(n)) places.set(n, g.getUniformLocation(pr, n)); return places.get(n)!; };
  const tileW = opts.tileH / BOLT_PX_PER_CM, tileL = opts.tileW / BOLT_PX_PER_CM;               // cm: image rows across the width, columns along the length
  const m = mesh(tileW, tileL, opts.flap ?? 24);
  const vb = g.createBuffer(); g.bindBuffer(g.ARRAY_BUFFER, vb); g.bufferData(g.ARRAY_BUFFER, m.v, g.STATIC_DRAW);
  const ib = g.createBuffer(); g.bindBuffer(g.ELEMENT_ARRAY_BUFFER, ib); g.bufferData(g.ELEMENT_ARRAY_BUFFER, m.idx, g.STATIC_DRAW);
  const at = (n: string, size: number, off: number) => { const l = g.getAttribLocation(pr, n); g.enableVertexAttribArray(l); g.vertexAttribPointer(l, size, g.FLOAT, false, 36, off); };
  at('aP', 3, 0); at('aN', 3, 12); at('aUV', 2, 24); at('aK', 1, 32);
  g.enable(g.DEPTH_TEST); g.enable(g.BLEND); g.blendFunc(g.ONE, g.ONE_MINUS_SRC_ALPHA); g.clearColor(0, 0, 0, 0);
  // one texture per tile, kept for the tiles of a rotation (at most 8: about 1.4 MB of graphics memory each)
  type Cloth = { tex: WebGLTexture; avg: number[] };
  const cloths = new Map<string, Cloth | Promise<Cloth>>();
  let ready = false, avg = [.5, .5, .5];
  let rep = [1, 1], want = 0;
  // A tile is decoded and brought to 512 x 512 off the main thread where the browser can (createImageBitmap), and its mean
  // colour is read from an 8 x 8 copy: putting the next colour on the bolt must not cost a long task on a slow phone.
  const S = 512;
  const cloth = (src: string): Promise<Cloth> => {
    const had = cloths.get(src);
    if (had) return Promise.resolve(had);
    // fetched as a blob and decoded straight to a 512 x 512 bitmap, all off the main thread (createImageBitmap of an
    // <img> decodes on the main thread: 70 ms tasks per tile on a slowed phone); an <img> and a canvas where that fails
    const viaImg = () => new Promise<TexImageSource>((res, rej) => {
      const img = new Image(); img.decoding = 'async'; img.onerror = () => rej(new Error('tile'));
      img.onload = () => { const c = document.createElement('canvas'); c.width = c.height = S; c.getContext('2d')!.drawImage(img, 0, 0, S, S); res(c); };
      img.src = src;
    });
    const made = (typeof createImageBitmap === 'function' && typeof fetch === 'function'
      ? fetch(src).then(r => r.ok ? r.blob() : Promise.reject(new Error('tile'))).then(b => createImageBitmap(b, { resizeWidth: S, resizeHeight: S, resizeQuality: 'medium' })).catch(viaImg)
      : viaImg()
    ).then(pic => { if (dead) throw new Error('stopped'); const c = put(pic); cloths.set(src, c); return c; }, e => { cloths.delete(src); throw e; });
    cloths.set(src, made);
    if (cloths.size > 8) for (const [k, c] of cloths) { if (k !== src && k !== nowSrc && !(c instanceof Promise)) { g.deleteTexture(c.tex); cloths.delete(k); break; } }
    return made;
  };
  const put = (pic: TexImageSource): Cloth => {
    const c = document.createElement('canvas'); c.width = c.height = 8; const cx = c.getContext('2d', { willReadFrequently: true })!; cx.drawImage(pic as CanvasImageSource, 0, 0, 8, 8);
    const d = cx.getImageData(0, 0, 8, 8).data; let r = 0, gg = 0, b = 0; for (let i = 0; i < d.length; i += 4) { r += d[i]; gg += d[i + 1]; b += d[i + 2]; } const k = d.length / 4 * 255;
    const tex = g.createTexture()!;
    g.bindTexture(g.TEXTURE_2D, tex); g.texImage2D(g.TEXTURE_2D, 0, g.RGB, g.RGB, g.UNSIGNED_BYTE, pic); g.generateMipmap(g.TEXTURE_2D);
    g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MIN_FILTER, g.LINEAR_MIPMAP_LINEAR);
    const ext = g.getExtension('EXT_texture_filter_anisotropic'); if (ext) g.texParameterf(g.TEXTURE_2D, ext.TEXTURE_MAX_ANISOTROPY_EXT, 4);
    if (now) g.bindTexture(g.TEXTURE_2D, now.tex);
    return { tex, avg: [r / k, gg / k, b / k] };
  };
  let now: Cloth | null = null, nowSrc = '';
  const wear = (src: string, then: () => void) => { const mine = ++want; cloth(src).then(c => { if (dead || mine !== want) return; now = c; nowSrc = src; avg = c.avg; g.bindTexture(g.TEXTURE_2D, c.tex); ready = true; then(); }, () => undefined); };
  const LOOKS = { matte: 0, satin: 1, velvet: 2 };
  let lookN = LOOKS[opts.look || 'matte'] ?? 0;
  wear(opts.tile, () => { draw(); opts.onReady?.(); });
  const cam = [-44, -64, 46], tgt = [0, -7, 3.5];
  let yaw = opts.yaw ?? 0, vel = 0, drag: { x: number; y: number; yaw: number; lock: boolean } | null = null, dead = false, moved = false, t0 = performance.now(), raf = 0, visible = true, last = 0;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let dpr = Math.min(devicePixelRatio || 1, 2), slow = 0;
  // the box is read when it changes, not on every frame (a read of clientWidth can force a layout)
  let boxW = canvas.clientWidth, boxH = canvas.clientHeight, pv: Float32Array | null = null, pvFor = '';
  const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(() => { boxW = canvas.clientWidth; boxH = canvas.clientHeight; if (reduce) draw(); }) : null; ro?.observe(canvas);
  const size = () => { const w = Math.max(1, Math.round(boxW * dpr)), h = Math.max(1, Math.round(boxH * dpr)); if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; g.viewport(0, 0, w, h); } };
  function draw() {
    if (!ready) return; size();
    const key = canvas.width + 'x' + canvas.height;
    if (!pv || pvFor !== key) { const asp = canvas.width / canvas.height; pv = new Float32Array(mul(persp(asp < .9 ? .9 : .66, asp, 5, 400), look(cam, tgt))); pvFor = key; g.viewport(0, 0, canvas.width, canvas.height); }
    g.clear(g.COLOR_BUFFER_BIT | g.DEPTH_BUFFER_BIT);
    g.uniformMatrix4fv(U('uPV'), false, pv); g.uniform1f(U('uYaw'), yaw); g.uniform1f(U('uT'), (performance.now() - t0) / 1000); g.uniform1f(U('uMove'), reduce ? 0 : 1); g.uniform1f(U('uFlap'), opts.flap ?? 24);
    g.uniform3fv(U('uCam'), cam); g.uniform3fv(U('uAvg'), avg); g.uniform2f(U('uRep'), rep[0], rep[1]); g.uniform1f(U('uLook'), lookN); g.uniform1f(U('uSheen'), opts.sheen ?? 1);
    g.depthMask(false); g.drawElements(g.TRIANGLES, 6, g.UNSIGNED_SHORT, 0); g.depthMask(true);
    g.drawElements(g.TRIANGLES, m.idx.length - 6, g.UNSIGNED_SHORT, 12);
  }
  function frame(now: number) {
    raf = 0; if (!visible || dead) return;
    const dt = Math.min(50, now - (last || now)); last = now;
    if (dt > 34) { if (++slow > 20 && dpr > 1.25) { dpr = Math.max(1.25, dpr - .25); slow = 0; } } else slow = Math.max(0, slow - 1);
    if (!drag) { yaw += vel; vel *= .94; if (Math.abs(vel) < .0004) { vel = 0; yaw += (Math.sin((now - t0) / 2600) * (opts.sway ?? .22) + (opts.yaw ?? 0) - yaw) * .02; } }
    // while the page scrolls the bolt holds its pose: the scroll gets the whole frame (it moves again 160 ms after)
    if (now >= holdUntil || drag) draw(); if (!reduce) raf = requestAnimationFrame(frame);
  }
  let holdUntil = 0;
  const onScroll = () => { holdUntil = performance.now() + 160; };
  addEventListener('scroll', onScroll, { passive: true });
  const kick = () => { if (!raf && visible && !dead) raf = requestAnimationFrame(frame); };
  canvas.addEventListener('pointerdown', e => { moved = false; if (opts.touch === false && e.pointerType !== 'mouse') return; drag = { x: e.clientX, y: e.clientY, yaw, lock: e.pointerType === 'mouse' }; if (drag.lock) canvas.setPointerCapture(e.pointerId); });
  canvas.addEventListener('pointermove', e => { if (!drag) return; const dx = e.clientX - drag.x, dy = e.clientY - drag.y; if (!drag.lock) { if (Math.abs(dx) < 8 || Math.abs(dy) > Math.abs(dx)) return; drag.lock = true; } moved = true; const ny = drag.yaw + dx * .008; vel = ny - yaw; yaw = ny; if (reduce) draw(); });
  const up = () => { drag = null; kick(); };
  canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up);
  canvas.style.touchAction = 'pan-y';
  // a drag is not a tap: the gallery under the canvas opens the full-screen picture only on a real tap
  canvas.addEventListener('click', e => { if (moved) { e.stopPropagation(); e.preventDefault(); } }, true);
  canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); dead = true; canvas.dispatchEvent(new CustomEvent('bolt-lost')); });
  let onScreen = true, resting = false;
  const io = new IntersectionObserver(es => { onScreen = es[es.length - 1].isIntersecting; visible = onScreen && !document.hidden && !resting; last = 0; kick(); }, { threshold: .2 }); io.observe(canvas);
  const vis = () => { visible = onScreen && !document.hidden && !resting; last = 0; kick(); }, rs = () => { if (reduce) draw(); };
  document.addEventListener('visibilitychange', vis); addEventListener('resize', rs);
  kick();
  return { redraw: draw,
    warm(tile) { void cloth(tile).catch(() => undefined); },
    retile(tile, tw, th, look, onReady) { wear(tile, () => { rep = [tileL / (tw / BOLT_PX_PER_CM), tileW / (th / BOLT_PX_PER_CM)]; if (look) lookN = LOOKS[look] ?? 0; draw(); onReady?.(); }); },
    rest(on) { resting = on; visible = onScreen && !document.hidden && !resting; last = 0; kick(); },
    stop() { dead = true; cancelAnimationFrame(raf); io.disconnect(); ro?.disconnect(); removeEventListener('scroll', onScroll); document.removeEventListener('visibilitychange', vis); removeEventListener('resize', rs); g.getExtension('WEBGL_lose_context')?.loseContext(); } };
}
