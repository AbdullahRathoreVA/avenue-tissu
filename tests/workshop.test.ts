// The workshop: when an order must leave (Paris working days, French public holidays, noon cut-off, summer time),
// what the server keeps of an order (never e-mail, phone, street or payment; names and colours from the catalogue,
// not from the visitor), and that a visitor cannot inject markup or unknown fabrics.
import { ensureBuilt } from './dist.ts';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { shipBy, holidaysFR, isWorkingDay, parisTime } from '../src/core/dispatch.ts';
import { workshopOrder, clean } from '../src/worker/workshop.ts';
import { seedDb } from '../src/data/business.ts';
import { loadCatalog } from '../src/data/load.ts';
import { publicCatalog } from '../src/core/catalog.ts';

const paris = (iso: string) => new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Paris', dateStyle: 'short', timeStyle: 'short' }).format(new Date(iso));

test('ship-by: same working day before noon in Paris, otherwise the next working day, 17:00', () => {
  // Monday 30 Nov 2026, 10:30 Paris (09:30 UTC in winter) -> same day 17:00
  assert.deepEqual([shipBy(new Date('2026-11-30T09:30:00Z')).day, paris(shipBy(new Date('2026-11-30T09:30:00Z')).by.toISOString())], ['2026-11-30', '30/11/2026, 17:00']);
  // Monday 12:30 Paris -> Tuesday
  assert.equal(shipBy(new Date('2026-11-30T11:30:00Z')).day, '2026-12-01');
  // Friday afternoon -> Monday; Saturday -> Monday
  assert.equal(shipBy(new Date('2026-12-04T14:00:00Z')).day, '2026-12-07');
  assert.equal(shipBy(new Date('2026-12-05T09:00:00Z')).day, '2026-12-07');
  // Christmas Eve afternoon -> 25th is a holiday, 26th Saturday -> Monday 28th
  assert.equal(shipBy(new Date('2026-12-24T15:00:00Z')).day, '2026-12-28');
  // summer time: 14 July is a holiday; 15 July 09:00 Paris (07:00 UTC) leaves the same day at 17:00 Paris = 15:00 UTC
  assert.equal(shipBy(new Date('2026-07-14T08:00:00Z')).day, '2026-07-15');
  assert.equal(shipBy(new Date('2026-07-15T07:00:00Z')).by.toISOString(), '2026-07-15T15:00:00.000Z');
});

test('French public holidays, including the moving ones', () => {
  const h = holidaysFR(2026);
  for (const d of ['2026-01-01', '2026-04-06', '2026-05-01', '2026-05-08', '2026-05-14', '2026-05-25', '2026-07-14', '2026-08-15', '2026-11-01', '2026-11-11', '2026-12-25']) assert.ok(h.has(d), d);
  assert.equal(h.size, 11);
  assert.equal(isWorkingDay('2026-11-11'), false);
  assert.equal(isWorkingDay('2026-11-12'), true);
  assert.equal(parisTime('2026-03-29', 17).toISOString(), '2026-03-29T15:00:00.000Z'); // the day summer time starts
});

ensureBuilt(); // reads the shared demo build (tests/dist.ts)
const cat = JSON.parse(readFileSync('dist/data/catalog.json', 'utf8')) as { products: { id: string; status: string; variants: { id: string }[] }[] };
const byVariant = new Map<string, any>();
for (const p of cat.products) for (const v of p.variants) byVariant.set(v.id, { p, v });
// with the owner's samples switch off the baked catalogue holds only real fabrics (their numbers live in D1):
// the sample fabrics are then taken from the same source the build uses
if (!cat.products.some(p => !(p as { real?: boolean }).real)) {
  const db = seedDb(loadCatalog());
  for (const p of publicCatalog(db.products, db.rolls, db.settings.lowStockCm, db.settings.newDays ?? 28)) { cat.products.push(p as never); for (const v of p.variants) byVariant.set(v.id, { p, v }); }
}
// a sample fabric: its private design and colour numbers are in data/refs.ts (a real fabric's live in D1)
const v0 = (cat.products.find(p => !(p as { real?: boolean }).real) || cat.products[0]).variants[0].id;

test('what the workshop keeps of an order: no e-mail, phone, street or payment, and only real fabrics', () => {
  const o = workshopOrder({ number: 'LN-2026-0042', method: 'relay', country: 'FR', city: 'Lyon', postcode: '69003', first: 'Camille<script>', last: 'Test', lines: [{ v: v0, q: 200, split: true, rolls: ['R-12', 'bad'] }, { v: 'nope-x', q: 100 }],
    email: 'a@b.c', phone: '0600000000', address: '5 rue X', card: '4242' } as never, byVariant)!;
  assert.ok(o);
  assert.equal(o.who, 'Camillescript T.');
  assert.equal(o.lines.length, 1);
  assert.deepEqual(o.lines[0].rolls, ['R-12']);
  assert.ok(o.lines[0].design && o.lines[0].colourNo, 'design and colour numbers come from the private references');
  const json = JSON.stringify(o);
  for (const k of ['a@b.c', '0600000000', '5 rue X', '4242', '<', '>']) assert.ok(!json.includes(k), k);
});

test('orders the workshop refuses', () => {
  assert.equal(workshopOrder({ method: 'relay', country: 'GB', lines: [{ v: v0, q: 100 }] }, byVariant), null); // no delivery there
  assert.equal(workshopOrder({ method: 'drone', country: 'FR', lines: [{ v: v0, q: 100 }] }, byVariant), null);
  assert.equal(workshopOrder({ method: 'home', country: 'FR', lines: [{ v: v0, q: 5 }] }, byVariant), null); // 5 cm is not a cut
  assert.equal(workshopOrder({ method: 'home', country: 'FR', lines: [] }, byVariant), null);
  assert.equal(clean('a\u0000b<i>c</i>  d', 50), 'abic/i d'); // no control characters or angle brackets, spaces collapsed
});
