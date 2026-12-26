// The owner's test e-mail (« Envoyer un e-mail d’essai », Client reviews → Shop mailbox): ONE message from the shop's
// support mailbox to the same mailbox, through the mailer that sends the shipping e-mails and the review invites, and the
// mail server's own answer back to the admin, word for word. The address is fixed here (MAIL_FROM): nothing in the
// request can send it anywhere else. Owner only; a GET or a visitor gets nothing and nothing is sent.
import { BRAND } from '../config/brand.ts';
import { json } from './chat.ts';
import { ownerAuthorized } from './owner.ts';
import { MAIL_FROM, mailerReady, sendMailAnswer, type MailEnv } from './mail.ts';
import { mimeMessage, newMessageId } from './review-mail.ts';

export const MAIL_TEST_PATH = '/api/admin/mail/test';

const esc = (s: string) => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));

/** The test message: French, from and to the support mailbox. */
export function testMessage(at: Date): string {
  const when = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'long', timeStyle: 'short', timeZone: 'Europe/Paris' }).format(at);
  const lines = [
    'Bonjour,',
    `Ceci est un e-mail d’essai envoyé depuis le back-office ${BRAND.name} (bouton « Envoyer un e-mail d’essai »), de la boîte ${MAIL_FROM} vers elle-même.`,
    'Il passe par le même envoi que les e-mails d’expédition et les invitations à donner un avis. Aucun client ne l’a reçu.',
    `Envoyé le ${when} (heure de Paris).`,
  ];
  return mimeMessage({ from: MAIL_FROM, fromName: BRAND.name, to: MAIL_FROM, subject: `E-mail d’essai · ${BRAND.name}`, text: lines.join('\r\n\r\n'),
    html: `<!doctype html><html lang="fr"><body>${lines.map(l => `<p>${esc(l)}</p>`).join('')}</body></html>`,
    lang: 'fr', id: newMessageId(MAIL_FROM.split('@')[1]), date: at });
}

export async function mailTest(req: Request, env: MailEnv): Promise<Response> {
  if (req.method !== 'POST') return json({ error: 'method not allowed' }, 405);
  if (!(await ownerAuthorized(req, env))) return json({ error: 'unauthorized' }, 401);
  if (!mailerReady(env)) return json({ ok: false, to: MAIL_FROM, error: 'no-mail-password', answer: '' });
  const { sent, answer } = await sendMailAnswer(env, MAIL_FROM, testMessage(new Date()));
  return json(sent.ok ? { ok: true, to: MAIL_FROM, answer } : { ok: false, to: MAIL_FROM, answer, error: sent.error, code: sent.code });
}
