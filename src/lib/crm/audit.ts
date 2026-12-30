import { cdsMeta, cdsStatus, dayLabel, stepLabel, type CdsAccess } from './cds';
import { courseLabel, courseView, COURSES, takesCourses, type CourseRow } from './courses';
import { checkedAll, monthLabel, type Check } from './exclusions';
import { licenseKinds, licenseLabel, licenseState, onStaff, type License } from './licenses';
import type { Hire } from './steps';

/** What a reviewer asks to see for one member of staff, and what is missing. */
export type AuditPerson = Hire & {
  trainings: (CourseRow & { name: string; expires_on: string | null; status: string })[] | null;
  cds_access: CdsAccess | null; staff_licenses: License[] | null; assignments: { status: string }[] | null;
};
export type AuditLine = { part: string; item: string; says: string; gap: boolean };

/** Months the agency kept exclusion checks, so a month before the CRM is not called missing. */
export function auditMonths(checks: Check[], start: string | null, end: string | null): string[] {
  return [...new Set(checks.map((c) => c.month))].sort().filter((m) => (!start || m >= `${start.slice(0, 7)}-01`) && (!end || m <= end));
}

export function auditLines(p: AuditPerson, checks: Check[], today: string): AuditLine[] {
  const here = onStaff(p, today);
  const lines: AuditLine[] = [];
  const add = (part: string, item: string, says: string, gap = false) => lines.push({ part, item, says, gap: gap && here });

  add('Employment', 'Approved', p.approved_on ? dayLabel(p.approved_on) : 'Not recorded', !p.approved_on);
  add('Employment', 'Started', p.start_date ? dayLabel(p.start_date) : 'Not recorded', !p.start_date);
  if (p.ended_on) add('Employment', 'Last day', dayLabel(p.ended_on));
  if (p.employment === 'onboarding') add('Employment', 'Step', stepLabel(p.step), !p.step);
  const packs = p.assignments ?? [];
  if (packs.length) add('Employment', 'Onboarding pack', packs.some((a) => a.status === 'complete') ? 'Finished' : 'Not finished', !packs.some((a) => a.status === 'complete'));

  for (const k of licenseKinds(p.staff_licenses ?? [])) {
    const row = (p.staff_licenses ?? []).find((l) => l.kind === k);
    const state = licenseState(p, k, row, today);
    if (!row && state !== 'missing') continue;
    add('Licenses and certificates', licenseLabel(k), row ? `${row.expires_on < today ? 'Expired' : 'In date until'} ${dayLabel(row.expires_on)}` : 'Missing', state === 'missing' || state === 'expired');
  }

  const rows = p.trainings ?? [];
  if (takesCourses(p)) {
    for (const c of COURSES) {
      const v = courseView(p, c.key, rows, today);
      if (c.days === null && !v.completed_on) continue;
      const says = v.completed_on ? `Finished ${dayLabel(v.completed_on)}${v.state === 'late' ? `, due again ${dayLabel(v.due_on)}` : ''}` : v.due_on ? `Not finished, due ${dayLabel(v.due_on)}` : 'Not recorded';
      add('State courses', courseLabel(c.key), says, v.state === 'late' || v.state === 'not_recorded' || v.state === 'no_start');
    }
  }
  for (const t of rows.filter((r) => !r.course)) {
    const old = Boolean(t.expires_on && t.expires_on < today);
    add('Other training', t.name, t.completed_on ? `Finished ${dayLabel(t.completed_on)}${t.expires_on ? `, ${old ? 'expired' : 'good until'} ${dayLabel(t.expires_on)}` : ''}` : 'Not finished', old || !t.completed_on);
  }

  const cds = cdsStatus(p, p.cds_access, today);
  add('CDS', 'Access to their transcript', cdsMeta(cds).label, cds === 'not_checked' || cds === 'needed' || cds === 'requested');

  const mine = checks.filter((c) => c.employee_id === p.id);
  const months = auditMonths(checks, p.start_date, p.ended_on);
  if (months.length === 0) add('Exclusion checks', 'Five lists, every month', 'None recorded', true);
  for (const m of months) {
    const done = checkedAll(p.id, mine, m);
    const match = mine.some((c) => c.month === m && c.result === 'match');
    add('Exclusion checks', monthLabel(m), match ? 'Possible match on record' : done ? 'Clear on all five lists' : `${mine.filter((c) => c.month === m).length} of 5 lists checked`, match || !done);
  }
  return lines;
}

/** A spreadsheet cell. A leading = + - or @ would run as a formula, so it gets a quote in front. */
export const csvCell = (v: string) => `"${(/^[=+\-@\t\r]/.test(v) ? `'${v}` : v).replaceAll('"', '""')}"`;
