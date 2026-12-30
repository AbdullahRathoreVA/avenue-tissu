// Abdullah, 30 Dec 2026: GEO on every fabric page, and on every new one. Each fabric page asks shoppers' questions as
// headings and answers them in a sentence from the owner's confirmed facts (views/site.ts productFaq), with the same
// questions in FAQPage data. This walks every built product page in every language, so a new fabric that misses the
// block, a placeholder left in a translation, a price or a guessed fact in an answer fails here.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { ensureBuilt } from './dist.ts';

const OUT = 'dist';
function pages(dir: string, acc: string[] = []): string[] {
  for (const f of readdirSync(dir)) {
    const p = join(dir, f);
    if (statSync(p).isDirectory()) { if (!['media', 'data', 'assets', 'admin'].includes(f)) pages(p, acc); } else if (f === 'index.html') acc.push(p);
  }
  return acc;
}
const unesc = (s: string) => s.replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');

test('every fabric page answers its questions in text and in FAQPage data, in all six languages', () => {
  ensureBuilt(OUT);
  const products = pages(OUT).map(p => [p, readFileSync(p, 'utf8')] as const).filter(([, h]) => /data-page="product"/.test(h) && /data-buy data-real/.test(h)); // real fabrics: the demo build's samples never reach the shop
  assert.ok(products.length >= 6, `found ${products.length} product pages`);
  const bad: string[] = [], langs = new Set<string>();
  for (const [p, h] of products) {
    langs.add((h.match(/<html[^>]*\blang="([^"]+)"/) || [])[1] || '?');
    const sec = (h.match(/<section class="pdp-faq" data-pdp-faq>([\s\S]*?)<\/section>/) || [])[1];
    if (!sec) { bad.push(`${p}: no questions block`); continue; }
    const qa = [...sec.matchAll(/<h3>([^<]*)<\/h3><p>([^<]*)<\/p>/g)].map(m => [unesc(m[1]), unesc(m[2])]);
    if (qa.length < 3) bad.push(`${p}: ${qa.length} questions`);
    for (const [q, a] of qa) {
      if (!/[?؟]$/.test(q)) bad.push(`${p}: not a question « ${q} »`);
      if (/[{}]|undefined|NaN/.test(q + a)) bad.push(`${p}: placeholder in « ${q} ${a} »`);
      if (/€|EUR/.test(a)) bad.push(`${p}: a price in an answer (live prices are patched by the Worker)`);
      if (/privma|lurex|johara|g\/m²|\d\s?%/i.test(a)) bad.push(`${p}: an unconfirmed or private fact « ${a} »`);
    }
    if (!/\d+\s?(cm|سم)/.test(qa[0]?.[1] || '') && !/[\u0660-\u0669]+\s?سم/.test(qa[0]?.[1] || '')) bad.push(`${p}: the first answer does not state the width`);
    const ld = [...h.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].flatMap(m => { const j = JSON.parse(m[1]); return Array.isArray(j) ? j : [j]; });
    const faq = ld.find(j => j['@type'] === 'FAQPage');
    if (!faq) { bad.push(`${p}: no FAQPage data`); continue; }
    const ldQ = faq.mainEntity.map((e: { name: string; acceptedAnswer: { text: string } }) => [e.name, e.acceptedAnswer.text]);
    if (JSON.stringify(ldQ) !== JSON.stringify(qa)) bad.push(`${p}: FAQPage data differs from the visible questions`);
  }
  assert.deepEqual(bad.slice(0, 20), []);
  assert.deepEqual([...langs].sort(), ['ar', 'de', 'en', 'es', 'fr', 'it']);
});
