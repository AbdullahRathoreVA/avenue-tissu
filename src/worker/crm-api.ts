// One door for the CRM (src/worker/index.ts sends these paths here):
// - the shop, public: POST /api/newsletter, POST /api/contact (same origin, rate limited), GET/POST /api/unsubscribe
//   (links in e-mails, RFC 8058 one-click: no cookie, no origin check);
// - the owner, under /api/admin/crm/: leads, notes, campaigns, sender identity, unsubscribe imports and the lead finder
//   (owner session or the owner key, same origin only).
// The daily Cron Trigger calls dailyFinder() (src/worker/finder.ts). Nothing here sends an e-mail or contacts anyone.
import { json } from './chat.ts';
import { ownerAuthorized, sameOrigin } from './owner.ts';
import { crmAdmin, crmPublic, crmSchema, type CrmEnv } from './crm.ts';
import { finder, dailyFinder } from './finder.ts';

export const isCrmPath = (p: string) => p === '/api/newsletter' || p === '/api/contact' || p === '/api/unsubscribe' || p.startsWith('/api/admin/crm/');

export async function crm(req: Request, env: CrmEnv, url: URL): Promise<Response> {
  const db = env.DB, p = url.pathname;
  if (!db) return json({ error: 'storage unavailable' }, 503);
  if (!p.startsWith('/api/admin/crm/')) return crmPublic(req, env, url);
  if (!sameOrigin(req)) return json({ error: 'forbidden' }, 403);
  if (!(await ownerAuthorized(req, env))) return json({ error: 'unauthorized' }, 401);
  await crmSchema(db);
  if (p === '/api/admin/crm/finder' || p.startsWith('/api/admin/crm/finder/')) return finder(req, env, url, db);
  return (await crmAdmin(req, env, url, db)) || json({ error: 'not found' }, 404);
}

export { dailyFinder };
