import { STEPS, cdsStatus, type CdsAccess, type Employee } from './cds';
import { COURSES, takesCourses, type CourseRow } from './courses';
import { checksFor, monthOf, SOURCES, type Check } from './exclusions';
import { licenseKinds, licenseLabel, licenseState, type License } from './licenses';

/**
 * Moves a new hire along on what is already recorded, so nobody has to update
 * the step by hand. It only goes forward, and never past something it cannot
 * see: approval and background checks are always moved by a person.
 */
export type Hire = Employee & { drives?: boolean | null; state_courses?: boolean | null };
export type Facts = { cds: CdsAccess | null; courses: CourseRow[]; licenses: License[]; checks: Check[] };

const FIRST = COURSES.filter((c) => c.days === -1 && c.key !== 'orientation');
const lower = (s: string) => (/^[A-Z]{2}/.test(s) ? s : s.charAt(0).toLowerCase() + s.slice(1));

/** What the step they are on is still waiting for. Null when it is finished. */
export function waitingOn(p: Hire, step: string, f: Facts, today: string): string | null {
  const taken = new Set(f.courses.filter((c) => c.completed_on).map((c) => c.course));
  switch (step) {
    case 'approved': return 'someone to start the background checks';
    case 'checks':   return 'the background checks, which are not kept here. Move them on when they are back';
    case 'cds': {
      const s = cdsStatus(p, f.cds, today);
      return s === 'granted' || s === 'not_needed' || s === 'removed' ? null
        : s === 'requested' ? 'CDS to grant access' : s === 'needed' ? 'the CDS request to be sent' : 'an answer on whether they have a CDS login from another agency';
    }
    case 'courses': {
      if (!takesCourses(p)) return null;
      const left = FIRST.filter((c) => !taken.has(c.key));
      return left.length ? `the courses due before their first day: ${left.map((c) => c.label).join(', ')}` : null;
    }
    case 'cpr': {
      const row = f.licenses.find((l) => l.kind === 'cpr');
      return !row ? 'a CPR and First Aid date' : row.expires_on < today ? 'a CPR and First Aid certificate that is in date' : null;
    }
    case 'orientation': {
      if (!taken.has('orientation')) return 'the day they finished orientation';
      const papers = licenseKinds(f.licenses).filter((k) => ['missing', 'expired'].includes(licenseState(p, k, f.licenses.find((l) => l.kind === k), today)));
      if (papers.length) return `papers that are missing or out of date: ${papers.map((k) => lower(licenseLabel(k))).join(', ')}`;
      const clear = new Set(checksFor(p.id, f.checks, monthOf(today)).filter((c) => c.result === 'clear').map((c) => c.source));
      return clear.size < SOURCES.length ? 'this month’s exclusion checks, clear on all five lists' : null;
    }
    default: return null;
  }
}

/** The step they should be on now. */
export function stepNow(p: Hire, f: Facts, today: string): string | null {
  let at = STEPS.findIndex((s) => s.key === p.step);
  if (at < 0 || p.employment !== 'onboarding') return p.step;
  while (at < STEPS.length - 1 && waitingOn(p, STEPS[at].key, f, today) === null) at++;
  return STEPS[at].key;
}
