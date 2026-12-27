// Back office. On the live site (the production build) every screen reads and writes the shop's server: the owner's and
// the staff's sessions are opened there and every route checks the role. A demo build adds the browser-only demonstration
// pages (client/admin-sandbox.ts, a sandbox copy of a synthetic business); the production build ships none of them.
import type { DB } from '../core/types.ts';
import { emptyDb } from '../core/db.ts';
import { esc, pill, field, formData } from './admin-ui.ts';
import { chats, menuBadge } from './admin-chats.ts';
import { alang, setAlang, loadValues, watch, langSwitch, tr, type ALang } from './admin-i18n.ts';
import { workshop } from './admin-workshop.ts';
import { team, staffCard, TEAM_TITLE } from './admin-team.ts';
import { designEditor, designsPage } from './admin-designs.ts';
import { crmRoute, CRM_PAGES, googleAds } from './admin-crm.ts';
import { bindProducts, loadProducts, productsTop } from './admin-products.ts';
import { citiesPanel, interestedPanel, bindCities, bindInterested } from './admin-visitors.ts';
import { isProd } from './site-mode.ts';
import { STAFF_KEY, api, ownerSignedIn, signOutOwner, signOutStaff, staffSession } from './live.ts';
import { signInAgain } from './admin-session.ts';
import { pushCard, followNotifications } from './admin-push.ts';

export type Role = 'owner' | 'operations' | 'staff';
export type Page = { title: string; html: string; bind?: (root: HTMLElement) => void };
export type Route = (db: DB, role: Role, arg: string) => Page | Promise<Page>;
export const MODS: [string, string, string][] = [
  ['', 'Overview', 'Today'], ['team', TEAM_TITLE, 'Today'], ['help', 'Help', 'Today'],
  ['products', 'Products', 'Catalogue'], ['product/new', 'Add product', 'Catalogue'], ['designs', 'Fabric designs', 'Catalogue'], ['collections', 'Categories and collections', 'Catalogue'], ['offers', 'Offers', 'Catalogue'], ['inventory', 'Inventory', 'Catalogue'],
  ['workshop', 'Workshop (live)', 'Sales'], ['orders', 'Orders', 'Sales'], ['crm', 'Leads and quotes', 'CRM'], ['customers', 'Store customers', 'CRM'], ['marketing', 'E-mail campaigns', 'CRM'], ['reviews', 'Client reviews', 'CRM'], ['chats', 'AI chats', 'Sales'],
  ['suppliers', 'Suppliers', 'Accounts'], ['purchases', 'Purchases', 'Accounts'], ['accounts', 'Monthly accounts', 'Accounts'], ['settle', 'Settlements and month close', 'Accounts'], ['expenses', 'Expenses', 'Accounts'], ['reports', 'Reports', 'Accounts'],
  ['website', 'Website', 'Digital'], ['meta', 'Meta Ads', 'Digital'], ['google-ads', 'Google Ads', 'Digital'], ['analytics', 'Visitors and analytics', 'Digital'], ['search', 'SEO and GEO', 'Digital'], ['translations', 'Translations', 'Digital'],
  ['ai', 'AI and approvals', 'System'], ['settings', 'Settings', 'System'], ['security', 'Security and audit log', 'System'],
];
// AI chats, leads, reviews, visitors and staff codes are the owner's: the server opens them only to the owner session
const ACCESS: Record<Role, string[]> = {
  owner: MODS.map(m => m[0]),
  operations: ['', 'help', 'workshop', 'products', 'product/new', 'collections', 'offers', 'inventory', 'orders', 'customers', 'suppliers', 'purchases', 'accounts', 'settle', 'expenses', 'reports', 'ai'],
  staff: ['', 'help', 'workshop', 'orders', 'inventory'],
};
// ---------- CRM (WS4): Lead finder and Interested visitors join the CRM group, in the order the owner works ----------
{
  const order = ['crm', 'finder', 'marketing', 'visitors', 'reviews', 'customers'], at = MODS.findIndex(m => m[2] === 'CRM');
  const items = [...MODS.filter(m => m[2] === 'CRM'), ...([['finder', 'Lead finder', 'CRM'], ['visitors', 'Interested visitors', 'CRM']] as [string, string, string][]).filter(x => !MODS.some(m => m[0] === x[0]))];
  items.sort((a, b) => (order.indexOf(a[0]) + 1 || 99) - (order.indexOf(b[0]) + 1 || 99));
  MODS.splice(0, MODS.length, ...MODS.slice(0, at), ...items, ...MODS.slice(at).filter(m => m[2] !== 'CRM'));
  for (const id of ['finder', 'visitors']) if (!ACCESS.owner.includes(id)) ACCESS.owner.push(id);
}
export const ROLE_LABEL: Record<Role, string> = { owner: 'Owner · IT and digital', operations: 'Operations · stock, suppliers, accounts', staff: 'Staff · orders and stock' };
// a session is the owner's or a staff member's, opened on the server with their own code (live). The browser-only
// demonstration session has had no sign-in code since 5 Dec 2026; only the browser journeys still set one directly.
type Session = { role: Role; name: string; at: number; live?: boolean; owner?: boolean };
const ALIAS: Record<string, string> = { design: 'designs', product: 'products', order: 'orders', customer: 'customers', supplier: 'suppliers' };
export const can = (role: Role, mod: string) => ACCESS[role].includes(mod === 'product/new' ? mod : ALIAS[mod] || mod);
export const seesCost = (role: Role) => role !== 'staff';
const app = document.getElementById('admin')!;
const realCatalogue = document.documentElement.dataset.catalogue === 'real';
// the live back office (a production build, or the catalogue preview): server data only, never the browser sandbox
const live = isProd() || realCatalogue;
// a demo build's browser-only pages: never loaded, nor shipped, on the live site (scripts/build.ts DEMO_ONLY)
const sandbox = () => import('./admin-sandbox.ts');
let flash = '', flashUntil = 0;
export const say = (msg: string, ok = true) => { flash = `<p class="flash ${ok ? 'ok' : 'bad'}" role="status">${esc(msg)}</p>`; flashUntil = Date.now() + 1500; };
export const session = () => { try { const s = JSON.parse(sessionStorage.getItem('linore.admin') || 'null') as Session | null; if (live && !s?.live) return null; if (s?.live && !s.owner && !staffSession()) return null; return s && (s.owner || Date.now() - s.at < 30 * 60_000) ? s : null; } catch { return null; } };
export async function act(fn: (db: DB) => void | string, ok = 'Saved.') {
  try { const r = await (await sandbox()).tx(db => fn(db)); say(typeof r === 'string' ? r : ok); }
  catch (e) { say(`${(e as Error).message}`, false); }
  await render();
}

// ---------- routes ----------
// the server's pages register below (delivery and printing, ledgers, payments, order archive); a demo build adds the sandbox's (admin-sandbox.ts)
const routes: Record<string, Route> = {};
// FR | EN: the choice is kept in this browser; French by default on a French browser
function bindLang() {
  document.title = tr('Avenue Tissu · Back office');
  app.querySelectorAll<HTMLButtonElement>('[data-alang]').forEach(b => b.addEventListener('click', async () => { setAlang(b.dataset.alang as ALang); await loadValues(); render(); }));
}
let renderId = 0, loginNote = '';
export async function render() {
  const id = ++renderId, s = session();
  if (!s) return login();
  if (s.owner && !await ownerSignedIn()) {
    if (id === renderId) { sessionStorage.removeItem('linore.admin'); loginNote = 'Your session has ended. Sign in again to continue.'; login(); }
    return;
  }
  s.at = Date.now(); sessionStorage.setItem('linore.admin', JSON.stringify(s));
  const sb = live ? null : await sandbox();
  const db = sb ? await sb.demoDb() : emptyDb();
  if (s.live && !s.owner && !location.hash.replace(/^#\/?/, '')) history.replaceState(null, '', '#/workshop');
  const hash = location.hash.replace(/^#\/?/, ''), [mod, ...rest] = hash.split('/');
  const key = hash === 'product/new' || routes[hash] || sb?.routes[hash] ? hash : mod;
  const allowed = can(s.role, key || '');
  let page: Page = !allowed ? { title: 'Not available for this role', html: `<p>This area belongs to another role. ${pill(ROLE_LABEL[s.role], 'muted')}</p>` }
    : key === 'chats' ? await chats(!!s.owner, rest[0] || '', sb?.demoChats(db))
    : key === 'team' ? team(!!s.owner, live)
    : key === 'help' ? (await import('./admin-help.ts')).helpPage(!!s.live)
    : key === 'items' ? await (await import('./admin-items.ts')).itemsPage(db, !!s.owner, live)
    : key === 'product-view' ? (s.owner ? await (await import('./admin-product-view.ts')).productViewPage().catch(() => ({ title: 'Product view', html: '<p>The product view could not be opened.</p>' })) : { title: 'Product view', html: signInAgain('owner') })
    : key === 'reviews' ? await (await import('./admin-reviews.ts')).reviewsPage(!!s.owner)
    : key === 'workshop' ? workshop(!!s.live)
    : CRM_PAGES.includes(key) || (key === 'marketing' && s.owner) ? await crmRoute(key, rest, !!s.owner)
    : key === 'google-ads' ? (s.live && s.owner ? adsPage('google-ads', googleAds()) : googleAds())
    : key === 'analytics' ? (sb ? sb.analytics(db, !!s.owner) : visitorsPage(!!s.owner))
    : key === 'inventory' ? (sb ? await sb.inventory(db, s.role, rest.join('/'), !!s.owner) : await stockPage(!!s.owner))
    : key === 'products' && !sb ? await serverProducts()
    : key === 'designs' ? (s.owner ? await designsPage() : { title: 'Fabric designs', html: signInAgain('owner') })
    : s.owner && (key === 'product/new' && !location.hash.includes('?') || key === 'design') ? await designEditor(key === 'design' ? rest[0] || '' : '').catch(() => ({ title: 'Fabric designs', html: '<p>The fabric draft could not be opened.</p>' }))
    : await (routes[key] || sb?.routes[key] || sb?.routes[''] || home)(db, s.role, rest.join('/'));
  // the owner's Overview starts with what happens now and the quickest way to add a staff member
  if (allowed && !key && s.role === 'owner') page = withLive(page, !!s.owner);
  // « Notifications de commandes sur ce téléphone » (admin-push.ts): on everyone's Overview, and on the staff's landing page
  if (allowed && s.live && (!key || (key === 'workshop' && !s.owner))) page = withPush(page, !!s.owner);
  if (id !== renderId) return;
  const groups = [...new Set(MODS.map(m => m[2]))];
  app.className = 'admin';
  app.innerHTML = `<aside class="side"><a class="brand" href="#/"><b>Avenue Tissu</b><span>Back office</span></a><button type="button" class="nav-toggle" aria-expanded="false" aria-controls="side-nav">Menu</button><nav id="side-nav">${groups.map(g => {
    const items = MODS.filter(m => m[2] === g && can(s.role, m[0]));
    return items.length ? `<p>${g}</p><ul>${items.map(([id, label]) => `<li><a href="#/${id}"${key === id || (id && key.startsWith(id.split('/')[0]) && id !== 'product/new' && key !== 'product/new') ? ' aria-current="page"' : ''}>${esc(label)}</a></li>`).join('')}</ul>` : '';
  }).join('')}</nav></aside>
<div class="main"><header class="top"><div>${sb ? `<span class="demo">${sb.badge(db)}</span>` : realCatalogue && !isProd() ? '<span class="demo">Catalogue preview · orders closed</span>' : ''}</div><div class="who">${langSwitch()}${s.live ? `<span class="me">You are: <b>${esc(s.name)}</b> · ${esc(ROLE_LABEL[s.role])}</span>` : `<label>View as <select data-role>${(Object.keys(ROLE_LABEL) as Role[]).map(r => `<option value="${r}"${r === s.role ? ' selected' : ''}>${ROLE_LABEL[r]}</option>`).join('')}</select></label>`}<a href="/" target="_blank" rel="noopener">Shop ↗</a><button type="button" data-logout>Sign out</button></div></header>
<main><h1>${esc(page.title)}</h1>${flash}${page.html}</main></div>`;
  if (Date.now() > flashUntil) flash = '';
  bindLang();
  const side = app.querySelector<HTMLElement>('.side')!, tog = side.querySelector<HTMLButtonElement>('.nav-toggle')!;
  tog.addEventListener('click', () => { const open = side.classList.toggle('open'); tog.setAttribute('aria-expanded', String(open)); });
  side.querySelector('nav')!.addEventListener('click', e => { if ((e.target as HTMLElement).closest('a')) { side.classList.remove('open'); tog.setAttribute('aria-expanded', 'false'); } });
  app.querySelector('[data-logout]')!.addEventListener('click', async () => { if (sb) await sb.audit(s.name, 'admin.signout', s.role, '', s.role); sessionStorage.removeItem('linore.admin'); if (s.owner) { try { await signOutOwner(); } catch { sessionStorage.setItem('linore.admin', JSON.stringify(s)); say('The server could not sign you out.', false); } } else if (s.live) await signOutStaff(); render(); });
  app.querySelector<HTMLSelectElement>('[data-role]')?.addEventListener('change', async e => { const role = (e.target as HTMLSelectElement).value as Role; if (sb) await sb.audit(s.name, 'admin.role_view', role, 'demo role switch', s.role); sessionStorage.setItem('linore.admin', JSON.stringify({ ...s, role })); render(); });
  const main = app.querySelector('main')!;
  main.addEventListener('change', e => { const s = (e.target as HTMLElement).closest<HTMLSelectElement>('select[data-route-prefix]'); if (s) location.hash = s.dataset.routePrefix + (s.value ? '?m=' + encodeURIComponent(s.value) : ''); });
  page.bind?.(main);
  // how many website visitors are waiting for a person, on the AI chats entry (the owner's live session only)
  if (s.owner) void menuBadge();
}
/** The live Overview: the owner's live panel and staff card come first (withLive); the team's pages for everyone else. */
function home(_db: DB, role: Role): Page {
  return { title: 'Overview', html: role === 'owner' ? '' : `<p class="actions"><a class="btn" href="#/workshop">Workshop (live)</a><a class="btn ghost" href="#/print">Print station</a><a class="btn ghost" href="#/items">Item numbers</a></p>` };
}
/** Products on the live back office: the shop's real fabrics, their item numbers and the shop settings (the server's). */
async function serverProducts(): Promise<Page> {
  const shop = await loadProducts(!!session()?.owner);
  return { title: `Products (${shop.real.length})`, html: productsTop(shop), bind: r => bindProducts(r, shop, []) };
}
/** Inventory on the live back office: the owner's stock as the server keeps it (admin-stock.ts). */
async function stockPage(liveOwner: boolean): Promise<Page> {
  return { title: 'Inventory', html: liveOwner ? await (await import('./admin-stock.ts')).realStock() : signInAgain('owner') };
}
/** Visitors and analytics on the live back office: visits by city and the interested visitors (measured with consent,
 * kept by the server) and this device's team switch. No synthetic figure (owner, 18 Dec 2026). */
function visitorsPage(liveOwner: boolean): Page {
  const team = JSON.parse(localStorage.getItem('linore.team') || 'false');
  return { title: 'Visitors and analytics', html: `${citiesPanel()}${interestedPanel()}
<section class="panel"><h2>This device</h2><label class="chk"><input type="checkbox" data-team${team ? ' checked' : ''}> This is a team device: exclude my visits from the numbers</label></section>`,
    bind: r => {
      r.querySelector<HTMLInputElement>('[data-team]')!.addEventListener('change', e => { localStorage.setItem('linore.team', JSON.stringify((e.target as HTMLInputElement).checked)); say('Saved.'); });
      bindCities(r, liveOwner); bindInterested(r, liveOwner);
    } };
}
/** The order notifications card at the end of a page (the device in hand, the devices that receive them, a test). */
function withPush(page: Page, owner: boolean): Page {
  return { ...page, html: `${page.html}<section data-push-card class="panel push-card"></section>`, bind: root => { page.bind?.(root); const box = root.querySelector<HTMLElement>('[data-push-card]'); if (box) void pushCard(box, owner); } };
}
/** The owner's Overview: the live panel and the "Add a staff member" card before the usual cards. */
function withLive(page: Page, liveOwner: boolean): Page {
  return { ...page, html: `${liveOwner ? '<div data-live-panel></div>' : `<section class="panel gate"><p>Live data (visitors now, new chats, workshop orders and leads) and staff codes show here after you sign in with the owner code.</p><p><button type="button" class="btn ghost" data-account-signin>Sign in again</button></p></section>`}${liveOwner ? '<div data-staff-card></div>' : ''}${page.html}`,
    bind: root => {
      page.bind?.(root);
      const live = root.querySelector<HTMLElement>('[data-live-panel]'), card = root.querySelector<HTMLElement>('[data-staff-card]');
      if (live) void import('./admin-live.ts').then(m => m.livePanel(live));
      if (card) staffCard(card, liveOwner);
    } };
}
// "Sign in again" (on any page, in any dialog): back to the sign-in card, on the same page once signed in
document.addEventListener('click', e => {
  if (!(e.target as Element).closest?.('[data-account-signin]')) return;
  sessionStorage.removeItem('linore.admin'); void signOutStaff();
  loginNote = 'Sign in with your code.'; void render();
});
function login() {
  app.className = 'admin login';
  app.innerHTML = `${langSwitch()}<form class="login-card" data-login><h1>Avenue Tissu back office</h1>
${loginNote ? `<p class="login-note" role="status">${esc(loginNote)}</p>` : ''}${field('pin', 'Your personal code', '', 'password', 'autocomplete="current-password" maxlength="256" required')}
<button class="btn">Sign in</button><p class="err" data-err role="alert"></p></form>`;
  bindLang();
  if (loginNote) { loginNote = ''; app.querySelector<HTMLInputElement>('input[name=pin]')?.focus(); }
  const err = (m: string) => { app.querySelector('[data-err]')!.textContent = m; };
  app.querySelector<HTMLFormElement>('[data-login]')!.addEventListener('submit', async e => {
    e.preventDefault();
    const form = e.target as HTMLFormElement, f = formData(form), code = f.get('pin').trim(), pin = code.replace(/\s/g, '');
    const submit = form.querySelector('button')!;
    const fails = Number(sessionStorage.getItem('linore.fails') || 0);
    if (fails >= 5) { err('Too many attempts: wait a minute.'); setTimeout(() => sessionStorage.removeItem('linore.fails'), 60_000); return; }
    // No demonstration code since 5 Dec 2026 (Abdullah's order): the owner's private code opens the owner session on the
    // server, a six-digit code signs a staff member in, and every other code (2026 included) is refused there.
    submit.disabled = true;
    try {
      if (!/^\d{6}$/.test(pin)) {
        await api('/api/admin/session', { method: 'POST', body: { pin: code } }, true);
        await signOutStaff();
        sessionStorage.setItem('linore.admin', JSON.stringify({ role: 'owner', name: 'Owner', at: Date.now(), live: true, owner: true }));
        return render();
      }
      const r = await fetch('/api/staff/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ pin }) });
      const j = await r.json().catch(() => ({})) as { token?: string; name?: string; role?: string; expires?: string };
      if (r.status === 429) return err('Too many tries: wait 15 minutes.');
      if (!r.ok || !j.token) { sessionStorage.setItem('linore.fails', String(fails + 1)); return err('Wrong PIN.'); }
      localStorage.setItem(STAFF_KEY, JSON.stringify(j));
      const role: Role = j.role === 'operations' ? 'operations' : 'staff';
      sessionStorage.setItem('linore.admin', JSON.stringify({ role, name: j.name, at: Date.now(), live: true }));
      if (!live) await (await sandbox()).audit(j.name || role, 'admin.signin', role, 'personal code', role);
      location.hash = '#/workshop';
      render();
    } catch (e) {
      const status = (e as { status?: number }).status, msg = (e as Error).message;
      err(status === 429 ? (/paused/.test(msg) ? 'Too many wrong owner codes today: the short owner PIN is paused until midnight (UTC). The long owner key still works.' : 'Too many tries: wait 15 minutes.') : status === 401 ? 'Wrong PIN.' : 'No connection to the server.');
    } finally { submit.disabled = false; }
  });
}

window.addEventListener('hashchange', () => render());
// a tap on an order notification while the back office is open goes to that order (admin-sw.ts posts its address)
followNotifications();
// a demo build's browser pages ring here when a new order is placed in this browser's demo shop (admin-sandbox.ts)
if (!live) void sandbox().then(m => m.start());

// ---------- delivery and printing: print station, hand-over scan, delivery prices, the team's alerts ----------
import { DELIVERY_MODS, DELIVERY_ACCESS, DELIVERY_ROUTES, watchDelivery } from './admin-delivery.ts';
MODS.push(...DELIVERY_MODS);
for (const [id] of DELIVERY_MODS) if (!ACCESS.owner.includes(id)) ACCESS.owner.push(id);
ACCESS.operations.push(...DELIVERY_ACCESS.operations);
ACCESS.staff.push(...DELIVERY_ACCESS.staff);
for (const [k, page] of Object.entries(DELIVERY_ROUTES)) routes[k] = () => page();
watchDelivery();
// ---------- end of delivery and printing ----------
// ---------- invoices and ledgers (Omega A5 to A7): numbered invoices, the owner's account, sales and VAT; the owner only ----------
import { ACCOUNTS_MODS, ACCOUNTS_ROUTES, adsPage } from './admin-accounts.ts';
{
  // in the Money group, before the sandbox books
  const at = MODS.findIndex(m => m[2] === 'Money');
  MODS.splice(at < 0 ? MODS.length : at, 0, ...ACCOUNTS_MODS);
  for (const [id] of ACCOUNTS_MODS) if (!ACCESS.owner.includes(id)) ACCESS.owner.push(id);
  for (const [k, page] of Object.entries(ACCOUNTS_ROUTES)) routes[k] = () => page();
}
// ---------- end of invoices and ledgers ----------
// ---------- card payments (Stripe): paid, refunded, disputed; the owner only (src/client/admin-payments.ts) ----------
import { PAYMENTS_MODS, PAYMENTS_ROUTES } from './admin-payments.ts';
{
  const at = MODS.findIndex(m => m[2] === 'Money');
  MODS.splice(at < 0 ? MODS.length : at, 0, ...PAYMENTS_MODS);
  for (const [id] of PAYMENTS_MODS) if (!ACCESS.owner.includes(id)) ACCESS.owner.push(id);
  for (const [k, page] of Object.entries(PAYMENTS_ROUTES)) routes[k] = () => page();
}
// ---------- end of card payments ----------
// ---------- the order archive (L213-1): orders of 120 € or more kept until 10 years after delivery; the owner only ----------
import { ARCHIVE_MODS, ARCHIVE_ROUTES } from './admin-archive.ts';
{
  // right after Payments, in the Money group; never given to the operations or staff roles
  const at = MODS.findIndex(m => m[0] === 'payments');
  MODS.splice(at < 0 ? MODS.length : at + 1, 0, ...ARCHIVE_MODS);
  for (const [id] of ARCHIVE_MODS) if (!ACCESS.owner.includes(id)) ACCESS.owner.push(id);
  for (const [k, page] of Object.entries(ARCHIVE_ROUTES)) routes[k] = () => page();
}
// ---------- end of the order archive ----------
// ---------- sent e-mails (worker/order-mail.ts): every e-mail the shop sent or holds about an order; the owner only ----------
import { MAILS_MODS, MAILS_ROUTES } from './admin-mails.ts';
{
  // right after the order archive, in the Money group; never given to the operations or staff roles
  const at = MODS.findIndex(m => m[0] === 'archive');
  MODS.splice(at < 0 ? MODS.length : at + 1, 0, ...MAILS_MODS);
  for (const [id] of MAILS_MODS) if (!ACCESS.owner.includes(id)) ACCESS.owner.push(id);
  for (const [k, page] of Object.entries(MAILS_ROUTES)) routes[k] = () => page();
}
// ---------- end of sent e-mails ----------
// ---------- item numbers (owner's point 5): one list of every product and colour, right after Products; every role ----------
{
  const at = MODS.findIndex(m => m[0] === 'products');
  MODS.splice(at + 1, 0, ['items', 'Item numbers', 'Catalogue']);
  for (const r of ['owner', 'operations', 'staff'] as Role[]) if (!ACCESS[r].includes('items')) ACCESS[r].push('items');
}
// product view (release 10 Dec 2026): family, material, colours with pictures, private cost, prices and visit counts; the owner only
{
  const at = MODS.findIndex(m => m[0] === 'items');
  MODS.splice(at + 1, 0, ['product-view', 'Product view', 'Catalogue']);
  if (!ACCESS.owner.includes('product-view')) ACCESS.owner.push('product-view');
}
// ---------- end of item numbers ----------
// the live back office lists the server's pages only (owner, 18 Dec 2026: nothing simulated); the browser books, orders,
// customers, offers, website, settings, security, Meta, SEO, translations and approvals pages belong to a demo build
if (live) {
  const SANDBOX_PAGES = ['orders', 'customers', 'suppliers', 'purchases', 'accounts', 'settle', 'expenses', 'reports', 'offers', 'collections', 'website', 'meta', 'search', 'translations', 'ai', 'settings', 'security'];
  const keep = (id: string) => !SANDBOX_PAGES.includes(id);
  MODS.splice(0, MODS.length, ...MODS.filter(m => keep(m[0])));
  ACCESS.owner = ACCESS.owner.filter(keep);
  ACCESS.operations = ACCESS.operations.filter(id => keep(id) && id !== 'inventory' && id !== 'product/new');
  ACCESS.staff = ACCESS.staff.filter(id => keep(id) && id !== 'inventory');
  // Digital → Meta Ads above Google Ads (Abdullah, 20 Dec 2026): each ad noted there is an expense in the ledger (admin-accounts.ts)
  const atGoogle = MODS.findIndex(m => m[0] === 'google-ads');
  MODS.splice(atGoogle < 0 ? MODS.length : atGoogle, 0, ['meta-ads', 'Meta Ads', 'Digital']);
  if (!ACCESS.owner.includes('meta-ads')) ACCESS.owner.push('meta-ads');
  routes['meta-ads'] = () => adsPage('meta-ads');
}
document.documentElement.lang = alang();
watch(document.body);
localStorage.removeItem('linore.ownerKey');
void Promise.all([loadValues(), !session() && ownerSignedIn().then(owner => {
  if (owner) sessionStorage.setItem('linore.admin', JSON.stringify({ role: 'owner', name: 'Owner', at: Date.now(), live: true, owner: true }));
})]).finally(() => render());
