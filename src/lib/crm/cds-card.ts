import type { createClient } from '@/lib/supabase/server';

/**
 * Bring the Operations board card in line after a change that can move someone
 * on or off the due list. The change itself is already saved, so a failure here
 * is logged, and the next morning's check puts the card right.
 */
export async function refreshCdsCard(supabase: Awaited<ReturnType<typeof createClient>>): Promise<void> {
  const { error } = await supabase.rpc('run_cds_check');
  if (error) console.error('CDS card not refreshed', error.message);
}
