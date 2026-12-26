// The order e-mails in the back office: Sent e-mails, one page in the Money group for the owner alone (never a staff or
// operations code), right after the order archive; the E-mail column of Payments with its state and its Send or Resend
// button; a search that never puts a name or an address in the page's address; and the Help guide's topic (searchable,
// every sentence in French). The server side is tests/order-mail.test.ts.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const store: Record<string, string> = { 'linore.adminLang': 'fr' }, session: Record<string, string> = {};
(globalThis as Record<string, unknown>).localStorage = { getItem: (k: string) => store[k] ?? null, setItem: (k: string, v: string) => { store[k] = v; }, removeItem: (k: string) => { delete store[k]; } };
(globalThis as Record<string, unknown>).sessionStorage = { getItem: (k: string) => session[k] ?? null, setItem: (k: string, v: string) => { session[k] = v; } };
(globalThis as Record<string, unknown>).document = { documentElement: {} };
const { tr, setAlang } = await import('../src/client/admin-i18n.ts');
const { HELP, searchHelp, topicText } = await import('../src/core/help.ts');
const { MAILS_MODS, MAILS_ROUTES, MAILS_TITLE, mailsPage, mailRows, reasonText, stateText } = await import('../src/client/admin-mails.ts');
const { mailCell } = await import('../src/client/admin-payments.ts');

test('Sent e-mails is one owner-only page in the Money group, right after the order archive', () => {
  assert.deepEqual(MAILS_MODS, [['mails', 'Sent e-mails', 'Accounts']]);
  assert.equal(MAILS_ROUTES.mails, mailsPage);
  assert.equal(tr(MAILS_TITLE), 'E-mails envoyés');
  const admin = readFileSync('src/client/admin.ts', 'utf8');
  const block = admin.slice(admin.indexOf("from './admin-mails.ts'"), admin.indexOf('// ---------- end of sent e-mails'));
  assert.ok(block.length > 50, 'the block is there');
  assert.match(block, /ACCESS\.owner\.push\(id\)/);
  assert.match(block, /m\[0\] === 'archive'/);
  assert.doesNotMatch(block, /ACCESS\.(?:operations|staff)/);
  delete session['linore.admin'];
  assert.doesNotMatch(mailsPage().html, /data-mails-find/);
  session['linore.admin'] = JSON.stringify({ role: 'staff', name: 'Adam', live: true, owner: false });
  assert.doesNotMatch(mailsPage().html, /data-mails-find/);
  session['linore.admin'] = JSON.stringify({ role: 'owner', name: 'Owner', live: true, owner: true });
  const page = mailsPage();
  assert.match(page.html, /data-mails-find/);
  assert.match(page.html, /support@avenuetissu\.com/);
  assert.equal(typeof page.bind, 'function');
  // a search goes in the body (POST), never in an address
  const src = readFileSync('src/client/admin-mails.ts', 'utf8');
  assert.match(src, /'\/api\/admin\/mails', q \? \{ method: 'POST', body: \{ q \} \}/);
  assert.doesNotMatch(src, /mails\?q=/);
});

test('each e-mail shows its state and reason in the owner’s language, its attachments, View, and Send or Resend for an order e-mail', async () => {
  session['linore.admin'] = JSON.stringify({ role: 'owner', name: 'Owner', live: true, owner: true });
  setAlang('fr');
  const base = { order_id: '0f0e0d0c-0b0a-4908-8706-050403020100', number: 'CMD-2612-0007', name: 'Lou <b>', to: 'lou@example.test', subject: 'Avenue Tissu · Confirmation de votre commande CMD-2612-0007',
    created_at: '2026-12-19T10:00:00.000Z', sent_at: null, by: 'auto', unconfirmed: false, reason: null };
  const sent = { ...base, id: 'om_1', kind: 'confirmation' as const, state: 'sent' as const, sent_at: '2026-12-19T10:00:05.000Z', files: [{ name: 'CMD-2612-0007-facture.pdf', type: 'application/pdf', bytes: 32718 }, { name: 'conditions-generales-de-vente-v3.pdf', type: 'application/pdf', bytes: 48000 }] };
  const [row] = mailRows([sent]), html = row.join('\n');
  assert.ok(html.includes('Lou &lt;b&gt;') && !html.includes('<b>'), 'a name is only text');
  assert.ok(html.includes('href="/api/admin/mails/om_1/files/0"') && html.includes('href="/api/admin/mails/om_1/files/1"'), 'both attachments open');
  assert.match(html, /data-mail-view="om_1"/);
  assert.match(html, /data-mail-send="0f0e0d0c-0b0a-4908-8706-050403020100" data-kind="confirmation" data-n="CMD-2612-0007" data-again="1">Renvoyer</);
  assert.match(html, /Envoyé/);
  // a shipping e-mail and a review invite are shown, never sent from here
  for (const kind of ['shipped', 'review'] as const) assert.doesNotMatch(mailRows([{ ...sent, id: `${kind === 'shipped' ? 'sn' : 'ri'}_1`, kind, files: [] }])[0].join(''), /data-mail-send/);
  // every state, in French, with its reason
  assert.match(stateText({ state: 'waiting', reason: null, unconfirmed: false, mailer: false }), /En attente du mot de passe de messagerie/);
  assert.match(stateText({ state: 'waiting', reason: null, unconfirmed: false, mailer: true }), /En attente d’envoi/);
  assert.match(stateText({ state: 'failed', reason: '550 5.1.1 No such user', unconfirmed: false }), /Échec.*550 5\.1\.1 No such user/s);
  assert.match(stateText({ state: 'not-sent', reason: 'not sent by itself: more than 14 days after the order', unconfirmed: false }), /Non envoyé.*plus de 14 jours après la commande/s);
  // a payment refunded or disputed in Stripe: the server's own reason (worker/order-mail.ts REFUNDED), in French
  const { REFUNDED } = await import('../src/worker/order-mail.ts');
  assert.match(stateText({ state: 'not-sent', reason: REFUNDED, unconfirmed: false }), /Non envoyé.*remboursé ou contesté dans Stripe ; vérifiez la commande avant de l’envoyer vous-même/s);
  assert.match(stateText({ state: 'sent', reason: null, unconfirmed: true, sent_at: '2026-12-19T10:00:05.000Z' }), /Zoho n’a pas confirmé/);
  assert.equal(reasonText('the exact text of the terms of sale accepted (18 décembre 2026 (v2)) is not kept here: write to the buyer by hand'), 'le texte exact des CGV acceptées (18 décembre 2026 (v2)) n’est pas gardé ici : écrivez vous-même à l’acheteur');
  setAlang('en');
  assert.equal(reasonText('no e-mail address on this order'), 'no e-mail address on this order');
  setAlang('fr');
});

test('Payments: the E-mail column beside each order, with Send for a paid order that has none yet', () => {
  setAlang('fr');
  const p = { id: '0f0e0d0c-0b0a-4908-8706-050403020100', number: 'CMD-2612-0007', status: 'paid' as const, livemode: 1, payment_intent: 'pi_123' };
  assert.match(mailCell(p), /Non envoyé[\s\S]*data-kind="confirmation"[^>]*>Envoyer</, 'a card order with no e-mail line');
  assert.match(mailCell({ ...p, payment_intent: null }), /data-kind="invoice"/, 'paid outside the site: its receipt');
  assert.equal(mailCell({ ...p, livemode: 0 }), '', 'never for a Stripe test order');
  assert.equal(mailCell({ ...p, status: 'expired' as const }), '');
  const line = { kind: 'confirmation' as const, state: 'waiting' as const, reason: null, unconfirmed: false, mailer: false, sentAt: null, copies: 0, logId: 'om_1' };
  assert.match(mailCell({ ...p, mail: line }), /Confirmation de commande[\s\S]*En attente du mot de passe de messagerie[\s\S]*>Envoyer</);
  assert.match(mailCell({ ...p, mail: { ...line, state: 'sent', sentAt: '2026-12-19T10:00:05.000Z', copies: 2 } }), /Envoyé[\s\S]*\(2×\)[\s\S]*data-again="1">Renvoyer</);
  assert.doesNotMatch(mailCell({ ...p, mail: { ...line, state: 'sending' } }), /data-mail-send/, 'nothing to press while it goes');
  assert.doesNotMatch(mailCell({ ...p, status: 'cancelled' as const, mail: { ...line, kind: 'request', state: 'sent', sentAt: '2026-12-19T10:00:05.000Z', copies: 1 } }), /data-mail-send/, 'a cancelled request is not sent again');
  const pay = readFileSync('src/client/admin-payments.ts', 'utf8');
  assert.match(pay, /mailCell\(p\)/);
  assert.match(pay, /data-mail-send/);
});

test('the Help guide explains the order e-mails, finds them in English and French, and every sentence reads French', () => {
  const t = HELP.find(x => x.id === 'order-emails')!;
  assert.ok(t, 'the topic');
  assert.equal(t.section, 'Orders and workshop');
  const text = topicText(t);
  for (const s of ['14 days', 'Payment received', 'Sent e-mails', 'Send', 'Resend', 'View', 'withdrawal', 'Stripe test', 'ZOHO_SMTP_PASSWORD', 'receipt']) assert.ok(text.includes(s), s);
  for (const s of [t.title, t.summary, ...(t.body || []), ...(t.steps || []), ...(t.notes || [])]) {
    assert.ok(!s.includes('@'), `no address in the guide: ${s}`);
    assert.notEqual(tr(s), s, `French: ${s}`);
    assert.equal(tr(tr(s)), tr(s), s);
  }
  for (const q of ['order confirmation e-mail', 'sent e-mails', 'e-mails envoyés', 'confirmation de commande', 'resend the receipt', 'mail password']) assert.equal(searchHelp(q, 3)[0]?.id, 'order-emails', q);
  assert.equal(searchHelp('facture', 3)[0]?.id, 'invoices', 'invoices keep their own topic');
});
