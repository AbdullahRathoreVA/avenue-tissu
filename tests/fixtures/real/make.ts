// Writes the SYNTHETIC real-catalogue fixture used by tests and browser journeys (no private data, nothing real):
// two fake published designs in catalogue.json (the shape scripts/pull-real.ts writes) with generated striped PNGs,
// plus live.json: what /api/designs would return after a third fake design was published (the live overlay).
//   node tests/fixtures/real/make.ts
import { writeFileSync, mkdirSync, rmSync } from 'node:fs';
import { deflateSync } from 'node:zlib';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { PublishedDesign, PubPhoto } from '../../../src/core/design.ts';

const DIR = dirname(fileURLToPath(import.meta.url));
const CRC = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc = (b: Buffer) => { let c = 0xffffffff; for (const x of b) c = CRC[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
const chunk = (type: string, data: Buffer) => { const t = Buffer.from(type), len = Buffer.alloc(4), sum = Buffer.alloc(4); len.writeUInt32BE(data.length); sum.writeUInt32BE(crc(Buffer.concat([t, data]))); return Buffer.concat([len, t, data, sum]); };
/** A striped PNG (two colours), so a test can tell photos, thumbnails and colours apart. */
function png(w: number, h: number, a: string, b: string) {
  const rgb = (x: string) => [1, 3, 5].map(i => parseInt(x.slice(i, i + 2), 16));
  const [ca, cb] = [rgb(a), rgb(b)], raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const c = Math.floor((x + y) / 24) % 2 ? cb : ca; raw.set(c, y * (w * 3 + 1) + 1 + x * 3); }
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w); ihdr.writeUInt32BE(h, 4); ihdr.set([8, 2, 0, 0, 0], 8);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}
rmSync(join(DIR, 'media'), { recursive: true, force: true });
mkdirSync(join(DIR, 'media'), { recursive: true });
let n = 0;
const id = () => `0f1ce5e0-0000-4000-8000-${String(++n).padStart(12, '0')}`;
function photo(w: number, h: number, a: string, b: string, swatch = true): PubPhoto {
  const p = id(), tw = Math.round(w / 2), th = Math.round(h / 2);
  writeFileSync(join(DIR, 'media', `${p}.png`), png(w, h, a, b));
  writeFileSync(join(DIR, 'media', `${p}-thumb.png`), png(tw, th, a, b));
  if (swatch) writeFileSync(join(DIR, 'media', `${p}-swatch.png`), png(120, 120, a, b));
  return { id: p, w, h, m: 'image/png', r: { thumb: { w: tw, h: th, m: 'image/png' }, ...(swatch ? { swatch: { w: 120, h: 120, m: 'image/png' } } : {}) } };
}
const names = (en: string, fr: string, es: string, de: string, it: string, ar: string) => ({ fr, en, es, de, it, ar });
const base = { type: 'peach', material: 'privmat', composition: '', description: '', widthCm: 110, sellUnit: 'm' as const, pieceCm: null, care: '', compositionConfirmed: false, collection: 'Fixture', uses: ['dress', 'top'], isNew: true, publishedAt: '2026-12-01' };
const colour = (sku: string, name: string, l: ReturnType<typeof names>, hex: string, hex2: string, model: boolean, extra: Record<string, unknown> = {}) => {
  const ph = photo(600, 200, hex, hex2), m = model ? photo(400, 500, hex2, hex, false) : null;
  return { id: id(), name, sku, original: ph.id, photo: ph, nameI18n: l, hex, hex2, stock: { status: 'in' as const, maxCm: 4000 }, images: m ? [{ ...m, kind: 'model' as const, generated: true }] : [], ...extra };
};
const alpha: PublishedDesign = {
  ...base, id: id(), ref: 'LSV-900001', name: 'Alpha (essai)', priceMinor: 300, seasons: ['spring', 'summer'], pattern: 'fruit', cover: 'model',
  nameI18n: names('Alpha (test)', 'Alpha (essai)', 'Alpha (prueba)', 'Alpha (Test)', 'Alpha (prova)', 'ألفا (اختبار)'),
  colours: [
    colour('LSV-900001-01', 'Rouge essai', names('Test red', 'Rouge essai', 'Rojo prueba', 'Testrot', 'Rosso prova', 'أحمر اختبار'), '#C0282D', '#F2EEE6', true, { isDefault: true }),
    colour('LSV-900001-02', 'Bleu essai', names('Test blue', 'Bleu essai', 'Azul prueba', 'Testblau', 'Blu prova', 'أزرق اختبار'), '#2F5DA8', '#F2EEE6', false, { priceMinor: 350 }),
  ],
};
const beta: PublishedDesign = {
  ...base, id: id(), ref: 'LSV-900002', name: 'Beta (essai)', priceMinor: 450, seasons: ['spring', 'summer', 'autumn', 'winter'], pattern: 'dots', cover: 'photo',
  nameI18n: names('Beta (test)', 'Beta (essai)', 'Beta (prueba)', 'Beta (Test)', 'Beta (prova)', 'بيتا (اختبار)'),
  colours: [
    colour('LSV-900002-01', 'Vert essai', names('Test green', 'Vert essai', 'Verde prueba', 'Testgrün', 'Verde prova', 'أخضر اختبار'), '#2E7D5B', '#ECE8DE', true),
    colour('LSV-900002-02', 'Noir essai', names('Test black', 'Noir essai', 'Negro prueba', 'Testschwarz', 'Nero prova', 'أسود اختبار'), '#151515', '#ECE8DE', false, { stock: { status: 'soon', maxCm: 0 } }),
  ],
};
const gamma: PublishedDesign = {
  ...base, id: id(), ref: 'LSV-900003', name: 'Gamma (essai)', priceMinor: 500, seasons: ['autumn', 'winter'], pattern: 'animal', cover: 'model', publishedAt: '2026-12-02',
  nameI18n: names('Gamma (test)', 'Gamma (essai)', 'Gamma (prueba)', 'Gamma (Test)', 'Gamma (prova)', 'غاما (اختبار)'),
  colours: [colour('LSV-900003-01', 'Ocre essai', names('Test ochre', 'Ocre essai', 'Ocre prueba', 'Testocker', 'Ocra prova', 'أوكر اختبار'), '#B9862F', '#F2EEE6', true, { isDefault: true })],
};
writeFileSync(join(DIR, 'catalogue.json'), JSON.stringify({ pulledAt: '2026-12-01T12:00:00.000Z', source: 'fixture', version: 1, settings: { samplesOnShop: true, heroSeconds: 10, season: 'auto', flags: { 'lsv-900001': { star: true, panel: true }, 'lsv-900002': { panel: true } } }, designs: [alpha, beta] }, null, 1) + '\n');
writeFileSync(join(DIR, 'live.json'), JSON.stringify({ version: 2, designs: [gamma, alpha, beta] }, null, 1) + '\n');
console.log('fixture written: 2 baked designs, 1 live-only design,', n, 'ids');
