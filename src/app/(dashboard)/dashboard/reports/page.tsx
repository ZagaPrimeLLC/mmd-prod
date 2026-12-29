import Link from 'next/link';
import PageHeader from '@/components/crm/PageHeader';
import ReportForm from '@/components/crm/ReportForm';
import { Card, CardHead, Empty, Notice } from '@/components/crm/ui';
import { getSession } from '@/lib/crm/session';
import { canWrite } from '@/lib/crm/nav';
import { loadTeam } from '@/lib/crm/team';
import { addDays, dayLabel, officeDay } from '@/lib/crm/cds';
import { daySummary, type Report } from '@/lib/crm/documents';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Daily reports' };

export default async function ReportsPage({ searchParams }: { searchParams: Promise<{ day?: string }> }) {
  const { supabase, user, role } = await getSession();
  if (role === 'viewer') {
    return (
      <>
        <PageHeader title="Daily reports" />
        <div className="p-5 sm:p-8"><Notice>Your role does not include daily reports.</Notice></div>
      </>
    );
  }
  const today = officeDay();
  const yesterday = addDays(today, -1);
  const day = (await searchParams).day === yesterday ? yesterday : today;
  const writes = canWrite(role);
  // From a day before, in UTC, then cut to the office day below.
  const from = `${addDays(day, -1)}T00:00:00.000Z`;
  const [{ data, error }, team, { data: log }, { data: calls }] = await Promise.all([
    supabase.from('daily_reports').select('*').gte('day', addDays(today, -14)).order('day', { ascending: false }).limit(300),
    loadTeam(supabase),
    supabase.from('activity_log').select('entity_type, entity_id, created_at').eq('actor_id', user?.id ?? '').gte('created_at', from).limit(1000),
    supabase.from('contact_log').select('at').eq('by_user', user?.id ?? '').gte('at', from).limit(1000),
  ]);
  const reports = (data ?? []) as Report[];
  const mine = reports.find((r) => r.day === day && r.author === user?.id) ?? null;
  const saw = daySummary((log ?? []).filter((r) => officeDay(r.created_at) === day), (calls ?? []).filter((c) => officeDay(c.at) === day).length);
  const names = new Map(team.map((t) => [t.user_id, t.name]));
  const days = [...new Set(reports.map((r) => r.day))];

  return (
    <>
      <PageHeader title="Daily reports" lead="A few lines at the end of the day: what got done, what is stuck and what is next." />
      <div className="grid gap-6 p-5 sm:p-8 xl:grid-cols-2">
        {error && <Notice tone="warn">The reports could not be loaded: {error.message}</Notice>}
        {writes && (
          <Card className="self-start">
            <CardHead title={`My report for ${dayLabel(day)}`} sub={saw ? `The CRM saw you work on ${saw}` : undefined}
              action={<Link href={day === today ? `/dashboard/reports?day=${yesterday}` : '/dashboard/reports'} className="shrink-0 text-xs font-semibold text-navy underline">{day === today ? 'Yesterday' : 'Today'}</Link>} />
            <ReportForm key={day} day={day} report={mine} />
          </Card>
        )}
        <div className={`space-y-6 ${writes ? '' : 'xl:col-span-2'}`}>
          {days.length === 0 && <Card><div className="p-5"><Empty>No reports in the last two weeks.</Empty></div></Card>}
          {days.map((d) => (
            <Card key={d}>
              <CardHead title={d === today ? 'Today' : dayLabel(d)} />
              <ul className="divide-y divide-slate-100">
                {reports.filter((r) => r.day === d).map((r) => (
                  <li key={r.id} className="space-y-2 px-5 py-4 text-sm">
                    <p className="font-semibold text-navy-deep">{names.get(r.author) ?? 'A team member'}</p>
                    <p className="whitespace-pre-wrap break-words text-slate-800">{r.done}</p>
                    {r.stuck && <p className="whitespace-pre-wrap break-words rounded-lg bg-amber-50 px-3 py-2 text-amber-950 ring-1 ring-amber-200"><strong>Stuck:</strong> {r.stuck}</p>}
                    {r.next && <p className="whitespace-pre-wrap break-words text-slate-700"><strong>Next:</strong> {r.next}</p>}
                  </li>
                ))}
              </ul>
            </Card>
          ))}
        </div>
      </div>
    </>
  );
}
