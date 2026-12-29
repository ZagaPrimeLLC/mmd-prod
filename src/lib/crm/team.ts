import type { createClient } from '@/lib/supabase/server';

type DatabaseClient = Awaited<ReturnType<typeof createClient>>;

/** People who can own a step. Names where we have them, email otherwise. */
export async function loadTeam(supabase: DatabaseClient): Promise<{ user_id: string; name: string }[]> {
  const { data } = await supabase.rpc('team_list');
  return ((data ?? []) as { user_id: string; email: string; display_name: string | null }[])
    .map((t) => ({ user_id: t.user_id, name: t.display_name || t.email }));
}
