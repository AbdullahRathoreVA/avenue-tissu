// Writes the identity files: editable SVG (paths only, no font needed for the logo) and PNG exports rendered by
// the installed Chrome through Playwright. Usage: PW_MODULE=<path to playwright> node scripts/brand.ts
// (the letter shapes themselves come from scripts/brand-art.ts).
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { horizontal, vertical, symbolOnly, wordmarkOnly, badge, favicon, monogram, wordmark, LIGHT, DARK, MONO_BLACK, MONO_WHITE } from '../src/core/logo.ts';
import { MONO, WORD } from '../src/core/logo-art.ts';
import { TAGLINE_FR } from './brand-tagline.ts';
import { BRAND } from '../src/config/brand.ts';

const OUT = 'brand/out';
mkdirSync(OUT, { recursive: true });
const C = BRAND.colors, [mx, my, mw, mh] = MONO.box;
const place = (inner: string, cx: number, cy: number, width: number) => { const k = width / mw; return `<g transform="translate(${(cx - (mx + mw / 2) * k).toFixed(1)} ${(cy - (my + mh / 2) * k).toFixed(1)}) scale(${k.toFixed(4)})">${inner}</g>`; };
const word = (x: number, baseline: number, width: number, fill: string) => `<g transform="translate(${x} ${baseline}) scale(${(width / WORD.w).toFixed(4)})">${wordmark(fill)}</g>`;
const tag = (cx: number, baseline: number, cap: number, fill: string) => { const k = cap / 100; return `<g transform="translate(${(cx - TAGLINE_FR.w * k / 2).toFixed(1)} ${baseline}) scale(${k.toFixed(4)})"><path fill="${fill}" d="${TAGLINE_FR.d}"/></g>`; };
// a burgundy tile with the monogram in cream, for app icons and profile pictures (platforms round the corners themselves)
const tile = (size: number, art = 0.74) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1000 1000"><rect width="1000" height="1000" fill="${C.burgundy}"/><circle cx="500" cy="500" r="${art > 0.7 ? 452 : 420}" fill="none" stroke="${C.gold}" stroke-width="5" opacity=".85"/>${place(monogram(DARK), 500, 515, 1000 * art * 0.9)}</svg>`.replace('<svg ', `<svg width="${size}" height="${size}" `);

const svgs: Record<string, string> = {
  'logo-horizontal.svg': horizontal(LIGHT), 'logo-horizontal-dark.svg': horizontal(DARK), 'logo-horizontal-black.svg': horizontal(MONO_BLACK), 'logo-horizontal-white.svg': horizontal(MONO_WHITE),
  'logo-vertical.svg': vertical(LIGHT, '', BRAND.name, TAGLINE_FR), 'logo-vertical-dark.svg': vertical(DARK, '', BRAND.name, TAGLINE_FR),
  'wordmark.svg': wordmarkOnly(LIGHT), 'wordmark-white.svg': wordmarkOnly(MONO_WHITE),
  'symbol.svg': symbolOnly(LIGHT), 'symbol-black.svg': symbolOnly(MONO_BLACK), 'badge.svg': badge(), 'favicon.svg': favicon(),
  'avatar.svg': tile(1080),
  'label.svg': `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 900 500"><rect width="900" height="500" rx="18" fill="#FFFAF7" stroke="${C.blush}" stroke-width="3"/><circle cx="70" cy="215" r="16" fill="${C.page}" stroke="${C.blush}" stroke-width="3"/>
${place(monogram(LIGHT), 250, 150, 250)}${word(410, 172, 420, C.burgundy)}<text x="412" y="222" font-family="Figtree, Arial" font-size="22" letter-spacing="6" fill="#7A4A44">TISSUS AU MÈTRE</text>
<text x="130" y="320" font-family="Georgia, serif" font-size="40" fill="${C.deepBurgundy}">Fiche tissu</text><text x="130" y="364" font-family="Figtree, Arial" font-size="24" fill="#7A4A44">Composition · laize · métrage · entretien</text>
<rect x="0" y="420" width="900" height="80" fill="${C.burgundy}"/>${[C.burgundy, C.rose, C.blush, C.cream, C.gold].map((c, i) => `<circle cx="${62 + i * 30}" cy="460" r="10" fill="${c}" stroke="#F4E4D8" stroke-width="1.5"/>`).join('')}
<text x="232" y="468" font-family="Figtree, Arial" font-size="20" letter-spacing="4" fill="#F4E4D8">${BRAND.tagline.fr.toUpperCase()}</text></svg>`,
  'og-default.svg': `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 630"><rect width="1200" height="630" fill="${C.page}"/><rect x="0" y="556" width="1200" height="74" fill="${C.burgundy}"/>
${place(monogram(LIGHT), 290, 272, 470)}${word(585, 268, 545, C.burgundy)}<path stroke="${C.gold}" stroke-width="2" d="M585 312h545"/>${tag(857.5, 368, 27, C.deepBurgundy)}
<text x="600" y="602" text-anchor="middle" font-family="Figtree, Arial" font-size="23" letter-spacing="6" fill="#F4E4D8">TISSUS AU MÈTRE · FABRIC BY THE METRE · TELAS POR METROS</text></svg>`,
};
for (const [f, s] of Object.entries(svgs)) writeFileSync(join(OUT, f), s);
const pw = await import(process.env.PW_MODULE ? pathToFileURL(process.env.PW_MODULE).href : 'playwright');
const browser = await pw.chromium.launch({ channel: 'chrome' });
const page = await browser.newPage();
const png = async (svg: string, w: number, h: number, file: string, bg = 'transparent') => {
  await page.setViewportSize({ width: w, height: h });
  const sized = svg.replace(/^<svg([^>]*)>/, (_m, attrs: string) => `<svg${attrs.replace(/\s(width|height)="[^"]*"/g, '')} width="${w}" height="${h}">`);
  await page.setContent(`<html><body style="margin:0;background:${bg}">${sized}</body></html>`);
  await page.screenshot({ path: join(OUT, file), omitBackground: bg === 'transparent', clip: { x: 0, y: 0, width: w, height: h } });
};
const ratio = (s: string) => { const v = s.match(/viewBox="([^"]+)"/)![1].split(' ').map(Number); return v[2] / v[3]; };
await png(svgs['favicon.svg'], 32, 32, 'favicon-32.png');
await png(tile(180, 0.86), 180, 180, 'apple-touch-icon.png');
await png(tile(192, 0.8), 192, 192, 'icon-192.png');
await png(tile(512, 0.8), 512, 512, 'icon-512.png');
await png(svgs['logo-horizontal.svg'], 1600, Math.round(1600 / ratio(svgs['logo-horizontal.svg'])), 'logo-horizontal.png');
await png(svgs['logo-horizontal-dark.svg'], 1600, Math.round(1600 / ratio(svgs['logo-horizontal-dark.svg'])), 'logo-horizontal-dark.png', C.deepBurgundy);
await png(svgs['logo-vertical.svg'], 1120, Math.round(1120 / ratio(svgs['logo-vertical.svg'])), 'logo-vertical.png');
await png(svgs['badge.svg'], 1080, 1080, 'badge-1080.png');
await png(svgs['avatar.svg'], 1080, 1080, 'avatar-1080.png');
await png(svgs['og-default.svg'], 1200, 630, 'og-default.png');
await png(svgs['label.svg'], 900, 500, 'label-concept.png');
await browser.close();
console.log(`brand files written to ${OUT}`);
