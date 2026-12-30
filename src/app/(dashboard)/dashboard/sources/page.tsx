import Link from 'next/link';
import PageHeader from '@/components/crm/PageHeader';
import { Card, CardHead, Empty, Notice, Stat } from '@/components/crm/ui';
import { getSession } from '@/lib/crm/session';
import { addDays, officeDay } from '@/lib/crm/cds';
import {
  HIRE_STEPS, PERIODS, REQUEST_STEPS, hireJobs, hireSources, requestSources, total, type Application, type Line, type Request,
} from '@/lib/crm/sources';
import { Handshake, Inbox, UserCheck, Users } from 'lucide-react';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Sources' };

const LIMIT = 1000;

function Table({ first, steps, lines, empty }: { first: string; steps: string[]; lines: Line[]; empty: string }) {
  if (lines.length === 0) return <div className="p-5"><Empty>{empty}</Empty></div>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[560px] text-sm">
        <thead>
          <tr className="border-b border-slate-100 bg-slate-50 text-left text-xs text-slate-600">
            <th scope="col" className="px-5 py-2.5 font-semibold">{first}</th>
            {steps.map((s) => <th key={s} scope="col" className="px-4 py-2.5 text-right font-semibold">{s}</th>)}
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {lines.map((l) => (
            <tr key={l.name}>
              <th scope="row" className="px-5 py-3 text-left font-medium text-navy-deep">{l.name}</th>
              {l.counts.map((n, i) => (
                <td key={steps[i]} className={`px-4 py-3 text-right tabular-nums ${n ? 'text-slate-900' : 'text-slate-500'}`}>{n}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default async function SourcesPage({ searchParams }: { searchParams: Promise<{ days?: string }> }) {
  const { supabase, role } = await getSession();
  if (role === 'viewer') {
    return (
      <>
        <PageHeader title="Sources" />
        <div className="p-5 sm:p-8"><Notice>Your role does not include sources.</Notice></div>
      </>
    );
  }
  const asked = Number((await searchParams).days);
  const days = PERIODS.find((p) => p === asked) ?? 90;
  const since = addDays(officeDay(), -days);

  const [requests, applications, staff] = await Promise.all([
    supabase.from('inquiries').select('status, closed_from, answered_at, service_interested, attribution', { count: 'exact' })
      .gte('created_at', since).order('created_at', { ascending: false }).limit(LIMIT),
    supabase.from('applications')
      .select('id, stage, closed_from, screening_answers, applicants(source), job_posts(title, location)', { count: 'exact' })
      .gte('created_at', since).order('created_at', { ascending: false }).limit(LIMIT),
    supabase.from('employees').select('application_id').not('application_id', 'is', null),
  ]);
  const error = requests.error ?? applications.error ?? staff.error;
  const cut = (requests.count ?? 0) > LIMIT || (applications.count ?? 0) > LIMIT;
  const hired = new Set(((staff.data ?? []) as { application_id: string }[]).map((e) => e.application_id));
  const people = (applications.data ?? []) as unknown as Application[];
  const from = requestSources((requests.data ?? []) as unknown as Request[]);
  const boards = hireSources(people, hired);

  return (
    <>
      <PageHeader
        title="Sources"
        lead="Where families and applicants find MMD, and how far they get. Totals only. For families it stops once they are handed to intake."
      />
      <div className="space-y-6 p-5 sm:p-8">
        {error && <Notice tone="warn">Some totals could not be loaded: {error.message}</Notice>}
        {cut && <Notice>There is more than this page can count at once, so these totals cover the newest {LIMIT}.</Notice>}
        <nav aria-label="Period" className="flex flex-wrap gap-2">
          {PERIODS.map((p) => (
            <Link
              key={p} href={`/dashboard/sources?days=${p}`} aria-current={p === days ? 'page' : undefined}
              className={`rounded-full px-3.5 py-1.5 text-xs font-semibold ${p === days ? 'bg-navy text-white' : 'bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50'}`}
            >
              {p === 365 ? 'Last 12 months' : `Last ${p} days`}
            </Link>
          ))}
        </nav>
        <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <Stat icon={Inbox} label="Requests" value={total(from, 0)} sub="asked about support" />
          <Stat icon={Handshake} label="Handed to intake" value={total(from, 3)} />
          <Stat icon={Users} label="Applicants" value={total(boards, 0)} />
          <Stat icon={UserCheck} label="Hired" value={total(boards, 4)} sub="on the staff list" />
        </section>
        <Card>
          <CardHead title="Requests, by how they found the website" sub="Each column counts everyone who got at least that far" />
          <Table first="Source" steps={REQUEST_STEPS} lines={from} empty="No requests in this period." />
        </Card>
        <Card>
          <CardHead title="Applicants, by where they applied" sub="Hired means they were added to the staff list from their application" />
          <Table first="Source" steps={HIRE_STEPS} lines={boards} empty="No applicants in this period." />
        </Card>
        <Card>
          <CardHead title="Applicants, by job" />
          <Table first="Job" steps={HIRE_STEPS} lines={hireJobs(people, hired)} empty="No applicants in this period." />
        </Card>
      </div>
    </>
  );
}
