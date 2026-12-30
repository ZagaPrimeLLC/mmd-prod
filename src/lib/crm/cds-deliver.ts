import { headers } from 'next/headers';
import { mailSetup, microsoftToken, sendMail } from './microsoft-mail';

/**
 * Hands a CDS email to MMD's own Microsoft 365. Same sign in as the alert
 * emails. MMD_CDS_FROM sends it from another mailbox than the alerts, such as
 * the CDS administrator's own, once Microsoft allows the app to use it.
 */
export type Sender = { ready: true; from: string } | { ready: false; why: string };
export type Delivered = { status: 'sent' } | { status: 'failed' | 'unsure'; error: string };

const setup = () => {
  const s = mailSetup(process.env);
  return s && { ...s, from: process.env.MMD_CDS_FROM?.trim() || s.from };
};

// TEST COPY ONLY. Nothing leaves. An address with fail or drop in it shows what those look like.
const practice = process.env.NEXT_PUBLIC_MMD_TEST_COPY === '1';

export function sender(): Sender {
  if (practice) return { ready: true, from: 'practice@example.com' };
  if (process.env.VERCEL_ENV !== 'production') return { ready: false, why: 'Only the live CRM can send. This is a copy.' };
  const s = setup();
  return s ? { ready: true, from: s.from } : { ready: false, why: 'MMD’s Microsoft 365 is not connected to the CRM yet.' };
}

export async function deliver(mail: { to: string; subject: string; text: string }): Promise<Delivered> {
  if (practice) {
    await new Promise((r) => setTimeout(r, 700));
    if (/fail/i.test(mail.to)) return { status: 'failed', error: 'Practice only: the mail service refused it' };
    if (/drop/i.test(mail.to)) return { status: 'unsure', error: 'Practice only: the connection dropped' };
    return { status: 'sent' };
  }
  const s = setup();
  if (!s || !sender().ready) return { status: 'failed', error: 'Sending is not switched on' };
  const vercelToken = (await headers()).get('x-vercel-oidc-token');
  if (!vercelToken) return { status: 'failed', error: 'Vercel gave no token. Check that OIDC is on for this project' };
  const token = await microsoftToken(s, vercelToken);
  if (!token.ok) return { status: 'failed', error: token.error };
  const sent = await sendMail(s, token.value, mail.to, mail);
  return sent.ok ? { status: 'sent' } : { status: sent.unsure ? 'unsure' : 'failed', error: sent.error };
}
