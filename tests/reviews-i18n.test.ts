// The review pieces of Abdullah's order of 11 Dec 2026 read right in every language: on a fabric page the invited label
// is the exact words of the order, the section says how reviews are collected (invites after delivery, nothing hidden
// for being negative, no reward); in the back office every new phrase (review invites, the delivered step of the
// workshop and the staff app) is on screen, reads French and stays French. The sample reviews of that order are gone
// (owner, 18 Dec 2026: nothing simulated), with their label, their line and their place in the « how » text. After the review of 11 Dec: each review's dates, the tag on a review the shop copied in, how
// long reviews stay and how to learn why one was refused, in six languages; the worker's own invite errors read French.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const store: Record<string, string> = { 'linore.adminLang': 'fr' };
(globalThis as Record<string, unknown>).localStorage = { getItem: (k: string) => store[k] ?? null, setItem: (k: string, v: string) => { store[k] = v; } };
(globalThis as Record<string, unknown>).document = { documentElement: {} };
const { tr } = await import('../src/client/admin-i18n.ts');
const LANGS = ['fr', 'en', 'es', 'de', 'it', 'ar'] as const;
const dict = Object.fromEntries(await Promise.all(LANGS.map(async l => [l, (await import(`../src/i18n/${l}.ts`)).default as Record<string, string>])));

const SAMPLE = { fr: 'Exemple d’avis', en: 'Sample review', es: 'Reseña de ejemplo', de: 'Beispielbewertung', it: 'Recensione di esempio', ar: 'مراجعة نموذجية' };
const INVITED = { fr: 'Avis sur invitation', en: 'Invited review', es: 'Reseña por invitación', de: 'Bewertung auf Einladung', it: 'Recensione su invito', ar: 'مراجعة بدعوة' };
const HOW = ['rv.howTitle', 'rv.howInvite', 'rv.howOpen', 'rv.howCheck', 'rv.howOrder', 'rv.howCopied', 'rv.howKeep', 'rv.howRefusal'];
/** On each review: its dates; on a review the shop copied in: how it came. And the month asked in the form. */
const CARD = ['rv.published', 'rv.experience', 'rv.viaMessage', 'rv.viaShop', 'rv.viaPhone', 'rv.viaOther', 'rv.month'];

test('R1: on a fabric page the invited label is the order\'s exact words; no sample label is left in any language', () => {
  for (const l of LANGS) {
    const d = dict[l];
    assert.equal(d['rv.invitedTag'], INVITED[l], `${l} invited label`);
    assert.deepEqual(Object.keys(d).filter(k => /^rv\.(sample|howSample)/.test(k)), [], `${l}: a sample key is left`);
    assert.ok(!Object.values(d).some(v => v.includes(SAMPLE[l])), `${l}: a text still names the sample label`);
  }
});

test('R2: the reviews section says how reviews are collected, in six languages, naming the labels a visitor sees', () => {
  for (const l of LANGS) {
    const d = dict[l];
    for (const k of HOW) assert.ok(d[k] && d[k].trim().length > 8, `${l}: ${k}`);
    const all = HOW.map(k => d[k]).join(' ');
    assert.ok(all.includes(INVITED[l]), `${l}: names the invited label`);
    assert.ok(all.includes(dict[l]['rv.verified']), `${l}: names the verified label`);
    for (const k of CARD) assert.ok(d[k] && d[k].trim().length > 4, `${l}: ${k}`);
    assert.ok(d['rv.howRefusal'].includes('{email}'), `${l}: where to ask why a review was refused`);
    assert.ok(d['rv.published'].includes('{date}') && d['rv.experience'].includes('{month}'), `${l}: the two dates`);
    assert.ok(/\b7\b|٧/.test(d['rv.howCheck']), `${l}: the longest wait before a review is decided`);
    for (const k of ['rv.viaMessage', 'rv.viaShop', 'rv.viaPhone', 'rv.viaOther']) assert.ok(d[k].includes('Avenue Tissu'), `${l}: ${k} says the shop copied it`);
  }
  const fr = HOW.map(k => dict.fr[k]).join(' ');
  for (const want of [/après la livraison/, /au plus un rappel/, /négatif/, /aucune (réduction|contrepartie)/i, /plus récent/, /dans un délai de 7 jours au plus/, /trois ans/, /recopi/, /motif du refus/, /date de publication/]) assert.match(fr, want);
  const en = HOW.map(k => dict.en[k]).join(' ');
  for (const want of [/after delivery/, /at most one reminder/, /negative/, /no (discount|reward)/i, /newest/, /within 7 days/, /three years/, /copied/, /why a review was refused/, /publication date/]) assert.match(en, want);
  assert.equal(dict.fr['rv.viaShop'], 'Propos recueillis en boutique, recopiés par Avenue Tissu avec l’accord du client');
  assert.equal(dict.fr['rv.viaMessage'], 'Avis transmis par message, recopié par Avenue Tissu avec l’accord du client');
});

test('R3: the shop script shows real reviews only, and asks in the page language', () => {
  const src = readFileSync('src/client/reviews.ts', 'utf8') + readFileSync('src/client/reviews-view.ts', 'utf8');
  for (const k of ['rv.invitedTag', ...HOW, ...CARD]) assert.ok(src.includes(`'${k}'`), k);
  assert.doesNotMatch(src, /rv-sample|'rv\.sample|samples/, 'no sample card');
  assert.match(src, /reviewsHtml\(data, t, \{ intl: intl\(\), token, email: BRAND\.email, allUrl: path\(lang\(\), 'reviews'\) \}\)/, 'the page uses the tested view');
  assert.doesNotMatch(src, /<details[^>]*\sopen|\.open = true/, 'nothing forced open: what matters is outside the box');
  assert.match(src, /\/api\/reviews\?product=\$\{encodeURIComponent\(id\)\}&lang=\$\{lang\(\)\}/);
});

const SOURCES = ['src/client/admin-reviews.ts', 'src/client/staff-app.ts', 'src/client/admin-workshop.ts', 'src/client/admin-delivery.ts'].map(f => readFileSync(f, 'utf8')).join('\n');
const PHRASES = [
  // review invites after delivery
  'Invited review', 'Review invites after delivery', 'Send waiting invites now', 'Stop the e-mails for this order', 'Review link', 'Made on', 'Sent on', 'Reminder on', 'Review on', 'Valid until', 'Failed on',
  'waiting to be sent', 'being sent', 'invite sent', 'reminder being sent', 'invite and reminder sent', 'review received', 'the buyer refused review invites', 'stopped by you',
  'no e-mail address: send the link yourself', 'not delivered: the address was refused', 'link expired', 'The last sending failed.', 'Invites sent', 'Reminders sent', 'Addresses refused', 'Still waiting',
  "A real order marked Delivered in the workshop gets one invite by e-mail, in the buyer's language, with a link for each fabric of the order (valid 60 days). It goes out a day after Delivered was pressed, so Undo in the workshop can still withdraw it. At most one reminder, 7 days later, and none after a review. Every e-mail has a link to refuse, and a refusal is kept for later orders. Stripe test orders never get one.",
  'No discount or gift is offered for a review. If a thank-you is ever offered, it goes with every honest review, good or bad, is never tied to the rating, and is shown on the review.',
  'Never hide a review because it is negative: answer it instead. Hide only spam, a review that is not about the fabric, or one that gives personal details.',
  'Sending is off: the mail password (ZOHO_SMTP_PASSWORD) is not set yet. Invites wait here with their links and go out by themselves once it is set.',
  'Check the app password of the support mailbox in Zoho Mail, then press Send waiting invites now.', "Sending is on: e-mails go out from the shop's support mailbox.",
  'No invite yet. A real order marked Delivered in the workshop gets one.', 'The owner key changed after this invite was made: its links can no longer be shown.',
  // after the review of 11 Dec: the day of grace, refusals the owner records, e-mails Zoho did not confirm, the dates, the 7-day decision
  'Goes out after', 'Zoho did not confirm this e-mail. It may well have arrived, so it is never sent again: check the Sent folder of the support mailbox.', 'Sending failed:',
  'Interrupted while sending.', 'The reminder was interrupted.', 'No fabric of this order is on the shop any more.', 'This address cannot be used in an e-mail.',
  'The owner key changed after this invite was made: its link can no longer be e-mailed.', 'The buyer refused review invitations', 'Record a refusal',
  'A buyer told you by e-mail, by WhatsApp, by phone or in the shop that they want no review invitation? Type their e-mail address. Only a fingerprint of it is kept: their open invites stop, and no invite goes to it again.',
  "The buyer's e-mail address", 'Record the refusal', 'Not confirmed by Zoho', 'The buyer refused review invitations? No invite e-mail goes to this address again, for this order or a later one.',
  'The refusal could not be recorded.', 'This address had already refused review invites.', 'Refusal recorded: no review invite will go to this address.', 'Type a valid e-mail address.',
  'Published on', 'Date of experience', 'decision overdue', 'Month of the experience (optional)',
  'Decide on every review within 7 days, as the shop page promises: one waiting longer is marked decision overdue. Anyone may ask why their review was refused, by writing to the support mailbox: answer with the reason.',
  'Does the carrier show this parcel as delivered? The buyer will receive the invitation to leave a review.',
  'The invites could not be loaded.', 'Nothing was sent: the mail password is not set yet.', 'The invites could not be sent.', 'Stop the e-mails for this order? Its links keep working until they expire.',
  // the delivered step (workshop, staff app, parcels)
  'Delivered', 'Delivered to the buyer', 'On the way', 'No parcel on its way.',
];

test('R4: every new back-office phrase is on screen, reads French and stays French', () => {
  assert.deepEqual(PHRASES.filter(p => !SOURCES.includes(p)), [], 'phrases no longer in the sources');
  assert.deepEqual(PHRASES.filter(p => tr(p) === p), [], 'phrases without French');
  for (const p of PHRASES) assert.equal(tr(tr(p)), tr(p), p);
});

test('R6: every fixed text the worker keeps on an invite reads French on the invite card; a mail server\'s own words stay as they came, after a French lead-in', () => {
  const worker = readFileSync('src/worker/review-invites.ts', 'utf8'), admin = readFileSync('src/client/admin-reviews.ts', 'utf8');
  const fixed = [...new Set([...worker.matchAll(/giveUp\('([^']+)'\)|error = '([^']+)'|const KEY_CHANGED = '([^']+)'/g)].map(m => m[1] || m[2] || m[3]))];
  assert.equal(fixed.length, 5, fixed.join(' | '));
  for (const e of fixed) { assert.ok(admin.includes(`'${e}'`), `not in the card's list: ${e}`); assert.notEqual(tr(e), e, `no French: ${e}`); }
  assert.equal(tr('Interrupted while sending.'), 'Envoi interrompu.');
  assert.equal(tr('The owner key changed after this invite was made: its link can no longer be e-mailed.'), 'La clé propriétaire a changé après la création de cette invitation : son lien ne peut plus être envoyé par e-mail.');
  assert.match(admin, /<span>Sending failed:<\/span> <span data-no-tr>\$\{esc\(e\)\}<\/span>/, 'the server\'s words, untouched');
  assert.equal(tr('Sending failed:'), 'Échec de l’envoi :');
});

test('R5: the checkout sends the page language with the order, so the invite after delivery is in the buyer\'s language', () => {
  const src = readFileSync('src/client/pages.ts', 'utf8');
  const sent = /const sent = JSON\.stringify\(\{[\s\S]*?\}\);/.exec(src)?.[0] || '';
  assert.ok(sent, 'the order payload');
  assert.match(sent, /\blang: lang\(\)/);
});
