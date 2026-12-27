// Delivery and printing in the back office (server data, any signed-in team member unless noted):
// - Print station (#/print), for the workshop computer: every website order's papers appear here within seconds (a
//   chime if sound is on); one click prints them through the browser's print dialog: the cutting ticket, the address
//   label and the box sticker on the 10 × 15 label printer, the bill on the office printer (A4), or the box stickers
//   on A4 sticker sheets. The PDF is made in this browser from the order's data, so the server spends no time on it.
// - Hand-over (#/handover), for phones: the camera reads our label's barcode (BarcodeDetector, or our own Code 128
//   reader where the browser has none, e.g. iPhone), or the number is typed, or a USB scanner types it; the parcel is
//   marked handed to the carrier, the order shipped (the TV and every screen follow) and the team is told. A real order's
//   buyer then gets one shipping e-mail with the tracking number once Undo is over: its state shows under each parcel.
// - Delivery and prices (#/delivery, owner): sender address for the labels, free-delivery rule, price table, the
//   print agent for silent printing, carrier status, a test order.
// - Alerts on every back-office page: a new order's papers, papers printed, a parcel handed over, a failed print.
import { esc, pill, kpi, table, num, eur } from './admin-ui.ts';
import type { Page, Role } from './admin.ts';
import { api, staffSession } from './live.ts';
import { locale, tr } from './admin-i18n.ts';
import { priceLines } from '../core/shipping.ts';
import { isExport } from '../config/markets.ts';
import { shipMailLine, type NoticeView } from './ship-mail-line.ts';
import { isProd } from './site-mode.ts';

type Sess = { role: Role; name: string; live?: boolean; owner?: boolean };
const session = (): Sess | null => { try { return JSON.parse(sessionStorage.getItem('linore.admin') || 'null') as Sess | null; } catch { return null; } };
const live = () => { const s = session(); return !!s?.live && (!!s.owner || !!staffSession()); };
const call = <T>(path: string, init: { method?: string; body?: unknown } = {}) => api<T>(path, init, !!session()?.owner);
/** A POST whose answer is kept even when it is an error (the hand-over explains each refusal). */
async function post<T>(path: string, body: unknown): Promise<{ status: number; json: T }> {
  const auth = session()?.owner ? undefined : staffSession()?.token;
  const r = await fetch(path, { method: 'POST', cache: 'no-store', headers: { 'content-type': 'application/json', ...(auth ? { authorization: `Bearer ${auth}` } : {}) }, body: JSON.stringify(body) });
  return { status: r.status, json: await r.json().catch(() => ({})) as T };
}
const LS = { get: (k: string, d: string) => { try { return localStorage.getItem(`linore.print.${k}`) ?? d; } catch { return d; } }, set: (k: string, v: string) => { try { localStorage.setItem(`linore.print.${k}`, v); } catch { /* storage blocked */ } } };
const hm = (iso: string | null | undefined) => (iso ? new Intl.DateTimeFormat(locale(), { hour: '2-digit', minute: '2-digit' }).format(new Date(iso)) : '—');
const dayTime = (iso: string | null | undefined) => (iso ? new Intl.DateTimeFormat(locale(), { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(new Date(iso)) : '—');
const len = (unit: string, qty: number) => (unit === 'm' ? `${num(qty / 100, 2)} m` : `× ${qty}`);
const failure = (e: unknown, what: string) => { const st = (e as { status?: number }).status; return `<p class="flash bad" role="alert">${st === 401 ? 'Your session has ended: sign in again with your code.' : st === 403 ? 'Your role cannot do this.' : !st || st === 503 ? `No connection to the server: ${esc(what)} could not be loaded.` : esc((e as Error).message)}</p>`; };
const signIn = (title: string): Page => ({ title, html: '<section class="panel"><p>Sign in with your personal code (staff) or your owner code to use this page: it works on the live orders of the shop.</p><button class="btn ghost" type="button" data-account-signin>Go to sign-in</button></section>' });
const SERVICE: Record<string, string> = { home: 'Home delivery', relay: 'Relay point', home_signature: 'Home, with signature' };
const PAPER: Record<string, string> = { ticket: 'Cutting ticket', label: 'Address label', box: 'Box sticker', bill: 'Bill' };
const STATUS: Record<string, [string, 'warn' | 'info' | 'ok' | 'muted']> = { new: ['To cut', 'warn'], cutting: ['Cutting', 'info'], ready: ['Ready to ship', 'ok'], shipped: ['Shipped', 'muted'], delivered: ['Delivered', 'ok'] };
let timer = 0;

// ---------- sound and vibration (a short chime; browsers allow sound only after a click on the page) ----------
function chime(kind: 'new' | 'ok' | 'bad') {
  try { navigator.vibrate?.(kind === 'bad' ? [80, 60, 80] : 60); } catch { /* no vibration */ }
  if (kind === 'new' && LS.get('sound', '0') !== '1') return;
  try {
    const a = new AudioContext(), g = a.createGain(); g.connect(a.destination); g.gain.value = 0.07;
    (kind === 'bad' ? [330, 220] : kind === 'ok' ? [660, 990] : [880, 1320]).forEach((f, i) => { const o = a.createOscillator(); o.frequency.value = f; o.connect(g); o.start(a.currentTime + i * 0.16); o.stop(a.currentTime + i * 0.16 + 0.14); });
    setTimeout(() => void a.close(), 900);
  } catch { /* no sound */ }
}

// ---------- making and printing the PDF in this browser ----------
type Doc = { id: string; kind: string; job?: string; number?: string; file?: string; doc?: unknown; error?: string };
async function pdfOf(docs: Doc[], boxFormat: string, start: number) {
  const [{ renderDocs }, { makeT }, d] = await Promise.all([import('../core/documents.ts'), import('../core/i18n.ts'), import('../i18n/fr.js' as string)]);
  const dict = (d as { default: Record<string, string> }).default, ok = docs.filter(x => x.doc);
  const pdf = renderDocs(ok.map(x => x.doc) as Parameters<typeof renderDocs>[0], { t: makeT(dict, dict), boxFormat, start, title: `${(ok[0]?.doc as { data?: { brand?: string } } | undefined)?.data?.brand || ''} ${[...new Set(ok.map(x => x.number))].join(', ')}`.trim().slice(0, 120) });
  const bytes = new Uint8Array(pdf.length);
  for (let i = 0; i < pdf.length; i++) bytes[i] = pdf.charCodeAt(i);
  return new Blob([bytes], { type: 'application/pdf' });
}
/** The browser's print dialog for a PDF, from a hidden frame; where a browser cannot print a PDF in a frame (some
 * Safari versions), the PDF opens in a new tab to print from there. */
export function printBlob(blob: Blob, newTab = false) {
  const url = URL.createObjectURL(blob);
  if (newTab) { window.open(url, '_blank', 'noopener'); setTimeout(() => URL.revokeObjectURL(url), 120_000); return; }
  document.querySelector('iframe[data-print-frame]')?.remove();
  const f = document.createElement('iframe');
  f.dataset.printFrame = ''; f.title = 'Print'; f.setAttribute('aria-hidden', 'true'); f.tabIndex = -1;
  f.style.cssText = 'position:fixed;right:0;bottom:0;width:2px;height:2px;border:0;opacity:0;pointer-events:none';
  let done = false;
  const go = () => { if (done) return; done = true; try { f.contentWindow!.focus(); f.contentWindow!.print(); } catch { window.open(url, '_blank', 'noopener'); } };
  f.addEventListener('load', () => setTimeout(go, 250));
  setTimeout(go, 4000);
  f.src = url;
  document.body.append(f);
  setTimeout(() => { f.remove(); URL.revokeObjectURL(url); }, 10 * 60_000);
}

// ---------- the print station ----------
type Job = { id: string; kind: string; state: string; printed: number; done_at: string | null; by: string | null; error: string | null };
type Parcel = { exported_at?: string | null; id: string; number: string; created_at: string; ship_by: string | null; service: string; country: string; postcode: string; city: string; grams: number; grams_estimated: number; demo: number; note: string | null; status: string | null; handed_at: string | null; handed_by: string | null; tracking: string | null; erased_at: string | null;
  lines: { sku: string; name: string; colour: string; unit: string; qty: number; sw: string }[]; jobs: Job[]; notice?: NoticeView };
type Queue = { now: string; parcels: Parcel[]; agents: number; counts: { toPrint: number; printedToday: number; handedToday: number }; me: { name: string; role: string } };
const FORMATS: [string, string][] = [['10x15', '10 × 15 cm label (thermal printer)'], ['a4-8', 'A4 sheet, 8 stickers 99.1 × 67.7 mm (Avery L7165 and compatible)'], ['a4-4', 'A4 sheet, 4 stickers 105 × 148.5 mm (A6)']];
const onLabel = (kind: string, box: string) => kind === 'ticket' || kind === 'label' || (kind === 'box' && box === '10x15');

export function printStation(): Page {
  if (!live()) return signIn('Print station');
  return { title: 'Print station', html: '<div data-station aria-live="polite"><p class="muted">Loading the papers to print…</p></div>', bind: startStation };
}
function startStation(root: HTMLElement) {
  const box = root.querySelector<HTMLElement>('[data-station]')!;
  let q: Queue | null = null, filter = LS.get('filter', 'todo'), seen: Set<string> | null = null, fresh = new Set<string>(), busy = false, at = '', note = '';
  // #/print/<order id>: opened from an order notification (worker/team-push.ts): that order is shown and brought into view once
  let focus = /^#\/print\/([\w-]{6,80})$/.exec(location.hash)?.[1] || '';
  const fmt = () => LS.get('box', '10x15'), start = () => Math.max(1, Number(LS.get('start', '1')) || 1);
  const todo = (p: Parcel) => p.jobs.filter(j => j.state !== 'done');
  const draw = () => {
    if (!q) return;
    const box0 = fmt(), list = q.parcels.filter(p => filter === 'all' || (filter === 'todo' ? todo(p).length : p.jobs.some(j => j.state === 'done')));
    const labelsNew = q.parcels.flatMap(p => todo(p).filter(j => onLabel(j.kind, box0))), billsNew = q.parcels.flatMap(p => todo(p).filter(j => j.kind === 'bill')), sheetNew = box0 === '10x15' ? [] : q.parcels.flatMap(p => todo(p).filter(j => j.kind === 'box'));
    const per = box0 === 'a4-8' ? 8 : 4;
    box.innerHTML = `<section class="kpis">${kpi('Orders with papers to print', String(q.counts.toPrint))}${kpi('Printed today', String(q.counts.printedToday))}${kpi('Handed to the carrier today', String(q.counts.handedToday), '', '#/handover')}${kpi('Silent print agent', q.agents ? 'Connected' : 'None', q.agents ? 'prints real orders by itself' : 'print dialog below')}</section>
<section class="panel ps-bar"><div class="actions">
<button type="button" class="btn" data-all="label"${labelsNew.length ? '' : ' disabled'}>Print all new 10 × 15 papers (${labelsNew.length})</button>
<button type="button" class="btn ghost" data-all="bill"${billsNew.length ? '' : ' disabled'}>Print all new bills, A4 (${billsNew.length})</button>
${box0 === '10x15' ? '' : `<button type="button" class="btn ghost" data-all="sheet"${sheetNew.length ? '' : ' disabled'}>Print all new box stickers on A4 sheets (${sheetNew.length})</button>`}
</div><div class="ps-opts"><label class="f"><span>Box stickers</span><select data-fmt>${FORMATS.map(([v, l]) => `<option value="${v}"${v === box0 ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select></label>
${box0 === '10x15' ? '' : `<label class="f"><span>First free sticker on the sheet</span><select data-start>${Array.from({ length: per }, (_, i) => `<option value="${i + 1}"${i + 1 === Math.min(start(), per) ? ' selected' : ''}>${i + 1}</option>`).join('')}</select></label>`}
<label class="chk"><input type="checkbox" data-sound${LS.get('sound', '0') === '1' ? ' checked' : ''}> Chime when new papers arrive</label></div>
<p class="actions">${[['todo', 'To print'], ['done', 'Printed'], ['all', 'All (3 days)']].map(([k, v]) => `<button type="button" class="chip${filter === k ? ' on' : ''}" data-f="${k}">${v}</button>`).join('')}<span class="muted small">Updated ${esc(at)} · every 10 seconds</span></p>${note}</section>
${exportPanel()}
${list.length ? `<div class="ps-list">${list.map(card).join('')}</div>` : `<p class="empty">${filter === 'todo' ? 'Nothing to print. New orders from the website appear here within seconds.' : 'Nothing here yet.'}</p>`}
<details class="panel ps-help"><summary>How printing works here</summary>
<p>Click a Print button: the browser opens its print dialog with the right paper size. Choose the label printer for the 10 × 15 cm papers (cutting ticket, address label, box sticker; its paper size set once to 100 × 150 mm in the printer's preferences) and the office printer for bills (A4) and sticker sheets, and set the scale to 100 % (actual size, never "fit to page"), or the barcodes and the sticker positions shift. Each paper is then marked printed, with your name; Print again is always there.</p>
<p>To print with no dialog at all, straight to the right printer, the workshop computer needs a small print agent installed on it: a web page is not allowed to print silently. The owner pairs it in Delivery and prices; it then prints each new paper by itself, and this page shows them as printed.</p>
<p>The address label is not postage: buy the Colissimo label on La Poste Expéditions Pro (the import file above, operations and owner), on laposte.fr or at the post office, stick it next to ours, and scan both at hand-over.</p></details>`;
  };
  const card = (p: Parcel) => {
    const st = p.status ? STATUS[p.status] : null, late = p.ship_by && !p.handed_at && Date.parse(p.ship_by) < Date.now(), box0 = fmt();
    const jobs = p.jobs.map(j => { const done = j.state === 'done'; return `<li class="ps-paper${done ? ' done' : j.state === 'failed' ? ' bad' : ''}"><span><b>${esc(PAPER[j.kind] || j.kind)}</b><small>${done ? `Printed ${esc(hm(j.done_at))}${j.by ? ` · ${esc(j.by)}` : ''}${j.printed > 1 ? ` · ${j.printed}×` : ''}` : j.state === 'failed' ? `Failed: ${esc(j.error || '')}` : j.state === 'printing' ? 'Printing on the agent…' : j.state === 'queued' && q!.agents ? 'Waiting for the print agent' : 'To print'}</small></span><button type="button" class="btn ghost sm" data-one="${esc(j.id)}" aria-label="${done ? 'Print again' : 'Print'}: ${esc(PAPER[j.kind] || j.kind)}: ${esc(p.number)}">${done ? 'Print again' : 'Print'}</button></li>`; }).join('');
    const lab = p.jobs.filter(j => onLabel(j.kind, box0)), bill = p.jobs.find(j => j.kind === 'bill');
    return `<article class="ps-card${fresh.has(p.id) ? ' fresh' : ''}${todo(p).length ? '' : ' all-done'}" data-parcel="${esc(p.id)}"><header><b data-no-tr>${esc(p.number)}</b>${p.demo ? ` ${pill('Stripe test', 'muted')}` : ''}${p.exported_at && !p.tracking && !p.handed_at ? ` ${pill('In the La Poste file', 'info')}` : ''}${fresh.has(p.id) ? ` ${pill('New', 'warn')}` : ''}${st ? ` ${pill(st[0], st[1])}` : ''}${late ? ` ${pill('Late', 'bad')}` : ''}<span class="age">${esc(dayTime(p.created_at))}</span></header>
<p class="ps-meta"><span>${esc(SERVICE[p.service] || p.service)}</span> · <span data-no-tr>${esc(p.postcode)} ${esc(p.city)} ${esc(p.country)}</span> · ${num(p.grams / 1000, 2)} kg${p.grams_estimated ? ' (estimated)' : ''}${p.ship_by ? ` · Ship by <b>${esc(dayTime(p.ship_by))}</b>` : ''}</p>
${isExport(p.country) ? `<p class="flash small">${esc(CUSTOMS_NOTE)}</p>` : ''}${p.lines.length ? `<ul class="ps-lines">${p.lines.map(l => `<li><img src="/img/sw/${esc(l.sw)}.svg" alt="" width="28" height="28" loading="lazy"><span data-no-tr><b>${esc(l.sku || '—')}</b> ${esc(l.name)} — ${esc(l.colour)}</span><strong>${esc(len(l.unit, l.qty))}</strong></li>`).join('')}</ul>` : ''}
<ul class="ps-papers">${jobs}</ul>
<p class="actions"><button type="button" class="btn" data-set="${esc(lab.map(j => j.id).join(','))}">Print the 10 × 15 papers (${lab.length})</button>${bill ? `<button type="button" class="btn ghost" data-set="${esc(bill.id)}">Print the bill (A4)</button>` : ''}${box0 === '10x15' ? '' : `<button type="button" class="btn ghost" data-set="${esc(p.id)}:box">Box sticker on the sheet</button>`}<button type="button" class="link" data-tab="${esc(p.jobs.map(j => j.id).join(','))}">Open as PDF</button></p>
${p.handed_at ? `<p class="ps-handed">${pill('Handed to the carrier', 'ok')} ${esc(dayTime(p.handed_at))}${p.handed_by ? ` · ${esc(p.handed_by)}` : ''}${p.tracking ? ` · <span data-no-tr>${esc(p.tracking)}</span>` : ''}</p>` : ''}${shipMailLine(p.notice, locale())}${p.note ? `<p class="muted small">${esc(p.note)}</p>` : ''}${p.erased_at ? '<p class="muted small">The address was erased (privacy): the label and the bill can no longer be printed.</p>' : ''}${more(p)}</article>`;
  };
  // ----- Colissimo labels bought by file on La Poste Expéditions Pro (operations and owner: the file holds addresses) -----
  let expDemo = false, expOut = '';
  const exportPanel = () => {
    const role = q!.me.role;
    if (role !== 'owner' && role !== 'operations') return '';
    const waiting = q!.parcels.filter(p => !p.handed_at && !p.tracking && !p.erased_at && !p.exported_at && (expDemo || !p.demo)).length;
    return `<section class="panel ps-exp"><h2>Colissimo labels: La Poste Expéditions Pro</h2>
<p class="muted">Download the file of the parcels still waiting for their Colissimo label, then on Expéditions Pro: Envoi par fichier › Importer, drop the file, check it, choose the Colissimo offer and pay there. Print the labels, stick each one next to our address label, and scan both at hand-over: the tracking number joins the order.</p>
<p class="actions"><button type="button" class="btn ghost" data-exp="new">Download the file of new parcels${waiting ? ` (${waiting})` : ''}</button><button type="button" class="link" data-exp="pending">Every parcel waiting for its label, again</button><a class="link" href="https://app.expeditions-pro.laposte.fr/fr/fr/envoi-par-fichier/import" target="_blank" rel="noopener">Open Expéditions Pro</a></p>
<p class="muted small">The file gives each parcel's content description, weight and value. Its 20 columns have no place for the HS code or the country of origin: for a parcel leaving the EU, add them on the import page (CN23) before paying.</p>
<label class="chk"><input type="checkbox" data-exp-demo${expDemo ? ' checked' : ''}> Include Stripe test orders (to try the import only: never pay for their labels)</label>${expOut}</section>`;
  };
  const exportFile = async (scope: string) => {
    busy = true;
    try {
      const r = await call<{ count: number; more: boolean; numbers: string[]; csv: string; file: string; gaps: { category: boolean; phone: string[]; email: string[]; name: string[] } }>('/api/station/expeditions', { method: 'POST', body: { scope, demo: expDemo } });
      if (!r.count) { expOut = `<p class="flash" role="status">${expDemo ? 'No parcel is waiting for its label.' : 'No parcel is waiting for its label. Stripe test orders are left out.'}</p>`; return; }
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([r.csv], { type: 'text/csv;charset=utf-8' })); a.download = r.file; document.body.append(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 60_000);
      // each text is a phrase of the French dictionary, or « label: value » (admin-i18n.ts translates it as drawn)
      const gaps = [r.gaps.category ? 'No content category code yet: set it in Delivery and prices, or choose a default category on the import page.' : '',
        r.gaps.phone.length ? `No usable phone number: ${r.gaps.phone.join(', ')}` : '', r.gaps.email.length ? `No e-mail (an order from before this update): ${r.gaps.email.join(', ')}` : '',
        r.gaps.name.length ? `First name and surname to check: ${r.gaps.name.join(', ')}` : ''].filter(Boolean);
      expOut = `<div class="flash ok" role="status"><p><span>File downloaded</span> <b data-no-tr>${esc(r.file)}</b></p><p><span>Parcels: ${r.count}</span> <span class="muted" data-no-tr>${esc(r.numbers.join(', '))}</span></p>${r.more ? '<p>More are waiting: download again for the next file.</p>' : ''}</div>`
        + (gaps.length ? `<div class="flash bad" role="alert"><ul>${gaps.map(g => `<li>${esc(g)}</li>`).join('')}</ul><p>Complete them on the import page before paying.</p></div>` : '');
    } catch (e) { expOut = failure(e, 'the file'); }
    finally { busy = false; await load(); }
  };
  // a tracking number typed by hand (a label bought at the counter): anyone of the team and the owner (27 Dec 2026); with
  // a print agent connected, its papers sent to it again; the owner can erase the address at the customer's request
  const more = (p: Parcel) => {
    const role = q!.me.role, track = role === 'owner' || role === 'operations' || role === 'staff', agent = !!q!.agents, erase = role === 'owner' && !p.erased_at;
    if (!track && !agent && !erase) return '';
    return `<div class="ps-more">${track ? `<form class="ps-track" data-track="${esc(p.id)}"><label class="f"><span>Tracking number</span><input name="tracking" value="${esc(p.tracking || '')}" autocomplete="off" autocapitalize="characters" spellcheck="false" maxlength="40" placeholder="6A12345678901" data-no-tr></label><button class="btn ghost sm">Save</button></form>` : ''}
<p class="actions">${agent ? `<button type="button" class="link" data-agent="${esc(p.jobs.map(j => j.id).join(','))}">Send to the print agent</button>` : ''}${erase ? `<button type="button" class="link" data-erase="${esc(p.id)}" data-number="${esc(p.number)}">Erase the address</button>` : ''}</p></div>`;
  };
  const load = async () => {
    if (!document.body.contains(box)) { clearInterval(timer); return; }
    if (busy || document.hidden) return;
    try {
      q = await call<Queue>('/api/station/queue?days=3');
      const ids = q.parcels.filter(p => todo(p).length).map(p => p.id);
      if (seen) { const n = ids.filter(id => !seen!.has(id)); if (n.length) { n.forEach(id => fresh.add(id)); chime('new'); } }
      seen = new Set([...(seen || []), ...ids]);
      at = new Intl.DateTimeFormat(locale(), { hour: '2-digit', minute: '2-digit', second: '2-digit' }).format(new Date());
      // never redraw under someone typing a tracking number or choosing in a list (the next round will)
      const target = focus ? q.parcels.find(p => p.id === focus) : undefined;
      if (target && !(filter === 'all' || (filter === 'todo' ? todo(target).length : target.jobs.some(j => j.state === 'done')))) filter = 'all';
      if (!box.contains(document.activeElement) || !document.activeElement!.matches('input:not([type=checkbox]), select')) draw();
      if (target) { const el = box.querySelector<HTMLElement>(`[data-parcel="${CSS.escape(target.id)}"]`); if (el) { el.classList.add('focus'); el.scrollIntoView({ block: 'center' }); } focus = ''; }
    } catch (e) { box.innerHTML = failure(e, 'the papers'); if ((e as { status?: number }).status === 401) clearInterval(timer); }
  };
  const act = async (fn: () => Promise<unknown>, ok: string) => {
    busy = true;
    try { await fn(); note = `<p class="flash ok" role="status">${esc(ok)}</p>`; } catch (e) { note = failure(e, 'the change'); }
    finally { busy = false; (document.activeElement as HTMLElement | null)?.blur?.(); await load(); }
  };
  box.addEventListener('submit', e => {
    const f = (e.target as HTMLElement).closest<HTMLFormElement>('[data-track]');
    if (!f) return;
    e.preventDefault();
    const tracking = String(new FormData(f).get('tracking') || '').trim();
    void act(() => call('/api/station/tracking', { method: 'POST', body: { id: f.dataset.track, tracking } }), tracking ? 'Tracking number saved.' : 'Tracking number removed.');
  });
  /** Print these papers (job ids `parcel:kind`), then mark them printed. */
  const print = async (ids: string[], tab = false) => {
    if (!ids.length) return;
    busy = true;
    try {
      const { docs } = await call<{ docs: Doc[] }>('/api/station/docs', { method: 'POST', body: { jobs: ids } });
      const ok = docs.filter(d => d.doc), bad = docs.filter(d => d.error);
      note = bad.length ? `<p class="flash bad" role="alert">${bad.map(d => `${esc(d.number || '')} · ${esc(PAPER[d.kind] || d.kind)}: ${esc(d.error || '')}`).join('<br>')}</p>` : '';
      if (ok.length) {
        printBlob(await pdfOf(ok, fmt(), start()), tab);
        if (!tab) {
          await call('/api/station/printed', { method: 'POST', body: { jobs: ok.map(d => d.job || `${d.id}:${d.kind}`) } });
          // the next sticker sheet starts after the stickers just used
          const used = ok.filter(d => d.kind === 'box').length, per = fmt() === 'a4-8' ? 8 : 4;
          if (used && fmt() !== '10x15') LS.set('start', String(((start() - 1 + used) % per) + 1));
          ok.forEach(d => fresh.delete(d.id));
        }
      }
    } catch (e) { note = failure(e, 'the papers'); }
    finally { busy = false; await load(); }
  };
  box.addEventListener('click', e => {
    const el = e.target as HTMLElement;
    const f = el.closest<HTMLElement>('[data-f]'); if (f) { filter = f.dataset.f!; LS.set('filter', filter); draw(); return; }
    const one = el.closest<HTMLElement>('[data-one]'); if (one) { void print([one.dataset.one!]); return; }
    const set = el.closest<HTMLElement>('[data-set]'); if (set) { void print(set.dataset.set!.split(',').filter(Boolean)); return; }
    const tab = el.closest<HTMLElement>('[data-tab]'); if (tab) { void print(tab.dataset.tab!.split(',').filter(Boolean), true); return; }
    const ex = el.closest<HTMLElement>('[data-exp]'); if (ex) { void exportFile(ex.dataset.exp!); return; }
    const ag = el.closest<HTMLElement>('[data-agent]'); if (ag) { void act(() => call('/api/station/requeue', { method: 'POST', body: { jobs: ag.dataset.agent!.split(',').filter(Boolean) } }), 'Sent to the print agent.'); return; }
    const er = el.closest<HTMLElement>('[data-erase]');
    if (er) { if (confirm(tr(`Erase the address of ${er.dataset.number}? The label and the bill can no longer be printed.`))) void act(() => call(`/api/admin/shipments/${encodeURIComponent(er.dataset.erase!)}/erase`, { method: 'POST', body: {} }), 'Address erased.'); return; }
    const all = el.closest<HTMLElement>('[data-all]');
    if (all && q) {
      const b0 = fmt(), k = all.dataset.all!, parcels = [...q.parcels].reverse(); // oldest first: the order of the work
      void print(parcels.flatMap(p => todo(p).filter(j => (k === 'label' ? onLabel(j.kind, b0) : k === 'bill' ? j.kind === 'bill' : j.kind === 'box')).map(j => j.id)).slice(0, 60));
    }
  });
  box.addEventListener('change', e => {
    const el = e.target as HTMLInputElement | HTMLSelectElement;
    if (el.matches('[data-fmt]')) { LS.set('box', el.value); LS.set('start', '1'); draw(); }
    if (el.matches('[data-start]')) LS.set('start', el.value);
    if (el.matches('[data-exp-demo]')) { expDemo = (el as HTMLInputElement).checked; expOut = ''; draw(); }
    if (el.matches('[data-sound]')) { LS.set('sound', (el as HTMLInputElement).checked ? '1' : '0'); if ((el as HTMLInputElement).checked) chime('ok'); }
  });
  clearInterval(timer);
  void load();
  timer = window.setInterval(() => void load(), 10_000);
}

// ---------- hand-over scan ----------
type Scan = { ok: boolean; kind?: string; already?: boolean; linked?: boolean; number?: string; tracking?: string | null; at?: string; by?: string; error?: string; warning?: string; garbled?: boolean; noParcel?: boolean; city?: string; code?: string };
type Today = { parcels: { id?: string; number: string; handed_at: string; handed_by: string; tracking: string | null; service: string; city: string; country: string; demo: number; cost_minor?: number | null; notice?: NoticeView }[]; undoMinutes: number; me: { name: string; owner: boolean } };
let stopCamera: (() => void) | null = null;
export function handover(): Page {
  if (!live()) return signIn('Hand-over to the carrier');
  return { title: 'Hand-over to the carrier', html: `<div class="ho">
<section class="panel ho-result" data-result aria-live="assertive"><p class="ho-big">Ready to scan</p><p class="muted">Scan the barcode on our address label or box sticker. Then, if the parcel has a Colissimo label, scan it too: its tracking number joins the order.</p></section>
<section class="panel ho-cam"><div class="ho-view" data-view hidden><video data-video playsinline muted autoplay></video><span class="ho-aim" aria-hidden="true"></span></div>
<p class="actions"><button type="button" class="btn" data-cam>Scan with the camera</button><button type="button" class="btn ghost" data-stop hidden>Stop the camera</button><button type="button" class="btn ghost" data-torch hidden aria-pressed="false">Torch</button></p><p class="muted small" data-cam-note></p></section>
<form class="panel ho-type" data-type><label class="f"><span>Order number or carrier number</span><input name="code" autocomplete="off" autocapitalize="characters" spellcheck="false" enterkeyhint="go" placeholder="LN-2612-0188" required></label><button class="btn">Hand over</button><p class="muted small">A USB or Bluetooth barcode scanner types here by itself: click in the box, then scan.</p></form>
<section class="panel"><h2 data-today-h>Handed over today</h2><div data-today><p class="muted">Loading…</p></div></section></div>`, bind: startHandover };
}
function startHandover(root: HTMLElement) {
  const result = root.querySelector<HTMLElement>('[data-result]')!, input = root.querySelector<HTMLInputElement>('input[name=code]')!;
  let lastOrder = '', lastOrderAt = 0, lastCode = '', lastAt = 0, sending = false, today: Today | null = null;
  const show = (r: Scan, code: string) => {
    const kind = !r.ok ? 'bad' : r.already ? 'warn' : 'ok';
    const title = !r.ok ? (r.error === 'unknown order' ? `Unknown order: ${r.code || code}` : r.error === 'scan our order label first' ? 'Scan our label first, then the carrier label' : r.error === 'check digit wrong: scan again' ? 'Misread: scan again' : r.error === 'this parcel already has another tracking number' ? `${r.number} already has another tracking number` : r.error === 'not a parcel code' ? 'Not a parcel code' : r.error || 'Not recognised')
      : r.already ? `${r.number} was already handed over` : r.linked ? `Tracking number added to ${r.number}` : `${r.number} handed to the carrier`;
    const sub = r.ok ? [r.already ? `at ${hm(r.at)}${r.by ? ` by ${r.by}` : ''}` : `${hm(r.at)} · ${r.by || ''}`, r.tracking ? `tracking ${r.tracking}` : '', r.city || ''].filter(Boolean).join(' · ') : '';
    result.className = `panel ho-result ${kind}`;
    result.innerHTML = `<p class="ho-big">${esc(title)}</p>${sub ? `<p data-no-tr>${esc(sub)}</p>` : ''}${r.warning ? `<p class="flash">${esc(r.warning)}</p>` : ''}${r.garbled ? '<p class="muted small">Your scanner types as a US keyboard: set it to French (AZERTY) in its manual. The code was read anyway.</p>' : ''}${r.ok && !r.already && !r.linked ? '<p class="muted small">Next: the carrier label (optional), or the next parcel.</p>' : ''}`;
    chime(kind === 'bad' ? 'bad' : 'ok');
  };
  const send = async (raw: string) => {
    const code = raw.trim();
    if (!code || sending) return;
    if (code === lastCode && Date.now() - lastAt < 3000) return; // the camera sees the same label several times
    lastCode = code; lastAt = Date.now(); sending = true;
    try {
      const after = Date.now() - lastOrderAt < 120_000 ? lastOrder : '';
      const { status, json: r } = await post<Scan>('/api/handover/scan', { code, after }).catch(() => ({ status: 0, json: { ok: false, error: 'No connection to the server.' } as Scan }));
      if (status === 401) { result.className = 'panel ho-result bad'; result.innerHTML = failure({ status }, 'the hand-over'); chime('bad'); return; }
      // our own label opens the window for its carrier label (scanned next)
      if (r.ok && r.kind === 'order' && r.number) { lastOrder = r.number; lastOrderAt = Date.now(); }
      show(r, code);
      await loadToday();
    } finally { sending = false; }
  };
  const loadToday = async () => {
    const el = root.querySelector<HTMLElement>('[data-today]')!;
    try {
      today = await call<Today>('/api/handover/today');
      root.querySelector('[data-today-h]')!.textContent = `Handed over today (${today.parcels.length})`;
      el.innerHTML = table([{ h: 'Time' }, { h: 'Order' }, { h: 'By' }, { h: 'Tracking' }, { h: 'Delivery paid' }, { h: '' }], today.parcels.map(p => [esc(hm(p.handed_at)), `<b data-no-tr>${esc(p.number)}</b>${p.demo ? ` ${pill('Stripe test', 'muted')}` : ''}<br><small><span>${esc(SERVICE[p.service] || p.service)}</span> · <span data-no-tr>${esc(p.city)}</span></small>${shipMailLine(p.notice, locale())}`, esc(p.handed_by || ''), p.tracking ? `<span data-no-tr>${esc(p.tracking)}</span>` : '—',
        p.cost_minor ? `<b>${esc(eur(p.cost_minor))}</b>` : `<form class="ho-cost" data-cost="${esc(p.number)}"><input name="cost" inputmode="decimal" size="6" placeholder="0,00" aria-label="${esc(tr('Delivery paid for this parcel, in euros'))}"><button type="submit" class="btn ghost">${esc(tr('Save'))}</button></form>`,
        today!.me.owner || Date.now() - Date.parse(p.handed_at) < today!.undoMinutes * 60e3 ? `<button type="button" class="link" data-undo="${esc(p.number)}">Undo</button>` : '']), 'No parcel handed over yet today.');
    } catch (e) { el.innerHTML = failure(e, 'today’s parcels'); }
  };
  // what the carrier was paid for a parcel (owner, 23 Dec 2026): typed once here, it becomes a delivery expense in the accounts
  root.addEventListener('submit', async e => {
    const f = (e.target as HTMLElement).closest<HTMLFormElement>('[data-cost]');
    if (!f) return;
    e.preventDefault();
    const raw = String(new FormData(f).get('cost') || '').replace(/[\s€]/g, '').replace(',', '.'), costMinor = /^\d+(\.\d{1,2})?$/.test(raw) ? Math.round(Number(raw) * 100) : NaN;
    if (!(costMinor > 0)) { result.className = 'panel ho-result warn'; result.innerHTML = `<p>${esc(tr('Type the amount paid, for example 6,95.'))}</p>`; return; }
    try { await call('/api/handover/cost', { method: 'POST', body: { number: f.dataset.cost, costMinor } }); result.className = 'panel ho-result ok'; result.innerHTML = `<p>${esc(tr('Delivery cost saved in the accounts:'))} <b data-no-tr>${esc(f.dataset.cost!)}</b> · ${esc(eur(costMinor))}</p>`; }
    catch (err) { result.innerHTML = failure(err, 'the delivery cost'); }
    await loadToday();
  });
  root.querySelector<HTMLFormElement>('[data-type]')!.addEventListener('submit', e => { e.preventDefault(); const v = input.value; input.value = ''; void send(v); input.focus(); });
  root.addEventListener('click', async e => {
    const el = e.target as HTMLElement, undo = el.closest<HTMLElement>('[data-undo]');
    if (undo && confirm(tr(`Undo the hand-over of ${undo.dataset.undo}? The order goes back to "Ready to ship".`))) {
      try { await call('/api/handover/undo', { method: 'POST', body: { number: undo.dataset.undo } }); result.className = 'panel ho-result warn'; result.innerHTML = `<p class="ho-big">Hand-over undone: ${esc(undo.dataset.undo!)}</p>`; } catch (err) { result.innerHTML = failure(err, 'the hand-over'); }
      await loadToday();
    }
    if (el.closest('[data-cam]')) void camera(root, code => void send(code));
    if (el.closest('[data-stop]')) stopCamera?.();
  });
  void loadToday();
  if (matchMedia('(hover: hover)').matches) input.focus();
}
/** The camera reader: BarcodeDetector where the browser has it, otherwise our own Code 128 reader on the frames. */
export async function camera(root: HTMLElement, found: (code: string) => void) {
  const view = root.querySelector<HTMLElement>('[data-view]')!, video = root.querySelector<HTMLVideoElement>('[data-video]')!, note = root.querySelector<HTMLElement>('[data-cam-note]')!;
  const btn = root.querySelector<HTMLButtonElement>('[data-cam]')!, stop = root.querySelector<HTMLButtonElement>('[data-stop]')!, torch = root.querySelector<HTMLButtonElement>('[data-torch]')!;
  if (!navigator.mediaDevices?.getUserMedia) { note.textContent = 'This browser cannot use the camera here: type the number, or use a barcode scanner.'; return; }
  stopCamera?.();
  let stream: MediaStream;
  try { stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } }, audio: false }); }
  catch (e) { note.textContent = (e as Error).name === 'NotAllowedError' ? 'The camera was not allowed. Allow it in the browser settings for this site, or type the number.' : 'No camera found: type the number, or use a barcode scanner.'; return; }
  video.srcObject = stream; view.hidden = false; btn.hidden = true; stop.hidden = false;
  await video.play().catch(() => null);
  const track = stream.getVideoTracks()[0], caps = (track.getCapabilities?.() || {}) as { torch?: boolean };
  torch.hidden = !caps.torch;
  torch.onclick = async () => { const on = torch.getAttribute('aria-pressed') !== 'true'; try { await track.applyConstraints({ advanced: [{ torch: on } as MediaTrackConstraintSet] }); torch.setAttribute('aria-pressed', String(on)); } catch { torch.hidden = true; } };
  type Detector = { detect(v: HTMLVideoElement): Promise<{ rawValue: string }[]> };
  const BD = (window as unknown as { BarcodeDetector?: { new(o: { formats: string[] }): Detector; getSupportedFormats?(): Promise<string[]> } }).BarcodeDetector;
  let detector: Detector | null = null;
  if (BD) { try { const f = (await BD.getSupportedFormats?.()) || ['code_128']; if (f.includes('code_128')) detector = new BD({ formats: ['code_128', 'aztec', 'data_matrix', 'qr_code'].filter(x => f.includes(x)) }); } catch { detector = null; } }
  const scan = detector ? null : await import('../core/scan128.ts');
  note.textContent = detector ? 'Hold the barcode inside the frame.' : 'Hold the barcode inside the frame, flat and well lit (this browser reads our labels with our own reader).';
  const canvas = document.createElement('canvas'), ctx = canvas.getContext('2d', { willReadFrequently: true });
  let on = true, busy = false;
  const tick = async () => {
    if (!on) return;
    if (!document.body.contains(video)) { stopCamera?.(); return; }
    if (!busy && video.readyState >= 2) {
      busy = true;
      try {
        if (detector) { const r = await detector.detect(video); if (r[0]?.rawValue) found(r[0].rawValue); }
        else if (scan && ctx) {
          const w = Math.min(1280, video.videoWidth), h = Math.round((video.videoHeight * w) / video.videoWidth), band = Math.round(h * 0.4);
          canvas.width = w; canvas.height = band;
          ctx.drawImage(video, 0, (video.videoHeight - (band * video.videoWidth) / w) / 2, video.videoWidth, (band * video.videoWidth) / w, 0, 0, w, band);
          const code = scan.decodeImage(ctx.getImageData(0, 0, w, band).data, w, band, 11);
          if (code) found(code);
        }
      } catch { /* a frame that could not be read */ }
      busy = false;
    }
    setTimeout(() => void tick(), detector ? 120 : 180);
  };
  stopCamera = () => { on = false; stream.getTracks().forEach(t => t.stop()); video.srcObject = null; view.hidden = true; btn.hidden = false; stop.hidden = true; torch.hidden = true; note.textContent = ''; stopCamera = null; };
  void tick();
}

// ---------- delivery and prices (owner) ----------
type Row = { id: string; service: string; zone: string; maxGrams: number; priceMinor: number; validFrom: string; note?: string };
type Sender = { name: string; line1: string; line2: string; postcode: string; city: string; country: string; phone: string; email: string; legal: string };
type Settings = { free: { on: boolean; thresholdMinor: number; countries: string[]; services: string[]; rule: string }; services: string[]; gramsPerMetre: number; gramsPerPiece: number; packagingGrams: number; packaging?: { bagGrams: number; boxGrams: number; boxFromGrams: number } };
type Exp = { category: string; bag: number[]; box: number[]; boxFromGrams: number };
type Conf = { expeditions?: Exp; confirmed?: boolean; confirmedAt?: string; countries: string[]; settings: Settings; sender: Sender; printing: { printDemo: boolean }; prices: Row[]; carriers: { id: string; name: string; active: boolean; connected: boolean; needs: string[]; note: string }[]; countries: string[]; day: string };
type Station = { id: string; name: string; created_at: string; last_seen: string | null; label_printer: string | null; office_printer: string | null; printers: string[]; info: { host?: string; version?: string } };
/** On the print card of a parcel leaving the EU (config/markets.ts export), and translated by admin-fr.ts. */
const CUSTOMS_NOTE = 'Outside the EU: on Expéditions Pro, fill in the CN23 customs declaration (for each fabric its description, length, weight, value and HS code, and the country of origin; category Sale of goods), print it with the label and put the bill with it; for Saudi Arabia, 4 copies of the CN23 and 2 commercial invoices. No French VAT on this sale (export): the buyer pays the duties and local taxes on delivery.';
const ZONE: Record<string, string> = { FR: 'France (mainland, Corsica, Monaco)', EU: 'European Union and Switzerland', OM: 'French overseas',
  B: 'Outside the EU, La Poste zone B (Morocco, Tunisia)', C: 'Outside the EU, La Poste zone C (Gulf, Jordan, Lebanon)' };
export function deliverySettings(): Page {
  const s = session();
  if (!s?.live || !s.owner) return { title: 'Delivery and prices', html: '<section class="panel"><p>Sign in with your private owner code to change the sender address, the delivery prices and the printing settings.</p><button class="btn ghost" type="button" data-account-signin>Go to sign-in</button></section>' };
  return { title: 'Delivery and prices', html: '<div data-dl><p class="muted">Loading…</p></div>', bind: startSettings };
}
function startSettings(root: HTMLElement) {
  const box = root.querySelector<HTMLElement>('[data-dl]')!, owner = <T>(path: string, init: { method?: string; body?: unknown } = {}) => api<T>(path, init, true);
  // paste: the rows being pasted, kept (and the box open) when a line is not understood
  let c: Conf | null = null, stations: Station[] = [], msg = '', paste = '';
  const draw = () => {
    if (!c) return;
    const st = c.settings, sd = c.sender, grouped = new Map<string, Row[]>();
    for (const r of c.prices) { const k = `${r.validFrom}|${r.service}|${r.zone}`; grouped.set(k, [...(grouped.get(k) || []), r]); }
    // France first, then overseas and Europe; home, relay, signature; the oldest table first; the source once per table
    const ZO = ['FR', 'OM', 'EU', 'B', 'C'], SO = Object.keys(SERVICE);
    const groups = [...grouped].map(([k, rows]) => { const [from, service, zone] = k.split('|'), notes = [...new Set(rows.map(r => r.note || ''))]; return { from, service, zone, rows: rows.sort((a, b) => a.maxGrams - b.maxGrams), note: notes.length === 1 ? notes[0] : '' }; })
      .sort((a, b) => ZO.indexOf(a.zone) - ZO.indexOf(b.zone) || SO.indexOf(a.service) - SO.indexOf(b.service) || a.from.localeCompare(b.from));
    const inForce = (r: Row) => !c!.prices.some(x => x.service === r.service && x.zone === r.zone && x.maxGrams === r.maxGrams && x.validFrom > r.validFrom && x.validFrom <= c!.day) && r.validFrom <= c!.day;
    box.innerHTML = `${msg}<div class="grid2">
<form class="panel form" data-sender><h2>Sender on the labels and bills</h2><p class="muted">Printed on every address label (« Expéditeur ») and bill. Until it is filled in, labels print the shop’s name and e-mail address as the sender.</p>
<div class="cols">${([['name', 'Name or company'], ['line1', 'Street'], ['line2', 'Address line 2'], ['postcode', 'Postcode'], ['city', 'Town'], ['country', 'Country'], ['phone', 'Phone'], ['email', 'E-mail']] as const).map(([k, l]) => `<label class="f"><span>${l}</span><input name="${k}" value="${esc(sd[k] || '')}" maxlength="120"${k === 'name' || k === 'line1' || k === 'postcode' || k === 'city' ? ' required' : ''}></label>`).join('')}</div>
<label class="f"><span>Legal line on bills (SIRET, VAT number, legal form)</span><input name="legal" value="${esc(sd.legal || '')}" maxlength="240"></label><p><button class="btn">Save the sender</button></p></form>
<form class="panel form" data-confirmed><h2>Delivery prices confirmed</h2>
<p>While this is not ticked, the shop shows no postage figure and no total with postage on its pages; the basket and the checkout show the price below marked as an estimate. Tick it once a metre of each fabric has been weighed and the price table matches what the carrier charges you.</p>
<label class="chk"><input type="checkbox" name="confirmed"${c.confirmed ? ' checked' : ''}> Delivery prices are confirmed</label>
<p><button class="btn">Save</button>${c.confirmed && c.confirmedAt ? ` <span class="muted small" data-no-tr>${esc(c.confirmedAt.slice(0, 10))}</span>` : ''}</p></form>
<form class="panel form" data-free><h2>Free delivery</h2><label class="chk"><input type="checkbox" name="on"${st.free.on ? ' checked' : ''}> Offer free delivery</label>
<label class="f"><span>From (€)</span><input name="threshold" type="number" min="0" step="0.01" value="${(st.free.thresholdMinor / 100).toFixed(2)}"></label>
<fieldset class="f"><legend>What counts towards it</legend><div class="checks"><label><input type="radio" name="rule" value="full-price-lines"${st.free.rule !== 'all-full-price' ? ' checked' : ''}> Full-price articles add up to it; articles on sale do not count</label><label><input type="radio" name="rule" value="all-full-price"${st.free.rule === 'all-full-price' ? ' checked' : ''}> The whole basket, only when no article is on sale</label></div></fieldset>
<fieldset class="f"><legend>Countries</legend><div class="checks">${c.countries.map(k => `<label><input type="checkbox" name="countries" value="${k}"${st.free.countries.includes(k) ? ' checked' : ''}> ${k}</label>`).join('')}</div></fieldset>
<fieldset class="f"><legend>Delivery services it covers</legend><div class="checks">${Object.keys(SERVICE).map(k => `<label><input type="checkbox" name="freeServices" value="${k}"${st.free.services.includes(k) ? ' checked' : ''}> ${esc(SERVICE[k])}</label>`).join('')}</div></fieldset>
<h3>Services offered at checkout</h3><div class="checks">${Object.keys(SERVICE).map(k => `<label><input type="checkbox" name="services" value="${k}"${st.services.includes(k) ? ' checked' : ''}> ${esc(SERVICE[k])}</label>`).join('')}</div>
<p class="muted small">Relay points: until a carrier account gives the shop its relay-point search, a customer cannot pick a relay point at checkout. Untick it if parcels should only go to homes.</p>
<h3>Parcel weight (to pick the price band)</h3><div class="cols"><label class="f"><span>Grams per metre when a fabric's weight is unknown</span><input name="gpm" type="number" min="1" max="5000" value="${st.gramsPerMetre}"></label><label class="f"><span>Grams per piece</span><input name="gpp" type="number" min="0" max="5000" value="${st.gramsPerPiece}"></label><label class="f"><span>Packaging (g)</span><input name="pack" type="number" min="0" max="5000" value="${st.packagingGrams}"></label></div>
<h3>Packaging by parcel size</h3><p class="hint">A padded bag for a small parcel, a box above. Each product's own weight per metre (entered in its editor) is used first; the grams per metre above only when a fabric has not been weighed.</p>
<div class="cols"><label class="f"><span>Bag (g)</span><input name="bag" type="number" min="0" max="5000" value="${st.packaging?.bagGrams ?? 60}"></label><label class="f"><span>Box (g)</span><input name="boxg" type="number" min="0" max="5000" value="${st.packaging?.boxGrams ?? 250}"></label><label class="f"><span>Box from (g of fabric)</span><input name="boxfrom" type="number" min="0" max="30000" value="${st.packaging?.boxFromGrams ?? 1000}"></label></div>
<p><button class="btn">Save free delivery and services</button></p></form></div>
<section class="panel"><h2>Delivery price table</h2><p class="muted">The price a customer pays, by service, zone and weight band; a row counts from its date (the newest started row wins). Seeded with La Poste's public « Colissimo en ligne » prices (2026, and 2027 from 1 January). Every order is priced again on the server with this table.</p><p class="muted">Outside the EU (zones B and C, and Switzerland in the EU zone): La Poste's public Colissimo International prices, read on laposte.fr/tarif-colissimo on 22 December 2026, up to 20 kg. These sales are exports: no French VAT, the same prices as in France, customs duties and local taxes paid by the buyer on delivery. Tick « Delivery prices are confirmed » only once you have checked them.</p>
<div class="dl-groups">${groups.map(g => `<section><h3>${esc(SERVICE[g.service] || g.service)} · ${esc(ZONE[g.zone] || g.zone)} · from ${esc(g.from)}</h3>${g.note ? `<p class="muted small" data-no-tr>${esc(g.note)}</p>` : ''}
<table class="dl-prices"><thead><tr><th scope="col">Up to</th><th scope="col" class="r">Price</th><th scope="col"></th></tr></thead><tbody>${g.rows.map(r => `<tr><td>${num(r.maxGrams / 1000, 2)} kg${!g.note && r.note ? `<br><small class="muted" data-no-tr>${esc(r.note)}</small>` : ''}</td><td class="r">${eur(r.priceMinor)}${inForce(r) ? '' : `<br>${pill('not in force', 'muted')}`}</td><td class="r"><button type="button" class="link" data-del="${esc(r.id)}">Delete</button></td></tr>`).join('')}</tbody></table></section>`).join('')}</div>
<form class="form inline-form" data-row><label class="f"><span>Service</span><select name="service">${Object.entries(SERVICE).map(([v, l]) => `<option value="${v}">${esc(l)}</option>`).join('')}</select></label><label class="f"><span>Zone</span><select name="zone">${Object.entries(ZONE).map(([v, l]) => `<option value="${v}">${esc(l)}</option>`).join('')}${(c.countries || []).filter(k => k !== 'FR' && !(k in ZONE)).map(k => `<option value="${k}" data-no-tr>${k}</option>`).join('')}</select></label>
<label class="f"><span>Up to (g)</span><input name="max" type="number" min="10" max="50000" required></label><label class="f"><span>Price (€)</span><input name="price" type="number" min="0" step="0.01" required></label><label class="f"><span>From</span><input name="from" type="date" value="${esc(c.day)}" required></label><label class="f"><span>Note</span><input name="note" maxlength="160"></label><button class="btn">Add the row</button></form>
<details class="dl-paste"${paste ? ' open' : ''}><summary>Paste several rows</summary><form class="form" data-rows><p class="muted small">One row per line: service, zone, up to (g), price (€), from, note; columns separated by tabs (copied from a spreadsheet) or semicolons. Example: Domicile; FR; 250; 8,23; 2026-12-02; Expéditions Pro</p>
<label class="f"><span>Rows</span><textarea name="rows" rows="6" spellcheck="false" data-no-tr>${esc(paste)}</textarea></label><p><button class="btn ghost">Add these rows</button></p></form></details>
<p class="actions"><button type="button" class="btn ghost" data-restore>Put La Poste's public prices back</button></p></section>
<div class="grid2"><section class="panel"><h2>Printing</h2><label class="chk"><input type="checkbox" data-printdemo${c.printing.printDemo ? ' checked' : ''}> Let a print agent print Stripe test orders by itself</label><p class="muted small">Off: an order paid in Stripe’s test mode never uses labels by itself; the print station still lists it, marked « Stripe test ».</p>
<h3>Silent printing (print agent)</h3><p class="muted">A browser cannot print without its print dialog. To print each new paper by itself, straight to the right printer, the workshop computer runs a small print agent: it asks this server every 10 seconds for the next paper, prints it (labels on the 10 × 15 printer at actual size, bills on the office printer) and reports back. Pair it here with the code it shows, or create a key for it (shown once).</p><p class="muted small">The agent is tools/print-agent/print-agent.ps1 in the project, with SumatraPDF (free) for printing; how to install it: docs/DELIVERY.md.</p>
<form class="form inline-form" data-pair><label class="f"><span>Code shown by the agent</span><input name="code" inputmode="numeric" maxlength="7" required></label><label class="f"><span>Name</span><input name="name" maxlength="40" value="PC atelier"></label><button class="btn ghost">Pair</button></form>
<p class="actions"><button type="button" class="btn ghost" data-key>Create a key instead</button></p><div data-key-out></div>
${stations.length ? `<ul class="dl-agents">${stations.map(s => { const opts = (sel: string | null) => `<option value="">Default printer</option>${s.printers.map(p => `<option${p === sel ? ' selected' : ''} data-no-tr>${esc(p)}</option>`).join('')}`; return `<li><p><b data-no-tr>${esc(s.name)}</b>${s.info?.host ? ` <small class="muted" data-no-tr>${esc(s.info.host)}</small>` : ''} ${s.last_seen && Date.now() - Date.parse(s.last_seen) < 180_000 ? pill('connected', 'ok') : `<small class="muted">${esc(dayTime(s.last_seen))}</small>`}</p>
<div class="cols"><label class="f"><span>Label printer</span><select data-lp="${esc(s.id)}">${opts(s.label_printer)}</select></label><label class="f"><span>Office printer</span><select data-op="${esc(s.id)}">${opts(s.office_printer)}</select></label></div>
<p class="actions"><button type="button" class="link" data-test-label="${esc(s.id)}">Test 10 × 15</button><button type="button" class="link" data-test-office="${esc(s.id)}">Test A4</button><button type="button" class="link" data-revoke="${esc(s.id)}">Remove</button></p></li>`; }).join('')}</ul>` : '<p class="muted small">No print agent paired: the print station page prints with the print dialog.</p>'}</section>
<section class="panel"><h2>Carriers</h2>${c.carriers.map(k => `<h3>${esc(k.name)} ${k.connected ? pill('in use', 'ok') : pill('not connected', 'muted')}</h3><p class="muted">${esc(k.note)}</p>${k.needs.length ? `<p>To connect it:</p><ul>${k.needs.map(n => `<li>${esc(n)}</li>`).join('')}</ul>` : ''}${k.id === 'expeditions' ? expForm(c!.expeditions) : ''}`).join('')}
${isProd() ? '' : `<h3>Try the whole flow</h3><p class="muted">A test order with a fictional address (TEST-…): its four papers appear on the print station, its order on the workshop TV, and its label scans on the hand-over page.</p><p class="actions"><button type="button" class="btn ghost" data-testorder>Make a test order</button><a class="btn ghost" href="#/print">Print station</a></p>`}</section></div>`;
  };
  const load = async () => {
    try { [c, { stations }] = await Promise.all([owner<Conf>('/api/admin/delivery'), owner<{ stations: Station[] }>('/api/admin/print')]); draw(); }
    catch (e) { box.innerHTML = failure(e, 'the delivery settings'); }
  };
  const done = async (text: string, ok = true) => { msg = `<p class="flash ${ok ? 'ok' : 'bad'}" role="status">${esc(text)}</p>`; await load(); };
  box.addEventListener('submit', async e => {
    e.preventDefault();
    const f = e.target as HTMLFormElement, d = new FormData(f), v = (k: string) => String(d.get(k) ?? '');
    try {
      if (f.matches('[data-sender]')) { await owner('/api/admin/delivery/sender', { method: 'POST', body: { sender: Object.fromEntries(['name', 'line1', 'line2', 'postcode', 'city', 'country', 'phone', 'email', 'legal'].map(k => [k, v(k)])) } }); return done('Sender saved: the next labels and bills print it.'); }
      if (f.matches('[data-confirmed]')) { await owner('/api/admin/delivery/confirmed', { method: 'POST', body: { confirmed: d.has('confirmed') } }); return done(d.has('confirmed') ? 'Confirmed: the shop may now show postage and totals on its pages.' : 'Not confirmed: the shop shows postage only in the basket and at checkout, marked as an estimate.'); }
      if (f.matches('[data-free]')) {
        const settings = { free: { on: d.has('on'), thresholdMinor: Math.round(Number(v('threshold').replace(',', '.')) * 100), rule: v('rule'), countries: d.getAll('countries'), services: d.getAll('freeServices') }, services: d.getAll('services'), gramsPerMetre: Number(v('gpm')), gramsPerPiece: Number(v('gpp')), packagingGrams: Number(v('pack')), packaging: { bagGrams: Number(v('bag')), boxGrams: Number(v('boxg')), boxFromGrams: Number(v('boxfrom')) } };
        await owner('/api/admin/delivery/settings', { method: 'POST', body: { settings } }); return done('Saved: the shop shows the new delivery prices within a minute.');
      }
      if (f.matches('[data-row]')) { await owner('/api/admin/delivery/prices', { method: 'POST', body: { row: { service: v('service'), zone: v('zone'), maxGrams: Number(v('max')), priceMinor: Math.round(Number(v('price').replace(',', '.')) * 100), validFrom: v('from'), note: v('note') } } }); return done('Price row added.'); }
      if (f.matches('[data-exp-set]')) {
        const size = (k: string) => v(k).split(/[^\d]+/).filter(Boolean).map(Number);
        await owner('/api/admin/delivery/expeditions', { method: 'POST', body: { expeditions: { category: v('category'), bag: size('bag'), box: size('box'), boxFromGrams: Number(v('from')) } } });
        return done('Saved: the next import file uses it.');
      }
      if (f.matches('[data-rows]')) {
        // every line must be understood, or nothing is added (a half-entered grid would price some parcels wrongly)
        paste = v('rows');
        const { rows, bad } = priceLines(paste);
        if (bad.length || !rows.length) { msg = `<p class="flash bad" role="alert">${bad.length ? `Lines not understood (nothing added): ${bad.join(', ')}` : 'No row to add.'}</p>`; draw(); return; }
        const r = await owner<{ added: number }>('/api/admin/delivery/prices?many=1', { method: 'POST', body: { rows } });
        paste = '';
        return done(`Price rows added: ${r.added}`);
      }
      if (f.matches('[data-pair]')) { await owner('/api/admin/print/pair', { method: 'POST', body: { code: v('code'), name: v('name') } }); return done('Print agent paired: it starts printing within a minute.'); }
    } catch (err) { msg = failure(err, 'the change'); draw(); }
  });
  box.addEventListener('click', async e => {
    const el = e.target as HTMLElement;
    try {
      const del = el.closest<HTMLElement>('[data-del]');
      if (del && confirm(tr('Delete this price row?'))) { await owner(`/api/admin/delivery/prices/${encodeURIComponent(del.dataset.del!)}`, { method: 'DELETE' }); return done('Price row deleted.'); }
      if (el.closest('[data-restore]') && confirm(tr('Put back La Poste\'s public prices? Your own rows stay.'))) { await owner('/api/admin/delivery/prices/restore', { method: 'POST', body: {} }); return done('La Poste\'s public prices are back.'); }
      if (el.closest('[data-key]')) {
        const k = await owner<{ token: string }>('/api/admin/print/stations', { method: 'POST', body: { name: 'PC atelier' } });
        box.querySelector('[data-key-out]')!.innerHTML = `<div class="pinbox"><p>Key for the print agent (shown once): paste it into the agent's settings.</p><p><input readonly value="${esc(k.token)}" style="width:100%" data-no-tr></p></div>`;
        return;
      }
      const tl = el.closest<HTMLElement>('[data-test-label]'), to = el.closest<HTMLElement>('[data-test-office]'), rv = el.closest<HTMLElement>('[data-revoke]');
      if (tl || to) { await owner('/api/admin/print/test', { method: 'POST', body: { station: (tl || to)!.dataset.testLabel || (tl || to)!.dataset.testOffice, role: tl ? 'label' : 'office' } }); return done('Test page sent to the agent.'); }
      if (rv && confirm(tr('Remove this print agent? Its key stops working at once.'))) { await owner(`/api/admin/print/stations/${rv.dataset.revoke}`, { method: 'DELETE' }); return done('Print agent removed.'); }
      if (el.closest('[data-testorder]')) { const r = await owner<{ number: string }>('/api/admin/print/test-order', { method: 'POST', body: {} }); return done(`Test order ${r.number} made: its papers are on the print station.`); }
    } catch (err) { msg = failure(err, 'the change'); draw(); }
  });
  box.addEventListener('change', async e => {
    const el = e.target as HTMLInputElement | HTMLSelectElement;
    try {
      if (el.matches('[data-printdemo]')) { await owner('/api/admin/delivery/printing', { method: 'POST', body: { printDemo: (el as HTMLInputElement).checked } }); return done('Printing setting saved.'); }
      const id = el.dataset.lp || el.dataset.op;
      if (id) { const s = stations.find(x => x.id === id)!; await owner(`/api/admin/print/stations/${id}`, { method: 'POST', body: { name: s.name, labelPrinter: el.dataset.lp ? el.value : s.label_printer || '', officePrinter: el.dataset.op ? el.value : s.office_printer || '' } }); return done('Printer saved.'); }
    } catch (err) { msg = failure(err, 'the change'); draw(); }
  });
  void load();
}

/** The Expéditions Pro import settings (the file itself is downloaded on the print station). */
const expForm = (x: Exp | undefined) => {
  const e = x || { category: '', bag: [30, 25, 3], box: [30, 25, 10], boxFromGrams: 1000 }, dims = (d: number[]) => d.join(' × ');
  return `<form class="form" data-exp-set><p class="muted small">Import file settings. Folded fabric travels flat: never in a tube, which the platform bills as an odd shape.</p><label class="f"><span>Content category code (from the platform's list)</span><input name="category" value="${esc(e.category)}" maxlength="40" autocomplete="off" spellcheck="false" data-no-tr></label>
<div class="cols"><label class="f"><span>Padded bag up to (g)</span><input name="from" type="number" min="100" max="30000" value="${e.boxFromGrams}"></label><label class="f"><span>Bag size (cm)</span><input name="bag" value="${dims(e.bag)}" inputmode="numeric" data-no-tr></label><label class="f"><span>Box size above it (cm)</span><input name="box" value="${dims(e.box)}" inputmode="numeric" data-no-tr></label></div>
<p class="actions"><button class="btn ghost">Save the import settings</button><a class="link" href="https://aide.expeditions-pro.laposte.fr/fr/fr/article/list-content-categories" target="_blank" rel="noopener">List of content categories</a></p></form>`;
};

// ---------- the team's alerts, on every back-office page ----------
type Ev = { id: number; at: string; kind: string; number: string; by: string; detail: string };
const ALERT: Record<string, (e: Ev) => [string, string, string]> = {
  order: e => [`New order ${e.number}: papers to print`, e.detail, '#/print'],
  request: e => [`Order request ${e.number}: call the shopper back`, e.detail, '#/payments'],
  printed: e => [`Papers printed for ${e.number}`, e.by, '#/print'],
  handed: e => [`${e.number} handed to the carrier`, [e.by, e.detail].filter(Boolean).join(' · '), '#/handover'],
  tracking: e => [`Tracking number added to ${e.number}`, e.detail, '#/handover'],
  undo: e => [`Hand-over undone: ${e.number}`, e.by, '#/handover'],
  failed: e => [`Printing failed: ${e.number}`, e.detail, '#/print'],
};
let watching = false;
/** Poll the team's alerts every 15 seconds while a live session is open and the page is visible; the starting point is
 * taken as soon as someone signs in (a page that opens shows no backlog). */
export function watchDelivery() {
  if (watching) return;
  watching = true;
  // the Payments page says at once how many requests are left after the owner answered one (admin-payments.ts)
  document.addEventListener('linore:asks', e => asksBar(Number((e as CustomEvent<number>).detail) || 0));
  let last = -1, busy = false;
  const tick = async () => {
    if (busy || document.hidden || !live()) return;
    busy = true;
    try {
      const j = await call<{ last: number; events: Ev[]; requests?: number }>(last < 0 ? '/api/delivery/alerts' : `/api/delivery/alerts?after=${last}`);
      const me = session()?.owner ? 'Owner' : session()?.name;
      if (last >= 0) for (const e of j.events.slice().reverse()) if (e.by !== me && ALERT[e.kind]) toast(e);
      last = Math.max(last, j.last);
      asksBar(j.requests || 0);
    } catch { /* offline or signed out: try again later */ } finally { busy = false; }
  };
  setInterval(() => void tick(), 15_000);
  // no request at all before a sign-in: this only looks at the browser's own session
  setInterval(() => { if (last < 0 && live()) void tick(); }, 2000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) void tick(); });
  void tick();
}
/** While order requests wait for the team's call (no card payment yet), a bar on every back-office page. */
function asksBar(n: number) {
  let bar = document.querySelector<HTMLAnchorElement>('.dl-asks');
  if (!n) { bar?.remove(); return; }
  if (!bar) { bar = document.createElement('a'); bar.className = 'dl-asks'; bar.href = '#/payments'; bar.setAttribute('role', 'status'); document.body.append(bar); }
  const text = n > 1 ? `${n} order requests to call back: open Payments` : 'An order request to call back: open Payments';
  if (bar.textContent !== text) bar.textContent = text;
}
function toast(e: Ev) {
  let host = document.querySelector<HTMLElement>('.dl-toasts');
  if (!host) { host = document.createElement('div'); host.className = 'dl-toasts'; host.setAttribute('role', 'status'); host.setAttribute('aria-live', 'polite'); document.body.append(host); }
  const [title, sub, href] = ALERT[e.kind](e), bad = e.kind === 'failed';
  const t = document.createElement('div');
  t.className = `dl-toast${bad ? ' bad' : ''}`;
  t.innerHTML = `<p><strong>${esc(title)}</strong>${sub ? `<small>${esc(sub)}</small>` : ''}</p><a href="${href}">Open</a><button type="button" class="link" aria-label="Close">×</button>`;
  t.querySelector('button')!.addEventListener('click', () => t.remove());
  t.querySelector('a')!.addEventListener('click', () => t.remove());
  host.prepend(t);
  while (host.children.length > 3) host.lastElementChild!.remove();
  setTimeout(() => t.remove(), bad ? 30_000 : 12_000);
  chime(e.kind === 'order' ? 'new' : bad ? 'bad' : 'ok');
}

/** Menu entries: [route, label, group], and which roles see them (the owner sees everything). */
export const DELIVERY_MODS: [string, string, string][] = [['print', 'Print station', 'Sales'], ['handover', 'Hand-over to the carrier', 'Sales'], ['delivery', 'Delivery and prices', 'Sales']];
export const DELIVERY_ACCESS: Record<'operations' | 'staff', string[]> = { operations: ['print', 'handover'], staff: ['print', 'handover'] };
export const DELIVERY_ROUTES: Record<string, () => Page> = { print: printStation, handover, delivery: deliverySettings };
