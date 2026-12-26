// How the checkout's last step pays (final test, 22 Dec 2026). Before, the page asked the shop's state with a 3-second
// limit and, with no answer, showed the order request: on a slow line a shopper could not pay by card although card
// payment was open, and the server's refusal of that request (409 « card ») only reloaded the page into the same wait.
// The rule now: the server's answer decides; with no answer the real shop shows card payment, because the server decides
// again at the pay step (it refuses a request while card payment is open, and says so when card payment is closed), and
// what it said there is kept for the reload.
export type PayMode = 'live' | 'test' | null;
const mode = (s?: { checkout?: unknown } | null): PayMode => s?.checkout === 'live' || s?.checkout === 'test' ? s.checkout : null;
export function decidePayMode(o: { answer: { checkout?: unknown } | null; production: boolean; forced?: string | null; remembered?: { checkout?: unknown } | null }): PayMode {
  if (o.answer) return mode(o.answer);
  if (o.forced === 'request') return null;
  if (o.forced === 'card') return mode(o.remembered) || 'live';
  return o.production ? mode(o.remembered) || 'live' : mode(o.remembered);
}
