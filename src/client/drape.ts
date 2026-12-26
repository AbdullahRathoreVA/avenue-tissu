// A real piece of fabric hanging from a rail, drawn with WebGL (no library, one draw call): pleats,
// a slow breeze, light and sheen that follow the folds, and a ripple where the visitor touches it.
// Textures are the catalogue's own swatches, so what moves is the fabric we sell. It pauses off screen
// and in hidden tabs, lowers its resolution on slow devices, and draws one still frame for reduced motion.
export interface DrapeFabric { src: string; sheen: number; velvet?: boolean }
export interface DrapeOpts { fabrics: DrapeFabric[]; start?: number; aspect?: number; rep?: number; auto?: number; onChange?(i: number): void; onReady?(): void }
export interface Drape { show(i: number): void; next(): void; prev(): void; index(): number; touch(): void }

const VS = `attribute vec2 aUV;
uniform float uT, uAsp, uWind; uniform vec3 uTouch; uniform mat4 uPV;
varying vec2 vUV; varying vec3 vN; varying vec3 vP;
float disp(vec2 q){
  float v=q.y, hang=pow(v,1.15);
  float pleat=sin(q.x*6.2832*3.4+.7)*(.045+.07*v)+sin(q.x*6.2832*7.1+1.3)*.011*v;
  float wave=sin(v*5.2-uT*1.25+q.x*2.6)*.045*hang*uWind;
  float gust=sin(uT*.71+q.x*3.1)*sin(uT*.37+1.)*.035*hang*uWind;
  vec2 d=q-uTouch.xy; d.x*=uAsp; float r=length(d), t=uTouch.z;
  float rip=exp(-r*5.5)*sin(r*30.-t*9.)*exp(-t*1.4)*.055;
  return pleat+wave+gust+rip;
}
vec3 pos(vec2 q){ float sway=sin(uT*.8)*.045*pow(q.y,1.6)*uWind; vec3 r=vec3((q.x-.5)*uAsp+sway,.5-q.y,disp(q)); return vec3(r.x,r.y*.99281+r.z*.11971,-r.y*.11971+r.z*.99281); }
void main(){
  vec3 p=pos(aUV); float e=.004;
  vec3 px=pos(aUV+vec2(e,0.))-p, py=pos(aUV+vec2(0.,e))-p;
  vN=normalize(cross(py,px)); vUV=aUV; vP=p;
  gl_Position=uPV*vec4(p,1.);
}`;
const FS = `precision mediump float;
uniform sampler2D uA,uB; uniform float uMix,uRep,uAspF,uSA,uSB,uVA,uVB,uCam;
varying vec2 vUV; varying vec3 vN; varying vec3 vP;
void main(){
  vec3 N=normalize(vN); if(!gl_FrontFacing) N=-N;
  vec3 V=normalize(vec3(0.,0.,uCam)-vP);
  vec2 t=vec2(vUV.x*uAspF,vUV.y)*uRep;
  float edge=uMix*1.35-.18, m=1.-smoothstep(edge-.09,edge+.09,vUV.x+.05*sin(vUV.y*9.+uMix*3.));
  vec3 base=mix(texture2D(uA,t).rgb,texture2D(uB,t).rgb,m);
  float s=mix(uSA,uSB,m), vel=mix(uVA,uVB,m);
  vec3 L1=normalize(vec3(-.8,.5,.6)), L2=normalize(vec3(.6,.1,.8)), H=normalize(L1+V);
  float d1=max(dot(N,L1),0.), d2=max(dot(N,L2),0.);
  float spec=pow(max(dot(N,H),0.),mix(10.,60.,s))*s*.6;
  float fres=pow(1.-max(dot(N,V),0.),2.);
  float ao=.8+.2*smoothstep(-.07,.07,vP.z);
  float hem=smoothstep(1.,.985,vUV.y);
  vec3 col=base*(.3+.78*d1+.22*d2)*ao+vec3(spec)+base*fres*(.1+.25*s+.55*vel);
  gl_FragColor=vec4(col*(.85+.15*hem),1.);
}`;

export async function drape(canvas: HTMLCanvasElement, o: DrapeOpts): Promise<Drape | null> {
  const gl = canvas.getContext('webgl', { antialias: true, alpha: true, premultipliedAlpha: true, powerPreference: 'low-power' }) as WebGLRenderingContext | null;
  if (!gl || !o.fabrics.length) return null;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const sh = (type: number, src: string) => { const s = gl.createShader(type)!; gl.shaderSource(s, src); gl.compileShader(s); return s; };
  const prog = gl.createProgram()!; gl.attachShader(prog, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(prog);
  // let the GPU driver compile in the background where it can, instead of freezing the page
  const par = gl.getExtension('KHR_parallel_shader_compile');
  if (par) for (let i = 0; i < 120 && !gl.getProgramParameter(prog, par.COMPLETION_STATUS_KHR); i++) await new Promise(r => requestAnimationFrame(r));
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) { console.warn('drape: 3D off', gl.getProgramInfoLog(prog)); return null; }
  gl.useProgram(prog);
  const U = (n: string) => gl.getUniformLocation(prog, n);
  // grid: finer on big screens; every vertex is just (u, v)
  const small = Math.min(innerWidth, innerHeight) < 700, NX = small ? 36 : 54, NY = small ? 48 : 72;
  const uv: number[] = [], idx: number[] = [];
  for (let y = 0; y <= NY; y++) for (let x = 0; x <= NX; x++) uv.push(x / NX, y / NY);
  for (let y = 0; y < NY; y++) for (let x = 0; x < NX; x++) { const a = y * (NX + 1) + x, b = a + NX + 1; idx.push(a, b, a + 1, a + 1, b, b + 1); }
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(uv), gl.STATIC_DRAW);
  const loc = gl.getAttribLocation(prog, 'aUV'); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(idx), gl.STATIC_DRAW);
  gl.enable(gl.DEPTH_TEST);

  const asp = o.aspect || .78, rep = o.rep || 2.3, CAM = 1.78;
  // textures: each swatch SVG rasterised once into a 512 px tile (seamless, so it repeats cleanly)
  const tex = new Map<number, Promise<WebGLTexture>>();
  const load = (i: number) => {
    if (!tex.has(i)) tex.set(i, new Promise<WebGLTexture>((ok, no) => {
      const img = new Image(); img.decoding = 'async';
      img.onload = () => {
        const c = document.createElement('canvas'); c.width = c.height = 512; c.getContext('2d')!.drawImage(img, 0, 0, 512, 512);
        const t = gl.createTexture()!; gl.bindTexture(gl.TEXTURE_2D, t);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, c);
        gl.generateMipmap(gl.TEXTURE_2D);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.MIRRORED_REPEAT); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.MIRRORED_REPEAT);
        ok(t);
      };
      img.onerror = no; img.src = o.fabrics[i].src;
    }));
    return tex.get(i)!;
  };
  let cur = Math.min(o.start || 0, o.fabrics.length - 1), nxt = cur, mix = 0, mixing = false, ta = await load(cur), tb = ta;
  const bind = () => {
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, ta); gl.uniform1i(U('uA'), 0);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, tb); gl.uniform1i(U('uB'), 1);
    const a = o.fabrics[cur], b = o.fabrics[nxt];
    gl.uniform1f(U('uSA'), a.sheen); gl.uniform1f(U('uSB'), b.sheen); gl.uniform1f(U('uVA'), a.velvet ? 1 : 0); gl.uniform1f(U('uVB'), b.velvet ? 1 : 0);
  };
  bind();
  gl.uniform1f(U('uAsp'), asp); gl.uniform1f(U('uAspF'), asp); gl.uniform1f(U('uRep'), rep); gl.uniform1f(U('uCam'), CAM); gl.uniform1f(U('uWind'), reduce ? 0 : 1);

  // camera: perspective looking at the cloth; resolution follows the element, capped for phones
  let dpr = Math.min(devicePixelRatio || 1, 2), W = 0, H = 0;
  const size = () => {
    const r = canvas.getBoundingClientRect(); W = Math.max(1, Math.round(r.width * dpr)); H = Math.max(1, Math.round(r.height * dpr));
    if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; }
    gl.viewport(0, 0, W, H);
    const f = 1 / Math.tan((35 * Math.PI / 180) / 2), a = W / H, n = .1, fa = 10;
    const P = [f / a, 0, 0, 0, 0, f, 0, 0, 0, 0, (fa + n) / (n - fa), -1, 0, 0, (2 * fa * n) / (n - fa), 0];
    P[14] += -CAM * P[10]; P[15] = CAM; // view = translate(0,0,-CAM) folded into the projection
    gl.uniformMatrix4fv(U('uPV'), false, new Float32Array(P));
  };
  size();
  new ResizeObserver(() => { size(); if (!running) frame(performance.now()); }).observe(canvas);

  // touch: unproject the pointer onto the cloth plane to get its (u, v)
  let touch = [.5, .5, 99];
  const point = (e: PointerEvent) => {
    const r = canvas.getBoundingClientRect(), x = ((e.clientX - r.left) / r.width) * 2 - 1, y = 1 - ((e.clientY - r.top) / r.height) * 2;
    const f = Math.tan((35 * Math.PI / 180) / 2), wx = x * f * (r.width / r.height) * CAM, wy = y * f * CAM;
    touch = [wx / asp + .5, .5 - wy, 0]; held = performance.now();
  };
  canvas.addEventListener('pointermove', e => { if (e.pointerType === 'mouse') point(e); });
  canvas.addEventListener('pointerdown', point);

  let t0 = performance.now(), last = t0, running = false, visible = true, held = 0, since = t0;
  const frames: number[] = [];
  const frame = (now: number) => {
    const dt = Math.min(.05, (now - last) / 1000); last = now;
    touch[2] += dt;
    if (mixing) { mix = Math.min(1, mix + dt / 1.1); if (mix >= 1) { mixing = false; cur = nxt; ta = tb; mix = 0; bind(); } }
    gl.uniform1f(U('uT'), reduce ? 2.0 : (now - t0) / 1000);
    gl.uniform3f(U('uTouch'), touch[0], touch[1], touch[2]);
    gl.uniform1f(U('uMix'), mix);
    gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.drawElements(gl.TRIANGLES, idx.length, gl.UNSIGNED_SHORT, 0);
  };
  const loop = (now: number) => {
    if (!running) return;
    frames.push(now - last); if (frames.length > 90) frames.shift();
    // a slow device keeps the motion but draws fewer pixels (never below 1.25x on sharp screens)
    if (frames.length === 90 && frames.reduce((a, b) => a + b, 0) / 90 > 24 && dpr > 1.25) { dpr = 1.25; frames.length = 0; size(); }
    if (o.auto && !mixing && now - since > o.auto && now - held > 8000) go(cur + 1);
    frame(now); requestAnimationFrame(loop);
  };
  const run = () => {
    const want = visible && !document.hidden && !reduce;
    if (want && !running) { running = true; last = performance.now(); requestAnimationFrame(loop); }
    if (!want) running = false;
  };
  const go = (i: number) => {
    const n = o.fabrics.length, j = ((i % n) + n) % n;
    if (j === cur || mixing) return;
    since = performance.now();
    load(j).then(t => { nxt = j; tb = t; bind(); mix = 0; mixing = true; o.onChange?.(j); if (!running) { mix = 1; frame(performance.now()); frame(performance.now()); } }).catch(() => { since = performance.now(); });
    load(j + 1 < n ? j + 1 : 0);
  };
  new IntersectionObserver(([e]) => { visible = e.isIntersecting; run(); }).observe(canvas);
  document.addEventListener('visibilitychange', run);
  frame(performance.now()); o.onReady?.(); run();
  if (o.fabrics.length > 1) load((cur + 1) % o.fabrics.length);
  return { show: go, next: () => { held = performance.now(); go(cur + 1); }, prev: () => { held = performance.now(); go(cur - 1); }, index: () => (mixing ? nxt : cur), touch: () => { held = performance.now(); } };
}
