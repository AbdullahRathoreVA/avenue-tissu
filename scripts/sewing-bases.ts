// The private bases of « Make sewing ideas » (core/sewing.ts) into the shop's database as SQL, never into Git or the public
// site: node scripts/sewing-bases.ts <folder of *.atsb.gz> <out.sql>, then
// npx wrangler d1 execute linore-demo-chats --remote --yes --file=<out.sql> (back up the database first).
// Each file is stored base64 in parts of at most 90,000 characters (D1 refuses a statement over 100 KB).
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { SEWING_BASES } from '../src/core/sewing.ts';

const [dir, out] = process.argv.slice(2);
if (!dir || !out) { console.error('usage: node scripts/sewing-bases.ts <folder> <out.sql>'); process.exit(1); }
const known = new Set(SEWING_BASES.map(b => b.id));
const sql = ['CREATE TABLE IF NOT EXISTS sewing_base (id TEXT NOT NULL, part INTEGER NOT NULL, data TEXT NOT NULL, PRIMARY KEY (id, part));'];
for (const f of readdirSync(dir).filter(f => f.endsWith('.atsb.gz')).sort()) {
  const id = f.replace('.atsb.gz', '');
  if (!known.has(id)) { console.error('unknown base', id); process.exit(1); }
  const b64 = readFileSync(join(dir, f)).toString('base64');
  sql.push(`DELETE FROM sewing_base WHERE id = '${id}';`);
  for (let i = 0, k = 0; i < b64.length; i += 90_000, k++) sql.push(`INSERT INTO sewing_base (id, part, data) VALUES ('${id}', ${k}, '${b64.slice(i, i + 90_000)}');`);
  console.log(id, Math.round(b64.length / 1024), 'KB base64');
}
writeFileSync(out, sql.join('\n') + '\n');
