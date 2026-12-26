// Staff use a personal code; owner authentication uses a server session cookie.
export const STAFF_KEY = 'linore.staff';
export type StaffSession = { token: string; name: string; role: 'staff' | 'operations'; expires: string };

export function staffSession(): StaffSession | null {
  try { const s = JSON.parse(localStorage.getItem(STAFF_KEY) || 'null') as StaffSession | null; return s && Date.parse(s.expires) > Date.now() ? s : null; } catch { return null; }
}
export const ownerSignedIn = async () => { try { return (await api<{ owner: boolean }>('/api/admin/session')).owner === true; } catch { return false; } };
export const signOutOwner = () => api('/api/admin/session', { method: 'DELETE' });
/** Call the workshop API as the signed-in staff member (or the owner); errors carry the HTTP status. */
export async function api<T>(path: string, init: { method?: string; body?: unknown } = {}, asOwner = false): Promise<T> {
  const auth = asOwner ? undefined : staffSession()?.token;
  const r = await fetch(path, {
    method: init.method || 'GET', cache: 'no-store',
    headers: { ...(init.body !== undefined ? { 'content-type': 'application/json' } : {}), ...(auth ? { authorization: `Bearer ${auth}` } : {}) },
    ...(init.body !== undefined ? { body: JSON.stringify(init.body) } : {}),
  });
  const j = await r.json().catch(() => ({})) as { error?: string };
  if (!r.ok) throw Object.assign(new Error(j.error || `HTTP ${r.status}`), { status: r.status });
  return j as T;
}
export async function signOutStaff() {
  const s = staffSession();
  try { localStorage.removeItem(STAFF_KEY); } catch { /* storage blocked */ }
  if (s) await fetch('/api/staff/logout', { method: 'POST', headers: { authorization: `Bearer ${s.token}` } }).catch(() => null);
}
