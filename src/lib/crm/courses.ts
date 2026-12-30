import { addDays, dayLabel, type Employee } from './cds';
import { onStaff } from './licenses';

/**
 * The state's required courses and when each is due, from Appendix E (November
 * 2026) of the Division of Developmental Disabilities' policy manuals. Pure
 * rules, no database. The daily check runs the same rules in SQL (course_due in
 * the state_courses migration); change both.
 *
 * CPR and First Aid are on Licenses, because they run out.
 */

/** `days` counts from the start date. -1 is the day before it. null has no date of its own. */
export const COURSES = [
  { key: 'danielles_law',         label: 'Danielle’s Law',                                      days: -1,   yearly: false },
  { key: 'komninos',              label: 'Stephen Komninos’ Law',                               days: -1,   yearly: false },
  { key: 'incident_reporting',    label: 'Incident Reporting',                                  days: -1,   yearly: false },
  { key: 'orientation',           label: 'MMD orientation',                                     days: -1,   yearly: false },
  { key: 'failure_to_report',     label: 'Failure to Report',                                   days: 60,   yearly: false },
  { key: 'pane',                  label: 'Prevention of Abuse, Neglect and Exploitation',       days: 60,   yearly: false },
  { key: 'life_threatening',      label: 'Preventing Life Threatening Health Conditions',       days: 60,   yearly: false },
  { key: 'basic_safety',          label: 'Basic Safety',                                        days: 60,   yearly: false },
  { key: 'specialized',           label: 'Training about the people they support',              days: 60,   yearly: false },
  { key: 'fire',                  label: 'Fire Evacuation and Emergency Procedures',            days: 60,   yearly: true },
  { key: 'documentation',         label: 'Service Documentation and Medicaid Fraud',            days: 60,   yearly: false },
  { key: 'universal_precautions', label: 'Universal Precautions',                               days: 90,   yearly: true },
  { key: 'professionalism',       label: 'DSP Professionalism',                                 days: 90,   yearly: false },
  { key: 'intro_dd',              label: 'Introduction to Developmental Disabilities',          days: 90,   yearly: false },
  { key: 'person_centered',       label: 'Person Centered Planning',                            days: 90,   yearly: false },
  { key: 'hipaa',                 label: 'HIPAA',                                               days: 90,   yearly: false },
  { key: 'families',              label: 'Collaborating with Families',                         days: 90,   yearly: false },
  { key: 'rights',                label: 'Individual Rights and Choice',                        days: 90,   yearly: false },
  { key: 'hcbs',                  label: 'Home and Community Based Settings Rule',              days: 90,   yearly: false },
  { key: 'health_wellness',       label: 'Supporting Health and Wellness',                      days: 120,  yearly: false },
  { key: 'cultural',              label: 'Cultural Competence',                                 days: 120,  yearly: false },
  { key: 'behavior',              label: 'Understanding Behavior and Effective Supports',       days: 120,  yearly: false },
  { key: 'dual_diagnosis',        label: 'Overview of Dual Diagnosis',                          days: 120,  yearly: false },
  { key: 'trauma',                label: 'Trauma Informed Supports',                            days: 180,  yearly: false },
  { key: 'communicate',           label: 'Everyone Can Communicate',                            days: 180,  yearly: false },
  { key: 'medication',            label: 'Administering Medications, all six modules',          days: null, yearly: false },
  { key: 'med_practicum',         label: 'Medication practicum',                                days: null, yearly: true },
  { key: 'behavior_plans',        label: 'Introduction to Positive Behavior Supports',          days: null, yearly: false },
  { key: 'crisis',                label: 'Crisis Prevention and Intervention',                  days: null, yearly: false },
] as const;
export type CourseKey = (typeof COURSES)[number]['key'];
export const courseLabel = (key: string) => COURSES.find((c) => c.key === key)?.label ?? key;

export const COURSE_GROUPS: { days: number | null; title: string; note: string }[] = [
  { days: -1,   title: 'Before their first day with anyone', note: 'Finished by the day before they start' },
  { days: 60,   title: 'Before working alone', note: 'Within 60 days of starting at the latest' },
  { days: 90,   title: 'Within 90 days', note: 'Of the day they start' },
  { days: 120,  title: 'Within 120 days', note: 'Of the day they start' },
  { days: 180,  title: 'Within 180 days', note: 'Of the day they start' },
  { days: null, title: 'Only if their work needs it', note: 'Before giving medication, using a behavior plan or supporting someone with higher needs. No reminders until one is recorded' },
];

/**
 * People who started before this day have no course dates in the CRM yet, so an
 * empty course says "Not recorded" for them and nobody is chased for it.
 */
export const TRACKED_FROM = '2026-07-01';
/** Failure to Report is new. Everyone hired before 2027 has until this day. */
const FAILURE_DEADLINE = '2026-12-31';

export type CoursePerson = Pick<Employee, 'id' | 'employment' | 'start_date' | 'ended_on' | 'job_title'> & { state_courses?: boolean | null };
export type CourseRow = { course: string | null; completed_on: string | null };
export type CourseState = 'done' | 'late' | 'soon' | 'later' | 'not_recorded' | 'no_start' | 'optional';

export const COURSE_TONE: Record<CourseState, string> = {
  done:         'bg-emerald-100 text-emerald-800 ring-emerald-200',
  late:         'bg-red-100 text-red-800 ring-red-200',
  soon:         'bg-amber-100 text-amber-900 ring-amber-200',
  later:        'bg-slate-100 text-slate-700 ring-slate-200',
  not_recorded: 'bg-slate-100 text-slate-700 ring-slate-200',
  no_start:     'bg-slate-100 text-slate-700 ring-slate-200',
  optional:     'bg-slate-100 text-slate-500 ring-slate-200',
};

/** Direct support staff take them unless someone says otherwise. Anyone else takes them only when marked. */
export const isDirectSupport = (title: string | null) => /direct support|\bdsp\b/i.test(title ?? '');
export const takesCourses = (p: CoursePerson) => p.state_courses ?? isDirectSupport(p.job_title);

/** One year on. February 29 becomes February 28, as it does in PostgreSQL. */
export function nextYear(ymd: string): string {
  const year = Number(ymd.slice(0, 4)) + 1;
  return ymd.slice(5) === '02-29' ? `${year}-02-28` : `${year}${ymd.slice(4)}`;
}

export type CourseView = { key: CourseKey; state: CourseState; due_on: string | null; completed_on: string | null };

export function courseView(p: CoursePerson, key: CourseKey, rows: CourseRow[], today: string): CourseView {
  const c = COURSES.find((x) => x.key === key)!;
  const completed_on = rows.filter((r) => r.course === key && r.completed_on).map((r) => r.completed_on!).sort().at(-1) ?? null;
  const at = (due_on: string): CourseView => ({
    key, due_on, completed_on,
    state: due_on < today ? 'late' : due_on <= addDays(today, 14) ? 'soon' : completed_on ? 'done' : 'later',
  });
  const plain = (state: CourseState): CourseView => ({ key, state, due_on: null, completed_on });

  if (completed_on) return c.yearly ? at(nextYear(completed_on)) : plain('done');
  if (c.days === null) return plain('optional');
  if (key === 'failure_to_report' && (p.start_date ? p.start_date < '2027-01-01' : p.employment === 'active')) return at(FAILURE_DEADLINE);
  if (!p.start_date) return plain(p.employment === 'active' ? 'not_recorded' : 'no_start');
  if (p.start_date < TRACKED_FROM) return plain('not_recorded');
  return at(addDays(p.start_date, c.days));
}

export function courseSays(v: CourseView): string {
  const again = v.completed_on ? 'Again by' : 'Due';
  switch (v.state) {
    case 'done':         return v.due_on ? `Done, again by ${dayLabel(v.due_on)}` : 'Done';
    case 'late':         return `Late, was due ${dayLabel(v.due_on)}`;
    case 'soon':
    case 'later':        return `${again} ${dayLabel(v.due_on)}`;
    case 'not_recorded': return 'Not recorded';
    case 'no_start':     return 'Needs a start date';
    case 'optional':     return 'If needed';
  }
}

/** Everything late or due within 14 days for one person, earliest first. */
export function courseDue(p: CoursePerson, rows: CourseRow[], today: string): CourseView[] {
  if (!onStaff(p, today) || !takesCourses(p)) return [];
  return COURSES.map((c) => courseView(p, c.key, rows, today))
    .filter((v) => v.state === 'late' || v.state === 'soon')
    .sort((a, b) => a.due_on!.localeCompare(b.due_on!));
}

/** Finished out of the ones with a deadline, for a progress line. */
export function courseProgress(p: CoursePerson, rows: CourseRow[], today: string) {
  const needed = COURSES.filter((c) => c.days !== null).map((c) => courseView(p, c.key, rows, today));
  return { done: needed.filter((v) => v.completed_on).length, of: needed.length, notRecorded: needed.filter((v) => v.state === 'not_recorded').length };
}

// The names MMD already uses on the training list, so a record typed there counts here too.
// The state_courses migration uses the same patterns.
const NAMES: [CourseKey, RegExp][] = [
  ['failure_to_report',     /failure to report/i],
  ['pane',                  /abuse.*neglect/i],
  ['danielles_law',         /danielle/i],
  ['komninos',              /komninos/i],
  ['incident_reporting',    /incident reporting/i],
  ['universal_precautions', /universal precautions/i],
  ['hipaa',                 /hipaa/i],
];
export function courseFromName(name: string): CourseKey | null {
  const clean = name.trim().replaceAll("'", '’').toLowerCase();
  return COURSES.find((c) => c.label.toLowerCase() === clean)?.key ?? NAMES.find(([, re]) => re.test(name))?.[0] ?? null;
}
