// The owner PIN (Worker secret OWNER_PIN, 4 to 16 digits; a made-up value here, never the real one): it opens a real owner session, the old 2026 demonstration code
// never does, and guesses are capped per device (15 minutes) and for all devices together (per UTC day), while the long
// owner key keeps working. Runs on Node's own SQLite through a tiny D1-shaped adapter.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { ownerSession } from '../src/worker/owner.ts';
import type { D1, Env } from '../src/worker/chat.ts';

const sqlite = new DatabaseSync(':memory:');
const stmt = (q: string, v: unknown[]) => ({
  run: async () => sqlite.prepare(q).run(...(v as never[])),
  all: async () => ({ results: sqlite.prepare(q).all(...(v as never[])) as unknown[] }),
});
const DB: D1 = {
  prepare: (q: string) => ({ bind: (...v: unknown[]) => stmt(q, v) }),
  exec: async (q: string) => sqlite.exec(q),
  batch: async s => Promise.all(s.map(x => x.run())),
};
const LONG = 'k'.repeat(48);
const env = { DB, ADMIN_TOKEN: LONG, OWNER_PIN: '4826' } as unknown as Env;
const ORIGIN = 'https://shop.test';
const signIn = (pin: string, ip: string) => ownerSession(new Request(ORIGIN + '/api/admin/session', {
  method: 'POST', headers: { origin: ORIGIN, 'content-type': 'application/json', 'cf-connecting-ip': ip }, body: JSON.stringify({ pin }),
}), env);

test('the owner PIN opens an owner session; the old 2026 demonstration code never does', async () => {
  const ok = await signIn('4826', '10.0.0.1');
  assert.equal(ok.status, 200);
  assert.match(ok.headers.get('set-cookie') || '', /^linore_owner=[0-9a-f]{64}; Path=\/api\/; .*HttpOnly; SameSite=Strict/);
  assert.equal((await signIn('2026', '10.0.0.1')).status, 401);
});

test('five tries per device per 15 minutes, then even the right PIN waits', async () => {
  for (let i = 0; i < 5; i++) assert.equal((await signIn('0000', '10.0.0.2')).status, 401);
  assert.equal((await signIn('4826', '10.0.0.2')).status, 429);
});

test('after 30 wrong PINs in a day (any devices) the short PIN pauses, the long owner key still works', async () => {
  let wrong = 5, paused = false; // five wrong tries were counted by the previous test
  for (let n = 0; n < 40 && !paused; n++) {
    const r = await signIn('1234', '10.1.0.' + n);
    if (r.status === 429) paused = true; else { assert.equal(r.status, 401); wrong++; }
  }
  assert.ok(paused, 'the short PIN pauses');
  assert.equal(wrong, 30);
  const right = await signIn('4826', '10.2.0.1');
  assert.equal(right.status, 429);
  assert.match(await right.text(), /paused/);
  assert.equal((await signIn(LONG, '10.2.0.2')).status, 200);
});

test('the sign-in card has no demonstration code, and 2026 opens nothing in the browser (removed 5 Dec 2026)', () => {
  for (const file of ['src/client/admin.ts', 'src/client/admin-fr.ts']) {
    assert.doesNotMatch(readFileSync(file, 'utf8'), /code 2026|demo-mode|Demonstration: code|['"]2026['"]/, `${file} still carries the demonstration code`);
  }
});
