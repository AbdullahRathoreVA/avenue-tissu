// Item numbers of Avenue Tissu (contract C7): a design is AT-000123, its colourways AT-000123-01, -02 ...
// A number is given once by the shop and never reused. On the storefront the product id is the number in lower
// case. This module is the one place that knows the prefix: making a number, reading what a person typed
// ("AT-000003", "at 3", "3-02", "#3", the old prefix), and the helpers of scripts/renumber-items.ts.
// Pure functions, no dependency, shared by the Worker, the back office, the scripts and the tests.

export const ITEM_PREFIX = 'AT';
/** Prefixes the shop used before (the nine first designs were numbered with it). Read, never written. */
export const OLD_PREFIXES = ['LSV'];
export const DESIGN_DIGITS = 6, COLOUR_DIGITS = 2, MAX_DESIGN = 999_999, MAX_COLOUR = 99;

export const itemNumber = (n: number) => `${ITEM_PREFIX}-${String(n).padStart(DESIGN_DIGITS, '0')}`;
export const colourNumber = (ref: string, n: number) => `${ref}-${String(n).padStart(COLOUR_DIGITS, '0')}`;

export type ItemRef = { design: number; colour?: number };
const ANY = [ITEM_PREFIX, ...OLD_PREFIXES].join('|');
const STRICT = new RegExp(`^(?:${ANY})-(\\d{${DESIGN_DIGITS}})(?:-(\\d{${COLOUR_DIGITS},}))?$`);
/** The exact stored form (current or old prefix): AT-000123 or AT-000123-02. */
export function readItem(ref: string | null | undefined): ItemRef | null {
  const m = STRICT.exec(ref || '');
  if (!m) return null;
  return m[2] ? { design: Number(m[1]), colour: Number(m[2]) } : { design: Number(m[1]) };
}
/** The design's running number of a stored reference, 0 when it is not one of ours. */
export const designSeq = (ref: string | null | undefined) => readItem(ref)?.design || 0;
/** The colour's running number of a stored colour number (…-02 gives 2), 0 without one. */
export const colourSeq = (sku: string | null | undefined) => { const m = /-(\d{2,})$/.exec(sku || ''); return m ? Number(m[1]) : 0; };

/**
 * What a person typed in a search box, read generously: "AT-000003", "at000003", "at 3", "AT3-2", "3", "#3",
 * "3-02", "n° 3", "LSV-000003" (the old prefix). Returns null for anything that is not clearly a number of ours
 * (a name with a digit in it is a name: "Pois 2" is not item 2).
 */
export function parseItem(input: string | null | undefined): ItemRef | null {
  const s = String(input ?? '').normalize('NFKC').trim().toUpperCase().replace(/[‐-―−_]/g, '-');
  if (!s || s.length > 24) return null;
  const m = new RegExp(`^(?:(?:${ANY})[\\s.-]*|N[°O]?\\.?\\s*|#\\s*)?(\\d{1,${DESIGN_DIGITS}})(?:\\s*[-/.\\s]\\s*(\\d{1,${COLOUR_DIGITS}}))?$`).exec(s);
  if (!m) return null;
  const design = Number(m[1]), colour = m[2] === undefined ? undefined : Number(m[2]);
  if (design < 1 || design > MAX_DESIGN || (colour !== undefined && (colour < 1 || colour > MAX_COLOUR))) return null;
  return colour === undefined ? { design } : { design, colour };
}
/** The canonical number of what was typed: "at 3" gives AT-000003, "3-2" gives AT-000003-02; null when unreadable. */
export function canonicalItem(input: string | null | undefined): string | null {
  const r = parseItem(input);
  return r ? (r.colour ? colourNumber(itemNumber(r.design), r.colour) : itemNumber(r.design)) : null;
}
/** Does a stored reference (any prefix) carry the number that was typed? A typed colour only matches that colour. */
export function sameItem(stored: string | null | undefined, typed: string | null | undefined): boolean {
  const a = readItem(stored), b = parseItem(typed);
  return !!a && !!b && a.design === b.design && (b.colour === undefined || a.colour === b.colour);
}
/** The short form for a plaque or a ticket: "N° 6". */
export const shortItem = (ref: string | null | undefined) => { const r = readItem(ref); return r ? `N° ${r.design}` : ''; };

// ---------- renumbering (old prefix to AT-, same digits) ----------
const OLD = new RegExp(`\\b(${OLD_PREFIXES.join('|')})-(\\d{${DESIGN_DIGITS}})(?=$|[^0-9])`, 'g');
const OLD_LOWER = new RegExp(`\\b(${OLD_PREFIXES.map(p => p.toLowerCase()).join('|')})-(\\d{${DESIGN_DIGITS}})(?=$|[^0-9])`, 'g');
/** Every old number inside a text (JSON, a key, an id), upper or lower case, becomes its AT- twin. Idempotent. */
export const renumberText = (text: string) => text.replace(OLD, `${ITEM_PREFIX}-$2`).replace(OLD_LOWER, `${ITEM_PREFIX.toLowerCase()}-$2`);
export const hasOldNumber = (text: string) => { OLD.lastIndex = 0; OLD_LOWER.lastIndex = 0; return OLD.test(text) || OLD_LOWER.test(text); };

export type TextColumn = { table: string; column: string };
/** Tables whose text is never a product number (photo bytes, sessions): left alone, and too large to scan. */
export const RENUMBER_SKIP = ['apparel_photo_data', 'owner_sessions', 'owner_attempts', 'sqlite_sequence', 'd1_migrations'];
/** The query whose rows feed textColumns(): every table with its CREATE statement. No quote or percent sign in it. */
export const SCHEMA_SQL = "SELECT name, sql FROM sqlite_master WHERE type = 'table' AND substr(name, 1, 7) <> 'sqlite_' AND substr(name, 1, 4) <> '_cf_' ORDER BY name";
const PLAIN = /^[A-Za-z_][A-Za-z0-9_]*$/;
/** Text columns (TEXT or untyped) of each table, read from its CREATE TABLE statement. Skipped tables are left out. */
export function textColumns(tables: { name: string; sql: string | null }[]): TextColumn[] {
  const out: TextColumn[] = [];
  for (const t of tables) {
    if (!t.sql || !PLAIN.test(t.name) || RENUMBER_SKIP.includes(t.name)) continue;
    const open = t.sql.indexOf('('), close = t.sql.lastIndexOf(')');
    if (open < 0 || close < open) continue;
    let depth = 0, part = '';
    const parts: string[] = [];
    for (const ch of t.sql.slice(open + 1, close)) {
      if (ch === '(') depth++; else if (ch === ')') depth--;
      if (ch === ',' && depth === 0) { parts.push(part); part = ''; } else part += ch;
    }
    parts.push(part);
    for (const def of parts) {
      const [name, type = ''] = def.trim().replace(/["`\[\]]/g, '').split(/\s+/);
      if (!name || !PLAIN.test(name) || /^(PRIMARY|UNIQUE|CHECK|FOREIGN|CONSTRAINT)$/i.test(name)) continue;
      const ty = type.toUpperCase();
      if (ty.startsWith('TEXT') || ty.startsWith('VARCHAR') || ty === '' || /^(PRIMARY|NOT|UNIQUE|DEFAULT|CHECK|REFERENCES)$/.test(ty)) out.push({ table: t.name, column: name });
    }
  }
  return out;
}
const GLOB6 = '[0-9][0-9][0-9][0-9][0-9][0-9]';
/** One query per column: how many rows still hold an old number (either case). Zero everywhere after the run. */
export const oldCountSql = (c: TextColumn) =>
  `SELECT '${c.table}.${c.column}' AS col, count(*) AS n FROM ${c.table} WHERE ${OLD_PREFIXES.flatMap(p => [p, p.toLowerCase()]).map(p => `${c.column} GLOB '*${p}-${GLOB6}*'`).join(' OR ')}`;
/**
 * The SQL of the renumbering, for the old numbers that exist (their six digits). One UPDATE per text column and
 * per case, each limited to the rows that hold an old number, so a second run changes nothing. `updated` values
 * and the catalogue version are not touched: the seed still recognises unedited designs, and the pages live
 * before the deploy do not take the nine for new products.
 */
export function renumberSql(columns: TextColumn[], digits: string[]): string[] {
  const out: string[] = [];
  const nums = [...new Set(digits.filter(d => new RegExp(`^[0-9]{${DESIGN_DIGITS}}$`).test(d)))].sort();
  if (!nums.length) return out;
  for (const { table, column } of columns) {
    if (RENUMBER_SKIP.includes(table) || !PLAIN.test(table) || !PLAIN.test(column)) continue;
    for (const old of OLD_PREFIXES) for (const [from, to] of [[old, ITEM_PREFIX], [old.toLowerCase(), ITEM_PREFIX.toLowerCase()]]) {
      const expr = nums.reduce((e, d) => `replace(${e}, '${from}-${d}', '${to}-${d}')`, column);
      // instr() is case-sensitive (LIKE is not): only rows that really hold this spelling are written
      out.push(`UPDATE ${table} SET ${column} = ${expr} WHERE ${nums.map(d => `instr(${column}, '${from}-${d}') > 0`).join(' OR ')};`);
    }
  }
  return out;
}
/** Six-digit parts of the stored references that still carry an old prefix. */
export const oldDigits = (references: string[]) => references.map(r => new RegExp(`^(?:${OLD_PREFIXES.join('|')})-([0-9]{${DESIGN_DIGITS}})$`).exec(r)?.[1]).filter((d): d is string => !!d);
