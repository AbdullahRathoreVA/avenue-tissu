// Cloudflare D1's small API over node:sqlite (Node 24, no dependency), for the local server and the tests:
// prepare/bind/all/run/first/raw, exec and batch (one transaction). Like D1, undefined values are refused.
import { DatabaseSync } from 'node:sqlite';

type V = null | number | bigint | string | Uint8Array;
export function d1(file = ':memory:') {
  const db = new DatabaseSync(file);
  const fix = (v: unknown) => { if (v === undefined) throw new TypeError('D1_TYPE_ERROR: Type undefined is not supported'); return typeof v === 'boolean' ? Number(v) : v; };
  const statement = (q: string, values: V[]) => ({
    bind: (...v: unknown[]) => statement(q, v.map(fix) as V[]),
    all: async () => ({ success: true, results: db.prepare(q).all(...values).map(r => ({ ...r })), meta: {} }),
    run: async () => { const r = db.prepare(q).run(...values); return { success: true, results: [], meta: { changes: Number(r.changes), last_row_id: Number(r.lastInsertRowid) } }; },
    /** for batch: the same, synchronously (a statement that returns rows, like INSERT … RETURNING, gives them too) */
    sync: () => {
      const st = db.prepare(q);
      if (st.columns().length) return { success: true, results: st.all(...values).map(r => ({ ...r })), meta: {} };
      const r = st.run(...values);
      return { success: true, results: [], meta: { changes: Number(r.changes), last_row_id: Number(r.lastInsertRowid) } };
    },
    first: async (col?: string) => { const r = db.prepare(q).get(...values) as Record<string, unknown> | undefined; return r ? (col ? r[col] : { ...r }) : null; },
    raw: async () => db.prepare(q).all(...values).map(r => Object.values(r)),
  });
  return {
    prepare: (q: string) => statement(q, []),
    exec: async (q: string) => { db.exec(q); return { count: 1, duration: 0 }; },
    batch: async (list: { run(): Promise<unknown> }[]) => {
      // one transaction, run synchronously from BEGIN to COMMIT (node:sqlite is synchronous): no await inside it, so a
      // concurrent batch can never begin within this one, as D1 runs a batch as one atomic request
      db.exec('BEGIN');
      try { const out = list.map(s => (s as unknown as { sync(): unknown }).sync()); db.exec('COMMIT'); return out; } catch (e) { db.exec('ROLLBACK'); throw e; }
    },
  };
}
