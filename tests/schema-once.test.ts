// Review finding (4 Dec 2026): a schema setup cached as a PENDING promise at module level is shared by every later
// request in a Worker instance. When the request that created it ends early, Workers never settle that promise, and
// every later call failed (/api/designs 500, /api/delivery/config 400). once() must keep only FINISHED setups.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { once, type D1 } from '../src/worker/chat.ts';

test('once(): a pending setup is never handed to another caller; a finished one is reused; a failure is retried', async () => {
  let calls = 0, release: () => void = () => {};
  const db = {} as D1;
  const setup = once(() => { calls++; return calls === 1 ? new Promise<void>(r => { release = r; }) : Promise.resolve(); });
  const first = setup(db);            // never finishes until released (an abandoned request)
  await setup(db);                    // a later request must not wait on it: it runs its own setup
  assert.equal(calls, 2);
  await setup(db);                    // finished now: reused, no third run
  assert.equal(calls, 2);
  release(); await first;
  let n = 0;
  const flaky = once(async () => { if (++n === 1) throw new Error('db busy'); });
  await assert.rejects(flaky(db));
  await flaky(db);                    // the failure was not remembered
  assert.equal(n, 2);
});

test('no worker keeps a pending setup promise at module level', async () => {
  const { readdirSync, readFileSync } = await import('node:fs');
  const dir = new URL('../src/worker/', import.meta.url);
  for (const f of readdirSync(dir).filter(f => f.endsWith('.ts'))) {
    const src = readFileSync(new URL(f, dir), 'utf8');
    assert.doesNotMatch(src, /ready\s*\|\|=|WeakMap<D1,\s*Promise|Map<string,\s*Promise<CryptoKey>>|key:\s*Promise<CryptoKey>/, f);
  }
});
