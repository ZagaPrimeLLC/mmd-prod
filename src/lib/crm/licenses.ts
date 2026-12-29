import { addDays, type Employee } from './cds';

/**
 * Licenses and other papers that run out. Pure rules, no database. The daily
 * check runs the same rules in SQL (license_due in the staff_licenses
 * migration); change both. Dates only, never a license or policy number.
 */

export const LICENSE_KINDS = [
  { key: 'cpr',             label: 'CPR and First Aid',    short: 'CPR',          driving: false },
  { key: 'drivers_license', label: 'Driver’s license',     short: 'License',      driving: true },
  { key: 'auto_insurance',  label: 'Auto insurance',       short: 'Insurance',    driving: true },
  { key: 'registration',    label: 'Vehicle registration', short: 'Registration', driving: true },
  { key: 'professional',    label: 'Professional license', short: 'Professional', driving: false },
] as const;
export type LicenseKind = (typeof LICENSE_KINDS)[number]['key'];
export const licenseLabel = (key: string) => LICENSE_KINDS.find((k) => k.key === key)?.label ?? key;

export type License = { employee_id: string; kind: LicenseKind; expires_on: string; checked_on: string | null };
export type LicenseState = 'missing' | 'expired' | 'week' | 'month' | 'soon' | 'good' | 'not_needed';

export const LICENSE_TONE: Record<LicenseState, string> = {
  missing:    'bg-red-100 text-red-800 ring-red-200',
  expired:    'bg-red-100 text-red-800 ring-red-200',
  week:       'bg-amber-100 text-amber-900 ring-amber-200',
  month:      'bg-amber-100 text-amber-900 ring-amber-200',
  soon:       'bg-sky-100 text-sky-800 ring-sky-200',
  good:       'bg-emerald-100 text-emerald-800 ring-emerald-200',
  not_needed: 'bg-slate-100 text-slate-500 ring-slate-200',
};

export type LicensePerson = Pick<Employee, 'id' | 'employment' | 'start_date' | 'ended_on'> & { drives?: boolean | null };

export const onStaff = (p: LicensePerson, today: string) =>
  (p.employment === 'onboarding' || p.employment === 'active') && !(p.ended_on && p.ended_on <= today);

export function licenseState(p: LicensePerson, kind: LicenseKind, row: License | undefined, today: string): LicenseState {
  const driving = LICENSE_KINDS.find((k) => k.key === kind)!.driving;
  if (driving && !p.drives) return 'not_needed';
  if (!row) {
    if (driving) return 'missing';
    // Due before anyone works alone, so a new hire who has not started is not chased here.
    if (kind === 'cpr') return p.employment === 'active' || (p.start_date && p.start_date <= today) ? 'missing' : 'not_needed';
    return 'not_needed';
  }
  if (row.expires_on < today) return 'expired';
  if (row.expires_on <= addDays(today, 7)) return 'week';
  if (row.expires_on <= addDays(today, 30)) return 'month';
  if (row.expires_on <= addDays(today, 60)) return 'soon';
  return 'good';
}

export type LicenseDue = { kind: LicenseKind; state: LicenseState; expires_on: string | null };
const ORDER: LicenseState[] = ['expired', 'missing', 'week', 'month', 'soon'];

/** What needs attention for one person, most urgent first. */
export function licenseDue(p: LicensePerson, rows: License[], today: string): LicenseDue[] {
  if (!onStaff(p, today)) return [];
  return LICENSE_KINDS
    .map(({ key }) => {
      const row = rows.find((r) => r.kind === key);
      return { kind: key, state: licenseState(p, key, row, today), expires_on: row?.expires_on ?? null };
    })
    .filter((d) => ORDER.includes(d.state))
    .sort((a, b) => ORDER.indexOf(a.state) - ORDER.indexOf(b.state) || (a.expires_on ?? '').localeCompare(b.expires_on ?? ''));
}
export const urgency = (s: LicenseState) => ORDER.indexOf(s);
