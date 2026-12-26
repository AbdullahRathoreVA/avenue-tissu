// Audience measurement sent to the shop's own server, only after the visitor accepted it (track() checks the consent
// before calling this, and the server ignores anything without the consent marker). One random visit number per tab,
// shared with the chat with Lina, so the owner can see the steps of one visit; the browser forgets it when the tab
// closes. Never an e-mail, a name, a search text, an order number or anything typed: for a fabric, only its name.
import { LABELLED_EVENTS } from '../core/tracking.ts';
import { X_RE } from '../core/xfield.ts';

const SID = 'linore.sid', SEEN = 'linore.visit';
const device = () => { try { return matchMedia('(pointer: coarse)').matches ? (Math.min(screen.width, screen.height) >= 600 ? 'tablet' : 'phone') : 'computer'; } catch { return ''; } };

export function beacon(kind: string, label: string, channel: string, x = '') {
  try {
    let sid = sessionStorage.getItem(SID);
    if (!sid) { sid = crypto.randomUUID().slice(0, 18); sessionStorage.setItem(SID, sid); }
    const first = !sessionStorage.getItem(SEEN);
    if (first) sessionStorage.setItem(SEEN, '1');
    const body = JSON.stringify({ consent: 'analytics', kind, path: location.pathname, label: LABELLED_EVENTS.includes(kind) ? String(label || '').slice(0, 80) : '', first, sid, device: device(), channel, ...(X_RE.test(x) ? { x } : {}) });
    void fetch('/api/analytics/visit', { method: 'POST', keepalive: true, headers: { 'content-type': 'application/json' }, body }).catch(() => {});
  } catch { /* storage blocked: nothing is sent */ }
}
