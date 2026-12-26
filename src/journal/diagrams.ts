// The Journal's diagrams, drawn as inline SVG (no image request, the labels are real text in the page's language).
// Shapes are styled by classes of journal.css; every label is centred on its point, so the drawing reads the same in
// Arabic. Each number shown comes from the calculator or the catalogue (figures.ts).
import type { Env } from './types.ts';
import { jt } from './i18n.ts';
import { estimate, fmtCm, fmtM } from './figures.ts';

const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
const tx = (x: number, y: number, s: string, cls = 'jd-t') => `<text x="${x}" y="${y}" text-anchor="middle" class="${cls}">${esc(s)}</text>`;
/** A dimension line with two ticks. */
const dim = (x1: number, y1: number, x2: number, y2: number) => {
  const v = x1 === x2, t = 4;
  return `<path class="jd-dim" d="M${x1} ${y1}L${x2} ${y2}M${v ? x1 - t : x1} ${v ? y1 : y1 - t}L${v ? x1 + t : x1} ${v ? y1 : y1 + t}M${v ? x2 - t : x2} ${v ? y2 : y2 - t}L${v ? x2 + t : x2} ${v ? y2 : y2 + t}"/>`;
};
const svg = (w: number, h: number, title: string, body: string) =>
  `<svg class="jd" viewBox="0 0 ${w} ${h}" role="img" aria-label="${esc(title)}" xmlns="http://www.w3.org/2000/svg"><title>${esc(title)}</title>${body}</svg>`;

/** A dress cut from fabric folded in half along its length: front and back on the fold, the sleeve cut double. */
function layout(e: Env): string {
  const l = e.lang, grain = (x: number, y: number) => `<path class="jd-grain" d="M${x - 16} ${y}h32M${x - 16} ${y}l5 -3M${x - 16} ${y}l5 3M${x + 16} ${y}l-5 -3M${x + 16} ${y}l-5 3"/>`;
  return svg(340, 196, jt(l, 'd.layout.t'),
    `<rect class="jd-cloth" x="10" y="36" width="320" height="104"/><path class="jd-fold" d="M10 36h320"/>`
    + `<path class="jd-piece" d="M18 36h96v60l-10 34H30l-12 -34z"/>${tx(66, 70, jt(l, 'd.front'))}${grain(66, 92)}`
    + `<path class="jd-piece" d="M122 36h92v60l-10 34h-70l-12 -34z"/>${tx(168, 70, jt(l, 'd.back'))}${grain(168, 92)}`
    + `<path class="jd-piece" d="M224 124c8 -52 26 -78 48 -78s40 26 48 78z"/>${tx(272, 92, jt(l, 'd.sleeve'))}${grain(272, 110)}`
    + tx(170, 28, jt(l, 'd.fold'), 'jd-t jd-s') + tx(170, 154, `${jt(l, 'd.selvedge')} · ${jt(l, 'd.width', { w: fmtCm(e.q.widthCm, l) })}`, 'jd-t jd-s')
    + dim(10, 172, 330, 172) + tx(170, 188, jt(l, 'd.length'), 'jd-t jd-s'));
}
/** Where bust, waist and hips are measured, and the finished length of a skirt or a dress. */
function measure(e: Env): string {
  const l = e.lang, line = (y: number, x1: number, x2: number, word: string) => `<path class="jd-tape" d="M${x1} ${y}H${x2}"/><path class="jd-lead" d="M${x2} ${y}H214"/>${tx(252, y + 4, jt(l, word))}`;
  return svg(300, 250, jt(l, 'd.measure.t'),
    `<path class="jd-form" d="M98 14h24v14c0 8 14 12 30 18c8 3 10 10 8 20l-6 24c-2 10-10 18-12 28c-2 12 8 22 14 36l22 62H42l22 -62c6 -14 16 -24 14 -36c-2 -10 -10 -18 -12 -28l-6 -24c-2 -10 0 -17 8 -20c16 -6 30 -10 30 -18z"/>`
    + line(84, 62, 158, 'd.bust') + line(118, 78, 142, 'd.waist') + line(152, 64, 156, 'd.hips')
    + dim(26, 118, 26, 236) + tx(26, 108, jt(l, 'd.finished'), 'jd-t jd-s'));
}
/** The square test: the same square before and after a wash, with an example of what a shrinking fabric shows. */
function square(e: Env): string {
  const l = e.lang, side = 10, pct = 5, after = side * (100 - pct) / 100;
  return svg(320, 168, jt(l, 'd.square.t'),
    `<rect class="jd-piece" x="24" y="34" width="100" height="100"/>${dim(24, 22, 124, 22)}${tx(74, 14, fmtCm(side, l), 'jd-t jd-s')}${tx(74, 156, jt(l, 'd.before'))}`
    + `<path class="jd-arrow" d="M140 84h36M176 84l-7 -5M176 84l-7 5"/>`
    + `<rect class="jd-ghost" x="194" y="34" width="100" height="100"/><rect class="jd-piece" x="194" y="34" width="${after * 10}" height="${after * 10}"/>${dim(194, 22, 194 + after * 10, 22)}${tx(194 + after * 5, 14, fmtCm(after, l), 'jd-t jd-s')}${tx(244, 156, jt(l, 'd.after'))}`);
}
/** The gathered skirt of the calculator: its panels across the width, and the waistband. */
function skirt(e: Env): string {
  const l = e.lang, step = estimate(e.q, 'skirt').steps.find(s => s.k === 'calc.s.skirt')?.v || {}, n = Number(step.n) || 2, len = Number(step.len) || 0;
  // the panels start at x0, which leaves a margin for the skirt length, written along its own dimension line
  const x0 = 34, pw = n > 1 ? 136 : 280, panels = Array.from({ length: Math.min(n, 2) }, (_, i) => { const x = x0 + i * (pw + 12); return `<rect class="jd-piece" x="${x}" y="30" width="${pw}" height="84"/>${tx(x + pw / 2, 76, jt(l, 'd.panel'))}`; }).join('');
  return svg(340, 176, jt(l, 'd.skirt.t'),
    panels + dim(x0, 20, x0 + pw, 20) + tx(x0 + pw / 2, 12, fmtCm(e.q.widthCm, l), 'jd-t jd-s')
    + (len ? dim(22, 30, 22, 114) + `<text x="13" y="72" text-anchor="middle" transform="rotate(-90 13 72)" class="jd-t jd-s">${esc(fmtCm(len, l))}</text>` : '')
    + `<rect class="jd-piece" x="${x0}" y="138" width="${n > 1 ? 2 * pw + 12 : pw}" height="16"/>${tx(x0 + (n > 1 ? pw + 6 : pw / 2), 170, jt(l, 'd.band'), 'jd-t jd-s')}`);
}
const DIAGRAMS: Record<string, (e: Env) => string> = { layout, measure, square, skirt };
export const hasDiagram = (name: string) => name in DIAGRAMS;
export function diagram(name: string, e: Env): { svg: string; title: string } {
  if (!DIAGRAMS[name]) throw new Error(`journal: unknown diagram "${name}"`);
  return { svg: DIAGRAMS[name](e), title: jt(e.lang, `d.${name}.t`) };
}
