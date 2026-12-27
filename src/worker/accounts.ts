// Accounts on the server, the same figures on every device (Project Omega, package A, steps A5 and A6):
// - invoices: one per order, numbered AT-YYYY-NNNN with no gap (one atomic statement gives the number), kept as
//   issued and reprinted from what was kept, never renumbered. Stripe test orders (a Stripe test key, no money) get
//   their own series (DEMO-YYYY-NNNN) so they never take a real number and never reach the ledgers. A real (AT-) invoice
//   is refused while the seller's legal identity is incomplete (config/brand.ts) or without the payment method.
// - the owner's account (core/ledger.ts; one owner since 19 December 2026) and the sales and VAT ledger (core/vat.ts).
//   Entries are never edited or deleted: a correction is a reversal. A closed month refuses entries. Rows and settings
//   kept from the two-partner ledger are read as the owner's and never rewritten (no migration).
// Owner only. Nothing here is public, and no public endpoint reads these tables.
import { json, type D1, type Env } from './chat.ts';
import { ownerAuthorized } from './owner.ts';
import { BRAND } from '../config/brand.ts';
import { market, isExport } from '../config/markets.ts';
import type { BillLine } from '../core/documents.ts';
import { sellerIdentity } from './seller-identity.ts';
import { PAYMENTS, buildInvoice, invoicePdf, parseInvoice, type InvoiceDoc, type InvoiceLang, type Payment } from '../core/invoice-doc.ts';
import { DEFAULT_LEDGER_SETTINGS, checkEntry, checkReversal, cleanLedgerSettings, costOfLines, monthly, productLinesOf, profitByProduct, payerOf, summarise, type Entry, type LedgerSettings } from '../core/ledger.ts';
import { monthlyVat, type VatLine } from '../core/vat.ts';
import { readItem } from '../core/item-number.ts';

const rows = async <T>(db: D1, q: string, ...v: unknown[]) => (await db.prepare(q).bind(...v).all()).results as T[];
const run = (db: D1, q: string, ...v: unknown[]) => db.prepare(q).bind(...v).run();
const now = () => new Date().toISOString();
const ready = new WeakSet<object>(); // finished setups only, never a pending promise (see once() in chat.ts)
export async function accountsSchema(db: D1) {
  if (ready.has(db)) return;
  {
    await (async () => {
      await db.exec('CREATE TABLE IF NOT EXISTS invoices (number TEXT PRIMARY KEY, series TEXT NOT NULL, year INTEGER NOT NULL, seq INTEGER NOT NULL, order_id TEXT NOT NULL UNIQUE, order_number TEXT NOT NULL, day TEXT NOT NULL, issued_at TEXT NOT NULL, doc TEXT NOT NULL, ht_minor INTEGER NOT NULL, vat_minor INTEGER NOT NULL, ttc_minor INTEGER NOT NULL, vat_bp INTEGER NOT NULL, UNIQUE (series, year, seq))');
      await db.exec('CREATE TABLE IF NOT EXISTS ledger_entries (id TEXT PRIMARY KEY, at TEXT NOT NULL, day TEXT NOT NULL, kind TEXT NOT NULL, amount_minor INTEGER NOT NULL, partner TEXT, category TEXT, cost_minor INTEGER, ref TEXT, note TEXT, by TEXT)');
      await db.exec("CREATE UNIQUE INDEX IF NOT EXISTS ledger_one_reversal ON ledger_entries (ref) WHERE kind = 'reversal'");
      await db.exec('CREATE INDEX IF NOT EXISTS ledger_day ON ledger_entries (day)');
      await db.exec('CREATE TABLE IF NOT EXISTS accounts_conf (key TEXT PRIMARY KEY, value TEXT NOT NULL, updated_at TEXT NOT NULL)');
    })();
    ready.add(db);
  }
}
async function settings(db: D1): Promise<LedgerSettings> {
  const [r] = await rows<{ value: string }>(db, "SELECT value FROM accounts_conf WHERE key = 'settings'");
  try { return r ? cleanLedgerSettings(JSON.parse(r.value)) : DEFAULT_LEDGER_SETTINGS; } catch { return DEFAULT_LEDGER_SETTINGS; }
}
const saveSettings = (db: D1, s: LedgerSettings) => run(db, "INSERT INTO accounts_conf (key, value, updated_at) VALUES ('settings', ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at", JSON.stringify(s), now());
type ERow = { id: string; at: string; day: string; kind: string; amount_minor: number; partner: string | null; category: string | null; cost_minor: number | null; ref: string | null; note: string | null; by: string | null };
// the column `partner` holds who paid: 'owner' or 'shop', or 'a' / 'b' in rows of the two-partner ledger, read as the owner
const entryOf = (r: ERow): Entry => { const payer = payerOf(r.partner); return { id: r.id, day: r.day, kind: r.kind as Entry['kind'], amountMinor: r.amount_minor, at: r.at,
  ...(payer ? { payer } : {}), ...(r.category ? { category: r.category as Entry['category'] } : {}),
  ...(r.cost_minor !== null ? { cogsMinor: r.cost_minor } : {}), ...(r.ref ? { ref: r.ref } : {}), ...(r.note ? { note: r.note } : {}), ...(r.by ? { by: r.by } : {}) }; };
const entries = async (db: D1) => (await rows<ERow>(db, 'SELECT * FROM ledger_entries ORDER BY day, at, id')).map(entryOf);
const addEntry = (db: D1, e: Omit<Entry, 'id'> & { id?: string }, by: string) => run(db, 'INSERT OR IGNORE INTO ledger_entries (id, at, day, kind, amount_minor, partner, category, cost_minor, ref, note, by) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
  e.id || crypto.randomUUID(), now(), e.day, e.kind, e.amountMinor, e.payer || null, e.category || null, e.cogsMinor ?? null, e.ref || null, e.note || null, by);

type IRow = { number: string; series: string; year: number; seq: number; order_id: string; order_number: string; day: string; issued_at: string; doc: string; ht_minor: number; vat_minor: number; ttc_minor: number; vat_bp: number };
const docOf = (r: IRow): InvoiceDoc | null => { try { return parseInvoice({ ...JSON.parse(r.doc), number: r.number }); } catch { return null; } };
type Ship = { id: string; number: string; created_at: string; service: string; country: string; postcode: string | null; city: string | null; name: string | null; line1: string | null; line2: string | null; bill: string; demo: number; ship_minor: number; free: number; handed_at: string | null };

/** The purchase cost of the metres on a bill: each line's item number leads to its design's private purchase price. */
async function costOf(db: D1, lines: BillLine[]): Promise<{ costMinor: number; known: boolean }> {
  const refs = new Map<string, number | null>();
  let known = true;
  const priced: { unit: 'm' | 'piece'; qty: number; costMinor?: number | null }[] = [];
  for (const l of lines) {
    const sku = (l.detail || '').split(' · ').map(s => s.trim()).find(s => readItem(s)), item = readItem(sku);
    const ref = item && sku ? sku.replace(/-\d{2,}$/, '') : '';
    if (ref && !refs.has(ref)) {
      const [d] = await rows<{ draft: string }>(db, 'SELECT draft FROM apparel_designs WHERE reference = ?', ref).catch(() => []);
      let cost: number | null = null;
      try { const c = d ? (JSON.parse(d.draft) as { costMinor?: number | null }).costMinor : null; cost = typeof c === 'number' && c > 0 ? c : null; } catch { cost = null; }
      refs.set(ref, cost);
    }
    const cost = ref ? refs.get(ref) ?? null : null;
    if (cost === null) known = false;
    priced.push({ unit: l.unit, qty: l.qty, costMinor: cost });
  }
  return { costMinor: costOfLines(priced), known };
}

/** SQL for a parcel's noted delivery cost: its postage expenses still standing (not cancelled), by order number. */
export const postageCostSql = (number: string) => `(SELECT SUM(e.amount_minor) FROM ledger_entries e WHERE e.kind = 'expense' AND e.category = 'postage' AND e.ref = ${number} AND NOT EXISTS (SELECT 1 FROM ledger_entries r WHERE r.kind = 'reversal' AND r.ref = e.id))`;
/** The delivery cost paid for a parcel at hand-over (owner, 23 Dec 2026): one delivery expense of the shop, named by its
 * order number. Noted once: a second amount is refused until the owner cancels the first in the accounts. */
export async function notePostage(db: D1, s: { id: string; number: string }, costMinor: number, by: string): Promise<{ ok: true; costMinor: number } | { ok: false; status: number; error: string }> {
  await accountsSchema(db);
  const standing = async () => (await rows<{ c: number | null }>(db, `SELECT ${postageCostSql('?')} AS c`, s.number))[0]?.c ?? null;
  if (await standing() !== null) return { ok: false, status: 409, error: 'already noted: the owner cancels it in the accounts to change it' };
  const day = now().slice(0, 10), cfg = await settings(db);
  if (cfg.closedThrough && day.slice(0, 7) <= cfg.closedThrough) return { ok: false, status: 409, error: 'this month is closed' };
  // one statement: the expense goes in only while none stands (two phones at once note it once)
  await run(db, `INSERT OR IGNORE INTO ledger_entries (id, at, day, kind, amount_minor, partner, category, cost_minor, ref, note, by)
    SELECT 'postage-' || ? || '-' || (SELECT COUNT(*) FROM ledger_entries WHERE category = 'postage' AND ref = ?), ?, ?, 'expense', ?, 'shop', 'postage', NULL, ?, ?, ?
    WHERE ${postageCostSql('?')} IS NULL`, s.id, s.number, now(), day, costMinor, s.number, `Livraison ${s.number}`, by, s.number);
  const noted = await standing();
  return noted === null ? { ok: false, status: 500, error: 'the cost could not be written' } : { ok: true, costMinor: noted };
}

/** Issues the invoice of an order (its parcel row), or returns the one already issued: one order, one number, for ever. */
export async function issueInvoice(db: D1, orderId: string, payment: Payment, by: string): Promise<{ ok: true; invoice: IRow; created: boolean } | { ok: false; status: number; error: string }> {
  await accountsSchema(db);
  const existing = async () => (await rows<IRow>(db, 'SELECT * FROM invoices WHERE order_id = ?', orderId))[0];
  const had = await existing();
  if (had) return { ok: true, invoice: had, created: false };
  const [s] = await rows<Ship>(db, 'SELECT id, number, created_at, service, country, postcode, city, name, line1, line2, bill, demo, ship_minor, free, handed_at FROM shipments WHERE id = ?', orderId).catch(() => [] as Ship[]);
  if (!s) return { ok: false, status: 404, error: 'no such order' };
  let bill: { lines?: BillLine[]; shippingMinor?: number };
  try { bill = JSON.parse(s.bill); } catch { return { ok: false, status: 409, error: 'this order has no bill lines' }; }
  if (!Array.isArray(bill.lines) || !bill.lines.length) return { ok: false, status: 409, error: 'this order has no bill lines' };
  if (!s.name) return { ok: false, status: 409, error: 'the address of this order was erased: an invoice needs the customer’s name' };
  // owner, 20 Dec 2026: no invented identity row; 27 Dec 2026: the legal seller from the secret SELLER_IDENTITY when it is set (kept with the number)
  if (!s.demo && !payment) return { ok: false, status: 409, error: 'payment-method-missing' };
  const cfg = await settings(db), day = now().slice(0, 10), year = Number(day.slice(0, 4)), series = s.demo ? 'DEMO' : 'AT';
  const doc = buildInvoice({ orderNumber: s.number, lines: bill.lines, shippingMinor: Number(bill.shippingMinor ?? s.ship_minor) || 0, service: s.service, free: !!s.free, demo: !!s.demo,
    buyer: { name: s.name, line1: s.line1 || '', line2: s.line2 || '', postcode: s.postcode || '', city: s.city || '', countryName: market(s.country)?.name.fr || s.country } },
    '', day, { vatBp: cfg.vatBp, payment, exportSale: isExport(s.country), ...(s.handed_at ? { deliveryDate: s.handed_at.slice(0, 10) } : {}), seller: sellerIdentity() });
  // (the year is bound as text for the number: a bound number is a REAL, and 2026.0 must never be printed)
  // one statement reads the last number of the year and writes the next: no gap, no twin, whatever arrives together
  await run(db, `INSERT INTO invoices (number, series, year, seq, order_id, order_number, day, issued_at, doc, ht_minor, vat_minor, ttc_minor, vat_bp)
    SELECT ? || '-' || ? || '-' || printf('%04d', COALESCE(MAX(seq), 0) + 1), ?, ?, COALESCE(MAX(seq), 0) + 1, ?, ?, ?, ?, ?, ?, ?, ?, ? FROM invoices WHERE series = ? AND year = ?
    ON CONFLICT(order_id) DO NOTHING`, series, String(year), series, year, orderId, s.number, day, now(), JSON.stringify(doc), doc.htMinor, doc.vatMinor, doc.ttcMinor, doc.vatBp, series, year);
  const invoice = await existing();
  if (!invoice) return { ok: false, status: 500, error: 'the invoice could not be written' };
  if (series === 'AT') {
    // the sale enters the owner's account once (its id is the invoice number), with the cost of the metres sold
    const cost = await costOf(db, bill.lines);
    await addEntry(db, { id: 'sale-' + invoice.number, day: invoice.day, kind: 'sale', amountMinor: invoice.ht_minor, cogsMinor: cost.costMinor, ref: invoice.number, ...(cost.known ? {} : { note: 'purchase price missing for at least one fabric: cost incomplete' }) }, by);
  }
  return { ok: true, invoice, created: true };
}

const listInvoice = (r: IRow) => { const d = docOf(r); return { number: r.number, series: r.series, day: r.day, orderId: r.order_id, orderNumber: r.order_number, htMinor: r.ht_minor, vatMinor: r.vat_minor, ttcMinor: r.ttc_minor, vatBp: r.vat_bp, buyer: d?.buyer.name || '', payment: d?.payment || '' }; };
async function body(req: Request) { const raw = await req.text(); if (raw.length > 8000) throw new Error('too large'); const v = JSON.parse(raw || '{}'); return (v && typeof v === 'object' ? v : {}) as Record<string, unknown>; }

/** /api/admin/accounts*, /api/admin/invoices* (the owner only). */
export async function accounts(req: Request, env: Env, url: URL): Promise<Response> {
  const db = env.DB, path = url.pathname, m = req.method;
  if (!db) return json({ error: 'no database' }, 503);
  if (!(await ownerAuthorized(req, env))) return json({ error: 'unauthorized' }, 401);
  await accountsSchema(db);
  const today = now().slice(0, 10), by = 'owner';
  try {
    if (path === '/api/admin/accounts' && m === 'GET') {
      const [cfg, list, inv] = await Promise.all([settings(db), entries(db), rows<IRow>(db, 'SELECT * FROM invoices ORDER BY issued_at DESC, number DESC LIMIT 2000')]);
      const real = inv.filter(i => i.series === 'AT');
      const vatLines: VatLine[] = real.map(i => ({ number: i.number, day: i.day, htMinor: i.ht_minor, vatMinor: i.vat_minor, ttcMinor: i.ttc_minor, vatBp: i.vat_bp }));
      const invoiced = new Set(inv.map(i => i.order_id));
      const orders = (await rows<{ id: string; number: string; created_at: string; name: string | null; demo: number; bill: string }>(db, 'SELECT id, number, created_at, name, demo, bill FROM shipments ORDER BY created_at DESC LIMIT 200').catch(() => []))
        .filter(o => !invoiced.has(o.id)).map(o => { let total = 0; try { total = Number((JSON.parse(o.bill) as { totalMinor?: number }).totalMinor) || 0; } catch { total = 0; } return { id: o.id, number: o.number, day: o.created_at.slice(0, 10), name: o.name || '', demo: !!o.demo, totalMinor: total }; });
      // profit per product: the lines of every real invoice, each fabric at its purchase price entered in the back office
      const costs = new Map<string, number | null>();
      for (const d of await rows<{ reference: string; draft: string }>(db, 'SELECT reference, draft FROM apparel_designs').catch(() => [])) {
        try { const c = (JSON.parse(d.draft) as { costMinor?: number | null }).costMinor; costs.set(d.reference, typeof c === 'number' && c > 0 ? c : null); } catch { costs.set(d.reference, null); }
      }
      const products = profitByProduct(real.flatMap(i => productLinesOf(docOf(i)?.lines || [], ref => costs.get(ref) ?? null)));
      return json({ settings: cfg, entries: list, summary: summarise(list), monthly: monthly(list), vat: monthlyVat(vatLines), invoices: inv.map(listInvoice), orders, products, today, brand: BRAND.name });
    }
    if (path === '/api/admin/accounts/settings' && m === 'POST') {
      // the one setting saved here: the VAT rate of new invoices (the closed month moves only by its own action)
      const b = await body(req), cur = await settings(db), vatBp = typeof b.vatBp === 'number' ? Math.round(b.vatBp) : NaN;
      if (!(vatBp >= 0 && vatBp <= 3000)) return json({ error: 'the VAT rate must be between 0 and 30 %' }, 400);
      const next: LedgerSettings = { ...cur, vatBp };
      await saveSettings(db, next);
      return json({ ok: true, settings: next });
    }
    if (path === '/api/admin/accounts/close' && m === 'POST') {
      const month = String((await body(req)).month || ''), cur = await settings(db);
      if (!/^\d{4}-\d{2}$/.test(month) || month >= today.slice(0, 7)) return json({ error: 'only a finished month can be closed' }, 400);
      if (cur.closedThrough && month <= cur.closedThrough) return json({ error: `already closed through ${cur.closedThrough}` }, 409);
      const next = { ...cur, closedThrough: month };
      await saveSettings(db, next);
      return json({ ok: true, settings: next });
    }
    if (path === '/api/admin/accounts/entries' && m === 'POST') {
      const checked = checkEntry(await body(req), await settings(db), today);
      if (!checked.ok) return json({ error: checked.error }, 400);
      const id = crypto.randomUUID();
      await addEntry(db, { ...checked.entry, id }, by);
      return json({ ok: true, id }, 201);
    }
    const rev = /^\/api\/admin\/accounts\/entries\/([\w-]{6,60})\/reverse$/.exec(path);
    if (rev && m === 'POST') {
      const list = await entries(db), checked = checkReversal(list, rev[1], await settings(db), today);
      if (!checked.ok) return json({ error: checked.error }, checked.error === 'no such entry' ? 404 : 409);
      if (checked.target.kind === 'sale') return json({ error: 'a sale comes from an invoice: an invoice is corrected by a credit note, not by a reversal' }, 409);
      const note = String((await body(req)).note || '').replace(/[<>]/g, ' ').trim().slice(0, 200);
      try { await run(db, 'INSERT INTO ledger_entries (id, at, day, kind, amount_minor, partner, category, cost_minor, ref, note, by) VALUES (?, ?, ?, ?, ?, NULL, NULL, NULL, ?, ?, ?)', crypto.randomUUID(), now(), today, 'reversal', checked.target.amountMinor, checked.target.id, note || null, by); }
      catch { return json({ error: 'this entry is already reversed' }, 409); }
      return json({ ok: true });
    }
    if (path === '/api/admin/invoices' && m === 'POST') {
      const b = await body(req), order = String(b.order || ''), payment = (PAYMENTS as readonly string[]).includes(String(b.payment ?? '')) ? String(b.payment ?? '') as Payment : '';
      if (!/^[\w-]{10,60}$/.test(order)) return json({ error: 'invalid order' }, 400);
      const r = await issueInvoice(db, order, payment, by);
      return r.ok ? json({ ok: true, created: r.created, invoice: listInvoice(r.invoice) }, r.created ? 201 : 200) : json({ error: r.error }, r.status);
    }
    const one = /^\/api\/admin\/invoices\/((?:AT|DEMO)-\d{4}-\d{4,})(\.pdf)?$/.exec(path);
    if (one && m === 'GET') {
      const [r] = await rows<IRow>(db, 'SELECT * FROM invoices WHERE number = ?', one[1]), d = r && docOf(r);
      if (!r || !d) return json({ error: 'not found' }, 404);
      if (!one[2]) return json({ invoice: d });
      const lang: InvoiceLang = url.searchParams.get('lang') === 'en' ? 'en' : 'fr', pdf = invoicePdf(d, lang), bytes = new Uint8Array(pdf.length);
      for (let i = 0; i < pdf.length; i++) bytes[i] = pdf.charCodeAt(i);
      return new Response(bytes, { headers: { 'content-type': 'application/pdf', 'content-disposition': `inline; filename="${lang === 'en' ? 'invoice' : 'facture'}-${r.number}.pdf"`, 'cache-control': 'private, no-store', 'x-content-type-options': 'nosniff' } });
    }
    return json({ error: 'not found' }, 404);
  } catch (e) {
    return json({ error: e instanceof SyntaxError ? 'invalid JSON' : (e as Error).message === 'too large' ? 'too large' : 'accounts error' }, e instanceof SyntaxError ? 400 : (e as Error).message === 'too large' ? 413 : 500);
  }
}
