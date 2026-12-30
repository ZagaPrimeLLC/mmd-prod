'use server';

import { createClient } from '@/lib/supabase/server';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Marks one alert read, or all of them. Row level security limits it to the person's own. */
export async function markAlertsRead(id: string | null): Promise<boolean> {
  if (id !== null && !UUID.test(id)) return false;
  const supabase = await createClient();
  const marked = supabase.from('team_alerts').update({ read_at: new Date().toISOString() }).is('read_at', null);
  const { error } = await (id ? marked.eq('id', id) : marked);
  return !error;
}
