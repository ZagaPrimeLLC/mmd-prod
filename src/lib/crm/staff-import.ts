import { isYmd, type PriorLogin } from './cds';

/** The staff list columns, and the headings we recognise for each. */
export const STAFF_COLUMNS = [
  { key: 'full_name',    label: 'Full name',                    required: true,  example: 'Example Person',               guess: /^(full|staff|employee)?[ _]*name$/i },
  { key: 'job_title',    label: 'Job title',                    required: false, example: 'Direct Support Professional',  guess: /title|position|^role$/i },
  { key: 'email',        label: 'Email',                        required: false, example: 'person@example.com',           guess: /e-?mail/i },
  { key: 'phone',        label: 'Mobile',                       required: false, example: '732 555 0100',                 guess: /phone|mobile|cell/i },
  { key: 'employment',   label: 'Status',                       required: false, example: 'Active',                       guess: /^(employment[ _]*)?status$/i },
  { key: 'approved_on',  label: 'Approval date',                required: false, example: '12/01/2026',                   guess: /approv/i },
  { key: 'start_date',   label: 'Start date',                   required: false, example: '12/07/2026',                   guess: /start|hire[ _]*date|date[ _]*of[ _]*hire/i },
  { key: 'ended_on',     label: 'Last day',                     required: false, example: '',                             guess: /last[ _]*day|end[ _]*date|terminat/i },
  { key: 'prior_login',  label: 'CDS login from another agency', required: false, example: 'Yes',                         guess: /cds[ _]*login|prior[ _]*login/i },
  { key: 'other_agency', label: 'Other agency',                 required: false, example: 'Example Agency',               guess: /other[ _]*agency/i },
  { key: 'requested_on', label: 'Secondary access requested',   required: false, example: '',                             guess: /request/i },
  { key: 'granted_on',   label: 'Secondary access granted',     required: false, example: '',                             guess: /grant/i },
] as const;

export type StaffColumn = (typeof STAFF_COLUMNS)[number]['key'];
export type StaffRow = Partial<Record<StaffColumn, string>>;

/** Columns that must never leave the person's own computer. */
const PRIVATE_HEADING =
  /ssn|social|last[ _]*(4|four)|learner|user[ _]*(id|name)|verification|birth|\bdob\b|\bage\b|gender|diagnos|medic|health|allerg|disab|patient|client|participant|address|bank|account|routing|pass(word|port)|immigra|citizen|visa|licen[cs]e[ _]*(no|num|#)/i;

export type ColumnPlan = { heading: string; as: StaffColumn | null; private: boolean };

export function planColumns(headings: string[]): ColumnPlan[] {
  const used = new Set<string>();
  return headings.map((h) => {
    const heading = h.trim();
    if (PRIVATE_HEADING.test(heading)) return { heading, as: null, private: true };
    const col = STAFF_COLUMNS.find((c) => c.label.toLowerCase() === heading.toLowerCase() && !used.has(c.key))
      ?? STAFF_COLUMNS.find((c) => c.guess.test(heading) && !used.has(c.key));
    if (!col) return { heading, as: null, private: false };
    used.add(col.key);
    return { heading, as: col.key, private: false };
  });
}

/** 2026-12-01, 12/1/2026 and 12/1/26. Anything else is refused, not guessed. */
export function readDate(v: string): string | null {
  const s = v.trim();
  if (isYmd(s)) return s;
  const m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4}|\d{2})$/);
  if (!m) return null;
  const ymd = `${m[3].length === 2 ? `20${m[3]}` : m[3]}-${m[1].padStart(2, '0')}-${m[2].padStart(2, '0')}`;
  return isYmd(ymd) ? ymd : null;
}

const EMPLOYMENT_WORDS: Record<string, string> = {
  active: 'active', current: 'active', onboarding: 'onboarding', new: 'onboarding', 'new hire': 'onboarding',
  inactive: 'inactive', left: 'inactive', 'left mmd': 'inactive', terminated: 'inactive',
};
const LOGIN_WORDS: Record<string, PriorLogin> = { yes: 'yes', y: 'yes', no: 'no', n: 'no', 'not sure': 'not_sure', unsure: 'not_sure', unknown: 'not_sure' };

/** A Social Security number, or the last four that a learner ID ends in. */
export function looksPrivate(v: string): boolean {
  return /\d{3}-\d{2}-\d{4}|\d{9}|[a-z]\d{4}\b/i.test(v);
}

export type CleanRow = {
  full_name: string; job_title: string | null; email: string | null; phone: string | null; employment: string | null;
  approved_on: string | null; start_date: string | null; ended_on: string | null;
  prior_login: PriorLogin | null; other_agency: string | null; requested_on: string | null; granted_on: string | null;
};

/** One row, checked. Used in the browser for the preview and again on the server. */
export function cleanRow(r: StaffRow, today: string): { ok: true; row: CleanRow } | { ok: false; error: string } {
  const text = (k: StaffColumn, max: number) => (typeof r[k] === 'string' ? r[k]!.trim().slice(0, max) : '') || null;
  const fail = (error: string) => ({ ok: false as const, error });

  const full_name = text('full_name', 120);
  if (!full_name) return fail('No name.');
  for (const k of ['full_name', 'job_title', 'other_agency'] as const) {
    if (looksPrivate(r[k] ?? '')) return fail('Looks like it holds a Social Security number or a CDS learner ID. Take it out of the file.');
  }
  const email = text('email', 200)?.toLowerCase() ?? null;
  if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return fail('The email address is not complete.');
  const phone = text('phone', 40);
  if (phone && phone.replace(/\D/g, '').length < 10) return fail('The mobile number needs 10 digits.');

  const dates: Record<string, string | null> = {};
  for (const k of ['approved_on', 'start_date', 'ended_on', 'requested_on', 'granted_on'] as const) {
    const raw = text(k, 40);
    const value = raw ? readDate(raw) : null;
    if (raw && !value) return fail(`"${raw}" is not a date we can read. Use 12/01/2026.`);
    if (value && (k === 'requested_on' || k === 'granted_on') && value > today) return fail('A CDS date is in the future.');
    dates[k] = value;
  }
  if (dates.requested_on && dates.granted_on && dates.granted_on < dates.requested_on) return fail('Access was granted before it was requested.');
  if (dates.start_date && dates.ended_on && dates.ended_on < dates.start_date) return fail('The last day is before the start date.');

  const statusRaw = text('employment', 40);
  let employment = statusRaw ? EMPLOYMENT_WORDS[statusRaw.toLowerCase()] ?? null : null;
  if (statusRaw && !employment) return fail(`Status "${statusRaw}" is not one of Active, Onboarding or Left.`);
  if (dates.ended_on && dates.ended_on <= today) employment = 'inactive';
  if (employment === 'inactive' && !dates.ended_on) return fail('Someone who left needs their last day.');

  const loginRaw = text('prior_login', 40);
  let prior_login = loginRaw ? LOGIN_WORDS[loginRaw.toLowerCase()] ?? null : null;
  if (loginRaw && !prior_login) return fail(`"${loginRaw}" is not Yes, No or Not sure.`);
  if (dates.requested_on || dates.granted_on) prior_login = 'yes';

  return {
    ok: true,
    row: {
      full_name, email, phone, employment, prior_login,
      job_title: text('job_title', 120), other_agency: text('other_agency', 120),
      approved_on: dates.approved_on, start_date: dates.start_date, ended_on: dates.ended_on,
      requested_on: dates.requested_on, granted_on: dates.granted_on,
    },
  };
}

export type Known = { id: string; full_name: string; email: string | null; phone: string | null };
const digits = (v: string | null) => (v ?? '').replace(/\D/g, '').slice(-10);

/** Email first, then mobile. A name alone only counts when nothing contradicts it. */
export function findMatch(row: Pick<CleanRow, 'full_name' | 'email' | 'phone'>, known: Known[]): Known | null {
  if (row.email) {
    const m = known.find((k) => k.email?.toLowerCase() === row.email);
    if (m) return m;
  }
  if (row.phone) {
    const m = known.find((k) => digits(k.phone) === digits(row.phone));
    if (m) return m;
  }
  return known.find((k) =>
    k.full_name.trim().toLowerCase() === row.full_name.toLowerCase()
    && !(k.email && row.email) && !(digits(k.phone) && digits(row.phone))
  ) ?? null;
}
