import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import { isYmd } from '@/lib/crm/cds';

/**
 * Row level security is the lock on every one of these. The checks here exist
 * to give a clear message.
 */
export async function ctx() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  const { data: role } = await supabase.rpc('mmd_role');
  return { supabase, user, role, canWrite: !!user && (role === 'admin' || role === 'ops') };
}

export type Result = { ok: true; id?: string; pack?: string; message?: string; card?: boolean } | { ok: false; error: string };

export const NO_WRITE = 'Your role can see staff records but cannot change them.';
export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const PRIVATE = 'That looks like a Social Security number or a CDS UserID (learner ID). Keep those in the employee file, not here.';

export function touched(id?: string) {
  for (const p of ['/dashboard', '/dashboard/people', '/dashboard/cds', '/dashboard/training', '/dashboard/licenses', '/dashboard/onboarding', '/dashboard/board', '/dashboard/my-work', '/dashboard/recruitment', '/dashboard/follow-ups', '/dashboard/sources', '/dashboard/audit']) revalidatePath(p);
  if (id) revalidatePath(`/dashboard/people/${id}`);
}

export const text = (f: FormData, k: string, max: number) => String(f.get(k) ?? '').trim().slice(0, max) || null;

/** undefined means the date was typed but is not a real one. */
export function day(f: FormData, k: string): string | null | undefined {
  const v = String(f.get(k) ?? '').trim();
  return v ? (isYmd(v) ? v : undefined) : null;
}
