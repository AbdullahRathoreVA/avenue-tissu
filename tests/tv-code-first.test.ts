// The owner's order of 5 Dec 2026: the workshop TV opened at /display shows a 6-digit code and says where to type it.
// On « Staff, PINs and TV screen » the box for that code was folded shut at the bottom of the TV card, and he could not
// find it. The box now comes first and is always open, and the TV's words name it exactly, in French and in English.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const team = readFileSync('src/client/admin-team.ts', 'utf8');
const screen = readFileSync('src/client/screen.ts', 'utf8');
const fr = readFileSync('src/client/admin-fr.ts', 'utf8');
const help = readFileSync('src/core/help.ts', 'utf8');
const card = team.slice(team.indexOf('<h2>TV display</h2>'), team.indexOf('<h3>Your TV links</h3>'));
const frOf = (en: string) => new RegExp(`"${en.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}": "([^"]+)"`).exec(fr)?.[1];

test('the code box is the first thing in the TV card, always open', () => {
  assert.ok(card.length > 100, 'the TV card is found');
  assert.ok(!/<details[^>]*tv-pair/.test(team), 'the code box is never folded inside <details>');
  const first = /<form[^>]*\sdata-(\w+)/.exec(card)?.[1];
  assert.equal(first, 'pair', 'the first form of the TV card is the code form');
  assert.ok(card.indexOf('Link a TV with its code') < card.indexOf('Create a TV link'), 'the code comes before the link method');
});

test('the code field takes « 336 248 », « 336248 » and « 336-248 » (the server keeps only the digits)', () => {
  const input = /<input name="code"[^>]*>/.exec(card)?.[0] || '';
  assert.ok(input, 'the code field exists');
  assert.ok(!/\spattern=/.test(input), 'no pattern that refuses a dash');
  assert.ok(Number(/maxlength="(\d+)"/.exec(input)?.[1]) >= 7, 'room for a space or a dash');
  assert.match(input, /inputmode="numeric"/);
  assert.match(readFileSync('src/worker/workshop.ts', 'utf8'), /code = String\(b\.code \|\| ''\)\.replace\(\/\\D\/g, ''\)/);
});

test('the TV names the page and the box exactly as the admin shows them, in French and in English', () => {
  const how = (lang: string) => new RegExp(`${lang}: \\{[^\\n]*?linkHow: '([^']+)'`).exec(screen)?.[1] || '';
  const en = how('en'), frHow = how('fr');
  assert.ok(en.includes('“Staff, PINs and TV screen”') && en.includes('“Link a TV with its code”'), en);
  assert.equal(frOf('Staff, PINs and TV screen'), 'Équipe, codes et écran TV');
  assert.equal(frOf('Link a TV with its code'), 'Relier une télé avec son code');
  // French typography (check of 5 Dec 2026): a non-breaking space inside « » and before « : », so the line never breaks after «
  assert.ok(frHow.includes('«\\u00a0Équipe, codes et écran TV\\u00a0»') && frHow.includes('«\\u00a0Relier une télé avec son code\\u00a0»\\u00a0:'), frHow);
});

test('the help guide sends the owner to the same box, and every new admin phrase has its French', () => {
  assert.ok(!help.includes('A TV where typing an address is hard'), 'the old folded label is gone from the guide');
  // the guide leads with the code (check of 5 Dec 2026): open /display on the TV, then the box at the top
  assert.match(help, /At the top, in the box “Link a TV with its code”, type the code and press Link the TV\./);
  for (const p of ['Link a TV with its code', 'Or create a TV link', 'Code shown on the TV', 'Link the TV', 'On the TV, open', ': it shows a 6-digit code. Type it here.'])
    assert.ok(frOf(p), `French for « ${p} »`);
  const line = help.split('\n').find(l => l.includes('in the box “Link a TV with its code”, type the code'))!.trim().replace(/^'|',?$/g, '');
  assert.ok(frOf(line), 'the help line has its French');
});
