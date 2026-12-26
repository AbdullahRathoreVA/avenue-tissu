import type { Roll, Costing } from './types.ts';

/** Length (or pieces) that can still be sold from a roll. Quarantined, damaged and returned stock never counts. */
export const free = (r: Roll): number =>
  r.status === 'available' || r.status === 'remnant' ? Math.max(0, r.remainingCm - r.reservedCm) : 0;
export const rollsOf = (rolls: Roll[], productId: string, variantId: string): Roll[] =>
  rolls.filter(r => r.productId === productId && r.variantId === variantId);
export const maxPiece = (rolls: Roll[]): number => rolls.reduce((m, r) => Math.max(m, free(r)), 0);
export const totalFree = (rolls: Roll[]): number => rolls.reduce((s, r) => s + free(r), 0);

export type Pick = { rollId: string; qty: number };
export type Allocation = { ok: true; picks: Pick[] } | { ok: false; reason: 'insufficient' | 'no_continuous'; max: number; total: number };

/**
 * Choose where to cut. One continuous piece is always preferred: best fit (smallest roll that is long
 * enough, which keeps long rolls for long cuts) or the oldest roll first under FIFO. Only when the
 * customer accepted several pieces may the cut be spread over rolls. Two 1 m remnants never make a 2 m cut.
 */
export function allocate(rolls: Roll[], qty: number, opts: { split: boolean; costing: Costing }): Allocation {
  const c = rolls.filter(r => free(r) > 0);
  const total = totalFree(c), max = maxPiece(c);
  const fits = c.filter(r => free(r) >= qty);
  if (fits.length) {
    fits.sort(opts.costing === 'fifo'
      ? (a, b) => a.receivedAt.localeCompare(b.receivedAt) || free(a) - free(b)
      : (a, b) => free(a) - free(b) || a.receivedAt.localeCompare(b.receivedAt));
    return { ok: true, picks: [{ rollId: fits[0].id, qty }] };
  }
  if (!opts.split || total < qty) return { ok: false, reason: total < qty ? 'insufficient' : 'no_continuous', max, total };
  const picks: Pick[] = [];
  let need = qty;
  for (const r of [...c].sort((a, b) => free(b) - free(a))) {
    const take = Math.min(free(r), need);
    picks.push({ rollId: r.id, qty: take });
    need -= take;
    if (!need) break;
  }
  return { ok: true, picks };
}

/** Cost of a set of picks in minor units (costPerM is per metre, or per piece when perPiece). */
export function costOf(rolls: Roll[], picks: Pick[], perPiece: boolean): number {
  let sum = 0;
  for (const p of picks) {
    const r = rolls.find(x => x.id === p.rollId);
    if (!r) throw new Error(`roll ${p.rollId} missing`);
    sum += Math.round(perPiece ? p.qty * r.costPerM : (p.qty * r.costPerM) / 100);
  }
  return sum;
}

/** Perpetual weighted average: after a receipt every sellable roll of the variant carries the average cost. */
export function reaverage(rolls: Roll[]): void {
  const live = rolls.filter(r => r.remainingCm > 0 && r.status !== 'returned' && r.status !== 'damaged');
  const qty = live.reduce((s, r) => s + r.remainingCm, 0);
  if (!qty) return;
  const value = live.reduce((s, r) => s + r.remainingCm * r.costPerM, 0);
  const avg = value / qty;
  for (const r of live) r.costPerM = Math.round(avg * 10000) / 10000;
}

/** Stock value at cost, in minor units. */
export function stockValue(rolls: Roll[], perPiece: (r: Roll) => boolean): number {
  return rolls.reduce((s, r) => (r.status === 'returned' || r.status === 'damaged') ? s
    : s + Math.round(perPiece(r) ? r.remainingCm * r.costPerM : (r.remainingCm * r.costPerM) / 100), 0);
}
