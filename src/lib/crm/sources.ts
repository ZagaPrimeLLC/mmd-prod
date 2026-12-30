import { STAGES } from '@/lib/pipeline';
import { sourceLabel, type Attribution } from '@/lib/attribution';

/**
 * Where requests and hires come from. Totals only: nothing here names a person.
 * For a request the count stops at "handed to intake". What happens after that
 * is care, and care is not kept in this CRM.
 */

export const PERIODS = [30, 90, 365] as const;
export const REQUEST_LABEL: Record<string, string> = {
  new: 'new', contacted: 'contacted', qualified: 'qualified', converted: 'handed to intake', closed: 'closed',
};

export type Request = { status: string; closed_from: string | null; answered_at: string | null; service_interested: string | null; attribution: Attribution | null };
export type Application = {
  id: string; stage: string; closed_from: string | null;
  screening_answers: { attribution?: Attribution | null } | null;
  applicants: { source: string | null } | null; job_posts: { title: string; location: string | null } | null;
};
export type Line = { name: string; counts: number[] };

const has = (s: string, ...words: string[]) => words.some((w) => s.includes(w));

/** One plain name for a visit's source, so "m.facebook.com" and "fb / paid" count together. */
export function channel(a: Attribution | null | undefined): string {
  const raw = sourceLabel(a)?.toLowerCase();
  if (!raw) return 'Not recorded';
  const paid = Boolean(a?.gclid) || has(raw, 'cpc', 'ppc', 'paid', ' ads');
  if (has(raw, 'google')) return paid ? 'Google ads' : 'Google';
  if (has(raw, 'facebook', 'instagram') || /^(fb|ig)\b/.test(raw)) return 'Facebook and Instagram';
  if (has(raw, 'indeed')) return 'Indeed';
  if (has(raw, 'careerplug')) return 'CareerPlug';
  if (has(raw, 'bing', 'yahoo', 'duckduckgo')) return 'Other search engines';
  if (raw === 'direct') return 'Came straight to the site';
  return raw.slice(0, 40);
}

const RANK: string[] = STAGES.filter((s) => s.key !== 'archived').map((s) => s.key);
const REQUEST_RANK = ['new', 'contacted', 'qualified', 'converted'];

/** The furthest someone got. A closed record remembers where it was closed from. */
const rank = (order: string[], now: string, from: string | null) => Math.max(0, order.indexOf(order.includes(now) ? now : from ?? ''));

function tally<T>(rows: T[], name: (r: T) => string, steps: ((r: T) => boolean)[]): Line[] {
  const lines = new Map<string, number[]>();
  for (const r of rows) {
    const counts = lines.get(name(r)) ?? steps.map(() => 0);
    steps.forEach((did, i) => { if (did(r)) counts[i] += 1; });
    lines.set(name(r), counts);
  }
  return [...lines].map(([n, counts]) => ({ name: n, counts })).sort((a, b) => b.counts[0] - a.counts[0] || a.name.localeCompare(b.name));
}

export const REQUEST_STEPS = ['Asked', 'Answered', 'Qualified', 'Handed to intake'];
export function requestSources(rows: Request[]): Line[] {
  const got = (r: Request) => rank(REQUEST_RANK, r.status, r.closed_from);
  return tally(rows.filter((r) => r.service_interested !== 'dsp-application'), (r) => channel(r.attribution),
    [() => true, (r) => got(r) > 0 || r.answered_at !== null, (r) => got(r) > 1, (r) => got(r) > 2]);
}

export const HIRE_STEPS = ['Applied', 'Reached', 'Ready', 'Appointment', 'Hired'];
const hireSteps = (hired: Set<string>) => {
  const got = (r: Application) => rank(RANK, r.stage, r.closed_from);
  return [
    () => true,
    (r: Application) => got(r) >= RANK.indexOf('screening'),
    (r: Application) => got(r) >= RANK.indexOf('ready'),
    (r: Application) => got(r) >= RANK.indexOf('appointment_set'),
    (r: Application) => hired.has(r.id),
  ];
};

/** A job board by its name, or for the website, how they found the website. */
export function hireSource(r: Application): string {
  const from = r.applicants?.source?.trim() || 'Not recorded';
  if (from.toLowerCase() !== 'website') return from.slice(0, 40);
  const found = channel(r.screening_answers?.attribution);
  return found === 'Not recorded' ? 'Website' : `Website, ${found === 'Came straight to the site' ? 'direct' : `from ${found}`}`;
}
export const hireSources = (rows: Application[], hired: Set<string>) => tally(rows, hireSource, hireSteps(hired));
export const hireJobs = (rows: Application[], hired: Set<string>) =>
  tally(rows, (r) => (r.job_posts ? [r.job_posts.title, r.job_posts.location].filter(Boolean).join(', ') : 'No job named'), hireSteps(hired));

export const total = (lines: Line[], step: number) => lines.reduce((n, l) => n + l.counts[step], 0);
