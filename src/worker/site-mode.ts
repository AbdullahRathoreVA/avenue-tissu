// One switch between the real shop and a demonstration server (make-it-real, 18 Dec 2026). The Worker is the real shop
// by default: only `SITE_MODE=demo` (tests, a local `wrangler dev` with a throwaway env file) turns on the simulated
// order intake (POST /api/orders) and the two test-order buttons, which make orders with fictional addresses. The
// variable is never written in wrangler.jsonc, so a plain `wrangler deploy` can never bring them back.
import type { Env } from './chat.ts';

export const demoSite = (env: Pick<Env, 'SITE_MODE'>) => env.SITE_MODE === 'demo';
