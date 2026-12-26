// Project Omega, package S, acceptance test T-S8: what no built shop page may say, in any of the six languages.
// It reads the built pages (dist) the way a visitor and a search engine do: the visible text and the texts in attributes.
// A name the shop never shows is checked by its digest (tests/supplier-name.ts), so this file never spells it.
// Written for the Omega run of 3 Dec 2026.
import { ensureBuilt } from './dist.ts';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { carriesSupplierName } from './supplier-name.ts';

ensureBuilt(); // reads the shared demo build (tests/dist.ts)
const DIST = 'dist';
// the back office, the team's and the workshop's screens are not shop pages
const NOT_SHOP = /^(admin|team|equipe|atelier|workshop|tv|staff)(\/|$)/;
const walk = (d: string): string[] => readdirSync(d).flatMap(f => { const p = join(d, f); return statSync(p).isDirectory() ? walk(p) : p.endsWith('.html') ? [p] : []; });
const entities: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', '#39': "'", '#x27': "'" };
const decode = (s: string) => s.replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (m, k: string) => entities[k.toLowerCase()] ?? (k[0] === '#' ? String.fromCodePoint(k[1].toLowerCase() === 'x' ? parseInt(k.slice(2), 16) : Number(k.slice(1))) : m));
/** What a page says: its text without scripts and styles, and the texts carried by attributes. */
function said(html: string): string {
  const body = html.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/g, ' ');
  const attrs = [...body.matchAll(/\s(?:alt|title|aria-label|placeholder|content)="([^"]*)"/g)].map(m => m[1]).join(' \n ');
  return decode(`${body.replace(/<[^>]+>/g, ' ')} \n ${attrs}`).toLowerCase();
}
const pages = walk(DIST).map(p => ({ rel: relative(DIST, p).split(sep).join('/'), text: '' })).filter(p => !NOT_SHOP.test(p.rel));
for (const p of pages) p.text = said(readFileSync(join(DIST, p.rel), 'utf8'));
const where = (re: RegExp, skip?: RegExp) => pages.filter(p => !(skip && skip.test(p.rel)) && re.test(p.text)).map(p => { const m = re.exec(p.text)!; return `${p.rel}: …${p.text.slice(Math.max(0, m.index - 30), m.index + m[0].length + 30).replace(/\s+/g, ' ')}…`; });
const none = (re: RegExp, what: string, skip?: RegExp) => { const hits = where(re, skip); assert.equal(hits.length, 0, `${what} on ${hits.length} pages, first: ${hits[0]}`); };

test('T-S8: the shop pages are read (several hundred, six languages)', () => {
  assert.ok(pages.length > 100, `${pages.length} pages`);
  for (const l of ['fr', 'en', 'es', 'de', 'it', 'ar']) assert.ok(pages.some(p => p.rel.startsWith(`${l}/`)), l);
});

test('T-S8: no old name of the shop, and not a name the shop never shows (by its digest)', () => {
  none(/lisiavelle|linor[ée](?![a-z])|\blinore(?![a-z._-])/, 'an old name');
  const bad = pages.filter(p => carriesSupplierName(p.text)).map(p => p.rel);
  assert.equal(bad.length, 0, `a name the shop never shows is on ${bad[0]}`);
});

test('T-S8: no back-office word, no "to be confirmed" or "to be measured" left on a shop page', () => {
  none(/\badmin(?![a-z]*@)/, 'the word admin');
  none(/interrupteur/, 'the word interrupteur');
  none(/à confirmer|to be confirmed|por confirmar|pendientes? de confirmar|zu bestätigen|da confermare|بانتظار التأكيد/, '"to be confirmed"');
  none(/à mesurer|to be measured|por medir|zu messen|da misurare/, '"to be measured"');
});

test('T-S8: delivery is never called worldwide, and no curtain or furnishing word remains', () => {
  none(/monde entier|partout dans le monde|worldwide|world-wide|todo el mundo|weltweit|tutto il mondo|حول العالم|جميع أنحاء العالم/, 'a worldwide phrase');
  none(/rideau|curtain|cortina|vorh[aä]ng|gardine|\btend[ae]\b|ستائر|ameublement|furnishing|upholster|tapicer|polster|arredamento|tappezz|مفروشات/, 'a curtain or furnishing word');
});

test('T-S8: no legal blank on any shop page, the legal notice and the terms included (Abdullah, 10 Dec 2026: contact details only)', () => {
  none(/à compléter|to be completed|por completar|zu ergänzen|da completare|يُستكمل|تُستكمل|قيد الاستكمال|identité légale|legal identity/, 'a legal blank');
});
