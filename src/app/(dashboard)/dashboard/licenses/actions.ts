'use server';

import { dayLabel, officeDay } from '@/lib/crm/cds';
import { isDriving, licenseKey, licenseLabel, type License } from '@/lib/crm/licenses';
import { looksPrivate } from '@/lib/crm/staff-import';
import { moveOn } from '@/lib/crm/steps-data';
import { NO_WRITE, UUID, ctx, day, text, touched, type Result } from '@/lib/crm/staff-save';

export type LicenseRef = { employee_id: string; kind: string };
const GONE = 'That license changed or was removed. Reload the page.';

/**
 * One license for one person. A second one of the same kind replaces the first,
 * because it is a renewal. `was` is the license being edited: it moves when the
 * person or the kind is different.
 */
export async function saveLicense(was: LicenseRef | null, form: FormData): Promise<Result> {
  const { supabase, canWrite } = await ctx();
  if (!canWrite) return { ok: false, error: NO_WRITE };
  const employee_id = text(form, 'person', 40) ?? '';
  if (!UUID.test(employee_id) || (was && !UUID.test(was.employee_id))) return { ok: false, error: 'Choose who it belongs to.' };
  const picked = text(form, 'kind', 60);
  const typed = picked === 'other' ? text(form, 'name', 60) : picked;
  if (!typed) return { ok: false, error: picked === 'other' ? 'Enter what it is.' : 'Choose which license it is.' };
  if (looksPrivate(typed) || /\d{4,}/.test(typed)) return { ok: false, error: 'Leave the license number out. The name and the dates are all that is kept here.' };
  const expires_on = day(form, 'expires_on');
  const checked_on = day(form, 'checked_on');
  if (!expires_on) return { ok: false, error: 'Enter the day it expires.' };
  if (checked_on === undefined) return { ok: false, error: 'Check the dates.' };
  if (expires_on < '2000-01-01' || expires_on > '2100-01-01') return { ok: false, error: 'Check the year it expires.' };
  if (checked_on && checked_on > officeDay()) return { ok: false, error: 'The day the office saw it is in the future.' };

  const { data: person } = await supabase.from('employees').select('*, staff_licenses(*)').eq('id', employee_id).maybeSingle();
  if (!person) return { ok: false, error: 'That person could not be found.' };
  const theirs = ((person as unknown as { staff_licenses: License[] | null }).staff_licenses ?? []);
  const kind = licenseKey(typed, theirs.map((l) => l.kind));
  const moving = was && (was.employee_id !== employee_id || was.kind !== kind);
  const old = theirs.find((l) => l.kind === kind);
  if (moving && old) return { ok: false, error: `${person.full_name} already has ${licenseLabel(kind)}. Edit or remove that one first.` };

  if (was) {
    const { data, error } = await supabase.from('staff_licenses').update({ employee_id, kind, expires_on, checked_on })
      .eq('employee_id', was.employee_id).eq('kind', was.kind).select('kind').maybeSingle();
    if (error) return { ok: false, error: error.message };
    if (!data) return { ok: false, error: GONE };
  } else {
    const { error } = await supabase.from('staff_licenses').upsert({ employee_id, kind, expires_on, checked_on }, { onConflict: 'employee_id,kind' });
    if (error) return { ok: false, error: error.message };
  }
  const drives = isDriving(kind) && (person as { drives?: boolean | null }).drives !== true;
  if (drives) {
    const { error } = await supabase.from('employees').update({ drives: true }).eq('id', employee_id);
    if (error) return { ok: false, error: error.message };
  }
  const ids = [...new Set([employee_id, ...(was ? [was.employee_id] : [])])];
  const moved = await moveOn(supabase, ids);
  for (const id of ids) touched(id);
  return {
    ok: true,
    message: [
      !was && old && old.expires_on !== expires_on && `This replaced the one that ${old.expires_on < officeDay() ? 'expired' : 'expires'} ${dayLabel(old.expires_on)}.`,
      drives && 'They are now marked as driving for work, so insurance and registration are tracked too.', moved,
    ].filter(Boolean).join(' ') || undefined,
  };
}

export async function removeLicense({ employee_id, kind }: LicenseRef): Promise<Result> {
  const { supabase, canWrite } = await ctx();
  if (!canWrite) return { ok: false, error: NO_WRITE };
  if (!UUID.test(employee_id) || typeof kind !== 'string') return { ok: false, error: GONE };
  const { data, error } = await supabase.from('staff_licenses').delete().eq('employee_id', employee_id).eq('kind', kind).select('kind').maybeSingle();
  if (error) return { ok: false, error: error.message };
  if (!data) return { ok: false, error: GONE };
  touched(employee_id);
  return { ok: true };
}
