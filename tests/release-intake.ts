// A SYNTHETIC prepared product (nothing private, nothing real), shaped like a real intake folder (satin-2026-12-10): a seed
// spec with a recognisable purchase price, the renditions of scripts/real-media.py (out/media.json) and the bolt pictures.
// Used by tests/load-product.test.ts and tests/cost-private.test.ts. Written at test time under .real-test/ (git-ignored).
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { deflateSync } from 'node:zlib';
import { join } from 'node:path';

const CRC = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc = (b: Buffer) => { let c = 0xffffffff; for (const x of b) c = CRC[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
const chunk = (type: string, data: Buffer) => { const t = Buffer.from(type), len = Buffer.alloc(4), sum = Buffer.alloc(4); len.writeUInt32BE(data.length); sum.writeUInt32BE(crc(Buffer.concat([t, data]))); return Buffer.concat([len, t, data, sum]); };
/** A small striped PNG of two colours. */
export function png(w: number, h: number, a: string, b: string) {
  const rgb = (x: string) => [1, 3, 5].map(i => parseInt(x.slice(i, i + 2), 16));
  const [ca, cb] = [rgb(a), rgb(b)], raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) raw.set(Math.floor((x + y) / 8) % 2 ? cb : ca, y * (w * 3 + 1) + 1 + x * 3);
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w); ihdr.writeUInt32BE(h, 4); ihdr.set([8, 2, 0, 0, 0], 8);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}
const sha = (b: Buffer) => createHash('sha256').update(b).digest('hex');
export const SIX = (fr: string, en: string, es: string, de: string, it: string, ar: string) => ({ fr, en, es, de, it, ar });
export const COLOURS = [
  { name: 'Rouge essai', nameI18n: SIX('Rouge essai', 'Test red', 'Rojo prueba', 'Testrot', 'Rosso prova', 'أحمر اختبار'), colourNo: '04', hex: '#B4211C', hex2: '#E0B0A8' },
  { name: 'Bleu essai', nameI18n: SIX('Bleu essai', 'Test blue', 'Azul prueba', 'Testblau', 'Blu prova', 'أزرق اختبار'), colourNo: '08', hex: '#193CA2', hex2: '#A8B8E0' },
  { name: 'Vert essai', nameI18n: SIX('Vert essai', 'Test green', 'Verde prueba', 'Testgrün', 'Verde prova', 'أخضر اختبار'), colourNo: '12', hex: '#3F804F', hex2: '#B0D0B8' },
];

/** Writes the intake folder; returns its path. `cost`: the purchase price per metre in cents (private). */
export function makeIntake(dir: string, cost: number, key = 'satin-essai') {
  rmSync(dir, { recursive: true, force: true });
  for (const sub of ['src', 'product', 'out']) mkdirSync(join(dir, sub), { recursive: true });
  const file = (name: string, bytes: Buffer, w: number, h: number) => { writeFileSync(join(dir, 'out', name), bytes); return { file: name, w, h, mime: 'image/png', bytes: bytes.length, sha256: sha(bytes) }; };
  const source = png(64, 48, '#808080', '#C0C0C0');
  const media = { designs: [{ key, sourceSha: sha(source), source: file(`${key}-source.png`, source, 64, 48), colours: COLOURS.map((c, i) => {
    const bolt = png(60, 60, c.hex, c.hex2);
    writeFileSync(join(dir, 'product', `${key}-${c.colourNo}.png`), bolt);
    writeFileSync(join(dir, 'product', `${key}-${c.colourNo}-tile.png`), png(40, 40, c.hex, c.hex2));
    writeFileSync(join(dir, 'src', `s${i + 1}.png`), png(30, 30, c.hex2, c.hex));
    const r = (k: string, w: number) => file(`${key}-${c.colourNo}-${k}.png`, png(w, w, c.hex, c.hex2), w, w);
    return { name: c.name, hex: c.hex, hex2: c.hex2, photoSha: sha(bolt), display: r('display', 60), thumb: r('thumb', 30), ai: r('ai', 20), swatch: r('swatch', 12), tile: r('tile', 40) };
  }) }] };
  writeFileSync(join(dir, 'out', 'media.json'), JSON.stringify(media));
  const spec = {
    collection: 'Essai', namespace: `fixture-release-${key}`, date: '2026-12-10T12:00:00.000Z',
    defaults: { type: 'satin', material: 'satin', family: 'satin', composition: '', compositionConfirmed: false, widthCm: 110, priceMinor: 200, costMinor: cost, buyUnit: 'm', sellUnit: 'm',
      uses: ['dress', 'top'], careCodes: [], care: '', collection: 'Essai', cover: 'photo', stock: { mode: 'untracked' } },
    designs: [{ key, name: 'Satin essai', nameI18n: SIX('Satin essai', 'Test satin', 'Raso prueba', 'Testsatin', 'Raso prova', 'ساتان اختبار'), pattern: 'solid',
      description: 'Satin essai, polyester.', colours: COLOURS.map(c => ({ name: c.name, nameI18n: c.nameI18n, colourNo: c.colourNo, photo: `product/${key}-${c.colourNo}.png` })) }],
  };
  writeFileSync(join(dir, `${key}.spec.json`), JSON.stringify(spec, null, 1));
  writeFileSync(join(dir, 'LOAD.md'), '# Fixture intake (synthetic)\n');
  return dir;
}

/** A D1 copy in a plain SQLite file holding the nine first designs (AT-000001 to AT-000009), as the live database does. */
export async function nineDesigns(file: string) {
  rmSync(file, { force: true });
  const { DatabaseSync } = await import('node:sqlite');
  const db = new DatabaseSync(file);
  db.exec('CREATE TABLE apparel_designs (id TEXT PRIMARY KEY, reference TEXT NOT NULL UNIQUE, draft TEXT NOT NULL, updated TEXT NOT NULL, published TEXT)');
  db.exec('CREATE TABLE apparel_seq (name TEXT PRIMARY KEY, value INTEGER NOT NULL)');
  for (let n = 1; n <= 9; n++) db.prepare("INSERT INTO apparel_designs VALUES (?, ?, '{}', '2026-12-01', NULL)").run(`0000000${n}-0000-4000-8000-000000000000`, `AT-00000${n}`);
  db.prepare("INSERT INTO apparel_seq VALUES ('design', 9)").run();
  db.prepare("INSERT INTO apparel_seq VALUES ('published', 7)").run();
  db.close();
  return file;
}
