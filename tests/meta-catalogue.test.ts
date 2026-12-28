// THE META CATALOGUE (Abdullah, 28 Dec 2026: « हाँ हाँ, डालो अभी डालो », and « उसमें कोई गलती वगैरह ना करना »): one row per colour
// with the Pixel's own id and the checkout's own price of the day, only colours with a French page and a JPEG roll picture,
// never an empty answer (Meta would withdraw every product), and a deploy that makes the JPEGs before it publishes.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { META_COLUMNS, META_FEED_PATH, metaCsv, metaRows, type MetaImages } from '../src/core/meta-catalogue.ts';
import { pixelCustom } from '../src/core/meta.ts';
import { salesAsOffers } from '../src/core/offers.ts';
import { clearanceAsOffers } from '../src/core/clearance.ts';
import { addDays } from '../src/core/pricing.ts';
import { priceParcel } from '../src/worker/delivery.ts';
import { DEFAULT_SETTINGS } from '../src/core/shipping.ts';
import { forgetMetaImages, metaCatalogue, rowAllowed } from '../src/worker/meta-catalogue.ts';
import { forgetLive } from '../src/worker/live-catalogue.ts';
import type { Collection, ProductPublic } from '../src/core/types.ts';
import fr from '../src/i18n/fr.ts';

const DAY = '2027-01-20';
const media = (k: string) => [{ src: `/media/${k}-model.webp`, w: 768, h: 960, kind: 'idea-model' }, { src: `/media/${k}.webp`, w: 1200, h: 1200, kind: 'photo' }];
const variant = (n: number, x: Record<string, unknown> = {}) => ({ id: `at-000001-0${n}`, sku: `AT-000001-0${n}`, colour: 'rose', hex: '#c88', maxCm: 3000, totalCm: 3000, stock: 'in', colourName: { fr: `Rose ${n}`, en: `Pink ${n}` }, media: media(`p${n}`), ...x });
const product = (x: Record<string, unknown> = {}) => ({
  id: 'at-000001', ref: 'AT-000001', real: true, type: 'velvet', material: 'velvet', family: 'velours', construction: 'woven', composition: [], widthCm: 140,
  priceMinor: 469, unit: 'm', incCm: 100, minCm: 100, uses: [], seasons: [], care: [], certifications: [], collections: [], status: 'published',
  name: { fr: 'Velours lisse', en: 'Smooth velvet' }, editorial: { fr: 'Un velours doux.' }, reviewed: [], createdAt: '2026-12-01',
  variants: [variant(1), variant(2, { priceMinor: 520 }), variant(3, { stock: 'out' })], ...x,
}) as unknown as ProductPublic;
const IMAGES: MetaImages = Object.fromEntries([1, 2, 3].map(n => [`/media/p${n}.webp`, { src: `/media/p${n}-meta-0123456789.jpg`, w: 1200, h: 1200 }]));
const opts = (x: Record<string, unknown> = {}) => ({ base: 'https://avenuetissu.com', seg: 'tissu', paths: { 'fr:at-000001': 'velours-lisse' }, images: IMAGES, cols: [] as Collection[], day: DAY, dict: fr as Record<string, string>, ...x });
/** What the checkout charges for one metre of this colour on DAY (worker/delivery.ts priceParcel). */
const charged = (p: ProductPublic, vid: string, cols: Collection[]) => {
  const v = p.variants.find(x => x.id === vid)!;
  return priceParcel([{ p: p as never, v: { id: v.id, colour: v.colour, sku: v.sku }, qty: 100 }], 'home', { country: 'FR', postcode: '75001' }, DAY, cols, DEFAULT_SETTINGS, []).lines[0].unitPriceMinor;
};
const eur = (m: number) => `${(m / 100).toFixed(2)} EUR`;

test('M1: one row per colour; its id is the one the Pixel sends; its price is the one the checkout charges, on a sale and in a Déstockage', () => {
  const p = product();
  const sale = salesAsOffers([{ id: 'janvier', name: '−20 %', from: addDays(DAY, -5), to: addDays(DAY, 8), pct: 20, ids: ['at-000001'] }]);
  const dst = clearanceAsOffers([{ id: 'at-000001', minor: 290, colours: ['at-000001-02'] }]);
  for (const cols of [[], sale, dst, [...dst, ...sale]] as Collection[][]) {
    const rows = metaRows([p], opts({ cols }));
    assert.deepEqual(rows.map(r => r.id), ['AT-000001-01', 'AT-000001-02', 'AT-000001-03']);
    for (const r of rows) {
      const v = p.variants.find(x => x.sku === r.id)!;
      assert.deepEqual(pixelCustom('view_item', { ids: [v.sku] } as never).content_ids, [r.id], 'the id Meta matches the Pixel\'s ViewContent with');
      assert.equal(r.price, eur(charged(p, v.id, cols)), `${r.id}: the checkout's price`);
    }
  }
  assert.deepEqual(metaRows([p], opts()).map(r => r.price), ['4.69 EUR', '5.20 EUR', '4.69 EUR'], 'a colour priced apart keeps its own price');
  assert.deepEqual(metaRows([p], opts({ cols: sale })).map(r => r.price)[0], '3.75 EUR', 'a running sale: −20 % to the cent');
  assert.deepEqual(metaRows([p], opts({ cols: dst })).map(r => r.price), ['4.69 EUR', '2.90 EUR', '4.69 EUR'], 'a Déstockage of one colour reprices that colour only');
  assert.ok(!META_COLUMNS.includes('sale_price' as never), 'never a crossed-out reference price outside the page');
  assert.deepEqual(metaRows([p], opts()).map(r => r.availability), ['in stock', 'in stock', 'out of stock']);
  assert.deepEqual(metaRows([product({ comingBack: true })], opts()).map(r => r.availability), ['out of stock', 'out of stock', 'out of stock'], 'coming back: cannot be ordered');
  assert.deepEqual(metaRows([product({ variants: [variant(1, { stock: 'low' })] })], opts()).map(r => r.availability), ['in stock']);
});

test('M2: the text, links and pictures of each row are the page\'s own; a colour without a page or a JPEG stays out', () => {
  const [r] = metaRows([product()], opts());
  assert.deepEqual(r, {
    id: 'AT-000001-01', item_group_id: 'AT-000001', title: 'Velours lisse, Rose 1 – au mètre',
    description: r.description, availability: 'in stock', condition: 'new', price: '4.69 EUR',
    link: 'https://avenuetissu.com/fr/tissu/velours-lisse/?v=at-000001-01', image_link: 'https://avenuetissu.com/media/p1-meta-0123456789.jpg',
    brand: 'Avenue Tissu', color: 'Rose 1',
  });
  assert.match(r.description, /^Un velours doux\. .*Vendu au mètre, à partir de 1 m\. Largeur 140 cm\.$/, 'its praise, then its facts');
  assert.doesNotMatch(r.description, /[\n\r]/);
  // a fact the owner's praise already gives is not said twice
  assert.match(metaRows([product({ editorial: { fr: 'Velours brodé. Laize 140 cm, vendu au mètre.' } })], opts())[0].description, /^Velours brodé\. Laize 140 cm, vendu au mètre\. .*\. À partir de 1 m\.$/);
  // the colour by its key when it has no name of its own; a fabric sold by the piece says so
  const keyed = metaRows([product({ variants: [variant(1, { colourName: undefined })] })], opts())[0];
  assert.equal(keyed.color, fr['cn.rose']);
  const piece = metaRows([product({ unit: 'piece', pieceCm: 300 })], opts())[0];
  assert.equal(piece.title, 'Velours lisse, Rose 1');
  assert.match(piece.description, /Vendu à la pièce \(3 m\)\./);
  // left out: a sample fabric, a fabric without a French page (added after the deploy), a colour without a JPEG or an AT- number
  assert.equal(metaRows([product({ real: undefined, sample: true })], opts()).length, 0);
  assert.equal(metaRows([product()], opts({ paths: { 'en:at-000001': 'smooth-velvet' } })).length, 0);
  assert.equal(metaRows([product()], opts({ seg: '' })).length, 0);
  assert.deepEqual(metaRows([product()], opts({ images: { '/media/p2.webp': IMAGES['/media/p2.webp'] } })).map(x => x.id), ['AT-000001-02']);
  assert.equal(metaRows([product({ variants: [variant(1, { sku: '' })] })], opts()).length, 0);
  assert.equal(metaRows([product({ variants: [variant(1, { media: [media('p1')[0]] })] })], opts()).length, 0, 'a model picture is never the product picture');
});

test('M3: the CSV: Meta\'s column names, every value quoted, a quote doubled', () => {
  const [r] = metaRows([product({ name: { fr: 'Velours « doux », "lisse"' } })], opts());
  const csv = metaCsv([r]);
  const [head, line, end] = csv.split('\n');
  assert.equal(head, 'id,item_group_id,title,description,availability,condition,price,link,image_link,brand,color');
  assert.equal(end, '');
  assert.match(line, /^"AT-000001-01","AT-000001","Velours « doux », ""lisse"", Rose 1 – au mètre",/);
  assert.equal(line.split('","').length, META_COLUMNS.length);
  // the second lock: a row with a private word or a mark never leaves; « Soie Armani » is the one public mark
  assert.ok(rowAllowed(r));
  assert.ok(!rowAllowed({ ...r, description: 'Un privmat doux.' }));
  assert.ok(!rowAllowed({ ...r, title: 'Johara, Rose 1 – au mètre' }));
  assert.ok(rowAllowed({ ...r, title: 'Soie Armani, Rose 1 – au mètre' }));
});

/** The Worker's assets: the baked catalogue, the JPEG list and the sample offers, as a deploy serves them. */
const env = (files: Record<string, unknown>) => ({ ASSETS: { fetch: async (req: Request) => {
  const f = files[new URL(req.url).pathname];
  return f === undefined ? new Response('Not found', { status: 404 }) : new Response(JSON.stringify(f), { headers: { 'content-type': 'application/json' } });
} } }) as never;
const FILES = { '/data/catalog.json': { realVersion: 1, products: [product()], paths: { 'fr:at-000001': 'velours-lisse' }, fabricSeg: { fr: 'tissu', en: 'fabric' } }, '/data/meta-images.json': IMAGES, '/data/offers.json': [] };
const ask = async (files: Record<string, unknown>, method = 'GET', host = 'https://m1.example') => {
  forgetLive(); forgetMetaImages();
  return metaCatalogue(new Request(`${host}${META_FEED_PATH}`, { method }), env(files));
};

test('M4: the Worker answers today\'s CSV; never an empty catalogue, a 503 instead', async () => {
  const res = await ask(FILES);
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('content-type'), 'text/csv; charset=utf-8');
  assert.equal(res.headers.get('x-robots-tag'), 'noindex');
  assert.match(res.headers.get('cache-control') || '', /^public, max-age=\d+$/);
  const lines = (await res.text()).trimEnd().split('\n');
  assert.equal(lines.length, 4);
  assert.match(lines[1], /^"AT-000001-01",.*"https:\/\/avenuetissu\.com\/fr\/tissu\/velours-lisse\/\?v=at-000001-01","https:\/\/avenuetissu\.com\/media\/p1-meta-0123456789\.jpg",/);
  const head = await ask(FILES, 'HEAD', 'https://m2.example');
  assert.equal(head.status, 200); assert.equal(await head.text(), '');
  assert.equal((await ask(FILES, 'POST', 'https://m3.example')).status, 405);
  for (const [why, files] of [['no JPEG list', { ...FILES, '/data/meta-images.json': undefined }], ['no fabric', { ...FILES, '/data/catalog.json': { ...FILES['/data/catalog.json'], products: [] } }], ['no catalogue', { '/data/meta-images.json': IMAGES }]] as const) {
    const r = await ask(files, 'GET', `https://m-${why.replace(/ /g, '-')}.example`);
    assert.equal(r.status, 503, why);
    assert.equal(r.headers.get('cache-control'), 'no-store', why);
  }
});

test('M5: the deploy makes the JPEGs after the build and before it publishes; the Worker answers the feed\'s address first', () => {
  const deploy = readFileSync('scripts/deploy.cmd', 'utf8');
  const build = deploy.indexOf('scripts\\build.ts --mode=production'), jpegs = deploy.indexOf('python scripts\\meta-images.py dist'), publish = deploy.indexOf('wrangler@4 deploy');
  assert.ok(build > 0 && jpegs > build && publish > jpegs, 'build, then the JPEGs, then the upload');
  assert.match(deploy.slice(jpegs), /^python scripts\\meta-images\.py dist\r?\nif errorlevel 1 exit \/b 1\r?\n/, 'a failure stops the deploy');
  assert.match(readFileSync('wrangler.jsonc', 'utf8'), /"run_worker_first": \[[^\]]*"\/meta-catalogue\.csv"/);
  assert.match(readFileSync('src/worker/index.ts', 'utf8'), /url\.pathname === '\/meta-catalogue\.csv'\) return \(await import\('\.\/meta-catalogue\.ts'\)\)\.metaCatalogue\(req, env\)/);
});

const pillow = spawnSync('python', ['-c', 'import PIL'], { encoding: 'utf8' }).status === 0;
test('M6: scripts/meta-images.py writes a JPEG of each roll picture and refuses one Meta would refuse', { skip: !pillow && 'Python with Pillow is not installed here' }, () => {
  const dir = mkdtempSync(join(tmpdir(), 'meta-images-'));
  try {
    const dist = join(dir, 'dist');
    mkdirSync(join(dist, 'data'), { recursive: true }); mkdirSync(join(dist, 'media'));
    const webp = (name: string, px: number) => assert.equal(spawnSync('python', ['-c', `from PIL import Image; Image.new('RGB', (${px}, ${px}), (105, 43, 42)).save(r'${join(dist, 'media', name)}', 'WEBP')`]).status, 0);
    webp('a.webp', 600);
    const cat = (src: string) => ({ products: [
      { id: 'at-000001', real: true, variants: [{ id: 'v1', sku: 'AT-000001-01', media: [{ src: '/media/x-model.webp', kind: 'idea-model' }, { src, kind: 'photo' }] }, { id: 'v2', sku: 'AT-000001-02', media: [] }] },
      { id: 'demo', sample: true, variants: [{ id: 'd1', sku: 'D-1', media: [{ src: '/media/none.webp', kind: 'photo' }] }] },
    ] });
    writeFileSync(join(dist, 'data', 'catalog.json'), JSON.stringify(cat('/media/a.webp')));
    const ok = spawnSync('python', ['scripts/meta-images.py', dist], { encoding: 'utf8' });
    assert.equal(ok.status, 0, ok.stderr);
    assert.match(ok.stdout, /meta-images: 1 JPEG pictures for 2 colours; no roll picture: AT-000001-02/);
    const list = JSON.parse(readFileSync(join(dist, 'data', 'meta-images.json'), 'utf8'));
    assert.deepEqual(Object.keys(list), ['/media/a.webp']);
    assert.match(list['/media/a.webp'].src, /^\/media\/a-meta-[0-9a-f]{10}\.jpg$/);
    assert.deepEqual([list['/media/a.webp'].w, list['/media/a.webp'].h], [600, 600]);
    assert.deepEqual([...readFileSync(join(dist, list['/media/a.webp'].src)).subarray(0, 3)], [0xff, 0xd8, 0xff], 'a JPEG');
    webp('b.webp', 400);
    writeFileSync(join(dist, 'data', 'catalog.json'), JSON.stringify(cat('/media/b.webp')));
    const small = spawnSync('python', ['scripts/meta-images.py', dist], { encoding: 'utf8' });
    assert.notEqual(small.status, 0);
    assert.match(small.stderr, /400 x 400 px .* which Meta refuses/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
