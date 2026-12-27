import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// Meta verifies avenuetissu.com through this tag (the meta-tag method chosen in Business settings, 28 Dec 2026).
test("every page head and the root page carry Meta's domain verification tag", () => {
  const s = readFileSync(new URL('../src/views/site.ts', import.meta.url), 'utf8');
  assert.match(s, /name="facebook-domain-verification" content="musna9tcrq7ipcgv8j7046jmbe93wi"/);
  assert.equal(s.split('${META_DOMAIN_TAG}').length - 1, 2);
});
