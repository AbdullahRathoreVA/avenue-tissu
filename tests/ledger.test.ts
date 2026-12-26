// The two ledgers (Project Omega, package A, step A6; acceptance T-A7), for the shop's one owner (owner, 19 December
// 2026: one owner, no partners, no names): the owner's account may go negative and comes back, a reversal restores the
// figures exactly, a closed month refuses entries, and the monthly VAT table is the sum of the invoices. What the
// two-partner ledger stored before (rows of partner A or B, the names, the part of the result) is read as the one
// owner's: nothing lost, nothing rewritten. Pure functions first, then the same through the Worker on an in-memory
// database.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { DEFAULT_LEDGER_SETTINGS, checkEntry, checkReversal, cleanLedgerSettings, costOfLines, isClosed, liveEntries, monthly, payerOf, summarise, type Entry } from '../src/core/ledger.ts';
import { monthlyVat, type VatLine } from '../src/core/vat.ts';

const S = { ...DEFAULT_LEDGER_SETTINGS }, TODAY = '2026-12-03';
let n = 0;
const e = (kind: Entry['kind'], day: string, amountMinor: number, more: Partial<Entry> = {}): Entry => ({ id: `e${++n}`, kind, day, amountMinor, ...more });

test('T-A7 the owner’s account: the whole result is the owner’s, a balance that goes negative and comes back', () => {
  const list: Entry[] = [
    e('purchase', '2026-11-20', 50_000, { payer: 'owner' }),            // the owner buys cloth out of pocket: the shop owes the owner 500
    e('sale', '2026-12-01', 10_000, { cogsMinor: 4_000, ref: 'AT-2026-0001' }),
    e('expense', '2026-12-01', 3_000, { payer: 'shop', category: 'advertising' }),
  ];
  let s = summarise(list);
  assert.deepEqual([s.salesMinor, s.cogsMinor, s.expensesMinor, s.resultMinor], [10_000, 4_000, 3_000, 3_000]);
  assert.deepEqual(s.owner, { paidInMinor: 50_000, withdrawnMinor: 0, balanceMinor: 53_000 }, 'paid out of pocket + the whole result');
  assert.equal(s.stockMinor, 46_000, 'cloth bought and not sold yet, at purchase price');
  assert.equal(s.shopMinor, 7_000, 'sales received minus what the shop itself paid');
  assert.equal(s.expenses.advertising, 3_000);
  assert.ok(!('partners' in s), 'no partner and no split of the result');
  // the owner takes 600 out: the owner now owes the shop
  list.push(e('withdrawal', '2026-12-02', 60_000, { payer: 'owner' }));
  s = summarise(list);
  assert.deepEqual([s.owner.withdrawnMinor, s.owner.balanceMinor, s.shopMinor], [60_000, -7_000, -53_000], 'the balance may go negative');
  // the owner pays the next cloth out of pocket: settled
  list.push(e('purchase', '2026-12-03', 7_000, { payer: 'owner' }));
  s = summarise(list);
  assert.equal(s.owner.balanceMinor, 0);
  assert.equal(s.owner.balanceMinor, s.owner.paidInMinor + s.resultMinor - s.owner.withdrawnMinor);
  // a loss is the owner's too: paid by the shop it lowers the balance, paid out of pocket it is already counted
  const byShop = summarise([e('expense', '2026-12-01', 2_001, { payer: 'shop', category: 'software' })]);
  assert.deepEqual([byShop.resultMinor, byShop.owner.balanceMinor], [-2_001, -2_001]);
  const byOwner = summarise([e('expense', '2026-12-01', 2_001, { payer: 'owner', category: 'software' })]);
  assert.deepEqual([byOwner.resultMinor, byOwner.owner.paidInMinor, byOwner.owner.balanceMinor], [-2_001, 2_001, 0]);
  // month by month: the result of each month and the owner's balance at its end
  assert.deepEqual(monthly(list), [
    { month: '2026-11', salesMinor: 0, cogsMinor: 0, expensesMinor: 0, resultMinor: 0, balanceMinor: 50_000 },
    { month: '2026-12', salesMinor: 10_000, cogsMinor: 4_000, expensesMinor: 3_000, resultMinor: 3_000, balanceMinor: 0 },
  ]);
  assert.equal(costOfLines([{ unit: 'm', qty: 250, costMinor: 150 }, { unit: 'piece', qty: 2, costMinor: 90 }, { unit: 'm', qty: 100, costMinor: null }]), 375 + 180);
});

test('the two-partner ledger counts for the one owner: partner A or B is the owner, a payment between them moves nothing', () => {
  assert.deepEqual(['a', 'b', 'owner', 'shop', null, undefined, '', 'c', 1].map(payerOf), ['owner', 'owner', 'owner', 'shop', undefined, undefined, undefined, undefined, undefined]);
  // the entries of the old two-partner test: A bought cloth, the shop paid the advertising, B took money out, then B paid A back
  const old: Entry[] = [
    e('purchase', '2026-11-20', 50_000, { payer: payerOf('a') }),
    e('sale', '2026-12-01', 10_000, { cogsMinor: 4_000, ref: 'AT-2026-0001' }),
    e('expense', '2026-12-01', 3_000, { payer: payerOf('shop'), category: 'advertising' }),
    e('withdrawal', '2026-12-02', 10_000, { payer: payerOf('b') }),
    e('transfer', '2026-12-03', 8_500, { payer: payerOf('b') }),
  ];
  // the two partners' balances were 43 000 (A) and 0 (B): the owner's balance is their sum, nothing is lost
  const s = summarise(old);
  assert.deepEqual(s.owner, { paidInMinor: 50_000, withdrawnMinor: 10_000, balanceMinor: 43_000 });
  assert.equal(s.shopMinor, 10_000 - 3_000 - 10_000);
  assert.equal(s.entries, 5, 'the old payment stays in the list');
  assert.deepEqual(summarise(old.filter(x => x.kind !== 'transfer')).owner, s.owner, 'it changes no figure');
});

test('T-A7 entries are never edited: a reversal restores the figures, once', () => {
  const base: Entry[] = [e('purchase', '2026-12-01', 20_000, { payer: 'owner' }), e('sale', '2026-12-01', 9_000, { cogsMinor: 3_000 })];
  const before = summarise(base);
  const wrong = e('expense', '2026-12-02', 123_456, { payer: 'shop', category: 'other' });
  const withWrong = [...base, wrong];
  assert.notDeepEqual(summarise(withWrong).owner, before.owner);
  const ok = checkReversal(withWrong, wrong.id, S, TODAY);
  assert.ok(ok.ok);
  const reversed = [...withWrong, e('reversal', TODAY, wrong.amountMinor, { ref: wrong.id })];
  const after = summarise(reversed);
  assert.deepEqual({ ...after, entries: 0, reversed: 0 }, { ...before, entries: 0, reversed: 0 }, 'the figures are exactly what they were');
  assert.equal(after.reversed, 1);
  assert.equal(liveEntries(reversed).length, 2);
  assert.equal(reversed.length, 4, 'nothing is deleted: the wrong entry and its reversal stay in the list');
  assert.deepEqual(checkReversal(reversed, wrong.id, S, TODAY), { ok: false, error: 'this entry is already reversed' });
  assert.equal(checkReversal(reversed, reversed[3].id, S, TODAY).ok, false, 'a reversal is not reversed');
  assert.deepEqual(checkReversal(reversed, 'nope', S, TODAY), { ok: false, error: 'no such entry' });
});

test('T-A7 what the server accepts: real days, amounts above zero, who paid (the owner or the shop); a closed month refuses', () => {
  const good = checkEntry({ kind: 'expense', day: '2026-12-01', amountMinor: 2500, payer: 'owner', category: 'advertising', note: ' Meta <ads>  décembre ' }, S, TODAY);
  assert.deepEqual(good, { ok: true, entry: { day: '2026-12-01', kind: 'expense', amountMinor: 2500, payer: 'owner', category: 'advertising', note: 'Meta ads décembre' } });
  assert.deepEqual(checkEntry({ kind: 'purchase', day: '2026-12-01', amountMinor: 100, payer: 'shop' }, S, TODAY), { ok: true, entry: { day: '2026-12-01', kind: 'purchase', amountMinor: 100, payer: 'shop' } });
  // a withdrawal is the owner's: nothing to choose
  assert.deepEqual(checkEntry({ kind: 'withdrawal', day: '2026-12-01', amountMinor: 100 }, S, TODAY), { ok: true, entry: { day: '2026-12-01', kind: 'withdrawal', amountMinor: 100, payer: 'owner' } });
  // a back office opened before the change still sends partner A or B: the entry is the owner's
  for (const partner of ['a', 'b']) {
    assert.deepEqual(checkEntry({ kind: 'purchase', day: '2026-12-01', amountMinor: 100, partner }, S, TODAY), { ok: true, entry: { day: '2026-12-01', kind: 'purchase', amountMinor: 100, payer: 'owner' } });
    assert.deepEqual(checkEntry({ kind: 'withdrawal', day: '2026-12-01', amountMinor: 100, partner }, S, TODAY), { ok: true, entry: { day: '2026-12-01', kind: 'withdrawal', amountMinor: 100, payer: 'owner' } });
  }
  const bad: [Record<string, unknown>, RegExp][] = [
    [{ kind: 'sale', day: '2026-12-01', amountMinor: 100 }, /invoices/],
    [{ kind: 'reversal', day: '2026-12-01', amountMinor: 100 }, /choose/],
    [{ kind: 'gift', day: '2026-12-01', amountMinor: 100 }, /choose/],
    [{ kind: 'transfer', day: '2026-12-01', amountMinor: 100, payer: 'owner' }, /choose/],
    [{ kind: 'purchase', day: '2026-02-30', amountMinor: 100, payer: 'owner' }, /real day/],
    [{ kind: 'purchase', day: '2026-12-04', amountMinor: 100, payer: 'owner' }, /future/],
    [{ kind: 'purchase', day: '2026-12-01', amountMinor: 0, payer: 'owner' }, /above zero/],
    [{ kind: 'purchase', day: '2026-12-01', amountMinor: -5, payer: 'owner' }, /above zero/],
    [{ kind: 'purchase', day: '2026-12-01', amountMinor: 10.5, payer: 'owner' }, /above zero/],
    [{ kind: 'purchase', day: '2026-12-01', amountMinor: 100 }, /who paid: the owner or the shop/],
    [{ kind: 'expense', day: '2026-12-01', amountMinor: 100, payer: 'someone', category: 'other' }, /who paid/],
    [{ kind: 'expense', day: '2026-12-01', amountMinor: 100, payer: 'shop' }, /kind of expense/],
    [{ kind: 'withdrawal', day: '2026-12-01', amountMinor: 100, payer: 'shop' }, /owner takes/],
  ];
  for (const [v, why] of bad) {
    const r = checkEntry(v, S, TODAY);
    assert.ok(!r.ok && why.test(r.error), `${JSON.stringify(v)} -> ${r.ok ? 'accepted' : r.error}`);
    assert.ok(!r.ok && !/partner/i.test(r.error), `no refusal speaks of partners: ${r.ok ? '' : r.error}`);
  }
  const closed = { ...S, closedThrough: '2026-11' };
  assert.ok(isClosed('2026-11-30', closed) && isClosed('2026-10-01', closed) && !isClosed('2026-12-01', closed) && !isClosed('2026-11-30', S));
  const refused = checkEntry({ kind: 'purchase', day: '2026-11-30', amountMinor: 100, payer: 'owner' }, closed, TODAY);
  assert.ok(!refused.ok && /2026-11 is closed/.test(refused.error));
  assert.ok(checkEntry({ kind: 'purchase', day: '2026-12-01', amountMinor: 100, payer: 'owner' }, closed, TODAY).ok);
  // two settings: the closed month and the VAT rate of new invoices; the names and the part of the two-partner ledger are ignored
  assert.deepEqual(DEFAULT_LEDGER_SETTINGS, { closedThrough: '', vatBp: 2000 });
  assert.deepEqual(cleanLedgerSettings({ names: { a: 'Premier', b: 'Second' }, shareBp: 6000, vatBp: 550, closedThrough: '2026-11' }), { closedThrough: '2026-11', vatBp: 550 });
  assert.deepEqual(cleanLedgerSettings({ names: { a: ' x ', b: '<b>' }, shareBp: 12000, vatBp: 'x', closedThrough: '2026-13x' }), { closedThrough: '', vatBp: 2000 });
  assert.deepEqual(cleanLedgerSettings(null), DEFAULT_LEDGER_SETTINGS);
});

test('T-A7 the monthly VAT table is the sum of the invoices, per month and per rate', () => {
  const lines: VatLine[] = [];
  let seed = 7;
  const r = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  for (let i = 0; i < 300; i++) {
    const ttc = 500 + Math.floor(r() * 30000), bp = r() < 0.9 ? 2000 : 550, ht = Math.round((ttc * 10000) / (10000 + bp));
    lines.push({ number: `AT-2026-${String(i + 1).padStart(4, '0')}`, day: `2026-${String(1 + Math.floor(r() * 12)).padStart(2, '0')}-${String(1 + Math.floor(r() * 28)).padStart(2, '0')}`, htMinor: ht, vatMinor: ttc - ht, ttcMinor: ttc, vatBp: bp });
  }
  const table = monthlyVat(lines);
  for (const k of ['htMinor', 'vatMinor', 'ttcMinor'] as const) assert.equal(table.reduce((a, m) => a + m[k], 0), lines.reduce((a, l) => a + l[k], 0), k);
  assert.equal(table.reduce((a, m) => a + m.invoices, 0), 300);
  for (const m of table) {
    const own = lines.filter(l => l.day.startsWith(m.month) && l.vatBp === m.vatBp);
    assert.deepEqual([m.invoices, m.htMinor, m.vatMinor, m.ttcMinor], [own.length, ...(['htMinor', 'vatMinor', 'ttcMinor'] as const).map(k => own.reduce((a, l) => a + l[k], 0))]);
    assert.equal(m.htMinor + m.vatMinor, m.ttcMinor);
  }
  assert.deepEqual(table.map(m => m.month), [...table.map(m => m.month)].sort(), 'oldest month first');
});

// ---------- through the Worker ----------
function d1() {
  const db = new DatabaseSync(':memory:');
  const stmt = (q: string, v: unknown[]) => ({
    bind: (...x: unknown[]) => stmt(q, x.map(y => { if (y === undefined) throw new TypeError('D1_TYPE_ERROR: undefined'); return typeof y === 'boolean' ? Number(y) : y; })),
    all: async () => ({ success: true, results: db.prepare(q).all(...(v as never[])).map(r => ({ ...r })) }),
    run: async () => { const r = db.prepare(q).run(...(v as never[])); return { success: true, meta: { changes: Number(r.changes) } }; },
  });
  return { raw: db, prepare: (q: string) => stmt(q, []), exec: async (q: string) => { db.exec(q); return {}; } };
}
const worker = (await import('../src/worker/index.ts')).default as { fetch(req: Request, env: unknown, ctx: { waitUntil(p: Promise<unknown>): void }): Promise<Response> };
const KEY = 'test-owner-key-0123456789abcdef';
type Acc = { settings: Record<string, unknown>; entries: Entry[]; summary: ReturnType<typeof summarise>; monthly: ReturnType<typeof monthly>; vat: unknown[]; invoices: unknown[]; orders: unknown[]; today: string };
/** A Worker on its own in-memory database, with the owner's key. */
function mk() {
  const DB = d1(), env = { DB, ADMIN_TOKEN: KEY, ASSETS: { fetch: async () => new Response('not found', { status: 404 }) } };
  const call = async (path: string, o: { body?: unknown; auth?: string | null } = {}) => {
    const auth = o.auth === undefined ? KEY : o.auth;
    const r = await worker.fetch(new Request('https://shop.test' + path, { method: o.body !== undefined ? 'POST' : 'GET', headers: { ...(o.body !== undefined ? { 'content-type': 'application/json' } : {}), ...(auth ? { authorization: `Bearer ${auth}` } : {}) }, ...(o.body !== undefined ? { body: JSON.stringify(o.body) } : {}) }), env, { waitUntil() { /* nothing to wait for */ } });
    return { status: r.status, data: await r.json() as Record<string, never> };
  };
  const acc = async () => (await call('/api/admin/accounts')).data as unknown as Acc;
  return { DB, env, call, acc };
}
const iso = (d: Date) => d.toISOString().slice(0, 10);
const now = new Date(), today = iso(now), lastMonthDay = iso(new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 0))), lastMonth = lastMonthDay.slice(0, 7);

test('T-A7 through the Worker: one owner’s account, the VAT rate the only setting; reversal, closing, refusals', async () => {
  const { DB, env, call, acc } = mk();
  for (const path of ['/api/admin/accounts', '/api/admin/accounts/entries', '/api/admin/accounts/settings', '/api/admin/accounts/close'])
    assert.equal((await call(path, path.endsWith('accounts') ? { auth: null } : { auth: null, body: {} })).status, 401, path);
  const empty = await acc();
  assert.deepEqual([empty.entries.length, empty.summary.resultMinor, empty.summary.owner.balanceMinor], [0, 0, 0]);
  assert.deepEqual(empty.settings, { closedThrough: '', vatBp: 2000 }, 'no name to give, no part to set');
  // the one setting saved here is the VAT rate of new invoices; saving it never closes a month
  assert.equal((await call('/api/admin/accounts/settings', { body: { vatBp: 550, closedThrough: '2020-01' } })).status, 200);
  assert.deepEqual((await acc()).settings, { closedThrough: '', vatBp: 550 });
  for (const body of [{}, { vatBp: 'x' }, { vatBp: null }, { vatBp: -1 }, { vatBp: 3001 }]) assert.equal((await call('/api/admin/accounts/settings', { body })).status, 400, JSON.stringify(body));
  assert.equal((await acc()).settings.vatBp, 550, 'a refused rate changes nothing');
  assert.equal((await call('/api/admin/accounts/settings', { body: { vatBp: 2000 } })).status, 200);
  // entries
  const add = (body: Record<string, unknown>) => call('/api/admin/accounts/entries', { body });
  const p = await add({ kind: 'purchase', day: lastMonthDay, amountMinor: 40_000, payer: 'owner', note: 'Rouleaux Peach' });
  assert.equal(p.status, 201);
  assert.equal((await add({ kind: 'expense', day: today, amountMinor: 5_000, payer: 'shop', category: 'advertising' })).status, 201);
  const w = await add({ kind: 'withdrawal', day: today, amountMinor: 3_000 });
  assert.equal(w.status, 201);
  assert.equal((await add({ kind: 'sale', day: today, amountMinor: 1 })).status, 400, 'a sale is never typed in');
  assert.equal((await add({ kind: 'transfer', day: today, amountMinor: 1_000, payer: 'owner' })).status, 400, 'there is no partner to pay');
  assert.equal((await add({ kind: 'purchase', day: today, amountMinor: 0, payer: 'owner' })).status, 400);
  assert.equal((await add({ kind: 'purchase', day: today, amountMinor: 1_000 })).status, 400, 'who paid is asked');
  let a = await acc();
  assert.equal(a.entries.length, 3);
  assert.deepEqual([a.summary.resultMinor, a.summary.owner.paidInMinor, a.summary.owner.withdrawnMinor, a.summary.owner.balanceMinor], [-5_000, 40_000, 3_000, 32_000]);
  assert.deepEqual(a.entries.map(x => `${x.kind} ${x.payer}`).sort(), ['expense shop', 'purchase owner', 'withdrawal owner']);
  assert.ok(!('partners' in a.summary) && a.monthly.every(m => !('a' in m) && !('b' in m) && typeof m.balanceMinor === 'number'));
  // a back office opened before the change still sends partner A or B: the entry is the owner's
  const stale = await add({ kind: 'purchase', day: today, amountMinor: 1_000, partner: 'b' });
  assert.equal(stale.status, 201);
  assert.equal((DB.raw.prepare('SELECT partner FROM ledger_entries WHERE id = ?').get(stale.data.id) as { partner: string }).partner, 'owner');
  a = await acc();
  assert.equal(a.summary.owner.balanceMinor, 33_000);
  // a reversal: the figures come back, the two rows stay
  const before = a.summary;
  const wrong = await add({ kind: 'expense', day: today, amountMinor: 99_999, payer: 'shop', category: 'other' });
  assert.equal((await acc()).summary.owner.balanceMinor, 33_000 - 99_999);
  assert.equal((await call(`/api/admin/accounts/entries/${wrong.data.id}/reverse`, { body: { note: 'typed twice' } })).status, 200);
  a = await acc();
  assert.deepEqual({ ...a.summary, entries: 0, reversed: 0 }, { ...before, entries: 0, reversed: 0 });
  assert.equal(a.entries.length, 6);
  assert.equal((await call(`/api/admin/accounts/entries/${wrong.data.id}/reverse`, { body: {} })).status, 409);
  assert.equal((await call('/api/admin/accounts/entries/no-such-entry/reverse', { body: {} })).status, 404);
  // closing: only a finished month, only forward
  assert.equal((await call('/api/admin/accounts/close', { body: { month: today.slice(0, 7) } })).status, 400, 'the running month cannot be closed');
  assert.equal((await call('/api/admin/accounts/close', { body: { month: 'décembre' } })).status, 400);
  assert.equal((await call('/api/admin/accounts/close', { body: { month: lastMonth } })).status, 200);
  assert.equal((await call('/api/admin/accounts/close', { body: { month: lastMonth } })).status, 409);
  const late = await add({ kind: 'purchase', day: lastMonthDay, amountMinor: 1_000, payer: 'owner' });
  assert.equal(late.status, 400);
  assert.match(String(late.data.error), /is closed/);
  assert.equal((await add({ kind: 'purchase', day: today, amountMinor: 1_000, payer: 'shop' })).status, 201, 'the open month still takes entries');
  // an entry of a closed month can still be corrected: the reversal is dated today, in the open month
  assert.equal((await call(`/api/admin/accounts/entries/${p.data.id}/reverse`, { body: {} })).status, 200);
  a = await acc();
  assert.equal(a.settings.closedThrough, lastMonth);
  assert.equal(a.summary.owner.paidInMinor, 1_000, 'the purchase of the closed month is cancelled; the one sent by the old page stays');
  assert.equal(a.entries.find(x => x.kind === 'reversal' && x.ref === p.data.id)?.day, today);
  assert.equal((await call('/api/admin/accounts/settings', { body: { vatBp: 2000 } })).status, 200);
  assert.equal((await acc()).settings.closedThrough, lastMonth, 'saving the VAT rate keeps the closed month');
  // malformed requests
  const bad = await worker.fetch(new Request('https://shop.test/api/admin/accounts/entries', { method: 'POST', headers: { authorization: `Bearer ${KEY}` }, body: '{' }), env, { waitUntil() { /* nothing */ } });
  assert.equal(bad.status, 400);
  assert.equal((await call('/api/admin/accounts/nope')).status, 404);
});

test('what the two-partner ledger stored is read as the one owner’s: nothing lost, nothing rewritten', async () => {
  const { DB, call, acc } = mk();
  assert.equal((await call('/api/admin/accounts')).status, 200, 'the tables exist');
  // rows and settings exactly as the two-partner ledger wrote them: A bought cloth and paid the postage, the shop paid the
  // advertising, B took money out and then paid A back
  const put = DB.raw.prepare('INSERT INTO ledger_entries (id, at, day, kind, amount_minor, partner, category, cost_minor, ref, note, by) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)');
  const rows: [string, string, string, number, string | null, string | null, number | null, string | null][] = [
    ['old-row-1', '2026-11-20', 'purchase', 50_000, 'a', null, null, null],
    ['old-row-2', '2026-12-01', 'sale', 10_000, null, null, 4_000, 'AT-2026-0001'],
    ['old-row-3', '2026-12-01', 'expense', 3_000, 'shop', 'advertising', null, null],
    ['old-row-4', '2026-12-02', 'withdrawal', 10_000, 'b', null, null, null],
    ['old-row-5', '2026-12-03', 'transfer', 8_500, 'b', null, null, null],
    ['old-row-6', '2026-12-03', 'expense', 2_000, 'a', 'postage', null, null],
  ];
  rows.forEach(([id, day, kind, amount, partner, category, cost, ref], i) => put.run(id, `2026-12-03T10:00:0${i}.000Z`, day, kind, amount, partner, category, cost, ref, null, 'owner'));
  DB.raw.prepare("INSERT INTO accounts_conf (key, value, updated_at) VALUES ('settings', ?, ?)").run(JSON.stringify({ names: { a: 'Premier', b: 'Second' }, shareBp: 6000, closedThrough: '2026-10', vatBp: 550 }), '2026-12-03T00:00:00.000Z');
  const stored = () => JSON.stringify([DB.raw.prepare('SELECT * FROM ledger_entries ORDER BY id').all(), DB.raw.prepare('SELECT * FROM accounts_conf').all()]);
  const was = stored();
  const a = await acc();
  assert.deepEqual(a.settings, { closedThrough: '2026-10', vatBp: 550 }, 'the names and the part of the result are ignored');
  // the two partners' balances were 44 100 (A) and −1 100 (B) at 60/40: the owner's balance is their sum
  assert.deepEqual(a.summary.owner, { paidInMinor: 52_000, withdrawnMinor: 10_000, balanceMinor: 43_000 });
  assert.deepEqual([a.summary.resultMinor, a.summary.shopMinor, a.summary.entries], [1_000, -3_000, 6]);
  assert.deepEqual(a.entries.map(x => [x.id, x.payer ?? '']), [['old-row-1', 'owner'], ['old-row-2', ''], ['old-row-3', 'shop'], ['old-row-4', 'owner'], ['old-row-5', 'owner'], ['old-row-6', 'owner']]);
  assert.deepEqual(a.monthly.map(m => [m.month, m.resultMinor, m.balanceMinor]), [['2026-11', 0, 50_000], ['2026-12', 1_000, 43_000]]);
  assert.equal(stored(), was, 'reading wrote nothing: the rows still say A and B, the settings keep what they held');
  // an old entry can still be cancelled; the old row is kept as written
  assert.equal((await call('/api/admin/accounts/entries/old-row-4/reverse', { body: {} })).status, 200);
  assert.equal((await acc()).summary.owner.balanceMinor, 53_000);
  assert.equal((DB.raw.prepare("SELECT partner FROM ledger_entries WHERE id = 'old-row-4'").get() as { partner: string }).partner, 'b');
  // when the owner next saves the VAT rate, the closed month stays and the old names and part are not written again
  assert.equal((await call('/api/admin/accounts/settings', { body: { vatBp: 2000 } })).status, 200);
  assert.deepEqual(JSON.parse((DB.raw.prepare("SELECT value FROM accounts_conf WHERE key = 'settings'").get() as { value: string }).value), { closedThrough: '2026-10', vatBp: 2000 });
});
