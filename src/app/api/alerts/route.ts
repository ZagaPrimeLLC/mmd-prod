import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';

/** The signed in person's own alerts for the bell. Row level security picks whose. */
export const dynamic = 'force-dynamic';

export async function GET() {
  const headers = { 'Cache-Control': 'no-store' };
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ alerts: [], unread: 0 }, { status: 401, headers });
  const [list, unread] = await Promise.all([
    supabase.from('team_alerts').select('id, kind, about, n, created_at, read_at').order('created_at', { ascending: false }).limit(20),
    supabase.from('team_alerts').select('id', { count: 'exact', head: true }).is('read_at', null),
  ]);
  if (list.error) return NextResponse.json({ alerts: [], unread: 0 }, { status: 503, headers });
  return NextResponse.json({ alerts: list.data ?? [], unread: unread.count ?? 0 }, { headers });
}
