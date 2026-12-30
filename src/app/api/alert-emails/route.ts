import { NextResponse, type NextRequest } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { alertMail, type MailItem } from '@/lib/crm/alert-mail';
import { CRM_HOSTS } from '@/lib/crm-host';
import { mailSetup, microsoftToken, sendMail } from '@/lib/crm/microsoft-mail';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

type Waiting = { ids: string[]; email: string; items: MailItem[] };

/**
 * The database calls this when an alert email is waiting. The call carries
 * nothing and the answer says nothing, so calling it from outside does no more
 * than look for waiting emails a little early.
 *
 * It only ever sends from the live site. Every other copy answers 204.
 */
export async function POST(request: NextRequest) {
  const done = () => new NextResponse(null, { status: 204 });
  if (process.env.VERCEL_ENV !== 'production') return done();

  const key = process.env.MMD_ALERT_EMAIL_KEY?.trim();
  const setup = mailSetup(process.env);
  if (!key) return done();

  const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    db: { schema: process.env.NEXT_PUBLIC_SUPABASE_SCHEMA ?? 'proj_mmd' },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const note = (ids: string[], error: string | null = null, putBack = false) => db.rpc('note_alert_emails', { p_key: key, p_ids: ids, p_error: error, p_put_back: putBack });

  const { data, error } = await db.rpc('take_alert_emails', { p_key: key });
  if (error) { console.error('alert emails: the list could not be read', error.code); return done(); }
  const waiting = (data ?? []) as Waiting[];
  if (waiting.length === 0) return done();

  // Nothing could be tried, so none of these uses up a try.
  const all = waiting.flatMap((w) => w.ids);
  if (!setup) { await note(all, 'The Microsoft settings are missing in Vercel', true); return done(); }
  const vercelToken = request.headers.get('x-vercel-oidc-token');
  if (!vercelToken) { await note(all, 'Vercel gave no token. Check that OIDC is on for this project', true); return done(); }
  const token = await microsoftToken(setup, vercelToken);
  if (!token.ok) { await note(all, token.error, true); return done(); }

  for (const w of waiting) {
    const sent = await sendMail(setup, token.value, w.email, alertMail(w.items, `https://${CRM_HOSTS[0]}`));
    await note(w.ids, sent.ok ? null : sent.error);
  }
  return done();
}
