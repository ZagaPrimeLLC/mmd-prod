'use server';

import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import { cleanLink } from '@/lib/crm/documents';
import { checkSystem, cleanLinks, secretIn, type SystemInput } from '@/lib/crm/systems';

async function ctx() {
  const supabase = await createClient();
  const { data: role } = await supabase.rpc('mmd_role');
  return { supabase, canWrite: role === 'admin' || role === 'ops' };
}
export type Result = { ok: true; id: string } | { ok: false; error: string };

const NO_WRITE = 'Your role can read this page but cannot change it.';
const GONE = 'That system could not be found.';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const text = (f: FormData, k: string, max: number) => String(f.get(k) ?? '').trim().slice(0, max) || null;
const block = (f: FormData, k: string) => text(f, k, 2000)?.replaceAll('\r\n', '\n') ?? null;
const refresh = (id: string) => { revalidatePath('/dashboard/systems'); revalidatePath(`/dashboard/systems/${id}`); };

export async function saveSystem(id: string | null, form: FormData): Promise<Result> {
  const { supabase, canWrite } = await ctx();
  if (!canWrite) return { ok: false, error: NO_WRITE };
  if (id !== null && !UUID.test(id)) return { ok: false, error: GONE };
  const links = cleanLinks(String(form.get('links') ?? ''), id);
  if (!links) return { ok: false, error: 'Finish each connection, or take it out.' };

  const row: SystemInput = {
    name: text(form, 'name', 80) ?? '', url: cleanLink(text(form, 'url', 1000) ?? '') ?? '', purpose: text(form, 'purpose', 200) ?? '',
    does: block(form, 'does'), tips: block(form, 'tips'), logo: String(form.get('logo') ?? '') || null, picture: String(form.get('picture') ?? '') || null,
    color: String(form.get('color') ?? ''), links,
  };
  const wrong = checkSystem(row);
  if (wrong) return { ok: false, error: wrong };

  let position = 0;
  if (!id) {
    const { data } = await supabase.from('systems').select('position').order('position', { ascending: false }).limit(1);
    position = Number((data as { position: number }[] | null)?.[0]?.position ?? 0) + 1;
  }
  // Someone on the team has now read the wording, so it no longer needs checking.
  const { data, error } = id
    ? await supabase.from('systems').update({ ...row, to_check: false }).eq('id', id).select('id').maybeSingle()
    : await supabase.from('systems').insert({ ...row, position }).select('id').single();
  if (error || !data) return { ok: false, error: error?.message ?? GONE };
  refresh(data.id);
  return { ok: true, id: data.id };
}

async function change(id: string, row: { to_check: boolean } | { archived_at: string | null }): Promise<Result> {
  const { supabase, canWrite } = await ctx();
  if (!canWrite) return { ok: false, error: NO_WRITE };
  if (!UUID.test(id)) return { ok: false, error: GONE };
  const { data, error } = await supabase.from('systems').update(row).eq('id', id).select('id').maybeSingle();
  if (error || !data) return { ok: false, error: error?.message ?? GONE };
  refresh(id);
  return { ok: true, id };
}

/** Someone on the team says the wording is right. */
export async function confirmSystem(id: string): Promise<Result> { return change(id, { to_check: false }); }
/** Out of the picture, not deleted. */
export async function archiveSystem(id: string, away: boolean): Promise<Result> { return change(id, { archived_at: away ? new Date().toISOString() : null }); }

export async function addNote(systemId: string, form: FormData): Promise<Result> {
  const { supabase, canWrite } = await ctx();
  if (!canWrite) return { ok: false, error: NO_WRITE };
  if (!UUID.test(systemId)) return { ok: false, error: GONE };
  const body = text(form, 'body', 1000);
  if (!body) return { ok: false, error: 'Write the note first.' };
  const wrong = secretIn(body);
  if (wrong) return { ok: false, error: wrong };
  const { data, error } = await supabase.from('system_notes').insert({ system_id: systemId, body }).select('id').single();
  if (error || !data) return { ok: false, error: error?.message ?? GONE };
  refresh(systemId);
  return { ok: true, id: data.id };
}

export async function archiveNote(id: string): Promise<Result> {
  const { supabase, canWrite } = await ctx();
  if (!canWrite) return { ok: false, error: NO_WRITE };
  if (!UUID.test(id)) return { ok: false, error: 'That note could not be found.' };
  const { data, error } = await supabase.from('system_notes').update({ archived_at: new Date().toISOString() }).eq('id', id).select('id, system_id').maybeSingle();
  if (error || !data) return { ok: false, error: error?.message ?? 'That note could not be found.' };
  refresh(data.system_id);
  return { ok: true, id };
}
