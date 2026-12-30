import Link from 'next/link';
import PageHeader from '@/components/crm/PageHeader';
import { Card, CardHead, Empty, Notice, Pill, Stat } from '@/components/crm/ui';
import { AddTraining, TrainingBoard, TrainingList } from '@/components/crm/TrainingBoard';
import { getSession } from '@/lib/crm/session';
import { canWrite } from '@/lib/crm/nav';
import { addDays, officeDay, type Employee } from '@/lib/crm/cds';
import { COURSE_TONE, courseDue, courseLabel, courseProgress, courseSays, takesCourses, type CourseRow } from '@/lib/crm/courses';
import { onStaff } from '@/lib/crm/licenses';
import { trainingState, type TrainingRow } from '@/lib/crm/training-list';
import { loadTypes } from '@/lib/crm/training-save';
import { AlertTriangle, Bell, CheckCircle2, Clock, GraduationCap, ListChecks } from 'lucide-react';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Training' };

const NAME = 'font-semibold text-navy-deep underline decoration-slate-300 underline-offset-2 hover:decoration-navy';
type Person = Employee & { state_courses: boolean | null; trainings: CourseRow[] | null };

export default async function TrainingPage() {
  const { supabase, role } = await getSession();
  const writes = canWrite(role);

  const [{ data }, types, staffRes] = await Promise.all([
    supabase.from('trainings').select('*, employees(full_name)').order('expires_on', { nullsFirst: false }),
    loadTypes(supabase),
    role === 'viewer' ? { data: [], error: null } : supabase.from('employees').select('*, trainings(*)').order('full_name'),
  ]);
  const today = officeDay();
  const staff = ((staffRes.data ?? []) as unknown as Person[]).filter((p) => onStaff(p, today));
  const people = staff
    .filter((p) => takesCourses(p))
    .map((p) => ({ person: p, due: courseDue(p, p.trainings ?? [], today), progress: courseProgress(p, p.trainings ?? [], today) }))
    // Whoever has the earliest late or coming course is first.
    .sort((a, b) => (a.due[0]?.due_on ?? '9').localeCompare(b.due[0]?.due_on ?? '9') || a.person.full_name.localeCompare(b.person.full_name));
  const late = people.filter((p) => p.due.some((v) => v.state === 'late')).length;
  const soon = people.filter((p) => p.due.some((v) => v.state === 'soon')).length;
  const noStart = people.filter((p) => !p.person.start_date).length;

  const rows = ((data ?? []) as unknown as (TrainingRow & { employees: { full_name: string } | null })[])
    .map(({ employees, ...r }) => ({ ...r, who: employees?.full_name ?? 'Unassigned' }))
    .sort((a, b) => a.who.localeCompare(b.who) || a.name.localeCompare(b.name));
  const states = rows.map((r) => trainingState(r, today, addDays(today, 60)));
  const count = (...s: string[]) => states.filter((x) => s.includes(x)).length;
  const used: Record<string, number> = {};
  for (const r of rows) {
    const key = r.course ?? r.type_id;
    if (key) used[key] = (used[key] ?? 0) + 1;
  }
  const names = staff.map((p) => ({ id: p.id, name: p.full_name }));

  return (
    <>
      <PageHeader
        title="Training"
        lead="What every employee has completed and what is coming up for renewal. Record the training and whether it is done, never a medical result."
      />

      <div className="space-y-6 p-5 sm:p-8">
        {staffRes.error && <Notice tone="warn">State courses could not be loaded: {staffRes.error.message}</Notice>}
        {writes && <AddTraining types={types} people={names} today={today} />}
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
          <Stat icon={CheckCircle2}  label="Complete"        value={count('complete', 'soon')} tone="good" />
          <Stat icon={Clock}         label="Outstanding"     value={count('assigned', 'in_progress')} sub="assigned or in progress" />
          <Stat icon={GraduationCap} label="Expiring soon"   value={count('soon')} sub="within 60 days" />
          <Stat icon={AlertTriangle} label="Expired"         value={count('expired')} tone="alert" />
        </section>

        <TrainingBoard rows={rows} types={types} people={names} canWrite={writes} today={today} />
        <TrainingList types={types} used={used} canWrite={writes} />
      </div>
    </>
  );
}
