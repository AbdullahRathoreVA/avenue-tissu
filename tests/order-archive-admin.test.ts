// The order archive in the back office: one page in the Money group for the owner alone (never a staff or operations
// code), « Payment received » asking how the shopper paid, the CRM's note on an erase request, and the Help guide's
// topic (searchable, every sentence in French). The server side (owner-only routes, the record, the end of keeping, the
// purges, the texts of the shop) is tests/order-archive.test.ts.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const store: Record<string, string> = { 'linore.adminLang': 'fr' }, session: Record<string, string> = {};
(globalThis as Record<string, unknown>).localStorage = { getItem: (k: string) => store[k] ?? null, setItem: (k: string, v: string) => { store[k] = v; }, removeItem: (k: string) => { delete store[k]; } };
(globalThis as Record<string, unknown>).sessionStorage = { getItem: (k: string) => session[k] ?? null, setItem: (k: string, v: string) => { session[k] = v; } };
(globalThis as Record<string, unknown>).document = { documentElement: {} };
const { tr } = await import('../src/client/admin-i18n.ts');
const { HELP, searchHelp, topicText } = await import('../src/core/help.ts');
const { ARCHIVE_MODS, ARCHIVE_ROUTES, ARCHIVE_TITLE, ERASE_NOTE, archivePage } = await import('../src/client/admin-archive.ts');

test('Order archive is one owner-only page in the Money group, right after Payments', () => {
  assert.deepEqual(ARCHIVE_MODS, [['archive', 'Order archive', 'Accounts']]);
  assert.equal(ARCHIVE_ROUTES.archive, archivePage);
  assert.equal(tr(ARCHIVE_TITLE), 'Archive des commandes');
  // admin.ts gives it to the owner only: never pushed to the operations or staff roles
  const admin = readFileSync('src/client/admin.ts', 'utf8');
  const block = admin.slice(admin.indexOf("from './admin-archive.ts'"), admin.indexOf('// ---------- end of the order archive'));
  assert.ok(block.length > 50, 'the block is there');
  assert.match(block, /ACCESS\.owner\.push\(id\)/);
  assert.match(block, /m\[0\] === 'payments'/);
  assert.doesNotMatch(block, /ACCESS\.(?:operations|staff)/);
  // a staff code, or no sign-in, gets the sign-in card; the owner gets the search
  delete session['linore.admin'];
  assert.doesNotMatch(archivePage().html, /data-archive-find/);
  session['linore.admin'] = JSON.stringify({ role: 'staff', name: 'Adam', live: true, owner: false });
  assert.doesNotMatch(archivePage().html, /data-archive-find/);
  session['linore.admin'] = JSON.stringify({ role: 'owner', name: 'Owner', live: true, owner: true });
  const page = archivePage();
  assert.match(page.html, /data-archive-find/);
  assert.match(page.html, /120 €/);
  assert.match(page.html, /L213-1/);
  assert.equal(typeof page.bind, 'function');
});

test('« Payment received » asks how the shopper paid and sends it; the CRM tells the owner what an erase request keeps', () => {
  const pay = readFileSync('src/client/admin-payments.ts', 'utf8');
  assert.match(pay, /data-ask-means/);
  for (const v of ['transfer', 'cash', 'paypal', 'card', 'other']) assert.ok(pay.includes(`'${v}'`), v);
  assert.match(pay, /body: paid \? \{ means \} : \{\}/);
  const crm = readFileSync('src/client/admin-crm.ts', 'utf8');
  assert.match(crm, /ERASE_NOTE/);
  for (const s of ['120 €', '10 years', 'Order archive']) assert.ok(ERASE_NOTE.includes(s), s);
  assert.notEqual(tr(ERASE_NOTE), ERASE_NOTE, 'in French too');
  assert.equal(tr(tr(ERASE_NOTE)), tr(ERASE_NOTE));
});

test('the Help guide explains the archive, finds it in English and French, and every sentence reads French', () => {
  const t = HELP.find(x => x.id === 'order-archive')!;
  assert.ok(t, 'the topic');
  assert.equal(t.section, 'Orders and workshop');
  const text = topicText(t);
  for (const s of ['120 €', '10 years', 'Payment received', 'copy', 'erase', 'Stripe test']) assert.ok(text.includes(s), s);
  for (const s of [t.title, t.summary, ...(t.body || []), ...(t.steps || []), ...(t.notes || [])]) {
    assert.ok(!s.includes('@'), `no address in the guide: ${s}`);
    assert.notEqual(tr(s), s, `French: ${s}`);
    assert.equal(tr(tr(s)), tr(s), s);
  }
  assert.ok(!t.keywords.includes('facture'));
  for (const q of ['order archive', 'archive des commandes', 'copie de commande']) assert.equal(searchHelp(q, 3)[0]?.id, 'order-archive', q);
  assert.equal(searchHelp('facture', 3)[0]?.id, 'invoices', 'invoices keep their own topic');
});

test('each archived order offers its text copy, the terms accepted when kept, and a day-of-arrival form from the conclusion to today', async () => {
  const { archiveRows } = await import('../src/client/admin-archive.ts');
  const { DELIVERY_MARGIN_DAYS } = await import('../src/core/order-archive.ts');
  session['linore.admin'] = JSON.stringify({ role: 'owner', name: 'Owner', live: true, owner: true });
  const id = '0f0e0d0c-0b0a-4908-8706-050403020100';
  const item = { id, number: 'CMD-2612-0007', paymentNumber: 'CMD-2612-0007', concludedAt: '2026-12-01T10:00:00.000Z', name: 'Lou', email: 'lou@example.test', totalMinor: 15000, means: 'cash', online: false,
    shippedAt: '2026-12-02T10:00:00.000Z', deliveredAt: null, keepUntil: '2037-03-02T10:00:00.000Z', terms: true, firstDay: '2026-12-01', deliveredDay: '' };
  const [row] = archiveRows([item], '2026-12-19'), html = row.join('\n');
  assert.ok(html.includes(`href="/api/admin/archive/${id}.pdf"`));
  assert.ok(html.includes(`href="/api/admin/archive/${id}.txt"`), 'the text copy');
  assert.ok(html.includes(`href="/api/admin/archive/${id}/terms"`), 'the terms accepted');
  assert.match(html, new RegExp(`<form class="archive-day" data-archive-delivered="${id}">`));
  assert.match(html, /<input type="date" name="date" required min="2026-12-01" max="2026-12-19" value="">/);
  const [done] = archiveRows([{ ...item, deliveredAt: '2026-12-05T12:00:00.000Z', deliveredDay: '2026-12-05', terms: false }], '2026-12-19');
  assert.match(done.join('\n'), /value="2026-12-05"/, 'a recorded day can be corrected');
  assert.ok(!done.join('\n').includes('/terms"'), 'no kept text: no link');
  // the page and the guide say how long a copy waits for its delivery day, in both languages
  assert.ok(archivePage().html.includes(`10 ans et ${DELIVERY_MARGIN_DAYS} jours`));
  const text = topicText(HELP.find(x => x.id === 'order-archive')!);
  for (const s of [`10 years and ${DELIVERY_MARGIN_DAYS} days`, 'Record delivery', 'Text copy', 'Terms accepted', 'another alphabet']) assert.ok(text.includes(s), s);
  for (const q of ['text copy', 'copie texte', 'cgv acceptées']) assert.equal(searchHelp(q, 3)[0]?.id, 'order-archive', q);
  const { setAlang } = await import('../src/client/admin-i18n.ts');
  setAlang('en');
  try { assert.ok(archivePage().html.includes(`10 years and ${DELIVERY_MARGIN_DAYS} days`)); } finally { setAlang('fr'); }
});
