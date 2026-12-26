// Fabric quantity estimates. Home projects are geometry (exact for the inputs given); garments are
// rule-of-thumb ranges, because real needs depend on the sewing pattern, size and cutting layout.
export type Project = 'curtains' | 'cushions' | 'tablecloth' | 'skirt' | 'tote' | 'dress' | 'top' | 'trousers' | 'jacket';
/** The projects the shop's calculator offers: clothing only (the curtain, cushion, tablecloth and bag estimates stay in this module, unused by the page). */
export const PROJECTS: Project[] = ['dress', 'top', 'trousers', 'skirt', 'jacket'];
export interface CalcInput {
  project: Project; fabricWidthCm: number; repeatCm?: number; directional?: boolean; fibre?: string; prewash?: boolean; marginPct?: number;
  railWidthCm?: number; dropCm?: number; fullness?: number; panels?: number;
  size?: number; count?: number; tableL?: number; tableW?: number; overhang?: number;
  waistCm?: number; lengthCm?: number; gather?: number;
  garmentSize?: 'S' | 'M' | 'L' | 'XL' | 'XXL'; garmentLength?: 'short' | 'knee' | 'midi' | 'maxi'; sleeves?: boolean;
}
export interface Step { k: string; v: Record<string, string | number> }
export interface CalcResult { lowCm: number; highCm: number; buyCm: number; exact: boolean; steps: Step[] }

const up10 = (n: number) => Math.ceil(n / 10) * 10;
const upTo = (n: number, step: number) => (step > 0 ? Math.ceil(n / step) * step : n);
export const SHRINK: Record<string, number> = { cotton: 0.04, linen: 0.05, viscose: 0.05, wool: 0.03, silk: 0.02, jersey: 0.04 };
const GARMENT: Record<string, [number, number]> = { dress: [230, 260], top: [120, 150], trousers: [210, 240], jacket: [170, 200], skirt: [110, 140] };
const SIZE = { S: 1, M: 1, L: 1.1, XL: 1.2, XXL: 1.3 };
const LENGTH = { short: -30, knee: 0, midi: 35, maxi: 70 };
const SKIRT_WAIST = { S: 66, M: 72, L: 80, XL: 90, XXL: 100 };

export function calculate(i: CalcInput): CalcResult {
  const W = Math.max(40, i.fabricWidthCm || 140), R = i.repeatCm || 0, steps: Step[] = [];
  let low = 0, high = 0, exact = true;
  switch (i.project) {
    case 'curtains': {
      const rail = i.railWidthCm || 200, drop = i.dropCm || 250, full = i.fullness || 2, panels = Math.max(1, i.panels || 2);
      if (W >= 270 && drop + 30 <= W) {
        low = high = up10(rail * full + 20);
        steps.push({ k: 'calc.s.railroad', v: { rail, full, w: W } });
      } else {
        const widths = Math.ceil(Math.ceil(rail * full / (W - 8)) / panels) * panels;
        const cut = upTo(drop + 30, R);
        low = high = widths * cut;
        steps.push({ k: 'calc.s.widths', v: { rail, full, w: W, n: widths } }, { k: 'calc.s.cut', v: { drop, hems: 30, cut } });
        if (R) steps.push({ k: 'calc.s.repeat', v: { r: R } });
      }
      break;
    }
    case 'cushions': {
      const S = (i.size || 45) + 3, n = Math.max(1, i.count || 2), per = Math.max(1, Math.floor(W / S));
      const fronts = Math.ceil(n / per) * (upTo(S, R)), h = Math.ceil(S / 2) + 12, backs = Math.ceil((2 * n) / per) * h;
      low = high = fronts + backs;
      steps.push({ k: 'calc.s.cushion', v: { s: S, per, h } });
      break;
    }
    case 'tablecloth': {
      const o = i.overhang ?? 25, L = (i.tableL || 180) + 2 * o + 4, Wd = (i.tableW || 90) + 2 * o + 4;
      const lengths = Wd <= W ? 1 : Wd <= 2 * W - 6 ? 2 : 3;
      low = high = lengths * upTo(L, R);
      steps.push({ k: 'calc.s.table', v: { l: L, w: Wd, n: lengths } });
      break;
    }
    case 'skirt': {
      // a gathered skirt: the waist typed, else the usual waist of the size asked for (M when none)
      const waist = i.waistCm || SKIRT_WAIST[i.garmentSize || 'M'], g = i.gather || 1.8, len = (i.lengthCm || 60) + 7;
      const panels = Math.ceil((waist * g) / (W - 3));
      low = high = panels * upTo(len, R) + 10;
      steps.push({ k: 'calc.s.skirt', v: { waist, g, n: panels, len } });
      break;
    }
    case 'tote': {
      const piece = 43, across = 2 * piece <= W ? 1 : 2;
      low = high = across * piece + (W >= 60 ? 10 : 60);
      steps.push({ k: 'calc.s.tote', v: {} });
      break;
    }
    default: {
      exact = false;
      const [a, b] = GARMENT[i.project] || [200, 240];
      const lenAdj = i.project === 'dress' ? LENGTH[i.garmentLength || 'knee'] : 0;
      const sleeveAdj = (i.project === 'dress' || i.project === 'top') && i.sleeves === false ? -30 : 0;
      const wf = W <= 115 ? 1.35 : W < 140 ? 1.15 : W >= 160 ? 0.95 : 1;
      const sf = SIZE[i.garmentSize || 'M'];
      low = (a + lenAdj + sleeveAdj) * sf * wf; high = (b + lenAdj + sleeveAdj) * sf * wf;
      steps.push({ k: 'calc.s.garment', v: { w: W, size: i.garmentSize || 'M' } });
      if (R >= 15) { low += 2 * R; high += 2 * R; steps.push({ k: 'calc.s.repeat', v: { r: R } }); }
    }
  }
  if (i.directional) { low *= 1.1; high *= 1.1; steps.push({ k: 'calc.s.directional', v: {} }); }
  const sh = i.prewash ? SHRINK[i.fibre || ''] || 0 : 0;
  if (sh) { low *= 1 + sh; high *= 1 + sh; steps.push({ k: 'calc.s.shrink', v: { pct: Math.round(sh * 100) } }); }
  const m = (i.marginPct || 0) / 100;
  if (m) { low *= 1 + m; high *= 1 + m; steps.push({ k: 'calc.s.margin', v: { pct: i.marginPct! } }); }
  return { lowCm: up10(low), highCm: up10(high), buyCm: up10(high), exact, steps };
}
/** Rule of thumb used by the assistant when it only knows the project and the fabric width. */
export function quickEstimate(use: string, widthCm: number): CalcResult | null {
  const map: Record<string, Project> = { dress: 'dress', top: 'top', trousers: 'trousers', skirt: 'skirt', coat: 'jacket', curtains: 'curtains', cushions: 'cushions', tablecloth: 'tablecloth', bags: 'tote' };
  const p = map[use];
  return p ? calculate({ project: p, fabricWidthCm: widthCm }) : null;
}
