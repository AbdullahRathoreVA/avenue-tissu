// Every length and amount of the Journal. An article never types a figure: it writes a placeholder such as
// {buy:dress:M} or {cost:skirt}, and the value is computed here at build time from src/core/calculator.ts (the same
// function the shop's calculator page runs) and from the price, width and cutting rule of the real fabrics in the
// catalogue. tests/journal.test.ts recomputes every figure of every built page and compares.
import type { Lang, ProductPublic } from '../core/types.ts';
import { calculate, type CalcInput, type CalcResult } from '../core/calculator.ts';
import { lineTotal, money, meterFormat } from '../core/money.ts';
import { LANGS } from '../core/i18n.ts';
import type { Quality, Size } from './types.ts';
import { SIZES } from './types.ts';
import { PRINTS, findPrint, realFabrics } from './prints.ts';

/** What the Journal says when the catalogue holds no real fabric (a build with samples only): the first collection's
 * confirmed facts. With real fabrics in the catalogue the values are read from them. */
const FALLBACK: Quality = { widthCm: 110, priceMinor: 300, minCm: 100, incCm: 100, fromCatalogue: false };
const most = <T,>(xs: T[]): T | undefined => { const n = new Map<T, number>(); for (const x of xs) n.set(x, (n.get(x) || 0) + 1); return [...n].sort((a, b) => b[1] - a[1])[0]?.[0]; };
export function qualityOf(products: ProductPublic[]): Quality {
  const real = realFabrics(products).filter(p => p.widthCm > 0 && p.priceMinor > 0);
  if (!real.length) return FALLBACK;
  return { widthCm: most(real.map(p => p.widthCm))!, priceMinor: most(real.map(p => p.priceMinor))!, minCm: most(real.map(p => p.minCm))!, incCm: most(real.map(p => p.incCm))!, fromCatalogue: true };
}

/** The projects an article may quote. Each is a set of inputs of the shop's calculator (its page offers the same choices). */
export const PRESETS: Record<string, Omit<CalcInput, 'fabricWidthCm'>> = {
  dress: { project: 'dress' },
  'dress-sl': { project: 'dress', sleeves: false },
  'dress-short': { project: 'dress', garmentLength: 'short' },
  'dress-midi': { project: 'dress', garmentLength: 'midi' },
  'dress-maxi': { project: 'dress', garmentLength: 'maxi' },
  top: { project: 'top' },
  'top-sl': { project: 'top', sleeves: false },
  trousers: { project: 'trousers' },
  skirt: { project: 'skirt' },
  'skirt-short': { project: 'skirt', lengthCm: 45 },
  'skirt-midi': { project: 'skirt', lengthCm: 75 },
  'skirt-long': { project: 'skirt', lengthCm: 90 },
};
export const isSize = (s: string | undefined): s is Size => !!s && (SIZES as string[]).includes(s);
/** The calculator's answer for a preset at the quality's width. A gathered skirt has no size (it is cut from the waist). */
export function estimate(q: Quality, preset: string, size?: string): CalcResult {
  const p = PRESETS[preset];
  if (!p) throw new Error(`journal: unknown project "${preset}"`);
  if (size && !isSize(size)) throw new Error(`journal: unknown size "${size}"`);
  const r = calculate({ ...p, fabricWidthCm: q.widthCm, ...(p.project !== 'skirt' && size ? { garmentSize: size as Size } : {}) });
  // the length to buy is what the shop cuts: whole metres since 4 Dec 2026 (the catalogue's step), rounded up
  return { ...r, buyCm: Math.max(q.minCm, Math.ceil(r.buyCm / q.incCm) * q.incCm) };
}
/** The largest waist (cm) for which the gathered skirt of the calculator still needs the same number of widths as its default. */
export function skirtWaistMax(q: Quality): number {
  const base = calculate({ ...PRESETS.skirt, fabricWidthCm: q.widthCm }).buyCm;
  let w = 72;
  while (w < 200 && calculate({ ...PRESETS.skirt, fabricWidthCm: q.widthCm, waistCm: w + 1 }).buyCm === base) w++;
  return w;
}
export const costOf = (q: Quality, cm: number) => lineTotal(q.priceMinor, 'm', cm);

const intl = (l: Lang) => LANGS[l].intl;
const unit = (l: Lang, u: string, digits = 2) => new Intl.NumberFormat(intl(l), { style: 'unit', unit: u, maximumFractionDigits: digits });
export const fmtM = (cm: number, l: Lang) => meterFormat(intl(l)).format(cm / 100);
export const fmtCm = (cm: number, l: Lang) => unit(l, 'centimeter', 1).format(cm);
export const fmtEur = (minor: number, l: Lang) => money(minor, 'EUR', intl(l));
export const fmtRange = (a: number, b: number, l: Lang) => a === b ? fmtM(a, l) : meterFormat(intl(l)).formatRange(a / 100, b / 100);
const fmtN = (n: number, l: Lang) => new Intl.NumberFormat(intl(l), { maximumFractionDigits: 1 }).format(n);

export interface FigureCtx { q: Quality; lang: Lang; products: ProductPublic[] }
/** `computed` figures come from the calculator or the catalogue (the test recomputes them); the others only format a
 * number of the text itself (a seam allowance, a wash temperature) so every language writes it the right way. */
export interface Figure { text: string; computed: boolean }
/** The value of one placeholder, in the page's language. Throws on an unknown key: a typo must fail the build. */
export function figure(key: string, f: FigureCtx): Figure {
  const [name, a, b] = key.split(':'), { q, lang: l } = f;
  const num = (s: string | undefined) => { const n = Number(s); if (!s || !Number.isFinite(n)) throw new Error(`journal: bad number in {${key}}`); return n; };
  const calc = (text: string): Figure => ({ text, computed: true }), lit = (text: string): Figure => ({ text, computed: false });
  switch (name) {
    case 'price': return calc(fmtEur(q.priceMinor, l));
    case 'width': return calc(fmtCm(q.widthCm, l));
    case 'halfwidth': return calc(fmtCm(q.widthCm / 2, l));
    case 'min': return calc(fmtM(q.minCm, l));
    case 'inc': return calc(q.incCm >= 100 ? fmtM(q.incCm, l) : fmtCm(q.incCm, l));
    case 'mincost': return calc(fmtEur(costOf(q, q.minCm), l));
    case 'buy': return calc(fmtM(estimate(q, a, b).buyCm, l));
    case 'low': return calc(fmtM(estimate(q, a, b).lowCm, l));
    case 'range': { const r = estimate(q, a, b); return calc(fmtRange(r.lowCm, r.highCm, l)); }
    case 'cost': return calc(fmtEur(costOf(q, estimate(q, a, b).buyCm), l));
    // the price of a cut: whole metres only, as the shop cuts them (core/cut.ts); a price under a metre would be one no
    // basket can give (fix round 6: « 0,6 m, soit 2,25 € », « une marge de 20 cm coûte 0,75 € »)
    case 'costm': { const cm = num(a); if (cm % 100) throw new Error(`journal: {${key}} prices a cut that is not a whole metre; the shop cuts whole metres`); return calc(fmtEur(costOf(q, cm), l)); }
    case 'waistmax': return calc(fmtCm(skirtWaistMax(q), l));
    case 'count': {
      const found = PRINTS.map(d => findPrint(f.products, d.key)).filter(x => !!x);
      if (a === 'prints') return calc(fmtN(found.length || realFabrics(f.products).length, l));
      if (a === 'colours' && b) { const p = findPrint(f.products, b); if (!p) throw new Error(`journal: {${key}} names a print that is not in the catalogue`); return calc(fmtN(p.p.variants.length, l)); }
      if (a === 'colours') return calc(fmtN(realFabrics(f.products).reduce((n, p) => n + p.variants.length, 0), l));
      break;
    }
    // a share of a length: {part:300:5} is 5 % of 3 m, written in cm (the shrinkage example of the care article)
    case 'part': return lit(fmtCm(num(a) * num(b) / 100, l));
    case 'less': return lit(fmtCm(num(a) * (100 - num(b)) / 100, l));
    case 'm': return lit(fmtM(num(a), l));
    case 'cm': return lit(fmtCm(num(a), l));
    case 'mm': return lit(unit(l, 'millimeter', 1).format(num(a)));
    case 'pct': return lit(new Intl.NumberFormat(intl(l), { style: 'percent', maximumFractionDigits: 1 }).format(num(a) / 100));
    case 'deg': return lit(unit(l, 'celsius', 0).format(num(a)));
    case 'n': return lit(fmtN(num(a), l));
  }
  throw new Error(`journal: unknown figure {${key}}`);
}
/** The keys the test recomputes: what a `data-fig` attribute may hold. */
export const FIGURE_RE = /\{([a-z]+(?::[\w.-]+){0,2})\}/g;
