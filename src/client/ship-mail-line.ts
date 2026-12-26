// One line on the team's screens (print station, hand-over, workshop, staff app) about an order's shipping e-mail
// (worker/ship-notice.ts): waiting until when (or for the tracking number, or for the mail password), sent when, failed
// and why, no e-mail address on the order, or not sent. Written in English, each phrase in its own element, so the back
// office dictionary (src/client/admin-fr.ts) gives the French; the time and a mail server's own words stay as they are
// (data-no-tr). The address itself never reaches these screens.
export type NoticeView = { state: string; until?: string; tracking?: boolean; mailer?: boolean; error?: string | null; sentAt?: string | null; sentTracking?: boolean; unconfirmed?: boolean };
/** Reasons the shop itself writes (translated); any other text is a mail server's own words, shown as written. */
const OWN = new Set(['This address cannot be used in an e-mail.', 'Interrupted while sending.']);
const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
const say = (s: string) => `<span>${esc(s)}</span>`;
const reason = (e: string) => (OWN.has(e) ? say(e) : `<span data-no-tr>${esc(e)}</span>`);

/** The line, or '' for an order without a shipping e-mail (a demo order, or not handed over). `loc`: the date locale. */
export function shipMailLine(n: NoticeView | null | undefined, loc: string, cls = 'muted small'): string {
  if (!n) return '';
  const at = (iso: string | null | undefined) => {
    const d = new Date(String(iso || ''));
    return Number.isNaN(d.getTime()) ? '' : `<time data-no-tr datetime="${esc(d.toISOString())}">${esc(new Intl.DateTimeFormat(loc, { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(d))}</time>`;
  };
  const parts: string[] = [];
  if (n.state === 'waiting') {
    if (n.mailer === false) parts.push(say('waiting for the mail password'));
    else parts.push(say(n.tracking ? 'waiting until' : 'waiting for the tracking number until'), at(n.until));
    if (n.error) parts.push(say('last try:'), reason(n.error));
  } else if (n.state === 'sending') parts.push(say('being sent'));
  else if (n.state === 'sent') {
    parts.push(say('sent on'), at(n.sentAt));
    if (n.sentTracking === false) parts.push(say('(no tracking number)'));
    if (n.unconfirmed) parts.push(say('(Zoho did not confirm: check the Sent folder of the support mailbox)'));
  } else if (n.state === 'failed') parts.push(say('failed:'), reason(n.error || ''));
  else if (n.state === 'no-email') parts.push(say('no e-mail address on this order'));
  else if (n.state === 'expired') parts.push(say('not sent: more than 7 days after the hand-over'));
  else return '';
  return `<p class="ship-mail ${esc(cls)}">${say('Shipping e-mail:')} ${parts.filter(Boolean).join(' ')}</p>`;
}
