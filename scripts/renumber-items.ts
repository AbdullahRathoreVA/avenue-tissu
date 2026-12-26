// Renumbering of the first designs: their old item numbers become AT- numbers with the same digits (contract C7).
// It rewrites the number wherever a table stores it as text: the design's reference, its private draft and its
// published snapshot (colour numbers included), the keys of the shop settings' flags (stars, model panel), reviews,
// review invitations, orders, parcels, visits... every text column of every table, found from the schema itself.
// It does not touch `updated` values or the catalogue version, and running it twice changes nothing the second time.
//
//   node scripts/renumber-items.ts --db=D:/.tmp/copy.sqlite            a local SQLite copy (node:sqlite), dry run
//   node scripts/renumber-items.ts --db=D:/.tmp/copy.sqlite --apply    ... and write
//   node scripts/renumber-items.ts --local [--persist-to=DIR] [--apply]   wrangler's local D1
//   node scripts/renumber-items.ts --remote [--apply]                  the live database (BACK IT UP FIRST:
//       npx.cmd --yes wrangler@4 d1 export linore-demo-chats --remote --output=D:\projects\linore-private-media\backups\<date>-before-renumber.sql)
//
// Without --apply it only prints what it would do. This file is run, never imported.
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { SCHEMA_SQL, oldCountSql, oldDigits, renumberSql, textColumns, type TextColumn } from '../src/core/item-number.ts';

const arg = (k: string, d = '') => process.argv.find(a => a.startsWith(`--${k}=`))?.slice(k.length + 3) || d;
const FILE = arg('db'), LOCAL = process.argv.includes('--local'), REMOTE = process.argv.includes('--remote'), APPLY = process.argv.includes('--apply');
const PERSIST = arg('persist-to'), DB = 'linore-demo-chats', CACHE = process.env.npm_config_cache || 'D:/.npm-cache';
if ([!!FILE, LOCAL, REMOTE].filter(Boolean).length !== 1) { console.error('Choose one of --db=<file>, --local or --remote (see the top of this file).'); process.exit(2); }

type Rows = Record<string, unknown>[];
interface Backend { read(sql: string): Rows; write(statements: string[]): void }

function sqliteBackend(file: string): Backend {
  if (!existsSync(file)) throw new Error(`no such database file: ${file}`);
  const db = new DatabaseSync(file);
  return {
    read: sql => db.prepare(sql).all().map(r => ({ ...r })),
    write: statements => { db.exec('BEGIN'); try { for (const s of statements) db.exec(s); db.exec('COMMIT'); } catch (e) { db.exec('ROLLBACK'); throw e; } },
  };
}
function wranglerBackend(): Backend {
  const find = () => {
    const root = join(CACHE, '_npx');
    if (!existsSync(root)) return '';
    const found = readdirSync(root).map(d => join(root, d, 'node_modules', 'wrangler')).filter(d => existsSync(join(d, 'package.json')))
      .map(d => ({ d, v: String(JSON.parse(readFileSync(join(d, 'package.json'), 'utf8')).version) })).filter(x => x.v.startsWith('4.'))
      .sort((a, b) => b.v.localeCompare(a.v, 'en', { numeric: true }));
    return found.length ? join(found[0].d, 'bin', 'wrangler.js') : '';
  };
  const js = find();
  if (!js) throw new Error('wrangler 4 not found: run  npx.cmd --yes wrangler@4 --version  once');
  const where = [LOCAL ? '--local' : '--remote', ...(PERSIST ? ['--persist-to', PERSIST] : [])];
  const exec = (extra: string[]) => {
    const r = spawnSync(process.execPath, [js, 'd1', 'execute', DB, ...where, '--json', ...extra],
      { encoding: 'utf8', maxBuffer: 512 * 1024 * 1024, env: { ...process.env, npm_config_cache: CACHE, WRANGLER_SEND_METRICS: 'false' } });
    const text = r.stdout || '', at = text.indexOf('[');
    let parsed: { results?: Rows }[] | null = null;
    try { parsed = at >= 0 ? JSON.parse(text.slice(at)) : null; } catch { parsed = null; }
    if (r.status !== 0 || !parsed) throw new Error('D1 command failed:\n' + (r.stderr || text).split('\n').filter(Boolean).slice(-8).join('\n'));
    return parsed;
  };
  return {
    read: sql => { if (/["%]/.test(sql)) throw new Error('query text must not contain " or %'); return exec(['--command', sql])[0]?.results || []; },
    write: statements => {
      const dir = process.env.TEMP && !/^c:/i.test(process.env.TEMP) ? process.env.TEMP : 'D:/.tmp/tmp';
      mkdirSync(dir, { recursive: true });
      const file = join(dir, `renumber-${Date.now()}.sql`);
      writeFileSync(file, statements.join('\n') + '\n');
      exec(['--yes', '--file', file]);
    },
  };
}

const backend = FILE ? sqliteBackend(FILE) : wranglerBackend();
const columns: TextColumn[] = textColumns(backend.read(SCHEMA_SQL) as { name: string; sql: string | null }[]);
const hasDesigns = columns.some(c => c.table === 'apparel_designs' && c.column === 'reference');
if (!hasDesigns) { console.error('This database has no apparel_designs table: nothing to renumber.'); process.exit(1); }

const refs = () => (backend.read('SELECT reference, updated FROM apparel_designs ORDER BY reference') as { reference: string; updated: string }[]);
const leftovers = () => columns.map(c => backend.read(oldCountSql(c))[0] as { col: string; n: number }).filter(r => Number(r.n) > 0);
// every design's digits, not only those whose reference is still old: a run interrupted half-way is finished by the next one
const before = refs(), old = oldDigits(before.map(r => r.reference)), digits = before.map(r => r.reference.slice(-6)).filter(d => /^[0-9]{6}$/.test(d)), sql = renumberSql(columns, digits);
const held = leftovers();

console.log(`Database: ${FILE || (LOCAL ? 'local D1' : 'REMOTE D1 (live)')}   designs: ${before.length}   with an old number: ${old.length}`);
console.log(`Text columns scanned: ${columns.length}   columns holding an old number: ${held.length}`);
for (const h of held) console.log(`  ${h.col.padEnd(34)} ${h.n} row(s)`);
if (!old.length && !held.length) { console.log('Nothing to do: every number already starts with AT-.'); process.exit(0); }
if (!APPLY) { console.log(`\nDry run: ${sql.length} UPDATE statements would run. Add --apply to write${REMOTE ? ' (after a fresh backup)' : ''}.`); process.exit(0); }

backend.write(sql);
const after = refs(), left = leftovers();
console.log('\nBefore                After                 updated unchanged');
for (const b of before) {
  const a = after.find(x => x.reference.slice(-6) === b.reference.slice(-6) && x.updated === b.updated);
  console.log(`${b.reference.padEnd(21)} ${(a?.reference || '?').padEnd(21)} ${a ? 'yes' : 'NO'}`);
}
console.log(`\nOld numbers left: ${left.reduce((n, r) => n + Number(r.n), 0)}${left.length ? ' in ' + left.map(l => l.col).join(', ') : ''}`);
process.exit(left.length ? 1 : 0);
