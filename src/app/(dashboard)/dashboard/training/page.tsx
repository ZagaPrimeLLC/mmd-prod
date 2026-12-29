import Link from 'next/link';
import PageHeader from '@/components/crm/PageHeader';
import { Card, CardHead, Empty, Notice, Pill, Stat, dateLabel } from '@/components/crm/ui';
import { getSession } from '@/lib/crm/session';
import { officeDay, type Employee } from '@/lib/crm/cds';
import { COURSE_TONE, courseDue, courseLabel, courseProgress, courseSays, takesCourses, type CourseRow } from '@/lib/crm/courses';
import { onStaff } from '@/lib/crm/licenses';
import { AlertTriangle, Bell, CheckCircle2, Clock, GraduationCap, ListChecks } from 'lucide-react';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Training' };

const STATUS: Record<string, string> = {
  assigned:    'bg-slate-100 text-slate-700 ring-slate-200',
  in_progress: 'bg-sky-100 text-sky-800 ring-sky-200',
  complete:    'bg-emerald-100 text-emerald-800 ring-emerald-200',
  expired:     'bg-red-100 text-red-800 ring-red-200',
};

const DAY = 864e5;
const NAME = 'font-semibold text-navy-deep underline decoration-slate-300 underline-offset-2 hover:decoration-navy';
type Person = Employee & { state_courses: boolean | null; trainings: CourseRow[] | null };

export default async function TrainingPage() {
  const { supabase, role } = await getSession();

  const [{ data }, staffRes] = await Promise.all([
    supabase.from('trainings').select('*, employees(full_name, job_title)').order('expires_on', { nullsFirst: false }),
    role === 'viewer' ? { data: [], error: null } : supabase.from('employees').select('*, trainings(*)').order('full_name'),
  ]);
  const today = officeDay();
  const people = ((staffRes.data ?? []) as unknown as Person[])
    .filter((p) => onStaff(p, today) && takesCourses(p))
    .map((p) => ({ person: p, due: courseDue(p, p.trainings ?? [], today), progress: courseProgress(p, p.trainings ?? [], today) }))
    // Whoever has the earliest late or coming course is first.
    .sort((a, b) => (a.due[0]?.due_on ?? '9').localeCompare(b.due[0]?.due_on ?? '9') || a.person.full_name.localeCompare(b.person.full_name));
  const late = people.filter((p) => p.due.some((v) => v.state === 'late')).length;
  const soon = people.filter((p) => p.due.some((v) => v.state === 'soon')).length;
  const noStart = people.filter((p) => !p.person.start_date).length;

  const rows = data ?? [];
  // Server component, rendered per request: one clock reading keeps every comparison on the page consistent.
  // eslint-disable-next-line react-hooks/purity
  const now = Date.now();
  const complete = rows.filter((r) => r.status === 'complete');
  const outstanding = rows.filter((r) => r.status === 'assigned' || r.status === 'in_progress');
  const expiring = complete.filter(
    (r) => r.expires_on && new Date(r.expires_on).getTime() < now + 60 * DAY
  );
  const expired = rows.filter(
    (r) => r.status === 'expired' || (r.expires_on && new Date(r.expires_on).getTime() < now)
  );

  return (
    <>
      <PageHeader
        title="Training"
        lead="What every employee has completed and what is coming up for renewal. Record the training and whether it is done, never a medical result."
      />

      <div className="space-y-6 p-5 sm:p-8">
        {staffRes.error && <Notice tone="warn">State courses could not be loaded: {staffRes.error.message}</Notice>}
        {role !== 'viewer' && (
          <>
            <section className="grid gap-4 sm:grid-cols-3">
              <Stat icon={AlertTriangle} label="People with late courses" value={late} sub="past the state’s deadline" tone="alert" />
              <Stat icon={Clock} label="People with courses due" value={soon} sub="within 14 days" />
              <Stat icon={ListChecks} label="Needs a start date" value={noStart} sub="deadlines count from it" />
            </section>
            <Card>
              <CardHead title="State courses" sub="Deadlines come from each start date. The bell rings 14 and 3 days before, and when one is late" icon={Bell} />
              {people.length === 0 ? (
                <div className="p-5"><Empty>Nobody on staff needs the state courses yet.</Empty></div>
              ) : (
                <ul className="divide-y divide-slate-100">
                  {people.map(({ person: p, due, progress }) => (
                    <li key={p.id} className="px-5 py-4">
                      <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
                        <Link href={`/dashboard/people/${p.id}#courses`} className={`text-sm ${NAME}`}>{p.full_name}</Link>
                        <p className="text-xs text-slate-600">
                          {progress.done} of {progress.of} finished{progress.notRecorded > 0 && `, ${progress.notRecorded} not recorded`}
                        </p>
                      </div>
                      {due.length === 0 ? (
                        <p className="mt-1 text-sm text-slate-500">{p.start_date || p.employment === 'active' ? 'Nothing due in the next 14 days.' : 'Add a start date to see the deadlines.'}</p>
                      ) : (
                        <ul className="mt-2 space-y-1.5">
                          {due.map((v) => (
                            <li key={v.key} className="flex flex-wrap items-center justify-between gap-x-6 gap-y-1 text-sm text-slate-700">
                              <span>{courseLabel(v.key)}</span>
                              <Pill tone={COURSE_TONE[v.state]}>{courseSays(v)}</Pill>
                            </li>
                          ))}
                        </ul>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          </>
        )}

        <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <Stat icon={CheckCircle2}  label="Complete"        value={complete.length}    tone="good" />
          <Stat icon={Clock}         label="Outstanding"     value={outstanding.length} sub="assigned or in progress" />
          <Stat icon={GraduationCap} label="Expiring soon"   value={expiring.length}    sub="within 60 days" />
          <Stat icon={AlertTriangle} label="Expired"         value={expired.length}     tone="alert" />
        </section>

        <Card>
          <CardHead title="All training records" sub={`${rows.length} records`} icon={GraduationCap} />
          {rows.length === 0 ? (
            <div className="p-5"><Empty>No training records yet.</Empty></div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[720px] text-left text-sm">
                <thead className="border-b border-slate-100 bg-slate-50/60 text-[11px] uppercase tracking-wide text-slate-500">
                  <tr>
                    <th className="px-5 py-2.5 font-semibold">Employee</th>
                    <th className="px-5 py-2.5 font-semibold">Training</th>
                    <th className="px-5 py-2.5 font-semibold">Provider</th>
                    <th className="px-5 py-2.5 font-semibold">Completed</th>
                    <th className="px-5 py-2.5 font-semibold">Expires</th>
                    <th className="px-5 py-2.5 font-semibold">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {rows.map((r) => {
                    const soon = r.expires_on && new Date(r.expires_on).getTime() < now + 60 * DAY;
                    const gone = r.expires_on && new Date(r.expires_on).getTime() < now;
                    return (
                      <tr key={r.id} className="hover:bg-slate-50">
                        <td className="px-5 py-3 font-semibold text-navy-deep">
                          {r.employee_id && r.employees
                            ? <Link href={`/dashboard/people/${r.employee_id}`} className="underline decoration-slate-300 underline-offset-2 hover:decoration-navy">{r.employees.full_name}</Link>
                            : 'Unassigned'}
                        </td>
                        <td className="px-5 py-3 text-slate-700">{r.name}</td>
                        <td className="px-5 py-3 text-xs text-slate-500">{r.provider ?? 'not recorded'}</td>
                        <td className="px-5 py-3 text-xs text-slate-500">{dateLabel(r.completed_on) || 'not yet'}</td>
                        <td className={`px-5 py-3 text-xs ${gone ? 'font-bold text-red-600' : soon ? 'font-semibold text-amber-700' : 'text-slate-500'}`}>
                          {dateLabel(r.expires_on) || 'no expiry'}
                        </td>
                        <td className="px-5 py-3">
                          <Pill tone={STATUS[r.status] ?? ''}>{r.status.replace('_', ' ')}</Pill>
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
