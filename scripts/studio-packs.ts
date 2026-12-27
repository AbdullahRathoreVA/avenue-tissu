// The admin's own studio (client/admin-studio.ts): its private bases into the shop's database as SQL, never into Git or the
// public mirror. The packs are written by the PC studio (linore-private-media/studio/tools: python studio.py export-packs
// <dir>); each is stored as BLOB parts of 45 000 bytes (a statement stays under D1's 100 KB limit) and served only to the
// signed-in owner by worker/designs.ts (GET /api/admin/designs/studio-pack/<id>).
//   node scripts/studio-packs.ts <packs dir> <out.sql>
//   back up D1, then: npx wrangler d1 execute linore-demo-chats --remote --yes --file=<out.sql>
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { join, resolve } from 'node:path';
import { PACK_IDS, parsePack } from '../src/core/studio-pictures.ts';

export const PART = 45_000, MAX_TOTAL = 25_000_000;
export function packsSql(read: (id: string) => Uint8Array): { sql: string; bytes: number } {
  const sql = ['CREATE TABLE IF NOT EXISTS studio_pack (id TEXT NOT NULL, part INTEGER NOT NULL, data BLOB NOT NULL, PRIMARY KEY (id, part));'];
  let bytes = 0;
  for (const id of PACK_IDS) {
    const gz = read(id), meta = parsePack(new Uint8Array(gunzipSync(gz))).meta;
    if (meta.kind !== (id.startsWith('roll-') ? 'roll' : 'garment')) throw Error(`${id}: not the pack it is named after`);
    bytes += gz.length;
    sql.push(`DELETE FROM studio_pack WHERE id = '${id}';`);
    for (let i = 0, k = 0; i < gz.length; i += PART, k++) sql.push(`INSERT INTO studio_pack (id, part, data) VALUES ('${id}', ${k}, X'${Buffer.from(gz.subarray(i, i + PART)).toString('hex')}');`);
  }
  if (bytes > MAX_TOTAL) throw Error(`the packs take ${(bytes / 1e6).toFixed(2)} MB: at most ${MAX_TOTAL / 1e6} MB in the shop's database`);
  return { sql: sql.join('\n') + '\n', bytes };
}

if (process.argv[1] && resolve(process.argv[1]) === import.meta.filename) {
  const [dir, out] = process.argv.slice(2);
  if (!dir || !out) { console.error('usage: node scripts/studio-packs.ts <packs dir> <out.sql>'); process.exit(2); }
  const file = (id: string) => join(dir, id + '.atsp.gz');
  const missing = PACK_IDS.filter(id => !existsSync(file(id)));
  if (missing.length) { console.error('missing packs: ' + missing.join(', ')); process.exit(1); }
  const { sql, bytes } = packsSql(id => new Uint8Array(readFileSync(file(id))));
  writeFileSync(out, sql);
  console.log(`${out}: ${PACK_IDS.length} packs, ${(bytes / 1e6).toFixed(2)} MB of BLOB parts. Back up D1 first, then run it with wrangler d1 execute --remote --file.`);
}
