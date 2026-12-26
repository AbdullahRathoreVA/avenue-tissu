// The listing filters keep what the visitor set before the page's script was ready (browser journeys 1 and 1b, 5 Dec 2026:
// on a slow line a colour ticked at once was unticked again by the script, and the list stayed unfiltered; an early sort
// and an early « use » box with ?use= in the address were lost the same way).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

test('every filter set before the listing script runs is kept: boxes, price slider, « in stock » and the sort menu', () => {
  const s = readFileSync('src/client/listing.ts', 'utf8');
  const at = (re: RegExp, what: string) => { const m = re.exec(s); assert.ok(m, what); return m.index; };
  const address = at(/const sel: Record<string, Set<string>> = Object\.fromEntries\(FACETS\.map\(f => \[f, new Set\(q\.getAll\(f\)/, 'the address still gives the choice (?col=red,blue)');
  const useQ = at(/if \(q\.get\('use'\)[^\n]*sel\.use = new Set\(\[q\.get\('use'\)!\]\);/, 'the home form\'s ?use= still sets the use');
  const boxes = at(/for \(const b of form\.querySelectorAll<HTMLInputElement>\('input\[type=checkbox\]\[name\]:checked'\)\) if \(FACETS\.includes\(b\.name\)\) sel\[b\.name\]\.add\(b\.value\);/, 'the boxes ticked by then join the choice');
  const slider = at(/if \(slider\.value !== slider\.defaultValue\) pmax = Number\(slider\.value\);/, 'a slider moved early keeps its price');
  const stock = at(/if \(form\.querySelector<HTMLInputElement>\('input\[name=stock\]'\)\?\.checked\) stock = true;/, '« in stock » ticked early stays ticked');
  const sort = at(/sortSel\.value = sortSel\.value !== sortFirst \? sortSel\.value : q\.get\('sort'\) \|\| 'rel';/, 'a sort picked early stays picked');
  const sortBy = at(/\n  sortBy\(sortSel\.value\);\r?\n/, 'the cards are sorted once the page is ready');
  const first = at(/\n  apply\(\);\r?\n/, 'apply() runs once the page is ready');
  const early = [boxes, slider, stock, sort];
  assert.ok(early.every(i => i > address && i > useQ), 'read after every value taken from the address, so ?use= cannot replace an early box');
  assert.ok(early.every(i => i < sortBy && i < first), 'read before the cards are sorted and apply() first sets the boxes');
  // nothing between the early reads and the first apply() waits (an await would let a later tick slip through unread)
  assert.doesNotMatch(s.slice(Math.min(...early), first), /\bawait\b/);
  // no value from the address overwrites the early choices after they are read
  assert.doesNotMatch(s.slice(Math.max(...early) + 1, first), /\bsel(\.\w+|\[[^\]]+\]) = |\bpmax = Number\(q|\bstock = q|sortSel\.value = /);
  // apply() sets every box from the choice: the early ones are in it
  assert.match(s, /inp\.checked = sel\[inp\.name\]\.has\(inp\.value\)/);
});
