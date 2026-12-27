// Workshop (live): the orders placed in the shop, the very same ones the TV and every signed-in device show. Move an
// order along (to cut → cutting → ready → shipped → delivered) and print its preparation ticket; the other screens
// follow within seconds. Delivered (only from shipped, once the carrier shows it delivered): a real order then gets its
// review invite, e-mailed a day later so Undo can still withdraw it (worker/review-invites.ts). Staff see it after signing in with their personal code; the owner with the owner session.
// Handed to the carrier: a real order's buyer gets one shipping e-mail with the tracking number, at once when the number
// is in (Owner, 27 Dec 2026), else as soon as it is typed or scanned (worker/ship-notice.ts); each parcel shows that
// e-mail's state in one line.
import { esc, pill, kpi, num } from './admin-ui.ts';
import { signInAgain } from './admin-session.ts';
import type { Page } from './admin.ts';
import { api } from './live.ts';
import { alang, locale, tr } from './admin-i18n.ts';
import type { WOrder } from './ticket.ts';
import { shipMailLine, type NoticeView } from './ship-mail-line.ts';

type Status = 'new' | 'cutting' | 'ready' | 'shipped' | 'delivered';
type Row = WOrder & { id: string; status: Status; updated_at: string; shipped_at: string | null; done_by?: string | null; notice?: NoticeView };
const NEXT: Record<string, Status> = { new: 'cutting', cutting: 'ready', ready: 'shipped', shipped: 'delivered' };
/** The step the main button offers: « Delivered to the buyer » only under On the way, never on a parcel just handed over
 * (Shipped today), where a second click on the same spot would mark it delivered. */
const nextStep = (s: Status, f: string) => (s === 'shipped' && f !== 'onway' ? undefined : NEXT[s]);
const PREV: Record<string, Status> = { cutting: 'new', ready: 'cutting', shipped: 'ready', delivered: 'shipped' };
const GO: Record<string, string> = { new: 'Start cutting', cutting: 'Cut and packed: ready', ready: 'Handed to the carrier', shipped: 'Delivered to the buyer' };
const STATE: Record<Status, [string, 'warn' | 'info' | 'ok' | 'muted']> = { new: ['To cut', 'warn'], cutting: ['Cutting', 'info'], ready: ['Ready to ship', 'ok'], shipped: ['Shipped', 'muted'], delivered: ['Delivered', 'ok'] };
/** Gone from the workshop: handed to the carrier, or delivered. */
const out = (s: Status) => s === 'shipped' || s === 'delivered';
let timer = 0;
/** « Print all orders » prints addresses, phones and e-mails: shown to whoever is signed in (the owner, operations and staff,
 * each with their own PIN; Abdullah, 27 Dec 2026), never a TV screen (the server checks too). */
const canSheets = () => { try { return ['owner', 'operations', 'staff'].includes(String(JSON.parse(sessionStorage.getItem('linore.admin') || 'null')?.role)); } catch { return false; } };

// on a phone, staff are pointed to their own app (/equipe/): one hand, 30 days signed in, alerts (shown by CSS on small screens)
const APP_HINT = '<p class="app-hint"><span>On a phone, the staff app is easier: made for one hand, signed in for 30 days, with alerts for new orders.</span> <a class="btn sm" href="/equipe/">Open the staff app</a></p>';
export function workshop(live: boolean): Page {
  if (!live) return { title: 'Workshop (live)', html: signInAgain('staff') };
  return { title: 'Workshop (live)', html: `${APP_HINT}<div data-live aria-live="polite"><p class="muted">Loading the live orders…</p></div>`, bind: start };
}

function start(root: HTMLElement) {
  const box = root.querySelector<HTMLElement>('[data-live]')!;
  let rows: Row[] = [], shown: Row[] = [], filter = 'open', at = '';
  const current = () => shown;
  const fmtT = (iso: string) => new Intl.DateTimeFormat(locale(), { weekday: 'short', hour: '2-digit', minute: '2-digit' }).format(new Date(iso));
  const len = (u: string, q: number) => u === 'm' ? `${num(q / 100, 2)} m` : `× ${q}`;
  const ago = (iso: string) => { const m = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 60000)); return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')}`; };
  const today = new Date().toDateString();
  const draw = () => {
    const open = rows.filter(o => !out(o.status)), shippedToday = rows.filter(o => out(o.status) && o.shipped_at && new Date(o.shipped_at).toDateString() === today);
    // on the way: the parcels not delivered yet, then those marked delivered lately (to undo a wrong tap)
    const onWay = rows.filter(o => out(o.status)).sort((a, b) => Number(a.status === 'delivered') - Number(b.status === 'delivered') || String(a.shipped_at).localeCompare(String(b.shipped_at)));
    const late = open.filter(o => Date.parse(o.ship_by) < Date.now());
    const metres = rows.filter(o => o.status === 'new' || o.status === 'cutting').reduce((s, o) => s + o.lines.reduce((t, x) => t + (x.unit === 'm' ? x.qty : 0), 0), 0);
    const list = filter === 'onway' ? onWay : (filter === 'open' ? open : filter === 'shipped' ? shippedToday : rows.filter(o => o.status === filter)).sort((a, b) => a.ship_by.localeCompare(b.ship_by) || a.created_at.localeCompare(b.created_at));
    shown = list;
    const l = alang();
    box.innerHTML = `<section class="kpis">${kpi('To cut', String(rows.filter(o => o.status === 'new').length))}${kpi('Cutting', String(rows.filter(o => o.status === 'cutting').length))}${kpi('Ready to ship', String(rows.filter(o => o.status === 'ready').length))}${kpi('Shipped today', String(shippedToday.length))}${kpi('Metres to cut', `${num(metres / 100, 1)} m`)}${kpi('Late', String(late.length))}</section>
<p class="actions">${[['open', 'All open'], ['new', 'To cut'], ['cutting', 'Cutting'], ['ready', 'Ready to ship'], ['shipped', 'Shipped today'], ['onway', 'On the way']].map(([k, v]) => `<button type="button" class="chip${filter === k ? ' on' : ''}" data-f="${k}">${v}</button>`).join('')}
<button type="button" class="btn" data-print="new">Print the tickets to cut</button><button type="button" class="btn ghost" data-print="open">Print every open ticket</button>${canSheets() ? '<button type="button" class="btn ghost" data-sheets="todo">Print all orders</button><button type="button" class="btn ghost" data-sheets="listed">Print the orders listed</button>' : ''}<a class="btn ghost" href="/atelier/" target="_blank" rel="noopener">TV screen ↗</a></p>
<p class="muted small">Updated ${esc(at)} · every 10 seconds · the TV and every signed-in device show the same orders.</p>
${list.length ? `<div class="wk">${list.map(o => `<article class="wk-o st-${o.status}${Date.parse(o.ship_by) < Date.now() && !out(o.status) ? ' late' : ''}">
<header><b>${esc(o.number || '—')}</b>${o.demo ? ` ${pill('Stripe test', 'muted')}` : ''} ${pill(STATE[o.status][0], STATE[o.status][1])}<span class="age">${esc(ago(o.created_at))}</span></header>
<p class="wk-ship">Ship by <b>${esc(fmtT(o.ship_by))}</b> · ${o.method === 'relay' ? 'Relay point' : 'Home delivery'} · ${esc(o.who)} · ${esc(o.postcode)} ${esc(o.city)} ${esc(o.country)}</p>${out(o.status) ? shipMailLine(o.notice, locale()) : ''}
<ul>${o.lines.map(x => `<li><img src="/img/sw/${esc(x.sw)}.svg" alt="" width="36" height="36"><span>${x.design ? `<b>Design ${esc(x.design)}</b>` : ''}${x.colourNo ? ` · <b>Colour no. ${esc(x.colourNo)}</b>` : ''}<br>${esc(x.name[l] || x.name.fr)} — ${esc(x.colour[l] || x.colour.fr)}</span><strong>${esc(len(x.unit, x.qty))}</strong></li>`).join('')}</ul>
<p class="wk-act">${nextStep(o.status, filter) ? `<button type="button" class="btn" data-go="${o.id}" data-to="${nextStep(o.status, filter)}">${GO[o.status]}</button>` : ''}<button type="button" class="btn ghost" data-ticket="${o.id}">Ticket</button>${PREV[o.status] ? `<button type="button" class="link" data-go="${o.id}" data-to="${PREV[o.status]}">Undo</button>` : ''}${o.done_by && o.status !== 'new' ? ` <small class="muted">by ${esc(o.done_by)}</small>` : ''}</p></article>`).join('')}</div>`
      : `<p class="empty">${filter === 'shipped' ? 'Nothing shipped yet today.' : filter === 'onway' ? 'No parcel on its way.' : 'No order to prepare. New orders appear here within seconds.'}</p>`}`;
  };
  const load = async () => {
    if (!document.body.contains(box)) { clearInterval(timer); return; }
    try { const j = await api<{ now: string; orders: Row[] }>('/api/staff/orders'); rows = j.orders; at = new Intl.DateTimeFormat(locale(), { hour: '2-digit', minute: '2-digit', second: '2-digit' }).format(new Date()); draw(); }
    catch (e) {
      const st = (e as { status?: number }).status;
      if (st === 401) { clearInterval(timer); box.innerHTML = signInAgain('expired'); return; }
      box.innerHTML = `<p class="flash bad">${st === 503 || !st ? 'No connection to the live workshop.' : esc((e as Error).message)}</p>`;
    }
  };
  box.addEventListener('click', async e => {
    const el = e.target as HTMLElement;
    const f = el.closest<HTMLElement>('[data-f]'); if (f) { filter = f.dataset.f!; draw(); return; }
    const go = el.closest<HTMLButtonElement>('[data-go]');
    if (go) {
      // a delivery starts the buyer's review invite (e-mailed a day later, so Undo can still withdraw it): carrier's word only
      if (go.dataset.to === 'delivered' && !confirm('Does the carrier show this parcel as delivered? The buyer will receive the invitation to leave a review.')) return;
      go.disabled = true; try { await api(`/api/staff/orders/${go.dataset.go}`, { method: 'POST', body: { status: go.dataset.to } }); } catch { /* shown on the next refresh */ } await load(); return;
    }
    // « Imprimer toutes les commandes » (27 Dec 2026): every paid order not shipped yet, or the orders listed here, one A4
    // page each (client/order-sheet.ts); the server gives the addresses to a signed-in member of the team or the owner
    const sh = el.closest<HTMLElement>('[data-sheets]');
    if (sh) {
      const listed = sh.dataset.sheets === 'listed' ? current().map(o => o.id) : null;
      if (listed && !listed.length) { alert(tr('No order to print.')); return; }
      try {
        const r = await api<{ orders: import('./order-sheet.ts').SheetOrder[] }>('/api/station/order-sheets', { method: 'POST', body: listed ? { ids: listed } : {} });
        if (!r.orders.length) { alert(tr('No order to print.')); return; }
        (await import('./order-sheet.ts')).printOrderSheets(r.orders);
      } catch (e) { alert(String((e as Error)?.message || e)); }
      return;
    }
    const tk = el.closest<HTMLElement>('[data-ticket]'), pr = el.closest<HTMLElement>('[data-print]');
    if (tk || pr) {
      const m = await import('./ticket.ts');
      const pick = tk ? rows.filter(o => o.id === tk.dataset.ticket) : rows.filter(o => pr!.dataset.print === 'new' ? o.status === 'new' : !out(o.status));
      if (!pick.length) { alert('No order to print.'); return; }
      m.printTickets(pick.map(o => m.fromLive(o)));
    }
  });
  clearInterval(timer);
  void load();
  timer = window.setInterval(() => void load(), 10_000);
}
