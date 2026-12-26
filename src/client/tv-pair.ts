// Linking a workshop TV on « Staff, PINs and TV screen » (src/client/admin-team.ts): the parts that need no page.
// The checks of 5 Dec 2026 found that a double click on « Link the TV » sent the code twice, and the second answer
// (« unknown code »: the first request had used it) replaced the success with a red error; and that the list kept
// saying « not opened yet » until the page was opened again, while the TV was already showing the orders.

export type ScreenRow = { id: string; last_seen: string | null; revoked_at: string | null };
export type PairAnswer = { ok?: boolean; id?: string; again?: boolean };
export type PairResult = { kind: 'ok'; id?: string } | { kind: 'again' } | { kind: 'unknown' } | { kind: 'error'; err: unknown };

/** How long a TV's code is valid (PAIR_MINUTES in src/worker/workshop.ts). */
export const PAIR_MS = 10 * 60e3;
/** A screen seen within 15 minutes is « on air ». */
export const ON_AIR_MS = 15 * 60e3;
/** After a TV is linked with its code (it picks its link up within 3 s), the list is read again after these pauses. */
export const FOLLOW_CODE_MS = [3e3, 5e3, 7e3, 15e3, 30e3, 60e3];
/** After a TV link is made, someone still has to type it into the TV: longer pauses. */
export const FOLLOW_LINK_MS = [15e3, 30e3, 60e3, 120e3, 240e3];

/**
 * Sends the code typed on the TV, one request at a time: a second press (or Enter) while one runs does nothing. The
 * same code sent again after it was linked is still a success: the server no longer knows a code once its TV has
 * taken its link, and that is not « unknown or expired ».
 */
export function pairer(send: (code: string, name: string) => Promise<PairAnswer>, now = () => Date.now()) {
  let busy = false, last = '', at = 0;
  return {
    busy: () => busy,
    async submit(code: string, name: string): Promise<PairResult | null> {
      if (busy) return null;
      const digits = String(code || '').replace(/\D/g, '');
      busy = true;
      try {
        const r = await send(code, name);
        last = digits; at = now();
        return r.again ? { kind: 'again' } : { kind: 'ok', id: r.id };
      } catch (err) {
        const status = (err as { status?: number }).status;
        if (status === 404 && digits && digits === last && now() - at < PAIR_MS) return { kind: 'again' };
        return status === 404 ? { kind: 'unknown' } : { kind: 'error', err };
      } finally { busy = false; }
    },
  };
}

/** A screen's state: one just linked here with its code reads « linked » until its first call makes it « on air ». */
export function screenState(s: ScreenRow, now: number, fresh = false): [string, 'ok' | 'info' | 'warn' | 'muted'] {
  if (s.revoked_at) return ['revoked', 'muted'];
  if (s.last_seen && now - Date.parse(s.last_seen) < ON_AIR_MS) return ['on air', 'ok'];
  if (s.last_seen || fresh) return ['linked', 'info'];
  return ['not opened yet', 'warn'];
}

/** Reads the list again after each pause until `load` says the screen is on air (or the pauses run out); returns a stop. */
export function follow(load: () => Promise<boolean>, steps: number[], wait: (f: () => void, ms: number) => unknown = (f, ms) => setTimeout(f, ms)) {
  let i = 0, stopped = false;
  const next = () => {
    if (stopped || i >= steps.length) return;
    wait(async () => {
      if (stopped) return;
      let done = false;
      try { done = await load(); } catch { /* read again at the next pause */ }
      if (!done) next();
    }, steps[i++]);
  };
  next();
  return () => { stopped = true; };
}
