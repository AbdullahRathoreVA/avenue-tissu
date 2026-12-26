// The shop's mail sender (src/worker/mail.ts) and the message it sends (src/worker/review-mail.ts), against a fake Zoho
// server (tests/fake-smtp.ts): STARTTLS before the password, the full address as user name, dot-stuffing and CRLF,
// encoded headers, the opt-out headers, and which refusals are the sender's fault and which belong to one address; a
// message whose final dot went out is never reported as « not sent » (the server may hold it), and nothing in a message
// is taken from the invite.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fakeSmtp, readMime, lostAnswer, injectBeforeTls } from './fake-smtp.ts';
const { smtpSend, sendMail, useDial, mailHost, mailerReady, MAIL_FROM, SMTP_PORT, FINAL_MS } = await import('../src/worker/mail.ts');
const { mimeMessage, encodeWord, inviteMail, INVITE_WORDS, SAFE_ADDRESS, newMessageId } = await import('../src/worker/review-mail.ts');

const opts = (over: Record<string, unknown> = {}) => ({ user: 'support@avenuetissu.com', pass: 'app-pass-test', from: 'support@avenuetissu.com', to: 'buyer@example.com', data: 'Subject: test\r\n\r\nHello\r\n.a line that starts with a dot\r\n', timeoutMs: 200, ...over });

test('M1: STARTTLS before the password, AUTH PLAIN with the full address, the dialogue in order, dots doubled on the wire', async () => {
  const f = fakeSmtp();
  const r = await smtpSend(await f.dial('smtppro.zoho.eu', 587), opts());
  assert.deepEqual(r, { ok: true });
  assert.deepEqual(f.log.map(c => c.split(' ')[0]), ['EHLO', 'STARTTLS', 'EHLO', 'AUTH', 'MAIL', 'RCPT', 'DATA', 'QUIT']);
  assert.equal(f.log[3], 'AUTH PLAIN');
  assert.equal(f.sent.length, 1);
  assert.equal(f.sent[0].user, 'support@avenuetissu.com');
  assert.ok(f.sent[0].tlsBeforeAuth, 'the password goes only over TLS');
  assert.equal(f.sent[0].from, 'support@avenuetissu.com'); assert.equal(f.sent[0].to, 'buyer@example.com');
  assert.ok(f.raw().includes('\r\n..a line that starts with a dot\r\n'), 'a leading dot is doubled on the wire');
  assert.equal(f.sent[0].data, 'Subject: test\r\n\r\nHello\r\n.a line that starts with a dot', 'and the server reads the original back');
  assert.ok(!/[^\r]\n/.test(f.raw()), 'every line ends with CRLF');
  assert.equal(MAIL_FROM, 'support@avenuetissu.com'); assert.equal(SMTP_PORT, 587);
});

test('M2: no STARTTLS offered: the password is never sent; AUTH LOGIN when PLAIN is not offered', async () => {
  const f = fakeSmtp({ starttls: false });
  const r = await smtpSend(await f.dial('x', 587), opts());
  assert.equal(r.ok, false);
  assert.ok(!r.ok && r.mailer && /STARTTLS/.test(r.error));
  assert.ok(!f.raw().includes('AUTH') && !f.raw().includes(btoa('\u0000support@avenuetissu.com\u0000app-pass-test')));
  const g = fakeSmtp({ auth: 'LOGIN' });
  assert.deepEqual(await smtpSend(await g.dial('x', 587), opts()), { ok: true });
  assert.ok(g.log.includes('AUTH LOGIN') && g.sent[0].user === 'support@avenuetissu.com' && g.sent[0].tlsBeforeAuth);
});

test('M3: refusals: a wrong password or a silent server is the sender\'s fault; a refused address is permanent, a busy one temporary', async () => {
  const wrong = await smtpSend(await fakeSmtp({ pass: 'another' }).dial('x', 587), opts());
  assert.ok(!wrong.ok && wrong.mailer && !wrong.permanent && wrong.code === 535 && /app password/.test(wrong.error));
  assert.ok(!wrong.ok && !wrong.error.includes('app-pass-test'), 'the password never appears in an error');
  const gone = await smtpSend(await fakeSmtp({ rcpt: () => '550 5.1.1 Mailbox does not exist' }).dial('x', 587), opts());
  assert.ok(!gone.ok && !gone.mailer && gone.permanent && gone.code === 550);
  const busy = await smtpSend(await fakeSmtp({ rcpt: () => '451 4.7.1 Try again later' }).dial('x', 587), opts());
  assert.ok(!busy.ok && !busy.mailer && !busy.permanent && busy.code === 451);
  const spam = await smtpSend(await fakeSmtp({ data: () => '554 5.7.1 Message rejected' }).dial('x', 587), opts());
  // a refusal after the last line is about the message or the account (a block, a sending limit), never the address:
  // the sender's path, so the invite waits and is tried again (second check of 11 Dec 2026)
  assert.ok(!spam.ok && spam.mailer && !spam.permanent && spam.code === 554);
  const block = await smtpSend(await fakeSmtp({ rcpt: () => '550 5.4.6 Unusual sending activity detected' }).dial('x', 587), opts());
  assert.ok(!block.ok && block.mailer && !block.permanent && block.begun, 'a refusal of the account at RCPT is the sender\'s');
  const from = await smtpSend(await fakeSmtp({ rcpt: () => '553 5.1.3 Bad recipient address syntax' }).dial('x', 587), opts());
  assert.ok(!from.ok && !from.mailer && from.permanent, 'a recipient code ends that address only');
  const t0 = Date.now(), silent = await smtpSend(await fakeSmtp({ silent: true }).dial('x', 587), opts({ timeoutMs: 40 }));
  assert.ok(!silent.ok && silent.mailer && !silent.permanent && /no answer/.test(silent.error));
  assert.ok(Date.now() - t0 < 2000);
});

test('M4: nothing goes out without the secret; the Zoho server is ZOHO_SMTP_HOST only when it names a Zoho SMTP server', async () => {
  const f = fakeSmtp();
  useDial(f.dial);
  try {
    const r = await sendMail({} as never, 'buyer@example.com', 'x');
    assert.ok(!r.ok && r.mailer && /ZOHO_SMTP_PASSWORD/.test(r.error));
    assert.equal(f.connections(), 0, 'no connection at all');
    assert.equal(mailerReady({ ZOHO_SMTP_PASSWORD: '  ' } as never), false);
    assert.deepEqual(await sendMail({ ZOHO_SMTP_PASSWORD: 'app-pass-test' } as never, 'buyer@example.com', 'Subject: x\r\n\r\nhi'), { ok: true });
    assert.equal(f.connections(), 1);
  } finally { useDial(null); }
  assert.equal(mailHost({} as never), 'smtp.zoho.eu', 'support@ is on Zoho\'s free plan: its server is smtp.zoho.eu (EU)');
  assert.equal(mailHost({ ZOHO_SMTP_HOST: 'smtppro.zoho.eu\r\n' } as never), 'smtppro.zoho.eu', 'a paid plan (Mail Lite) names its server');
  assert.equal(mailHost({ ZOHO_SMTP_HOST: 'smtp.zoho.eu' } as never), 'smtp.zoho.eu');
  assert.equal(mailHost({ ZOHO_SMTP_HOST: 'smtp.zoho.com.au' } as never), 'smtp.zoho.com.au');
  assert.equal(mailHost({ ZOHO_SMTP_HOST: 'mail.attacker.test' } as never), 'smtp.zoho.eu');
});

const base = { from: 'support@avenuetissu.com', fromName: 'Avenue Tissu', to: 'buyer@example.com', lang: 'ar', id: 'inv-123.1@avenuetissu.com', date: new Date('2026-12-11T10:00:00Z'), unsubscribe: 'https://avenuetissu.com/api/reviews/optout?k=abcDEF123_-' };
test('M5: the message: encoded Arabic subject, the headers a mailbox needs, both bodies in base64, CRLF lines of at most 78 characters', () => {
  const mail = inviteMail({ lang: 'ar', number: 'LN-2026-0301', fabrics: [{ name: 'فراولة', url: 'https://avenuetissu.com/ar/fabric/fraises/#review=TOKEN0123456789abcdefgh' }], until: '2027-02-09T10:00:00Z', optout: base.unsubscribe, reminder: false, shopEmail: 'support@avenuetissu.com' });
  const raw = mimeMessage({ ...base, ...mail });
  assert.ok(!/[^\r]\n/.test(raw), 'CRLF only');
  const m = readMime(raw);
  for (const l of m.body.split('\r\n')) assert.ok(l.length <= 78, `a body line of ${l.length} characters`);
  for (const l of m.head.split('\r\n')) assert.ok(l.length <= 998 && (!/^(Subject|From|To|Date):/.test(l) || l.length <= 78), `a header line of ${l.length} characters: ${l.slice(0, 30)}`);
  assert.equal(m.subject, mail.subject);
  assert.match(m.headers.subject, /^=\?UTF-8\?B\?/);
  for (const w of m.headers.subject.split(' ')) assert.ok(w.length <= 75);
  assert.equal(m.headers.from, 'Avenue Tissu <support@avenuetissu.com>');
  assert.equal(m.headers.to, '<buyer@example.com>');
  assert.equal(m.headers['message-id'], '<inv-123.1@avenuetissu.com>');
  assert.equal(m.headers.date, 'Fri, 11 Dec 2026 10:00:00 +0000');
  assert.equal(m.headers['content-language'], 'ar');
  assert.equal(m.headers['auto-submitted'], 'auto-generated');
  assert.equal(m.headers['list-unsubscribe'], `<${base.unsubscribe}>`);
  assert.equal(m.headers['list-unsubscribe-post'], 'List-Unsubscribe=One-Click');
  assert.match(m.headers['content-type'], /^multipart\/alternative; boundary="/);
  assert.equal(m.text, mail.text.replace(/\n/g, '\r\n'));
  assert.equal(m.html, mail.html.replace(/\r?\n/g, '\r\n'));
  assert.equal(encodeWord('Votre avis'), 'Votre avis', 'plain ASCII stays as it is');
});

test('M6: no header injection, no unsafe address', () => {
  assert.throws(() => mimeMessage({ ...base, to: 'a@b.com\r\nBcc: x@y.com', subject: 's', text: 't', html: 'h' }));
  assert.throws(() => mimeMessage({ ...base, unsubscribe: 'https://x.test/\r\nBcc: y', subject: 's', text: 't', html: 'h' }));
  for (const bad of ['a b@c.com', '<a@b.com>', 'a@b', 'élise@exemple.fr', 'a@b.com\n']) assert.equal(SAFE_ADDRESS.test(bad), false, bad);
  for (const ok of ['camille.t+tissu@example.com', "o'neil@example.co.uk"]) assert.equal(SAFE_ADDRESS.test(ok), true, ok);
  assert.equal(Object.keys(INVITE_WORDS).length, 6);
});

test('M7: once the final dot is written, a lost or late answer is « unconfirmed », never « nothing went out »; the hook before the dot can stop it', async () => {
  for (const kind of ['drop', 'slow'] as const) {
    const f = lostAnswer(kind, 150);
    const r = await smtpSend(await f.dial('x', 587), opts({ finalMs: 40 }));
    assert.equal(f.sent.length, 1, `${kind}: the server holds the message`);
    assert.ok(!r.ok && r.unconfirmed && !r.mailer && !r.permanent && r.begun, `${kind}: ${JSON.stringify(r)}`);
  }
  // a clear refusal after the dot is still a refusal of this message, not an unconfirmed one
  const spam = await smtpSend(await fakeSmtp({ data: () => '554 5.7.1 Message rejected' }).dial('x', 587), opts());
  assert.ok(!spam.ok && !spam.unconfirmed && spam.mailer);
  // failures before the dot: nothing was sent; `begun` once the message itself had started
  const silent = await smtpSend(await fakeSmtp({ silent: true }).dial('x', 587), opts({ timeoutMs: 30 }));
  assert.ok(!silent.ok && silent.mailer && !silent.unconfirmed && !silent.begun);
  const busy = await smtpSend(await fakeSmtp({ rcpt: () => '451 4.7.1 Try again later' }).dial('x', 587), opts());
  assert.ok(!busy.ok && !busy.unconfirmed && busy.begun);
  // the hook runs with everything but the dot written; when it throws, the dot never goes and the server keeps nothing
  const g = fakeSmtp(); let seen = '';
  const ok = await smtpSend(await g.dial('x', 587), opts({ beforeDot: async () => { seen = g.raw(); } }));
  assert.deepEqual(ok, { ok: true });
  assert.ok(seen.includes('Hello') && !seen.endsWith('\r\n.\r\n'), 'the hook ran before the final dot');
  const h = fakeSmtp();
  const stopped = await smtpSend(await h.dial('x', 587), opts({ beforeDot: async () => { throw new Error('taken by another run'); } }));
  assert.ok(!stopped.ok && !stopped.unconfirmed, JSON.stringify(stopped));
  assert.equal(h.sent.length, 0, 'no final dot: nothing to deliver');
  assert.ok(FINAL_MS >= 5 * 60_000, 'the answer to the dot is awaited for minutes (RFC 5321 allows 10)');
});

test('M8: a line the server sent before the TLS switch is thrown away after it', async () => {
  const f = injectBeforeTls();
  assert.deepEqual(await smtpSend(await f.dial('x', 587), opts()), { ok: true });
  assert.equal(f.sent.length, 1);
});

test('M9: the Message-ID and the boundary are random: nothing in them comes from the invite', () => {
  const one = readMime(mimeMessage({ ...base, subject: 's', text: 't', html: 'h' })), two = readMime(mimeMessage({ ...base, subject: 's', text: 't', html: 'h' }));
  const b = (m: { headers: Record<string, string> }) => /boundary="([^"]+)"/.exec(m.headers['content-type'])![1];
  assert.notEqual(b(one), b(two));
  // its shape proves it: « at- » and 24 random hex digits hold nothing of the invite (its id inv-123.1@…, its opt-out key); a
  // check for « 123 » failed about one run in 190, whenever the random digits happened to contain it (18 Dec 2026)
  assert.match(b(one), /^at-[0-9a-f]{24}$/); assert.ok(!b(one).includes('inv'), b(one));
  const a = newMessageId('avenuetissu.com'), c = newMessageId('avenuetissu.com');
  assert.notEqual(a, c);
  assert.match(a, /^[a-z0-9]+\.[0-9a-f]{24}@avenuetissu\.com$/);
});

test('M9: the e-mail escapes a fabric name in its HTML part', () => {
  const mail = inviteMail({ lang: 'fr', number: 'LN-2026-0302', fabrics: [{ name: 'A<b>&"\'', url: 'https://avenuetissu.com/fr/tissu/x/#review=TOKEN0123456789abcdefgh' }], until: '2027-02-09T10:00:00Z', optout: base.unsubscribe, reminder: false, shopEmail: 'support@avenuetissu.com' });
  assert.ok(mail.html.includes('A&lt;b&gt;&amp;&quot;&#39;'), 'escaped');
  assert.ok(!mail.html.includes('A<b>'), 'never raw');
});
