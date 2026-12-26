// One way for every live page (AI chats, staff and TV, workshop, shared catalogue, leads, reviews, visitors) to say
// that it needs a sign-in: a short reason and one button, "Sign in again". No page ever asks for a key or a token: the
// owner's code is typed once, at the main sign-in, and the server session it opens is what these pages use.
import { esc } from './admin-ui.ts';

export type Gate = 'expired' | 'owner' | 'staff';
const WHY: Record<Gate, string> = {
  expired: 'Your session has ended. Sign in again to continue.',
  owner: 'This page shows live data from the website. Sign in with the owner code to open it.',
  staff: 'Sign in with your personal code to see the live orders.',
};
/** The panel shown instead of a live page: why, and one button that goes back to the sign-in card. */
export const signInAgain = (why: Gate = 'expired', title = '') => `<section class="panel gate" role="status">${title ? `<h2>${esc(title)}</h2>` : ''}<p>${esc(WHY[why])}</p><p><button type="button" class="btn" data-account-signin>Sign in again</button></p></section>`;
/** What a failed server call shows: the sign-in button when the session ended, a plain message otherwise. */
export const failure = (e: unknown, what = 'No connection to the server.') => (e as { status?: number })?.status === 401 ? signInAgain('expired') : `<p class="flash bad">${esc(what)}</p>`;
