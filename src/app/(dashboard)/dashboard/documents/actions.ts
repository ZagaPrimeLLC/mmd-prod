'use server';

import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import { isYmd } from '@/lib/crm/cds';
import { checkDoc, cleanFile, cleanLink, type DocInput } from '@/lib/crm/documents';

async function ctx() {
  const supabase = await createClient();
  const { data: role } = await supabase.rpc('mmd_role');
  return { supabase, canWrite: role === 'admin' || role === 'ops' };
}
export type Result = { ok: true; id: string } | { ok: false; error: string };

const NO_WRITE = 'Your role can read the library but cannot change it.';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PATH = /^library\/[a-zA-Z0-9-]{8,60}\.[a-z]{3,4}$/;
const text = (f: FormData, k: string, max: number) => String(f.get(k) ?? '').trim().slice(0, max) || null;

export async function saveDocument(id: string | null, form: FormData): Promise<Result> {
  const { supabase, canWrite } = await ctx();
  if (!canWrite) return { ok: false, error: NO_WRITE };
  if (id !== null && !UUID.test(id)) return { ok: false, error: 'That document could not be found.' };

  const typed = text(form, 'link', 1000);
  const link = typed ? cleanLink(typed) : null;
  if (typed && !link) return { ok: false, error: 'The link has to be a full address that starts with https.' };
  const review_on = text(form, 'review_on', 10);
  if (review_on && !isYmd(review_on)) return { ok: false, error: 'Check the review date.' };
  const file_path = text(form, 'file_path', 120);
  if (file_path && !PATH.test(file_path)) return { ok: false, error: 'That file could not be read. Choose it again.' };

  const row: DocInput = {
    title: text(form, 'title', 160) ?? '', kind: String(form.get('kind') ?? ''), body: text(form, 'body', 20000), link,
    file_path, file_name: file_path ? cleanFile(String(form.get('file_name') ?? 'document')) : null, review_on,
  };
  const wrong = checkDoc(row);
  if (wrong) return { ok: false, error: wrong };

  const { data, error } = id
    ? await supabase.from('library_documents').update(row).eq('id', id).select('id').maybeSingle()
    : await supabase.from('library_documents').insert(row).select('id').single();
  if (error || !data) return { ok: false, error: error?.message ?? 'That document could not be found.' };
  revalidatePath('/dashboard/documents');
  revalidatePath(`/dashboard/documents/${data.id}`);
  return { ok: true, id: data.id };
}

/** Out of the list, not deleted. */
export async function archiveDocument(id: string, away: boolean): Promise<Result> {
  const { supabase, canWrite } = await ctx();
  if (!canWrite) return { ok: false, error: NO_WRITE };
  if (!UUID.test(id)) return { ok: false, error: 'That document could not be found.' };
  const { data, error } = await supabase.from('library_documents').update({ archived_at: away ? new Date().toISOString() : null }).eq('id', id).select('id').maybeSingle();
  if (error || !data) return { ok: false, error: error?.message ?? 'That document could not be found.' };
  revalidatePath('/dashboard/documents');
  revalidatePath(`/dashboard/documents/${id}`);
  return { ok: true, id };
}
