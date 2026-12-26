// Delivery at checkout: the owner's price table and free-delivery rule as the server publishes them
// (/api/delivery/config, cached a minute), or La Poste's public prices built into the shop when the server cannot be
// reached (the static preview, a network failure). The server prices every order again with its own table when the order
// arrives; the bill printed in the workshop carries the server's figure, so the two only differ if the owner changed the
// table during the visit (the parcel is then flagged for a check).
import { parisDay } from '../core/pricing.ts';
import { DEFAULT_DELIVERY, cleanPublic, basketDelivery, onSale, SERVICES, type PublicDelivery, type BasketLine, type DeliveryOption } from '../core/shipping.ts';
import { MARKETS } from '../config/markets.ts';

let pending: Promise<PublicDelivery> | null = null;
/** The shop's delivery configuration, fetched once per page. */
export function deliveryConfig(): Promise<PublicDelivery> {
  return pending ||= (async () => {
    const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), 3000);
    try {
      const r = await fetch('/api/delivery/config', { signal: ctl.signal });
      if (!r.ok || !(r.headers.get('content-type') || '').includes('json')) return DEFAULT_DELIVERY;
      return cleanPublic(await r.json(), MARKETS.filter(m => m.active).map(m => m.country));
    } catch { return DEFAULT_DELIVERY; } finally { clearTimeout(timer); }
  })();
}

type Product = { id: string; unit: 'm' | 'piece'; gsm?: number; widthCm?: number; priceMinor: number; compareAtMinor?: number; offer?: unknown };
type Priced = { ok: boolean; lines: { productId: string; qty: number; unitPriceMinor: number; totalMinor: number; onSale?: boolean }[] };
/** The basket's lines as delivery needs them: weight facts from the public catalogue, today's price from the priced cart;
 * a line counts as on sale when the priced cart says so, or when its price is under the catalogue's full price. */
export function basketLines(priced: Priced, products: Product[]): BasketLine[] {
  return priced.lines.map(l => {
    const p = products.find(x => x.id === l.productId);
    const sale = l.onSale ?? (!!p && (onSale(p) || l.unitPriceMinor < p.priceMinor));
    return { unit: p?.unit === 'piece' ? 'piece' : 'm', qty: l.qty, gsm: p?.gsm || undefined, widthCm: p?.widthCm || undefined, totalMinor: l.totalMinor, onSale: sale };
  });
}
/** The options offered at checkout for a destination, cheapest first, and what the shop shows about free delivery. */
export function checkoutOptions(cfg: PublicDelivery, lines: BasketLine[], country: string, postcode: string, ok: boolean, day = parisDay()) {
  const d = basketDelivery(lines, { country, postcode }, day, cfg, ok);
  const options = [...d.options].sort((a, b) => a.regularMinor - b.regularMinor || SERVICES.indexOf(a.service) - SERVICES.indexOf(b.service));
  const covered = cfg.settings.free.on && cfg.settings.free.thresholdMinor > 0 && cfg.settings.free.countries.includes(country.toUpperCase());
  return { ...d, options, free: covered ? { thresholdMinor: cfg.settings.free.thresholdMinor, rule: cfg.settings.free.rule || 'full-price-lines' } : null };
}
/** The working days shown beside a service: the market's own delay for that service, or its home delivery delay. */
export function daysOf(country: string, o: Pick<DeliveryOption, 'service'>): [number, number] | null {
  const m = MARKETS.find(x => x.country === country);
  const hit = m?.methods.find(x => x.id === o.service) || m?.methods.find(x => x.id === 'home') || m?.methods[0];
  return hit ? hit.days : null;
}
/** What the shop sends with the order so the workshop can print its address label and bill, and buy the carrier's label
 * (first and last name apart, and the e-mail for the carrier's delivery notices): kept on the server for the owner, the
 * operations team and the print station only, never shown on the TV or in the lists staff see, erased after the hand-over. */
export function parcelPayload(shipTo: { name: string; address: string; phone: string; first?: string; last?: string }, o: { shippingMinor: number; totalMinor: number; email?: string }, key = crypto.randomUUID()) {
  return { name: shipTo.name.slice(0, 80), ...(shipTo.first ? { nameFirst: shipTo.first.slice(0, 60) } : {}), ...(shipTo.last ? { nameLast: shipTo.last.slice(0, 60) } : {}),
    ...(o.email ? { email: o.email.slice(0, 120) } : {}), address: shipTo.address.slice(0, 120), phone: shipTo.phone.slice(0, 30), key, shipMinor: o.shippingMinor, totalMinor: o.totalMinor };
}
