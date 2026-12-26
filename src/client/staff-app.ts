// The staff phone app (/equipe/): sign in once with your personal 6-digit code (this phone stays signed in for 30
// days, until you sign out or the owner gives you a new code or removes you), then the live workshop orders, made for
// one hand: what to cut, cutting, ready, shipped today, the parcels on their way (mark one delivered once the carrier
// shows it delivered: a real order then gets its review invite, e-mailed a day later), the big button that moves an order along, its ticket
// (a parcel handed to the carrier shows the state of its shipping e-mail with the tracking number, worker/ship-notice.ts). It can
// be added to the Home Screen, and it can alert you on this phone when an order arrives or changes (Web Push: the
// alert carries no data; the phone asks the server for a one-line summary, never a customer's name or address).
// On an iPhone, alerts need iOS 16.4 or later and the app opened from the Home Screen.
// Text is written in English; the French comes from the back office dictionary (src/client/admin-fr.ts).
import { STAFF_KEY, api, staffSession, signOutStaff, type StaffSession } from './live.ts';
import { alang, setAlang, locale, watch, langSwitch, loadValues, type ALang } from './admin-i18n.ts';
import type { WOrder } from './ticket.ts';
import { shipMailLine, type NoticeView } from './ship-mail-line.ts';

type Status = 'new' | 'cutting' | 'ready' | 'shipped' | 'delivered';
type Row = WOrder & { id: string; status: Status; updated_at: string; shipped_at: string | null; done_by?: string | null; notice?: NoticeView };
type Filter = 'todo' | 'onway' | Exclude<Status, 'delivered'>;
const NEXT: Record<string, Status> = { new: 'cutting', cutting: 'ready', ready: 'shipped', shipped: 'delivered' };
/** The step the big button offers: « Delivered to the buyer » only under On the way, never on a parcel just handed over
 * (Shipped today), where a second tap on the same spot would mark it delivered. */
const nextStep = (s: Status, f: Filter) => (s === 'shipped' && f !== 'onway' ? undefined : NEXT[s]);
const PREV: Record<string, Status> = { cutting: 'new', ready: 'cutting', shipped: 'ready', delivered: 'shipped' };
const GO: Record<string, string> = { new: 'Start cutting', cutting: 'Cut and packed: ready', ready: 'Handed to the carrier', shipped: 'Delivered to the buyer' };
const LABEL: Record<Status, string> = { new: 'To cut', cutting: 'Cutting', ready: 'Ready to ship', shipped: 'Shipped', delivered: 'Delivered' };
/** Gone from the workshop: handed to the carrier, or delivered. */
const out = (s: Status) => s === 'shipped' || s === 'delivered';
const REFRESH = 15_000;

const app = document.getElementById('app')!;
const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
const logo = () => document.querySelector('.st-brand')?.innerHTML || '';
const isIos = () => /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const standalone = () => matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
const pushable = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
const num = (n: number, d: number) => new Intl.NumberFormat(locale(), { minimumFractionDigits: d, maximumFractionDigits: d }).format(n);
const len = (unit: string, q: number) => unit === 'm' ? `${num(q / 100, 2)} m` : `× ${q}`;
const when = (iso: string) => new Intl.DateTimeFormat(locale(), { weekday: 'short', hour: '2-digit', minute: '2-digit' }).format(new Date(iso));
const ago = (iso: string) => { const m = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 60000)); return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')}`; };
const isToday = (iso: string | null) => !!iso && new Date(iso).toDateString() === new Date().toDateString();

let rows: Row[] = [], filter: Filter = 'todo', timer = 0, updated = '', loading = false, install: (Event & { prompt(): Promise<void> }) | null = null;
let reg: ServiceWorkerRegistration | null = null;

// ---------- sign-in ----------
function signIn(note = '') {
  clearInterval(timer);
  app.innerHTML = `<form class="st-card st-login" data-login novalidate>
<div class="st-logo">${logo()}</div><h1>Workshop</h1><p class="st-muted">Sign in with your personal 6-digit code. The owner gives it to you.</p>
${note ? `<p class="st-note" role="status">${esc(note)}</p>` : ''}
<label class="st-field"><span>Your code</span><input name="pin" inputmode="numeric" autocomplete="off" maxlength="7" pattern="[0-9 ]*" required aria-describedby="st-err"></label>
<label class="st-check"><input type="checkbox" name="remember" checked><span>Keep me signed in on this phone for 30 days</span></label>
<button class="st-btn st-wide">Sign in</button><p class="st-err" id="st-err" role="alert"></p>
<p class="st-muted st-small">Signing out, a new code or being removed by the owner ends it at once.</p>${langSwitch()}</form>`;
  const form = app.querySelector<HTMLFormElement>('[data-login]')!, err = app.querySelector('#st-err')!, input = form.elements.namedItem('pin') as HTMLInputElement;
  input.focus();
  bindLang();
  form.addEventListener('submit', async e => {
    e.preventDefault();
    const pin = input.value.replace(/\D/g, ''), remember = (form.elements.namedItem('remember') as HTMLInputElement).checked, button = form.querySelector('button.st-btn') as HTMLButtonElement;
    if (pin.length !== 6) { err.textContent = 'Type the 6 digits of your code.'; input.focus(); return; }
    button.disabled = true; err.textContent = '';
    try {
      const r = await fetch('/api/staff/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ pin, remember }) });
      const j = await r.json().catch(() => ({})) as Partial<StaffSession> & { error?: string };
      if (r.status === 429) { err.textContent = 'Too many tries: wait 15 minutes.'; return; }
      if (!r.ok || !j.token) { err.textContent = 'Wrong code.'; input.select(); return; }
      localStorage.setItem(STAFF_KEY, JSON.stringify(j));
      main();
    } catch { err.textContent = 'No connection to the server.'; }
    finally { button.disabled = false; }
  });
}
function bindLang() {
  app.querySelectorAll<HTMLButtonElement>('[data-alang]').forEach(b => b.addEventListener('click', async () => {
    setAlang(b.dataset.alang as ALang); await loadValues(); const s = staffSession(); if (s) main(); else signIn();
  }));
}

// ---------- the orders ----------
function shell(me: StaffSession) {
  app.innerHTML = `<header class="st-top"><div class="st-logo">${logo()}</div><div class="st-who"><b data-no-tr>${esc(me.name)}</b><small>Workshop</small></div>
<button type="button" class="st-icon" data-menu aria-expanded="false" aria-controls="st-menu" aria-label="Menu"><span aria-hidden="true">☰</span></button></header>
<div class="st-menu" id="st-menu" hidden><section class="st-card" data-alerts aria-live="polite"></section><section class="st-card" data-install></section>
<section class="st-card"><h2>Language</h2>${langSwitch()}</section><section class="st-card"><p class="st-muted st-small" data-session></p><button type="button" class="st-btn st-ghost st-wide" data-signout>Sign out of this phone</button></section></div>
<nav class="st-tabs" data-tabs aria-label="Orders"></nav>
<main class="st-list" data-list aria-live="polite"><p class="st-muted">Loading the live orders…</p></main>
<p class="st-foot st-muted st-small" data-updated></p>`;
  bindLang();
  const menu = app.querySelector<HTMLElement>('#st-menu')!, toggle = app.querySelector<HTMLButtonElement>('[data-menu]')!;
  toggle.addEventListener('click', () => { const open = menu.hidden; menu.hidden = !open; toggle.setAttribute('aria-expanded', String(open)); if (open) { void drawAlerts(); drawInstall(); } });
  app.querySelector('[data-signout]')!.addEventListener('click', async () => {
    if (!confirm('Sign out of this phone? Alerts on this phone stop too.')) return;
    await alertsOff(true); await signOutStaff(); signIn('You are signed out.');
  });
  const until = new Date(me.expires);
  app.querySelector('[data-session]')!.textContent = `This phone stays signed in until ${new Intl.DateTimeFormat(locale(), { day: 'numeric', month: 'long' }).format(until)}.`;
}
function counts() {
  const by = (s: Status) => rows.filter(o => o.status === s).length;
  return { todo: rows.filter(o => !out(o.status)).length, new: by('new'), cutting: by('cutting'), ready: by('ready'), shipped: rows.filter(o => out(o.status) && isToday(o.shipped_at)).length, onway: by('shipped') };
}
function draw() {
  const tabs = app.querySelector<HTMLElement>('[data-tabs]'), list = app.querySelector<HTMLElement>('[data-list]');
  if (!tabs || !list) return;
  const c = counts();
  tabs.innerHTML = ([['todo', 'To do'], ['new', 'To cut'], ['cutting', 'Cutting'], ['ready', 'Ready to ship'], ['shipped', 'Shipped today'], ['onway', 'On the way']] as [Filter, string][])
    .map(([k, l]) => `<button type="button" class="st-tab${filter === k ? ' on' : ''}" data-f="${k}" aria-pressed="${filter === k}"><span>${l}</span> <b>${c[k]}</b></button>`).join('');
  // on the way: the parcels not delivered yet, then those marked delivered lately (to undo a wrong tap)
  const shown = rows.filter(o => filter === 'todo' ? !out(o.status) : filter === 'shipped' ? out(o.status) && isToday(o.shipped_at) : filter === 'onway' ? out(o.status) : o.status === filter)
    .sort((a, b) => filter === 'onway' ? Number(a.status === 'delivered') - Number(b.status === 'delivered') || String(a.shipped_at).localeCompare(String(b.shipped_at)) : a.ship_by.localeCompare(b.ship_by) || a.created_at.localeCompare(b.created_at));
  const late = rows.filter(o => !out(o.status) && Date.parse(o.ship_by) < Date.now()).length;
  const l = alang();
  list.innerHTML = (late && filter !== 'shipped' && filter !== 'onway' ? `<p class="st-late" role="status"><b>${late}</b> <span>${late > 1 ? 'orders are late: ship them first' : 'order is late: ship it first'}</span></p>` : '') + (shown.length ? shown.map(o => {
    const isLate = !out(o.status) && Date.parse(o.ship_by) < Date.now();
    return `<article class="st-order st-${o.status}${isLate ? ' st-is-late' : ''}"><header><b class="st-no" data-no-tr>${esc(o.number || '—')}</b><span class="st-pill">${LABEL[o.status]}</span>${o.demo ? '<span class="st-pill st-demo">test Stripe</span>' : ''}<small>${esc(ago(o.created_at))}</small></header>
<p class="st-ship">${isLate ? '<b>LATE</b> · ' : ''}<span>Ship by</span> <b>${esc(when(o.ship_by))}</b> · ${o.method === 'relay' ? 'Relay point' : 'Home delivery'}</p>
<p class="st-dest" data-no-tr>${esc(o.who)} · ${esc(o.postcode)} ${esc(o.city)} · ${esc(o.country)}</p>${out(o.status) ? shipMailLine(o.notice, locale(), 'st-muted st-small') : ''}
<ul class="st-lines">${o.lines.map(x => `<li><img src="/img/sw/${esc(x.sw)}.svg" alt="" width="48" height="48" loading="lazy"><span>${x.design ? `<b>Design ${esc(x.design)}</b>` : ''}${x.colourNo ? ` · <b>Colour no. ${esc(x.colourNo)}</b>` : ''}<i data-no-tr>${esc(x.name[l] || x.name.fr)} — ${esc(x.colour[l] || x.colour.fr)}</i>${x.split && x.unit === 'm' ? '<small>Several pieces accepted</small>' : ''}</span><strong>${esc(len(x.unit, x.qty))}</strong></li>`).join('')}</ul>
<div class="st-act">${nextStep(o.status, filter) ? `<button type="button" class="st-btn st-wide" data-go="${esc(o.id)}" data-to="${nextStep(o.status, filter)}">${GO[o.status]}</button>` : ''}
<button type="button" class="st-btn st-ghost" data-ticket="${esc(o.id)}">Ticket</button>${PREV[o.status] ? `<button type="button" class="st-link" data-go="${esc(o.id)}" data-to="${PREV[o.status]}">Undo</button>` : ''}${o.done_by && o.status !== 'new' ? `<small class="st-muted">${esc(`by ${o.done_by}`)}</small>` : ''}</div></article>`;
  }).join('') : `<p class="st-empty">${filter === 'shipped' ? 'Nothing shipped yet today.' : filter === 'onway' ? 'No parcel on its way.' : 'No order to prepare. New orders appear here by themselves.'}</p>`);
  const up = app.querySelector('[data-updated]');
  if (up) up.textContent = updated ? `Updated ${updated} · every 15 seconds` : '';
}
async function load() {
  if (loading || document.hidden) return;
  loading = true;
  try {
    const j = await api<{ orders: Row[] }>('/api/staff/orders');
    rows = j.orders;
    updated = new Intl.DateTimeFormat(locale(), { hour: '2-digit', minute: '2-digit' }).format(new Date());
    draw();
  } catch (e) {
    const st = (e as { status?: number }).status;
    if (st === 401) { await signOutStaff(); signIn('Your session has ended: sign in again with your code.'); return; }
    const list = app.querySelector<HTMLElement>('[data-list]');
    if (list && !rows.length) list.innerHTML = '<p class="st-note">No connection to the server. It tries again by itself.</p>';
    const up = app.querySelector('[data-updated]'); if (up) up.textContent = 'No connection · trying again…';
  } finally { loading = false; }
}

// ---------- alerts on this phone ----------
async function subscription() { try { return reg ? await reg.pushManager.getSubscription() : null; } catch { return null; } }
async function alertsOff(quiet = false) {
  const sub = await subscription();
  if (!sub) return;
  try { await api('/api/staff/push', { method: 'DELETE', body: { endpoint: sub.endpoint } }); } catch { /* signed out already */ }
  try { await sub.unsubscribe(); } catch { /* gone already */ }
  if (!quiet) void drawAlerts();
}
const keyBytes = (b64: string) => { const s = atob(b64.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((b64.length + 3) % 4)); return Uint8Array.from(s, c => c.charCodeAt(0)); };
async function drawAlerts() {
  const box = app.querySelector<HTMLElement>('[data-alerts]');
  if (!box) return;
  const head = '<h2>Alerts on this phone</h2>';
  if (!pushable()) {
    box.innerHTML = head + (isIos() && !standalone()
      ? '<p>On an iPhone, alerts work once this app is on the Home Screen: tap the Share button, then Add to Home Screen, then open Atelier from the Home Screen. iOS 16.4 or later is needed.</p>'
      : '<p class="st-muted">This browser cannot show alerts. Use Chrome on Android, or Safari on an iPhone with the app on the Home Screen (iOS 16.4 or later).</p>');
    return;
  }
  let key: string | null = null;
  try { key = (await api<{ key: string | null }>('/api/staff/push')).key; } catch { box.innerHTML = `${head}<p class="st-note">No connection to the server.</p>`; return; }
  if (!key) { box.innerHTML = `${head}<p class="st-muted">Alerts are not set up on the server yet. The owner adds two keys once; then this button appears.</p>`; return; }
  if (Notification.permission === 'denied') { box.innerHTML = `${head}<p class="st-note">Alerts are blocked for this app in the phone settings. Allow notifications for this site there, then come back.</p>`; return; }
  const sub = await subscription();
  box.innerHTML = head + (sub
    ? '<p class="st-ok">Alerts are on: new orders and changes made by others reach this phone.</p><p class="st-row"><button type="button" class="st-btn st-ghost" data-push-test>Send a test alert</button><button type="button" class="st-link" data-push-off>Turn alerts off</button></p><p class="st-small st-muted" data-push-out></p>'
    : '<p>Get an alert on this phone when an order arrives or changes. The alert says only the length and the fabric, never a customer’s name or address.</p><button type="button" class="st-btn st-wide" data-push-on>Turn on alerts</button><p class="st-small st-muted" data-push-out></p>');
  const out = () => box.querySelector<HTMLElement>('[data-push-out]')!;
  box.querySelector('[data-push-on]')?.addEventListener('click', async e => {
    const b = e.currentTarget as HTMLButtonElement; b.disabled = true;
    try {
      if (await Notification.requestPermission() !== 'granted') { out().textContent = 'Alerts were not allowed on this phone.'; return; }
      reg = reg || await navigator.serviceWorker.ready;
      const s = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(key!) });
      await api('/api/staff/push', { method: 'POST', body: { endpoint: s.endpoint } });
      await drawAlerts();
    } catch { out().textContent = 'Alerts could not be turned on. Try again in a moment.'; }
    finally { b.disabled = false; }
  });
  box.querySelector('[data-push-off]')?.addEventListener('click', () => void alertsOff());
  box.querySelector('[data-push-test]')?.addEventListener('click', async () => {
    const s = await subscription();
    if (!s) return void drawAlerts();
    try { await api('/api/staff/push/test', { method: 'POST', body: { endpoint: s.endpoint } }); out().textContent = 'Test alert sent: it shows within a few seconds.'; }
    catch (err) { out().textContent = (err as { status?: number }).status === 410 ? 'This phone’s alerts expired: turn them on again.' : 'The test alert could not be sent.'; }
  });
}
function drawInstall() {
  const box = app.querySelector<HTMLElement>('[data-install]');
  if (!box) return;
  const head = '<h2>On the Home Screen</h2>';
  if (standalone()) { box.innerHTML = `${head}<p class="st-ok">Atelier is on this phone’s Home Screen.</p>`; return; }
  if (install) {
    box.innerHTML = `${head}<p>Open the workshop like an app, in one tap.</p><button type="button" class="st-btn st-wide" data-install-go>Add to Home Screen</button>`;
    box.querySelector('[data-install-go]')!.addEventListener('click', async () => { const p = install!; install = null; await p.prompt(); drawInstall(); });
    return;
  }
  box.innerHTML = head + (isIos()
    ? '<p>In Safari: tap the Share button, then Add to Home Screen. Then open Atelier from the Home Screen (needed for alerts on an iPhone, iOS 16.4 or later).</p>'
    : '<p>In Chrome: open the ⋮ menu, then Add to Home screen (or Install app).</p>');
}

function main() {
  const me = staffSession();
  if (!me) return signIn();
  shell(me);
  app.querySelector('[data-tabs]')!.addEventListener('click', e => { const b = (e.target as Element).closest<HTMLElement>('[data-f]'); if (b) { filter = b.dataset.f as Filter; draw(); } });
  app.querySelector('[data-list]')!.addEventListener('click', async e => {
    const el = e.target as HTMLElement, go = el.closest<HTMLButtonElement>('[data-go]'), tk = el.closest<HTMLElement>('[data-ticket]');
    if (go) {
      // a delivery starts the buyer's review invite (e-mailed a day later, so Undo can still withdraw it): carrier's word only
      if (go.dataset.to === 'delivered' && !confirm('Does the carrier show this parcel as delivered? The buyer will receive the invitation to leave a review.')) return;
      go.disabled = true;
      try { await api(`/api/staff/orders/${go.dataset.go}`, { method: 'POST', body: { status: go.dataset.to } }); }
      catch (err) { if ((err as { status?: number }).status === 401) return signIn('Your session has ended: sign in again with your code.'); }
      await load(); return;
    }
    if (tk) { const m = await import('./ticket.ts'), o = rows.find(x => x.id === tk.dataset.ticket); if (o) m.printTickets([m.fromLive(o)]); }
  });
  clearInterval(timer);
  void load();
  timer = window.setInterval(() => void load(), REFRESH);
}

// ---------- start ----------
document.documentElement.lang = alang();
watch(document.body);
document.addEventListener('visibilitychange', () => { if (!document.hidden && staffSession()) void load(); });
window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); install = e as Event & { prompt(): Promise<void> }; drawInstall(); });
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('/equipe/sw.js', { scope: '/equipe/' }).then(r => { reg = r; }).catch(() => { /* no alerts or install on this browser */ });
  // a push arrived while the app is open: refresh now
  navigator.serviceWorker.addEventListener('message', e => { if ((e.data as { type?: string })?.type === 'refresh' && staffSession()) void load(); });
}
void loadValues().then(() => { if (staffSession()) main(); else signIn(); });
