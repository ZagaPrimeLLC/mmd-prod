import Link from 'next/link';
import PageHeader from '@/components/crm/PageHeader';
import { Card, CardHead, Empty, Notice, Pill, Stat } from '@/components/crm/ui';
import RemoveExamples from '@/components/crm/RemoveExamples';
import { getSession } from '@/lib/crm/session';
import { canWrite } from '@/lib/crm/nav';
import { SECONDARY } from '@/components/crm/form';
import {
  ALERT_TEXT, EMPLOYMENT_LABELS, cdsAlert, cdsMeta, cdsStatus, dayLabel, isNewHire, officeDay, stepLabel,
  type CdsAccess, type Employee,
} from '@/lib/crm/cds';
import { Users, UserPlus, Mail, Phone, Bell, Route, FileUp, Plus } from 'lucide-react';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Employees' };

const EMPLOYMENT: Record<string, string> = {
  applicant:  'bg-slate-100 text-slate-700 ring-slate-200',
  offer:      'bg-sky-100 text-sky-800 ring-sky-200',
  onboarding: 'bg-amber-100 text-amber-900 ring-amber-200',
  active:     'bg-emerald-100 text-emerald-800 ring-emerald-200',
  inactive:   'bg-slate-100 text-slate-500 ring-slate-200',
};

const VIEWS = [
  { key: 'team', label: 'On the team' },
  { key: 'new',  label: 'New hires' },
  { key: 'left', label: 'Left MMD' },
] as const;

type Row = Employee & { trainings: { status: string }[] | null; cds_access: CdsAccess | null };

export default async function PeoplePage({ searchParams }: { searchParams: Promise<{ view?: string }> }) {
  const [{ supabase, role }, params] = await Promise.all([getSession(), searchParams]);
  const writes = canWrite(role);
  const view = VIEWS.find((v) => v.key === params.view)?.key ?? 'team';

  const { data, error } = await supabase
    .from('employees')
    .select('*, trainings(id, status, expires_on), cds_access(*)')
    .order('full_name');

  const today = officeDay();
  const everyone = ((data ?? []) as unknown as Row[]).map((p) => ({ ...p, alert: cdsAlert(p, p.cds_access, today) }));
  const groups = {
    team: everyone.filter((p) => p.employment !== 'inactive'),
    new:  everyone.filter((p) => isNewHire(p, today)),
    left: everyone.filter((p) => p.employment === 'inactive'),
  };
  const people = groups[view];
  const examples = everyone.filter((p) => p.is_example).length;
  const due = everyone.filter((p) => p.alert);

  return (
    <>
      <PageHeader
        title="Employees"
        lead="Everyone on the team and the step they are on. Employment details only, never anything clinical."
        actions={
          writes ? (
            <>
              <Link href="/dashboard/people/import" className={SECONDARY}><FileUp className="h-4 w-4" /> Import staff list</Link>
              <Link href="/dashboard/people/new" className={SECONDARY}><Plus className="h-4 w-4" /> Add staff</Link>
              <Link
                href="/dashboard/onboarding"
                className="inline-flex items-center gap-2 rounded-lg bg-navy px-4 py-2.5 text-sm font-bold text-white hover:bg-navy-dark"
              >
                <UserPlus className="h-4 w-4" /> Start onboarding
              </Link>
            </>
          ) : null
        }
      />

      <div className="space-y-6 p-5 sm:p-8">
        {error && <Notice tone="warn">The staff list could not be loaded: {error.message}</Notice>}
        {examples > 0 && (
          <Notice>
            <span className="flex flex-wrap items-center justify-between gap-3">
              <span>{examples} of these {examples === 1 ? 'is an example record' : 'are example records'}, not real people. Take them out before the real staff list goes in.</span>
              {role === 'admin' && <RemoveExamples count={examples} />}
            </span>
          </Notice>
        )}

        <section className="grid gap-4 sm:grid-cols-3">
          <Stat icon={Users} label="On the team" value={groups.team.filter((p) => p.employment === 'active').length} sub="active employees" />
          <Stat icon={Route} label="New hires"   value={groups.new.length} sub="onboarding, or here under 6 months" />
          <Stat icon={Bell}  label="CDS follow ups" value={due.length} sub={`${due.filter((p) => p.alert?.late).length} late`} tone={due.length > 0 ? 'alert' : 'good'} href="/dashboard/cds" />
        </section>

        <nav aria-label="Filter employees" className="flex flex-wrap gap-2">
          {VIEWS.map((v) => (
            <Link
              key={v.key}
              href={v.key === 'team' ? '/dashboard/people' : `/dashboard/people?view=${v.key}`}
              aria-current={view === v.key ? 'page' : undefined}
              className={`rounded-full px-3.5 py-1.5 text-xs font-semibold ring-1 ${view === v.key ? 'bg-navy text-white ring-navy' : 'bg-white text-slate-700 ring-slate-300 hover:bg-slate-50'}`}
            >
              {v.label} <span className="tabular-nums opacity-70">{groups[v.key].length}</span>
            </Link>
          ))}
        </nav>

        <Card>
          <CardHead title={VIEWS.find((v) => v.key === view)!.label} sub={`${people.length} ${people.length === 1 ? 'record' : 'records'}`} icon={Users} />
          {people.length === 0 ? (
            <div className="p-5"><Empty>{everyone.length === 0 ? 'No employee records yet. Import the staff list to begin.' : 'Nobody here right now.'}</Empty></div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[860px] text-left text-sm">
                <thead className="border-b border-slate-100 bg-slate-50/60 text-[11px] uppercase tracking-wide text-slate-500">
                  <tr>
                    {['Name', 'Contact', view === 'left' ? 'Last day' : 'Started', 'Step', 'CDS access', 'Training', 'Status'].map((h) => (
                      <th key={h} scope="col" className="px-5 py-2.5 font-semibold">{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {people.map((p) => {
                    const trainings = p.trainings ?? [];
                    const complete = trainings.filter((t) => t.status === 'complete').length;
                    const cds = cdsMeta(cdsStatus(p, p.cds_access, today));
                    return (
                      <tr key={p.id} className="hover:bg-slate-50">
                        <td className="px-5 py-3">
                          <Link href={`/dashboard/people/${p.id}`} className="font-semibold text-navy-deep underline decoration-slate-300 underline-offset-2 hover:decoration-navy">{p.full_name}</Link>
                          <span className="mt-0.5 block text-xs text-slate-500">{p.job_title || 'Job title not set'}</span>
                        </td>
                        <td className="px-5 py-3">
                          <span className="flex flex-col gap-0.5 text-xs text-slate-600">
                            {p.email && (
                              <a href={`mailto:${p.email}`} className="inline-flex items-center gap-1 hover:text-navy">
                                <Mail className="h-3 w-3" />{p.email}
                              </a>
                            )}
                            {p.phone && (
                              <a href={`tel:${p.phone}`} className="inline-flex items-center gap-1 hover:text-navy">
                                <Phone className="h-3 w-3" />{p.phone}
                              </a>
                            )}
                          </span>
                        </td>
                        <td className="whitespace-nowrap px-5 py-3 text-xs text-slate-500">{dayLabel(view === 'left' ? p.ended_on : p.start_date) || 'not set'}</td>
                        <td className="px-5 py-3 text-xs text-slate-600">{stepLabel(p.step)}</td>
                        <td className="px-5 py-3">
                          <Pill tone={cds.tone}>{cds.label}</Pill>
                          {p.alert && (
                            <span className={`mt-1 block max-w-[13rem] text-xs ${p.alert.late ? 'font-semibold text-red-700' : 'text-amber-800'}`}>
                              {p.alert.late ? 'Late: ' : ''}{ALERT_TEXT[p.alert.kind]}
                            </span>
                          )}
                        </td>
                        <td className="whitespace-nowrap px-5 py-3 text-xs tabular-nums text-slate-600">
                          {trainings.length === 0 ? 'none yet' : `${complete} of ${trainings.length}`}
                        </td>
                        <td className="px-5 py-3">
                          <Pill tone={EMPLOYMENT[p.employment] ?? ''}>{EMPLOYMENT_LABELS[p.employment] ?? p.employment}</Pill>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      </div>
    </>
  );
}
