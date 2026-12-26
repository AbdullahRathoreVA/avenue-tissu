// Advertising economics: is a campaign paying for itself after the cost of the fabric, shipping,
// packaging, payment fees and expected refunds? All inputs are assumptions until real data exists.
export interface Economics {
  aovGrossMinor: number; vatBp: number; cogsPct: number; shippingChargedMinor: number; shippingCostMinor: number;
  packagingMinor: number; feeBp: number; feeFixedMinor: number; refundRatePct: number;
}
export function unitEconomics(e: Economics) {
  const net = Math.round(e.aovGrossMinor * 10000 / (10000 + e.vatBp));
  const shipNet = Math.round(e.shippingChargedMinor * 10000 / (10000 + e.vatBp));
  const cogs = Math.round(net * e.cogsPct / 100);
  const fees = Math.round((e.aovGrossMinor + e.shippingChargedMinor) * e.feeBp / 10000) + e.feeFixedMinor;
  const refunds = Math.round(net * e.refundRatePct / 100);
  const contribution = net + shipNet - cogs - e.shippingCostMinor - e.packagingMinor - fees - refunds;
  return {
    netRevenueMinor: net, cogsMinor: cogs, feesMinor: fees, refundsMinor: refunds, contributionMinor: contribution,
    contributionPct: net ? Math.round(contribution * 1000 / net) / 10 : 0,
    breakEvenCacMinor: Math.max(0, contribution),
    breakEvenRoas: contribution > 0 ? Math.round((net / contribution) * 100) / 100 : Infinity,
  };
}
export interface Funnel { cpmMinor: number; ctrPct: number; cvrPct: number }
export const ASSUMPTIONS: Record<'pessimistic' | 'moderate' | 'optimistic', Funnel> = {
  pessimistic: { cpmMinor: 900, ctrPct: 0.8, cvrPct: 0.8 },
  moderate: { cpmMinor: 650, ctrPct: 1.2, cvrPct: 1.5 },
  optimistic: { cpmMinor: 450, ctrPct: 1.8, cvrPct: 2.5 },
};
/** Meta's delivery system needs roughly 50 optimisation events per ad set per week to leave the learning phase. */
export const LEARNING_EVENTS_PER_WEEK = 50;
export function scenario(budgetMinor: number, days: number, f: Funnel, e: Economics) {
  const u = unitEconomics(e);
  const impressions = Math.round(budgetMinor / f.cpmMinor * 1000);
  const clicks = Math.round(impressions * f.ctrPct / 100);
  const orders = Math.round(clicks * f.cvrPct / 100 * 10) / 10;
  const revenueNet = Math.round(orders * u.netRevenueMinor);
  const contributionAfterAds = Math.round(orders * u.contributionMinor - budgetMinor);
  const weeklyPurchases = orders / Math.max(1, days / 7);
  return {
    impressions, clicks, orders, revenueNetMinor: revenueNet, roas: budgetMinor ? Math.round(revenueNet / budgetMinor * 100) / 100 : 0,
    cacMinor: orders ? Math.round(budgetMinor / orders) : Infinity, contributionAfterAdsMinor: contributionAfterAds,
    profitable: contributionAfterAds > 0,
    enoughForPurchaseOptimisation: weeklyPurchases >= LEARNING_EVENTS_PER_WEEK,
    weeklyPurchases: Math.round(weeklyPurchases * 10) / 10,
  };
}
