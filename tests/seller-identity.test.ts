// The legal seller under « Avenue Tissu » (owner decision of 27 Dec 2026): read from the Worker's secret SELLER_IDENTITY
// (JSON), printed in small type on the parcel's bill and the AT- invoice only, never on a label, a ticket, a public answer
// or a static file; without the secret the papers stay as they were. The company here is MADE UP: the real values live
// only in a private file and in the secret (the supplier-name guard, tests/supplier-name.ts, stays as it is).
import { ensureBuilt } from './dist.ts';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { d1 } from '../scripts/d1-local.ts';
import { parseSellerIdentity, sellerRows } from '../src/core/seller-identity.ts';
import { billPdf, type BillDoc } from '../src/core/documents.ts';
import { buildInvoice, invoicePdf, parseInvoice } from '../src/core/invoice-doc.ts';
import { makeT } from '../src/core/i18n.ts';
import fr from '../src/i18n/fr.ts';

ensureBuilt();
const FAKE = { name: 'TISSAGES IMAGINAIRES', address: ['12 allée des Navettes', '00000 NULLEPART'], vat: 'fr00999999999', siret: '00099999900011', naf: '00.00z' };
const SECRET = JSON.stringify(FAKE);
const t = makeT(fr as Record<string, string>, fr as Record<string, string>);

test('the secret: exactly the expected JSON, or nothing (no e-mail address, no extra field)', () => {
  assert.deepEqual(parseSellerIdentity(SECRET), FAKE);
  assert.deepEqual(sellerRows(FAKE), ['TISSAGES IMAGINAIRES', '12 allée des Navettes', '00000 NULLEPART', 'N° TVA Intracommunautaire : fr00999999999', 'N° SIRET : 00099999900011 · Code NAF : 00.00z']);
  for (const bad of [undefined, '', 'not json', '[]', '{}', JSON.stringify({ ...FAKE, email: 'x@example.com' }), JSON.stringify({ ...FAKE, name: 'a@b.fr' }),
    JSON.stringify({ ...FAKE, address: [] }), JSON.stringify({ ...FAKE, address: ['a', 'b', 'c', 'd'] }), JSON.stringify({ ...FAKE, name: ' padded' }), JSON.stringify({ ...FAKE, vat: '<b>' })])
    assert.equal(parseSellerIdentity(bad), null, String(bad));
  assert.deepEqual(parseSellerIdentity(JSON.stringify({ name: 'X SARL', address: ['1 rue Y'] })), { name: 'X SARL', address: ['1 rue Y'] }, 'the ids are optional');
});

const bill = (identity?: typeof FAKE): BillDoc => ({ brand: 'Avenue Tissu', number: 'CMD-2612-0042', createdAt: '2026-12-27T10:00:00Z', seller: null, sellerEmail: 'support@avenuetissu.com',
  buyer: { name: 'Camille Martin', line1: '5 rue du Tissu', postcode: '69003', city: 'Lyon', country: 'FR', countryName: 'France' }, service: 'home',
  lines: [{ name: 'Velours uni', detail: 'Bordeaux', unit: 'm', qty: 300, unitPriceMinor: 1250, totalMinor: 3750 }], subtotalMinor: 3750, discountMinor: 0, shippingMinor: 690, vatBp: 2000,
  vatMinor: 740, totalMinor: 4440, demo: false, payMethod: 'card', paidAt: '2026-12-27T10:01:00Z', ...(identity ? { identity } : {}) });

test('the bill: « Avenue Tissu », then the company in small type and the shop\'s contact; without it, as before', () => {
  const withId = billPdf(bill(FAKE), t), without = billPdf(bill(), t);
  for (const row of ['TISSAGES IMAGINAIRES', 'fr00999999999', '00099999900011', '00.00z']) assert.ok(withId.includes(row), row);
  assert.ok(withId.includes('(Avenue Tissu)') && withId.includes('support@avenuetissu.com'), 'the shop\'s name and e-mail stay');
  assert.ok(!without.includes('TISSAGES') && !without.includes('Intracommunautaire'), 'no secret: no company');
  // a business buyer: its company first and its VAT number on the bill, with the late-payment terms; a consumer: neither
  const pro = billPdf({ ...bill(FAKE), buyer: { ...bill().buyer, company: 'Atelier Exemple SARL', vatId: 'FR00123456789' } }, t);
  assert.ok(pro.includes('(Atelier Exemple SARL)') && pro.includes('FR00123456789') && pro.includes('L441-10'));
  assert.ok(!withId.includes('L441-10') && withId.includes('2367'), 'a consumer: retention of title, no penalty line');
});

test('the AT- invoice: the company kept with the number, printed under « Avenue Tissu »; a tampered record is refused', () => {
  const src = { orderNumber: 'CMD-2612-0042', lines: bill().lines, shippingMinor: 690, service: 'home', buyer: { name: 'Camille Martin', line1: '5 rue du Tissu', postcode: '69003', city: 'Lyon', countryName: 'France' } };
  const d = buildInvoice(src, 'AT-2026-0042', '2026-12-27', { payment: 'card', seller: FAKE }), plain = buildInvoice(src, 'AT-2026-0043', '2026-12-27', { payment: 'card', seller: null });
  assert.deepEqual(parseInvoice(JSON.stringify(d))?.seller, FAKE);
  assert.equal(plain.seller, undefined);
  assert.equal(parseInvoice({ ...d, seller: { ...FAKE, name: 'x@y.fr' } }), null);
  const pdf = invoicePdf(d);
  for (const row of ['TISSAGES IMAGINAIRES', '12 all', 'fr00999999999', '00099999900011']) assert.ok(pdf.includes(row), row);
  assert.ok(!invoicePdf(plain).includes('TISSAGES'));
});

// ---------- through the Worker ----------
type Ctx = { waitUntil(p: Promise<unknown>): void };
const worker = (await import('../src/worker/index.ts')).default as { fetch(req: Request, env: unknown, ctx: Ctx): Promise<Response> };
const KEY = 'test-owner-key-seller-0123456789abcd', BASE = 'https://shop.test';
const ASSETS = { fetch: async (r: Request | string | URL) => { const p = new URL(String(r instanceof Request ? r.url : r), BASE).pathname; const f = `dist${p}${p.endsWith('/') ? 'index.html' : ''}`; return existsSync(f) && statSync(f).isFile() ? new Response(readFileSync(f)) : new Response('not found', { status: 404 }); } };
const waits: Promise<unknown>[] = [];
const ctx: Ctx = { waitUntil: (p: Promise<unknown>) => { waits.push(p); } };
const make = (secret?: string) => ({ DB: d1(), ASSETS, ADMIN_TOKEN: KEY, SITE_MODE: 'demo', ...(secret !== undefined ? { SELLER_IDENTITY: secret } : {}) });
const call = async (env: unknown, path: string, o: { method?: string; body?: unknown; auth?: boolean } = {}) => {
  const r = await worker.fetch(new Request(BASE + path, { method: o.method || 'GET', headers: { origin: BASE, 'cf-connecting-ip': '10.4.4.4', ...(o.body !== undefined ? { 'content-type': 'application/json' } : {}), ...(o.auth ? { authorization: `Bearer ${KEY}` } : {}) }, ...(o.body !== undefined ? { body: JSON.stringify(o.body) } : {}) }), env, ctx);
  while (waits.length) await Promise.all(waits.splice(0));
  return { status: r.status, text: new TextDecoder('latin1').decode(new Uint8Array(await r.arrayBuffer())) };
};
const cat = JSON.parse(readFileSync('dist/data/catalog.json', 'utf8')) as { products: { id: string; unit?: string; status: string; variants: { id: string }[] }[] };
const metre = cat.products.filter(p => p.status === 'published' && p.unit !== 'piece' && p.variants.length);
async function order(env: { DB: ReturnType<typeof d1> }) {
  const r = await call(env, '/api/orders', { method: 'POST', body: { number: `LN-2612-0${Math.floor(Math.random() * 900 + 100)}`, method: 'home', country: 'FR', city: 'Lyon', postcode: '69003', first: 'Camille', last: 'T', name: 'Camille Martin', address: '5 rue du Tissu', email: 'camille@example.com', phone: '0611223344', lines: [{ v: metre[0].variants[0].id, q: 300 }] } });
  assert.equal(r.status, 200, r.text);
  return ((await env.DB.prepare('SELECT id FROM shipments ORDER BY created_at DESC LIMIT 1').bind().all()).results[0] as { id: string }).id;
}

test('the Worker prints the secret on the bill only, to the signed-in team; never on the label, a public answer or a static file', async () => {
  const env = make(SECRET), id = await order(env);
  const billP = await call(env, `/api/station/pdf?jobs=${id}:bill`, { auth: true });
  assert.equal(billP.status, 200);
  assert.ok(billP.text.includes('TISSAGES IMAGINAIRES') && billP.text.includes('fr00999999999'), 'on the bill');
  const label = await call(env, `/api/station/pdf?jobs=${id}:label`, { auth: true }), ticket = await call(env, `/api/station/pdf?jobs=${id}:ticket`, { auth: true });
  assert.equal(label.status, 200);
  assert.ok(!label.text.includes('TISSAGES') && !ticket.text.includes('TISSAGES'), 'never on the label or the ticket');
  assert.equal((await call(env, `/api/station/pdf?jobs=${id}:bill`)).status, 401, 'signed in only');
  // the public answers of the same Worker never carry it
  for (const p of ['/api/delivery/config', '/api/shop-state', '/fr/', '/fr/mentions-legales/', '/fr/cgv/', '/llms.txt']) {
    const r = await call(env, p);
    assert.ok(!r.text.includes('TISSAGES') && !r.text.includes('fr00999999999') && !r.text.includes('00099999900011'), p);
  }
  // without the secret, the bill is the paper as before; a broken secret is ignored the same way
  for (const s of [undefined, '{"name":']) {
    const e2 = make(s), id2 = await order(e2), b2 = await call(e2, `/api/station/pdf?jobs=${id2}:bill`, { auth: true });
    assert.equal(b2.status, 200);
    assert.ok(!b2.text.includes('TISSAGES') && !b2.text.includes('Intracommunautaire'), String(s));
  }
});

test('no static file and no source file holds a seller value; only the secret does', () => {
  const files: string[] = [];
  const walk = (d: string) => { for (const f of readdirSync(d)) { const p = join(d, f); if (statSync(p).isDirectory()) walk(p); else files.push(p); } };
  walk('dist'); walk('src');
  // the wording that names the company's ids appears in code only (labels), never with a value after it
  for (const f of files) {
    const s = readFileSync(f, 'latin1');
    assert.ok(!/Intracommunautaire : [A-Za-z]{2}\d/.test(s) && !/SIRET : \d{9,}/.test(s), f);
  }
  // the secret is read in one place
  const readers = files.filter(f => f.endsWith('.ts') && /\.SELLER_IDENTITY\b/.test(readFileSync(f, 'utf8')) && !/seller-identity\.ts$/.test(f));
  assert.deepEqual(readers, []);
});
