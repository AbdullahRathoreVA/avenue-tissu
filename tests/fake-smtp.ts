// A fake Zoho SMTP server for the mail tests: it speaks the dialogue (greeting, EHLO, STARTTLS, AUTH PLAIN or LOGIN,
// MAIL, RCPT, DATA, QUIT) over the sender's Wire, records what it received, and can refuse at any step. No network.
import type { Dial, Wire } from '../src/worker/mail.ts';

export type Received = { from: string; to: string; data: string; user: string; tlsBeforeAuth: boolean };
export type FakeOptions = { starttls?: boolean; auth?: string; pass?: string; silent?: boolean; rcpt?: (to: string) => string; data?: (n: number) => string };

export function fakeSmtp(o: FakeOptions = {}) {
  const sent: Received[] = [], log: string[] = [];
  let connections = 0, raw = '';
  const dial: Dial = async () => {
    connections++;
    const out: string[] = ['220 fake.zoho.eu ESMTP ready\r\n'];
    let waiting: ((s: string) => void) | null = null, inbox = '', tls = false, authed = false, user = '', from = '', to = '', data: string[] | null = null, login = 0, tlsBeforeAuth = false;
    const send = (s: string) => { if (waiting) { const w = waiting; waiting = null; w(s); } else out.push(s); };
    const handle = (l: string) => {
      if (data) {
        if (l === '.') {
          const msg = data.map(x => (x.startsWith('..') ? x.slice(1) : x)).join('\r\n');
          data = null;
          const answer = o.data ? o.data(sent.length) : '250 Ok: queued';
          if (answer.startsWith('250')) sent.push({ from, to, data: msg, user, tlsBeforeAuth });
          send(`${answer}\r\n`);
        } else data.push(l);
        return;
      }
      if (login === 1) { user = atob(l); login = 2; send('334 UGFzc3dvcmQ6\r\n'); return; }
      if (login === 2) { login = 0; const ok = atob(l) === (o.pass ?? 'app-pass-test'); authed = ok; tlsBeforeAuth = tls; send(ok ? '235 Authentication successful\r\n' : '535 Authentication Failed\r\n'); return; }
      const cmd = l.split(' ')[0].toUpperCase();
      log.push(cmd === 'AUTH' ? `AUTH ${l.split(' ')[1]}` : l);
      if (cmd === 'EHLO') send(tls ? `250-fake.zoho.eu\r\n250-AUTH ${o.auth ?? 'LOGIN PLAIN'}\r\n250 SIZE 52428800\r\n` : `250-fake.zoho.eu\r\n${o.starttls === false ? '' : '250-STARTTLS\r\n'}250 SIZE 52428800\r\n`);
      else if (cmd === 'STARTTLS') send('220 Ready to start TLS\r\n');
      else if (cmd === 'AUTH' && /^AUTH PLAIN /i.test(l)) {
        const [, u, p] = atob(l.slice(11)).split('\u0000');
        user = u; tlsBeforeAuth = tls; authed = p === (o.pass ?? 'app-pass-test');
        send(authed ? '235 Authentication successful\r\n' : '535 Authentication Failed\r\n');
      } else if (cmd === 'AUTH' && /^AUTH LOGIN$/i.test(l)) { login = 1; send('334 VXNlcm5hbWU6\r\n'); }
      else if (cmd === 'MAIL') { from = /<(.*)>/.exec(l)?.[1] || ''; send(authed ? '250 Ok\r\n' : '530 Authentication required\r\n'); }
      else if (cmd === 'RCPT') { to = /<(.*)>/.exec(l)?.[1] || ''; send(`${o.rcpt ? o.rcpt(to) : '250 Ok'}\r\n`); }
      else if (cmd === 'DATA') { data = []; send('354 End data with <CR><LF>.<CR><LF>\r\n'); }
      else if (cmd === 'QUIT') send('221 Bye\r\n');
      else send('500 Unknown command\r\n');
    };
    const wire: Wire = {
      read: () => (o.silent ? new Promise<string>(() => undefined) : out.length ? Promise.resolve(out.shift()!) : new Promise<string>(r => { waiting = r; })),
      async write(s: string) {
        raw += s; inbox += s;
        for (let i = inbox.indexOf('\r\n'); i >= 0; i = inbox.indexOf('\r\n')) { const l = inbox.slice(0, i); inbox = inbox.slice(i + 2); handle(l); }
      },
      async startTls() { tls = true; },
      async close() { /* nothing to close */ },
    };
    return wire;
  };
  return { dial, sent, log, connections: () => connections, raw: () => raw };
}

/** A sent message read back: headers (unfolded, lower-case names), and the plain and HTML bodies decoded. */
export function readMime(msg: string) {
  const [head, ...rest] = msg.split('\r\n\r\n');
  const headers: Record<string, string> = {};
  for (const h of head.replace(/\r\n[ \t]+/g, ' ').split('\r\n')) { const i = h.indexOf(':'); headers[h.slice(0, i).toLowerCase()] = h.slice(i + 1).trim(); }
  // encoded words next to each other make one text (the space between them is not part of it, RFC 2047 6.2)
  const decodeWords = (v: string) => { const parts = [...v.matchAll(/=\?UTF-8\?B\?([^?]*)\?=/gi)]; if (!parts.length) return v; const bytes = parts.flatMap(p => [...Uint8Array.from(atob(p[1]), c => c.charCodeAt(0))]); return new TextDecoder().decode(new Uint8Array(bytes)); };
  const body = rest.join('\r\n\r\n'), boundary = /boundary="([^"]+)"/.exec(headers['content-type'] || '')?.[1] || '';
  const parts = body.split(`--${boundary}`).slice(1, -1).map(p => {
    const [h, b] = p.replace(/^\r\n/, '').split('\r\n\r\n');
    return { type: /Content-Type: ([^;]+)/i.exec(h)?.[1] || '', text: new TextDecoder().decode(Uint8Array.from(atob(b.replace(/\r\n/g, '')), c => c.charCodeAt(0))) };
  });
  return { headers, subject: decodeWords(headers.subject || ''), text: parts.find(p => p.type === 'text/plain')?.text || '', html: parts.find(p => p.type === 'text/html')?.text || '', head, body };
}

/** Zoho takes the message in (it is in `sent`: the buyer will get it) but its answer to the final dot never reaches the
 * shop: the connection drops right after the dot ('drop'), or the answer comes after `slowMs` ('slow'), or only when the
 * test lets it go ('hold': `release()` answers every held message). */
export function lostAnswer(kind: 'drop' | 'slow' | 'hold', slowMs = 200, o: FakeOptions = {}) {
  const f = fakeSmtp(o), held: (() => void)[] = [];
  const dial: Dial = async (h, p) => {
    const w = await f.dial(h, p);
    let mine = '', dot = false;
    const after = () => kind === 'drop' ? Promise.reject(new Error('connection reset by peer'))
      : kind === 'slow' ? new Promise<string>(r => setTimeout(() => r('250 Ok: queued\r\n'), slowMs))
        : new Promise<string>(r => { held.push(() => r('250 Ok: queued\r\n')); });
    return {
      read: () => (dot ? after() : w.read()),
      write: async (s: string) => { mine += s; await w.write(s); if (/\r\n\.\r\n$/.test(mine) && /\r\nDATA\r\n/.test(mine)) dot = true; },
      startTls: () => w.startTls(), close: () => w.close(),
    };
  };
  return { ...f, dial, held: () => held.length, release: () => { for (const go of held.splice(0)) go(); } };
}

/** A server whose STARTTLS answer carries one more line, sent before the encryption starts (an injection on the plain
 * connection): a sender that kept it would read it as the answer to its first command over TLS. */
export function injectBeforeTls(line = '535 5.7.8 injected before TLS', o: FakeOptions = {}) {
  const f = fakeSmtp(o);
  const dial: Dial = async (h, p) => {
    const w = await f.dial(h, p);
    return { ...w, read: async () => { const s = await w.read(); return s.startsWith('220 Ready to start TLS') ? `${s}${line}\r\n` : s; } };
  };
  return { ...f, dial };
}
