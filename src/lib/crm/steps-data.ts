import type { createClient } from '@/lib/supabase/server';
import { officeDay, stepLabel, type CdsAccess } from './cds';
import type { CourseRow } from './courses';
import { monthOf, type Check } from './exclusions';
import type { License } from './licenses';
import { stepNow, type Hire } from './steps';

type Db = Awaited<ReturnType<typeof createClient>>;
type Row = Hire & { trainings: CourseRow[] | null; cds_access: CdsAccess | null; staff_licenses: License[] | null };

/** Moves these people on if what was just saved finished their step. Says where one person went. */
export async function moveOn(supabase: Db, ids: string[]): Promise<string | undefined> {
  if (ids.length === 0) return undefined;
  const today = officeDay();
  const [{ data }, { data: checks }] = await Promise.all([
    supabase.from('employees').select('*, trainings(*), cds_access(*), staff_licenses(*)').in('id', ids).eq('employment', 'onboarding'),
    supabase.from('exclusion_checks').select('*').eq('month', monthOf(today)).in('employee_id', ids),
  ]);
  let said: string | undefined;
  for (const p of (data ?? []) as unknown as Row[]) {
    const step = stepNow(p, { cds: p.cds_access, courses: p.trainings ?? [], licenses: p.staff_licenses ?? [], checks: (checks ?? []) as Check[] }, today);
    if (!step || step === p.step) continue;
    const { error } = await supabase.from('employees').update({ step }).eq('id', p.id);
    if (!error) said = `Moved on to ${stepLabel(step)}.`;
  }
  return ids.length === 1 ? said : undefined;
}
