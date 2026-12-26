// Original, procedurally drawn demo swatches (no photographs, no third-party artwork). The image shows
// about 20 x 20 cm of fabric: 20 px = 1 cm. The motif tile is seamless so the 3D studio can repeat it.
export interface SwatchSpec { id: string; pattern: string; type: string; hex: string; hex2?: string; scaleCm: number; sheen: number; opacity: string }
const PX = 20;
function rnd(seed: string) {
  let h = 1779033703 ^ seed.length;
  for (const c of seed) { h = Math.imul(h ^ c.charCodeAt(0), 3432918353); h = (h << 13) | (h >>> 19); }
  return () => { h = Math.imul(h ^ (h >>> 16), 2246822507); h = Math.imul(h ^ (h >>> 13), 3266489909); return ((h ^= h >>> 16) >>> 0) / 4294967296; };
}
export function shade(hex: string, amt: number): string {
  const n = parseInt(hex.slice(1), 16), t = amt < 0 ? 0 : 255, a = Math.abs(amt);
  const c = [n >> 16, (n >> 8) & 255, n & 255].map(v => Math.round(v + (t - v) * a));
  return `#${c.map(v => v.toString(16).padStart(2, '0')).join('')}`;
}
const f1 = (n: number) => Math.round(n * 10) / 10;
// tile sizes that divide 400, so the swatch repeats without seams (used as a 3D texture)
const snap = (n: number) => [8, 10, 16, 20, 25, 40, 50, 80, 100, 200, 400].reduce((b, x) => (Math.abs(x - n) < Math.abs(b - n) ? x : b));
function scatter(T: number, count: number, r: number, rand: () => number, draw: (x: number, y: number, rot: number, s: number) => string): string {
  let out = '';
  for (let i = 0; i < count; i++) {
    const x = rand() * T, y = rand() * T, rot = Math.round(rand() * 360), s = 0.75 + rand() * 0.5;
    for (const dx of [-T, 0, T]) for (const dy of [-T, 0, T]) {
      const X = x + dx, Y = y + dy;
      if (X > -r && X < T + r && Y > -r && Y < T + r) out += draw(f1(X), f1(Y), rot, f1(s));
    }
  }
  return out;
}
/** Returns an SVG string. `size` is the rendered width in px. */
export function swatchSvg(s: SwatchSpec, size = 400): string {
  const rand = rnd(s.id), base = s.hex, ink = s.hex2 || shade(base, -0.45);
  const scale = Math.max(0.4, s.scaleCm || 1) * PX;
  let T = 200, defs = '', motif = '';
  const leaf = shade(ink === base ? '#5E6E52' : '#6E7F5A', 0);
  switch (s.pattern) {
    case 'floral': {
      const r = scale / 2;
      defs += `<g id="fl"><g fill="${ink}">${[0, 72, 144, 216, 288].map(a => `<ellipse cx="0" cy="${f1(-r * 0.55)}" rx="${f1(r * 0.32)}" ry="${f1(r * 0.55)}" transform="rotate(${a})"/>`).join('')}</g><circle r="${f1(r * 0.2)}" fill="${shade(ink === base ? '#B08A3E' : ink, 0.55)}"/><ellipse cx="${f1(r * 1.1)}" cy="${f1(r * 0.5)}" rx="${f1(r * 0.42)}" ry="${f1(r * 0.16)}" fill="${leaf}" opacity=".85" transform="rotate(25)"/></g>`;
      T = snap(Math.max(160, Math.round(scale * 5)));
      motif = scatter(T, Math.max(5, Math.round((T * T) / (scale * scale * 6))), r * 1.6, rand, (x, y, rot, k) => `<use href="#fl" transform="translate(${x} ${y}) rotate(${rot}) scale(${k})"/>`);
      break;
    }
    case 'dots': {
      T = snap(Math.max(28, scale * 3.2)); const g = T / 2;
      motif = `<circle cx="${g / 2}" cy="${g / 2}" r="${f1(scale * 0.22)}" fill="${ink}"/><circle cx="${g * 1.5}" cy="${g * 1.5}" r="${f1(scale * 0.22)}" fill="${ink}"/>`;
      break;
    }
    case 'stripe': {
      T = snap(Math.max(12, Math.round(scale * 2)));
      motif = `<rect width="${T / 2}" height="${T}" fill="${ink}"/>`;
      break;
    }
    case 'check': {
      T = snap(Math.max(8, Math.round(scale * 2)));
      motif = `<rect width="${T / 2}" height="${T}" fill="${ink}" opacity=".5"/><rect width="${T}" height="${T / 2}" fill="${ink}" opacity=".5"/>`;
      break;
    }
    case 'geometric': {
      T = snap(Math.max(40, Math.round(scale * 2)));
      motif = `<path d="M${T / 2} 0L${T} ${T / 2}L${T / 2} ${T}L0 ${T / 2}Z" fill="none" stroke="${ink}" stroke-width="${f1(T / 14)}"/><circle cx="${T / 2}" cy="${T / 2}" r="${f1(T / 10)}" fill="${ink}"/>`;
      break;
    }
    case 'embroidered': {
      const r = Math.max(6, scale / 3); T = snap(Math.round(r * 9));
      defs += `<g id="ey">${[0, 60, 120, 180, 240, 300].map(a => `<ellipse cx="0" cy="${f1(-r * 1.3)}" rx="${f1(r * 0.38)}" ry="${f1(r * 0.62)}" transform="rotate(${a})"/>`).join('')}<circle r="${f1(r * 0.45)}"/></g>`;
      motif = scatter(T, 3, r * 2.2, rand, (x, y, rot) => `<use href="#ey" transform="translate(${x} ${y}) rotate(${rot})" fill="${shade(base, -0.28)}" stroke="${shade(base, -0.4)}" stroke-width="1.2"/>`);
      break;
    }
    case 'lace': {
      T = 50;
      motif = `<rect width="50" height="50" fill="${shade(base, -0.55)}" opacity=".35"/><g fill="none" stroke="${base}" stroke-width="1.5">${[0, 1, 2, 3].map(i => `<circle cx="${(i % 2) * 25 + 12.5}" cy="${Math.floor(i / 2) * 25 + 12.5}" r="11"/>`).join('')}<path d="M25 0V50M0 25H50"/></g><g fill="${base}">${[0, 1, 2, 3].map(i => `<circle cx="${(i % 2) * 25 + 12.5}" cy="${Math.floor(i / 2) * 25 + 12.5}" r="3.5"/>`).join('')}</g>`;
      break;
    }
  }
  const weave =
    s.type.includes('denim') || s.type.includes('twill') ? `<path d="M0 8L8 0M-1 1L1-1M7 9L9 7" stroke="${shade(base, 0.35)}" stroke-width="1.1" opacity=".55"/>`
    : s.type.includes('jersey') || s.type.includes('terry') ? `<path d="M0 0L4 6L8 0" fill="none" stroke="${shade(base, -0.2)}" stroke-width=".8" opacity=".45"/>`
    : s.type.includes('corduroy') ? `<rect width="4" height="8" fill="${shade(base, -0.22)}" opacity=".6"/>`
    : s.type.includes('velvet') || s.type.includes('coating') ? ''
    : `<path d="M0 .5H8M.5 0V8" stroke="${shade(base, -0.25)}" stroke-width=".5" opacity=".16"/>`;
  const sheen = s.sheen >= 2
    ? `<rect width="400" height="400" fill="url(#sh)"/>` : '';
  const sheer = s.opacity === 'sheer' ? `<rect width="400" height="400" fill="#fff" opacity=".18"/>` : '';
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 400" width="${size}" height="${size}"><defs>${defs}` +
    `<pattern id="m" width="${T}" height="${T}" patternUnits="userSpaceOnUse">${motif}</pattern>` +
    `<pattern id="w" width="8" height="8" patternUnits="userSpaceOnUse">${weave}</pattern>` +
    `<filter id="n" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency="${s.type.includes('linen') || s.type.includes('chambray') ? '0.9 0.06' : '0.8'}" numOctaves="2" stitchTiles="stitch" seed="${Math.floor(rand() * 99)}"/><feColorMatrix values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 ${s.type.includes('velvet') ? '.22' : '.14'} 0"/></filter>` +
    `<linearGradient id="sh" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset=".45" stop-color="#fff" stop-opacity="${s.sheen >= 3 ? '.32' : '.2'}"/><stop offset=".6" stop-color="#000" stop-opacity=".08"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>` +
    `</defs><rect width="400" height="400" fill="${base}"/>${motif ? '<rect width="400" height="400" fill="url(#m)"/>' : ''}` +
    `${weave ? '<rect width="400" height="400" fill="url(#w)"/>' : ''}<rect width="400" height="400" filter="url(#n)"/>${sheen}${sheer}</svg>`;
}
