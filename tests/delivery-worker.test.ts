// Delivery and printing through the real Worker routes, on an in-memory database (node:sqlite standing in for D1):
// an order from the shop creates its parcel, its four papers and an alert in one go (never twice); the team's print
// station lists them without the street or phone, gets each paper's data and marks it printed; the print agent leases
// and reports jobs; the hand-over scan marks the parcel handed over and the workshop order shipped, links the carrier's
// tracking number, refuses a bad check digit and can be undone; staff, operations and owner each get only their part.
import { ensureBuilt } from './dist.ts';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { DatabaseSync } from 'node:sqlite';
import { renderDocs } from '../src/core/documents.ts';
import { colissimoKey } from '../src/core/parcel-codes.ts';
import { makeT } from '../src/core/i18n.ts';
import fr from '../src/i18n/fr.ts';

ensureBuilt(); // shared with other test files, moved into place whole (tests/dist.ts)
const worker = (await import('../src/worker/index.ts')).default as { fetch(req: Request, env: unknown, ctx: { waitUntil(p: Promise<unknown>): void }): Promise<Response> };
const { deliveryPurge } = await import('../src/worker/delivery.ts');

// Cloudflare D1's API over node:sqlite (prepare/bind/all/run, exec, batch in one transaction)
function d1() {
  const db = new DatabaseSync(':memory:');
  const stmt = (q: string, v: unknown[]) => ({
    bind: (...x: unknown[]) => stmt(q, x.map(y => { if (y === undefined) throw new TypeError('D1_TYPE_ERROR: undefined'); return typeof y === 'boolean' ? Number(y) : y; })),
    all: async () => ({ success: true, results: db.prepare(q).all(...(v as never[])).map(r => ({ ...r })) }),
    run: async () => { const r = db.prepare(q).run(...(v as never[])); return { success: true, meta: { changes: Number(r.changes) } }; },
  });
  return {
    raw: db,
    prepare: (q: string) => stmt(q, []),
    exec: async (q: string) => { db.exec(q); return {}; },
    batch: async (list: { run(): Promise<unknown> }[]) => { db.exec('BEGIN'); try { const out = []; for (const s of list) out.push(await s.run()); db.exec('COMMIT'); return out; } catch (e) { db.exec('ROLLBACK'); throw e; } },
  };
}
const DB = d1(), KEY = 'test-owner-key-0123456789abcdef', BASE = 'https://shop.test';
const ASSETS = { fetch: async (r: Request | string | URL) => { const p = new URL(String(r instanceof Request ? r.url : r), BASE).pathname; return existsSync(`dist${p}`) ? new Response(readFileSync(`dist${p}`)) : new Response('not found', { status: 404 }); } };
const env = { DB, ASSETS, ADMIN_TOKEN: KEY, SITE_MODE: 'demo' }; // demo: orders and test orders come in through the workshop
const waits: Promise<unknown>[] = [];
const call = async (path: string, o: { method?: string; body?: unknown; auth?: string } = {}) => {
  const r = await worker.fetch(new Request(BASE + path, { method: o.method || 'GET', headers: { ...(o.body !== undefined ? { 'content-type': 'application/json' } : {}), ...(o.auth ? { authorization: `Bearer ${o.auth}` } : {}) }, ...(o.body !== undefined ? { body: JSON.stringify(o.body) } : {}) }), env, { waitUntil: p => { waits.push(p.catch(() => null)); } });
  const type = r.headers.get('content-type') || '';
  return { status: r.status, type, json: type.includes('json') ? await r.json() as any : null, bytes: type.includes('pdf') ? new Uint8Array(await r.arrayBuffer()) : null };
};

const cat = JSON.parse(readFileSync('dist/data/catalog.json', 'utf8')) as { products: { id: string; unit?: string; status: string; priceMinor: number; offer?: unknown; compareAtMinor?: number; variants: { id: string; sku: string }[] }[] };
const metre = cat.products.filter(p => p.status === 'published' && p.unit !== 'piece');
const full = metre.find(p => !p.offer && !(p.compareAtMinor && p.compareAtMinor > p.priceMinor))!;
const v0 = full.variants[0];
// the server's price of today: this test's database sets no Christmas price (core/xmas.ts), so a catalogue built while one
// runs gives its normal price back (normalMinor); otherwise the price it lists
const today = (full as { normalMinor?: number }).normalMinor ?? full.priceMinor;
const order = (over: Record<string, unknown> = {}) => ({ number: 'LN-2612-0042', method: 'home', country: 'FR', city: 'Lyon', postcode: '69003', first: 'Camille', last: 'T', name: 'Camille Testeuse', address: '5 rue du Tissu', phone: '0611223344', key: crypto.randomUUID(), lines: [{ v: v0.id, q: 300 }], ...over });
const t = makeT(fr as Record<string, string>, fr as Record<string, string>);
let staff = '', ops = '', parcelId = '', number = '';

test('an order from the shop creates its parcel, four papers and an alert, never twice', async () => {
  const before = (await call('/api/delivery/alerts', { auth: KEY })).json.last;
  const o = order();
  const r = await call('/api/orders', { method: 'POST', body: o });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  number = r.json.number;
  const again = await call('/api/orders', { method: 'POST', body: o });
  assert.equal(again.json.repeated, true, 'the same key twice is one order');
  const ships = DB.raw.prepare('SELECT * FROM shipments').all() as any[];
  assert.equal(ships.length, 1);
  parcelId = ships[0].id;
  assert.equal(ships[0].number, number);
  assert.deepEqual((DB.raw.prepare('SELECT kind FROM print_jobs WHERE shipment_id = ? ORDER BY created_at').all(parcelId) as any[]).map(j => j.kind), ['ticket', 'label', 'box', 'bill']);
  // the bill is priced here: the line at today's price, delivery from the price table for the parcel's weight
  const bill = JSON.parse(ships[0].bill);
  assert.equal(bill.lines[0].totalMinor, Math.round(today * 3));
  assert.ok(bill.shippingMinor > 0 && ships[0].grams > 150);
  const al = await call(`/api/delivery/alerts?after=${before}`, { auth: KEY });
  assert.equal(al.json.events[0].kind, 'order');
  assert.equal(al.json.events[0].number, number);
  // an order without an address (the TV's test order, an old shop page) makes no parcel
  const bare = await call('/api/orders', { method: 'POST', body: { ...order(), name: '', address: '', key: crypto.randomUUID(), number: 'LN-2612-0043' } });
  assert.equal(bare.status, 200);
  assert.equal((DB.raw.prepare('SELECT COUNT(*) AS n FROM shipments').get() as any).n, 1);
});

test('free delivery: full-price articles reaching the threshold ship free; the server price is on the bill', async () => {
  const q = Math.ceil((8000 * 100) / today / 100) * 100 + 100; // just over 80 € of one full-price fabric
  const r = await call('/api/orders', { method: 'POST', body: order({ number: 'LN-2612-0050', lines: [{ v: v0.id, q }], shipMinor: 999, totalMinor: 1 }) });
  assert.equal(r.status, 200);
  const s = DB.raw.prepare('SELECT * FROM shipments WHERE number = ?').get(r.json.number) as any;
  const bill = JSON.parse(s.bill);
  assert.equal(s.free, 1);
  assert.equal(bill.shippingMinor, 0);
  assert.ok(bill.shippingRegularMinor > 0);
  assert.match(s.note, /another total/, 'a different total sent by the browser is flagged, never used');
});

test('no price row for the service and destination: the bill keeps the price the customer saw, flagged; item numbers on the bill', async () => {
  // Belgium has only La Poste's signed international service in the table: a home order (an old shop page) has no row
  const r = await call('/api/orders', { method: 'POST', body: order({ number: 'LN-2612-0060', country: 'BE', postcode: '1050', city: 'Bruxelles', method: 'home', shipMinor: 990, totalMinor: 1 }) });
  assert.equal(r.status, 200);
  const s = DB.raw.prepare('SELECT * FROM shipments WHERE number = ?').get(r.json.number) as any, bill = JSON.parse(s.bill);
  assert.equal(bill.shippingMinor, 990, 'never a silent 0 €');
  assert.match(s.note, /no delivery price/);
  assert.ok(bill.lines[0].detail.endsWith(v0.sku), 'the colour\'s item number is on the bill line');
  // an absurd figure from a browser is not copied either
  const r2 = await call('/api/orders', { method: 'POST', body: order({ number: 'LN-2612-0061', country: 'BE', postcode: '1050', city: 'Bruxelles', method: 'home', shipMinor: 10_000_000 }) });
  assert.equal(JSON.parse((DB.raw.prepare('SELECT bill FROM shipments WHERE number = ?').get(r2.json.number) as any).bill).shippingMinor, 0);
});

test('who may do what: staff and operations print, hand over and type tracking numbers, the owner runs the settings', async () => {
  for (const p of ['/api/station/queue', '/api/delivery/alerts', '/api/handover/today']) assert.equal((await call(p)).status, 401, p);
  assert.equal((await call('/api/station/queue', { auth: 'not-a-session-token-1234567890' })).status, 401);
  const a = await call('/api/admin/staff', { method: 'POST', body: { name: 'Adam', role: 'staff' }, auth: KEY });
  const b = await call('/api/admin/staff', { method: 'POST', body: { name: 'Sara', role: 'operations' }, auth: KEY });
  staff = (await call('/api/staff/login', { method: 'POST', body: { pin: a.json.pin } })).json.token;
  ops = (await call('/api/staff/login', { method: 'POST', body: { pin: b.json.pin } })).json.token;
  assert.ok(staff && ops);
  for (const p of ['/api/admin/delivery', '/api/admin/shipments', '/api/admin/print']) assert.equal((await call(p, { auth: staff })).status, 401, p);
  // a staff member with their own PIN types a tracking number too (Abdullah, 27 Dec 2026); nobody signed out
  assert.equal((await call('/api/station/tracking', { method: 'POST', body: { id: parcelId, tracking: '' }, auth: staff })).status, 200);
  assert.equal((await call('/api/station/tracking', { method: 'POST', body: { id: parcelId, tracking: '' } })).status, 401);
  const owner = await call('/api/admin/delivery', { auth: KEY });
  assert.equal(owner.status, 200);
  assert.deepEqual(owner.json.carriers.map((c: any) => [c.id, c.connected]), [['manual', true], ['expeditions', true], ['colissimo', false]]);
  assert.ok(owner.json.carriers[2].needs.some((n: string) => /SIRET/.test(n)), 'what a Colissimo account needs is listed');
  // the public delivery prices never carry the sender's details
  const pub = await call('/api/delivery/config');
  assert.ok(pub.json.prices.length > 20 && !('sender' in pub.json));
});

test('the print station: the papers listed without street or phone, their data, printed once for all', async () => {
  const q = await call('/api/station/queue', { auth: staff });
  assert.equal(q.status, 200);
  const p = q.json.parcels.find((x: any) => x.id === parcelId);
  assert.ok(p, 'the parcel is listed');
  assert.deepEqual(p.jobs.map((j: any) => j.kind), ['ticket', 'label', 'box', 'bill']);
  assert.equal(p.lines[0].sku, v0.sku, 'item numbers come with the lines');
  const text = JSON.stringify(q.json);
  for (const secret of ['5 rue du Tissu', '0611223344', 'Testeuse']) assert.ok(!text.includes(secret), secret);
  const d = await call('/api/station/docs', { method: 'POST', body: { jobs: p.jobs.map((j: any) => j.id) }, auth: staff });
  assert.equal(d.status, 200);
  assert.deepEqual(d.json.docs.map((x: any) => x.kind), ['ticket', 'label', 'box', 'bill']);
  const label = d.json.docs.find((x: any) => x.kind === 'label');
  assert.equal(label.doc.data.to.line1, '5 rue du Tissu', 'the label carries the address to print');
  assert.equal(d.json.docs.find((x: any) => x.kind === 'box').doc.data.items[0].sku, v0.sku);
  // the browser makes the PDF from this data: one file, five pages (ticket, label, sticker, bill)
  const pdf = renderDocs(d.json.docs.map((x: any) => x.doc), { t });
  assert.equal(Number(/\/Count (\d+)/.exec(pdf)![1]), 4);
  const server = await call(`/api/station/pdf?jobs=${p.jobs.slice(0, 2).map((j: any) => j.id).join(',')}`, { auth: staff });
  assert.equal(server.type, 'application/pdf');
  assert.equal(new TextDecoder().decode(server.bytes!.slice(0, 8)), '%PDF-1.4');
  const before = (await call('/api/delivery/alerts', { auth: staff })).json.last;
  const m = await call('/api/station/printed', { method: 'POST', body: { jobs: p.jobs.map((j: any) => j.id) }, auth: staff });
  assert.equal(m.json.marked, 4);
  const after = await call('/api/station/queue', { auth: staff });
  const jobs = after.json.parcels.find((x: any) => x.id === parcelId).jobs;
  assert.ok(jobs.every((j: any) => j.state === 'done' && j.by === 'Adam' && j.printed === 1));
  const ev = (await call(`/api/delivery/alerts?after=${before}`, { auth: staff })).json.events;
  assert.deepEqual(ev.map((e: any) => [e.kind, e.number, e.by]), [['printed', number, 'Adam']]);
  assert.equal((await call('/api/station/docs', { method: 'POST', body: { jobs: ['nope'] }, auth: staff })).status, 400);
});

test('hand-over: our label marks the parcel handed over and the order shipped; the carrier label adds its number', async () => {
  const before = (await call('/api/delivery/alerts', { auth: staff })).json.last;
  const r = await call('/api/handover/scan', { method: 'POST', body: { code: number }, auth: staff });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.by, 'Adam');
  const w = (await call('/api/staff/orders', { auth: staff })).json.orders.find((o: any) => o.number === number);
  assert.equal(w.status, 'shipped', 'the workshop order (and so the TV) follows');
  assert.equal((await call('/api/handover/scan', { method: 'POST', body: { code: number }, auth: staff })).json.already, true);
  const ten = '0000148195', tracking = `6A${ten}${colissimoKey(ten)}`;
  const link = await call('/api/handover/scan', { method: 'POST', body: { code: tracking, after: number }, auth: staff });
  assert.equal(link.json.linked, true);
  assert.equal((DB.raw.prepare('SELECT tracking FROM shipments WHERE id = ?').get(parcelId) as any).tracking, tracking);
  assert.equal((await call('/api/handover/scan', { method: 'POST', body: { code: `6A${ten}${(colissimoKey(ten) + 1) % 10}` }, auth: staff })).status, 400, 'bad check digit');
  assert.equal((await call('/api/handover/scan', { method: 'POST', body: { code: 'LN-2612-9999' }, auth: staff })).status, 404);
  const other = `6A0000148196${colissimoKey('0000148196')}`;
  assert.equal((await call('/api/handover/scan', { method: 'POST', body: { code: other }, auth: staff })).status, 409, 'an unknown carrier label needs our label first');
  const ev = (await call(`/api/delivery/alerts?after=${before}`, { auth: staff })).json.events.map((e: any) => e.kind);
  assert.deepEqual(ev, ['tracking', 'handed']);
  const today = await call('/api/handover/today', { auth: staff });
  assert.equal(today.json.parcels[0].number, number);
  // a wrong scan can be undone: the order is ready again
  const u = await call('/api/handover/undo', { method: 'POST', body: { number }, auth: staff });
  assert.equal(u.status, 200);
  assert.equal((await call('/api/staff/orders', { auth: staff })).json.orders.find((o: any) => o.number === number).status, 'ready');
  assert.equal((await call('/api/handover/undo', { method: 'POST', body: { number }, auth: staff })).status, 404);
  // operations may type a tracking number by hand; a wrong one is refused
  assert.equal((await call('/api/station/tracking', { method: 'POST', body: { id: parcelId, tracking: 'XX123' }, auth: ops })).status, 400);
  assert.equal((await call('/api/station/tracking', { method: 'POST', body: { id: parcelId, tracking }, auth: ops })).json.tracking, tracking);
});

test('hand-over: the delivery cost paid for a parcel is noted once, as a delivery expense of the shop (owner, 23 Dec 2026)', async () => {
  // not handed over: nothing to note
  assert.equal((await call('/api/handover/cost', { method: 'POST', body: { number, costMinor: 695 }, auth: staff })).status, 409);
  await call('/api/handover/scan', { method: 'POST', body: { code: number }, auth: staff });
  assert.equal((await call('/api/handover/cost', { method: 'POST', body: { number, costMinor: 0 }, auth: staff })).status, 400, 'an amount is needed');
  assert.equal((await call('/api/handover/cost', { method: 'POST', body: { number, costMinor: 9999999 }, auth: staff })).status, 400);
  assert.equal((await call('/api/handover/cost', { method: 'POST', body: { number, costMinor: 695 } })).status, 401);
  const r = await call('/api/handover/cost', { method: 'POST', body: { number, costMinor: 695 }, auth: staff });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.costMinor, 695);
  // typed twice (two phones): one expense, the first amount stays; the owner cancels it in the accounts to change it
  assert.equal((await call('/api/handover/cost', { method: 'POST', body: { number, costMinor: 800 }, auth: staff })).status, 409);
  const today = await call('/api/handover/today', { auth: staff });
  assert.equal(today.json.parcels.find((p: any) => p.number === number).cost_minor, 695);
  const acc = await call('/api/admin/accounts', { auth: KEY });
  const e = acc.json.entries.filter((x: any) => x.kind === 'expense' && x.category === 'postage');
  assert.equal(e.length, 1);
  assert.deepEqual([e[0].amountMinor, e[0].payer, e[0].ref], [695, 'shop', number]);
  assert.match(e[0].note, new RegExp(number));
  assert.equal(acc.json.summary.expenses.postage, 695);
  // the list of orders carries it, for the Excel and the profit of each order
  const sh = await call('/api/admin/shipments?days=30', { auth: KEY });
  assert.equal(sh.json.shipments.find((x: any) => x.number === number).cost_minor, 695);
  // once the owner cancels that expense, the cost can be typed again
  const cancel = await call(`/api/admin/accounts/entries/${encodeURIComponent(e[0].id)}/reverse`, { method: 'POST', body: {}, auth: KEY });
  assert.equal(cancel.status, 200, JSON.stringify(cancel.json));
  const again = await call('/api/handover/cost', { method: 'POST', body: { number, costMinor: 800 }, auth: staff });
  assert.equal(again.status, 200, JSON.stringify(again.json));
  assert.equal((await call('/api/admin/accounts', { auth: KEY })).json.summary.expenses.postage, 800);
  await call('/api/handover/undo', { method: 'POST', body: { number }, auth: KEY });
});

test('the print agent: pairing, a leased job with its PDF, done or failed, never twice', async () => {
  const st = await call('/api/admin/print/stations', { method: 'POST', body: { name: 'PC atelier' }, auth: KEY });
  assert.ok(st.json.token.length > 30);
  const agent = st.json.token;
  // demonstration orders wait for the owner's go-ahead before a print agent takes them
  assert.equal((await call('/api/print/next', { auth: agent })).status, 204);
  const to = await call('/api/admin/print/test-order', { method: 'POST', body: {}, auth: KEY });
  assert.equal(to.status, 200, JSON.stringify(to.json));
  const job = await call('/api/print/next', { auth: agent });
  assert.equal(job.json.kind, 'ticket');
  assert.ok(atob(job.json.pdf).startsWith('%PDF-1.4'));
  assert.equal((await call(`/api/print/jobs/${job.json.id}`, { method: 'POST', body: { ok: true, lease: 'wrong' }, auth: agent })).status, 409);
  // the job id's colon may come escaped (%3A), as a PowerShell or curl client sends it
  assert.equal((await call(`/api/print/jobs/${encodeURIComponent(job.json.id)}`, { method: 'POST', body: { ok: true, lease: job.json.lease }, auth: agent })).status, 200);
  assert.equal((await call('/api/print/jobs/%E0%A4%A', { method: 'POST', body: { ok: true, lease: 'x' }, auth: agent })).status, 404, 'a broken escape is refused');
  const next = await call('/api/print/next', { auth: agent });
  assert.equal(next.json.kind, 'label');
  const fail = await call(`/api/print/jobs/${next.json.id}`, { method: 'POST', body: { ok: false, error: 'paper out', lease: next.json.lease }, auth: agent });
  assert.equal(fail.json.state, 'failed');
  assert.equal((await call('/api/print/next', { auth: 'not-a-station-key-0123456789abcdefgh' })).status, 401);
});

test('purge: a demonstration order\'s address goes after 30 days, old alerts after 14', async () => {
  const old = new Date(Date.now() - 31 * 864e5).toISOString();
  DB.raw.prepare('UPDATE shipments SET created_at = ? WHERE id = ?').run(old, parcelId);
  DB.raw.prepare("INSERT INTO delivery_events (at, kind, number, by, detail) VALUES (?, 'order', 'X', '', '')").run(new Date(Date.now() - 15 * 864e5).toISOString());
  await deliveryPurge(DB as never, 1);
  const s = DB.raw.prepare('SELECT name, line1, phone, erased_at FROM shipments WHERE id = ?').get(parcelId) as any;
  assert.deepEqual([s.name, s.line1, s.phone, !!s.erased_at], [null, null, null, true]);
  assert.equal((DB.raw.prepare("SELECT COUNT(*) AS n FROM delivery_events WHERE number = 'X'").get() as any).n, 0);
  const d = await call('/api/station/docs', { method: 'POST', body: { jobs: [`${parcelId}:label`, `${parcelId}:box`] }, auth: staff });
  assert.equal(d.json.docs[0].error, 'the address was erased');
  assert.ok(d.json.docs[1].doc, 'the box sticker carries no address and still prints');
  await Promise.all(waits);
});

test('the Expéditions Pro file: operations and owner only, demo orders only when asked, each parcel once, erased with the address', async () => {
  const o = order({ number: 'LN-2612-0077', key: crypto.randomUUID(), nameFirst: 'Camille Anne', nameLast: 'Testeuse', email: 'camille@example.test', address2: 'Bât. B' });
  assert.equal((await call('/api/orders', { method: 'POST', body: o })).status, 200);
  const id = (DB.raw.prepare("SELECT id FROM shipments WHERE number = 'LN-2612-0077'").get() as any).id;
  const row = DB.raw.prepare('SELECT first_name, last_name, email FROM shipments WHERE id = ?').get(id) as any;
  assert.deepEqual([row.first_name, row.last_name, row.email], ['Camille Anne', 'Testeuse', 'camille@example.test']);
  // staff print and hand over, but the file holds every address: operations and the owner only
  assert.equal((await call('/api/station/expeditions', { method: 'POST', body: {}, auth: staff })).status, 403);
  assert.equal((await call('/api/station/expeditions', { method: 'POST', body: {} })).status, 401);
  // every order is a demonstration until real payment: left out unless asked for
  const none = await call('/api/station/expeditions', { method: 'POST', body: {}, auth: ops });
  assert.equal(none.status, 200);
  assert.equal(none.json.count, 0);
  const f = await call('/api/station/expeditions', { method: 'POST', body: { demo: true }, auth: ops });
  assert.equal(f.status, 200, JSON.stringify(f.json));
  assert.ok(f.json.numbers.includes('LN-2612-0077'));
  const lines = f.json.csv.trim().split('\n');
  assert.equal(lines[0].split(',').length, 20);
  const mine = lines.find((l: string) => l.endsWith('"LN-2612-0077"'))!;
  assert.match(mine, /^"Camille Anne","Testeuse","","5 rue du Tissu","Bât. B","69003","Lyon","FR","","0611223344","camille@example.test","","TEST STRIPE - Tissu d’habillement au mètre, 3,00 m","",/);
  assert.match(mine, /,"0\.\d+","30","25","3","\d+\.\d{2}","LN-2612-0077"$/);
  assert.equal(f.json.gaps.category, true, 'no content category code set yet');
  assert.match(f.json.file, /^expeditions-pro-\d{4}-\d{2}-\d{2}\.csv$/);
  // once in a file, a parcel is not in the next one, unless the whole waiting list is asked for again
  assert.ok(!(await call('/api/station/expeditions', { method: 'POST', body: { demo: true }, auth: ops })).json.numbers.includes('LN-2612-0077'));
  assert.ok((await call('/api/station/expeditions', { method: 'POST', body: { demo: true, scope: 'pending' }, auth: KEY })).json.numbers.includes('LN-2612-0077'));
  const q = await call('/api/station/queue', { auth: ops });
  const p = q.json.parcels.find((x: any) => x.id === id);
  assert.ok(p.exported_at, 'the print station shows it is in a La Poste file');
  assert.equal(p.email, undefined, 'the print station list carries no e-mail');
  // the owner's import settings: content category and package sizes, checked
  const s = await call('/api/admin/delivery/expeditions', { method: 'POST', body: { expeditions: { category: 'TEX<01>', bag: [32, 24, 2], box: [0, 25, 999], boxFromGrams: 50 } }, auth: KEY });
  assert.deepEqual(s.json.expeditions, { category: 'TEX01', bag: [32, 24, 2], box: [30, 25, 10], boxFromGrams: 1000 });
  assert.equal((await call('/api/admin/delivery/expeditions', { method: 'POST', body: { expeditions: {} }, auth: ops })).status, 401);
  const g = await call('/api/station/expeditions', { method: 'POST', body: { demo: true, scope: 'pending' }, auth: KEY });
  assert.equal(g.json.gaps.category, false);
  assert.match(g.json.csv, /"TEX01","0\.\d+","32","24","2"/);
  // a parcel handed over or erased is never in the file; the erase clears the names and the e-mail too
  await call(`/api/admin/shipments/${id}/erase`, { method: 'POST', body: {}, auth: KEY });
  const e = DB.raw.prepare('SELECT name, first_name, last_name, email FROM shipments WHERE id = ?').get(id) as any;
  assert.deepEqual([e.name, e.first_name, e.last_name, e.email], [null, null, null, null]);
  assert.ok(!(await call('/api/station/expeditions', { method: 'POST', body: { demo: true, scope: 'pending' }, auth: KEY })).json.numbers.includes('LN-2612-0077'));
});

test('the owner pastes several price rows: all added in one go, or none when one is wrong', async () => {
  const before = (DB.raw.prepare('SELECT COUNT(*) AS n FROM delivery_prices').get() as any).n;
  const rows = Array.from({ length: 14 }, (_, i) => ({ service: 'relay', zone: 'FR', maxGrams: 100 + i * 100, priceMinor: 500 + i, validFrom: '2026-12-02', note: 'Expéditions Pro' }));
  assert.equal((await call('/api/admin/delivery/prices?many=1', { method: 'POST', body: { rows }, auth: ops })).status, 401, 'the owner only');
  const ok = await call('/api/admin/delivery/prices?many=1', { method: 'POST', body: { rows }, auth: KEY });
  assert.equal(ok.json.added, 14, JSON.stringify(ok.json));
  assert.equal((DB.raw.prepare('SELECT COUNT(*) AS n FROM delivery_prices').get() as any).n, before + 14);
  const bad = await call('/api/admin/delivery/prices?many=1', { method: 'POST', body: { rows: [rows[0], { ...rows[1], maxGrams: 5 }] }, auth: KEY });
  assert.equal(bad.status, 400);
  assert.deepEqual(bad.json.bad, [2]);
  assert.equal((DB.raw.prepare('SELECT COUNT(*) AS n FROM delivery_prices').get() as any).n, before + 14, 'nothing added');
});

// ---------- Project Omega, package A (T-A5): contract C2 and the server's price ----------
test('T-A5: /api/delivery/config carries confirmed (false until the owner ticks it), the Pro grid and the packaging', async () => {
  const S = await import('../src/core/shipping.ts');
  let cfg = await call('/api/delivery/config');
  assert.equal(cfg.status, 200);
  assert.equal(cfg.json.confirmed, false);
  assert.deepEqual(cfg.json.settings.packaging, S.PRO_PACKAGING);
  for (const r of S.EXPEDITIONS_PRO_PRICES) assert.ok(cfg.json.prices.some((p: any) => p.id === r.id && p.priceMinor === r.priceMinor && p.zone === 'FR'), r.id);
  assert.equal((await call('/api/admin/delivery/confirmed', { method: 'POST', body: { confirmed: true } })).status, 401, 'the owner only');
  assert.equal((await call('/api/admin/delivery/confirmed', { method: 'POST', body: { confirmed: true }, auth: KEY })).json.confirmed, true);
  cfg = await call('/api/delivery/config');
  assert.equal(cfg.json.confirmed, true);
  assert.equal((await call('/api/admin/delivery', { auth: KEY })).json.confirmed, true);
  await call('/api/admin/delivery/confirmed', { method: 'POST', body: { confirmed: false }, auth: KEY });
  assert.equal((await call('/api/delivery/config')).json.confirmed, false);
  assert.ok(!JSON.stringify(cfg.json).includes('sender'), 'never the sender');
});

test('T-A5: the server prices a parcel with the same functions as the page, product weight per metre included', async () => {
  const S = await import('../src/core/shipping.ts');
  const { priceParcel } = await import('../src/worker/delivery.ts');
  const cfg = (await call('/api/delivery/config')).json, pub = S.cleanPublic(cfg, ['FR', 'BE', 'DE']);
  const p = (weightGm?: number) => ({ id: 'at-000001', material: '', priceMinor: 300, unit: 'm', widthCm: 110, name: { fr: 'Peach' }, variants: [], ...(weightGm ? { weightGm } : {}) }) as never;
  const v = { id: 'v1', colour: 'rose' } as never;
  let seed = 7; const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
  for (let i = 0; i < 200; i++) {
    const qty = 50 + Math.floor(rnd() * 400) * 10, w = rnd() < 0.8 ? 30 + Math.floor(rnd() * 300) : undefined, service = S.SERVICES[Math.floor(rnd() * 3)];
    const server = priceParcel([{ p: p(w), v, qty }], service, { country: 'FR', postcode: '75011' }, cfg.day, [], pub.settings, pub.prices);
    const page = S.basketDelivery([{ unit: 'm', qty, widthCm: 110, weightGm: w, totalMinor: server.subtotalMinor }], { country: 'FR', postcode: '75011' }, cfg.day, pub);
    assert.equal(server.grams, page.grams, `grams ${qty} cm at ${w} g/m`);
    assert.equal(server.quote?.priceMinor ?? null, page.options.find(o => o.service === service)?.priceMinor ?? null, `price ${qty} cm at ${w} g/m by ${service}`);
  }
});
