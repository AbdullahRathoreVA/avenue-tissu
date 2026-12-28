// The Overview's live panel (owner only): what is happening on the website now, read from the server every 30
// seconds and paused while the tab is hidden. Real data only: when nothing happened, it says so; a part the server
// cannot read yet (no chat, order or lead table) says "not available" instead of showing zero.
import { esc, num, spark } from './admin-ui.ts';
import { locale } from './admin-i18n.ts';
import { api } from './live.ts';
import { failure } from './admin-session.ts';
import { countryName, flag } from './admin-visitors.ts';
/** The next milestone alert (1,000, then every ten times more) above a total. */
export const nextMilestone = (n: number) => { let m = 1000; while (m <= n) m *= 10; return m; };

type Live = {
  at: string;
  visitors: { now: number; last24: number; pages: { path: string; n: number }[]; cities: { country: string; city: string; n: number }[]; perMinute: number[]; totals?: { visits: number; pageViews: number } };
  chats: { last30: number; last24: number; latest: { at: string; q: string; country: string; lang: string; messages: number }[] } | null;
  orders: { last24: number; demo24: number; open: number; latest: { number: string; created_at: string; status: string; demo: number } | null } | null;
  leads: { today: number; waiting: number } | null;
  reviews: number | null;
};
const REFRESH = 30_000;
const hm = (iso: string) => { try { return new Intl.DateTimeFormat(locale(), { hour: '2-digit', minute: '2-digit' }).format(new Date(iso)); } catch { return iso.slice(11, 16); } };
const card = (href: string, label: string, value: string, sub: string, extra = '') => `<div class="live-card">${href ? `<a href="${href}">${esc(label)}</a>` : `<span>${esc(label)}</span>`}<strong>${value}</strong>${sub}${extra}</div>`;
const na = '<small class="muted">Not available yet.</small>';

function draw(d: Live) {
  const v = d.visitors;
  const pages = v.pages.length ? `<ol class="live-list">${v.pages.map(p => `<li><code data-no-tr>${esc(p.path)}</code><b>${num(p.n)}</b></li>`).join('')}</ol>` : '<p class="muted small">No page viewed in the last 30 minutes.</p>';
  const cities = v.cities.length ? `<ol class="live-list">${v.cities.map(c => `<li>${flag(c.country)}<span data-no-tr>${esc(c.city)}</span><small>${esc(countryName(c.country))}</small><b>${num(c.n)}</b></li>`).join('')}</ol>` : '<p class="muted small">No city in the last 30 minutes.</p>';
  const chats = d.chats, orders = d.orders, leads = d.leads;
  return `<div class="live-grid">
${card('#/analytics', 'Visitors, last 30 minutes', num(v.now), `<small><span>${num(v.last24)}</span> <span>in the last 24 hours</span></small>${v.totals ? `<small class="live-totals"><span>${num(v.totals.visits)}</span> <span>visits</span> · <span>${num(v.totals.pageViews)}</span> <span>page views since the start</span> · <span>next alert at</span> <span>${num(nextMilestone(Math.min(v.totals.visits, v.totals.pageViews)))}</span></small>` : ''}`, `<div class="live-spark" title="Visitors per minute">${spark(v.perMinute, 300, 36)}</div>`)}
<div class="live-card wide"><span>Pages viewed now</span>${pages}</div>
<div class="live-card wide"><span>Where they are</span>${cities}</div>
${card('#/chats', 'New chats, last 30 minutes', chats ? num(chats.last30) : '—', chats ? `<small><span>${num(chats.last24)}</span> <span>in the last 24 hours</span></small>` : na,
    chats?.latest.length ? `<ul class="live-chats">${chats.latest.map(c => `<li><time>${esc(hm(c.at))}</time>${c.country ? flag(c.country) : ''}<span data-no-tr>${esc(c.q)}</span></li>`).join('')}</ul>` : chats ? '<p class="muted small">No chat in the last 24 hours.</p>' : '')}
${card('#/workshop', 'Workshop orders, last 24 hours', orders ? num(orders.last24) : '—', orders ? `<small><span>${num(orders.open)}</span> <span>still to prepare or ship</span></small>${orders.demo24 ? `<small class="muted"><span>${num(orders.demo24)}</span> <span>Stripe test orders (no money)</span></small>` : ''}` : na,
    orders?.latest ? `<p class="muted small"><span>Latest:</span> <b data-no-tr>${esc(orders.latest.number || '—')}</b> <span>at</span> ${esc(hm(orders.latest.created_at))}</p>` : orders ? '<p class="muted small">No order yet.</p>' : '')}
${card('#/crm', 'New leads today', leads ? num(leads.today) : '—', leads ? `<small><span>${num(leads.waiting)}</span> <span>waiting for a first answer</span></small>` : na)}
${card('#/reviews', 'Reviews waiting', d.reviews === null ? '—' : num(d.reviews), d.reviews === null ? na : '<small>to publish or hide</small>')}
</div>`;
}

/** Start the live panel inside `box`; it stops by itself when the page changes. */
export function livePanel(box: HTMLElement) {
  box.innerHTML = `<section class="panel live" aria-labelledby="live-h"><header class="live-head"><h2 id="live-h"><span class="live-dot" aria-hidden="true"></span>Live now</h2><small class="muted" data-live-state>Loading…</small></header>
<div data-live-body aria-live="off"></div><p class="muted small">Visitors are counted only when they accepted audience measurement in the shop, so the real number is higher. The panel refreshes every 30 seconds and pauses while this tab is hidden.</p></section>`;
  const body = box.querySelector<HTMLElement>('[data-live-body]')!, state = box.querySelector<HTMLElement>('[data-live-state]')!;
  let timer = 0, busy = false;
  const stop = () => { clearInterval(timer); document.removeEventListener('visibilitychange', onVis); };
  const tick = async () => {
    if (!document.body.contains(box)) return stop();
    if (document.hidden) { state.textContent = 'Paused while this tab is hidden'; return; }
    if (busy) return;
    busy = true;
    try {
      const d = await api<Live>('/api/admin/live');
      body.innerHTML = draw(d);
      state.innerHTML = `<span>Updated</span> <time data-no-tr>${esc(new Intl.DateTimeFormat(locale(), { hour: '2-digit', minute: '2-digit', second: '2-digit' }).format(new Date()))}</time> <span>· every 30 seconds</span>`;
    } catch (e) {
      body.innerHTML = failure(e, 'The live data could not be loaded. It will try again in 30 seconds.');
      state.textContent = '';
      if ((e as { status?: number }).status === 401) stop();
    } finally { busy = false; }
  };
  const onVis = () => { if (!document.hidden) void tick(); else state.textContent = 'Paused while this tab is hidden'; };
  document.addEventListener('visibilitychange', onVis);
  timer = window.setInterval(() => void tick(), REFRESH);
  void tick();
}
