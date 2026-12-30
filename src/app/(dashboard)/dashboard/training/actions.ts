'use server';

import { COURSES, courseFromName } from '@/lib/crm/courses';
import { moveOn } from '@/lib/crm/steps-data';
import { looksPrivate } from '@/lib/crm/staff-import';
import { NO_WRITE, PRIVATE, UUID, ctx, text, touched, type Result } from '@/lib/crm/staff-save';
import { RENEWS, same } from '@/lib/crm/training-list';
import { findOrAddType, loadTypes, readCategory, readTraining } from '@/lib/crm/training-save';

/** Gives one training to one or more people. Anyone who already has it, unfinished or with the same date, is left alone. */
export async function addTraining(form: FormData): Promise<Result> {
  const { supabase, canWrite } = await ctx();
  if (!canWrite) return { ok: false, error: NO_WRITE };
  const people = [...new Set(form.getAll('people').map(String))];
  if (people.length === 0) return { ok: false, error: 'Choose who it is for.' };
  if (people.length > 300 || !people.every((p) => UUID.test(p))) return { ok: false, error: 'Choose people from the list.' };

  const read = await readTraining(supabase, form);
  if (!read.ok) return read;
  const { row } = read;
  const { data: had, error: readErr } = await supabase.from('trainings').select('employee_id, name, course, type_id, completed_on').in('employee_id', people);
  if (readErr) return { ok: false, error: readErr.message };
  const has = new Set((had ?? [])
    .filter((t) => (row.course ? t.course === row.course : t.type_id === row.type_id || same(t.name ?? '', row.name)))
    .filter((t) => t.completed_on === row.completed_on)
    .map((t) => t.employee_id as string));
  const add = people.filter((p) => !has.has(p));
  if (add.length > 0) {
    const { error } = await supabase.from('trainings').insert(add.map((employee_id) => ({ ...row, employee_id })));
    if (error) return { ok: false, error: error.message };
  }
  const moved = await moveOn(supabase, add);
  touched();
  for (const p of add) touched(p);
  const n = (k: number) => `${k} ${k === 1 ? 'person' : 'people'}`;
  return {
    ok: true,
    message: [add.length ? `Added for ${n(add.length)}.` : 'Nothing added.', has.size > 0 && `${n(has.size)} already had it.`, moved].filter(Boolean).join(' '),
  };
}

export async function removeTraining(id: string): Promise<Result> {
  const { supabase, canWrite } = await ctx();
  if (!canWrite) return { ok: false, error: NO_WRITE };
  if (!UUID.test(id)) return { ok: false, error: 'That training record could not be found.' };
  const { data, error } = await supabase.from('trainings').delete().eq('id', id).select('employee_id').maybeSingle();
  if (error) return { ok: false, error: error.message };
  if (!data) return { ok: false, error: 'That record is already gone. Reload the page.' };
  touched(data.employee_id ?? undefined);
  return { ok: true };
}

// ── The list itself ──

export async function saveType(id: string | null, form: FormData): Promise<Result> {
  const { supabase, canWrite } = await ctx();
  if (!canWrite) return { ok: false, error: NO_WRITE };
  if (id !== null && !UUID.test(id)) return { ok: false, error: 'That training could not be found.' };
  const name = text(form, 'name', 160);
  if (!name) return { ok: false, error: 'Enter the training.' };
  if (looksPrivate(name)) return { ok: false, error: PRIVATE };
  const category = readCategory(form);
  if (form.get('category') === 'new' && !text(form, 'new_category', 60)) return { ok: false, error: 'Name the new category.' };
  const months = text(form, 'renews', 3);
  const renews_months = months ? Number(months) : null;
  if (!RENEWS.some(([m]) => m === renews_months)) return { ok: false, error: 'Choose how often it is renewed.' };
  const course = courseFromName(name);
  if (course) return { ok: false, error: `That is already here as a state course: ${COURSES.find((c) => c.key === course)!.label}.` };

  if (!id) {
    const r = await findOrAddType(supabase, name, category, renews_months);
    if (!r.ok) return r;
    if (r.was === 'there') return { ok: false, error: `${r.type.name} is already on the list, under ${r.type.category}.` };
    touched();
    return { ok: true, message: r.was === 'back' ? 'It was on the list before, so it is back with its old records.' : undefined };
  }
  const types = await loadTypes(supabase);
  const old = types.find((t) => t.id === id);
  if (!old) return { ok: false, error: 'That training is not on the list any more. Reload the page.' };
  if (types.some((t) => t.id !== id && same(t.name, name))) return { ok: false, error: 'Another training already has that name.' };
  const { error } = await supabase.from('training_types').update({ name, category, renews_months }).eq('id', id);
  if (error) return { ok: false, error: error.message };
  if (old.name !== name) {
    const { error: e } = await supabase.from('trainings').update({ name }).eq('type_id', id);
    if (e) return { ok: false, error: e.message };
  }
  touched();
  return { ok: true };
}

/** Takes a training off the list, or puts it back. Records people already have are kept either way. */
export async function removeType(id: string, back = false): Promise<Result> {
  const { supabase, canWrite } = await ctx();
  if (!canWrite) return { ok: false, error: NO_WRITE };
  if (!UUID.test(id)) return { ok: false, error: 'That training could not be found.' };
  const { data, error } = await supabase.from('training_types').update({ archived_at: back ? null : new Date().toISOString() }).eq('id', id).select('id').maybeSingle();
  if (error || !data) return { ok: false, error: error?.message ?? 'That training is not on the list any more. Reload the page.' };
  touched();
  return { ok: true };
}
