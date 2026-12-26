// The Journal's small markdown. An article body is plain text in each language:
//
//   A paragraph, with **strong words**, [a link](calc:dress) and computed figures such as {buy:dress:M}.
//   ## A section            ### A sub-section
//   - a list item           1. a numbered step
//   > a callout
//   ::table garments        (a directive: a computed table, a figure, a diagram, a product row; see render.ts)
//
// Blocks are separated by an empty line. Nothing else is understood, and HTML in a body is shown as text.
import type { Block } from './types.ts';

export function parse(body: string): Block[] {
  const out: Block[] = [];
  let h2 = 0;
  for (const chunk of body.replace(/\r/g, '').split(/\n\s*\n/)) {
    const lines = chunk.split('\n').map(s => s.trim()).filter(Boolean);
    if (!lines.length) continue;
    const first = lines[0], text = lines.join(' ');
    if (first.startsWith('::')) {
      for (const line of lines) {
        const m = /^::([a-z]+)([^|]*)(?:\|(.*))?$/.exec(line);
        if (!m) throw new Error(`journal: bad directive "${line}"`);
        out.push({ k: 'x', name: m[1], args: m[2].trim().split(/\s+/).filter(Boolean), text: (m[3] || '').trim() });
      }
    } else if (first.startsWith('### ')) out.push({ k: 'h3', md: text.slice(4) });
    else if (first.startsWith('## ')) out.push({ k: 'h2', md: text.slice(3), id: `s${++h2}` });
    else if (first.startsWith('> ')) out.push({ k: 'note', md: lines.map(s => s.replace(/^>\s?/, '')).join(' ') });
    else if (lines.every(s => s.startsWith('- '))) out.push({ k: 'ul', items: lines.map(s => s.slice(2)) });
    else if (lines.every(s => /^\d+\. /.test(s))) out.push({ k: 'ol', items: lines.map(s => s.replace(/^\d+\. /, '')) });
    else out.push({ k: 'p', md: text });
  }
  return out;
}
/** The shape of a body (kinds of blocks in order, directives with their arguments): equal in the six languages of an article. */
export const shape = (bs: Block[]) => bs.map(b => b.k === 'x' ? `x:${b.name}:${b.args.join(',')}` : b.k === 'ul' || b.k === 'ol' ? `${b.k}${b.items.length}` : b.k).join(' ');
/** The words a reader reads (figures count as one word each, link targets and marks are dropped). */
export function plain(bs: Block[]): string {
  const strip = (s: string) => s.replace(/\[([^\]]+)\]\([^)]*\)/g, '$1').replace(/\*\*/g, '').replace(/\{[^}]+\}/g, '0');
  return bs.map(b => b.k === 'x' ? strip(b.text) : 'items' in b ? b.items.map(strip).join(' ') : strip(b.md)).join(' ');
}
export const words = (s: string) => (s.match(/[\p{L}\p{N}][\p{L}\p{N}\p{M}’'-]*/gu) || []).length;
