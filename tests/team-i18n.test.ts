// The TV display, the staff phone app and the reviews a customer sent another way read French: every phrase below is
// on one of those screens (checked against the source, so this list cannot go stale), has its French, and its French
// stays French. Also the sign-in card a staff member receives, in both languages.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const store: Record<string, string> = { 'linore.adminLang': 'fr' };
(globalThis as Record<string, unknown>).localStorage = { getItem: (k: string) => store[k] ?? null, setItem: (k: string, v: string) => { store[k] = v; } };
(globalThis as Record<string, unknown>).document = { documentElement: {} };
const { tr } = await import('../src/client/admin-i18n.ts');

const SOURCES = ['src/client/admin-team.ts', 'src/client/tv-pair.ts', 'src/client/staff-app.ts', 'src/client/admin-reviews.ts', 'src/views/staff.ts'].map(f => readFileSync(f, 'utf8')).join('\n');
const PHRASES = [
  // Staff, PINs and TV screen
  'TV display', "One link for each TV: paste it into the TV's browser and the orders show by themselves, in big boxes the whole workshop can read. It never shows an e-mail, phone, street or payment.",
  'Create a TV link', 'Your TV links', 'No TV linked yet.', 'Link a TV with its code', 'Or create a TV link', 'Show the link', 'not opened yet', 'TV link made for', 'TV link of', 'Copy the link', 'QR code of the TV link',
  'On the TV, open its web browser and type this address (or scan the QR code on a tablet).', 'The orders appear by themselves: nothing to tick or press. A remote key or a mouse shows the buttons (sound, full screen) for 5 seconds.',
  "It updates every 10 seconds, uses the TV's own time and language, and reloads itself every night at about 4:00.", 'Anyone with this link sees the orders screen (never an e-mail, phone, street or payment): give it only to the workshop. Revoke it below at any time.',
  'This link can no longer be shown (the owner key changed): revoke it and create a new one.', 'Phone alerts', 'alerts off', 'alerts on 1 phone', 'Sign-in card for WhatsApp', 'Copy the sign-in card', 'Share…',
  'Give it to this person only: it is not shown again. A new code replaces it and signs their phone out.', 'Select the text and copy it by hand.', 'The staff app on their phone', 'Staff open',
  'Each person signs in with their own 6-digit code; their name then shows at the top. Codes are stored scrambled and shown only once, with a sign-in card to send by WhatsApp.',
  'Type the name and choose the role: a personal 6-digit code is made and shown once, with a sign-in card to send. The name then shows at the top when they sign in.',
  'The live orders, made for one hand: to cut, cutting, ready, shipped, with the big button that moves an order along and its ticket.', 'Add to Home Screen: it then opens like an app.',
  "Alerts on the phone for new orders and status changes. An alert says only the length and the fabric, never a customer's name or address.", 'iPhone: alerts need iOS 16.4 or later and the app added to the Home Screen first (Share, then Add to Home Screen).',
  // the staff phone app
  'Workshop', 'Loading the workshop…', 'Sign in with your personal 6-digit code. The owner gives it to you.', 'Your code', 'Keep me signed in on this phone for 30 days', 'Signing out, a new code or being removed by the owner ends it at once.',
  'Type the 6 digits of your code.', 'Wrong code.', 'Sign out of this phone', 'Sign out of this phone? Alerts on this phone stop too.', 'You are signed out.', 'To do', 'LATE', 'Several pieces accepted',
  'orders are late: ship them first', 'order is late: ship it first', 'No order to prepare. New orders appear here by themselves.', 'No connection to the server. It tries again by itself.', 'Alerts on this phone',
  'On an iPhone, alerts work once this app is on the Home Screen: tap the Share button, then Add to Home Screen, then open Atelier from the Home Screen. iOS 16.4 or later is needed.',
  'This browser cannot show alerts. Use Chrome on Android, or Safari on an iPhone with the app on the Home Screen (iOS 16.4 or later).', 'Alerts are not set up on the server yet. The owner adds two keys once; then this button appears.',
  'Alerts are blocked for this app in the phone settings. Allow notifications for this site there, then come back.', 'Alerts are on: new orders and changes made by others reach this phone.', 'Send a test alert', 'Turn alerts off', 'Turn on alerts',
  'Get an alert on this phone when an order arrives or changes. The alert says only the length and the fabric, never a customer’s name or address.', 'Alerts were not allowed on this phone.', 'Alerts could not be turned on. Try again in a moment.',
  'Test alert sent: it shows within a few seconds.', 'This phone’s alerts expired: turn them on again.', 'The test alert could not be sent.', 'On the Home Screen', 'Atelier is on this phone’s Home Screen.', 'Open the workshop like an app, in one tap.', 'Add to Home Screen',
  'In Safari: tap the Share button, then Add to Home Screen. Then open Atelier from the Home Screen (needed for alerts on an iPhone, iOS 16.4 or later).', 'In Chrome: open the ⋮ menu, then Add to Home screen (or Install app).',
  // client reviews sent another way
  'Add a review a customer sent you', 'For a review a customer sent you by WhatsApp or e-mail, or told you in the shop or by phone. Copy their own words exactly. The shop shows how it reached you and that you copied it with their agreement; it never shows Verified buyer.', 'Rating', "Customer's first name", 'Received by', 'In the shop',
  'Their words, exactly as they wrote or said them', 'The customer gave these words and agreed that the shop publishes them', 'Month of the experience (optional)', 'Publish now', 'Add the review', 'Tick that the customer agreed before publishing.', 'Review added and published.',
  'Review added: it waits under Waiting until you publish it.', 'Remove the phone number, e-mail or link from the text: they are never published.', 'The text is too short.', 'The review could not be added.',
  'Did the customer agree that the shop publishes their words? Publish only if they did.', 'sent by WhatsApp', 'sent by e-mail', 'given in the shop', 'given by phone', 'sent another way',
];
const BUILT = ['alerts on 3 phones', 'This phone stays signed in until 1 janvier.', 'Give Adam a new code? The old one stops working at once and their phone is signed out.', 'Remove Adam? Their code stops working at once and alerts on their phone stop.',
  'Revoke the screen “Télé”? It stops at its next refresh and its link no longer works.', 'by Adam', 'Updated 10:42 · every 15 seconds', 'No connection · trying again…', 'Design 2300 · Colour no. 1'];

test('TV display, staff app and added reviews: every phrase is on screen, reads French, and stays French', () => {
  const stale = PHRASES.filter(p => !SOURCES.includes(p));
  assert.deepEqual(stale, [], 'phrases no longer in the sources');
  const missing = [...PHRASES, ...BUILT].filter(p => tr(p) === p);
  assert.deepEqual(missing, []);
  for (const p of [...PHRASES, ...BUILT]) assert.equal(tr(tr(p)), tr(p), p);
});

test('the sign-in card holds the app address and the code, in the back office language', async () => {
  (globalThis as Record<string, unknown>).location = { origin: 'https://shop.test' };
  const { signInCard } = await import('../src/client/admin-team.ts');
  const fr = signInCard('Adam', '123456', 'https://shop.test', 'fr'), en = signInCard('Adam', '123456', 'https://shop.test', 'en');
  for (const c of [fr, en]) { assert.ok(c.includes('https://shop.test/equipe/')); assert.ok(c.includes('123 456')); assert.ok(c.includes('Adam')); assert.ok(c.includes('16.4')); assert.ok(c.includes('30')); }
  assert.match(fr, /Bonjour Adam/); assert.match(en, /Hello Adam/);
});
