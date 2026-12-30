import { COURSES, COURSE_GROUPS, courseLabel, type CourseKey } from './courses';

/**
 * MMD's own list of trainings, on top of the state's courses. Each one sits in
 * a category, and a training record points at it, so moving a training to
 * another category moves every record with it. The state's courses keep their
 * own groups, because their deadlines come from the state.
 */
export type TrainingType = { id: string; name: string; category: string; renews_months: number | null; archived_at: string | null };
export type TrainingRow = {
  id: string; employee_id: string; name: string; provider: string | null; status: string;
  completed_on: string | null; expires_on: string | null; course: string | null; type_id: string | null;
};

export const OTHER = 'Everything else';
export const CATEGORIES = ['Orientation and MMD policies', 'Health and safety', 'Medication', 'Behavior and crisis', 'Job skills', OTHER];
export const RENEWS: [number | null, string][] = [[null, 'Does not run out'], [6, 'Every 6 months'], [12, 'Every year'], [24, 'Every 2 years'], [36, 'Every 3 years']];
export const renewsText = (m: number | null) => RENEWS.find(([k]) => k === m)?.[1] ?? `Every ${m} months`;

export const same = (a: string, b: string) => a.trim().replaceAll("'", '’').toLowerCase() === b.trim().replaceAll("'", '’').toLowerCase();

/** The usual categories, then any MMD added, with everything else last. */
export function categoriesOf(types: Pick<TrainingType, 'category'>[]): string[] {
  const added = [...new Set(types.map((t) => t.category))].filter((c) => !CATEGORIES.includes(c)).sort((a, b) => a.localeCompare(b));
  return [...CATEGORIES.slice(0, -1), ...added, OTHER];
}

export const stateGroup = (course: string) => {
  const c = COURSES.find((x) => x.key === course);
  return `State courses: ${(COURSE_GROUPS.find((g) => g.days === (c ? c.days : null))!.title).replace(/^./, (l) => l.toLowerCase())}`;
};
export const isCourse = (key: string): key is CourseKey => COURSES.some((c) => c.key === key);

/** Which category a record shows under. */
export function groupOf(r: Pick<TrainingRow, 'course' | 'type_id'>, types: TrainingType[]): string {
  if (r.course && isCourse(r.course)) return stateGroup(r.course);
  return types.find((t) => t.id === r.type_id)?.category ?? OTHER;
}

/** Every category in the order they are shown, the state's first. */
export const groupOrder = (types: TrainingType[]) => [...COURSES.map((c) => stateGroup(c.key)).filter((g, i, all) => all.indexOf(g) === i), ...categoriesOf(types)];

export const nameOf = (r: Pick<TrainingRow, 'course' | 'name'>) => (r.course && isCourse(r.course) ? courseLabel(r.course) : r.name);

/** `months` later, or the last day of that month when it is shorter. */
export function addMonths(ymd: string, months: number): string {
  const [y, m, d] = ymd.split('-').map(Number);
  const last = new Date(Date.UTC(y, m - 1 + months + 1, 0));
  last.setUTCDate(Math.min(d, last.getUTCDate()));
  return last.toISOString().slice(0, 10);
}

export type TrainingState = 'expired' | 'soon' | 'complete' | 'in_progress' | 'assigned';
export const STATE_TEXT: Record<TrainingState, string> = { expired: 'Expired', soon: 'Runs out soon', complete: 'Complete', in_progress: 'In progress', assigned: 'Assigned' };
export const STATE_TONE: Record<TrainingState, string> = {
  expired:     'bg-red-100 text-red-800 ring-red-200',
  soon:        'bg-amber-100 text-amber-900 ring-amber-200',
  complete:    'bg-emerald-100 text-emerald-800 ring-emerald-200',
  in_progress: 'bg-sky-100 text-sky-800 ring-sky-200',
  assigned:    'bg-slate-100 text-slate-700 ring-slate-200',
};
/** `soonDay` is the last day that counts as running out soon. */
export function trainingState(r: Pick<TrainingRow, 'status' | 'expires_on'>, today: string, soonDay: string): TrainingState {
  if (r.status === 'expired' || (r.expires_on && r.expires_on < today)) return 'expired';
  if (r.status === 'complete') return r.expires_on && r.expires_on <= soonDay ? 'soon' : 'complete';
  return r.status === 'in_progress' ? 'in_progress' : 'assigned';
}
