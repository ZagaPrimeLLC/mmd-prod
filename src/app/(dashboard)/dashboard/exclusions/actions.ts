'use server';

import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import { officeDay, type Employee } from '@/lib/crm/cds';
import { moveOn } from '@/lib/crm/steps-data';
import { SOURCES, isSource, monthOf, toCheck, type Check, type Other, type Outcome } from '@/lib/crm/exclusions';

async function ctx() {
  const supabase = await createClient();
  const { data: role } = await supabase.rpc('mmd_role');
  return { supabase, canWrite: role === 'admin' || role === 'ops' };
}
export type Result = { ok: true; note: string } | { ok: false; error: string };

const NO_WRITE = 'Your role can see these checks but cannot record them.';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ON = 'month,source,employee_id,other_id';
const touched = () => { for (const p of ['/dashboard/exclusions', '/dashboard/audit', '/dashboard/people', '/dashboard/onboarding']) revalidatePath(p); };
const row = (source: string, id: string, other: boolean, result: Outcome) =>
  ({ month: monthOf(officeDay()), source, employee_id: other ? null : id, other_id: other ? id : null, result });

/** One person on one list, this month. The database adds the day and who. */
export async function recordCheck(id: string, other: boolean, source: string, result: string): Promise<Result> {
  const { supabase, canWrite } = await ctx();
  if (!canWrite) return { ok: false, error: NO_WRITE };
  if (!UUID.test(id) || !isSource(source) || !['clear', 'match'].includes(result)) return { ok: false, error: 'Choose a result.' };
  const { error } = await supabase.from('exclusion_checks').upsert(row(source, id, other, result as Outcome), { onConflict: ON });
  if (error) return { ok: false, error: error.message };
  const moved = other ? undefined : await moveOn(supabase, [id]);
  touched();
  return { ok: true, note: `Recorded.${moved ? ` ${moved}` : ''}` };
}

/** Everyone not yet recorded on one list this month is clear. */
export async function recordRest(source: string): Promise<Result> {
  const { supabase, canWrite } = await ctx();
  if (!canWrite) return { ok: false, error: NO_WRITE };
  if (!isSource(source)) return { ok: false, error: 'Choose a list.' };
  const today = officeDay();
  const [staff, others, done] = await Promise.all([
    supabase.from('employees').select('*'),
    supabase.from('exclusion_others').select('*').eq('active', true),
    supabase.from('exclusion_checks').select('*').eq('month', monthOf(today)).eq('source', source),
  ]);
  const error = staff.error ?? others.error ?? done.error;
  if (error) return { ok: false, error: error.message };
  const seen = new Set(((done.data ?? []) as Check[]).map((c) => c.employee_id ?? c.other_id));
  const left = toCheck((staff.data ?? []) as Employee[], (others.data ?? []) as Other[], today).filter((p) => !seen.has(p.id));
  if (left.length === 0) return { ok: true, note: 'Everyone is already recorded on that list.' };
  const { error: e } = await supabase.from('exclusion_checks').upsert(left.map((p) => row(source, p.id, p.other, 'clear')), { onConflict: ON });
  if (e) return { ok: false, error: e.message };
  await moveOn(supabase, left.filter((p) => !p.other).map((p) => p.id));
  touched();
  return { ok: true, note: `${left.length} recorded as clear on ${SOURCES.find((s) => s.key === source)!.label}.` };
}

export async function addOther(form: FormData): Promise<Result> {
  const { supabase, canWrite } = await ctx();
  if (!canWrite) return { ok: false, error: NO_WRITE };
  const full_name = String(form.get('full_name') ?? '').trim().slice(0, 120);
  const kind = String(form.get('kind') ?? '');
  if (!full_name || !['board', 'vendor'].includes(kind)) return { ok: false, error: 'Enter a name and choose what they are.' };
  const { error } = await supabase.from('exclusion_others').insert({ full_name, kind, active: true });
  if (error) return { ok: false, error: error.message };
  touched();
  return { ok: true, note: `${full_name} added.` };
}

/** Takes someone off the monthly list. Their earlier checks stay. */
export async function retireOther(id: string): Promise<Result> {
  const { supabase, canWrite } = await ctx();
  if (!canWrite) return { ok: false, error: NO_WRITE };
  if (!UUID.test(id)) return { ok: false, error: 'That record could not be found.' };
  const { error } = await supabase.from('exclusion_others').update({ active: false }).eq('id', id);
  if (error) return { ok: false, error: error.message };
  touched();
  return { ok: true, note: 'Taken off the monthly list. Earlier checks are kept.' };
}
