import { addDays, type Employee } from './cds';
import { onStaff } from './licenses';

/**
 * Monthly exclusion checks. DDD's staff requirements guide asks for five lists,
 * at the time of hire and every month after, for staff, board members and
 * contracted vendors, with the date, who checked and the result.
 * The daily count repeats these rules in SQL (exclusion_left in the
 * exclusion_checks migration); change both.
 */
export const GUIDE = 'https://www.nj.gov/humanservices/ddd/assets/documents/providers/sca-staff-requirements-guide.pdf';
export const SOURCES = [
  { key: 'nj_medicaid', label: 'NJ Medicaid ineligible providers', short: 'NJ Medicaid', by: 'Office of the State Comptroller', url: 'https://www.nj.gov/comptroller/about/work/medicaid/ineligibleprovider.shtml' },
  { key: 'oig',         label: 'Federal exclusions',               short: 'Federal',     by: 'Office of Inspector General',    url: 'https://exclusions.oig.hhs.gov/' },
  { key: 'nj_treasury', label: 'NJ Treasury debarment report',     short: 'Treasury',    by: 'NJ Department of the Treasury',  url: null },
  { key: 'nj_dca',      label: 'NJ Consumer Affairs licenses',     short: 'Consumer Affairs', by: 'Division of Consumer Affairs', url: 'https://newjersey.mylicense.com/verification/' },
  { key: 'nj_doh',      label: 'NJ Department of Health licenses', short: 'Health',      by: 'NJ Department of Health',        url: null },
] as const;
export type SourceKey = (typeof SOURCES)[number]['key'];
export type Outcome = 'clear' | 'match';
export const OUTCOME_LABEL: Record<Outcome, string> = { clear: 'Clear', match: 'Possible match' };
export const isSource = (k: string): k is SourceKey => SOURCES.some((s) => s.key === k);

export type Check = { month: string; source: SourceKey; employee_id: string | null; other_id: string | null; result: Outcome; checked_on: string; checked_by: string | null };
export type Other = { id: string; full_name: string; kind: 'board' | 'vendor'; active: boolean };
export type Checked = { id: string; name: string; what: string; other: boolean; start_date: string | null };

export const monthOf = (ymd: string) => `${ymd.slice(0, 7)}-01`;
export const monthLabel = (m: string) => new Date(`${m}T12:00:00Z`).toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' });
export function lastMonths(today: string, n: number): string[] {
  const list = [monthOf(today)];
  while (list.length < n) list.push(monthOf(addDays(list.at(-1)!, -1)));
  return list;
}

/** Everyone the check covers this month. */
export function toCheck(staff: Employee[], others: Other[], today: string): Checked[] {
  return [
    ...staff.filter((p) => onStaff(p, today)).map((p) => ({ id: p.id, name: p.full_name, what: p.job_title, other: false, start_date: p.start_date })),
    ...others.filter((o) => o.active).map((o) => ({ id: o.id, name: o.full_name, what: o.kind === 'board' ? 'Board member' : 'Vendor', other: true, start_date: null })),
  ];
}
export const checksFor = (id: string, checks: Check[], month: string) => checks.filter((c) => c.month === month && (c.employee_id ?? c.other_id) === id);
export const checkedAll = (id: string, checks: Check[], month: string) => new Set(checksFor(id, checks, month).map((c) => c.source)).size === SOURCES.length;

/**
 * Who the bell counts: anyone never fully checked who has started or starts
 * within a week, and from the 20th anyone not finished this month.
 */
export function exclusionLeft(people: Checked[], checks: Check[], today: string): Checked[] {
  const month = monthOf(today);
  const late = Number(today.slice(8)) >= 20;
  return people.filter((p) => {
    if (checkedAll(p.id, checks, month)) return false;
    const before = checks.some((c) => (c.employee_id ?? c.other_id) === p.id && c.month < month);
    return late || (!before && !p.other && p.start_date !== null && p.start_date <= addDays(today, 7));
  });
}
