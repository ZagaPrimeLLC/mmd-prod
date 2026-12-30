import { officeDay } from './cds';
import { COURSES, courseFromName, nextYear } from './courses';
import { looksPrivate } from './staff-import';
import { PRIVATE, UUID, day, text, type ctx } from './staff-save';
import { OTHER, addMonths, isCourse, same, type TrainingType } from './training-list';

type Db = Awaited<ReturnType<typeof ctx>>['supabase'];
export type NewTraining = { name: string; provider: string | null; status: string; completed_on: string | null; expires_on: string | null; course: string | null; type_id: string | null };
type Fail = { ok: false; error: string };

export async function loadTypes(supabase: Db): Promise<TrainingType[]> {
  const { data } = await supabase.from('training_types').select('*').order('name');
  return (data ?? []) as unknown as TrainingType[];
}

/** A category from the form: one on the list, or a new one typed in. */
export function readCategory(form: FormData): string {
  const picked = text(form, 'category', 60);
  return (picked === 'new' ? text(form, 'new_category', 60) : picked) ?? OTHER;
}

/** The training on the list with this name, added when it is not there and put back when it was removed. */
export async function findOrAddType(supabase: Db, name: string, category: string, renews_months: number | null = null): Promise<{ ok: true; type: TrainingType; was: 'there' | 'added' | 'back' } | Fail> {
  const found = (await loadTypes(supabase)).find((t) => same(t.name, name));
  if (found && !found.archived_at) return { ok: true, type: found, was: 'there' };
  const { data, error } = found
    ? await supabase.from('training_types').update({ archived_at: null, category, renews_months }).eq('id', found.id).select('*').maybeSingle()
    : await supabase.from('training_types').insert({ name, category, renews_months }).select('*').single();
  if (error || !data) return { ok: false, error: error?.message ?? 'That training could not be added to the list.' };
  return { ok: true, type: data as unknown as TrainingType, was: found ? 'back' : 'added' };
}

/** Everything on the training form except who it is for. */
export async function readTraining(supabase: Db, form: FormData): Promise<{ ok: true; row: NewTraining } | Fail> {
  const pick = text(form, 'pick', 60) ?? 'new';
  const completed_on = day(form, 'completed_on');
  let expires_on = day(form, 'expires_on');
  if (completed_on === undefined || expires_on === undefined) return { ok: false, error: 'Check the dates.' };
  if (completed_on && completed_on > officeDay()) return { ok: false, error: 'The completed date is in the future.' };
  if (completed_on && expires_on && expires_on < completed_on) return { ok: false, error: 'It expires before it was completed.' };
  let status = String(form.get('status') ?? 'assigned');
  if (!['assigned', 'in_progress', 'complete', 'expired'].includes(status)) return { ok: false, error: 'Choose a status.' };
  if (completed_on && (status === 'assigned' || status === 'in_progress')) status = 'complete';
  if (status === 'complete' && !completed_on) return { ok: false, error: 'Enter the date it was completed.' };

  let name: string | null = null, course: string | null = null, type: TrainingType | undefined;
  if (pick.startsWith('course:')) {
    course = pick.slice(7);
    if (!isCourse(course)) return { ok: false, error: 'Choose a training.' };
    name = COURSES.find((c) => c.key === course)!.label;
  } else if (pick !== 'new') {
    if (UUID.test(pick)) type = (await loadTypes(supabase)).find((t) => t.id === pick);
    if (!type) return { ok: false, error: 'That training is not on the list any more. Reload the page.' };
    name = type.name;
  } else {
    name = text(form, 'name', 160);
    if (!name) return { ok: false, error: 'Enter the training.' };
    if (looksPrivate(name)) return { ok: false, error: PRIVATE };
    // A state course typed by hand still counts as that course.
    course = courseFromName(name);
    if (!course) {
      const added = await findOrAddType(supabase, name, readCategory(form));
      if (!added.ok) return added;
      type = added.type;
    }
  }
  if (completed_on && !expires_on) {
    if (course) expires_on = COURSES.find((c) => c.key === course)!.yearly ? nextYear(completed_on) : null;
    else if (type?.renews_months) expires_on = addMonths(completed_on, type.renews_months);
  }
  return { ok: true, row: { name, provider: text(form, 'provider', 120), status, completed_on, expires_on, course, type_id: type?.id ?? null } };
}
