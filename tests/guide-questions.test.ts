// Every Journal guide asks at least two of its headings (h2 or h3, as the audit counts) as a question, in all six languages (daily SEO/GEO,
// 21 Dec 2026): assistants and search lift a question heading and the short answer under it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ARTICLES } from '../src/journal/articles/index.ts';
import { parse } from '../src/journal/blocks.ts';

test('every guide has at least two question headings in every language', () => {
  const missing: string[] = [];
  for (const a of ARTICLES as any[]) for (const [lang, t] of Object.entries(a.t as Record<string, { body: string }>)) {
    const q = parse(t.body).filter(b => (b.k === 'h2' || b.k === 'h3') && /[?؟]\s*$/.test((b as { md: string }).md)).length;
    if (q < 2) missing.push(`${a.id}/${lang}: ${q}`);
  }
  assert.deepEqual(missing, []);
});
