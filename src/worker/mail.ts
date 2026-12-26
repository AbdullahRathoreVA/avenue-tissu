// The shop's mail sender: SMTP to Zoho Mail (the shop's support@ mailbox, Zoho EU) over a Workers TCP socket, upgraded
// with STARTTLS before the password is sent, on port 587. Used for the review invites (worker/review-invites.ts) and the
// shipping e-mail with the tracking number (worker/ship-notice.ts), nothing else.
// - The password is the Worker secret ZOHO_SMTP_PASSWORD (a Zoho app-specific password for support@, set by Abdullah
//   himself with `npx.cmd --yes wrangler@4 secret put ZOHO_SMTP_PASSWORD`); nothing is sent while it is missing.
//   ZOHO_SMTP_HOST may name another Zoho server (default smtp.zoho.eu, Zoho's EU server for a free organisation, which
//   support@ is on: zoho.com/mail/help/zoho-smtp.html; smtppro.zoho.eu for a paid one, such as Mail Lite).
// - The password never leaves this file: it is never logged, stored or put in an error.
// - Tests replace the network with a fake server (useDial); `cloudflare:sockets` is loaded only when a real message
//   goes out, so Node never needs it.
// - A message is never sent twice. The final dot (the line that tells the server the message is complete) is written on
//   its own, just after the caller's `beforeDot` (worker/review-invites.ts marks the invite there). Any failure after
//   that line, a dropped connection, a garbled answer or no answer within FINAL_MS, is `unconfirmed`: the server may hold
//   the message, so the caller records it as sent and never retries it. A clear refusal after the dot is still a refusal.
// - A refusal is returned without the address it was sent to (a server may quote it): the address becomes the caller's
//   mask (« … » without one) and any other address is cut out, on the whole text, before it is cut to 200 characters.
import { BRAND } from '../config/brand.ts';
import type { Env } from './chat.ts';

/** One connection, as the SMTP dialogue needs it. */
export type Wire = { read(): Promise<string>; write(s: string): Promise<void>; startTls(): Promise<void>; close(): Promise<void> };
export type Dial = (host: string, port: number) => Promise<Wire>;
/** What became of a message. `mailer`: the sender itself failed (server, sign-in, network), not this address.
 * `unconfirmed`: the whole message was written, final dot included, but no answer came back (see above).
 * `begun`: the failure came once the message itself had begun (MAIL FROM sent), not at the connection or sign-in. */
export type Sent = { ok: true } | { ok: false; mailer: boolean; permanent: boolean; unconfirmed: boolean; begun: boolean; code: number; error: string };
/** How long the answer to the final dot may take: RFC 5321 (4.5.3.2.6) gives a server 10 minutes; the shop waits 5. */
export const FINAL_MS = 5 * 60_000;
/** `beforeDot` runs once everything but the final dot is written; if it throws, the dot is never written (nothing sent).
 * `mask`: what the address becomes in an error (worker/review-invites.ts keeps a masked one; « … » without it). */
export type SendOptions = { timeoutMs?: number; finalMs?: number; beforeDot?: () => Promise<void>; mask?: string };
export type MailEnv = Env & { ZOHO_SMTP_PASSWORD?: string; ZOHO_SMTP_HOST?: string };

export const MAIL_FROM = BRAND.email;
export const SMTP_PORT = 587;
const DEFAULT_HOST = 'smtp.zoho.eu';
/** True once Abdullah has set the password secret: only then does anything go out. */
export const mailerReady = (env: MailEnv) => typeof env.ZOHO_SMTP_PASSWORD === 'string' && env.ZOHO_SMTP_PASSWORD.trim().length > 0;
/** The Zoho server: ZOHO_SMTP_HOST when it names one of Zoho's SMTP servers, otherwise Zoho EU's server for a free
 * organisation (support@ is on Zoho's free plan; a paid plan sets ZOHO_SMTP_HOST to smtppro.zoho.eu: docs/GO_LIVE.md). */
export const mailHost = (env: MailEnv) => { const h = (env.ZOHO_SMTP_HOST || '').trim().toLowerCase(); return /^smtp(?:pro)?\.zoho\.[a-z]{2,3}(?:\.[a-z]{2})?$/.test(h) ? h : DEFAULT_HOST; };

let testDial: Dial | null = null;
/** Tests only: talk to a fake server instead of the network (null puts the real one back). */
export function useDial(d: Dial | null) { testDial = d; }
let testFinal: number | null = null;
/** Tests: how long to wait for the answer to the final dot (instead of FINAL_MS); null for the real wait. */
export function useFinalWait(ms: number | null) { testFinal = ms; }

type Sock = { readable: ReadableStream<Uint8Array>; writable: WritableStream<Uint8Array>; startTls(): Sock; close(): Promise<void> };
async function socketDial(host: string, port: number): Promise<Wire> {
  const { connect } = await import('cloudflare:sockets' as string) as { connect(a: { hostname: string; port: number }, o: { secureTransport: 'starttls'; allowHalfOpen: boolean }): Sock };
  let sock = connect({ hostname: host, port }, { secureTransport: 'starttls', allowHalfOpen: false });
  let reader = sock.readable.getReader(), writer = sock.writable.getWriter();
  const dec = new TextDecoder(), enc = new TextEncoder();
  return {
    async read() { const r = await reader.read(); if (r.done) throw new Error('connection closed'); return dec.decode(r.value, { stream: true }); },
    async write(s: string) { await writer.write(enc.encode(s)); },
    // the plain socket is closed by the upgrade: its reader and writer are released first, new ones taken on the TLS one
    async startTls() { reader.releaseLock(); writer.releaseLock(); sock = sock.startTls(); reader = sock.readable.getReader(); writer = sock.writable.getWriter(); },
    async close() { try { await writer.close(); } catch { /* already closed */ } try { await sock.close(); } catch { /* already closed */ } },
  };
}

type Reply = { code: number; lines: string[] };
/** The enhanced status codes (RFC 3463) that refuse the address itself: no such mailbox or domain, a bad address, moved, no
 * mail accepted there, disabled. */
const RECIPIENT = /^5\.(1\.(1|2|3|6|10)|2\.1)\b/;
const fail = (mailer: boolean, permanent: boolean, code: number, error: string, at: { begun?: boolean; unconfirmed?: boolean } = {}): Sent =>
  ({ ok: false, mailer, permanent, unconfirmed: !!at.unconfirmed, begun: !!at.begun, code, error: error.replace(/\s+/g, ' ') });
/** Any other address out: in a word (no space, bracket, quote or separator), from the run before its first « @ » that has
 * one character or more on each side to the word's end, as /[^\s<>@"'()[\],;:]+@[^\s<>"'()[\],;:]+/g matches, but in
 * one pass (that expression takes seconds on a reply of 64 KB, and the whole reply is read before it is cut). */
const others = (e: string) => e.replace(/[^\s<>"'()[\],;:]+/g, w => {
  for (let j = w.indexOf('@'); j >= 0; j = w.indexOf('@', j + 1)) if (j > 0 && w[j - 1] !== '@' && j < w.length - 1) return `${w.slice(0, w.lastIndexOf('@', j - 1) + 1)}\u2026`;
  return w;
});
/** An error to keep: the buyer's address (any case) becomes its mask (« … » without one), any other address is cut out. */
export const keepable = (e: string, email: string, mask: string): string => {
  const at = email ? e.toLowerCase().indexOf(email.toLowerCase()) : -1;
  return at < 0 ? others(e) : keepable(e.slice(0, at), email, mask) + (mask || '\u2026') + keepable(e.slice(at + email.length), email, mask);
};
/** A refusal as it is returned: the addresses out of the whole text first, then cut to 200 characters, and a « <… » the
 * cut left open dropped, so no piece of an address is ever kept. */
const tidy = (r: Sent, to: string, mask = ''): Sent => {
  if (r.ok) return r;
  const e = keepable(r.error, to, mask);
  return { ...r, error: e.length > 200 ? e.slice(0, 200).replace(/<[^>]*$/, '\u2026') : e };
};
class Timeout extends Error {}
const b64 = (s: string) => { const b = new TextEncoder().encode(s); let bin = ''; for (const x of b) bin += String.fromCharCode(x); return btoa(bin); };

type Message = { user: string; pass: string; from: string; to: string; data: string; helo?: string } & SendOptions;
/** The SMTP dialogue on an open connection: greeting, EHLO, STARTTLS, EHLO again, AUTH, MAIL, RCPT, DATA, QUIT.
 * The password is sent only after STARTTLS; a server that does not offer it gets nothing. */
export async function smtpSend(wire: Wire, o: Message): Promise<Sent> { return tidy(await dialogue(wire, o), o.to, o.mask); }
async function dialogue(wire: Wire, o: Message): Promise<Sent> {
  let buf = '', begun = false, dot = false;
  const ms = o.timeoutMs ?? 20_000, finalMs = o.finalMs ?? testFinal ?? FINAL_MS;
  const line = async (wait: number): Promise<string> => {
    for (;;) {
      const i = buf.indexOf('\n');
      if (i >= 0) { const l = buf.slice(0, i).replace(/\r$/, ''); buf = buf.slice(i + 1); return l; }
      let timer: ReturnType<typeof setTimeout> | undefined;
      try { buf += await Promise.race([wire.read(), new Promise<never>((_, no) => { timer = setTimeout(() => no(new Timeout('no answer from the mail server')), wait); })]); }
      finally { clearTimeout(timer); }
      if (buf.length > 65_536) throw new Error('reply too long');
    }
  };
  const reply = async (wait = ms): Promise<Reply> => {
    const lines: string[] = [];
    for (;;) {
      const l = await line(wait), m = /^(\d{3})([ -]?)(.*)$/.exec(l);
      if (!m) throw new Error('not an SMTP reply');
      lines.push(m[3]);
      if (m[2] !== '-') return { code: Number(m[1]), lines };
    }
  };
  const say = async (cmd: string) => { await wire.write(`${cmd}\r\n`); return reply(); };
  const text = (r: Reply) => `${r.code} ${r.lines.join(' ')}`;
  try {
    const hi = await reply();
    if (hi.code !== 220) return fail(true, false, hi.code, `greeting: ${text(hi)}`);
    const helo = o.helo || 'avenuetissu.com';
    let ehlo = await say(`EHLO ${helo}`);
    if (ehlo.code !== 250) return fail(true, false, ehlo.code, `EHLO: ${text(ehlo)}`);
    if (!ehlo.lines.some(l => /^STARTTLS\b/i.test(l))) return fail(true, false, 0, 'the server does not offer STARTTLS: the password was not sent');
    const tls = await say('STARTTLS');
    if (tls.code !== 220) return fail(true, false, tls.code, `STARTTLS: ${text(tls)}`);
    await wire.startTls();
    buf = '';
    ehlo = await say(`EHLO ${helo}`);
    if (ehlo.code !== 250) return fail(true, false, ehlo.code, `EHLO: ${text(ehlo)}`);
    const auth = ehlo.lines.find(l => /^AUTH[ =]/i.test(l)) || '';
    if (/\bPLAIN\b/i.test(auth)) {
      const r = await say(`AUTH PLAIN ${b64(`\u0000${o.user}\u0000${o.pass}`)}`);
      if (r.code !== 235) return fail(true, false, r.code, `sign-in refused: ${r.code} ${r.code === 535 ? 'wrong user name or app password' : r.lines.join(' ')}`);
    } else if (/\bLOGIN\b/i.test(auth)) {
      let r = await say('AUTH LOGIN');
      if (r.code === 334) r = await say(b64(o.user));
      if (r.code === 334) r = await say(b64(o.pass));
      if (r.code !== 235) return fail(true, false, r.code, `sign-in refused: ${r.code} ${r.code === 535 ? 'wrong user name or app password' : r.lines.join(' ')}`);
    } else return fail(true, false, 0, 'the server offers no sign-in method this sender knows (PLAIN or LOGIN)');
    const from = await say(`MAIL FROM:<${o.from}>`);
    if (from.code !== 250) return fail(true, from.code < 500, from.code, `sender refused: ${text(from)}`);
    // the message itself has begun: a failure from here on counts as a try of this address
    begun = true;
    const rcpt = await say(`RCPT TO:<${o.to}>`);
    // only a recipient code ends this address (second check of 11 Dec 2026); any other refusal at RCPT is about the
    // account (Zoho's « 550 5.4.6 Unusual sending activity », a sending limit): the sender's, so the invite waits
    if (rcpt.code !== 250 && rcpt.code !== 251) return rcpt.code < 500 ? fail(false, false, rcpt.code, `address refused: ${text(rcpt)}`, { begun })
      : RECIPIENT.test(rcpt.lines[0] || '') ? fail(false, true, rcpt.code, `address refused: ${text(rcpt)}`, { begun }) : fail(true, false, rcpt.code, `sending refused: ${text(rcpt)}`, { begun });
    const data = await say('DATA');
    if (data.code !== 354) return fail(true, false, data.code, `message refused: ${text(data)}`, { begun });
    // CRLF line ends, a dot at the start of a line doubled (RFC 5321 4.5.2); without its final dot the server keeps nothing
    const body = o.data.replace(/\r?\n/g, '\r\n').replace(/^\./gm, '..');
    await wire.write(`${body}${body.endsWith('\r\n') ? '' : '\r\n'}`);
    if (o.beforeDot) await o.beforeDot();
    // the lone dot that ends the message: from here on the server may hold it, whatever happens to its answer
    dot = true;
    await wire.write('.\r\n');
    const done = await reply(finalMs);
    // refused after the last line: the account (« 554 5.1.8 Email Outgoing Blocked ») or the message, never the address
    if (done.code !== 250) return fail(true, false, done.code, `message refused: ${text(done)}`, { begun });
    try { await wire.write('QUIT\r\n'); } catch { /* the message is already accepted */ }
    return { ok: true };
  } catch (e) {
    const why = e instanceof Timeout ? e.message : `connection: ${String((e as Error)?.message || e)}`;
    if (dot) return fail(false, false, 0, `no answer once the message was sent (${why})`, { begun, unconfirmed: true });
    return fail(true, false, 0, why, { begun });
  }
}

/** Send one message from the shop's mailbox. Never throws. */
export async function sendMail(env: MailEnv, to: string, data: string, o: SendOptions = {}): Promise<Sent> { return send(env, to, data, o); }

/** sendMail, plus the mail server's own last answer, word for word (the owner's test e-mail shows it). Never throws. */
export async function sendMailAnswer(env: MailEnv, to: string, data: string, o: SendOptions = {}): Promise<{ sent: Sent; answer: string }> {
  let heard = '';
  const sent = await send(env, to, data, o, s => { heard += s; });
  // the last complete reply: its final line has a space after the code (« 250 Ok: queued »)
  const answer = heard.split(/\r?\n/).filter(l => /^\d{3} /.test(l)).pop() || '';
  return { sent, answer: answer.slice(0, 300) };
}

async function send(env: MailEnv, to: string, data: string, o: SendOptions, hear?: (s: string) => void): Promise<Sent> {
  if (!mailerReady(env)) return fail(true, false, 0, 'no mail password set (ZOHO_SMTP_PASSWORD)');
  let wire: Wire;
  try { wire = await (testDial || socketDial)(mailHost(env), SMTP_PORT); }
  catch (e) { return tidy(fail(true, false, 0, `connection: ${String((e as Error)?.message || e)}`), to, o.mask); }
  if (hear) { const w = wire; wire = { read: async () => { const s = await w.read(); hear(s); return s; }, write: s => w.write(s), startTls: () => w.startTls(), close: () => w.close() }; }
  try { return await smtpSend(wire, { user: MAIL_FROM, pass: env.ZOHO_SMTP_PASSWORD!.trim(), from: MAIL_FROM, to, data, ...o }); }
  finally { await wire.close().catch(() => undefined); }
}
