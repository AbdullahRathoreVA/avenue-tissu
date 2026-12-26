// Demonstration data in Settings (owner's point 7 of 3 Dec 2026). The team trains on the made-up business, so it stays
// until the owner gives the word. This panel explains what is a demonstration, opens an example of each paper, and
// holds the owner's one press that makes the admin fully real: a backup file is downloaded first (the server's
// demonstration records and this browser's copy of the made-up business), then the server removes exactly what the
// backup holds (worker/demo-data.ts) and every browser drops the made-up business at its next visit.
// BUILT, NOT RUN: the owner decides the day. Nothing here runs by itself.
import type { DB } from '../core/types.ts';
import { isReal, withoutDemo } from '../core/db.ts';
import { api } from './live.ts';
import { loadDb, tx } from './backend.ts';
import { alang } from './admin-i18n.ts';
import { esc } from './admin-ui.ts';
import { bindExamplePapers, examplePapersHtml } from './admin-items.ts';

const loc = (en: string, fr: string) => alang() === 'fr' ? fr : en;
type Counts = { workshop_orders: number; shipments: number; print_jobs: number; invoices: number };
type Status = { counts: Counts; fingerprint: string; removedAt: string | null };
type Backup = Status & { madeAt: string; tables: Record<string, unknown[]> };

/** What the made-up business of this browser holds, in the words of the panel. */
export const localDemo = (db: DB) => ({ products: db.products.filter(p => !(p as { real?: true }).real).length, orders: db.orders.length, customers: db.customers.length });
const day = (iso: string) => new Date(iso).toLocaleDateString(alang() === 'fr' ? 'fr-FR' : 'en-IE', { day: 'numeric', month: 'long', year: 'numeric' });

let asked: Promise<string | null> | null = null;
/** When the demonstration data was removed (null: never). One short question per page load; no answer means "not removed". */
export function demoRemovedAt(): Promise<string | null> {
  asked ||= (async () => {
    try {
      const c = new AbortController(), t = setTimeout(() => c.abort(), 2500);
      const r = await fetch('/api/demo-data/status', { cache: 'no-store', signal: c.signal });
      clearTimeout(t);
      return r.ok ? ((await r.json()) as { removedAt?: string | null }).removedAt || null : null;
    } catch { return null; }
  })();
  return asked;
}
/** Once the owner removed the demonstration data, this browser's copy of the made-up business goes too (once). */
export async function syncDemoRemoval(): Promise<boolean> {
  const at = await demoRemovedAt();
  if (!at) return false;
  const db = await loadDb();
  if (isReal(db)) return false;
  await tx(d => { Object.assign(d, withoutDemo(d, at)); });
  try { localStorage.removeItem('linore.offers'); } catch { /* storage blocked */ }
  return true;
}

function save(name: string, value: unknown) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(value, null, 1)], { type: 'application/json' }));
  const a = Object.assign(document.createElement('a'), { href: url, download: name });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

export function demoPanelHtml(db: DB, owner: boolean): string {
  const l = localDemo(db), real = isReal(db);
  return `<section class="panel demo-panel" aria-labelledby="demo-h" data-demo-panel><h2 id="demo-h">${loc('Demonstration data', 'Données de démonstration')}</h2>
${real ? `<p class="flash ok">${loc('The demonstration data was removed. This admin now holds real records only.', 'Les données de démonstration ont été supprimées. Cet admin ne contient plus que de vrais enregistrements.')}</p>`
    : `<p>${loc('The admin holds a made-up business for training: its orders, customers, stock and figures are not real, and every made-up record is marked Démo. The public shop shows only the real fabrics.',
      'L’admin contient une entreprise fictive pour la formation : ses commandes, clientes, stocks et chiffres ne sont pas réels, et chaque enregistrement fictif porte la mention Démo. La boutique publique ne montre que les vrais tissus.')}</p>
<p class="muted" data-no-tr>${esc(loc(`In this browser: sample fabrics ${l.products}, demonstration orders ${l.orders}, made-up customers ${l.customers}.`, `Dans ce navigateur : tissus d’exemple ${l.products}, commandes de démonstration ${l.orders}, clientes fictives ${l.customers}.`))}</p>`}
${real ? '' : `<p><button class="btn ghost" data-reset>${loc('Start the training again (this browser)', 'Recommencer la formation (ce navigateur)')}</button></p>`}
${owner && !real ? `<details class="demo-remove"><summary>${loc('Go fully real: remove the demonstration data', 'Passer au réel : supprimer les données de démonstration')}</summary>
<p><strong>${loc('Only when the owner has decided that training is over.', 'Seulement quand le propriétaire a décidé que la formation est terminée.')}</strong> ${loc('One press does three things, in this order:', 'Un seul appui fait trois choses, dans cet ordre :')}</p>
<ol><li>${loc('downloads a backup file of every demonstration record;', 'télécharge un fichier de sauvegarde de chaque enregistrement de démonstration ;')}</li>
<li>${loc('asks you to confirm, with the number of records;', 'vous demande de confirmer, avec le nombre d’enregistrements ;')}</li>
<li>${loc('removes the demonstration orders, parcels and invoices from the server, and the made-up business from this admin.', 'supprime du serveur les commandes, colis et factures de démonstration, et de cet admin l’entreprise fictive.')}</li></ol>
<p class="muted">${loc('Real fabrics, stock, real orders and invoices, the ledgers, leads, chats and reviews are never touched. The removal cannot be undone from the admin: keep the backup file.',
    'Les vrais tissus, le stock, les vraies commandes et factures, les comptes, les prospects, les conversations et les avis ne sont jamais touchés. L’admin ne permet pas d’annuler la suppression : gardez le fichier de sauvegarde.')}</p>
<p data-demo-counts class="muted" aria-live="polite"></p>
<p><button class="btn ghost bad" data-demo-remove>${loc('Remove the demonstration data', 'Supprimer les données de démonstration')}</button></p><p data-demo-msg role="status"></p></details>` : ''}</section>
${examplePapersHtml()}`;
}

/** `reset` starts the training again; `done` redraws the page after a removal. */
export function bindDemoPanel(root: HTMLElement, owner: boolean, reset: () => Promise<void>, done: () => void) {
  bindExamplePapers(root);
  const panel = root.querySelector<HTMLElement>('[data-demo-panel]');
  if (!panel) return;
  panel.querySelector('[data-reset]')?.addEventListener('click', async () => {
    if (confirm(loc('Start the training again? The made-up business of this browser goes back to its first state.', 'Recommencer la formation ? L’entreprise fictive de ce navigateur revient à son état de départ.'))) await reset();
  });
  const btn = panel.querySelector<HTMLButtonElement>('[data-demo-remove]'), msg = panel.querySelector<HTMLElement>('[data-demo-msg]'), cnt = panel.querySelector<HTMLElement>('[data-demo-counts]');
  if (!owner || !btn || !msg) return;
  const say = (text: string, ok = false) => { msg.className = ok ? 'flash ok' : 'flash'; msg.textContent = text; };
  const line = (c: Counts) => loc(`On the server now: demonstration orders ${c.workshop_orders}, parcels ${c.shipments}, DEMO- invoices ${c.invoices}.`, `Sur le serveur actuellement : commandes de démonstration ${c.workshop_orders}, colis ${c.shipments}, factures DEMO- ${c.invoices}.`);
  panel.querySelector('details')?.addEventListener('toggle', async e => {
    if (!(e.target as HTMLDetailsElement).open || !cnt) return;
    try { cnt.textContent = line((await api<Status>('/api/admin/demo-data', {}, true)).counts); } catch { cnt.textContent = loc('Sign in as the owner on the live site to see the server’s demonstration records.', 'Connectez-vous comme propriétaire sur le site en ligne pour voir les enregistrements de démonstration du serveur.'); }
  });
  btn.addEventListener('click', async () => {
    btn.disabled = true;
    try {
      // 1. the backup first: the server's demonstration records and this browser's made-up business, in one file
      const backup = await api<Backup>('/api/admin/demo-data/backup', {}, true), db = await loadDb();
      save(`avenue-tissu-demo-backup-${backup.madeAt.slice(0, 10)}.json`, { ...backup, thisBrowser: db });
      // 2. one clear question
      const c = backup.counts, l = localDemo(db);
      const ok = confirm(loc(`The backup file was downloaded. Remove for good from the server: demonstration orders ${c.workshop_orders}, parcels ${c.shipments}, DEMO- invoices ${c.invoices}; and from this admin the made-up business (orders ${l.orders}, customers ${l.customers}, sample fabrics ${l.products})?`,
        `Le fichier de sauvegarde a été téléchargé. Supprimer définitivement du serveur : commandes de démonstration ${c.workshop_orders}, colis ${c.shipments}, factures DEMO- ${c.invoices} ; et de cet admin l’entreprise fictive (commandes ${l.orders}, clientes ${l.customers}, tissus d’exemple ${l.products}) ?`));
      if (!ok) { say(loc('Nothing was removed. The backup file stays in your downloads.', 'Rien n’a été supprimé. Le fichier de sauvegarde reste dans vos téléchargements.'), true); return; }
      // 3. the server removes exactly what the backup holds, then this browser follows
      const r = await api<{ removedAt: string }>('/api/admin/demo-data/remove', { method: 'POST', body: { fingerprint: backup.fingerprint } }, true);
      await tx(d => { Object.assign(d, withoutDemo(d, r.removedAt)); });
      try { localStorage.removeItem('linore.offers'); } catch { /* storage blocked */ }
      asked = Promise.resolve(r.removedAt);
      alert(loc(`Done on ${day(r.removedAt)}: the admin now holds real records only. Keep the backup file.`, `Fait le ${day(r.removedAt)} : l’admin ne contient plus que de vrais enregistrements. Gardez le fichier de sauvegarde.`));
      done();
    } catch (e) {
      const m = (e as Error).message;
      say(m === 'backup-outdated' ? loc('A demonstration record changed while you were reading. Press the button again: a new backup will be downloaded.', 'Un enregistrement de démonstration a changé entre-temps. Appuyez de nouveau : une nouvelle sauvegarde sera téléchargée.')
        : m === 'unauthorized' ? loc('Only the owner, signed in on the live site, can remove the demonstration data.', 'Seul le propriétaire, connecté sur le site en ligne, peut supprimer les données de démonstration.')
          : loc('Nothing was removed: the server could not be reached. Try again later.', 'Rien n’a été supprimé : le serveur est injoignable. Réessayez plus tard.'));
    } finally { btn.disabled = false; }
  });
}
