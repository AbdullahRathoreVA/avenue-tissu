// Owner's order 3 of 10 Dec 2026, the « Déstockage » in the back office (owner only, English and French like the rest of
// the admin), written before the panel:
//   DA1  the panel: the rule in plain words, the price field said to be the price shoppers pay, the list « Déstockage »
//        with a button to take each fabric out, the owner's menu switch (automatic, always, never) and the record of changes
//   DA2  the form read back: the whole fabric or chosen colours; checked like the server (below the normal shown price,
//        never under the confirmed cost; with no confirmed cost a warning and the owner's tick for this very price)
//   DA3  taking out, the menu switch, and an unchanged entry keeping its first day
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { clearanceFromForm, clearanceMenuFromForm, clearancePart, clearanceOut } from '../src/client/admin-pricing.ts';
import { clearanceShapeError } from '../src/core/clearance.ts';

const TODAY = '2027-03-10';
const fab = (id: string, o: Record<string, unknown> = {}) => ({ id, ref: id.toUpperCase(), name: `Tissu ${id}`, entered: 300, normal: 375, sale: 300, costMinor: 200, firstSaleDay: null, realDays: 0,
  colours: [{ id: `${id}-01`, name: 'Vert', normal: 375 }, { id: `${id}-02`, name: 'Bleu', normal: 375 }], ...o });
const view = (o: Record<string, unknown> = {}) => ({ today: TODAY, markupPct: 25, salePct: 20, paymentLive: false, periods: [], sales: [], products: [fab('at-000001'), fab('at-000002', { costMinor: null })],
  costChecked: { 'at-000001': { day: '2027-01-02', costMinor: 200 } }, clearance: [], clearanceMenu: null, clearanceLive: [], clearanceLog: [], ...o }) as never;
const fd = (o: Record<string, string>, colours: string[] = []) => ({ get: (k: string) => o[k] ?? null, getAll: (k: string) => k === 'dstColours' ? colours : [] }) as unknown as FormData;

test('DA1: the panel: the rule, the price shoppers pay, the list with « Take out », the menu switch, the record', () => {
  const empty = clearancePart(view(), true);
  assert.match(empty, /<h3[^>]*>Déstockage<\/h3>/);
  assert.match(empty, /Nothing is in Déstockage\./);
  assert.match(empty, /name="dstPrice"/);
  assert.match(empty, /the price shoppers pay/i, 'said next to the field');
  assert.match(empty, /L442-5/);
  assert.match(empty, /<select name="dstMenu"[\s\S]*value="auto" selected[\s\S]*value="always"[\s\S]*value="never"/);
  assert.match(empty, /name="dstNoCost"/);
  for (const w of ['soldes', 'liquidation']) assert.doesNotMatch(empty.replace(/«[^»]*»/g, ''), new RegExp(`\\b${w}\\b`, 'i'), 'the panel never names the shop’s Déstockage so');
  const inIt = clearancePart(view({ clearance: [{ id: 'at-000001', minor: 300, since: '2027-03-01' }, { id: 'at-000002', minor: 350, colours: ['at-000002-02'], since: TODAY, noCost: { day: TODAY, minor: 350 } }],
    clearanceLive: [{ id: 'at-000001', minor: 300, was: 375 }], clearanceMenu: 'never',
    clearanceLog: [{ at: '2027-03-01T09:00:00.000Z', id: 'at-000001', action: 'in', minor: 300, colours: null, by: 'owner' }] }), true);
  assert.equal((inIt.match(/data-dst-out="at-00000[12]"/g) || []).length, 2, 'a Take out button per fabric');
  assert.match(inIt, /Take out/);
  assert.match(inIt, /Tissu at-000001[\s\S]*On the shop[\s\S]*crossed-out/, 'applied, with its allowed earlier price');
  assert.match(inIt, /Tissu at-000002[\s\S]*Bleu[\s\S]*Not applied today/, 'the other one is held (it is not in the live list)');
  assert.match(inIt, /value="never" selected/);
  assert.match(inIt, /Record of changes[\s\S]*Put in/);
  // read-only: no form, no button
  const ro = clearancePart(view({ clearance: [{ id: 'at-000001', minor: 300, since: TODAY }] }), false);
  assert.doesNotMatch(ro, /data-dst-out|<form/);
});

test('DA2: the form read back and checked like the server', () => {
  const p = view();
  // the whole fabric, below its normal price and above its confirmed cost
  assert.deepEqual(clearanceFromForm(fd({ dstId: 'at-000001', dstPrice: '3,00', dstWhat: 'all' }), p, TODAY), [{ id: 'at-000001', minor: 300, since: TODAY }]);
  assert.deepEqual(clearanceFromForm(fd({ dstId: 'at-000001', dstPrice: '2.5', dstWhat: 'all' }), p, TODAY)[0].minor, 250);
  // chosen colours
  assert.deepEqual(clearanceFromForm(fd({ dstId: 'at-000001', dstPrice: '3,00', dstWhat: 'some' }, ['at-000001-02']), p, TODAY), [{ id: 'at-000001', minor: 300, colours: ['at-000001-02'], since: TODAY }]);
  assert.throws(() => clearanceFromForm(fd({ dstId: 'at-000001', dstPrice: '3,00', dstWhat: 'some' }), p, TODAY), /Tick at least one colour/);
  // never above (nor at) the normal shown price
  assert.throws(() => clearanceFromForm(fd({ dstId: 'at-000001', dstPrice: '3,75', dstWhat: 'all' }), p, TODAY), /below its normal price/);
  assert.throws(() => clearanceFromForm(fd({ dstId: 'at-000001', dstPrice: '4', dstWhat: 'all' }), p, TODAY), /below its normal price/);
  // never under the confirmed cost (L442-5)
  assert.throws(() => clearanceFromForm(fd({ dstId: 'at-000001', dstPrice: '1,50', dstWhat: 'all' }), p, TODAY), /confirmed cost/);
  // no confirmed cost: a warning, and the owner's tick for this very price
  assert.throws(() => clearanceFromForm(fd({ dstId: 'at-000002', dstPrice: '3,00', dstWhat: 'all' }), p, TODAY), /no cost confirmed from the invoice/);
  assert.deepEqual(clearanceFromForm(fd({ dstId: 'at-000002', dstPrice: '3,00', dstWhat: 'all', dstNoCost: 'on' }), p, TODAY), [{ id: 'at-000002', minor: 300, since: TODAY, noCost: { day: TODAY, minor: 300 } }]);
  assert.throws(() => clearanceFromForm(fd({ dstId: 'at-000001', dstPrice: 'abc', dstWhat: 'all' }), p, TODAY), /price/);
  assert.throws(() => clearanceFromForm(fd({ dstId: '', dstPrice: '3', dstWhat: 'all' }), p, TODAY), /Choose a fabric/);
  // what it saves has the server's shape
  assert.equal(clearanceShapeError(clearanceFromForm(fd({ dstId: 'at-000002', dstPrice: '3,00', dstWhat: 'some', dstNoCost: 'on' }, ['at-000002-01']), p, TODAY)), null);
});

test('DA3: taking out, the menu switch, an unchanged entry keeps its first day, a changed one starts today', () => {
  const old = { id: 'at-000001', minor: 300, since: '2027-02-01' }, other = { id: 'at-000002', minor: 300, since: '2027-02-01', noCost: { day: '2027-02-01', minor: 300 } };
  const p = view({ clearance: [old, other] });
  assert.deepEqual(clearanceOut(p, 'at-000001'), [other]);
  assert.deepEqual(clearanceOut(view({ clearance: [old] }), 'at-000001'), undefined, 'empty: no list stored');
  // the same price and colours again: kept as it was, with its first day
  assert.deepEqual(clearanceFromForm(fd({ dstId: 'at-000001', dstPrice: '3,00', dstWhat: 'all' }), p, TODAY), [old, other]);
  // a new price: starts again today, in the same place
  assert.deepEqual(clearanceFromForm(fd({ dstId: 'at-000001', dstPrice: '2,80', dstWhat: 'all' }), p, TODAY), [{ id: 'at-000001', minor: 280, since: TODAY }, other]);
  assert.equal(clearanceMenuFromForm(fd({ dstMenu: 'auto' })), undefined);
  assert.equal(clearanceMenuFromForm(fd({ dstMenu: 'always' })), 'always');
  assert.equal(clearanceMenuFromForm(fd({ dstMenu: 'never' })), 'never');
});

test('DA4: the planned sale names a fabric it left out because it is in Déstockage', async () => {
  const { plannedStateText } = await import('../src/client/admin-pricing.ts');
  const html = plannedStateText(view({ planned: { id: 'auto-20', name: '−20 %', pct: 20, days: 14, ids: ['at-000001', 'at-000002'] }, plannedState: { state: 'running', from: TODAY, to: '2027-03-23', out: { 'at-000001': 'clearance' } } }));
  assert.match(html, /Tissu at-000001<\/span>: it is in Déstockage: it keeps its clearance price/);
});
