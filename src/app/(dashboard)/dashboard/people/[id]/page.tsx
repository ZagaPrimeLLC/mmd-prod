import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowLeft, BadgeCheck, GraduationCap, KeyRound, UserCog, ListChecks } from 'lucide-react';
import PageHeader from '@/components/crm/PageHeader';
import { Card, CardHead, Notice, Pill } from '@/components/crm/ui';
import EmployeeForm from '@/components/crm/EmployeeForm';
import CdsForm from '@/components/crm/CdsForm';
import LicenseForm from '@/components/crm/LicenseForm';
import TrainingRecords from '@/components/crm/TrainingRecords';
import { NamedLicenses } from '@/components/crm/LicenseBoard';
import { getSession } from '@/lib/crm/session';
import CourseForm from '@/components/crm/CourseForm';
import { COURSES, courseProgress, courseSays, courseView, takesCourses } from '@/lib/crm/courses';
import { canWrite } from '@/lib/crm/nav';
import { loadTeam } from '@/lib/crm/team';
import {
  ALERT_TEXT, EMPLOYMENT_LABELS, PRIOR_LOGIN_LABELS, cdsAlert, cdsMeta, cdsStatus, dayLabel, officeDay, stepLabel,
  type CdsAccess, type Employee,
} from '@/lib/crm/cds';

import { monthOf, type Check } from '@/lib/crm/exclusions';
import { waitingOn } from '@/lib/crm/steps';
import { LICENSE_KINDS, licenseKinds, licenseLabel, licenseRow, licenseState, type License } from '@/lib/crm/licenses';
import type { TrainingRow } from '@/lib/crm/training-list';
import { loadTypes } from '@/lib/crm/training-save';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Staff record' };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function Facts({ rows }: { rows: [string, string | null | undefined][] }) {
  return (
    <dl className="divide-y divide-slate-100 text-sm">
      {rows.map(([k, v]) => (
        <div key={k} className="flex justify-between gap-4 px-5 py-3">
          <dt className="text-slate-600">{k}</dt><dd className="text-right text-slate-800">{v || 'Not set'}</dd>
        </div>
      ))}
    </dl>
  );
}

export default async function EmployeePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const { supabase, role } = await getSession();
  const writes = canWrite(role);

  const { data } = await supabase.from('employees').select('*, trainings(*), cds_access(*), staff_licenses(*)').eq('id', id).maybeSingle();
  if (!data) notFound();
  const { data: checks } = await supabase.from('exclusion_checks').select('*').eq('employee_id', id).eq('month', monthOf(officeDay()));

  const person = data as unknown as Employee & { trainings: TrainingRow[]; cds_access: CdsAccess | null; staff_licenses: License[] | null; drives: boolean | null; state_courses: boolean | null };
  const today = officeDay();
  const status = cdsMeta(cdsStatus(person, person.cds_access, today));
  const alert = cdsAlert(person, person.cds_access, today);
  const trainings = [...person.trainings].sort((a, b) => a.name.localeCompare(b.name));
  const a = person.cds_access;
  const licenses = person.staff_licenses ?? [];
  const drives = person.drives ?? null;
  const waiting = person.employment === 'onboarding' && person.step
    ? waitingOn(person, person.step, { cds: a, courses: person.trainings, licenses, checks: (checks ?? []) as Check[] }, today)
    : null;
  const named = licenseKinds(licenses).slice(LICENSE_KINDS.length);
  const progress = courseProgress(person, person.trainings, today);

  return (
    <>
      <PageHeader
        title={person.full_name}
        lead={`${person.job_title || 'Job title not set'} · ${EMPLOYMENT_LABELS[person.employment] ?? person.employment} · ${stepLabel(person.step)}`}
        actions={
          <Link href="/dashboard/people" className="inline-flex items-center gap-2 rounded-lg border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50">
            <ArrowLeft className="h-4 w-4" /> Employees
          </Link>
        }
      />
      <div className="space-y-6 p-5 sm:p-8">
        {person.is_example && <Notice>This is an example record, not a real person.</Notice>}
        {waiting && role !== 'viewer' && (
          <Notice><strong>{stepLabel(person.step)}:</strong> waiting on {waiting}.{!['approved', 'checks'].includes(person.step ?? '') && ' The step moves on once that is recorded.'}</Notice>
        )}
        {alert && (
          <Notice tone="warn">
            <strong>{alert.late ? 'Late' : 'Due'}:</strong> {ALERT_TEXT[alert.kind]}. Due {dayLabel(alert.dueOn)}.
          </Notice>
        )}
        <div className="grid gap-6 xl:grid-cols-3">
          <div className="space-y-6 xl:col-span-2">
            <Card>
              <CardHead title="Details" sub="Employment details only, never anything clinical" icon={UserCog} />
              {writes
                ? <EmployeeForm person={person} team={await loadTeam(supabase)} />
                : <Facts rows={[
                    ['Email', person.email], ['Mobile', person.phone], ['Approved on', dayLabel(person.approved_on)],
                    ['Start date', dayLabel(person.start_date)], ['Last day', dayLabel(person.ended_on)],
                  ]} />}
            </Card>
            {role !== 'viewer' && (
              <Card>
                <div id="licenses" className="scroll-mt-20" />
                <CardHead title="Licenses and certificates" sub="Expiry dates only. Numbers and copies stay in the employee file" icon={BadgeCheck} />
                {writes
                  ? <>
                      <LicenseForm person={{ ...person, drives }} rows={licenses} today={today} />
                      <NamedLicenses
                        rows={licenses.filter((l) => named.includes(l.kind)).map((l) => licenseRow({ ...person, drives }, l, today))}
                        people={[{ id: person.id, name: person.full_name, drives }]} person={person.id} names={named} today={today}
                      />
                    </>
                  : <Facts rows={licenseKinds(licenses)
                      .map((key) => ({ key, row: licenses.find((r) => r.kind === key) }))
                      .filter((k) => k.row || licenseState({ ...person, drives }, k.key, undefined, today) === 'missing')
                      .map((k) => [licenseLabel(k.key), k.row ? `Expires ${dayLabel(k.row.expires_on)}` : 'Missing'])} />}
              </Card>
            )}
            {role !== 'viewer' && (writes || takesCourses(person)) && (
              <Card>
                <div id="courses" className="scroll-mt-20" />
                <CardHead title="State courses" sub={takesCourses(person) ? `${progress.done} of ${progress.of} recorded as finished` : 'Not needed for this job'} icon={ListChecks} />
                {writes
                  ? <CourseForm person={{ ...person, state_courses: person.state_courses ?? null }} rows={person.trainings} today={today} />
                  : <Facts rows={COURSES.filter((c) => c.days !== null).map((c) => [c.label, courseSays(courseView(person, c.key, person.trainings, today))])} />}
              </Card>
            )}
            <Card>
              <CardHead title="Training" sub="What they completed and when it runs out. Never a medical result" icon={GraduationCap} />
              <TrainingRecords employeeId={person.id} rows={trainings} types={await loadTypes(supabase)} canWrite={writes} today={today} />
            </Card>
          </div>
          <Card className="self-start">
            <CardHead title="CDS access" sub="College of Direct Support" icon={KeyRound} action={<Pill tone={status.tone}>{status.label}</Pill>} />
            {writes
              // The key remounts the form when a save changes the record, so it never shows old dates.
              ? <CdsForm key={JSON.stringify(a)} employeeId={person.id} access={a} />
              : <Facts rows={[
                  ['Login from another agency', a?.prior_login ? PRIOR_LOGIN_LABELS[a.prior_login] : 'Not asked yet'], ['Agency', a?.other_agency],
                  ['Requested', dayLabel(a?.requested_on)], ['Granted', dayLabel(a?.granted_on)], ['Removal requested', dayLabel(a?.removal_requested_on)],
                ]} />}
          </Card>
        </div>
      </div>
    </>
  );
}
