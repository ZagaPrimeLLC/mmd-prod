/**
 * College of Direct Support (CDS) secondary access: who needs it and what is
 * due. Pure rules, no database. The daily check runs the same rules in SQL
 * (cds_status and cds_due in the staff_and_cds_access migration); change both.
 */

export const EMPLOYMENT = ['applicant', 'offer', 'onboarding', 'active', 'inactive'] as const;
export const EMPLOYMENT_LABELS: Record<string, string> = {
  applicant: 'Applicant', offer: 'Offer made', onboarding: 'Onboarding', active: 'Active', inactive: 'Left MMD',
};

export const STEPS = [
  { key: 'approved',    label: 'Approved' },
  { key: 'checks',      label: 'Background checks' },
  { key: 'cds',         label: 'CDS access' },
  { key: 'courses',     label: 'CDS courses' },
  { key: 'cpr',         label: 'CPR and First Aid' },
  { key: 'orientation', label: 'Orientation' },
  { key: 'ready',       label: 'Ready to work' },
] as const;
export const stepLabel = (key: string | null) => STEPS.find((s) => s.key === key)?.label ?? 'Not set';

export type PriorLogin = 'yes' | 'no' | 'not_sure';
export const PRIOR_LOGIN_LABELS: Record<PriorLogin, string> = { yes: 'Yes', no: 'No', not_sure: 'Not sure' };

export type CdsAccess = {
  employee_id: string;
  prior_login: PriorLogin | null;
  other_agency: string | null;
  requested_on: string | null;
  granted_on: string | null;
  removal_requested_on: string | null;
};

export type Employee = {
  id: string;
  full_name: string;
  email: string | null;
  phone: string | null;
  job_title: string;
  employment: string;
  start_date: string | null;
  approved_on: string | null;
  ended_on: string | null;
  step: string | null;
  step_owner_id: string | null;
  is_example: boolean;
  created_at: string;
};

export type CdsStatus = 'not_checked' | 'not_needed' | 'needed' | 'requested' | 'granted' | 'removal_due' | 'removed';

export const CDS_STATUSES: { key: CdsStatus; label: string; hint: string; tone: string }[] = [
  { key: 'not_checked', label: 'Not checked',       hint: 'nobody has asked about a CDS login', tone: 'bg-amber-100 text-amber-900 ring-amber-200' },
  { key: 'needed',      label: 'Needed',            hint: 'has a login, request not sent',      tone: 'bg-red-100 text-red-800 ring-red-200' },
  { key: 'requested',   label: 'Requested',         hint: 'waiting on CDS',                     tone: 'bg-sky-100 text-sky-800 ring-sky-200' },
  { key: 'granted',     label: 'Granted',           hint: 'MMD can see their transcript',       tone: 'bg-emerald-100 text-emerald-800 ring-emerald-200' },
  { key: 'not_needed',  label: 'Not needed',        hint: 'no login from another agency',       tone: 'bg-slate-100 text-slate-700 ring-slate-200' },
  { key: 'removal_due', label: 'Removal due',       hint: 'left MMD, access still open',        tone: 'bg-red-100 text-red-800 ring-red-200' },
  { key: 'removed',     label: 'Removal requested', hint: 'CDS asked to close access',          tone: 'bg-slate-100 text-slate-500 ring-slate-200' },
];
export const cdsMeta = (key: CdsStatus) => CDS_STATUSES.find((s) => s.key === key) ?? CDS_STATUSES[0];

// ── Dates. Plain YYYY-MM-DD strings, so no time zone can move a day. ───────

const DAY = 864e5;
const toMs = (ymd: string) => Date.parse(`${ymd}T00:00:00Z`);
const toYmd = (ms: number) => new Date(ms).toISOString().slice(0, 10);

export function isYmd(v: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(toMs(v)) && toYmd(toMs(v)) === v;
}
export const addDays = (ymd: string, n: number) => toYmd(toMs(ymd) + n * DAY);

export function addBusinessDays(ymd: string, n: number): string {
  let ms = toMs(ymd);
  while (n > 0) {
    ms += DAY;
    const day = new Date(ms).getUTCDay();
    if (day !== 0 && day !== 6) n--;
  }
  return toYmd(ms);
}

/** The office's calendar day, wherever the server happens to be. */
export function officeDay(at: Date | string = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' })
    .format(new Date(at));
}

export function dayLabel(ymd: string | null | undefined): string {
  if (!ymd) return '';
  return new Date(toMs(ymd.slice(0, 10))).toLocaleDateString('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric', year: 'numeric' });
}

/** CDS processes requests Monday, Wednesday and Friday, sent before noon. */
export function nextSendDay(now: Date = new Date()): { day: string; today: boolean } {
  const today = officeDay(now);
  const hour = Number(new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', hour: 'numeric', hourCycle: 'h23' }).format(now));
  for (let i = hour < 12 ? 0 : 1; ; i++) {
    const day = addDays(today, i);
    if ([1, 3, 5].includes(new Date(toMs(day)).getUTCDay())) return { day, today: i === 0 };
  }
}

// ── Rules ──────────────────────────────────────────────────────────────────

type Person = Pick<Employee, 'employment' | 'start_date' | 'approved_on' | 'ended_on' | 'created_at'>;

export function cdsStatus(e: Pick<Person, 'ended_on'>, a: CdsAccess | null | undefined, today: string): CdsStatus {
  if (a?.removal_requested_on) return 'removed';
  if (e.ended_on && e.ended_on <= today && (a?.requested_on || a?.granted_on)) return 'removal_due';
  if (a?.granted_on) return 'granted';
  if (a?.requested_on) return 'requested';
  if (a?.prior_login === 'yes') return 'needed';
  if (a?.prior_login === 'no') return 'not_needed';
  return 'not_checked';
}

export type CdsAlertKind = 'check' | 'send' | 'chase' | 'remove';
export type CdsAlert = { kind: CdsAlertKind; dueOn: string; late: boolean };

export const ALERT_TEXT: Record<CdsAlertKind, string> = {
  check: 'Ask if they have a CDS login from another agency',
  send: 'Send the secondary access request',
  chase: 'No answer after 3 business days. Check CDS, then follow up',
  remove: 'Ask CDS to remove access, within 10 days of their last day',
};

/**
 * What is due for one person today, or null. The clock starts at approval
 * because three state courses are due before a new hire works with anyone.
 * One week after approval, anything still open is late.
 */
export function cdsAlert(e: Person, a: CdsAccess | null | undefined, today: string): CdsAlert | null {
  const status = cdsStatus(e, a, today);
  if (status === 'removal_due') {
    return { kind: 'remove', dueOn: e.ended_on!, late: today >= addDays(e.ended_on!, 7) };
  }
  if (e.employment !== 'onboarding' && e.employment !== 'active') return null;
  if (e.ended_on && e.ended_on <= today) return null;

  const base = e.approved_on ?? e.start_date ?? officeDay(e.created_at);
  const late = today >= addDays(base, 7);
  const due = (kind: CdsAlertKind, dueOn: string) => (today >= dueOn ? { kind, dueOn, late } : null);

  if (status === 'not_checked') return due('check', base);
  if (status === 'needed') return due('send', base);
  if (status === 'requested') return due('chase', addBusinessDays(a!.requested_on!, 3));
  return null;
}

/** What the daily check found, in the same words wherever it is shown. */
export function checkSummary(due: number, late: number, card: boolean): string {
  if (due === 0) return 'Checked. Nothing is due today.';
  return `Checked. ${due} due, ${late} late.${card ? ' The card on the Operations board is up to date.' : ''}`;
}

/** New hires: approved, started or added in the last 180 days, and still here. */
export function isNewHire(e: Person, today: string): boolean {
  if (e.employment === 'inactive') return false;
  const since = e.approved_on ?? e.start_date ?? officeDay(e.created_at);
  return e.employment === 'onboarding' || since >= addDays(today, -180);
}

/**
 * The email to CDS, ready to copy. The UserID (CDS also calls it the Learner ID)
 * and the verification code both hold the last four Social Security digits, so
 * they stay blank on purpose: filled in from the employee file, in the email,
 * and never stored here.
 */
export function cdsEmail(kind: 'request' | 'removal', names: string[]): string {
  const removal = kind === 'removal';
  const lines = removal
    ? names.map((n, i) => `${i + 1}. ${n}, last four of SSN [0000], CDS Learner ID [ID]`)
    : names.map((n) => `Full name: ${n}\nUserID: \nVerification Code: `).join('\n\n').split('\n');
  return [
    `Subject: ${removal ? 'Request for Secondary Access Removal' : 'Request for Secondary Access'}`,
    '',
    'Hello,',
    '',
    removal
      ? 'Please remove MMD Community Care’s secondary access to the staff listed here. They no longer work for MMD.'
      : 'Please give MMD Community Care secondary access to the staff listed here. Each already has a CDS account through another agency.',
    '',
    ...lines,
    '',
    'Thank you,',
    '',
    '[Your name], CDS Administrator',
    'MMD Community Care',
  ].join('\n');
}
