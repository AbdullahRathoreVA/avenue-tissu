// One rulebook for the shop's 3D (round 1 of 27 Dec 2026): every surface that would start WebGL asks here first, so a
// weak device or a visitor who asked to save data gets the same real pictures everywhere, and a capable one the same 3D.
// - 'still': no WebGL anywhere on the site (product bolt, home bolt, dress form, Studio form, the samples' drape): the
//   pictures stay, with no 3D tag; a still phone downloads no 3D module and no tile at the page's load.
// - 'gl': the 3D as built. A bolt that reports a slow start, slow first frames, a lost context or no context at all
//   demotes the rest of the visit (sessionStorage only: nothing is remembered about the device after the tab closes).
// Reduced motion never changes the tier: it is a wish about movement, answered by moves().
// No processor count here: Safari reports capped values, so it would demote good phones.
export type Tier = 'still' | 'gl';
export interface TierEnv { saveData?: boolean; reducedData?: boolean; effectiveType?: string; deviceMemory?: number; /** sessionStorage linore.tier */ stored?: string | null }

/** The rule itself, pure: the stored answer wins (a demotion earlier in the visit, or a test's override), then the signals. */
export const tierOf = (e: TierEnv): Tier =>
  e.stored === 'still' || e.stored === 'gl' ? e.stored
    : e.saveData || e.reducedData || e.effectiveType === 'slow-2g' || e.effectiveType === '2g' || (typeof e.deviceMemory === 'number' && e.deviceMemory < 2) ? 'still' : 'gl';

const KEY = 'linore.tier', WHY = 'linore.tierWhy';
const stored = () => { try { return sessionStorage.getItem(KEY); } catch { return null; } };
let now: Tier | null = null;
/** This visitor's tier, worked out once per page. */
export function tier(): Tier {
  if (now) return now;
  const n = navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string }; deviceMemory?: number };
  let reducedData = false;
  try { reducedData = matchMedia('(prefers-reduced-data: reduce)').matches; } catch { /* an old browser: not asked */ }
  return now = tierOf({ saveData: !!n.connection?.saveData, reducedData, effectiveType: n.connection?.effectiveType, deviceMemory: n.deviceMemory, stored: stored() });
}
/** A test (or the A/B's 3D arm) set linore.tier = 'gl': the 3D runs even on a browser without a graphics card, and is never
 * demoted by its own measurements. */
export const forced = () => stored() === 'gl';
/** No more 3D for the rest of this visit; `why` is kept beside it for whoever looks into a phone that lost its 3D. */
export function demote(why: 'slow' | 'lost' | 'nogl'): void {
  if (forced()) return;
  now = 'still';
  try { sessionStorage.setItem(KEY, 'still'); sessionStorage.setItem(WHY, why); } catch { /* private mode: this page only */ }
}
/** May things move by themselves? (prefers-reduced-motion, asked in one place.) */
export const moves = () => !matchMedia('(prefers-reduced-motion: reduce)').matches;
