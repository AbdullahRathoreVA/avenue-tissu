// One owner (owner, 19 December 2026: « no need for this partners or names »): the Invoices and ledgers page and its
// Excel workbook show one owner's account, with no partner banner, no names and no part of the result; the VAT rate of
// new invoices and the closing of a month stay. The Help guide, read by the Help page and the Help AI in English and in
// French, speaks of the owner's account only. (The figures themselves are tested in tests/ledger.test.ts.)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const store: Record<string, string> = { 'linore.adminLang': 'fr' };
(globalThis as Record<string, unknown>).localStorage = { getItem: (k: string) => store[k] ?? null, setItem: (k: string, v: string) => { store[k] = v; } };
(globalThis as Record<string, unknown>).document = { documentElement: {} };
const { tr } = await import('../src/client/admin-i18n.ts');
const { FR } = await import('../src/client/admin-fr.ts');
const { HELP, helpStrings, searchHelp } = await import('../src/core/help.ts');
const page = readFileSync(new URL('../src/client/admin-accounts.ts', import.meta.url), 'utf8');
const form = (attr: string) => new RegExp(`<form class="panel form" ${attr}>[\\s\\S]*?</form>`).exec(page)?.[0] || '';
const fields = (attr: string) => [...form(attr).matchAll(/name="(\w+)"/g)].map(m => m[1]);

test('the Invoices and ledgers page: one owner’s account, no partner banner, no names, no part of the result', () => {
  assert.doesNotMatch(page, /partner|associé/i, 'not one word of partners on the page or in its Excel workbook');
  for (const gone of ['partnersNamed', 'settings.names', 'shareBp', 'name="share"', 'name="a"', 'name="b"']) assert.ok(!page.includes(gone), gone);
  // the settings: one field, the VAT rate of new invoices; closing a month keeps its own form
  assert.deepEqual(fields('data-acc-settings'), ['vat']);
  assert.deepEqual(fields('data-close'), ['month']);
  // an entry: what, the date, the amount, who paid (the owner or the shop), the kind of expense, a note
  assert.deepEqual(fields('data-entry'), ['kind', 'day', 'amount', 'payer', 'category', 'note']);
  assert.match(form('data-entry'), /\['purchase', 'expense', 'withdrawal'\]/, 'a purchase, an expense or a withdrawal; no payment between people');
  assert.deepEqual([...form('data-entry').matchAll(/<option value="(owner|shop)">/g)].map(m => m[1]), ['owner', 'shop']);
  for (const fr of ['Compte du propriétaire', 'Solde du propriétaire', 'Le propriétaire (de sa poche)', 'la boutique doit cette somme au propriétaire']) assert.ok(page.includes(fr), fr);
  // the Excel workbook: the owner's account and balance first, then each month, VAT, invoices and orders
  assert.deepEqual([...page.matchAll(/X\.sheet\('([^']+)'/g)].map(m => m[1]), ['Compte du propriétaire', 'Bénéfice', 'Bénéfice par produit', 'Solde du propriétaire', 'Résultat par mois', 'TVA par mois', 'Factures', 'Commandes']);
});

test('the Help guide and the Help AI speak of the owner’s account, never of partners', () => {
  for (const s of helpStrings()) { assert.doesNotMatch(s, /partner/i, s); assert.doesNotMatch(tr(s), /associé/i, tr(s)); }
  for (const t of HELP) assert.ok(!t.keywords.some(k => /partner|associé/i.test(k)), t.id);
  assert.deepEqual(Object.keys(FR).filter(k => /partner/i.test(k)), [], 'no French kept for a sentence that is gone');
  const ledgers = HELP.find(t => t.id === 'ledgers')!;
  assert.equal(ledgers.title, 'Owner’s account, sales and VAT ledger, Excel');
  assert.equal(tr(ledgers.title), 'Compte du propriétaire, journal des ventes et de la TVA, Excel');
  assert.ok((ledgers.body || []).some(s => /one owner/.test(s)), 'the guide says the account is one owner’s');
  assert.ok(searchHelp('owner’s account balance', 3).some(t => t.id === 'ledgers'));
  assert.ok(searchHelp('solde du propriétaire', 3).some(t => t.id === 'ledgers'));
});
