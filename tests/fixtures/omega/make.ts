// Writes the SYNTHETIC Atelier fixture of Project Omega, package S (nothing private, nothing real):
// two fake published designs with AT- item numbers, a weight per metre and garment-tagged model images (contract C1),
// and a delivery document the owners "confirmed" (contract C2), so the acceptance tests can see "Voir en", the ticket
// with postage and the plaque without waiting for the other packages. The older fixture (tests/fixtures/real) stays as
// it is: other packages' tests read it.
//   node tests/fixtures/omega/make.ts
// Written on 3 Dec 2026.
import { writeFileSync, mkdirSync, rmSync } from 'node:fs';
import { deflateSync } from 'node:zlib';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { PublishedDesign, PubPhoto } from '../../../src/core/design.ts';
import type { Garment } from '../../../src/core/types.ts';
import { DEFAULT_DELIVERY } from '../../../src/core/shipping.ts';

const DIR = dirname(fileURLToPath(import.meta.url));
const CRC = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc = (b: Buffer) => { let c = 0xffffffff; for (const x of b) c = CRC[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
const chunk = (type: string, data: Buffer) => { const t = Buffer.from(type), len = Buffer.alloc(4), sum = Buffer.alloc(4); len.writeUInt32BE(data.length); sum.writeUInt32BE(crc(Buffer.concat([t, data]))); return Buffer.concat([len, t, data, sum]); };
/** A striped PNG (two colours); `step` tells the pictures of one colourway apart. */
function png(w: number, h: number, a: string, b: string, step = 24) {
  const rgb = (x: string) => [1, 3, 5].map(i => parseInt(x.slice(i, i + 2), 16));
  const [ca, cb] = [rgb(a), rgb(b)], raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const c = Math.floor((x + y) / step) % 2 ? cb : ca; raw.set(c, y * (w * 3 + 1) + 1 + x * 3); }
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w); ihdr.writeUInt32BE(h, 4); ihdr.set([8, 2, 0, 0, 0], 8);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}
rmSync(join(DIR, 'media'), { recursive: true, force: true });
mkdirSync(join(DIR, 'media'), { recursive: true });
let n = 0;
const id = () => `0a7e11e0-0000-4000-8000-${String(++n).padStart(12, '0')}`;
function photo(w: number, h: number, a: string, b: string, swatch = true, step = 24): PubPhoto {
  const p = id(), tw = Math.round(w / 2), th = Math.round(h / 2);
  writeFileSync(join(DIR, 'media', `${p}.png`), png(w, h, a, b, step));
  writeFileSync(join(DIR, 'media', `${p}-thumb.png`), png(tw, th, a, b, step / 2));
  if (swatch) writeFileSync(join(DIR, 'media', `${p}-swatch.png`), png(120, 120, a, b, step / 2));
  return { id: p, w, h, m: 'image/png', r: { thumb: { w: tw, h: th, m: 'image/png' }, ...(swatch ? { swatch: { w: 120, h: 120, m: 'image/png' } } : {}) } };
}
const names = (en: string, fr: string, es: string, de: string, it: string, ar: string) => ({ fr, en, es, de, it, ar });
const base = { type: 'peach', material: 'privmat', composition: '', description: '', widthCm: 110, sellUnit: 'm' as const, pieceCm: null, care: '', compositionConfirmed: false, collection: 'Fixture', isNew: true, publishedAt: '2026-12-01' };
/** A colourway: its square product picture, and one model image per garment given (the first is the cover); '' = untagged. */
const colour = (sku: string, name: string, l: ReturnType<typeof names>, hex: string, hex2: string, garments: (Garment | '')[], extra: Record<string, unknown> = {}) => {
  const ph = photo(480, 480, hex, hex2);
  const images = garments.map((g, i) => ({ ...photo(400, 500, hex2, hex, false, 16 + i * 12), kind: 'model' as const, generated: true, ...(g ? { garment: g } : {}) }));
  return { id: id(), name, sku, original: ph.id, photo: ph, nameI18n: l, hex, hex2, stock: { status: 'in' as const, maxCm: 4000 }, images, ...extra };
};
// Epsilon: dress and skirt have their image, blouse is ticked without one (the dress form or no button), trousers are not ticked.
const epsilon: PublishedDesign = {
  ...base, id: id(), ref: 'AT-900004', name: 'Epsilon (essai)', priceMinor: 300, seasons: ['spring', 'summer'], pattern: 'floral', cover: 'model', uses: ['dress', 'skirt', 'top'], weightGm: 50,
  nameI18n: names('Epsilon (test)', 'Epsilon (essai)', 'Epsilon (prueba)', 'Epsilon (Test)', 'Epsilon (prova)', 'إبسيلون (اختبار)'),
  colours: [
    colour('AT-900004-01', 'Corail essai', names('Test coral', 'Corail essai', 'Coral prueba', 'Testkoralle', 'Corallo prova', 'مرجاني اختبار'), '#D9624E', '#F4EEE4', ['dress', 'skirt'], { isDefault: true }),
    colour('AT-900004-02', 'Indigo essai', names('Test indigo', 'Indigo essai', 'Índigo prueba', 'Testindigo', 'Indaco prova', 'نيلي اختبار'), '#2B3A67', '#F4EEE4', ['dress']),
  ],
};
// AT-000006: the plaque reads « N° 6 »; an untagged cover, a weight, and trousers ticked (no image, and the dress form cannot wear them).
const zeta: PublishedDesign = {
  ...base, id: id(), ref: 'AT-000006', name: 'Zêta (essai)', priceMinor: 450, seasons: ['autumn', 'winter'], pattern: 'dots', cover: 'model', uses: ['dress', 'trousers'], weightGm: 120,
  nameI18n: names('Zeta (test)', 'Zêta (essai)', 'Zeta (prueba)', 'Zeta (Test)', 'Zeta (prova)', 'زيتا (اختبار)'),
  colours: [colour('AT-000006-01', 'Olive essai', names('Test olive', 'Olive essai', 'Oliva prueba', 'Testoliv', 'Oliva prova', 'زيتوني اختبار'), '#6B7A3A', '#EFE9DC', [''], { isDefault: true })],
};
writeFileSync(join(DIR, 'catalogue.json'), JSON.stringify({ pulledAt: '2026-12-03T12:00:00.000Z', source: 'fixture', version: 1,
  settings: { samplesOnShop: false, heroSeconds: 3, season: 'none', flags: { 'at-900004': { star: true, panel: true }, 'at-000006': { panel: true } } }, designs: [epsilon, zeta] }, null, 1) + '\n');
// the delivery table as the admin would publish it once the owners ticked "confirmed" (here: the repository's own seed rows)
writeFileSync(join(DIR, 'delivery.json'), JSON.stringify({ ...DEFAULT_DELIVERY, confirmed: true }, null, 1) + '\n');
console.log('omega fixture written: 2 designs,', n, 'ids');
