import Link from 'next/link';
import PageHeader from '@/components/crm/PageHeader';
import { Card, CardHead, Empty, Notice, ago } from '@/components/crm/ui';
import { getSession } from '@/lib/crm/session';
import { loadTeam } from '@/lib/crm/team';
import { logHref, logLine, type LogRow } from '@/lib/crm/access';
import { History } from 'lucide-react';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Activity' };

const UUID = /^[0-9a-f-]{36}$/i;

export default async function ActivityPage({ searchParams }: { searchParams: Promise<{ who?: string }> }) {
  const { who } = await searchParams;
  const { supabase } = await getSession();
  let query = supabase.from('activity_log').select('*').order('created_at', { ascending: false }).limit(200);
  if (who && UUID.test(who)) query = query.eq('actor_id', who);
  const [{ data, error }, team] = await Promise.all([query, loadTeam(supabase)]);
  const rows = (data ?? []) as LogRow[];
  const names = new Map(team.map((t) => [t.user_id, t.name]));
  const chip = (on: boolean) => `rounded-full px-3.5 py-1.5 text-xs font-semibold ${on ? 'bg-navy text-white' : 'bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50'}`;

  return (
    <>
      <PageHeader
        title="Activity"
        lead="Who changed what, and when. It names the fields that changed, not what was typed. Nobody can edit or delete a line here, including an administrator."
      />
      <div className="space-y-5 p-5 sm:p-8">
        {error && <Notice tone="warn">The activity could not be loaded: {error.message}</Notice>}
        {team.length > 0 && (
          <nav aria-label="Whose activity" className="flex flex-wrap gap-2">
            <Link href="/dashboard/activity" aria-current={who ? undefined : 'page'} className={chip(!who)}>Everyone</Link>
            {team.map((t) => (
              <Link key={t.user_id} href={`/dashboard/activity?who=${t.user_id}`} aria-current={who === t.user_id ? 'page' : undefined} className={chip(who === t.user_id)}>{t.name}</Link>
            ))}
          </nav>
        )}
        <Card>
          <CardHead title="Recent activity" sub={rows.length === 200 ? 'The newest 200' : `${rows.length} ${rows.length === 1 ? 'entry' : 'entries'}`} icon={History} />
          {rows.length === 0 ? (
            <div className="p-5">
              <Empty>Nothing recorded yet. Entries appear here as the team works.</Empty>
            </div>
          ) : (
            <ul className="divide-y divide-slate-100">
              {rows.map((r) => {
                const href = logHref(r);
                const actor = r.actor_id ? names.get(r.actor_id) ?? (names.size ? 'Someone no longer on the team' : 'A team member') : 'The system';
                return (
                  <li key={r.id} className="flex items-baseline justify-between gap-4 px-5 py-3 text-sm">
                    <span className="min-w-0 text-slate-700">
                      <span className="font-semibold text-navy-deep">{actor}</span>{' '}
                      {href ? <Link href={href} className="underline decoration-slate-300 underline-offset-2 hover:decoration-navy">{logLine(r)}</Link> : logLine(r)}
                    </span>
                    <span className="shrink-0 text-xs text-slate-500">{ago(r.created_at)}</span>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>
      </div>
    </>
  );
}
