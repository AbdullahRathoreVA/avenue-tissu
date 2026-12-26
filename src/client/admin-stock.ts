// Inventory of the real fabrics (the shared designs on the server): one row per colourway with its own photo, its
// reference and its stock. Until stock is counted for a colourway, the row says so instead of showing a number.
// The sample fabrics' rolls stay in the main inventory table, each with its swatch picture.
import { designAsset, type DesignRecord } from '../core/design.ts';
import { esc, num, pill, table } from './admin-ui.ts';
import { api } from './live.ts';
import { failure } from './admin-session.ts';

type Stock = { mode?: 'untracked' | 'metres' | 'pieces'; qty?: number; status?: 'in' | 'low' | 'out' | 'soon' };
type Colour = DesignRecord['draft']['colours'][number] & { sku?: string; stock?: Stock };
const STATE: Record<string, [string, 'ok' | 'warn' | 'bad' | 'info']> = { in: ['in stock', 'ok'], low: ['low', 'warn'], out: ['out of stock', 'bad'], soon: ['back soon', 'info'] };

function stockCell(s?: Stock) {
  const amount = s?.mode === 'metres' && typeof s.qty === 'number' ? `${num(s.qty / 100, 1)} m` : s?.mode === 'pieces' && typeof s.qty === 'number' ? `${num(s.qty)} pc` : '';
  const state = s?.status && STATE[s.status] ? pill(STATE[s.status][0], STATE[s.status][1]) : '';
  return amount || state ? `${amount}${amount && state ? ' ' : ''}${state}` : pill('stock not counted yet', 'muted');
}
/** The real fabrics' table for the Inventory page ('' when there is none yet). */
export async function realStock(): Promise<string> {
  let designs: DesignRecord[];
  let raw = new Set<string>();
  try { const r = await api<{ designs: DesignRecord[]; rolls?: string[] }>('/api/admin/designs', {}, true); designs = r.designs; raw = new Set(r.rolls || []); }
  catch (e) { return `<section class="panel"><h2>Real fabrics</h2>${failure(e, 'The real fabrics could not be loaded.')}</section>`; }
  const rows = designs.flatMap(d => (d.draft.colours as Colour[]).map((c, i) => [
    `<div class="inventory-fabric">${c.original && !raw.has(c.original) ? `<img src="${esc(designAsset(c.original, true))}?s=thumb" width="44" height="44" alt="" loading="lazy">` : '<span class="thumb-missing" aria-hidden="true"></span>'}<div><a href="#/design/${esc(d.id)}" data-no-tr>${esc(d.draft.name || d.reference)}</a><br><small data-no-tr>${esc(c.name || '—')}</small></div></div>`,
    `<span data-no-tr>${esc(c.sku || `${d.reference} · ${String(i + 1).padStart(2, '0')}`)}</span>`,
    stockCell(c.stock),
    d.published ? pill('Published', 'ok') : pill('Draft', 'muted'),
  ]));
  if (!rows.length) return '';
  return `<section class="panel"><h2>Real fabrics</h2><p class="muted">One line per colourway, with its own photo. A colourway whose stock has not been counted says so, rather than showing a number.</p>
${table([{ h: 'Fabric' }, { h: 'Reference' }, { h: 'Stock' }, { h: 'State' }], rows)}</section>`;
}
