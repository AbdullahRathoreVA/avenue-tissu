// Money, marketing, analytics, search and automation screens of the back office.
import type { DB, Lang } from '../core/types.ts';
import * as B from '../core/books.ts';
import { rollsOf, totalFree, stockValue } from '../core/inventory.ts';
import { sumDays, revenueByChannel, audience, campaignLocales, SEGMENTS } from '../core/insights.ts';
import { unitEconomics, scenario, ASSUMPTIONS, LEARNING_EVENTS_PER_WEEK } from '../core/roas.ts';
import { LANGS, LANG_LIST, PLANNED } from '../core/i18n.ts';
import { esc, eur, num, metres, qty, today, thisMonth, pill, table, kpi, field, select, area, csv, download, nameOf, idem, formData, bars, spark, exportBtns } from './admin-ui.ts';
import { act, say, seesCost, type Page, type Role } from './admin.ts';
import { alang } from './admin-i18n.ts';
import { citiesPanel, interestedPanel, bindCities, bindInterested } from './admin-visitors.ts';
const L = (en: string, fr: string) => (alang() === 'fr' ? fr : en);
const CHANNEL: Record<string, string> = { direct: 'Direct', organic: 'Search engines', paid: 'Paid ads', social: 'Social media', email: 'E-mail', referral: 'Other websites', ai: 'AI assistants' };

const monthParam = () => new URLSearchParams(location.hash.split('?')[1]).get('m') || thisMonth();
const months = (db: DB) => [...new Set(db.journal.map(e => e.date.slice(0, 7)))].sort().reverse();
const monthPicker = (db: DB, m: string, base: string) => `<label class="inline">Month <select data-route-prefix="${base}">${months(db).map(x => `<option${x === m ? ' selected' : ''}>${x}</option>`).join('')}</select></label>`;
const statusOf = (due: number) => due > 0 ? pill('OUTSTANDING', 'warn') : due < 0 ? pill('ADVANCE WITH SUPPLIER', 'info') : pill('BALANCE CLEARED · FULLY SETTLED', 'ok');

// ---------- suppliers ----------
function suppliers(db: DB): Page {
  const m = monthParam(), from = `${m}-01`, to = `${m}-31`;
  const rows = db.suppliers.map(s => { const st = B.supplierStatement(db, s.id, from, to), due = B.owed(db, s.id), last = db.payments.filter(p => p.supplierId === s.id && !p.reversed).sort((a, b) => b.date.localeCompare(a.date))[0];
    return [`<a href="#/supplier/${s.id}">${esc(s.name)}</a><br><small>${esc(s.terms)}</small>`, eur(st.opening), eur(st.purchases), eur(st.credits), eur(st.payments), `<strong>${eur(st.closing)}</strong>`, statusOf(due), last ? last.date : '—']; });
  const owed = db.suppliers.reduce((s, x) => s + Math.max(0, B.owed(db, x.id)), 0);
  return { title: 'Suppliers', html: `<section class="kpis">${kpi('Owed to suppliers today', eur(owed))}${kpi('Suppliers', String(db.suppliers.length))}${kpi('Cleared', String(db.suppliers.filter(s => B.owed(db, s.id) === 0).length))}</section>
<p>${monthPicker(db, m, '#/suppliers')} <span class="muted">Closing = opening + purchases − credits − payments. Payments are never counted as costs: the fabric was already recorded when the invoice arrived.</span></p>
${table([{ h: 'Supplier' }, { h: 'Opening', r: true }, { h: 'Purchases', r: true }, { h: 'Credits', r: true }, { h: 'Payments', r: true }, { h: 'Closing', r: true }, { h: 'Status' }, { h: 'Last payment' }], rows)}
<form class="panel form" data-sup><h2>Add a supplier</h2><div class="cols">${field('name', 'Name', '', 'text', 'required')}${field('contact', 'Contact person')}${field('email', 'E-mail', '', 'email')}${field('phone', 'Phone', '', 'tel')}${field('terms', 'Payment terms', '30 days')}${field('address', 'Address')}</div>${area('notes', 'Internal notes')}<p><button class="btn">Add supplier</button></p></form>`,
    bind: r => r.querySelector<HTMLFormElement>('[data-sup]')!.addEventListener('submit', e => { e.preventDefault(); const f = formData(e.target as HTMLFormElement); act(d => { const id = B.nextId(d, 'SUP'); d.suppliers.push({ id, name: f.get('name'), contact: f.get('contact'), email: f.get('email'), phone: f.get('phone'), address: f.get('address'), currency: 'EUR', terms: f.get('terms'), notes: f.get('notes') }); B.audit(d, 'admin', 'supplier.created', id); }, 'Supplier added.'); }) };
}
function supplierDetail(db: DB, role: Role, id: string): Page {
  const s = db.suppliers.find(x => x.id === id);
  if (!s) return { title: 'Supplier not found', html: '' };
  const m = new URLSearchParams(location.hash.split('?')[1]).get('m') || '';
  const st = m ? B.supplierStatement(db, s.id, `${m}-01`, `${m}-31`) : B.supplierStatement(db, s.id), due = B.owed(db, s.id);
  const inv = db.purchases.filter(p => p.supplierId === s.id && p.status !== 'cancelled').sort((a, b) => b.date.localeCompare(a.date));
  const pays = db.payments.filter(p => p.supplierId === s.id).sort((a, b) => b.date.localeCompare(a.date));
  return { title: s.name, html: `<p class="big-status">${statusOf(due)} <strong>${eur(Math.abs(due))}</strong> ${due < 0 ? 'paid in advance' : due > 0 ? 'still to pay' : ''}</p>
<div class="grid2"><section class="panel"><h2>Statement ${m ? m : '(all time)'}</h2><p><label class="inline">Period <select data-route-prefix="#/supplier/${esc(s.id)}"><option value="">All time</option>${months(db).map(x => `<option${x === m ? ' selected' : ''}>${x}</option>`).join('')}</select></label></p>
<p>Opening ${eur(st.opening)} + purchases ${eur(st.purchases)} − credits ${eur(st.credits)} − payments ${eur(st.payments)} = <strong>closing ${eur(st.closing)}</strong></p>
${table([{ h: 'Date' }, { h: 'Type' }, { h: 'Details' }, { h: 'We owe more', r: true }, { h: 'We owe less', r: true }, { h: 'Balance', r: true }], st.lines.map(l => [l.date, esc(l.kind), esc(l.memo), l.credit ? eur(l.credit) : '', l.debit ? eur(l.debit) : '', eur(l.balance)]))}
<button class="btn ghost" data-csv>Export statement CSV</button></section>
<section class="panel"><h2>Pay</h2><form class="form" data-pay><input type="hidden" name="idem" value="${idem()}"><div class="cols">${field('amount', 'Amount (€)', '', 'text', 'inputmode="decimal" required')}${field('date', 'Date', today(), 'date', 'required')}${select('method', 'Method', [['virement', 'Bank transfer'], ['carte', 'Card'], ['especes', 'Cash'], ['cheque', 'Cheque']], 'virement')}${field('ref', 'Bank reference', '', 'text', 'required')}</div>${area('note', 'Note')}
<p class="actions"><button class="btn" name="mode" value="pay">Record payment</button>${due > 0 ? `<button class="btn ok" name="mode" value="settle" formnovalidate>Settle the full balance (${eur(due)})</button>` : ''}</p></form>
<h2>Supplier credit</h2><form class="form" data-credit><div class="cols">${field('amount', 'Credit note amount incl. VAT (€)', '', 'text', 'inputmode="decimal" required')}${field('date', 'Date', today(), 'date')}${field('reason', 'Reason', 'Damaged fabric returned', 'text', 'required')}${select('roll', 'Fabric returned (optional)', [['', 'No goods returned (rebate)'], ...db.rolls.filter(r => r.purchaseId && db.purchases.find(p => p.id === r.purchaseId)?.supplierId === s.id && r.remainingCm > 0).slice(0, 80).map(r => [r.id, `${r.id} · ${nameOf(db, r.productId, 'fr')} · ${qty('m', r.remainingCm)} left`] as [string, string])], '')}${field('cm', 'Length returned (cm)', '', 'number')}</div><p><button class="btn ghost">Record credit</button></p></form></section></div>
<section class="panel"><h2>Invoices</h2>${table([{ h: 'Date' }, { h: 'Invoice' }, { h: 'Gross', r: true }, { h: 'Paid', r: true }, { h: 'Due date' }, { h: 'State' }], inv.map(p => [p.date, `<a href="#/purchases?id=${p.id}">${esc(p.invoiceNo || p.id)}</a>`, eur(p.grossMinor), eur(p.paidMinor), p.dueDate, p.status === 'ordered' ? pill('ordered', 'muted') : p.paidMinor >= p.grossMinor ? pill('paid', 'ok') : p.paidMinor ? pill('partly paid', 'warn') : pill('unpaid', 'bad')]))}</section>
<section class="panel"><h2>Payments</h2>${table([{ h: 'Date' }, { h: 'Reference' }, { h: 'Amount', r: true }, { h: 'Method' }, { h: 'By' }, { h: '' }], pays.map(p => [p.date, esc(p.ref), eur(p.amountMinor), esc(p.method), esc(p.by), p.reversed ? pill('reversed', 'muted') : (role === 'staff' ? '' : `<button class="link" data-rev="${p.id}">Reverse…</button>`)]))}<p class="muted">Payments are never deleted. A mistake is corrected with a reversal that stays in the history.</p></section>`,
    bind: r => {
      r.querySelector<HTMLFormElement>('[data-pay]')!.addEventListener('submit', e => {
        e.preventDefault();
        const form = e.target as HTMLFormElement, f = formData(form), mode = (e.submitter as HTMLButtonElement)?.value;
        if (mode === 'settle') {
          const ref = f.get('ref') || prompt('Bank reference of the final payment:') || '';
          if (!ref || !confirm(`Record a payment of ${eur(due)} to ${s.name} and bring the balance to zero? The history stays.`)) return;
          return act(d => { const res = B.settleSupplier(d, s.id, { date: f.get('date'), method: f.get('method'), ref, idemKey: f.get('idem'), note: f.get('note') }, 'admin'); return `Paid ${eur(res.payment.amountMinor)}. Balance ${eur(res.before)} → ${eur(res.after)}: BALANCE CLEARED, FULLY SETTLED.`; });
        }
        act(d => { const res = B.recordPayment(d, { supplierId: s.id, date: f.get('date'), amountMinor: f.cents('amount'), method: f.get('method'), ref: f.get('ref'), idemKey: f.get('idem'), note: f.get('note') }, 'admin'); return `Payment recorded. Balance ${eur(res.before)} → ${eur(res.after)}.`; });
      });
      r.querySelector<HTMLFormElement>('[data-credit]')!.addEventListener('submit', e => { e.preventDefault(); const f = formData(e.target as HTMLFormElement); act(d => { B.recordCredit(d, { supplierId: s.id, date: f.get('date'), amountMinor: f.cents('amount'), reason: f.get('reason'), rollId: f.get('roll') || undefined, qty: f.num('cm') || undefined }, 'admin'); }, 'Credit recorded.'); });
      exportBtns(r.querySelector('[data-csv]'), () => ({ name: `statement-${s.id}${m ? `-${m}` : ''}.csv`, title: 'Supplier statement', rows: [['date', 'type', 'details', 'debit', 'credit', 'balance'], [m ? `${m}-01` : '', 'opening', '', '', '', (st.opening / 100).toFixed(2)], ...st.lines.map(l => [l.date, l.kind, l.memo, (l.debit / 100).toFixed(2), (l.credit / 100).toFixed(2), (l.balance / 100).toFixed(2)])], sum: true }));
      r.addEventListener('click', e => { const pid = (e.target as HTMLElement).dataset.rev; if (pid) { const why = prompt('Why is this payment being reversed?'); if (why) act(d => { B.reversePayment(d, pid, today(), why, 'admin'); }, 'Payment reversed; both entries stay in the history.'); } });
    } };
}

// ---------- purchases ----------
function purchases(db: DB, role: Role, arg: string): Page {
  if (arg === 'new') return newPurchase(db);
  const focus = new URLSearchParams(location.hash.split('?')[1]).get('id');
  const list = db.purchases.filter(p => !focus || p.id === focus).sort((a, b) => b.date.localeCompare(a.date));
  return { title: 'Purchases', html: `<p class="actions"><a class="btn" href="#/purchases/new">Record a purchase</a>${focus ? '<a href="#/purchases">All purchases</a>' : ''}</p>
${table([{ h: 'Date' }, { h: 'Supplier' }, { h: 'Invoice' }, { h: 'What' }, { h: 'Net', r: true }, { h: 'VAT', r: true }, { h: 'Gross', r: true }, { h: 'Paid', r: true }, { h: 'State' }, { h: '' }],
    list.slice(0, 120).map(p => [p.date, esc(db.suppliers.find(s => s.id === p.supplierId)?.name || p.supplierId), esc(p.invoiceNo || '—') + (p.attachment ? '' : ' ' + pill('invoice file missing', 'warn')),
      esc(p.lines.map(l => `${nameOf(db, l.productId, 'fr')} ${l.rolls.length} × (${l.rolls.map(x => db.products.find(q => q.id === l.productId)?.unit === 'm' ? num(x / 100) + ' m' : x).join(', ')})`).join(' · ')).slice(0, 220),
      eur(p.netMinor), eur(p.vatMinor), eur(p.grossMinor), eur(p.paidMinor), p.status === 'cancelled' ? pill('cancelled', 'muted') : p.status === 'ordered' ? pill('ordered', 'info') : p.paidMinor >= p.grossMinor ? pill('received · paid', 'ok') : p.paidMinor ? pill('received · partly paid', 'warn') : pill('received · unpaid', 'bad'),
      p.status === 'ordered' ? `<button class="link" data-recv="${p.id}">Receive</button> <button class="link" data-cancel="${p.id}">Cancel</button>` : p.status === 'received' ? `<button class="link" data-cancel="${p.id}">Cancel…</button>` : '']))}`,
    bind: r => r.addEventListener('click', e => { const d = (e.target as HTMLElement).dataset;
      if (d.recv) act(x => { const p = x.purchases.find(y => y.id === d.recv)!; if (!p.invoiceNo) p.invoiceNo = prompt('Supplier invoice number:') || ''; B.receivePurchase(x, d.recv!, 'admin', today()); }, 'Goods received: rolls created and supplier balance updated.');
      if (d.cancel) { const why = prompt('Reason for cancelling:'); if (why) act(x => { B.cancelPurchase(x, d.cancel!, today(), why, 'admin'); }, 'Purchase cancelled.'); } }) };
}
function newPurchase(db: DB): Page {
  const opts = db.products.flatMap(p => p.variants.map(v => [`${p.id}|${v.id}`, `${p.name.fr} · ${v.colour}`] as [string, string]));
  const line = () => `<div class="pline">${select('pv', 'Fabric and colour', opts, '')}${field('rolls', 'Roll lengths in metres (or piece counts), comma separated', '25, 18', 'text', 'required')}${field('cost', 'Cost per metre or piece, excl. VAT (€)', '', 'text', 'inputmode="decimal" required')}</div>`;
  return { title: 'Record a purchase', html: `<form class="panel form" data-po><div class="cols">${select('supplier', 'Supplier', db.suppliers.map(s => [s.id, s.name]), db.suppliers[0]?.id)}${field('invoice', 'Supplier invoice number', '', 'text')}${field('date', 'Invoice date', today(), 'date', 'required')}${field('due', 'Due date', '', 'date')}</div>
<h2>Lines</h2><div data-lines>${line()}</div><button type="button" class="btn ghost" data-more>Add a line</button>
<div class="cols">${field('extras', 'Transport and other costs on the invoice, excl. VAT (€)', '0', 'text', 'inputmode="decimal"')}${field('vat', 'VAT on the invoice (€, empty = 20 % computed)', '', 'text', 'inputmode="decimal"')}</div>
<label class="chk"><input type="checkbox" name="receive" checked> Goods received now (creates the rolls, values stock at landed cost, adds the invoice to the supplier balance)</label>
<label class="chk"><input type="checkbox" name="attachment" checked> Invoice file kept</label><p class="muted">The invoice number is checked so the same invoice cannot be entered twice. Transport costs are spread over the fabric's cost.</p><p><button class="btn">Save purchase</button></p></form>`,
    bind: r => {
      r.querySelector('[data-more]')!.addEventListener('click', () => r.querySelector('[data-lines]')!.insertAdjacentHTML('beforeend', line()));
      r.querySelector<HTMLFormElement>('[data-po]')!.addEventListener('submit', e => {
        e.preventDefault();
        const form = e.target as HTMLFormElement, f = formData(form), pvs = f.all('pv'), rolls = f.all('rolls'), costs = f.all('cost');
        const lines = pvs.map((pv, i) => { const [productId, variantId] = pv.split('|'), unit = db.products.find(p => p.id === productId)?.unit;
          return { productId, variantId, rolls: rolls[i].split(',').map(x => Number(x.trim().replace(',', '.'))).filter(x => x > 0).map(x => (unit === 'm' ? Math.round(x * 100) : Math.round(x))), unitCostMinor: Math.round(Number(costs[i].replace(',', '.')) * 100) }; });
        act(d => { const p = B.savePurchase(d, { supplierId: f.get('supplier'), invoiceNo: f.get('invoice'), date: f.get('date'), dueDate: f.get('due') || undefined, extrasMinor: f.cents('extras'), vatMinor: f.get('vat') ? f.cents('vat') : undefined, lines, attachment: !!f.get('attachment') }, 'admin', !!f.get('receive')); location.hash = `#/purchases?id=${p.id}`; return `Purchase ${p.invoiceNo || p.id} saved (${eur(p.grossMinor)} incl. VAT).`; });
      });
    } };
}

// ---------- monthly accounts, settlement, expenses, reports ----------
function accounts(db: DB, role: Role): Page {
  if (!seesCost(role)) return { title: 'Not available', html: '' };
  const m = monthParam(), r = B.monthReport(db, m), tb = B.trialBalance(db), rec = B.reconcile(db);
  const line = (label: string, v: number, strong = false, note = '') => `<tr${strong ? ' class="strong"' : ''}><td>${esc(label)}${note ? ` <small>${esc(note)}</small>` : ''}</td><td class="r">${eur(v)}</td></tr>`;
  const journal = db.journal.filter(e => e.date.startsWith(m)).slice(-120).reverse();
  return { title: `Monthly accounts · ${m}`, html: `<p>${monthPicker(db, m, '#/accounts')} ${db.periods.find(p => p.month === m)?.status === 'closed' ? pill('closed', 'ok') : pill('open', 'warn')} <button class="btn ghost" data-print>Print or save as PDF</button><button class="btn ghost" data-csv>Export month CSV</button><button class="btn ghost" data-journal>Export journal for the accountant</button></p>
<section class="kpis">${kpi('Net sales (excl. VAT)', eur(r.netSales))}${kpi('Gross profit', eur(r.grossProfit), `${num(r.grossMarginPct, 1)} % of net sales`)}${kpi('Estimated net operating profit', eur(r.netOperating), 'before tax and salaries')}${kpi('Metres sold', num(r.metresSold, 1), `${r.unitsSold} pieces · ${r.orders} orders`)}</section>
<div class="grid2"><section class="panel"><h2>Result</h2><table class="pl">${line('Fabric sales (excl. VAT)', r.salesNet)}${line('Discounts', -r.discounts)}${line('Refunds', -r.refunds)}${line('Net sales', r.netSales, true)}${line('Cost of fabric sold', -r.cogs, false, 'cost of the metres actually sold, not of everything bought')}${line('Gross profit', r.grossProfit, true)}
${line('Shipping charged', r.shippingIncome)}${line('Shipping labels', -r.opex.shipping)}${line('Packaging', -r.opex.packaging)}${line('Payment fees', -r.opex.fees)}${line('Contribution', r.contribution, true)}${line('Advertising', -r.opex.ads)}${line('Software and hosting', -r.opex.software)}${line('Other costs', -r.opex.other)}${line('Damaged or lost stock', -r.opex.shrinkage)}${line('Estimated net operating profit', r.netOperating, true)}</table>
<p class="muted">VAT is not revenue: it is collected for the tax office and shown separately. Gross margin = gross profit ÷ net sales (not a markup on cost).</p></section>
<section class="panel"><h2>Cash, stock and suppliers</h2><table class="pl">${line('VAT collected', r.vatCollected)}${line('VAT deductible', r.vatDeductible)}${line('VAT balance for the month', r.vatCollected - r.vatDeductible, true)}${line('Purchases received (excl. VAT)', r.purchasesNet)}${line('Supplier payments', r.supplierPayments)}${line('Supplier credits', r.supplierCredits)}${line('Owed to suppliers at start of month', r.apOpening)}${line('Owed to suppliers at end of month', r.apClosing, true)}${line('Stock value at end of month', r.inventoryClosing, true)}${line('Bank balance at end of month', r.cashClosing, true)}</table>
<p>Customers: ${r.customers} (${r.newCustomers} new, ${r.returningCustomers} returning) · average paid order ${eur(r.aovMinor)}</p>
<p>${rec.balanced ? pill('ledger balanced', 'ok') : pill('ledger NOT balanced', 'bad')} ${Math.abs(rec.stockDiff) <= db.rolls.length ? pill(`stock = rolls (±${eur(Math.abs(rec.stockDiff))} rounding)`, 'ok') : pill(`stock differs by ${eur(rec.stockDiff)}`, 'bad')} ${rec.apDiff === 0 ? pill('supplier balances = documents', 'ok') : pill('supplier balance mismatch', 'bad')}</p></section></div>
<section class="panel"><h2>Journal for ${m}</h2>${table([{ h: 'Date' }, { h: 'Entry' }, { h: 'Type' }, { h: 'Lines' }], journal.map(e => [e.date, esc(`${e.id} ${e.memo}`), esc(e.kind) + (e.reverses ? ` ${pill('reversal', 'muted')}` : ''), e.lines.map(l => `${B.ACCOUNTS[l.a].code} ${esc(B.ACCOUNTS[l.a].en)} ${l.dr ? `Dr ${eur(l.dr)}` : `Cr ${eur(l.cr)}`}`).join('<br>')]))}</section>
<details class="panel"><summary>Trial balance (all time)</summary>${table([{ h: 'Account' }, { h: 'Debit', r: true }, { h: 'Credit', r: true }, { h: 'Balance', r: true }], tb.rows.map(x => [`${x.code} ${esc(x.en)}`, eur(x.dr), eur(x.cr), eur(x.balance)]))}<p>${tb.balanced ? pill(`Debits = credits = ${eur(tb.dr)}`, 'ok') : pill('Not balanced', 'bad')}</p></details>`,
    bind: el => {
      el.querySelector('[data-print]')!.addEventListener('click', () => print());
      exportBtns(el.querySelector('[data-csv]'), () => ({ name: `linore-${m}.csv`, title: 'Monthly accounts', rows: [['line', 'eur'], ...Object.entries(r).flatMap(([k, v]) => typeof v === 'number' ? [[k, k.match(/Pct|metres|units|orders|customers|Customers|cancelled/) ? v : (v / 100).toFixed(2)]] : typeof v === 'object' ? Object.entries(v as Record<string, number>).map(([k2, v2]) => [`${k}.${k2}`, (v2 / 100).toFixed(2)]) : [])] }));
      exportBtns(el.querySelector('[data-journal]'), () => ({ name: `linore-journal-${m}.csv`, title: 'Journal', rows: [['date', 'entry', 'kind', 'memo', 'account', 'account_name', 'debit', 'credit', 'party', 'reverses'], ...db.journal.filter(e => e.date.startsWith(m)).flatMap(e => e.lines.map(l => [e.date, e.id, e.kind, e.memo, B.ACCOUNTS[l.a].code, B.ACCOUNTS[l.a].fr, (l.dr / 100).toFixed(2), (l.cr / 100).toFixed(2), l.party || '', e.reverses || '']))], sum: true }));
    } };
}
const CHECK_TEXT: Record<string, string> = { unbalanced: 'Ledger not balanced', negative_stock: 'Rolls with negative length', stock_mismatch: 'Stock value differs from the rolls', missing_invoice: 'Purchases without a kept invoice file', payment_no_ref: 'Payments without a bank reference',
  refund_open: 'Open refund requests', missing_cost: 'Published fabrics without a purchase cost', price_below_cost: 'Fabrics priced at or below cost', unclassified_expense: 'Expenses without a category note', possible_duplicate: 'Possible duplicate payments (same supplier, amount and day)',
  supplier_outstanding: 'Suppliers with a balance to carry forward', quarantine_stock: 'Returned pieces not yet inspected' };
function settle(db: DB, role: Role): Page {
  const m = monthParam(), items = B.checklist(db, m), period = db.periods.find(p => p.month === m);
  const bal = db.suppliers.map(s => { const st = B.supplierStatement(db, s.id, `${m}-01`, `${m}-31`); return [esc(s.name), eur(st.opening), eur(st.purchases), eur(st.credits), eur(st.payments), `<strong>${eur(st.closing)}</strong>`, statusOf(st.closing)]; });
  return { title: `Settlements and month close · ${m}`, html: `<p>${monthPicker(db, m, '#/settle')}</p><section class="panel"><h2>Supplier balances for ${m}</h2><p class="muted">Each month starts from the previous month's closing balance, so nothing is lost when a new month begins.</p>
${table([{ h: 'Supplier' }, { h: 'Opening', r: true }, { h: 'Purchases', r: true }, { h: 'Credits', r: true }, { h: 'Payments', r: true }, { h: 'Closing', r: true }, { h: 'Status' }], bal)}</section>
<section class="panel"><h2>Before closing ${m}</h2>${items.length ? `<ul class="alerts">${items.map(i => `<li>${pill(i.level === 'error' ? 'fix first' : i.level === 'warn' ? 'review' : 'note', i.level === 'error' ? 'bad' : i.level === 'warn' ? 'warn' : 'info')} ${esc(CHECK_TEXT[i.id] || i.id)}: ${i.count}</li>`).join('')}</ul>` : '<p>Everything checks out.</p>'}
${period?.status === 'closed' ? `<p>${pill('Closed', 'ok')} ${esc(period.closedAt?.slice(0, 16) || '')} by ${esc(period.closedBy || '')}. ${esc(period.notes.join(' · '))}</p>${role === 'owner' ? '<button class="btn ghost" data-reopen>Reopen (owner, with a reason)</button>' : ''}`
    : `<form data-close><label class="chk"><input type="checkbox" name="ack"> I have reviewed the points above</label><p><button class="btn">Close ${m}</button></p><p class="muted">A closed month refuses new entries. Corrections then go in an open month, or the owner reopens it with a reason (logged).</p></form>`}</section>
<section class="panel"><h2>Months</h2>${table([{ h: 'Month' }, { h: 'State' }, { h: 'Net sales', r: true }, { h: 'Gross profit', r: true }], months(db).map(x => { const p = db.periods.find(y => y.month === x), rr = B.monthReport(db, x); return [`<a href="#/accounts?m=${x}">${x}</a>`, p?.status === 'closed' ? pill('closed', 'ok') : pill('open', 'warn'), eur(rr.netSales), eur(rr.grossProfit)]; }))}</section>`,
    bind: r => {
      r.querySelector<HTMLFormElement>('[data-close]')?.addEventListener('submit', e => { e.preventDefault(); const f = formData(e.target as HTMLFormElement); act(d => { B.closeMonth(d, m, 'admin', !!f.get('ack'), role); }, `${m} closed.`); });
      r.querySelector('[data-reopen]')?.addEventListener('click', () => { const why = prompt('Why reopen this month?'); if (why) act(d => { B.reopenMonth(d, m, why, 'admin', role); }, `${m} reopened.`); });
    } };
}
function expenses(db: DB): Page {
  const list = [...db.expenses].sort((a, b) => b.date.localeCompare(a.date));
  return { title: 'Expenses', html: `<form class="panel form" data-exp><div class="cols">${field('date', 'Date', today(), 'date', 'required')}${select('category', 'Category', [['ads', 'Advertising'], ['packaging', 'Packaging'], ['shipping', 'Shipping'], ['fees', 'Payment fees'], ['software', 'Software and hosting'], ['other', 'Other']], 'packaging')}${field('amount', 'Amount incl. VAT (€)', '', 'text', 'inputmode="decimal" required')}${field('vat', 'VAT included (€)', '0', 'text', 'inputmode="decimal"')}${field('note', 'What for')}</div><p><button class="btn">Record expense</button></p></form>
${table([{ h: 'Date' }, { h: 'Category' }, { h: 'What' }, { h: 'Amount', r: true }, { h: 'VAT', r: true }], list.map(x => [x.date, esc(x.category), esc(x.note), eur(x.amountMinor), eur(x.vatMinor)]))}`,
    bind: r => r.querySelector<HTMLFormElement>('[data-exp]')!.addEventListener('submit', e => { e.preventDefault(); const f = formData(e.target as HTMLFormElement); act(d => { B.recordExpense(d, { date: f.get('date'), category: f.get('category') as 'other', amountMinor: f.cents('amount'), vatMinor: f.cents('vat'), note: f.get('note') }, 'admin'); }, 'Expense recorded.'); }) };
}
function reports(db: DB, role: Role): Page {
  const q = new URLSearchParams(location.hash.split('?')[1]), from = q.get('from') || `${thisMonth()}-01`, to = q.get('to') || today();
  const perf = B.productPerformance(db, from, to), ch = revenueByChannel(db, from, to);
  const byCountry: Record<string, { n: number; v: number }> = {};
  for (const o of db.orders) if (o.date >= from && o.date <= to && o.status !== 'cancelled') { const c = (byCountry[o.country] ||= { n: 0, v: 0 }); c.n++; c.v += o.totalMinor - o.vatMinor; }
  return { title: 'Reports', html: `<form class="inline-form" data-report-range>${field('from', 'From', from, 'date')}${field('to', 'To', to, 'date')}<button class="btn ghost">Show</button></form>
<section class="panel"><h2>Fabrics by gross profit</h2>${table([{ h: 'Fabric' }, { h: 'Sold', r: true }, { h: 'Orders', r: true }, { h: 'Net revenue', r: true }, ...(seesCost(role) ? [{ h: 'Cost', r: true }, { h: 'Gross profit', r: true }, { h: 'Margin', r: true }] : [])],
    perf.map(p => [esc(nameOf(db, p.productId, 'fr')), qty(p.unit, p.qty), String(p.orders), eur(p.revenueNet), ...(seesCost(role) ? [eur(p.cogs), eur(p.gp), `${p.marginPct} %`] : [])]))}</section>
<div class="grid2"><section class="panel"><h2>Sales by country</h2>${bars(Object.entries(byCountry).sort((a, b) => b[1].v - a[1].v).map(([k, v]) => [`${k} (${v.n})`, v.v]), eur)}</section><section class="panel"><h2>Sales by source</h2>${bars(Object.entries(ch).sort((a, b) => b[1].netMinor - a[1].netMinor).map(([k, v]) => [`${k} (${v.orders})`, v.netMinor]), eur)}<p class="muted">From the orders themselves: the source recorded when each customer arrived.</p></section></div>`,
    bind: root => root.querySelector('[data-report-range]')?.addEventListener('submit', e => {
      e.preventDefault();
      const f = formData(e.currentTarget as HTMLFormElement);
      location.hash = '#/reports?' + new URLSearchParams({ from: f.get('from'), to: f.get('to') });
    }) };
}

// ---------- marketing ----------
function marketing(db: DB, role: Role): Page {
  const sel = new URLSearchParams(location.hash.split('?')[1]).get('c') || db.campaigns[0]?.id || '';
  const c = db.campaigns.find(x => x.id === sel);
  const aud = c ? audience(db, c, today()) : null;
  const locales = c ? campaignLocales(db, c, today()) : [];
  const reasons = aud ? aud.excluded.reduce<Record<string, number>>((m, x) => ((m[x.reason] = (m[x.reason] || 0) + 1), m), {}) : {};
  const signups = JSON.parse(localStorage.getItem('linore.newsletter') || '[]') as { email: string; at: string }[];
  return { title: 'E-mail and social', html: `<div class="grid2"><section class="panel"><h2>E-mail campaigns</h2>${table([{ h: 'Campaign' }, { h: 'Kind' }, { h: 'Segment' }, { h: 'State' }, { h: 'Results' }], db.campaigns.map(x => [`<a href="#/marketing?c=${x.id}">${esc(x.name)}</a>`, esc(x.kind), esc(x.segment), pill(x.status, x.status === 'draft' ? 'muted' : 'ok'), x.results ? `${x.results.sent} sent · ${x.results.opens} opens · ${x.results.orders} orders` : '']))}
<form class="form" data-camp><h3>${c ? 'Edit campaign' : 'New campaign'}</h3>${field('name', 'Name', c?.name || '')}${select('kind', 'Kind', [['newsletter', 'Newsletter (needs opt-in)'], ['similar_products', 'Similar products to past purchases (opt-in or existing-customer exception)']], c?.kind || 'newsletter')}${select('segment', 'Segment', SEGMENTS.map(s => [s, s]), c?.segment || 'all')}
${LANG_LIST.map(l => `<details${l === 'fr' ? ' open' : ''}><summary>${esc(LANGS[l].name)}</summary>${field('s-' + l, L('Subject', 'Objet'), c?.subject[l] || '')}${area('b-' + l, L('Message', 'Message'), c?.body[l] || '')}</details>`).join('')}<input type="hidden" name="id" value="${esc(c?.id || '')}"><p class="actions"><button class="btn ghost" name="go" value="save">Save draft</button>${c ? '<button class="btn" name="go" value="send">Ask to send…</button>' : ''}</p></form></section>
<section class="panel"><h2>Audience check${c ? `: ${esc(c.name)}` : ''}</h2>${aud ? `<p><strong>${aud.included.length}</strong> will receive it. <strong>${aud.excluded.length}</strong> excluded: ${Object.entries(reasons).map(([k, v]) => `${pill(k.replace(/_/g, ' '), 'muted')} ${v}`).join(' ')}</p>
<p class="muted">Buying or creating an account is not consent. Withdrawn people are never e-mailed. The existing-customer exception only covers similar products, with an easy opt-out in every e-mail (CNIL / PECR); confirm the wording with a lawyer.</p>
<h3>${L('Audience by preferred language', 'Destinataires par langue préférée')}</h3>${table([{ h: L('Language','Langue') }, { h: L('Eligible','Admissibles') }, { h: L('Translation','Traduction') }], locales.filter(x => x.count).map(x => [esc(LANGS[x.lang].name), String(x.count), x.translated ? L('Ready for review','Prête à vérifier') : L('Missing, held back','Manquante, en attente')]))}<div class="mail"><p class="muted">Preview</p><h3>${esc(c!.subject.fr || '')}</h3><p>${esc(c!.body.fr || '')}</p><p class="muted">Avenue Tissu · <u>Se désinscrire en un clic</u> · Vous recevez ce message car… (raison affichée)</p></div>` : '<p>Pick a campaign.</p>'}</section></div>
<section class="panel"><h2>Social content calendar</h2>${table([{ h: 'Date' }, { h: 'Platform' }, { h: 'Format' }, { h: 'Idea' }, { h: 'Caption draft' }, { h: 'State' }], db.content.map(x => [x.date, esc(x.platform), esc(x.format), esc(x.title), esc(x.caption), pill(x.status, x.status === 'approved' ? 'ok' : 'muted')]))}<p class="muted">Nothing is published automatically: posting stays a human action.</p></section>
<section class="panel"><h2>Newsletter sign-ups from the shop (this browser)</h2>${table([{ h: 'E-mail' }, { h: 'When' }], signups.map(s => [esc(s.email), esc(s.at.slice(0, 16))]), 'No sign-ups yet in this browser.')}</section>`,
    bind: r => r.querySelector<HTMLFormElement>('[data-camp]')!.addEventListener('submit', e => {
      e.preventDefault(); const f = formData(e.target as HTMLFormElement), go = (e.submitter as HTMLButtonElement)?.value;
      act(d => {
        let x = d.campaigns.find(y => y.id === f.get('id'));
        if (!x) { x = { id: B.nextId(d, 'CA'), name: f.get('name'), kind: 'newsletter', segment: 'all', subject: {}, body: {}, status: 'draft', createdAt: today() }; d.campaigns.push(x); }
        Object.assign(x, { name: f.get('name'), kind: f.get('kind'), segment: f.get('segment'), subject: Object.fromEntries(LANG_LIST.map(l => [l, f.get('s-' + l)])), body: Object.fromEntries(LANG_LIST.map(l => [l, f.get('b-' + l)])) });
        if (go === 'send') { d.approvals.push({ id: B.nextId(d, 'AP'), at: new Date().toISOString(), kind: 'campaign', title: `Send "${x.name}"`, risk: 'mass e-mail under your name', proposed: `Send to ${campaignLocales(d, x, today()).filter(a => a.translated).reduce((n, a) => n + a.count, 0)} eligible people with a prepared translation`, why: 'Requested from the campaign screen', status: 'pending', auto: false }); return 'Sending needs the owner’s approval: request added to the queue.'; }
        return 'Draft saved.';
      });
    }) };
}

// ---------- Meta Ads ----------
function meta(db: DB): Page {
  const events = (JSON.parse(localStorage.getItem('linore.events') || '[]') as { at: string; name: string; label: string; analytics: boolean; marketing: boolean; meta: unknown }[]).slice(-25).reverse();
  const e = { aovGrossMinor: 4800, vatBp: 2000, cogsPct: 42, shippingChargedMinor: 690, shippingCostMinor: 590, packagingMinor: 90, feeBp: 150, feeFixedMinor: 25, refundRatePct: 3 };
  const u = unitEconomics(e);
  const budgets = [5000, 10000, 20000, 30000, 50000, 100000];
  const ready: [string, string][] = [['Business portfolio and Facebook page', 'to create (owner)'], ['Instagram professional account', 'to create'], ['Domain verified in Business Manager', 'after the domain is bought'], ['Pixel', 'code ready, not installed'], ['Conversions API', 'payload ready, needs a server and token'], ['Consent gate', 'built: no event without consent'], ['Product catalogue feed', 'export ready, real products needed'], ['Spending limit on the ad account', 'set before the first campaign']];
  return { title: 'Meta Ads (preparation only)', html: `<p class="flash bad">No campaign can be launched from here and no money can be spent. Everything below is preparation and estimates.</p>
<div class="grid2"><section class="panel"><h2>Readiness</h2>${table([{ h: 'Step' }, { h: 'State' }], ready.map(([a, b]) => [esc(a), pill(b, b.startsWith('built') ? 'ok' : 'muted')]))}</section>
<section class="panel"><h2>What one order leaves (assumptions)</h2><p>Basket ${eur(e.aovGrossMinor)} incl. VAT → ${eur(u.netRevenueMinor)} net · fabric ${e.cogsPct} % · shipping charged ${eur(e.shippingChargedMinor)}, paid ${eur(e.shippingCostMinor)} · packaging ${eur(e.packagingMinor)} · card fees ${eur(u.feesMinor)} · refunds ${e.refundRatePct} %</p>
<p class="big">${eur(u.contributionMinor)} <small>contribution before ads (${num(u.contributionPct, 1)} %)</small></p><p>Break-even cost per order: <strong>${eur(u.breakEvenCacMinor)}</strong> · break-even ROAS: <strong>${u.breakEvenRoas}</strong> (net revenue ÷ ad spend)</p><p class="muted">Above that cost per order, each sale loses money. Replace these assumptions with real numbers from the monthly accounts.</p></section></div>
<section class="panel"><h2>Budget scenarios over 30 days (estimates, not results)</h2>${table([{ h: 'Budget' }, ...(['pessimistic', 'moderate', 'optimistic'] as const).map(k => ({ h: `${k} (CPM ${eur(ASSUMPTIONS[k].cpmMinor)}, CTR ${num(ASSUMPTIONS[k].ctrPct, 2)} %, conv. ${num(ASSUMPTIONS[k].cvrPct, 2)} %)`, r: true }))],
    budgets.map(b => [eur(b), ...(['pessimistic', 'moderate', 'optimistic'] as const).map(k => { const s = scenario(b, 30, ASSUMPTIONS[k], e); return `${num(s.orders, 1)} orders · ROAS ${s.roas}<br>${s.profitable ? pill(`+${eur(s.contributionAfterAdsMinor)}`, 'ok') : pill(eur(s.contributionAfterAdsMinor), 'bad')}${s.enoughForPurchaseOptimisation ? '' : ' <small>too few purchases to optimise for Purchase</small>'}`; })]))}
<p class="muted">Meta's delivery system needs about ${LEARNING_EVENTS_PER_WEEK} optimisation events per ad set per week to leave the learning phase. Small budgets should optimise for an earlier event, test creatives, and be judged on contribution, not clicks. Benchmarks here are assumptions to be replaced by measured data.</p></section>
<section class="panel"><h2>Demo history (synthetic)</h2>${table([{ h: 'Month' }, { h: 'Spend', r: true }, { h: 'Orders from paid social', r: true }, { h: 'Net revenue', r: true }, { h: 'ROAS', r: true }], db.ads.map(a => [a.month, eur(a.spendMinor), String(a.orders), eur(a.revenueMinor), (a.revenueMinor / Math.max(1, a.spendMinor)).toFixed(2)]))}<p class="muted">Attribution here comes from our own orders' UTM tags; Meta's reported numbers use different windows and modelling and will not match exactly.</p></section>
<section class="panel"><h2>Event inspector (this browser)</h2><p class="muted">What a production Pixel and Conversions API would send, with one shared event_id for deduplication. Nothing is sent from the demo; without advertising consent nothing is even built.</p>
${events.length ? events.map(x => `<details><summary>${esc(x.at.slice(11, 19))} · ${esc(x.name)} · ${x.marketing ? pill('ad consent', 'ok') : pill('no ad consent: blocked', 'muted')} ${esc(x.label)}</summary><pre>${esc(JSON.stringify(x.meta, null, 2))}</pre></details>`).join('') : '<p>Browse the shop, accept or refuse cookies, add something to the basket: events appear here.</p>'}</section>` };
}

// ---------- analytics ----------
export function analytics(db: DB, liveOwner = false, real = false): Page {
  const q = new URLSearchParams(location.hash.split('?')[1]), dd = Number(q.get('d') || 30);
  const to = db.analytics.at(-1)?.date || today(), from = new Date(Date.parse(to) - (dd - 1) * 864e5).toISOString().slice(0, 10);
  const days = db.analytics.filter(x => x.date >= from && x.date <= to), s = sumDays(days);
  const live = real ? [] : (JSON.parse(localStorage.getItem('linore.live') || '[]') as { at: string; kind: string; label: string; channel: string; team: boolean; path: string }[]);
  const team = JSON.parse(localStorage.getItem('linore.team') || 'false');
  const searches = live.filter(x => x.kind === 'search').reduce<Record<string, number>>((m, x) => ((m[x.label] = (m[x.label] || 0) + 1), m), {});
  return { title: 'Visitors and analytics', html: `<p class="flash">${real ? L('No storefront audience measurement is active during the catalogue preview.', 'La mesure d’audience de la boutique est désactivée pendant l’aperçu du catalogue.') : 'SYNTHETIC DEMO DATA (consistent with the demo orders). Real numbers start only after launch, and only for visitors who accept audience measurement.'}</p>
<p>${[7, 30, 90, 180].map(n => `<a class="chip${n === dd ? ' on' : ''}" href="#/analytics?d=${n}">${n} days</a>`).join('')}</p>
<section class="kpis">${kpi('Visits', num(s.sessions), `${num(s.users)} visitors · ${num(s.newUsers)} new`)}${kpi('Conversion', `${s.conversionPct} %`, `${s.orders} orders`)}${kpi('Revenue', eur(s.revenueMinor), 'paid incl. VAT')}${kpi('Searches', num(s.searches))}</section>
<div class="grid2"><section class="panel"><h2>Funnel</h2>${bars([['Visits', s.sessions], ['Viewed a fabric', s.productViews], ['Added to basket', s.addToCart], ['Started checkout', s.checkouts], ['Ordered', s.orders]])}</section>
<section class="panel"><h2>Where visitors came from</h2>${bars(Object.entries(s.bySource).sort((a, b) => b[1] - a[1]).map(([k, v]) => [CHANNEL[k] || k, v] as [string, number]))}<p class="muted">Channels: social, paid (UTM medium cpc / paid_social), organic search, e-mail, AI assistants (ChatGPT, Perplexity…), referral, direct.</p></section>
<section class="panel"><h2>Countries</h2>${bars(Object.entries(s.byCountry).sort((a, b) => b[1] - a[1]))}</section><section class="panel"><h2>Devices</h2>${bars(Object.entries(s.byDevice))}<h2>Daily visits</h2>${spark(days.map(x => x.sessions), 520, 60)}</section></div>
${citiesPanel()}${interestedPanel()}
<section class="panel"><h2>Live events from this browser</h2><label class="chk"><input type="checkbox" data-team${team ? ' checked' : ''}> This is a team device: exclude my visits from the numbers</label>
${table([{ h: 'When' }, { h: 'Event' }, { h: 'Page' }, { h: 'Channel' }, { h: '' }], live.slice(-30).reverse().map(x => [esc(x.at.slice(11, 19)), esc(x.kind), esc(x.path), esc(CHANNEL[x.channel] || x.channel), x.team ? pill('team', 'muted') : '']), 'Accept audience measurement in the shop to see your own visit here.')}
<h3>Searches typed in this browser</h3>${bars(Object.entries(searches).slice(0, 10))}</section>`,
    bind: r => {
      r.querySelector<HTMLInputElement>('[data-team]')!.addEventListener('change', e => { localStorage.setItem('linore.team', JSON.stringify((e.target as HTMLInputElement).checked)); say('Saved.'); });
      // measured visits by city and the interested visitors (owner session; real, consented data only)
      bindCities(r, liveOwner); bindInterested(r, liveOwner);
    } };
}

// ---------- SEO and GEO ----------
async function search(db: DB): Promise<Page> {
  let a: Record<string, any> | null = null, hist: { at: string; seo: number; geo: number; intl: number }[] = [];
  try { a = await (await fetch('/audit/latest.json', { cache: 'no-store' })).json(); } catch { /* not published yet */ }
  try { hist = await (await fetch('/audit/history.json', { cache: 'no-store' })).json(); } catch { /* none */ }
  const age = a ? Math.round((Date.now() - Date.parse(a.generatedAt)) / 36e5) : null;
  const card = (k: string, label: string) => { const sc = a?.scores?.[k]; return sc ? `<section class="panel"><h2>${label}: ${sc.total}/10</h2>${table([{ h: 'Criterion' }, { h: 'Points', r: true }, { h: 'Evidence' }], sc.criteria.map((c: { label: string; points: number; evidence: string; critical?: boolean }) => [esc(c.label) + (c.critical ? ` ${pill('critical', 'bad')}` : ''), String(c.points), esc(c.evidence)]))}</section>` : ''; };
  const gaps = db.products.filter(p => p.status === 'published').map(p => [esc(p.name.fr || p.id), LANG_LIST.filter(l => !p.reviewed.includes(l)).join(', ')]).filter(x => x[1]);
  return { title: 'SEO and GEO', html: `${a ? `<section class="kpis">${kpi('SEO readiness', `${a.scores.seo.total}/10`)}${kpi('GEO readiness', `${a.scores.geo.total}/10`)}${kpi('International SEO', `${a.scores.intl.total}/10`)}${kpi('Last audit', `${age} h ago`, age! > 26 ? 'STALE: the daily run was missed' : `${a.pagesChecked} pages checked · ${a.mode}`)}</section>
<p class="muted">Internal readiness scores computed by our own checks (${esc(a.method)}). They are not a ranking and not a score from Google, Bing or any AI company. Real visibility is measured separately after launch (Search Console, Bing Webmaster Tools).</p>
<section class="panel"><h2>Trend</h2>${spark(hist.map(h => h.seo + h.geo + h.intl), 520, 50)}<p class="muted">${hist.length} audits recorded.</p></section>
<div class="grid2">${card('seo', 'SEO')}${card('geo', 'GEO')}</div>${card('intl', 'International')}
<section class="panel"><h2>Issues found (${a.issues.length})</h2>${table([{ h: 'Severity' }, { h: 'Check' }, { h: 'Page' }, { h: 'Detail' }], a.issues.slice(0, 80).map((i: { sev: string; id: string; url: string; msg: string }) => [pill(i.sev, i.sev === 'error' ? 'bad' : i.sev === 'warn' ? 'warn' : 'info'), esc(i.id), esc(i.url), esc(i.msg)]), 'No issues.')}</section>`
    : `<p class="flash bad">No audit has been published yet. The daily GitHub Action writes /audit/latest.json after its first run.</p>`}
<section class="panel"><h2>Content and translation opportunities</h2>${table([{ h: 'Fabric' }, { h: 'Languages not yet reviewed' }], gaps.slice(0, 40), 'All reviewed.')}</section>` };
}
function translations(db: DB): Page {
  return { title: 'Translations', html: `<section class="panel"><h2>Interface languages</h2>${table([{ h: 'Language' }, { h: 'Code' }, { h: 'Direction' }, { h: 'State' }], LANG_LIST.map(l => [LANGS[l].name, l, LANGS[l].dir, LANGS[l].status === 'complete' ? pill('complete and reviewed', 'ok') : pill('machine draft: native review needed', 'warn')]))}
<p class="muted">Ready in the architecture, not offered yet: ${esc(PLANNED.join(', '))}. A language is shown to customers only once it is fully translated.</p></section>
<section class="panel"><h2>Fabric texts</h2>${table([{ h: 'Fabric' }, ...LANG_LIST.map(l => ({ h: l }))], db.products.map(p => [esc(p.name.fr || p.id), ...LANG_LIST.map(l => p.reviewed.includes(l) ? pill('reviewed', 'ok') : p.name[l] ? pill('draft', 'warn') : pill('missing', 'bad'))]))}
<p class="muted">Names and descriptions are translated; facts (composition, width, weight, price, care) come from one record, so they can never differ between languages.</p></section>` };
}

// ---------- AI, approvals and the business assistant ----------
function assistant(db: DB, q: string): string {
  const n = q.toLowerCase(), m = thisMonth(), prev = new Date(Date.parse(`${m}-15`) - 30 * 864e5).toISOString().slice(0, 7);
  const month = /last month|mois dernier|précédent|precedent/.test(n) ? prev : m;
  const r = B.monthReport(db, month);
  const pc = (x: number) => num(x, 1), nm = (id: string) => esc(nameOf(db, id, 'fr'));
  if (/owe|doit|devons|dû|payable|outstanding|reste à payer/.test(n)) return `<p>${L('We owe', 'Nous devons')} <strong>${eur(db.suppliers.reduce((s, x) => s + Math.max(0, B.owed(db, x.id)), 0))}</strong> ${L('in total:', 'au total :')}</p><ul>${db.suppliers.map(s => `<li>${esc(s.name)} : ${eur(B.owed(db, s.id))}</li>`).join('')}</ul><small>${L('Computed by owed() on account 401.', 'Calculé par owed() sur le compte 401.')}</small>`;
  if (/cleared|soldé|solde|settled|réglé/.test(n)) return `<p>${L('Fully settled suppliers:', 'Fournisseurs entièrement réglés :')} ${db.suppliers.filter(s => B.owed(db, s.id) === 0).map(s => esc(s.name)).join(', ') || L('none', 'aucun')}.</p>`;
  if (/purchas|achet|achat|bought/.test(n)) return L(`<p>In ${month} we received fabric worth <strong>${eur(r.purchasesNet)}</strong> excl. VAT (${eur(r.purchasesGross)} incl. VAT) and paid suppliers ${eur(r.supplierPayments)}.</p>`, `<p>En ${month}, nous avons reçu du tissu pour <strong>${eur(r.purchasesNet)}</strong> HT (${eur(r.purchasesGross)} TTC) et payé ${eur(r.supplierPayments)} aux fournisseurs.</p>`) + `<small>monthReport(${month})</small>`;
  if (/(highest|best|meilleur|plus rentable).*(margin|marge|profit)|(margin|marge|profit).*(highest|best|meilleur)/.test(n)) return `<ol>${B.productPerformance(db).slice(0, 3).map(p => `<li>${nm(p.productId)} : ${eur(p.gp)} ${L('gross profit', 'de marge brute')} (${pc(p.marginPct)} %)</li>`).join('')}</ol><small>productPerformance(), ${L('all time', 'depuis le début')}.</small>`;
  if (/lowest|worst|faible|moins rentable/.test(n)) return `<ol>${B.productPerformance(db).sort((a, b) => a.marginPct - b.marginPct).slice(0, 3).map(p => `<li>${nm(p.productId)} : ${pc(p.marginPct)} %</li>`).join('')}</ol>`;
  if (/earn|gagn|profit|bénéf|benef|résultat|result/.test(n)) return L(`<p>${month}: net sales <strong>${eur(r.netSales)}</strong>, gross profit <strong>${eur(r.grossProfit)}</strong> (${pc(r.grossMarginPct)} %), estimated net operating profit <strong>${eur(r.netOperating)}</strong>.</p>`, `<p>${month} : ventes nettes <strong>${eur(r.netSales)}</strong>, marge brute <strong>${eur(r.grossProfit)}</strong> (${pc(r.grossMarginPct)} %), résultat d’exploitation net estimé <strong>${eur(r.netOperating)}</strong>.</p>`) + `<small>monthReport(${month}) ; ${L('VAT excluded.', 'hors TVA.')}</small>`;
  if (/stock|inventor|inventaire/.test(n)) return `<p>${L('Stock at cost:', 'Stock au coût :')} <strong>${eur(stockValue(db.rolls, x => db.products.find(p => p.id === x.productId)?.unit === 'piece'))}</strong> ; ${L('fabric available', 'tissu disponible')} ${metres(db.rolls.filter(x => db.products.find(p => p.id === x.productId)?.unit === 'm').reduce((s, x) => s + Math.max(0, x.remainingCm - x.reservedCm), 0))}.</p>`;
  if (/advert|publicit|ads|meta|facebook|instagram/.test(n)) return `<p>${L(`Advertising in ${month}:`, `Publicité en ${month} :`)} <strong>${eur(r.opex.ads)}</strong>. ${L('All time:', 'Depuis le début :')} ${eur(B.bal(db, 'ads'))}.</p>`;
  if (/country|pays/.test(n)) { const c: Record<string, number> = {}; for (const o of db.orders) c[o.country] = (c[o.country] || 0) + 1; return `<p>${Object.entries(c).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} : ${v}`).join(' · ')}</p>`; }
  if (/restock|réassort|reassort|reorder|recommander/.test(n)) return `<ul>${B.lowStock(db).slice(0, 12).map(l => `<li>${nm(l.productId)} (${esc(l.variantId.split('-').pop())}) : ${qty(l.unit, l.free)} ${L('left', 'restants')}</li>`).join('') || `<li>${L('Nothing is low.', 'Aucun stock bas.')}</li>`}</ul>`;
  if (/inconsist|incoh|error|erreur|anomal|check|vérif/.test(n)) { const rec = B.reconcile(db); return `<p>${rec.balanced ? L('Ledger balanced', 'Grand livre équilibré') : L('Ledger NOT balanced', 'Grand livre NON équilibré')} ; ${L('stock vs rolls', 'stock et rouleaux')} ${eur(rec.stockDiff)} ; ${L('supplier balances vs documents', 'soldes fournisseurs et pièces')} ${eur(rec.apDiff)}.</p><ul>${B.checklist(db, m).map(i => `<li>${esc(CHECK_TEXT[i.id] || i.id)} : ${i.count}</li>`).join('')}</ul>`; }
  return L('<p>Try: “How much do we owe our suppliers?”, “Combien avons-nous gagné le mois dernier ?”, “Which fabric has the highest margin?”, “What should we restock?”, “Any inconsistent records?”</p>', '<p>Essayez : « Combien devons-nous à nos fournisseurs ? », « Combien avons-nous gagné le mois dernier ? », « Quel tissu a la meilleure marge ? », « Que faut-il réassortir ? », « Y a-t-il des incohérences ? »</p>');
}
function ai(db: DB, role: Role): Page {
  const pend = db.approvals.filter(a => a.status === 'pending'), done = db.approvals.filter(a => a.status !== 'pending').slice(-10).reverse();
  const caps: [string, string, string][] = [['Shop search (6 languages, typos, prices)', 'Rules and a multilingual vocabulary', 'built'], ['Fabric concierge', 'Rules over the catalogue (no generative AI)', 'built'], ['Photo search', 'Colour clustering and edge statistics in the browser', 'built'],
    ['Business assistant (this page)', 'Tested accounting functions + keyword routing', 'built'], ['Daily SEO / GEO audit', 'Deterministic checks (GitHub Actions, daily)', 'built'], ['Translation drafts', 'Templates now; an open model (Workers AI or similar) later, always reviewed', 'partly'], ['Generative answers', 'Optional provider behind one interface, off by default', 'not built']];
  return { title: 'AI and approvals', html: `<div class="grid2"><section class="panel"><h2>Waiting for a decision (${pend.length})</h2>${pend.length ? pend.map(a => `<div class="appr"><p><strong>${esc(a.title)}</strong><br><small>${esc(a.why)}</small></p><p>Proposed: ${esc(a.proposed)} · risk: ${pill(a.risk, 'warn')}</p><p class="actions"><button class="btn" data-ok="${a.id}">Approve</button><button class="btn ghost" data-no="${a.id}">Reject</button></p></div>`).join('') : '<p>Nothing waiting.</p>'}
<p class="muted">Nothing below runs without a person: launching ads, spending money, changing prices, mass e-mails, refunds, deleting data or publishing sensitive text. Safe, deterministic fixes (like rebuilding a sitemap) are applied automatically and logged.</p>
<h3>Recent decisions</h3>${table([{ h: 'Item' }, { h: 'Decision' }, { h: 'By' }], done.map(a => [esc(a.title), pill(a.status, a.status === 'approved' ? 'ok' : 'muted'), esc(a.decidedBy || '')]))}</section>
<section class="panel"><h2>Ask the books</h2><form data-ask class="inline-form"><label class="f"><span>Question (English or French)</span><input name="q" placeholder="How much do we owe our suppliers?"></label><button class="btn">Ask</button></form><div data-answer class="answer"></div><p class="muted">No language model involved: figures come from the same tested functions as the reports.</p>
<h2>What uses which technique</h2>${table([{ h: 'Feature' }, { h: 'Technique' }, { h: 'State' }], caps.map(([a, b, c]) => [esc(a), esc(b), pill(c, c === 'built' ? 'ok' : c === 'partly' ? 'warn' : 'muted')]))}</section></div>`,
    bind: r => {
      r.querySelector<HTMLFormElement>('[data-ask]')!.addEventListener('submit', e => { e.preventDefault(); r.querySelector('[data-answer]')!.innerHTML = assistant(db, formData(e.target as HTMLFormElement).get('q')); });
      r.addEventListener('click', e => { const { ok, no } = (e.target as HTMLElement).dataset; const id = ok || no; if (!id) return;
        act(d => {
          const a = d.approvals.find(x => x.id === id)!;
          if (ok && (a.kind === 'campaign' || a.kind === 'translation') && role !== 'owner') throw new Error('Only the owner can approve this.');
          a.status = ok ? 'approved' : 'rejected'; a.decidedBy = role; a.decidedAt = new Date().toISOString();
          if (ok && a.kind === 'reorder') { const low = B.lowStock(d); const bySup = new Map<string, typeof low>(); for (const l of low) { const sid = d.products.find(p => p.id === l.productId)!.supplierId; bySup.set(sid, [...(bySup.get(sid) || []), l]); }
            for (const [sid, ls] of bySup) B.savePurchase(d, { supplierId: sid, invoiceNo: '', date: today(), lines: ls.map(l => ({ productId: l.productId, variantId: l.variantId, rolls: [l.unit === 'm' ? 2000 : 30], unitCostMinor: d.products.find(p => p.id === l.productId)!.costMinor })) }, role, false); }
          if (ok && a.kind === 'campaign') { const c = d.campaigns.find(x => a.title.includes(x.name)); if (c) c.status = 'sent_demo'; }
          if (ok && a.kind === 'translation') for (const p of d.products) if (a.title.includes(p.name.fr || '')) p.reviewed = [...new Set([...p.reviewed, ...LANG_LIST.filter(l => p.name[l])])] as Lang[];
          B.audit(d, role, `approval.${a.status}`, a.id, a.title, role);
          return ok ? 'Approved and applied (demo: e-mails and orders to suppliers are not really sent).' : 'Rejected.';
        });
      });
    } };
}
export const financeRoutes = { suppliers, supplier: (db: DB, role: Role, id: string) => supplierDetail(db, role, id), purchases, accounts, settle, expenses, reports, marketing, meta, search, translations, ai };
void rollsOf; void totalFree;
