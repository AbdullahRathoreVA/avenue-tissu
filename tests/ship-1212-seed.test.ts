// Owner's order of 12 Dec 2026: the admin's demonstration data is removed (the one-click removal, D1 demo_removals).
// From then on the public starting copy of the browser's simulated server (data/sandbox-seed.json) carries no made-up
// business: no sample fabric (their names said « popeline » and fibres), no made-up customer, order, supplier or figure.
// The settings, the texts and the offers on real fabrics stay, so the basket and the admin still load (the real fabrics
// join in the browser, client/backend.ts). Until the removal, the training business stays as it is.
// scripts/pull-real.ts carries the removal time from D1 into catalogue.json (demoRemovedAt); scripts/build.ts reads it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { DatabaseSync } from 'node:sqlite';

const ROOT = '.real-test/ship-1212-seed', FIX = 'tests/fixtures/real', AT = '2026-12-11T21:23:56.137Z';
const fixture = JSON.parse(readFileSync(join(FIX, 'catalogue.json'), 'utf8'));
const node = (...a: string[]) => execFileSync(process.execPath, ['--no-warnings', ...a], { stdio: 'pipe', encoding: 'utf8' });
type Seed = Record<string, unknown> & { seededAt: string; products: { name: Record<string, string> | string }[] };
function seedOf(name: string, extra: Record<string, unknown>): { seed: Seed; text: string } {
  const real = join(ROOT, `${name}-real`), out = join(ROOT, name);
  rmSync(real, { recursive: true, force: true });
  cpSync(FIX, real, { recursive: true });
  writeFileSync(join(real, 'catalogue.json'), JSON.stringify({ ...fixture, ...extra }));
  node('scripts/build.ts', `--real=${real}`, `--out=${out}`, '--sample-models=none', '--samples=off');
  const text = readFileSync(join(out, 'data/sandbox-seed.json'), 'utf8');
  return { seed: JSON.parse(text) as Seed, text };
}
const FIBRE = /popelin|poplin|coton|cotton|viscose|polyester|[ée]lasth?ann?e|elastane|polyamid|\bsoie\b|\bsilk\b|\blaine\b|\bwool\b|\blinen\b|\blin\b|algod[oó]n|baumwoll|cotone|\bseda\b|\blana\b|\bseide\b|\bwolle\b/i;

test('ship 12 Dec: pull-real carries the time of the demo removal from D1 (the newest one)', () => {
  mkdirSync(ROOT, { recursive: true });
  const file = join(ROOT, 'd1.sqlite');
  rmSync(file, { force: true });
  const db = new DatabaseSync(file);
  db.exec('CREATE TABLE demo_removals (at TEXT PRIMARY KEY, fingerprint TEXT NOT NULL, counts TEXT NOT NULL)');
  db.prepare('INSERT INTO demo_removals VALUES (?, ?, ?)').run('2026-12-01T10:00:00.000Z', 'a', '{}');
  db.prepare('INSERT INTO demo_removals VALUES (?, ?, ?)').run(AT, 'b', '{}');
  db.close();
  const out = join(ROOT, 'pulled');
  node('scripts/pull-real.ts', `--sqlite=${file}`, `--out=${out}`);
  assert.equal(JSON.parse(readFileSync(join(out, 'catalogue.json'), 'utf8')).demoRemovedAt, AT);
});

test('ship 12 Dec: after the demo removal the public starting copy holds no made-up business, before it the training stays', () => {
  const kept = seedOf('kept', {}), gone = seedOf('gone', { demoRemovedAt: AT });
  // before the removal: the training business, its sample fabrics included
  assert.ok(kept.seed.products.length > 0 && !kept.seed.seededAt.startsWith('real '), 'the training business stays until the removal');
  // after: marked real (the admin shows « removed » and drops nothing more), nothing made up
  assert.equal(gone.seed.seededAt, `real ${AT}`);
  for (const k of ['products', 'rolls', 'suppliers', 'purchases', 'payments', 'credits', 'customers', 'orders', 'expenses', 'journal', 'campaigns', 'content', 'tickets', 'analytics', 'live', 'audit'])
    assert.deepEqual(gone.seed[k], [], `${k} is empty`);
  assert.deepEqual(gone.seed.settings, kept.seed.settings, 'the settings stay');
  // no sample name and no fabric or fibre word anywhere in the public file
  const names = kept.seed.products.flatMap(p => typeof p.name === 'string' ? [p.name] : Object.values(p.name));
  assert.ok(names.length > 20);
  assert.deepEqual(names.filter(n => gone.text.includes(JSON.stringify(n).slice(1, -1))), []);
  // (an offer's rule keeps its material keys, as data/offers.json does: they are keys, not names)
  assert.equal(FIBRE.exec(gone.text.replace(/"materials":\[[^\]]*\]/g, ''))?.[0], undefined);
  assert.ok(FIBRE.test(kept.text), 'the check can see the words it looks for');
});
