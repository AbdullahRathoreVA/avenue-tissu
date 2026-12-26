// The owner's test e-mail (Client reviews → Shop mailbox): one message from the shop's support mailbox to the same
// mailbox, and to no other address (the server fixes it), through the mailer that sends the shipping e-mails and the
// review invites. The mail server's own answer shows under the button, word for word.
import { BRAND } from '../config/brand.ts';
import { esc } from './admin-ui.ts';
import { api } from './live.ts';
import { failure } from './admin-session.ts';

type Answer = { ok: boolean; to: string; answer: string; error?: string };

export const mailTestHtml = () => `<section class="panel" data-mail-test><h2>Shop mailbox</h2>
<p class="muted"><span>Send a test e-mail sends one message from the shop’s support mailbox to the same mailbox, and to no other address, through the mailer that sends the shipping e-mails and the review invites. The mail server’s answer shows below.</span> <code data-no-tr>${esc(BRAND.email)}</code></p>
<p class="actions"><button type="button" class="btn ghost" data-mail-test-send>Send a test e-mail</button></p>
<div data-mail-test-out aria-live="polite"></div></section>`;

/** The answer under the button: what the server said, never made up. */
export function mailTestResult(r: Answer): string {
  const said = r.answer ? `<p><span>The mail server answered:</span> <code data-no-tr>${esc(r.answer)}</code></p>` : '';
  if (r.ok) return `<p class="flash ok" role="status"><span>Sent to</span> <b data-no-tr>${esc(r.to)}</b></p>${said}`;
  if (r.error === 'no-mail-password') return '<p class="flash warn" role="status">Nothing was sent: the mail password is not set yet.</p>';
  return `<p class="flash bad" role="alert">Not sent.</p>${said || (r.error ? `<p><code data-no-tr>${esc(r.error)}</code></p>` : '')}`;
}

export function bindMailTest(root: HTMLElement) {
  const box = root.querySelector<HTMLElement>('[data-mail-test]');
  if (!box) return;
  const out = box.querySelector<HTMLElement>('[data-mail-test-out]')!;
  box.querySelector<HTMLButtonElement>('[data-mail-test-send]')!.addEventListener('click', async e => {
    const b = e.currentTarget as HTMLButtonElement;
    b.disabled = true; out.innerHTML = '<p class="muted">Sending…</p>';
    try { out.innerHTML = mailTestResult(await api<Answer>('/api/admin/mail/test', { method: 'POST', body: {} }, true)); }
    catch (err) { out.innerHTML = failure(err, 'The test e-mail could not be sent.'); }
    finally { b.disabled = false; }
  });
}
