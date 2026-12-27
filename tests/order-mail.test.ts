// The order e-mails (worker/order-mail.ts), through the real Worker routes on an in-memory database (node:sqlite standing
// in for D1), a stand-in for Stripe's API and a fake Zoho SMTP server (tests/fake-smtp.ts): no network, no real e-mail.
// One confirmation per real card order, exactly once while Stripe's notice and the shopper's return race; waiting while
// the mail password is missing, then sent once; old orders never sent by themselves; no header injection; every language
// complete, its totals the order's; the payment's answer unchanged whatever the e-mail does; the owner's Send and Resend;
// the attached invoice the very PDF the back office opens; and the list of every e-mail sent or held.
import { ensureBuilt } from './dist.ts';
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, writeFileSync, mkdirSync, rmSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { createServer } from 'node:http';
import { createHmac, createHash } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { fakeSmtp, lostAnswer } from './fake-smtp.ts';

ensureBuilt(); // shared with other test files, moved into place whole (tests/dist.ts)
type Ctx = { waitUntil(p: Promise<unknown>): void };
const worker = (await import('../src/worker/index.ts')).default as { fetch(req: Request, env: unknown, ctx: Ctx): Promise<Response> };
const OM = await import('../src/worker/order-mail.ts');
const { useDial } = await import('../src/worker/mail.ts');
const { mimeMessage, fill, typo, html: esc } = await import('../src/worker/review-mail.ts');
const { noticeSchema } = await import('../src/worker/ship-notice.ts');
const { inviteSchema } = await import('../src/worker/review-invites.ts');
const { TERMS_TABLE } = await import('../src/worker/order-archive.ts');
const { CGV_VERSION } = await import('../src/views/legal-text.ts');
const { money } = await import('../src/core/money.ts');
const { LANGS } = await import('../src/core/i18n.ts');
const { openPaymentGate } = await import('./seller-gate.ts');
const DICTS = { fr: (await import('../src/i18n/fr.ts')).default, en: (await import('../src/i18n/en.ts')).default, es: (await import('../src/i18n/es.ts')).default,
  de: (await import('../src/i18n/de.ts')).default, it: (await import('../src/i18n/it.ts')).default, ar: (await import('../src/i18n/ar.ts')).default } as unknown as Record<string, Record<string, string>>;
OM.useAfterPayDelay(0);
const closeGate = openPaymentGate();
after(() => { closeGate(); useDial(null); });

// D1 over node:sqlite; a batch runs synchronously from BEGIN to COMMIT, as D1 runs it as one atomic request
function d1(db = new DatabaseSync(':memory:')) {
  const fix = (y: unknown) => { if (y === undefined) throw new TypeError('D1_TYPE_ERROR: undefined'); return typeof y === 'boolean' ? Number(y) : y; };
  const stmt = (q: string, v: unknown[]) => ({
    bind: (...x: unknown[]) => stmt(q, x.map(fix)),
    all: async () => ({ success: true, results: db.prepare(q).all(...(v as never[])).map(r => ({ ...r })) }),
    run: async () => { const r = db.prepare(q).run(...(v as never[])); return { success: true, meta: { changes: Number(r.changes) } }; },
    first: async (col?: string) => { const r = db.prepare(q).get(...(v as never[])) as Record<string, unknown> | undefined; return r ? (col ? r[col] ?? null : { ...r }) : null; },
    sync: () => {
      const s = db.prepare(q);
      if (s.columns().length) return { success: true, results: s.all(...(v as never[])).map(r => ({ ...r })), meta: { changes: 0 } };
      const r = s.run(...(v as never[]));
      return { success: true, meta: { changes: Number(r.changes) } };
    },
  });
  return {
    raw: db,
    prepare: (q: string) => stmt(q, []),
    exec: async (q: string) => { db.exec(q); return {}; },
    batch: async (list: { sync(): unknown }[]) => { db.exec('BEGIN'); try { const out = list.map(s => s.sync()); db.exec('COMMIT'); return out; } catch (e) { db.exec('ROLLBACK'); throw e; } },
  };
}

// ---------- the stand-in for Stripe's API ----------
type Sess = { id: string; url: string; client_reference_id: string; metadata: Record<string, string>; amount_total: number; currency: string; payment_status: string; status: string; payment_intent: string | null; livemode: boolean; expires_at: number };
const sessions = new Map<string, Sess>(), charges = new Map<string, Record<string, unknown>>();
let stripeCalls = 0;
const server = createServer((req, res) => {
  let body = '';
  req.on('data', c => { body += c; });
  req.on('end', () => {
    stripeCalls++;
    const u = new URL(req.url!, 'http://stripe.test'), form = new URLSearchParams(body), auth = String(req.headers.authorization || '');
    const send = (code: number, j: unknown) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(j)); };
    if (req.method === 'POST' && u.pathname === '/v1/checkout/sessions') {
      let total = 0;
      for (let i = 0; form.has(`line_items[${i}][quantity]`); i++) total += Number(form.get(`line_items[${i}][quantity]`)) * Number(form.get(`line_items[${i}][price_data][unit_amount]`));
      const id = `cs_test_${sessions.size + 1}`;
      const s: Sess = { id, url: `https://checkout.stripe.com/c/pay/${id}`, client_reference_id: form.get('client_reference_id')!, metadata: { order_id: form.get('metadata[order_id]')!, number: form.get('metadata[number]')! },
        amount_total: total, currency: 'eur', payment_status: 'unpaid', status: 'open', payment_intent: null, livemode: auth.includes('sk_live_'), expires_at: Number(form.get('expires_at')) };
      sessions.set(id, s);
      return send(200, s);
    }
    const m = u.pathname.match(/^\/v1\/checkout\/sessions\/(cs_\w+)$/);
    if (req.method === 'GET' && m) { const s = sessions.get(m[1]); return s ? send(200, s) : send(404, { error: { type: 'invalid_request_error', message: 'No such session' } }); }
    const pm = u.pathname.match(/^\/v1\/payment_intents\/(pi_\w+)$/), ch = pm && charges.get(pm[1]);
    if (req.method === 'GET' && ch) return send(200, { id: pm![1], latest_charge: [...u.searchParams].some(([k, v]) => k.startsWith('expand') && v === 'latest_charge') ? ch : ch.id });
    send(404, { error: { type: 'invalid_request_error', message: 'unknown route' } });
  });
});
await new Promise<void>(r => server.listen(0, '127.0.0.1', () => r()));
after(() => server.close());
const port = (server.address() as { port: number }).port;

const DB = d1(), KEY = 'test-owner-key-0123456789abcdef', BASE = 'https://shop.test', WHSEC = 'whsec_test0123456789abcdef', PASS = 'app-pass-test';
const LIVE_KEY = `sk_live_${'b2'.repeat(12)}`;
const ASSETS = { fetch: async (r: Request | string | URL) => { const p = new URL(String(r instanceof Request ? r.url : r), BASE).pathname; return existsSync(`dist${p}`) ? new Response(readFileSync(`dist${p}`)) : new Response('not found', { status: 404 }); } };
// the live Worker today: card payment open with a live key, no mail password (Abdullah sets it himself)
const env: Record<string, unknown> = { DB, ASSETS, ADMIN_TOKEN: KEY, PAYMENT_LIVE: '1', STRIPE_SECRET_KEY: LIVE_KEY, STRIPE_WEBHOOK_SECRET: WHSEC, STRIPE_API: `http://127.0.0.1:${port}` };
const mailEnv = { ...env, ZOHO_SMTP_PASSWORD: PASS };
const waits: Promise<unknown>[] = [];
const ctx: Ctx = { waitUntil: p => { waits.push(p.catch(() => null)); } };
const fetchRaw = (path: string, o: { method?: string; body?: unknown; raw?: string; auth?: string; headers?: Record<string, string>; env?: Record<string, unknown> } = {}) => {
  const body = o.raw ?? (o.body !== undefined ? JSON.stringify(o.body) : undefined);
  return worker.fetch(new Request(BASE + path, { method: o.method || 'GET', headers: { ...(o.body !== undefined ? { 'content-type': 'application/json' } : {}), ...(o.auth ? { authorization: `Bearer ${o.auth}` } : {}), ...o.headers }, ...(body !== undefined ? { body } : {}) }), o.env || env, ctx);
};
const call = async (path: string, o: Parameters<typeof fetchRaw>[1] = {}) => {
  const r = await fetchRaw(path, o), type = r.headers.get('content-type') || '';
  return { status: r.status, headers: r.headers, json: type.includes('json') ? await r.json() as any : null };
};
const bytesOf = async (path: string) => { const r = await fetchRaw(path, { auth: KEY }); return { status: r.status, headers: r.headers, bytes: new Uint8Array(await r.arrayBuffer()) }; };
const settle = () => Promise.all(waits.splice(0));
const one = (q: string, ...v: unknown[]) => DB.raw.prepare(q).get(...(v as never[])) as any;
const all = (q: string, ...v: unknown[]) => DB.raw.prepare(q).all(...(v as never[])) as any[];
const count = (q: string, ...v: unknown[]) => Number(one(q, ...v).n);
const signed = (payload: string) => { const t = Math.floor(Date.now() / 1000); return `t=${t},v1=${createHmac('sha256', WHSEC).update(`${t}.${payload}`).digest('hex')}`; };
/** A signed notice from Stripe (its webhook), of any type. */
const event = (type: string, object: unknown, e: Record<string, unknown>) => {
  const payload = JSON.stringify({ id: `evt_${crypto.randomUUID().replace(/-/g, '')}`, type, livemode: true, data: { object } });
  return call('/api/stripe/webhook', { method: 'POST', raw: payload, env: e, headers: { 'content-type': 'application/json', 'stripe-signature': signed(payload) } });
};
const notice = (object: unknown, e: Record<string, unknown>) => event('checkout.session.completed', object, e);
const until = async (ok: () => boolean, ms = 3000) => { const end = Date.now() + ms; while (!ok()) { if (Date.now() > end) throw new Error('timed out'); await new Promise(r => setTimeout(r, 5)); } };

const cat = JSON.parse(readFileSync('dist/data/catalog.json', 'utf8')) as { products: { id: string; unit?: string; status: string; priceMinor: number; offer?: unknown; compareAtMinor?: number; variants: { id: string; stock?: string }[] }[] };
const full = cat.products.filter(p => p.status === 'published' && p.unit !== 'piece').find(p => !p.offer && !(p.compareAtMinor && p.compareAtMinor > p.priceMinor) && p.variants.some(v => v.stock !== 'out'))!;
const v0 = full.variants.find(v => v.stock !== 'out')!;
let seq = 0;
const basket = (over: Record<string, unknown> = {}) => ({ method: 'home', country: 'FR', city: 'Lyon', postcode: '69003', first: 'Camille', last: 'T', name: 'Camille Testeuse', nameFirst: 'Camille', nameLast: 'Testeuse',
  email: `buyer${++seq}@example.test`, address: '5 rue du Tissu', address2: 'Bâtiment B', phone: '0611223344', key: crypto.randomUUID(), lang: 'fr', back: '/fr/commande/', lines: [{ v: v0.id, q: 300 }], shipMinor: 1, totalMinor: 1, ...over });
const lastSession = () => [...sessions.values()].at(-1)!;
/** A real card order paid on Stripe's page: the shopper's return and Stripe's notice race (twice each). */
async function cardOrder(e: Record<string, unknown>, over: Record<string, unknown> = {}, wallet?: 'apple_pay' | 'google_pay') {
  // each from its own address (the checkout takes 20 an hour from one address)
  const b = basket(over), r = await call('/api/checkout', { method: 'POST', body: b, env: e, headers: { 'cf-connecting-ip': `198.51.100.${seq % 250}` } });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  const pi = `pi_live_${b.key.replace(/-/g, '').slice(0, 16)}`;
  charges.set(pi, { id: `ch_${pi.slice(8)}`, object: 'charge', payment_method_details: { type: 'card', card: { brand: 'visa', last4: '4242', ...(wallet ? { wallet: { type: wallet } } : {}) } } });
  const s = Object.assign(lastSession(), { payment_status: 'paid', status: 'complete', payment_intent: pi });
  const got = await Promise.all([call(`/api/checkout/status?id=${b.key}`, { env: e }), notice(s, e), call(`/api/checkout/status?id=${b.key}`, { env: e }), notice(s, e)]);
  await settle();
  for (const g of got) assert.equal(g.status, 200, JSON.stringify(g.json));
  assert.equal(one('SELECT status FROM payments WHERE id = ?', b.key).status, 'paid');
  return { b, got, number: one('SELECT number FROM shipments WHERE id = ?', b.key).number as string };
}
const request = (b: Record<string, unknown>, e: Record<string, unknown>) => call('/api/checkout/request', { method: 'POST', body: b, env: { ...e, PAYMENT_LIVE: undefined }, headers: { 'cf-connecting-ip': `203.0.113.${seq % 250}` } });
/** The 30-minute run, again and again until it has nothing more to send (one run sends at most PER_RUN). */
async function drain(e: Record<string, unknown> = mailEnv) {
  let idle = 0;
  for (let i = 0; i < 20 && idle < 2; i++) {
    const r = await OM.processOrderMails(e as never, new Date());
    assert.ok(r.sent <= OM.PER_RUN, `a run sends at most ${OM.PER_RUN}`);
    idle = r.sent ? 0 : idle + 1;
  }
}
const mailsOf = (id: string) => all('SELECT * FROM order_mails WHERE order_id = ? ORDER BY created_at', id);

// ---------- the message as the buyer's mail program reads it (multipart/mixed around multipart/alternative) ----------
type Part = { headers: Record<string, string>; type: string; bytes: Uint8Array; parts: Part[] };
function mime(raw: string): Part {
  const i = raw.indexOf('\r\n\r\n'), head = i < 0 ? raw : raw.slice(0, i), body = i < 0 ? '' : raw.slice(i + 4);
  const headers: Record<string, string> = {};
  for (const h of head.replace(/\r\n[ \t]+/g, ' ').split('\r\n')) { const k = h.indexOf(':'); if (k > 0) headers[h.slice(0, k).toLowerCase()] = h.slice(k + 1).trim(); }
  const type = (headers['content-type'] || 'text/plain').split(';')[0].trim().toLowerCase(), boundary = /boundary="([^"]+)"/.exec(headers['content-type'] || '')?.[1];
  if (boundary) {
    const segs = body.split(`--${boundary}`);
    assert.ok(segs.at(-1)!.startsWith('--'), 'every multipart part list is closed');
    return { headers, type, bytes: new Uint8Array(), parts: segs.slice(1, -1).map(s => mime(s.replace(/^\r\n/, ''))) };
  }
  assert.equal(headers['content-transfer-encoding'], 'base64', 'every body in base64');
  return { headers, type, bytes: Uint8Array.from(atob(body.replace(/\r\n/g, '')), c => c.charCodeAt(0)), parts: [] };
}
const leaves = (p: Part): Part[] => (p.parts.length ? p.parts.flatMap(leaves) : [p]);
const words = (v: string) => v.replace(/(?:=\?UTF-8\?B\?[^?]*\?=\s*)+/gi, w => new TextDecoder().decode(Uint8Array.from([...w.matchAll(/=\?UTF-8\?B\?([^?]*)\?=/gi)].flatMap(p => [...atob(p[1])].map(c => c.charCodeAt(0)))))).trim();
function read(raw: string) {
  const top = mime(raw), list = leaves(top), dec = (p?: Part) => (p ? new TextDecoder().decode(p.bytes) : '');
  return { raw, top, headers: top.headers, subject: words(top.headers.subject || ''), from: words(top.headers.from || ''), text: dec(list.find(p => p.type === 'text/plain')), html: dec(list.find(p => p.type === 'text/html')),
    files: list.filter(p => /^attachment/i.test(p.headers['content-disposition'] || '')).map(p => ({ name: /filename="([^"]+)"/.exec(p.headers['content-disposition'])![1], type: p.type, bytes: p.bytes })) };
}
const to = (f: { sent: { to: string; data: string }[] }, address: string) => f.sent.filter(m => m.to === address).map(m => read(m.data));
const same = (a: Uint8Array, b: Uint8Array) => a.length === b.length && a.every((x, i) => x === b[i]);
const keptTerms = () => one(`SELECT html, version FROM ${TERMS_TABLE} ORDER BY last_at DESC LIMIT 1`) as { html: string; version: string };

test('before any order: the run makes the PDF of the terms on the site once, and sends nothing; nothing at all without the mail password', async () => {
  const f = fakeSmtp();
  useDial(f.dial);
  const idle = await OM.processOrderMails(env as never, new Date());
  assert.equal(idle.mailer, false);
  assert.equal(count('SELECT COUNT(*) AS n FROM order_mail_terms'), 0, 'no PDF made while nothing can be sent');
  const r = await OM.processOrderMails(mailEnv as never, new Date());
  assert.deepEqual({ sent: r.sent, made: r.made, waiting: r.waiting }, { sent: 0, made: 0, waiting: 0 });
  const t = one('SELECT * FROM order_mail_terms');
  assert.equal(t.version, CGV_VERSION);
  assert.match(t.sha256, /^[0-9a-f]{64}$/);
  assert.equal(f.connections(), 0);
  // the withdrawal section kept with it is the terms' own, word for word, its model form included
  const w = JSON.parse(t.withdrawal) as { tag: string; text: string; form: boolean }[];
  assert.equal(w[0].text, '6. Droit de rétractation');
  assert.ok(w.some(b => b.tag === 'h4' && /Modèle de formulaire de rétractation/.test(b.text)));
  assert.equal(w.at(-1)!.text, '(*) Rayez la mention inutile.');
  assert.ok(w.filter(b => b.form).length >= 8, 'the model form, every line');
  const blocks = OM.termsBlocks(keptTerms().html).map(b => b.text), at = blocks.indexOf(w[0].text);
  assert.ok(at > 0);
  assert.deepEqual(w.map(b => b.text), blocks.slice(at, at + w.length), 'the section as the kept terms give it, in its order');
  assert.equal(keptTerms().version, CGV_VERSION);
});

test('exactly one confirmation while Stripe\'s notice, the shopper\'s return, the 30-minute run and the owner\'s Send race', async () => {
  const f = fakeSmtp();
  useDial(f.dial);
  // the four calls of a paid card order at once (two returns, two notices): one order, one e-mail
  const { b, number } = await cardOrder(mailEnv, { lang: 'en' });
  let got = to(f, b.email as string);
  assert.equal(got.length, 1, 'one e-mail');
  assert.equal(got[0].subject, `Avenue Tissu · Confirmation of your order ${number}`);
  const rows = mailsOf(b.key);
  assert.equal(rows.length, 1);
  assert.deepEqual({ kind: rows[0].kind, state: rows[0].state, auto: rows[0].auto, error: rows[0].error }, { kind: 'confirmation', state: 'sent', auto: 1, error: null });
  await drain();
  await drain();
  assert.equal(to(f, b.email as string).length, 1, 'the 30-minute run never sends it again');
  // every caller at once on an order whose e-mail waits: the payment's own call twice, two runs and the owner's Send
  const c = await cardOrder(env, {});
  assert.equal(mailsOf(c.b.key)[0].state, 'waiting');
  const all4 = await Promise.all([OM.orderMailAfterPay(mailEnv as never, c.b.key), OM.orderMailAfterPay(mailEnv as never, c.b.key), OM.processOrderMails(mailEnv as never, new Date()), OM.processOrderMails(mailEnv as never, new Date()),
    call('/api/admin/mails/send', { method: 'POST', auth: KEY, body: { order: c.b.key, kind: 'confirmation' }, env: mailEnv })]);
  await settle();
  await drain();
  assert.equal(to(f, c.b.email as string).length, 1, 'still exactly one e-mail');
  assert.ok([200, 409, 429].includes(all4[4].status), `the owner's press either sent it or was told it is going: ${all4[4].status}`);
  assert.equal(count(`SELECT COUNT(*) AS n FROM order_mails WHERE order_id = ? AND state = 'sent'`, c.b.key), 1);
  // Zoho took the message but its answer never came back: counted as sent, never sent twice
  const d = await cardOrder(env, {}), lost = lostAnswer('drop');
  useDial(lost.dial);
  await drain();
  await drain();
  assert.equal(lost.sent.filter(m => m.to === d.b.email).length, 1);
  const row = mailsOf(d.b.key)[0];
  assert.equal(row.state, 'sent');
  assert.match(row.error, /did not confirm/);
  const listed = (await call(`/api/admin/mails?order=${d.b.key}`, { auth: KEY })).json.mails.find((m: { kind: string }) => m.kind === 'confirmation');
  assert.equal(listed.state, 'sent');
  assert.equal(listed.unconfirmed, true);
});

test('without the mail password the e-mail waits (held), then goes once when the password is set; one a run', async () => {
  const f = fakeSmtp();
  useDial(f.dial);
  const orders = [await cardOrder(env), await cardOrder(env), await cardOrder(env)];
  for (const o of orders) {
    const [m] = mailsOf(o.b.key);
    assert.equal(m.state, 'waiting');
    assert.ok(m.held_at, 'held: waiting for the mail password');
  }
  const idle = await OM.processOrderMails(env as never, new Date());
  assert.equal(idle.mailer, false);
  assert.equal(idle.sent, 0);
  assert.equal(f.connections(), 0, 'not even a connection without the password');
  // the Payments page and the list say why it waits
  const pay = (await call('/api/admin/payments', { auth: KEY })).json.payments.find((p: { id: string }) => p.id === orders[0].b.key);
  assert.deepEqual({ kind: pay.mail.kind, state: pay.mail.state, mailer: pay.mail.mailer }, { kind: 'confirmation', state: 'waiting', mailer: false });
  // the password is set: at most PER_RUN a run, each order once
  const first = await OM.processOrderMails(mailEnv as never, new Date());
  assert.ok(first.sent <= OM.PER_RUN);
  await drain();
  await drain();
  for (const o of orders) {
    const got = to(f, o.b.email as string);
    assert.equal(got.length, 1, o.b.email as string);
    assert.equal(got[0].subject, `Avenue Tissu · Confirmation de votre commande ${o.number}`);
    assert.equal(mailsOf(o.b.key)[0].state, 'sent');
  }
});

test('old orders are never sent by themselves (more than 14 days); recent orders paid before this code count; the owner can still send', async () => {
  const f = fakeSmtp();
  useDial(f.dial);
  const ago = (days: number) => new Date(Date.now() - days * 864e5).toISOString();
  // a waiting e-mail whose order grew too old: « not sent », with its reason
  const late = await cardOrder(env);
  DB.raw.prepare('UPDATE order_mails SET due_from = ?, created_at = ? WHERE order_id = ?').run(ago(20), ago(20), late.b.key);
  DB.raw.prepare('UPDATE payments SET paid_at = ? WHERE id = ?').run(ago(20), late.b.key);
  // orders paid before this code was deployed (no e-mail row): 20 days ago, never; 2 days ago, yes
  const old = await cardOrder(env), recent = await cardOrder(env);
  for (const [o, days] of [[old, 20], [recent, 2]] as const) {
    DB.raw.prepare('DELETE FROM order_mails WHERE order_id = ?').run(o.b.key);
    DB.raw.prepare('UPDATE payments SET paid_at = ?, created_at = ? WHERE id = ?').run(ago(days), ago(days), o.b.key);
  }
  await drain();
  assert.equal(to(f, late.b.email as string).length, 0);
  assert.equal(to(f, old.b.email as string).length, 0);
  assert.equal(to(f, recent.b.email as string).length, 1, 'paid 2 days ago, before this code: its confirmation goes');
  assert.deepEqual({ state: mailsOf(late.b.key)[0].state, error: mailsOf(late.b.key)[0].error }, { state: 'not-sent', error: `not sent by itself: more than ${OM.WINDOW_DAYS} days after the order` });
  assert.equal(mailsOf(old.b.key).length, 0, 'nothing made for an order older than the window');
  const pay = (await call('/api/admin/payments?days=60', { auth: KEY })).json.payments;
  assert.equal(pay.find((p: { id: string }) => p.id === late.b.key).mail.state, 'not-sent');
  assert.equal(pay.find((p: { id: string }) => p.id === old.b.key).mail, undefined, 'no e-mail line: the page offers Send');
  // a request's acknowledgement goes by itself for 2 days only (later, « we will contact you » says the opposite of what happened)
  const ask = basket();
  assert.equal((await request(ask, env)).status, 200);
  await settle();
  DB.raw.prepare('UPDATE order_mails SET due_from = ?, created_at = ? WHERE order_id = ?').run(ago(3), ago(3), ask.key);
  await drain();
  assert.equal(to(f, ask.email as string).length, 0);
  assert.deepEqual({ state: mailsOf(ask.key)[0].state, error: mailsOf(ask.key)[0].error }, { state: 'not-sent', error: `not sent by itself: more than ${OM.REQUEST_ACK_DAYS} days after the request` });
  // the owner sends them by hand: each once
  for (const o of [late, old]) {
    const r = await call('/api/admin/mails/send', { method: 'POST', auth: KEY, body: { order: o.b.key, kind: 'confirmation' }, env: mailEnv });
    assert.equal(r.status, 200, JSON.stringify(r.json));
    assert.equal(r.json.mail.state, 'sent');
    assert.equal(r.json.mail.by, 'owner');
    assert.equal(to(f, o.b.email as string).length, 1);
  }
  await drain();
  assert.equal(to(f, old.b.email as string).length, 1, 'never again by itself');
});

test('an order refunded or disputed in Stripe never gets its e-mail by itself (it would say « paid, confirmed »); the owner can still send it', async () => {
  const f = fakeSmtp();
  useDial(f.dial);
  const pi = (o: { b: { key: string } }) => String(one('SELECT payment_intent FROM payments WHERE id = ?', o.b.key).payment_intent);
  const paid = (o: { b: { key: string } }) => Number(one('SELECT paid_minor FROM payments WHERE id = ?', o.b.key).paid_minor);
  const why = (o: { b: { key: string } }) => { const [m] = mailsOf(o.b.key); return { state: m.state, error: m.error }; };
  // paid while the mail password is missing (the live Worker today), so their e-mails wait; then, in Stripe's dashboard:
  // a full refund, a partial one, a dispute; and one order paid before this code, refunded, with no e-mail row yet
  const full = await cardOrder(env), part = await cardOrder(env), disputed = await cardOrder(env), kept = await cardOrder(env), before = await cardOrder(env);
  for (const [o, amount] of [[full, paid(full)], [part, 100]] as const)
    assert.equal((await event('charge.refunded', { id: `ch_r${++seq}`, object: 'charge', payment_intent: pi(o), amount_refunded: amount, livemode: true }, env)).status, 200);
  assert.equal((await event('charge.dispute.created', { id: `dp_${++seq}`, object: 'dispute', payment_intent: pi(disputed), livemode: true }, env)).status, 200);
  assert.equal(Number(one('SELECT refunded_minor FROM payments WHERE id = ?', full.b.key).refunded_minor), paid(full), 'the refund is recorded');
  DB.raw.prepare('DELETE FROM order_mails WHERE order_id = ?').run(before.b.key);
  DB.raw.prepare('UPDATE payments SET refunded_minor = paid_minor WHERE id = ?').run(before.b.key);
  for (const o of [full, part, disputed, kept]) assert.equal(mailsOf(o.b.key)[0].state, 'waiting');
  // the password is set: the runs send only the order that kept its money
  await drain();
  assert.equal(to(f, kept.b.email as string).length, 1);
  for (const o of [full, part, disputed, before]) {
    assert.equal(to(f, o.b.email as string).length, 0, 'no « paid, confirmed » e-mail for money given back or disputed');
    assert.deepEqual(why(o), { state: 'not-sent', error: OM.REFUNDED });
  }
  const pays = (await call('/api/admin/payments', { auth: KEY })).json.payments, line = pays.find((p: { id: string }) => p.id === full.b.key).mail;
  assert.deepEqual({ state: line.state, reason: line.reason }, { state: 'not-sent', reason: OM.REFUNDED }, 'Payments says why, with Send');
  // the payment's own call: a dispute recorded before its e-mail could go
  const now = await cardOrder(env);
  DB.raw.prepare('UPDATE payments SET disputed = 1 WHERE id = ?').run(now.b.key);
  await OM.orderMailAfterPay(mailEnv as never, now.b.key);
  assert.equal(to(f, now.b.email as string).length, 0);
  assert.deepEqual(why(now), { state: 'not-sent', error: OM.REFUNDED });
  // a refund recorded in the very moment the run claims the e-mail: the claim refuses it, the next run says why
  const race = await cardOrder(env);
  const racy = { ...DB, prepare: (q: string) => {
    const s = DB.prepare(q);
    if (!/SET state = 'sending', dot_at = NULL/.test(q)) return s;
    return { ...s, bind: (...v: unknown[]) => { const r = one('SELECT order_id FROM order_mails WHERE id = ?', v[1]); if (r) DB.raw.prepare('UPDATE payments SET refunded_minor = 1 WHERE id = ?').run(r.order_id); return s.bind(...v); } };
  } };
  const res = await OM.processOrderMails({ ...mailEnv, DB: racy } as never, new Date());
  assert.equal(res.sent, 0);
  assert.equal(to(f, race.b.email as string).length, 0);
  await drain();
  assert.equal(to(f, race.b.email as string).length, 0);
  assert.deepEqual(why(race), { state: 'not-sent', error: OM.REFUNDED });
  // the owner decides: Send sends it, once; never again by itself
  const r = await call('/api/admin/mails/send', { method: 'POST', auth: KEY, body: { order: full.b.key, kind: 'confirmation' }, env: mailEnv });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.mail.by, 'owner');
  assert.equal(to(f, full.b.email as string).length, 1);
  await drain();
  assert.equal(to(f, full.b.email as string).length, 1);
  for (const o of [part, disputed, before, now, race]) assert.equal(to(f, o.b.email as string).length, 0);
});

test('no header injection: addresses are checked, header values stay on one line, customer text is escaped', async () => {
  const base = { from: 'support@avenuetissu.com', fromName: 'Avenue Tissu', subject: 'S', text: 't', html: '<p>h</p>', lang: 'fr', id: 'a.b@avenuetissu.com', date: new Date() };
  assert.throws(() => mimeMessage({ ...base, to: 'eve@example.test\r\nBcc: evil@example.test' }), /unsafe address/);
  assert.throws(() => mimeMessage({ ...base, to: 'eve@example.test', replyTo: 'support@avenuetissu.com\r\nBcc: evil@example.test' }), /unsafe address/);
  assert.throws(() => mimeMessage({ ...base, to: 'eve@example.test', attachments: [{ name: 'a"\r\nBcc: x.pdf', type: 'application/pdf', data: new Uint8Array(1) }] }), /bad attachment/);
  const ok = mimeMessage({ ...base, to: 'eve@example.test', subject: 'Commande\r\nBcc: evil@example.test', attachments: [{ name: 'CMD-2612-0001-facture.pdf', type: 'application/pdf', data: new Uint8Array(3000) }] });
  const head = ok.slice(0, ok.indexOf('\r\n\r\n'));
  assert.doesNotMatch(head, /\r\nBcc:/i);
  assert.ok(ok.split('\r\n').every(l => l.length <= 998 && !/[\r\n]/.test(l)), 'no line over 998 characters, no bare CR or LF');
  // through the shop: a broken address is never used; a name with markup and line breaks is only text
  const f = fakeSmtp();
  useDial(f.dial);
  const o = await cardOrder(env);
  DB.raw.prepare('UPDATE order_mails SET email = ? WHERE order_id = ?').run('eve@example.test\r\nBcc: evil@example.test', o.b.key);
  DB.raw.prepare('UPDATE shipments SET name = ? WHERE id = ?').run('Eve <b>x</b>\r\nBcc: evil@example.test', o.b.key);
  await drain();
  assert.ok(!f.sent.some(m => /evil|eve@/.test(m.to)) && !f.log.some(l => /evil/.test(l)), 'never given to the mail server');
  assert.deepEqual({ state: mailsOf(o.b.key)[0].state, error: mailsOf(o.b.key)[0].error }, { state: 'not-sent', error: 'no e-mail address on this order' });
  DB.raw.prepare(`UPDATE order_mails SET email = 'eve@example.test', state = 'waiting', error = NULL WHERE order_id = ?`).run(o.b.key);
  await drain();
  const [m] = to(f, 'eve@example.test');
  assert.ok(m, 'sent once the address is a real one');
  assert.deepEqual(f.log.filter(l => /^RCPT/i.test(l)), ['RCPT TO:<eve@example.test>']);
  assert.doesNotMatch(m.raw.slice(0, m.raw.indexOf('\r\n\r\n')), /\r\nBcc:/i);
  assert.ok(m.html.includes('Eve &lt;b&gt;x&lt;/b&gt; Bcc: evil@example.test') && !m.html.includes('<b>x</b>'), 'escaped in the HTML');
  assert.ok(m.raw.split('\r\n').every(l => l.length <= 998 && !/[\r\n]/.test(l)));
});

test('the terms\' version in the buyer\'s language: its date as each language writes it, its number kept; French as written', () => {
  const v3 = '19 décembre 2026 (v3)', langs = ['fr', 'en', 'es', 'de', 'it', 'ar'] as const;
  assert.deepEqual(langs.map(l => OM.termsVersion(v3, l).text), ['19 décembre 2026 (v3)', '19 December 2026 (v3)', '19 de diciembre de 2026 (v3)', '19. Dezember 2026 (v3)', '19 dicembre 2026 (v3)', '19 ديسمبر 2026 (v3)']);
  assert.deepEqual(langs.map(l => OM.termsVersion(v3, l).dir), ['ltr', 'ltr', 'ltr', 'ltr', 'ltr', 'rtl']);
  assert.equal(OM.termsVersion('1er août 2027', 'en').text, '1 August 2027', 'no number: the date alone');
  assert.equal(OM.termsVersion('1er août 2027', 'fr').text, '1er août 2027', 'French: never rewritten');
  // not a date: the French words as written, kept left to right inside an Arabic sentence
  assert.deepEqual(OM.termsVersion('version spéciale', 'ar'), { text: 'version spéciale', dir: 'ltr' });
});

test('every language: nothing missing, the shop\'s own words, the order\'s totals; the withdrawal section and form word for word', async () => {
  const fr = OM.ORDER_WORDS.fr;
  for (const l of Object.keys(LANGS)) {
    const w = OM.ORDER_WORDS[l as keyof typeof OM.ORDER_WORDS];
    assert.ok(w, `words for ${l}`);
    assert.deepEqual(Object.keys(w).sort(), Object.keys(fr).sort(), l);
    for (const [k, v] of Object.entries(w)) if (!(l === 'fr' && k === 'termsFrench')) assert.ok(typeof v === 'object' ? Object.values(v).every(x => x.trim()) : String(v).trim(), `${l}.${k}`);
    assert.deepEqual(Object.keys(w.means).sort(), Object.keys(fr.means).sort());
    for (const k of ['done.title', 'done.text', 'co.ship.home', 'co.ship.relay', 'co.ship.home_signature']) assert.ok(DICTS[l][k], `${l}: ${k}`);
  }
  const f = fakeSmtp();
  useDial(f.dial);
  const withdrawal = JSON.parse(one('SELECT withdrawal FROM order_mail_terms LIMIT 1').withdrawal) as { text: string }[];
  for (const l of Object.keys(LANGS)) {
    const { b, number } = await cardOrder(mailEnv, { lang: l, method: l === 'de' ? 'relay' : 'home', relay: 'Relais Test, 1 rue du Point, 69003 Lyon' });
    const [m] = to(f, b.email as string), intl = LANGS[l as keyof typeof LANGS].intl, eur = (x: number) => money(x, 'EUR', intl), w = OM.ORDER_WORDS[l as keyof typeof OM.ORDER_WORDS];
    assert.ok(m, `the ${l} e-mail`);
    assert.equal(m.subject, `Avenue Tissu · ${typo(l as never, fill(w.confirmSubject, { number }))}`);
    assert.equal(m.from, 'Avenue Tissu <support@avenuetissu.com>');
    assert.equal(m.headers['reply-to'], '<support@avenuetissu.com>');
    assert.match(m.headers['message-id'], /^<[\w.-]+@avenuetissu\.com>$/);
    assert.ok(Date.parse(m.headers.date) > Date.now() - 60e3);
    assert.equal(m.headers['mime-version'], '1.0');
    assert.equal(m.headers['content-language'], l);
    assert.match(m.headers['content-type'], /^multipart\/mixed; boundary="/);
    assert.ok(m.html.includes(`<html lang="${l}" dir="${l === 'ar' ? 'rtl' : 'ltr'}">`));
    for (const part of [m.text, m.html]) {
      assert.doesNotMatch(part, /\{[a-z]+\}|\bundefined\b|\bNaN\b|\bnull\b/, `${l}: a word missing`);
      assert.ok(part.includes(number));
    }
    // the totals are the order's: each line, the delivery, the total paid, what the payment shows
    const bill = JSON.parse(one('SELECT bill FROM shipments WHERE id = ?', b.key).bill), pay = one('SELECT amount_minor, paid_minor FROM payments WHERE id = ?', b.key);
    assert.equal(bill.lines.reduce((a: number, x: { totalMinor: number }) => a + x.totalMinor, 0) + bill.shippingMinor, bill.totalMinor);
    assert.equal(bill.totalMinor, pay.paid_minor);
    for (const x of bill.lines) { assert.ok(m.text.includes(eur(x.totalMinor)) && m.html.includes(esc(eur(x.totalMinor)))); assert.ok(m.text.includes(x.name)); }
    assert.ok(m.text.includes(`${w.paidTotal}${l === 'fr' ? ' : ' : ': '}${eur(bill.totalMinor)}`), `${l}: the total paid`);
    assert.ok(m.html.includes(esc(eur(bill.totalMinor))));
    assert.ok(m.text.includes(w.means.card), `${l}: the means of payment as recorded`);
    assert.ok(m.text.includes(DICTS[l][`co.ship.${l === 'de' ? 'relay' : 'home'}`]), `${l}: the delivery method in the site's words`);
    assert.ok(m.text.includes('5 rue du Tissu') && m.text.includes('69003 Lyon'));
    assert.ok(m.text.includes('support@avenuetissu.com'));
    // the version of the terms accepted, its date in the buyer's language, kept whole inside the sentence (an Arabic
    // sentence would otherwise reorder it: FSI…PDI in the text, its own direction in the HTML)
    const v = OM.termsVersion(CGV_VERSION, l as never);
    if (l === 'fr') assert.equal(v.text, CGV_VERSION, 'French: as the terms write it');
    else assert.doesNotMatch(v.text, /janvier|février|mars|avril|mai|juin|juillet|août|septembre|octobre|novembre|décembre/, `${l}: no French month`);
    assert.match(v.text, /\(v\d+\)$/);
    assert.equal(v.dir, LANGS[l as keyof typeof LANGS].dir);
    assert.ok(m.text.includes(typo(l as never, fill(w.termsLine, { version: l === 'ar' ? `⁨${v.text}⁩` : v.text }))), `${l}: the terms line`);
    assert.ok(m.html.includes(`<span dir="${v.dir}">${esc(v.text)}</span>`), `${l}: the version isolated in the HTML`);
    if (l !== 'fr') assert.ok(m.text.includes(w.termsFrench));
    // the withdrawal section and its model form exactly as the terms give them, in both parts
    for (const x of withdrawal) { assert.ok(m.text.includes(x.text), `${l}: ${x.text}`); assert.ok(m.html.includes(esc(x.text)), `${l} (HTML): ${x.text}`); }
    assert.ok(m.html.includes('<div lang="fr" dir="ltr"'), 'the French legal text marked French');
    // shop identity: contact details only, never a company number
    assert.doesNotMatch(m.text, /SIREN|SIRET|RCS|TVA intracom|000000000/);
    assert.deepEqual(m.files.map(x => [x.name, x.type]), [[`${number}-facture.pdf`, 'application/pdf'], [OM.termsFile(CGV_VERSION), 'application/pdf']]);
  }
});

test('the attached invoice is the very PDF the back office opens for the order; the terms PDF is the kept one', async () => {
  const f = fakeSmtp();
  useDial(f.dial);
  const { b, number } = await cardOrder(mailEnv);
  const [m] = to(f, b.email as string);
  const admin = await bytesOf(`/api/admin/shipments/${b.key}/bill.pdf`);
  assert.equal(admin.status, 200);
  assert.ok(same(m.files[0].bytes, admin.bytes), 'byte for byte the admin\'s invoice');
  assert.equal(new TextDecoder().decode(m.files[0].bytes.slice(0, 5)), '%PDF-');
  const kept = one('SELECT pdf, sha256 FROM order_mail_terms WHERE hash = ?', mailsOf(b.key)[0].terms_hash);
  assert.ok(same(m.files[1].bytes, Uint8Array.from(atob(kept.pdf), c => c.charCodeAt(0))));
  // the list opens both as sent, and says so
  const row = mailsOf(b.key)[0], files = JSON.parse(row.files);
  assert.deepEqual(files.map((x: { name: string; src: string }) => [x.name, x.src]), [[`${number}-facture.pdf`, 'bill'], [OM.termsFile(CGV_VERSION), 'terms']]);
  for (const n of [0, 1]) {
    const got = await bytesOf(`/api/admin/mails/om_${row.id}/files/${n}`);
    assert.equal(got.status, 200);
    assert.equal(got.headers.get('x-same-as-sent'), 'yes');
    assert.ok(same(got.bytes, m.files[n].bytes));
  }
});

// Owner, 27 Dec 2026: the confirmation of the real order CMD-2612-0009 reached his mailbox without its PDFs, while the
// shop's Zoho Sent folder showed them. The exact bytes this Worker hands to the SMTP server for a paid order, read by a
// strict MIME parser, as Gmail and Apple Mail read them (Python's email package with policy.default): each PDF an
// attachment with its file name and byte for byte the file, the HTML and the text bodies there, every line ended by CRLF
// and within RFC 5322's limits, the dots stuffed as RFC 5321 says, nothing the parser calls a defect.
const STRICT = String.raw`
import sys, json, hashlib, email, email.policy as P
raw = open(sys.argv[1], 'rb').read()
want = json.loads(sys.argv[2])
out = {'bare_lf': 0, 'bare_cr': 0, 'long': 0, 'over78': 0}
lines = raw.split(b'\r\n')
assert lines[-1] == b'', 'the message ends with CRLF'
for l in lines[:-1]:
    out['bare_lf'] += l.count(b'\n'); out['bare_cr'] += l.count(b'\r')
    if len(l) > 998: out['long'] += 1
    if len(l) > 78: out['over78'] += 1
    assert not (l.startswith(b'.') and not l.startswith(b'..')), 'a line starting with a dot is doubled on the wire'
# what the receiving server keeps: RFC 5321 4.5.2, a doubled leading dot loses one
msg = b'\r\n'.join(l[1:] if l.startswith(b'..') else l for l in lines)
m = email.message_from_bytes(msg, policy=P.default)
out['type'] = m.get_content_type()
out['defects'] = [str(d) for part in m.walk() for d in part.defects]
out['tree'] = [[p.get_content_type(), p.get_content_disposition()] for p in m.walk()]
out['files'] = [{'name': a.get_filename(), 'type': a.get_content_type(), 'sha256': hashlib.sha256(a.get_content()).hexdigest(), 'bytes': len(a.get_content())} for a in m.iter_attachments()]
html = m.get_body(('html',)); text = m.get_body(('plain',))
out['html'] = html.get_content() if html else ''
out['text'] = text.get_content() if text else ''
out['top_files'] = [p.get_filename() for p in m.iter_parts() if p.get_content_disposition() == 'attachment']
print(json.dumps(out))
`;
const python = (() => { for (const c of ['python', 'python3']) { try { execFileSync(c, ['-c', 'import email'], { stdio: 'ignore' }); return c; } catch { /* the next one */ } } return null; })();
test('the PDFs arrive: the exact SMTP bytes of a paid order, read by a strict MIME parser, give each PDF whole, by name', { skip: python ? false : 'no Python on this machine' }, async () => {
  const f = fakeSmtp();
  useDial(f.dial);
  const before = f.raw().length;
  const { b, number } = await cardOrder(mailEnv);
  // what the Worker wrote between DATA and the lone dot, exactly as it went on the wire
  const wire = f.raw().slice(before), start = wire.indexOf('\r\nDATA\r\n') + 8, end = wire.indexOf('\r\n.\r\n', start) + 2;
  assert.ok(start > 8 && end > start, 'one message on the wire');
  const bytes = wire.slice(start, end);
  const [m] = to(f, b.email as string);
  const admin = await bytesOf(`/api/admin/shipments/${b.key}/bill.pdf`);
  const kept = one('SELECT pdf FROM order_mail_terms WHERE hash = ?', mailsOf(b.key)[0].terms_hash);
  const sha = (u: Uint8Array) => createHash('sha256').update(u).digest('hex');
  const want = [{ name: `${number}-facture.pdf`, sha256: sha(admin.bytes) }, { name: OM.termsFile(CGV_VERSION), sha256: sha(Uint8Array.from(atob(kept.pdf), c => c.charCodeAt(0))) }];
  mkdirSync('.real-test', { recursive: true });
  const file = `.real-test/strict-${process.pid}.eml`;
  writeFileSync(file, Buffer.from(bytes, 'latin1'));
  const r = JSON.parse(execFileSync(python!, ['-I', '-c', STRICT, file, JSON.stringify(want)], { encoding: 'utf8' }));
  rmSync(file, { force: true });
  assert.deepEqual([r.bare_lf, r.bare_cr, r.long], [0, 0, 0], 'CRLF only, no line over 998 characters');
  assert.equal(r.over78, 0, 'no line over 78 characters either (RFC 5322 2.1.1)');
  assert.deepEqual(r.defects, [], 'no MIME defect');
  assert.equal(r.type, 'multipart/mixed');
  assert.deepEqual(r.tree, [['multipart/mixed', null], ['multipart/alternative', null], ['text/plain', 'inline'], ['text/html', 'inline'], ['application/pdf', 'attachment'], ['application/pdf', 'attachment']]);
  assert.deepEqual(r.top_files, want.map(w => w.name), 'the PDFs at the top level, never inside the alternative bodies');
  assert.deepEqual(r.files.map((x: { name: string; sha256: string; type: string }) => [x.name, x.type, x.sha256]), want.map(w => [w.name, 'application/pdf', w.sha256]), 'each PDF byte for byte, with its name');
  assert.match(r.html, /^<!doctype html>/i);
  assert.ok(r.html.includes(number) && r.html.includes('</html>'), 'the HTML body renders whole');
  assert.ok(r.text.includes(number), 'the text body');
  assert.equal(m.files.length, 2);
});

// Owner, 27 Dec 2026: our invoice goes by itself with every paid order, whatever the buyer paid with (card, Apple Pay,
// Google Pay; an order request once the owner records the payment: the test « an order request » below). No staff step:
// Stripe's notice alone sends the confirmation with the bill attached, the bill naming the means.
test('every paid order gets our invoice by itself: card, Apple Pay and Google Pay, with no staff step', async () => {
  const f = fakeSmtp();
  useDial(f.dial);
  const words = (u: Uint8Array) => [...Buffer.from(u).toString('latin1').matchAll(/\(((?:[^()\\]|\\.)*)\) Tj/g)].map(m => m[1]).join(' ');
  for (const [wallet, label] of [[undefined, 'CARTE BANCAIRE'], ['apple_pay', 'CARTE BANCAIRE \\(APPLE PAY\\)'], ['google_pay', 'CARTE BANCAIRE \\(GOOGLE PAY\\)']] as const) {
    const { b, number } = await cardOrder(mailEnv, {}, wallet);
    const [m] = to(f, b.email as string);
    assert.ok(m, `${label}: the confirmation went by itself`);
    assert.deepEqual(m.files.map(x => x.name), [`${number}-facture.pdf`, OM.termsFile(CGV_VERSION)], label);
    const bill = words(m.files[0].bytes);
    assert.ok(bill.includes(`FACTURE ACQUITT\\311E LE`) && bill.includes(label), `${label}: ${bill.slice(0, 300)}`);
    assert.deepEqual(mailsOf(b.key).map(x => [x.kind, x.state]), [['confirmation', 'sent']]);
  }
});

test('the payment\'s answer is the same whatever the e-mail does: refused, unreachable, its table broken, or slow', async () => {
  const shape = (o: Awaited<ReturnType<typeof cardOrder>>) => ({ got: o.got.map(g => [g.status, Object.keys(g.json || {}).sort().join()]), orders: count('SELECT COUNT(*) AS n FROM workshop_orders WHERE id = ?', o.b.key),
    parcels: count('SELECT COUNT(*) AS n FROM shipments WHERE id = ?', o.b.key), jobs: count('SELECT COUNT(*) AS n FROM print_jobs WHERE shipment_id = ?', o.b.key), status: one('SELECT status FROM payments WHERE id = ?', o.b.key).status });
  useDial(fakeSmtp().dial);
  const baseline = shape(await cardOrder(env));
  // Zoho refuses the password
  const refused = fakeSmtp({ pass: 'another-password' });
  useDial(refused.dial);
  const a = await cardOrder(mailEnv);
  assert.deepEqual(shape(a), baseline);
  assert.equal(refused.sent.length, 0);
  assert.deepEqual({ state: mailsOf(a.b.key)[0].state, tries: mailsOf(a.b.key)[0].tries }, { state: 'waiting', tries: 0 }, 'the shop\'s own sign-in failure: tried again later, not counted');
  assert.match(mailsOf(a.b.key)[0].error, /535|auth/i);
  // the mail server cannot be reached at all
  useDial(async () => { throw new Error('connect ECONNREFUSED'); });
  const c = await cardOrder(mailEnv);
  assert.deepEqual(shape(c), baseline);
  assert.equal(mailsOf(c.b.key)[0].state, 'waiting');
  // the e-mails' table cannot be used: the order is made all the same, and its e-mail is made later by the 30-minute run
  const broken = (q: string) => /order_mail/.test(q);
  const sick = { ...DB, prepare: (q: string) => { if (broken(q)) throw new Error('D1 down for the test'); return DB.prepare(q); }, exec: async (q: string) => { if (broken(q)) throw new Error('D1 down for the test'); return DB.exec(q); } };
  const f = fakeSmtp();
  useDial(f.dial);
  const d = await cardOrder({ ...mailEnv, DB: sick });
  assert.deepEqual(shape(d), baseline);
  assert.equal(mailsOf(d.b.key).length, 0);
  await drain();
  assert.equal(to(f, d.b.email as string).length, 1, 'made and sent by the 30-minute run, once');
  // Zoho is slow to answer: Stripe's notice is answered at once, the e-mail ends after it
  const slow = lostAnswer('hold');
  useDial(slow.dial);
  const b = basket(), r = await call('/api/checkout', { method: 'POST', body: b, env: mailEnv, headers: { 'cf-connecting-ip': '192.0.2.77' } });
  assert.equal(r.status, 200);
  const pi = `pi_live_slow${seq}`;
  charges.set(pi, { id: 'ch_slow', object: 'charge', payment_method_details: { type: 'card' } });
  const answered = await notice(Object.assign(lastSession(), { payment_status: 'paid', status: 'complete', payment_intent: pi }), mailEnv);
  assert.equal(answered.status, 200);
  await until(() => slow.held() === 1);
  assert.equal(mailsOf(b.key)[0].state, 'sending', 'the notice was answered while the e-mail still waits for Zoho');
  slow.release();
  await settle();
  assert.equal(mailsOf(b.key)[0].state, 'sent');
  // the payment's answer never carries anything about the e-mail
  for (const g of a.got) assert.doesNotMatch(JSON.stringify(g.json), /mail|smtp|zoho/i);
});

test('Send and Resend: the owner only; nothing without the password; a double press sends one', async () => {
  const f = fakeSmtp();
  useDial(f.dial);
  const o = await cardOrder(env);
  const send = (e: Record<string, unknown>, auth?: string, body: unknown = { order: o.b.key, kind: 'confirmation' }) => call('/api/admin/mails/send', { method: 'POST', auth, body, env: e });
  assert.equal((await send(mailEnv)).status, 401, 'no sign-in');
  assert.equal((await send(mailEnv, 'wrong-key-0123456789abcdef')).status, 401, 'a wrong key');
  assert.equal((await call('/api/admin/mails', { env: mailEnv })).status, 401);
  assert.equal((await call(`/api/admin/mails/om_${mailsOf(o.b.key)[0].id}`, { env: mailEnv })).status, 401);
  // a shopper's own browser on the shop (no owner cookie) is refused too
  assert.equal((await call('/api/admin/mails', { env: mailEnv, headers: { origin: BASE, cookie: 'at_owner=nope' } })).status, 401);
  assert.equal((await send(mailEnv, KEY, { order: 'not-an-order', kind: 'confirmation' })).status, 400);
  assert.equal((await send(mailEnv, KEY, { order: o.b.key, kind: 'spam' })).status, 400);
  const none = await send(env, KEY);
  assert.equal(none.status, 409);
  assert.equal(none.json.error, 'mailer');
  assert.equal(f.connections(), 0);
  // the owner's Send, pressed twice at once: one e-mail
  const both = await Promise.all([send(mailEnv, KEY), send(mailEnv, KEY)]);
  assert.deepEqual(both.map(x => x.status).sort(), [200, 409]);
  assert.equal(to(f, o.b.email as string).length, 1);
  // Resend at once: refused (a minute between two); later: one more copy, its own line in the list
  assert.equal((await send(mailEnv, KEY)).status, 429);
  DB.raw.prepare('UPDATE order_mails SET updated_at = ? WHERE order_id = ?').run(new Date(Date.now() - 120e3).toISOString(), o.b.key);
  const again = await send(mailEnv, KEY);
  assert.equal(again.status, 200);
  assert.equal(to(f, o.b.email as string).length, 2);
  const rows = mailsOf(o.b.key);
  assert.deepEqual(rows.map(r => [r.auto, r.sent_by, r.state]), [[1, 'owner', 'sent'], [0, 'owner', 'sent']]);
  assert.equal((await call('/api/admin/payments', { auth: KEY })).json.payments.find((p: { id: string }) => p.id === o.b.key).mail.copies, 2);
  await drain();
  assert.equal(to(f, o.b.email as string).length, 2, 'a copy never goes again by itself');
});

test('an order request: acknowledged in the site\'s words, then its invoice once the owner records the payment; called off, its address goes', async () => {
  const f = fakeSmtp();
  useDial(f.dial);
  const b = basket({ lang: 'es' }), r = await request(b, mailEnv);
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.request, true);
  await settle();
  const [ack] = to(f, b.email as string), es = DICTS.es;
  assert.ok(ack, 'the acknowledgement');
  assert.equal(ack.subject, `Avenue Tissu · Solicitud de pedido ${r.json.number} recibida`);
  assert.match(ack.headers['content-type'], /^multipart\/alternative/, 'no attachment: no invoice before the payment');
  assert.ok(ack.text.includes(fill(es['done.title'], { n: r.json.number })) && ack.text.includes(es['done.text']), 'what happens next, as the order page says it');
  const sp = JSON.parse(one('SELECT price FROM payments WHERE id = ?', b.key).price);
  assert.ok(ack.text.includes(`${OM.ORDER_WORDS.es.requestTotal}: ${money(sp.bill.totalMinor, 'EUR', LANGS.es.intl)}`));
  assert.doesNotMatch(ack.text, /Derecho de desistimiento|\bnull\b|undefined/, 'no confirmation of a contract yet');
  assert.equal(mailsOf(b.key)[0].kind, 'request');
  // the owner records the payment (a bank transfer), twice at once: one order, one invoice e-mail with its bill
  const both = await Promise.all([1, 2].map(() => call(`/api/admin/payments/${b.key}/paid`, { method: 'POST', auth: KEY, body: { means: 'transfer' }, env: mailEnv })));
  await settle();
  assert.deepEqual(both.map(x => x.json.result).sort(), ['already', 'paid']);
  const got = to(f, b.email as string);
  assert.equal(got.length, 2);
  const inv = got[1], number = one('SELECT number FROM shipments WHERE id = ?', b.key).number;
  assert.equal(inv.subject, `Avenue Tissu · Factura de tu pedido ${number}`);
  assert.ok(inv.text.includes(OM.ORDER_WORDS.es.means.transfer), 'paid by bank transfer, as the owner said');
  assert.deepEqual(inv.files.map(x => x.name), [`${number}-facture.pdf`, OM.termsFile(CGV_VERSION)]);
  assert.ok(same(inv.files[0].bytes, (await bytesOf(`/api/admin/shipments/${b.key}/bill.pdf`)).bytes));
  assert.deepEqual(mailsOf(b.key).map(x => [x.kind, x.state]), [['request', 'sent'], ['invoice', 'sent']]);
  await drain();
  assert.equal(to(f, b.email as string).length, 2, 'never again by itself');
  // a request called off: what the list keeps of it goes
  const c = basket();
  await request(c, mailEnv);
  await settle();
  assert.equal(to(f, c.email as string).length, 1);
  await call(`/api/admin/payments/${c.key}/cancel`, { method: 'POST', auth: KEY, env: mailEnv });
  await settle();
  const gone = mailsOf(c.key)[0];
  assert.deepEqual({ name: gone.name, email: gone.email, body: gone.body, state: gone.state }, { name: null, email: null, body: null, state: 'sent' });
  assert.ok(gone.erased_at);
});

test('the list « E-mails envoyés »: every kind and state, searchable by number, name or address; what was sent and its attachments', async () => {
  const f = fakeSmtp({ rcpt: a => (a.startsWith('nobody') ? '550 5.1.1 No such user' : '250 Ok') });
  useDial(f.dial);
  const sent = await cardOrder(mailEnv, { name: 'Ines Liste', nameFirst: 'Ines', nameLast: 'Liste' });
  const refused = await cardOrder(mailEnv, { email: 'nobody@example.test' });
  const waiting = await cardOrder(env);
  const notSent = await cardOrder(env);
  DB.raw.prepare('UPDATE order_mails SET due_from = ? WHERE order_id = ?').run(new Date(Date.now() - 20 * 864e5).toISOString(), notSent.b.key);
  await OM.processOrderMails(env as never, new Date());
  const ask = basket();
  await request(ask, env);
  await settle();
  // the shipping e-mail and the review invite of the first order, as their own modules keep them
  await noticeSchema(DB as never);
  await inviteSchema(DB as never);
  const now = new Date().toISOString();
  DB.raw.prepare(`INSERT INTO ship_notices (id, number, state, created_at, updated_at, sent_at, tracking) VALUES (?, ?, 'sent', ?, ?, ?, ?)`).run(sent.b.key, sent.number, now, now, now, '6A12345678901');
  DB.raw.prepare(`INSERT INTO review_order_invites (id, order_id, number, products, lang, email, mask, token_hash, optout_hash, state, created_at, expires_at, updated_at) VALUES (?, ?, ?, '[]', 'fr', NULL, 'i***@example.test', ?, ?, 'waiting', ?, ?, ?)`)
    .run(crypto.randomUUID(), sent.b.key, sent.number, crypto.randomUUID(), crypto.randomUUID(), now, new Date(Date.now() + 30 * 864e5).toISOString(), now);
  const list = async (q: string) => (await call('/api/admin/mails', { method: 'POST', body: { q }, auth: KEY, env: mailEnv })).json;
  const byNumber = await list(sent.number);
  assert.equal(byNumber.mailer, true);
  assert.deepEqual(byNumber.mails.map((m: { kind: string; state: string }) => [m.kind, m.state]).sort(), [['confirmation', 'sent'], ['review', 'waiting'], ['shipped', 'sent']]);
  const conf = byNumber.mails.find((m: { kind: string }) => m.kind === 'confirmation');
  assert.equal(conf.to, sent.b.email);
  assert.equal(conf.name, 'Ines Liste');
  assert.equal(conf.subject, `Avenue Tissu · Confirmation de votre commande ${sent.number}`);
  assert.deepEqual(conf.files.map((x: { name: string }) => x.name), [`${sent.number}-facture.pdf`, OM.termsFile(CGV_VERSION)]);
  assert.ok(conf.files.every((x: { bytes: number }) => x.bytes > 1000));
  assert.ok(conf.sent_at);
  assert.equal(byNumber.mails.find((m: { kind: string }) => m.kind === 'review').to, 'i***@example.test', 'the invite\'s address only masked');
  // by name, by address (an underscore or % in the search is only that character)
  assert.ok((await list('ines liste')).mails.some((m: { id: string }) => m.id === conf.id));
  assert.ok((await list(sent.b.email as string)).mails.some((m: { id: string }) => m.id === conf.id));
  assert.equal((await list('%')).mails.length, 0);
  // a search never in the address: the GET list ignores ?q= (it shows the latest e-mails, not a search)
  assert.ok((await call(`/api/admin/mails?q=${encodeURIComponent('ines liste')}`, { auth: KEY })).json.mails.length > 1);
  // every state with its reason
  const state = async (o: { b: { key: string } }) => (await call(`/api/admin/mails?order=${o.b.key}`, { auth: KEY })).json.mails.find((m: { kind: string }) => m.kind !== 'shipped' && m.kind !== 'review');
  const r1 = await state(refused), r2 = await state(waiting), r3 = await state(notSent), r4 = await state({ b: ask });
  assert.deepEqual([r1.state, r2.state, r3.state, r4.state, r4.kind], ['failed', 'waiting', 'not-sent', 'waiting', 'request']);
  assert.match(r1.reason, /550/);
  assert.equal(r2.mailer, false, 'waiting for the mail password');
  assert.match(r3.reason, /more than 14 days/);
  // one e-mail: what was sent, word for word, and its attachments as sent
  const view = (await call(`/api/admin/mails/${conf.id}`, { auth: KEY })).json.mail;
  assert.ok(view.body.includes(sent.number) && view.body.includes('6. Droit de rétractation'));
  assert.equal((await bytesOf(`/api/admin/mails/${conf.id}/files/0`)).headers.get('x-same-as-sent'), 'yes');
  const ship = (await call(`/api/admin/mails/${byNumber.mails.find((m: { kind: string }) => m.kind === 'shipped').id}`, { auth: KEY })).json.mail;
  assert.ok(ship.body.includes('6A12345678901'));
  assert.equal((await call(`/api/admin/mails/${byNumber.mails.find((m: { kind: string }) => m.kind === 'review').id}`, { auth: KEY })).json.mail.body, null, 'never the review links');
  // the Payments page: each order's e-mail line
  const pays = (await call('/api/admin/payments', { auth: KEY })).json.payments;
  const line = (o: { b: { key: string } }) => pays.find((p: { id: string }) => p.id === o.b.key).mail;
  assert.deepEqual([line(sent).state, line(refused).state, line(waiting).state, line(notSent).state, line({ b: ask }).kind], ['sent', 'failed', 'waiting', 'not-sent', 'request']);
  assert.ok(!JSON.stringify(pays).includes('5 rue du Tissu'), 'never the street on the Payments page');
  assert.equal(stripeCalls > 0, true);
});
