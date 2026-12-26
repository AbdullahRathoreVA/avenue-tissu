// The logo drawn from its own SVG on the printed papers: transforms, inherited styles, gradients as their average
// colour, opacity as a PDF graphics state, the even-odd rule, text in a standard font, and the mark fitted by what it
// draws. The shop's current logo (core/logo.ts) goes through it whole.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Pdf, parsePath } from '../src/core/pdf.ts';
import { readSvg, drawSvg, transform, color, mul } from '../src/core/svg-pdf.ts';
import { horizontal, symbolOnly, wordmarkOnly, LIGHT, DARK, MONO_BLACK } from '../src/core/logo.ts';

const stream = (pdf: string) => /stream\n([\s\S]*?)\nendstream/.exec(pdf)![1];

test('paths: relative and absolute commands, quadratic curves as cubic ones, H and V as lines', () => {
  assert.deepEqual(parsePath('m10 10h5v5l-5 0z'), [{ op: 'M', pts: [10, 10] }, { op: 'L', pts: [15, 10] }, { op: 'L', pts: [15, 15] }, { op: 'L', pts: [10, 15] }, { op: 'Z', pts: [] }]);
  const q = parsePath('M0 0Q3 3 6 0');
  assert.deepEqual(q[1], { op: 'C', pts: [2, 2, 4, 2, 6, 0] });
  // numbers run together the way path optimisers write them
  assert.deepEqual(parsePath('M.5.5l1-1').map(s => s.pts), [[0.5, 0.5], [1.5, -0.5]]);
  assert.throws(() => parsePath('M0 0A5 5 0 0 1 10 10'), /unsupported/);
});

test('transforms and colours', () => {
  assert.deepEqual(transform('translate(10 20) scale(2)'), [2, 0, 0, 2, 10, 20]);
  assert.deepEqual(transform('scale(2) translate(10 20)'), [2, 0, 0, 2, 20, 40]);
  const r = transform('rotate(90)');
  assert.ok(Math.abs(r[0]) < 1e-9 && Math.abs(r[1] - 1) < 1e-9 && Math.abs(r[2] + 1) < 1e-9);
  assert.deepEqual(mul([1, 0, 0, 1, 5, 5], [2, 0, 0, 2, 0, 0]), [2, 0, 0, 2, 5, 5]);
  assert.deepEqual(color('#fff'), [1, 1, 1]);
  assert.deepEqual(color('#336699')!.map(v => Math.round(v * 255)), [51, 102, 153]);
  assert.equal(color('none'), null);
  assert.deepEqual(color('rgb(255, 0, 0)'), [1, 0, 0]);
});

test('an SVG: groups pass their style and transform on, a gradient is its average colour, the box is what is drawn', () => {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 500 500"><title>Mark</title>
<defs><linearGradient id="g"><stop offset="0" stop-color="#000"/><stop offset="1" stop-color="#ffffff"/></linearGradient></defs>
<g transform="translate(100 100)" fill="#ff0000" opacity=".5"><path d="M0 0h100v50H0z"/><path fill="url(#g)" fill-rule="evenodd" d="M0 60h100v40H0zM10 70h20v20H10z"/></g>
<g fill="none" stroke="#000" stroke-width="10"><path d="M300 300C300 400 400 400 400 300"/></g>
<text x="100" y="480" font-family="Georgia, serif" font-size="40" textLength="200">Name</text></svg>`;
  const s = readSvg(svg);
  assert.equal(s.items.length, 4);
  assert.deepEqual(s.grads.get('g'), [0.5, 0.5, 0.5]);
  const [x, y, w, h] = s.box!;
  // left edge 100 (the rectangles and the text), top 100; the stroked curve bulges to y = 375 plus half its width
  assert.equal(x, 100); assert.equal(y, 100);
  assert.ok(Math.abs(x + w - 405) < 1e-9, `right ${x + w}`);
  assert.ok(Math.abs(y + h - 488) < 1e-9, `bottom ${y + h}`);
  // drawn into 61 × 77.6 mm (half the box's size in user units): scale 0.2
  const p = new Pdf('t').page(100, 100);
  const got = drawSvg(p, svg, 0, 0, 61, 77.6, { align: 'left', valign: 'top' })!;
  assert.ok(Math.abs(got.w - 61) < 1e-6 && Math.abs(got.h - 77.6) < 1e-6);
  const pdf = p.toString(), ops = stream(pdf);
  assert.match(pdf, /\/ExtGState \d+ 0 R/);
  assert.match(pdf, /\/GA1 << \/ca 0\.5 \/CA 0\.5 >>/);
  assert.match(ops, /q \/GA1 gs 1 0 0 rg [^Q]* f Q/, 'the red rectangle at half opacity');
  assert.match(ops, /0\.5 0\.5 0\.5 rg [^Q]* f\* Q/, 'the gradient as its average grey, with its hole');
  assert.match(ops, /0 0 0 RG [\d.]+ w [^\n]* c S/, 'the stroked curve');
  assert.match(ops, /\/F3 [\d.]+ Tf 2 Tr [\d.]+ Tz/, 'the serif text in Times, set to its length');
  // one ink for a thermal printer
  const m = new Pdf('m').page(100, 100);
  drawSvg(m, svg, 0, 0, 61, 77.6, { mono: [0, 0, 0] });
  assert.ok(!/1 0 0 rg|0\.5 0\.5 0\.5 rg/.test(stream(m.toString())));
  // an SVG that draws nothing draws nothing
  assert.equal(drawSvg(new Pdf('e').page(10, 10), '<svg viewBox="0 0 10 10"><path fill="none" d="M0 0h5"/></svg>', 0, 0, 10, 10), null);
});

test('the shop\'s own logo goes through whole: light, dark and one-ink versions, symbol and wordmark', () => {
  for (const c of [LIGHT, DARK, MONO_BLACK]) {
    for (const svg of [horizontal(c), symbolOnly(c), wordmarkOnly(c)]) {
      const s = readSvg(svg);
      assert.ok(s.items.length > 0 && s.box && s.box[2] > 0 && s.box[3] > 0, svg.slice(0, 80));
      const p = new Pdf('logo').page(100, 40);
      const d = drawSvg(p, svg, 5, 5, 90, 30)!;
      assert.ok(d.w <= 90 + 1e-6 && d.h <= 30 + 1e-6 && (Math.abs(d.w - 90) < 1e-6 || Math.abs(d.h - 30) < 1e-6), 'fitted to its box');
      assert.match(stream(p.toString()), / (?:f\*?|S|B\*?)(?: Q)?$|Tj ET/m, 'something is painted');
    }
  }
});
