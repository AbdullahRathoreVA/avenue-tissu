// Colour maths for search, visual similarity and colour families (CIELAB, D65).
export type Lab = [number, number, number];
export function hexToRgb(hex: string): [number, number, number] {
  const h = hex.replace('#', '');
  const n = parseInt(h.length === 3 ? h.split('').map(c => c + c).join('') : h, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
export function rgbToLab([r, g, b]: [number, number, number]): Lab {
  const lin = (c: number) => { c /= 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
  const R = lin(r), G = lin(g), B = lin(b);
  const x = (R * 0.4124 + G * 0.3576 + B * 0.1805) / 0.95047, y = R * 0.2126 + G * 0.7152 + B * 0.0722, z = (R * 0.0193 + G * 0.1192 + B * 0.9505) / 1.08883;
  const f = (t: number) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  return [116 * f(y) - 16, 500 * (f(x) - f(y)), 200 * (f(y) - f(z))];
}
export const hexToLab = (hex: string): Lab => rgbToLab(hexToRgb(hex));
/** CIE94 colour difference (graphic arts): good enough to rank swatches by visual closeness. */
export function deltaE(a: Lab, b: Lab): number {
  const dL = a[0] - b[0], c1 = Math.hypot(a[1], a[2]), c2 = Math.hypot(b[1], b[2]), dC = c1 - c2;
  const dH2 = Math.max(0, (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2 - dC ** 2);
  return Math.sqrt(dL ** 2 + (dC / (1 + 0.045 * c1)) ** 2 + dH2 / (1 + 0.015 * c1) ** 2);
}
// 11 Dec 2026 (Poplin LOAD.md hard stop 6): teal #1FB8B0, grey #D3D0CD, green #8DC045 and brown #76594F file Turquoise,
// Gris perle, Vert pomme and Taupe where their names say; red #8D4A5B, beige #C9C1B5, white #DFDFDF and blue #CCDEE6 hold the
// published colourways those four would have moved (Framboise, the two Pois écrus) and Satin's Vert d'eau. Every published
// colourway's family is pinned in tests/ship-1211-colourway.test.ts (Rouille moved from grey to brown on purpose).
const FAMILIES: Record<string, string[]> = {
  white: ['#FFFFFF', '#F7F6F2', '#F4F1EA', '#DFDFDF'], ivory: ['#F3EBDD', '#EFE6D2', '#F1E8D8'], beige: ['#D8C7A8', '#CDBFA6', '#E0D3BC', '#E2CFA8', '#C9C1B5'],
  brown: ['#8B5E3C', '#B07D4B', '#B5603F', '#6E4B33', '#A47B53', '#76594F'], black: ['#1E1D1F', '#232326', '#2A2A2C'], grey: ['#9A9A98', '#3D3E40', '#A3A3A1', '#6F7072', '#D3D0CD'],
  red: ['#B23A2E', '#9C3B2A', '#6B1F2A', '#6E2A33', '#8D4A5B'], pink: ['#F2D7D3', '#E8C4BE', '#D9A9A0', '#C99A94', '#E7C2B7', '#D46A6A'],
  orange: ['#D9733B', '#E39A6B'], yellow: ['#C9A227', '#C89B2D', '#E6C65C', '#F2D36B'], green: ['#5E7A4A', '#2F4A3B', '#1E5B47', '#6E6B43', '#8DC045'],
  sage: ['#9DAA8C', '#A7B39A', '#B9C4A7', '#93A189', '#7A7B52', '#8B9A7E', '#BFD8CC'], blue: ['#3E5F86', '#BFD3E6', '#8FA6C1', '#5E7DA6', '#CCDEE6'],
  navy: ['#2B3A55', '#25314A', '#22304A', '#2E3B50', '#24345A'], teal: ['#1F5A5C', '#2F7F86', '#1FB8B0'], purple: ['#6B4E7A', '#B9A3C9'], gold: ['#B08A3E', '#C8A45A'],
};
const PROTOS = Object.entries(FAMILIES).flatMap(([f, hs]) => hs.map(h => ({ f, lab: hexToLab(h) })));
export function family(hex: string): string {
  const lab = hexToLab(hex);
  let best = 'grey', d = Infinity;
  for (const p of PROTOS) { const e = deltaE(lab, p.lab); if (e < d) { d = e; best = p.f; } }
  return best;
}
export const FAMILY_SWATCH: Record<string, string> = Object.fromEntries(Object.entries(FAMILIES).map(([f, hs]) => [f, hs[0]]));

/** The most different colours first (owner, 12 Dec 2026: velvet leads in several different colours): from `first`, each
 * next one is the farthest (ΔE) from all those taken; equal distances keep the given order. */
export function distinctColours<V extends { hex?: string }>(vs: readonly V[], n = vs.length, first: V | undefined = vs[0]): V[] {
  const left = [...vs], out: V[] = [], lab = new Map(vs.map(v => [v, hexToLab(/^#[0-9a-f]{6}$/i.test(v.hex || '') ? v.hex! : '#888888')]));
  if (first && left.includes(first)) out.push(...left.splice(left.indexOf(first), 1));
  while (out.length < n && left.length) {
    let best = 0, far = -1;
    left.forEach((v, i) => { const d = out.length ? Math.min(...out.map(o => deltaE(lab.get(v)!, lab.get(o)!))) : 0; if (d > far) { far = d; best = i; } });
    out.push(...left.splice(best, 1));
  }
  return out;
}
/** The colour a real colourway saved without its colour is drawn in (core/design.ts): it belongs to no colour family
 * (views/site.ts familyOf, core/search.ts). */
export const NO_HEX = '#9A948A';
