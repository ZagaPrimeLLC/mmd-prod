'use server';

import { officeDay } from '@/lib/crm/cds';
import { refreshCdsCard } from '@/lib/crm/cds-card';
import { deliver, sender } from '@/lib/crm/cds-deliver';
import { MAX_PEOPLE, cdsMail, isCode, isEmail, isUserId, type MailKind } from '@/lib/crm/cds-mail';
import { looksPrivate } from '@/lib/crm/staff-import';
import { NO_WRITE, PRIVATE, UUID, ctx, touched } from '@/lib/crm/staff-save';
import { moveOn } from '@/lib/crm/steps-data';

export type CdsSend = { id: string; kind: MailKind; to: string; signedBy: string; people: { id: string; userId: string; code: string }[] };
export type CdsSent = { ok: true; message: string } | { ok: false; error: string; /** It may have gone, so do not offer to send it again. */ over?: true };

/**
 * Sends one email to CDS and records that it went: who sent it, when, to whom
 * and about whom. The UserIDs and codes go into the email and nowhere else.
 * Keep them out of every error, log line and answer below.
 */
export async function sendCds(input: CdsSend): Promise<CdsSent> {
  const { supabase, canWrite } = await ctx();
  if (!canWrite) return { ok: false, error: NO_WRITE };

  const { id, kind } = input ?? {};
  const to = String(input?.to ?? '').trim();
  const signedBy = String(input?.signedBy ?? '').trim();
  const people = Array.isArray(input?.people) ? input.people : [];
  if (!UUID.test(String(id)) || (kind !== 'request' && kind !== 'removal')) return { ok: false, error: 'Reload the page and try again.' };
  if (!isEmail(to)) return { ok: false, error: 'Check the address it goes to.' };
  if (!signedBy || signedBy.length > 120) return { ok: false, error: 'Enter the name it is signed with.' };
  if (looksPrivate(signedBy)) return { ok: false, error: PRIVATE };
  if (people.length === 0 || people.length > MAX_PEOPLE) return { ok: false, error: `Choose between 1 and ${MAX_PEOPLE} people.` };
  if (!people.every((p) => UUID.test(String(p?.id))) || new Set(people.map((p) => p.id)).size !== people.length) return { ok: false, error: 'Reload the page and try again.' };
  if (!people.every((p) => isUserId(String(p.userId)) && isCode(String(p.code)))) return { ok: false, error: 'Everyone needs a UserID and a four digit verification code.' };

  const from = sender();
  if (!from.ready) return { ok: false, error: `Nothing was sent. ${from.why}` };

  // Written first, so an email can never go without a record of it.
  const { data: record, error } = await supabase.from('cds_emails')
    .insert({ id, kind, employee_ids: people.map((p) => p.id), sent_to: to, sent_from: from.from, signed_by: signedBy })
    .select('names').single();
  if (error || !record) {
    if (error?.code === '23505') return { ok: false, error: 'This email was already sent once. Reload the page to see it.', over: true };
    return { ok: false, error: 'Nothing was sent, because the record of it could not be saved. Reload the page and try again.' };
  }
  const names = record.names as string[];

  const mail = cdsMail(kind, people.map((p, i) => ({ name: names[i], userId: p.userId, code: p.code })), signedBy);
  const result = await deliver({ to, ...mail });
  const { error: noted } = await supabase.from('cds_emails')
    .update({ status: result.status, error: result.status === 'sent' ? null : result.error.slice(0, 200) }).eq('id', id);
  if (noted) console.error('CDS email: outcome not recorded', noted.code);

  if (result.status === 'failed') { touched(); return { ok: false, error: `Nothing was sent. ${result.error}.` }; }
  if (result.status === 'unsure') {
    touched();
    return { ok: false, over: true, error: `This may or may not have gone. ${result.error}. Look in the Sent folder of ${from.from} before you send it again.` };
  }

  const ids = people.map((p) => p.id), today = officeDay();
  const { error: marked } = await supabase.from('cds_access').upsert(
    ids.map((employee_id) => (kind === 'request' ? { employee_id, prior_login: 'yes', requested_on: today } : { employee_id, removal_requested_on: today })),
    { onConflict: 'employee_id' });
  if (!marked) { await moveOn(supabase, ids); await refreshCdsCard(supabase); }
  touched(ids.length === 1 ? ids[0] : undefined);
  const who = ids.length === 1 ? names[0] : `${ids.length} people`;
  return { ok: true, message: `Sent to ${to} for ${who}.${marked ? ' Their dates could not be updated, so mark them by hand. Do not send it again.' : ''}` };
}

/** The address the next email starts with. */
export async function saveCdsAddress(address: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const { supabase, canWrite } = await ctx();
  if (!canWrite) return { ok: false, error: NO_WRITE };
  const send_to = String(address ?? '').trim();
  if (!isEmail(send_to)) return { ok: false, error: 'Check the address.' };
  const { data, error } = await supabase.from('cds_setup').update({ send_to }).eq('only_row', true).select('send_to').maybeSingle();
  if (error || !data) return { ok: false, error: 'The address could not be saved.' };
  touched();
  return { ok: true };
}
