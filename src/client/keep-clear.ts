// Fix round 1 (end test, 4 Dec 2026, problems 4, 5 and 10): the corner chip of the season and the advisor's corner button
// step aside while they would cover something the visitor uses: the home model panel's arrows, dots, name, price and
// button, and the product page's colours, length, delivery ticket and add button. The same rule as the product gallery's
// (client/gallery.ts keepClear, which stays as it is), with its own class so the two never fight over one element. They
// come back as soon as the zone has scrolled away; they keep their place and work as before everywhere else. Part C (4 Dec):
// a product card's name and price in the fabric lists too (.card-body), seen covered at 390 px on /fr/tissus/.
// second pass: the language suggestion (« Français? ») sat over the home panel's arrows on an Arabic page in a French browser
// third pass: the Blog's buy box (the old [data-jr-buy] matched nothing) and the product page's « Une question sur ce tissu ? »
// link, which the advisor's button covered at 390 px
// fix round 6 (5 Dec 2026): the fabric lists' filter column, which the timer covered from 960 to 1459 px wide; the column
// leaves the timer room once it sticks (styles/site.css), so the timer steps aside only on the first screen
export const FLOATERS = '.ev-timer, .concierge-launch, .suggest-lang';
// final test (22 Dec 2026, owner's point 1, his iPhone recording of 20 Dec): product cards are no longer a zone. In a fabric list
// a card's name and price pass under the corner on every row, so the timer and the advisor's button went out and came
// back all the way down the page: « it blinks ». They now stay where they are while a list scrolls; they still step
// aside from what a visitor taps or types in (the panel's controls, the buy block, the filters).
// viewer test (28 Dec 2026): in the basket the advisor's round button covered the parcel row (« 1 kg »): the delivery row,
// the parcel bar and each line's length buttons are zones too
export const ZONES = '.mp-nav, .mp-info, .mp-real, .buy .colours, .buy .qty, .at-ticket, .buy-actions, .at-ask, .pdp-studio, .s3-buy, .j-buy-cw, .j-buy-calc, .j-buy-add, .filters, .at-ship, .at-parcel, .at-qty';

const hits = (a: DOMRect, b: DOMRect) => a.width > 0 && b.width > 0 && a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;

/** Watch the page: each floater gets `off-zone` while its box meets a zone that is on screen. */
export function keepClear(doc: Document = document, zones = ZONES): () => void {
  let raf = 0, zs: HTMLElement[] | null = null, fs: HTMLElement[] = [], at = 0;
  const check = () => {
    raf = 0;
    // final test (23 Dec 2026): the page is searched for its zones and floaters when it changes, not on every scroll frame
    // (on a list of 132 cards that search was a quarter of each frame on a slow phone); a short life covers late arrivals
    const t = performance.now();
    if (!zs || t - at > 1500) { zs = [...doc.querySelectorAll<HTMLElement>(zones)]; fs = [...doc.querySelectorAll<HTMLElement>(FLOATERS)]; at = t; }
    if (!fs.length) return;
    const boxes = zs.map(z => z.getBoundingClientRect()).filter(r => r.bottom > 0 && r.top < innerHeight && r.height > 0);
    for (const el of fs) {
      const r = el.getBoundingClientRect();
      // the countdown in a Blog article's top strip is part of the strip: it never steps aside
      el.classList.toggle('off-zone', !el.hidden && !el.classList.contains('in-strip') && boxes.some(z => hits(r, z)));
    }
  };
  const queue = () => { if (!raf) raf = requestAnimationFrame(check); };
  addEventListener('scroll', queue, { passive: true });
  addEventListener('resize', queue);
  // the chip arrives late, the buy bar comes and goes (body classes has-timer, has-buybar) and moves the advisor
  const mo = new MutationObserver(() => { zs = null; queue(); });
  mo.observe(doc.body, { attributes: true, attributeFilter: ['class'], childList: true });
  doc.addEventListener('transitionend', e => { if ((e.target as Element).matches?.(FLOATERS)) queue(); });
  queue();
  return queue;
}
