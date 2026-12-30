'use server';

import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import { addDays, officeDay } from '@/lib/crm/cds';
import { hasSsn } from '@/lib/crm/documents';

export type Result = { ok: true } | { ok: false; error: string };

/** One report per person per day. Saving again replaces it. */
export async function saveReport(form: FormData): Promise<Result> {
  const supabase = await createClient();
  const [{ data: { user } }, { data: role }] = await Promise.all([supabase.auth.getUser(), supabase.rpc('mmd_role')]);
  if (!user || (role !== 'admin' && role !== 'ops')) return { ok: false, error: 'Only administrators and operations write daily reports.' };
  const today = officeDay();
  const day = String(form.get('day') ?? '');
  if (day !== today && day !== addDays(today, -1)) return { ok: false, error: 'Only today and yesterday can be written.' };
  const text = (k: string, max: number) => String(form.get(k) ?? '').trim().slice(0, max) || null;
  const done = text('done', 3000);
  const row = { day, author: user.id, done, stuck: text('stuck', 2000), next: text('next', 2000) };
  if (!done) return { ok: false, error: 'Say what got done, even if it is short.' };
  if ([row.done, row.stuck, row.next].some((t) => hasSsn(t ?? ''))) return { ok: false, error: 'That looks like it holds a Social Security number. Take it out.' };
  const { error } = await supabase.from('daily_reports').upsert(row, { onConflict: 'day,author' });
  if (error) return { ok: false, error: error.message };
  revalidatePath('/dashboard/reports');
  return { ok: true };
}
