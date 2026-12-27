// « Imprimer toutes les commandes » (Owner, 27 Dec 2026): one A4 page per order in one print dialog. The server gives
// every paid order not shipped yet by default (never a Stripe test order nor a shipped one), or the orders listed, to
// a signed-in member of the team (staff or operations, own PIN) or the owner (the pages hold the buyer's phone, e-mail and address); each page carries the order
// number with its Code 128 barcode, the date, the buyer, the delivery with the full address or the pick-up point, each
// line's item number, fabric, colour and metres in large type, the order's note, and the « Coupé » and « Emballé » boxes.
import { ensureBuilt } from './dist.ts';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { d1 } from '../scripts/d1-local.ts';
import { code128Modules, code128Decode } from '../src/core/pdf.ts';
import { orderSheetHtml, barcodeSvg, type SheetOrder } from '../src/client/order-sheet.ts';

ensureBuilt();
type Ctx = { waitUntil(p: Promise<unknown>): void };
const worker = (await import('../src/worker/index.ts')).default as { fetch(req: Request, env: unknown, ctx: Ctx): Promise<Response> };
const DB = d1(), KEY = 'test-owner-key-sheets-0123456789ab', BASE = 'https://shop.test';
const ASSETS = { fetch: async (r: Request | string | URL) => { const p = new URL(String(r instanceof Request ? r.url : r), BASE).pathname; return existsSync(`dist${p}`) ? new Response(readFileSync(`dist${p}`)) : new Response('not found', { status: 404 }); } };
const env = { DB, ASSETS, ADMIN_TOKEN: KEY, SITE_MODE: 'demo' } as Record<string, unknown>;
const waits: Promise<unknown>[] = [];
const ctx: Ctx = { waitUntil: (p: Promise<unknown>) => { waits.push(p); } };
const call = async (path: string, o: { method?: string; body?: unknown; auth?: string | null } = {}) => {
  const auth = o.auth === undefined ? KEY : o.auth;
  const r = await worker.fetch(new Request(BASE + path, { method: o.method || 'GET', headers: { origin: BASE, 'cf-connecting-ip': `10.9.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}`, ...(o.body !== undefined ? { 'content-type': 'application/json' } : {}), ...(auth ? { authorization: `Bearer ${auth}` } : {}) }, ...(o.body !== undefined ? { body: JSON.stringify(o.body) } : {}) }), env, ctx);
  while (waits.length) await Promise.all(waits.splice(0));
  return { status: r.status, json: (r.headers.get('content-type') || '').includes('json') ? await r.json() as Record<string, any> : {} as Record<string, any> };
};
const cat = JSON.parse(readFileSync('dist/data/catalog.json', 'utf8')) as { products: { id: string; unit?: string; status: string; variants: { id: string }[] }[] };
const metre = cat.products.filter(p => p.status === 'published' && p.unit !== 'piece' && p.variants.length);
let n = 0;
async function order(o: { real?: boolean; relay?: boolean } = {}) {
  const number = `LN-2612-${String(900 + ++n).padStart(4, '0')}`;
  const r = await call('/api/orders', { method: 'POST', body: { number, method: o.relay ? 'relay' : 'home', relay: o.relay ? 'Tabac de la Gare, 2 place de la Gare' : undefined, country: 'FR', city: 'Lyon', postcode: '69003', first: 'Camille', last: 'Testeuse', name: 'Camille Testeuse', nameFirst: 'Camille', nameLast: 'Testeuse', address: '5 rue du Tissu', phone: '0611223344', email: `sheet${n}@example.com`, lang: 'fr', key: crypto.randomUUID(), lines: metre.slice(0, 2).map(p => ({ v: p.variants[0].id, q: 300 })) } });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  const id = ((await DB.prepare('SELECT id FROM workshop_orders WHERE number = ?').bind(r.json.number).all()).results[0] as { id: string }).id;
  if (o.real !== false) { await DB.prepare('UPDATE workshop_orders SET demo = 0 WHERE id = ?').bind(id).run(); await DB.prepare('UPDATE shipments SET demo = 0 WHERE id = ?').bind(id).run(); }
  return { id, number: r.json.number as string };
}

test('the server: every paid order not shipped yet by default, or the orders listed; the team and the owner, signed in', async () => {
  const a = await order(), b = await order({ relay: true }), demo = await order({ real: false }), gone = await order();
  await DB.prepare("UPDATE workshop_orders SET status = 'shipped' WHERE id = ?").bind(gone.id).run();
  await DB.prepare('UPDATE shipments SET note = ? WHERE id = ?').bind('Appeler avant de livrer', a.id).run();
  const all = await call('/api/station/order-sheets', { method: 'POST', body: {} });
  assert.equal(all.status, 200);
  const numbers = all.json.orders.map((o: SheetOrder) => o.number);
  assert.ok(numbers.includes(a.number) && numbers.includes(b.number), 'the real orders still to ship');
  assert.ok(!numbers.includes(demo.number), 'never a Stripe test order by default');
  assert.ok(!numbers.includes(gone.number), 'never one already shipped');
  const oa = all.json.orders.find((o: SheetOrder) => o.id === a.id) as SheetOrder, ob = all.json.orders.find((o: SheetOrder) => o.id === b.id) as SheetOrder;
  assert.deepEqual([oa.name, oa.phone, oa.email, oa.line1, oa.postcode, oa.city, oa.country, oa.note], ['Camille Testeuse', '0611223344', 'sheet1@example.com', '5 rue du Tissu', '69003', 'Lyon', 'France', 'Appeler avant de livrer']);
  assert.equal(oa.lines.length, 2);
  assert.ok(oa.lines.every(l => l.unit === 'm' && l.qty === 300 && !!l.name && !!l.colour && typeof l.sku === 'string' && l.sku.length > 0), JSON.stringify(oa.lines));
  assert.equal(ob.service, 'relay');
  // the orders listed on the page, whatever their state (a test order included when it is listed)
  const listed = await call('/api/station/order-sheets', { method: 'POST', body: { ids: [demo.id, gone.id] } });
  assert.deepEqual(listed.json.orders.map((o: SheetOrder) => o.number).sort(), [demo.number, gone.number].sort());
  assert.equal(listed.json.orders.find((o: SheetOrder) => o.id === demo.id).demo, true);
  // who may: the owner, operations and staff, each with their own PIN (Abdullah, 27 Dec 2026); nobody signed out
  const s = await call('/api/admin/staff', { method: 'POST', body: { name: 'Adam', role: 'staff' } }), op = await call('/api/admin/staff', { method: 'POST', body: { name: 'Sara', role: 'operations' } });
  const staff = (await call('/api/staff/login', { method: 'POST', body: { pin: s.json.pin }, auth: null })).json.token, ops = (await call('/api/staff/login', { method: 'POST', body: { pin: op.json.pin }, auth: null })).json.token;
  assert.equal((await call('/api/station/order-sheets', { method: 'POST', body: {}, auth: staff })).status, 200);
  assert.equal((await call('/api/station/order-sheets', { method: 'POST', body: {}, auth: 'not-a-session-token-1234567890' })).status, 401);
  assert.equal((await call('/api/station/order-sheets', { method: 'POST', body: {}, auth: ops })).status, 200);
  assert.equal((await call('/api/station/order-sheets', { method: 'POST', body: {}, auth: null })).status, 401);
});

const sample = (over: Partial<SheetOrder> = {}): SheetOrder => ({ id: 'o-0000000001', number: 'CMD-2612-0010', createdAt: '2026-12-27T10:15:00Z', service: 'home', method: 'home', name: 'Camille <Testeuse>', phone: '06 11 22 33 44', email: 'camille@example.test',
  line1: '5 rue du Tissu', line2: 'Bâtiment B', postcode: '69003', city: 'Lyon', country: 'France', relay: '', erased: false, note: 'Merci de bien rouler le velours', demo: false,
  lines: [{ sku: 'AT-000012-03', name: 'Velours lisse', colour: 'Bordeaux', unit: 'm', qty: 300, design: '', colourNo: '' }, { sku: 'AT-000021-01', name: 'Satin duchesse', colour: 'Ivoire', unit: 'm', qty: 150 }], ...over });

test('a staff member with their own PIN prints all orders, types the tracking number and confirms « expédiée » (Abdullah, 27 Dec 2026)', async () => {
  const s = await call('/api/admin/staff', { method: 'POST', body: { name: 'Nadia', role: 'staff' } });
  const staff = (await call('/api/staff/login', { method: 'POST', body: { pin: s.json.pin }, auth: null })).json.token as string;
  const o = await order();
  // « Imprimer toutes les commandes »: the pages with the address, for whoever packs
  const sheets = await call('/api/station/order-sheets', { method: 'POST', body: {}, auth: staff });
  assert.equal(sheets.status, 200);
  assert.ok(sheets.json.orders.some((x: SheetOrder) => x.id === o.id && x.line1 === '5 rue du Tissu'));
  // the number typed by hand on the print station (a label bought at the counter); a wrong one is still refused
  assert.equal((await call('/api/station/tracking', { method: 'POST', body: { id: o.id, tracking: 'not a number' }, auth: staff })).status, 400);
  const tr = '6A' + '0000148999'; const key = (await import('../src/core/parcel-codes.ts')).colissimoKey('0000148999');
  const typed = await call('/api/station/tracking', { method: 'POST', body: { id: o.id, tracking: tr + key }, auth: staff });
  assert.equal(typed.status, 200, JSON.stringify(typed.json));
  assert.equal(((await DB.prepare('SELECT tracking FROM shipments WHERE id = ?').bind(o.id).all()).results[0] as { tracking: string }).tracking, tr + key);
  // « expédiée »: the workshop's step to shipped, by the same staff member
  for (const st of ['cutting', 'ready', 'shipped']) assert.equal((await call(`/api/staff/orders/${o.id}`, { method: 'POST', body: { status: st }, auth: staff })).status, 200, st);
  const row = (await DB.prepare('SELECT status, done_by FROM workshop_orders WHERE id = ?').bind(o.id).all()).results[0] as { status: string; done_by: string };
  assert.equal(row.status, 'shipped');
  assert.match(row.done_by, /Nadia/, 'the move carries who did it');
  // the client shows the button and the field to staff (the server is the gate either way)
  const wk = readFileSync('src/client/admin-workshop.ts', 'utf8'), dl = readFileSync('src/client/admin-delivery.ts', 'utf8');
  assert.match(wk, /\['owner', 'operations', 'staff'\]\.includes/);
  assert.match(dl, /track = role === 'owner' \|\| role === 'operations' \|\| role === 'staff'/);
  // a TV screen's key or no sign-in: nothing
  assert.equal((await call('/api/station/order-sheets', { method: 'POST', body: {}, auth: null })).status, 401);
  assert.equal((await call('/api/station/tracking', { method: 'POST', body: { id: o.id, tracking: '' }, auth: null })).status, 401);
});

test('the pages: one A4 page per order, page breaks, the barcode, the buyer, the delivery, the lines in large type, the boxes', () => {
  const html = orderSheetHtml([sample(), sample({ id: 'o-0000000002', number: 'CMD-2612-0011', service: 'relay', method: 'relay', relay: 'Tabac de la Gare, 2 place de la Gare', line1: '', line2: '', note: '' })]);
  assert.equal(html.match(/<section class="sheet">/g)?.length, 2, 'one page per order');
  assert.match(html, /@page\{size:A4/);
  assert.match(html, /break-after:page;page-break-after:always/);
  for (const x of ['CMD-2612-0010', 'CMD-2612-0011', 'Camille &lt;Testeuse&gt;', '06 11 22 33 44', 'camille@example.test', '5 rue du Tissu', 'Bâtiment B', '69003 Lyon', 'Colissimo à domicile',
    'Colissimo en point de retrait', 'Tabac de la Gare, 2 place de la Gare', 'AT-000012-03', 'Velours lisse', 'Bordeaux', '3,00 m', '1,50 m', 'Merci de bien rouler le velours', 'Aucune note.', 'Coupé', 'Emballé', 'N° d’article', 'Métrage'])
    assert.ok(html.includes(x), x);
  assert.ok(!html.includes('<Testeuse>'), 'the buyer\'s text is escaped');
  // burgundy and gold; lengths and barcodes in black
  assert.match(html, /#692B2A/); assert.match(html, /#D4A265/);
  assert.match(html, /\.len\{[^}]*color:#000/);
  assert.match(barcodeSvg('CMD-2612-0010'), /fill="#000"/);
  // the barcode reads back as the order number (the same Code 128 as our label and box sticker)
  const svg = barcodeSvg('CMD-2612-0010'), rects = [...svg.matchAll(/<rect x="(\d+)" y="0" width="(\d+)"/g)].map(m => [Number(m[1]), Number(m[2])]);
  const widths: number[] = [];
  rects.forEach(([x, w], i) => { if (i) widths.push(x - (rects[i - 1][0] + rects[i - 1][1])); widths.push(w); });
  assert.deepEqual(widths, code128Modules('CMD-2612-0010'));
  assert.equal(code128Decode(widths), 'CMD-2612-0010');
  // an erased address prints no name, phone or e-mail
  const erased = orderSheetHtml([sample({ erased: true })]);
  assert.ok(erased.includes('Adresse effacée') && !erased.includes('camille@example.test') && !erased.includes('5 rue du Tissu'));
  // a Stripe test order says not to ship it
  assert.ok(orderSheetHtml([sample({ demo: true })]).includes('ne pas expédier'));
});
