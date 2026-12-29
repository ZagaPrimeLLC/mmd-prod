'use server';

import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import { addDays, dayLabel, isYmd, officeDay } from '@/lib/crm/cds';
import { HOW, OUTCOMES, afterContact, afterStage, stageLabel, type About, type How, type Outcome } from '@/lib/crm/follow-ups';
import { REQUEST_LABEL } from '@/lib/crm/sources';
import { STAGES } from '@/lib/pipeline';

/** Row level security is the lock on every one of these. The checks here give a clear message. */
async function ctx() {
  const supabase = await createClient();
  const { data: role } = await supabase.rpc('mmd_role');
  return { supabase, canWrite: role === 'admin' || role === 'ops' };
}

export type Result = { ok: true; note: string } | { ok: false; error: string };

const NO_WRITE = 'Your role can see follow ups but cannot change them.';
const GONE = 'That record could not be found.';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TABLE = { application: 'applications', inquiry: 'inquiries' } as const;
const valid = (about: About, id: string) => Object.hasOwn(TABLE, about) && UUID.test(id);

function touched() {
  for (const p of ['/dashboard', '/dashboard/follow-ups', '/dashboard/recruitment', '/dashboard/inbox', '/dashboard/contacts', '/dashboard/jobs']) revalidatePath(p);
}

/** Moves an applicant along, and sets when to look again. */
export async function setApplicantStage(id: string, stage: string, reason?: string): Promise<Result> {
  const { supabase, canWrite } = await ctx();
  if (!canWrite) return { ok: false, error: NO_WRITE };
  if (!valid('application', id)) return { ok: false, error: GONE };
  if (!STAGES.some((s) => s.key === stage)) return { ok: false, error: 'Unknown stage.' };
  const follow_up_on = afterStage('application', stage, officeDay());
  const { data, error } = await supabase.from('applications')
    .update({ stage, follow_up_on, archive_reason: stage === 'archived' ? reason?.trim().slice(0, 200) || null : null })
    .eq('id', id).select('id').maybeSingle();
  if (error || !data) return { ok: false, error: error?.message ?? GONE };
  touched();
  return { ok: true, note: `Moved to ${stageLabel(stage)}${follow_up_on ? `. Follow up ${dayLabel(follow_up_on)}` : ''}.` };
}

/** Notes that someone was contacted, and sets the next date from what came of it. */
export async function logContact(about: About, id: string, how: How, outcome: Outcome): Promise<Result> {
  const { supabase, canWrite } = await ctx();
  if (!canWrite) return { ok: false, error: NO_WRITE };
  if (!valid(about, id)) return { ok: false, error: GONE };
  if (!HOW.some((h) => h.key === how) || !OUTCOMES.some((o) => o.key === outcome)) return { ok: false, error: 'Choose how it went.' };

  const state = about === 'application' ? 'stage' : 'status';
  const { data: found, error: readErr } = await supabase.from(TABLE[about]).select(`id, ${state}`).eq('id', id).maybeSingle();
  if (readErr || !found) return { ok: false, error: readErr?.message ?? GONE };
  const now = (found as unknown as Record<string, string>)[state];

  const { error } = await supabase.from('contact_log')
    .insert({ [about === 'application' ? 'application_id' : 'inquiry_id']: id, how, outcome });
  if (error) return { ok: false, error: error.message };

  // Reaching a new applicant is the screening call. A message left is an answer to a request; a missed call is not.
  const next = now !== 'new' ? now
    : about === 'application' ? (outcome === 'reached' ? 'screening' : now)
      : (outcome === 'no_answer' ? now : 'contacted');
  const follow_up_on = afterContact(about, next, outcome, officeDay());
  const { error: e } = await supabase.from(TABLE[about]).update({ follow_up_on, ...(next !== now && { [state]: next }) }).eq('id', id);
  if (e) return { ok: false, error: e.message };
  touched();
  return { ok: true, note: `Noted${next !== now ? ` and moved to ${about === 'application' ? stageLabel(next) : REQUEST_LABEL[next]}` : ''}.${follow_up_on ? ` Follow up ${dayLabel(follow_up_on)}.` : ''}` };
}

/** Somebody picks the date themselves, or takes it off. */
export async function setFollowUp(about: About, id: string, day: string): Promise<Result> {
  const { supabase, canWrite } = await ctx();
  if (!canWrite) return { ok: false, error: NO_WRITE };
  if (!valid(about, id)) return { ok: false, error: GONE };
  const today = officeDay();
  if (day && (!isYmd(day) || day < today || day > addDays(today, 366))) return { ok: false, error: 'Choose a day from today on.' };
  const { data, error } = await supabase.from(TABLE[about]).update({ follow_up_on: day || null }).eq('id', id).select('id').maybeSingle();
  if (error || !data) return { ok: false, error: error?.message ?? GONE };
  touched();
  return { ok: true, note: day ? `Follow up ${dayLabel(day)}.` : 'No follow up date.' };
}

/** Closes someone who never answered. */
export async function closeNoAnswer(about: About, id: string): Promise<Result> {
  if (about === 'application') return setApplicantStage(id, 'archived', 'No answer');
  const { supabase, canWrite } = await ctx();
  if (!canWrite) return { ok: false, error: NO_WRITE };
  if (!valid(about, id)) return { ok: false, error: GONE };
  const { data, error } = await supabase.from('inquiries').update({ status: 'closed', follow_up_on: null }).eq('id', id).select('id').maybeSingle();
  if (error || !data) return { ok: false, error: error?.message ?? GONE };
  touched();
  return { ok: true, note: 'Closed.' };
}
