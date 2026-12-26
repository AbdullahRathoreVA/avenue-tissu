// Small UI kit for the back office (no framework).
import type { DB, Lang } from '../core/types.ts';
import { alang, locale, tr, trRows } from './admin-i18n.ts';

export const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
export const eur = (m: number) => new Intl.NumberFormat(locale(), { style: 'currency', currency: 'EUR' }).format(m / 100);
export const num = (n: number, d = 0) => new Intl.NumberFormat(alang() === 'fr' ? 'fr-FR' : 'en-GB', { maximumFractionDigits: d }).format(n);
export const metres = (cm: number) => `${num(cm / 100, 2)} m`;
export const qty = (unit: string, q: number) => (unit === 'm' ? metres(q) : `${q} ${alang() === 'fr' ? 'pce' : 'pc'}`);
export const today = () => new Date().toISOString().slice(0, 10);
export const thisMonth = () => today().slice(0, 7);
export const pill = (text: string, kind: 'ok' | 'warn' | 'bad' | 'info' | 'muted' = 'info') => `<span class="pill pill-${kind}">${esc(text)}</span>`;
export function table(cols: { h: string; r?: boolean }[], rows: string[][], empty = 'Nothing here yet.') {
  if (!rows.length) return `<p class="muted">${esc(empty)}</p>`;
  return `<div class="tbl"><table><thead><tr>${cols.map(c => `<th${c.r ? ' class="r"' : ''}>${esc(c.h)}</th>`).join('')}</tr></thead><tbody>${rows.map(r => `<tr>${r.map((c, i) => `<td${cols[i]?.r ? ' class="r"' : ''}${cols[i]?.h ? ` data-label="${esc(cols[i].h)}"` : ''}>${c}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
}
export const kpi = (label: string, value: string, sub = '', href = '') => `<${href ? `a href="${href}"` : 'div'} class="kpi"><span>${esc(label)}</span><strong>${value}</strong>${sub ? `<small>${sub}</small>` : ''}</${href ? 'a' : 'div'}>`;
export const field = (name: string, label: string, value: unknown = '', type = 'text', extra = '') =>
  `<label class="f"><span>${esc(label)}</span><input name="${name}" type="${type}" value="${esc(value)}" ${extra}></label>`;
export const select = (name: string, label: string, opts: [string, string][], value = '', extra = '') =>
  `<label class="f"><span>${esc(label)}</span><select name="${name}" ${extra}>${opts.map(([v, l]) => `<option value="${esc(v)}"${v === value ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select></label>`;
export const area = (name: string, label: string, value = '', extra = '') => `<label class="f"><span>${esc(label)}</span><textarea name="${name}" rows="3" ${extra}>${esc(value)}</textarea></label>`;
export const checks = (name: string, label: string, opts: [string, string][], values: string[]) =>
  `<fieldset class="f"><legend>${esc(label)}</legend><div class="checks">${opts.map(([v, l]) => `<label><input type="checkbox" name="${name}" value="${v}"${values.includes(v) ? ' checked' : ''}> ${esc(l)}</label>`).join('')}</div></fieldset>`;
export function spark(values: number[], w = 280, h = 56) {
  if (!values.length) return '';
  const max = Math.max(1, ...values), step = w / Math.max(1, values.length - 1);
  const pts = values.map((v, i) => `${Math.round(i * step)},${Math.round(h - (v / max) * (h - 4) - 2)}`).join(' ');
  return `<svg class="spark" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" aria-hidden="true"><polyline points="${pts}" fill="none" stroke="currentColor" stroke-width="2"/></svg>`;
}
export function bars(items: [string, number][], fmt: (n: number) => string = n => num(n)) {
  const max = Math.max(1, ...items.map(i => i[1]));
  return `<div class="bars">${items.map(([k, v]) => `<div class="bar"><span>${esc(k)}</span><i style="--w:${Math.round(v * 100 / max)}%"></i><b>${fmt(v)}</b></div>`).join('')}</div>`;
}
export function csv(rows: (string | number)[][]) { return rows.map(r => r.map(c => { const s = String(c ?? ''); return /[",;\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; }).join(';')).join('\n'); }
export function download(name: string, text: string, type = 'text/csv;charset=utf-8') { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['﻿' + text], { type })); a.download = name; a.click(); }
export const nameOf = (db: DB, id: string, l: Lang = alang()) => { const p = db.products.find(x => x.id === id); return p ? (p.name[l] || p.name.fr || id) : id; };
export const idem = () => `k-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
export function formData(f: HTMLFormElement) {
  const o: Record<string, string> = {}, m: Record<string, string[]> = {};
  new FormData(f).forEach((v, k) => { if (k in o) (m[k] ||= [o[k]]).push(String(v)); else o[k] = String(v); });
  return { get: (k: string) => o[k] ?? '', all: (k: string) => m[k] || (k in o ? [o[k]] : []), num: (k: string) => Number(o[k] || 0), cents: (k: string) => Math.round(Number(String(o[k] || '0').replace(',', '.')) * 100) };
}

/** Replace an export button with three: Excel (colourful workbook), PDF (branded print) and CSV. */
export function exportBtns(btn: Element | null, get: () => { name: string; title: string; rows: (string | number)[][]; sum?: boolean }) {
  if (!btn) return;
  const g = document.createElement('span'); g.className = 'exp';
  g.innerHTML = '<button type="button" class="btn ghost exp-x" data-x>Excel</button><button type="button" class="btn ghost exp-p" data-p>PDF</button><button type="button" class="btn ghost" data-c>CSV</button>';
  btn.replaceWith(g);
  // the sheet is built from the English rows (money columns are recognised by their English headings), then shown in the chosen language
  const sheet = async () => { const X = await import('./xlsx.ts'), t = get(), s = X.fromRows(t.name, t.title, t.rows, { sum: t.sum, accent: ['Products', 'Orders', 'Supplier statement', 'Monthly accounts', 'Journal'].indexOf(t.title) }); return { X, s: { ...s, title: tr(s.title), note: tr(s.note), cols: s.cols.map(c => ({ ...c, h: tr(c.h) })), rows: s.rows.map(r => r.map(v => (typeof v === 'string' ? tr(v) : v))), totals: s.totals?.map(v => (typeof v === 'string' ? tr(v) : v)) } }; };
  g.querySelector('[data-x]')!.addEventListener('click', async () => { const { X, s } = await sheet(); X.save(`${s.name}.xlsx`, X.xlsx([s])); });
  g.querySelector('[data-p]')!.addEventListener('click', async () => { const w = window.open('', '_blank'); const { X, s } = await sheet(); X.printSheet(s, w); });
  g.querySelector('[data-c]')!.addEventListener('click', () => { const t = get(); download(t.name.endsWith('.csv') ? t.name : `${t.name}.csv`, csv(trRows(t.rows))); });
}
