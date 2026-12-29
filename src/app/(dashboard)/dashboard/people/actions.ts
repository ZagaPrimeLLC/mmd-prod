'use server';

import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import { EMPLOYMENT, STEPS, addDays, checkSummary, isYmd, officeDay } from '@/lib/crm/cds';
import { refreshCdsCard } from '@/lib/crm/cds-card';
import { COURSES, courseFromName, nextYear } from '@/lib/crm/courses';
import { moveOn } from '@/lib/crm/steps-data';
import { LICENSE_KINDS } from '@/lib/crm/licenses';
import { cleanRow, findMatch, looksPrivate, type Known, type StaffRow } from '@/lib/crm/staff-import';

/**
 * Row level security is the lock on every one of these. The checks here exist
 * to give a clear message.
 */
async function ctx() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  const { data: role } = await supabase.rpc('mmd_role');
  return { supabase, user, role, canWrite: !!user && (role === 'admin' || role === 'ops') };
}

export type Result = { ok: true; id?: string; pack?: string; message?: string; card?: boolean } | { ok: false; error: string };

const NO_WRITE = 'Your role can see staff records but cannot change them.';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PRIVATE = 'That looks like a Social Security number or a CDS UserID (learner ID). Keep those in the employee file, not here.';

function touched(id?: string) {
  for (const p of ['/dashboard', '/dashboard/people', '/dashboard/cds', '/dashboard/training', '/dashboard/licenses', '/dashboard/onboarding', '/dashboard/board', '/dashboard/my-work', '/dashboard/recruitment', '/dashboard/follow-ups', '/dashboard/sources', '/dashboard/audit']) revalidatePath(p);
  if (id) revalidatePath(`/dashboard/people/${id}`);
}

const text = (f: FormData, k: string, max: number) => String(f.get(k) ?? '').trim().slice(0, max) || null;

/** undefined means the date was typed but is not a real one. */
function day(f: FormData, k: string): string | null | undefined {
  const v = String(f.get(k) ?? '').trim();
  return v ? (isYmd(v) ? v : undefined) : null;
}

export async function saveEmployee(id: string | null, form: FormData): Promise<Result> {
  const { supabase, user, canWrite } = await ctx();
  if (!canWrite) return { ok: false, error: NO_WRITE };
  if (id !== null && !UUID.test(id)) return { ok: false, error: 'That record could not be found.' };

  const full_name = text(form, 'full_name', 120);
  const job_title = text(form, 'job_title', 120);
  if (!full_name) return { ok: false, error: 'Enter a name.' };
  if (!job_title) return { ok: false, error: 'Enter a job title.' };
  if (looksPrivate(full_name) || looksPrivate(job_title)) return { ok: false, error: PRIVATE };

  const email = text(form, 'email', 200)?.toLowerCase() ?? null;
  if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return { ok: false, error: 'That email address is not complete.' };

  const employment = String(form.get('employment') ?? '');
  if (!(EMPLOYMENT as readonly string[]).includes(employment)) return { ok: false, error: 'Choose a status.' };
  const step = text(form, 'step', 20);
  if (step && !STEPS.some((s) => s.key === step)) return { ok: false, error: 'Choose a step.' };

  const approved_on = day(form, 'approved_on');
  const start_date = day(form, 'start_date');
  const ended_on = day(form, 'ended_on');
  if (approved_on === undefined || start_date === undefined || ended_on === undefined) return { ok: false, error: 'Check the dates.' };
  if (employment === 'inactive' && !ended_on) return { ok: false, error: 'Enter their last day. The CDS removal reminder runs from it.' };
  if (start_date && ended_on && ended_on < start_date) return { ok: false, error: 'The last day is before the start date.' };

  const step_owner_id = text(form, 'step_owner_id', 40);
  if (step_owner_id) {
    const { data: member } = UUID.test(step_owner_id)
      ? await supabase.from('team_roles').select('user_id').eq('user_id', step_owner_id).maybeSingle()
      : { data: null };
    if (!member) return { ok: false, error: 'That person is not on the team any more.' };
  }

  if (email) {
    const { data: same } = await supabase.from('employees').select('id').eq('email', email).limit(1);
    if (same?.some((s) => s.id !== id)) return { ok: false, error: 'Someone on the staff list already has that email address.' };
  }

  const row = {
    full_name, job_title, email, phone: text(form, 'phone', 40), employment, step, step_owner_id, approved_on, start_date, ended_on,
  };

  if (id) {
    const { data, error } = await supabase.from('employees').update(row).eq('id', id).select('id').maybeSingle();
    if (error) return { ok: false, error: error.message };
    if (!data) return { ok: false, error: 'That record could not be found.' };
    await refreshCdsCard(supabase);
    touched(id);
    return { ok: true, id };
  }

  // With no application named, the database looks for one under the same email.
  const application_id = text(form, 'application_id', 40);
  if (application_id) {
    const { data: found } = UUID.test(application_id)
      ? await supabase.from('applications').select('id').eq('id', application_id).maybeSingle()
      : { data: null };
    if (!found) return { ok: false, error: 'That application could not be found.' };
    const { data: already } = await supabase.from('employees').select('id').eq('application_id', application_id).limit(1);
    if (already?.length) return { ok: false, error: 'This applicant is already on the staff list.' };
  }

  const { data, error } = await supabase.from('employees').insert({ ...row, ...(application_id && { application_id }), created_by: user!.id }).select('id').single();
  if (error || !data) return { ok: false, error: error?.message ?? 'Could not create the record.' };
  // The pack is only prepared. Nobody gets the link until someone marks it as sent.
  let pack: string | undefined;
  const workflow_id = text(form, 'workflow_id', 40);
  if (workflow_id && UUID.test(workflow_id)) {
    const { data: made, error: packErr } = await supabase.from('assignments')
      .insert({ workflow_id, employee_id: data.id, status: 'draft', due_on: start_date, created_by: user!.id }).select('id').single();
    if (packErr) console.error('onboarding pack not prepared', packErr.message);
    pack = made?.id;
  }
  await refreshCdsCard(supabase);
  touched(data.id);
  return { ok: true, id: data.id, pack };
}

export async function saveCds(id: string, form: FormData): Promise<Result> {
  const { supabase, canWrite } = await ctx();
  if (!canWrite) return { ok: false, error: NO_WRITE };
  if (!UUID.test(id)) return { ok: false, error: 'That record could not be found.' };

  const today = officeDay();
  let prior_login = text(form, 'prior_login', 10);
  if (prior_login && !['yes', 'no', 'not_sure'].includes(prior_login)) return { ok: false, error: 'Choose yes, no or not sure.' };
  const other_agency = text(form, 'other_agency', 120);
  if (other_agency && looksPrivate(other_agency)) return { ok: false, error: PRIVATE };

  const requested_on = day(form, 'requested_on');
  const granted_on = day(form, 'granted_on');
  const removal_requested_on = day(form, 'removal_requested_on');
  if (requested_on === undefined || granted_on === undefined || removal_requested_on === undefined) return { ok: false, error: 'Check the dates.' };
  if ([requested_on, granted_on, removal_requested_on].some((d) => d && d > today)) return { ok: false, error: 'Record these dates once they have happened, not ahead of time.' };
  if (requested_on && granted_on && granted_on < requested_on) return { ok: false, error: 'Access was granted before it was requested.' };
  if ((requested_on || granted_on) && prior_login !== 'yes') prior_login = 'yes';

  const { error } = await supabase.from('cds_access')
    .upsert({ employee_id: id, prior_login, other_agency, requested_on, granted_on, removal_requested_on }, { onConflict: 'employee_id' });
  if (error) return { ok: false, error: error.message };
  const message = await moveOn(supabase, [id]);
  await refreshCdsCard(supabase);
  touched(id);
  return { ok: true, id, message };
}

const QUICK = {
  has_login:         { prior_login: 'yes' },
  no_login:          { prior_login: 'no' },
  not_sure:          { prior_login: 'not_sure' },
  requested:         { prior_login: 'yes', requested_on: 'today' },
  granted:           { prior_login: 'yes', granted_on: 'today' },
  removal_requested: { removal_requested_on: 'today' },
} as const;
export type QuickAction = keyof typeof QUICK;

/** The one press updates on the CDS access page, for one person or several. */
export async function quickCds(ids: string[], action: QuickAction): Promise<Result> {
  const { supabase, canWrite } = await ctx();
  if (!canWrite) return { ok: false, error: NO_WRITE };
  if (!Object.hasOwn(QUICK, action)) return { ok: false, error: 'Unknown change.' };
  if (!Array.isArray(ids) || ids.length === 0 || ids.length > 200 || !ids.every((i) => typeof i === 'string' && UUID.test(i))) {
    return { ok: false, error: 'Choose who this is for.' };
  }
  const today = officeDay();
  const patch = Object.fromEntries(Object.entries(QUICK[action]).map(([k, v]) => [k, v === 'today' ? today : v]));
  const { error } = await supabase.from('cds_access')
    .upsert(ids.map((employee_id) => ({ employee_id, ...patch })), { onConflict: 'employee_id' });
  if (error) return { ok: false, error: error.message };
  const message = await moveOn(supabase, ids);
  await refreshCdsCard(supabase);
  touched(ids.length === 1 ? ids[0] : undefined);
  return { ok: true, message };
}

export async function saveTraining(employeeId: string, trainingId: string | null, form: FormData): Promise<Result> {
  const { supabase, canWrite } = await ctx();
  if (!canWrite) return { ok: false, error: NO_WRITE };
  if (!UUID.test(employeeId) || (trainingId !== null && !UUID.test(trainingId))) return { ok: false, error: 'That record could not be found.' };

  const name = text(form, 'name', 160);
  if (!name) return { ok: false, error: 'Enter the training.' };
  const completed_on = day(form, 'completed_on');
  const expires_on = day(form, 'expires_on');
  if (completed_on === undefined || expires_on === undefined) return { ok: false, error: 'Check the dates.' };
  if (completed_on && completed_on > officeDay()) return { ok: false, error: 'The completed date is in the future.' };
  if (completed_on && expires_on && expires_on < completed_on) return { ok: false, error: 'It expires before it was completed.' };

  let status = String(form.get('status') ?? 'assigned');
  if (!['assigned', 'in_progress', 'complete', 'expired'].includes(status)) return { ok: false, error: 'Choose a status.' };
  if (completed_on && (status === 'assigned' || status === 'in_progress')) status = 'complete';
  if (status === 'complete' && !completed_on) return { ok: false, error: 'Enter the date it was completed.' };

  const row = { name, provider: text(form, 'provider', 120), status, completed_on, expires_on, course: courseFromName(name) };
  const { data, error } = trainingId
    ? await supabase.from('trainings').update(row).eq('id', trainingId).eq('employee_id', employeeId).select('id').maybeSingle()
    : await supabase.from('trainings').insert({ ...row, employee_id: employeeId }).select('id').single();
  if (error || !data) return { ok: false, error: error?.message ?? 'That training record could not be found.' };
  const message = await moveOn(supabase, [employeeId]);
  touched(employeeId);
  return { ok: true, message };
}

/** The license card: whether they drive for work, and one expiry date for each paper. A cleared date removes it. */
export async function saveLicenses(id: string, form: FormData): Promise<Result> {
  const { supabase, canWrite } = await ctx();
  if (!canWrite) return { ok: false, error: NO_WRITE };
  if (!UUID.test(id)) return { ok: false, error: 'That record could not be found.' };

  const answer = String(form.get('drives') ?? '');
  if (!['', 'yes', 'no'].includes(answer)) return { ok: false, error: 'Choose yes, no or not asked yet.' };
  const today = officeDay();
  const keep: { employee_id: string; kind: string; expires_on: string; checked_on: string | null }[] = [];
  const drop: string[] = [];
  for (const { key, label } of LICENSE_KINDS) {
    // A field that was not on the form is left alone.
    if (!form.has(`${key}_expires`)) continue;
    const expires_on = day(form, `${key}_expires`);
    const checked_on = day(form, `${key}_checked`);
    if (expires_on === undefined || checked_on === undefined) return { ok: false, error: `Check the dates for ${label}.` };
    if (!expires_on) {
      if (checked_on) return { ok: false, error: `Enter when the ${label} expires.` };
      drop.push(key);
      continue;
    }
    if (expires_on < '2000-01-01' || expires_on > '2100-01-01') return { ok: false, error: `Check the year for ${label}.` };
    if (checked_on && checked_on > today) return { ok: false, error: `The checked date for ${label} is in the future.` };
    keep.push({ employee_id: id, kind: key, expires_on, checked_on });
  }

  const { data, error } = await supabase.from('employees')
    .update({ drives: answer === '' ? null : answer === 'yes' }).eq('id', id).select('id').maybeSingle();
  if (error || !data) return { ok: false, error: error?.message ?? 'That record could not be found.' };
  if (keep.length > 0) {
    const { error: e } = await supabase.from('staff_licenses').upsert(keep, { onConflict: 'employee_id,kind' });
    if (e) return { ok: false, error: e.message };
  }
  if (drop.length > 0) {
    const { error: e } = await supabase.from('staff_licenses').delete().eq('employee_id', id).in('kind', drop);
    if (e) return { ok: false, error: e.message };
  }
  const message = await moveOn(supabase, [id]);
  touched(id);
  return { ok: true, id, message };
}

/**
 * The state courses card: whether they need them, and the day each was
 * finished. Every finish is a row on the training list. A yearly course done
 * again gets a new row, so last year's proof stays.
 */
export async function saveCourses(id: string, form: FormData): Promise<Result> {
  const { supabase, canWrite } = await ctx();
  if (!canWrite) return { ok: false, error: NO_WRITE };
  if (!UUID.test(id)) return { ok: false, error: 'That record could not be found.' };
  const answer = String(form.get('state_courses') ?? '');
  if (!['', 'yes', 'no'].includes(answer)) return { ok: false, error: 'Choose yes or no, or go by the job title.' };

  const { data: found, error: readErr } = await supabase.from('trainings')
    .select('id, course, completed_on').eq('employee_id', id);
  if (readErr) return { ok: false, error: readErr.message };
  const today = officeDay();
  const add: Record<string, unknown>[] = [];
  const change: { id: string; row: Record<string, unknown> }[] = [];
  for (const { key, label, yearly } of COURSES) {
    // A course that was not on the form is left alone.
    if (!form.has(`c_${key}`)) continue;
    const done = day(form, `c_${key}`);
    if (done === undefined || (done && done < '2000-01-01')) return { ok: false, error: `Check the date for ${label}.` };
    if (done && done > today) return { ok: false, error: `The date for ${label} is in the future.` };
    const rows = (found ?? []).filter((r) => r.course === key)
      .sort((a, b) => (b.completed_on ?? '').localeCompare(a.completed_on ?? ''));
    const latest = rows[0];
    if ((latest?.completed_on ?? null) === done) continue;
    const row = { status: done ? 'complete' : 'assigned', completed_on: done, expires_on: done && yearly ? nextYear(done) : null };
    // Nine months or more after the last one is this year's course, not a corrected date.
    const again = yearly && done && latest?.completed_on && done >= addDays(latest.completed_on, 270);
    if (latest && !again) change.push({ id: latest.id, row });
    else add.push({ employee_id: id, course: key, name: label, ...row });
  }

  const { data, error } = await supabase.from('employees')
    .update({ state_courses: answer === '' ? null : answer === 'yes' }).eq('id', id).select('id').maybeSingle();
  if (error || !data) return { ok: false, error: error?.message ?? 'That record could not be found.' };
  if (add.length > 0) {
    const { error: e } = await supabase.from('trainings').insert(add);
    if (e) return { ok: false, error: e.message };
  }
  const saved = await Promise.all(change.map((c) => supabase.from('trainings').update(c.row).eq('id', c.id).eq('employee_id', id)));
  const failed = saved.find((r) => r.error);
  if (failed?.error) return { ok: false, error: failed.error.message };
  const message = await moveOn(supabase, [id]);
  touched(id);
  return { ok: true, id, message };
}

export type ImportSummary = { added: number; updated: number; errors: { row: number; error: string }[] };

/**
 * The staff list. Rows arrive with only the columns we use: the browser drops
 * the rest before anything is sent. Every row is checked again here. A blank
 * cell never wipes something already on the record.
 */
export async function importStaff(rows: StaffRow[]): Promise<{ ok: true; summary: ImportSummary } | { ok: false; error: string }> {
  const { supabase, user, canWrite } = await ctx();
  if (!canWrite) return { ok: false, error: NO_WRITE };
  if (!Array.isArray(rows) || rows.length === 0) return { ok: false, error: 'There is nobody to import.' };
  if (rows.length > 300) return { ok: false, error: 'Import at most 300 people at a time.' };

  const { data: existing, error: readErr } = await supabase.from('employees').select('id, full_name, email, phone');
  if (readErr) return { ok: false, error: readErr.message };
  const known: Known[] = [...(existing ?? [])];
  const today = officeDay();
  const summary: ImportSummary = { added: 0, updated: 0, errors: [] };

  for (const [i, raw] of rows.entries()) {
    const checked = cleanRow(raw ?? {}, today);
    if (!checked.ok) { summary.errors.push({ row: i + 1, error: checked.error }); continue; }
    const { prior_login, other_agency, requested_on, granted_on, ...person } = checked.row;
    const filled = Object.fromEntries(Object.entries(person).filter(([, v]) => v !== null));
    const match = findMatch(person, known);

    let id = match?.id;
    if (id) {
      const { data, error } = await supabase.from('employees').update(filled).eq('id', id).select('id').maybeSingle();
      if (error || !data) { summary.errors.push({ row: i + 1, error: error?.message ?? 'Could not update that person.' }); continue; }
    } else {
      const { data, error } = await supabase.from('employees').insert({
        // The live default would call everyone a Direct Support Professional. Empty means not known.
        job_title: '', employment: 'active', ...filled, created_by: user!.id,
      }).select('id').single();
      if (error || !data) { summary.errors.push({ row: i + 1, error: error?.message ?? 'Could not add that person.' }); continue; }
      id = data.id as string;
      known.push({ id, full_name: person.full_name, email: person.email, phone: person.phone });
    }

    const cds = Object.fromEntries(Object.entries({ prior_login, other_agency, requested_on, granted_on }).filter(([, v]) => v !== null));
    if (Object.keys(cds).length > 0) {
      const { error } = await supabase.from('cds_access').upsert({ employee_id: id, ...cds }, { onConflict: 'employee_id' });
      if (error) { summary.errors.push({ row: i + 1, error: `Saved, but not the CDS details: ${error.message}` }); }
    }
    if (match) summary.updated++; else summary.added++;
  }

  await refreshCdsCard(supabase);
  touched();
  return { ok: true, summary };
}

export async function removeExamples(): Promise<Result> {
  const { supabase, role } = await ctx();
  if (role !== 'admin') return { ok: false, error: 'Only an administrator can remove the example records.' };
  const { data, error } = await supabase.rpc('remove_example_staff');
  if (error) return { ok: false, error: error.message };
  await refreshCdsCard(supabase);
  touched();
  return { ok: true, message: `${data} example ${data === 1 ? 'record' : 'records'} removed.` };
}

export async function runCdsCheck(): Promise<Result> {
  const { supabase, canWrite } = await ctx();
  if (!canWrite) return { ok: false, error: NO_WRITE };
  const { data, error } = await supabase.rpc('run_cds_check');
  if (error) return { ok: false, error: error.message };
  const r = data as { due: number; late: number; card: boolean };
  touched();
  return { ok: true, card: r.card, message: checkSummary(r.due, r.late, r.card) };
}
