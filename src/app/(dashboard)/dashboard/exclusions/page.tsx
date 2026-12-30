import Link from 'next/link';
import { CircleCheck, CircleDashed, SearchCheck, TriangleAlert } from 'lucide-react';
import PageHeader from '@/components/crm/PageHeader';
import Exclusions from '@/components/crm/Exclusions';
import { Notice, Stat } from '@/components/crm/ui';
import { getSession } from '@/lib/crm/session';
import { canWrite } from '@/lib/crm/nav';
import { loadTeam } from '@/lib/crm/team';
import { officeDay, type Employee } from '@/lib/crm/cds';
import { GUIDE, checkedAll, lastMonths, monthLabel, toCheck, type Check, type Other } from '@/lib/crm/exclusions';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Exclusion checks' };

export default async function ExclusionsPage({ searchParams }: { searchParams: Promise<{ month?: string }> }) {
  const { supabase, role } = await getSession();
  if (role === 'viewer') {
    return (
      <>
        <PageHeader title="Exclusion checks" />
        <div className="p-5 sm:p-8"><Notice>Your role does not include exclusion checks.</Notice></div>
      </>
    );
  }
  const today = officeDay();
  const months = lastMonths(today, 12);
  const asked = (await searchParams).month;
  const month = months.find((m) => m === asked) ?? months[0];
  const current = month === months[0];

  const [staffRes, othersRes, checksRes, team] = await Promise.all([
    supabase.from('employees').select('*').order('full_name'),
    supabase.from('exclusion_others').select('*').order('full_name'),
    supabase.from('exclusion_checks').select('*').eq('month', month),
    loadTeam(supabase),
  ]);
  const error = staffRes.error ?? othersRes.error ?? checksRes.error;
  const staff = (staffRes.data ?? []) as Employee[];
  const others = (othersRes.data ?? []) as Other[];
  const checks = (checksRes.data ?? []) as Check[];
  // A past month shows who was checked then, whether or not they are still here.
  const seen = new Set(checks.map((c) => c.employee_id ?? c.other_id));
  const people = current
    ? toCheck(staff, others, today)
    : [...toCheck(staff.map((p) => ({ ...p, employment: 'active', ended_on: null })), others.map((o) => ({ ...o, active: true })), today)].filter((p) => seen.has(p.id));
  const done = people.filter((p) => checkedAll(p.id, checks, month)).length;
  const look = new Set(checks.filter((c) => c.result === 'match').map((c) => c.employee_id ?? c.other_id)).size;

  return (
    <>
      <PageHeader
        title="Exclusion checks"
        lead="Five state and federal lists, for everyone at hire and every month after. The CRM keeps the date, who checked and the result, which is what DDD asks to see."
      />
      <div className="space-y-6 p-5 sm:p-8">
        {error && <Notice tone="warn">The checks could not be loaded: {error.message}</Notice>}
        <nav aria-label="Month" className="flex gap-2 overflow-x-auto pb-1">
          {months.map((m) => (
            <Link key={m} href={`/dashboard/exclusions?month=${m}`} aria-current={m === month ? 'page' : undefined}
              className={`shrink-0 rounded-full px-3.5 py-1.5 text-xs font-semibold ${m === month ? 'bg-navy text-white' : 'bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50'}`}>
              {monthLabel(m)}
            </Link>
          ))}
        </nav>
        <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <Stat icon={SearchCheck} label="People" value={people.length} sub={current ? 'staff, board and vendors' : 'checked that month'} />
          <Stat icon={CircleCheck} label="Finished" value={done} sub="on all five lists" />
          <Stat icon={CircleDashed} label="Left" value={people.length - done} sub={current ? 'due by the end of the month' : 'not finished that month'} />
          <Stat icon={TriangleAlert} label="Possible match" value={look} sub="look into these first" tone="alert" />
        </section>
        {!current && <Notice>A past month cannot be changed, so the record shows what was really done and when.</Notice>}
        <Exclusions people={people} checks={checks} canWrite={canWrite(role) && current} team={Object.fromEntries(team.map((t) => [t.user_id, t.name]))} />
        <p className="text-xs leading-relaxed text-slate-600">
          The five lists come from DDD’s <a href={GUIDE} target="_blank" rel="noreferrer" className="font-semibold text-navy underline">staff requirements guide</a>.
          Search each list yourself, then record the result. The CRM does not search them for you, and keeps no numbers or birth dates.
          The Central Registry and background checks at hire are separate.
        </p>
      </div>
    </>
  );
}
