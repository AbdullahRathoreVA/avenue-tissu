// Fix round 6 (5 Dec 2026, checkers' problem 8): the Christmas corner timer (124 x 127 px, bottom corner on the filter
// column's side: left, or right in Arabic) covered 3 to 5 rows of the fabric list's filter column (« Noir (2) »,
// « Gris (6) », « Violet (3) »…) at 1280x720, 1366x768 and 960x700, at every scroll position: the sticky column ran to the
// bottom of the screen. Measured in a real browser (Chrome, local build of the real catalogue): from 1456 px wide the
// column starts right of the timer and never met it.
//   T1  while the timer is in the corner, the sticky column ends above it (its room: 12 px + 127 px + 13 px), never
//       shorter than 240 px; wide screens, where the two never meet, keep the column's full height
//   T2  where the column still meets the timer (the first screen, before the column sticks, or a very short screen), the
//       timer steps aside like it does for the product page's buy block, and comes back once the column is clear
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ZONES, FLOATERS } from '../src/client/keep-clear.ts';

const css = readFileSync('src/styles/site.css', 'utf8').replace(/\r\n/g, '\n');

test('T1: while the corner timer shows, the sticky filter column ends above it (never under 240 px); wide screens keep the full column', () => {
  const rule = /@media\(min-width:960px\) and \(max-width:1459px\)\{body\.has-timer \.filters\{max-height:max\(240px,calc\(100vh - max\(150px,calc\(var\(--facts\) \+ 136px\)\) - (\d+)px - env\(safe-area-inset-bottom,0px\)\)\)\}\}/.exec(css);
  assert.ok(rule, 'the timer room rule for the filter column');
  const room = Number(rule[1]);
  // the timer: 12 px from the bottom, 127 px high (measured at 1280x720 and 1366x768, fr and ar), and a gap of at least 12 px
  assert.ok(room >= 12 + 127 + 12, `room ${room}`);
  // the column's own sticky top is the same expression, so its bottom = top + max-height = 100vh - room
  assert.match(css, /\.filters\{position:sticky;top:max\(150px,calc\(var\(--facts\) \+ 136px\)\);/);
  // at 1280x720 (facts strip 36 px): top 172, max-height 720 - 172 - room, bottom above the timer's top (720 - 139 = 581)
  const top = Math.max(150, 36 + 136), bottom = top + Math.max(240, 720 - top - room);
  assert.ok(bottom <= 720 - 139 - 12, `bottom ${bottom}`);
});

test('T2: the timer steps aside while the filter column meets it (first screen, short screens), like the other zones', () => {
  assert.ok(ZONES.split(',').map(s => s.trim()).includes('.filters'), 'the filter column is a keep-clear zone');
  assert.ok(FLOATERS.includes('.ev-timer'));
  // the column is a real element of the fabric lists (and the phone drawer, display:none until opened, has no box)
  assert.match(readFileSync('src/views/site.ts', 'utf8'), /class="filters"/);
  assert.match(css, /\.filters\{position:fixed;inset:0;z-index:65;[^}]*display:none\}\.filters\.open\{display:block\}/);
});
