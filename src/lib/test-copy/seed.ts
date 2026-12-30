import { addBusinessDays, addDays, cdsAlert, type CdsAccess, type Employee } from '../crm/cds';
import { COURSES, courseFromName, type CourseKey } from '../crm/courses';
import type { Row } from './store';
import SYSTEMS from './systems.json';

/** TEST COPY ONLY. Made up people, with dates that move so there is always something due. */

export const TEST_USER = 'a0000000-0000-4000-8000-000000000001';
export const TEAM = [
  { user_id: TEST_USER, email: 'kelvin@example.com', role: 'admin', display_name: 'Kelvin (test copy)', job_title: 'Administrator' },
  { user_id: 'a0000000-0000-4000-8000-000000000002', email: 'hr@example.com', role: 'ops', display_name: 'Example HR lead', job_title: 'Human resources' },
];
export const OPERATIONS_BOARD = 'b0000000-0000-4000-8000-000000000001';
export const CDS_CARD = 'c0000000-0000-4000-8000-000000000001';
const WORKFLOW = 'd0000000-0000-4000-8000-000000000001';

const at = (day: string) => `${day}T14:00:00.000Z`;

/** The daily check's card, worked out the same way run_cds_check() does it. */
export function cdsCard(people: Employee[], access: Map<string, CdsAccess>, today: string) {
  const alerts = people.map((p) => cdsAlert(p, access.get(p.id), today)).filter((a) => a !== null);
  const n = (kind: string) => alerts.filter((a) => a.kind === kind).length;
  const late = alerts.filter((a) => a.late).length;
  return {
    due: alerts.length,
    late,
    title: `CDS follow ups due: ${alerts.length} ${alerts.length === 1 ? 'person' : 'people'}`,
    notes: [
      `Ask if they have a CDS login: ${n('check')}`,
      `Send the secondary access request: ${n('send')}`,
      `No answer after 3 business days: ${n('chase')}`,
      `Ask CDS to remove access: ${n('remove')}`,
      `Late: ${late}`,
      'Open People, then CDS access, to see who. Updated by the daily check.',
    ].join('\n'),
  };
}

export function seedRows(today: string): Record<string, Row[]> {
  const ago = (n: number) => addDays(today, -n);
  const id = (n: number) => `e0000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

  const person = (n: number, name: string, over: Partial<Employee>): Employee => ({
    id: id(n), full_name: `${name} Example`, email: `${name.toLowerCase()}@example.com`, phone: `732 555 01${String(n).padStart(2, '0')}`,
    job_title: 'Direct Support Professional', employment: 'onboarding', approved_on: null, start_date: null, ended_on: null,
    step: 'cds', step_owner_id: null, is_example: true, created_at: at(ago(30)), ...over,
  });
  const access = (n: number, over: Partial<CdsAccess>): CdsAccess => ({
    employee_id: id(n), prior_login: 'yes', other_agency: null, requested_on: null, granted_on: null, removal_requested_on: null, ...over,
  });

  const employees = [
    person(1, 'Avery',  { approved_on: ago(9), start_date: addDays(today, 5), step: 'checks' }),
    person(2, 'Blake',  { approved_on: ago(3), start_date: addDays(today, 11), step_owner_id: TEAM[1].user_id }),
    person(3, 'Casey',  { approved_on: ago(12), start_date: ago(1), step_owner_id: TEAM[1].user_id }),
    person(4, 'Devon',  { approved_on: ago(20), start_date: ago(6), step: 'courses' }),
    person(5, 'Emery',  { approved_on: today, start_date: addDays(today, 14), step: 'approved' }),
    person(6, 'Finley', { employment: 'active', approved_on: ago(400), start_date: ago(390), step: 'ready' }),
    person(7, 'Gray',   { employment: 'active', approved_on: ago(300), start_date: ago(290), step: 'ready', job_title: 'Program Manager' }),
    person(8, 'Harper', { employment: 'inactive', approved_on: ago(500), start_date: ago(490), ended_on: ago(4), step: 'ready' }),
  ];
  const cds = [
    access(2, { other_agency: 'Example Agency A' }),
    access(3, { other_agency: 'Example Agency B', requested_on: ago(8) }),
    access(4, { other_agency: 'Example Agency A', requested_on: ago(17), granted_on: ago(14) }),
    access(6, { prior_login: 'no' }),
    access(7, { other_agency: 'Example Agency C', requested_on: ago(295), granted_on: ago(291) }),
    access(8, { other_agency: 'Example Agency B', requested_on: ago(495), granted_on: ago(492) }),
  ];

  // Whether they drive, and their licenses, so every state on the page shows.
  const drives: Record<number, boolean> = { 1: true, 3: false, 6: true, 7: true };
  const license = (who: number, kind: string, days: number, seen: number | null = 40): Row => ({
    employee_id: id(who), kind, expires_on: addDays(today, days), checked_on: seen === null ? null : ago(seen), reminded: null,
  });
  const request = (n: number, name: string, over: Row): Row => ({
    id: `a1000000-0000-4000-8000-${String(n).padStart(12, '0')}`, name: `${name} Example`, email: `${name.toLowerCase()}@example.com`, phone: `732 555 02${String(n).padStart(2, '0')}`,
    service_interested: null, message: null, source_page: '/contact', cta: 'contact-form', status: 'new', owner_id: null, answered_at: null, attribution: null, contact_attempts: 0, last_contact_at: null, follow_up_on: null, ...over,
  });
  const alert = (n: number, kind: string, count: number, about: string | null, created_at: string, read = false): Row => ({
    id: `a2000000-0000-4000-8000-${String(n).padStart(12, '0')}`, user_id: TEST_USER, kind, about, n: count, created_at, read_at: read ? created_at : null,
  });

  const JOB = 'a3000000-0000-4000-8000-000000000001';
  const people = ['Reese', 'Skyler', 'Rowan', 'Parker', 'Sawyer', 'Hayden', 'Emerson', 'Dakota', 'Phoenix'];
  const applicant = (n: number) => `a4000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
  const application = (n: number, stage: string, days: number, follow_up_on: string | null, tries = 0): Row => ({
    id: `a5000000-0000-4000-8000-${String(n).padStart(12, '0')}`, applicant_id: applicant(n), job_post_id: JOB, stage, qualified: tries > 1, ready: stage === 'ready', score: null,
    follow_up_on, contact_attempts: tries, last_contact_at: tries ? at(ago(2)) : null, created_at: at(ago(days)), archive_reason: stage === 'archived' ? 'No answer' : null,
    closed_from: stage === 'archived' ? 'screening' : null, screening_answers: n % 3 === 2 ? { attribution: n === 2 ? { utm_source: 'facebook' } : { referrer: 'https://www.google.com/' } } : {},
  });
  const CDS = 'College of Direct Support';
  const types = ([
    ['CPR and First Aid', 'Health and safety', 24], ['Seizure response', 'Health and safety', 12],
    ['Crisis prevention refresher', 'Behavior and crisis', 12], ['Defensive driving', 'Job skills', 36],
    ['Staff handbook read and signed', 'Orientation and MMD policies', null],
  ] as const).map(([name, category, renews_months], i) => ({ id: `a9000000-0000-4000-8000-00000000000${i}`, name, category, renews_months, archived_at: null, created_at: at(ago(90)) }));
  const training = (n: number, who: number, name: string, provider: string, status: string, completed_on: string | null, expires_on: string | null): Row => ({
    id: `f0000000-0000-4000-8000-${String(n).padStart(12, '0')}`, employee_id: id(who), name, provider, status, completed_on, expires_on, course: courseFromName(name), type_id: types.find((t) => t.name === name)?.id ?? null,
  });
  let made = 100;
  const finished = (who: number, days: number, ...keys: CourseKey[]) => keys.map((key) => training(++made, who, COURSES.find((c) => c.key === key)!.label, CDS, 'complete', ago(days), null));
  const card = cdsCard(employees, new Map(cds.map((c) => [c.employee_id, c])), today);

  return {
    employees: employees.map((e, i) => ({ ...e, drives: drives[i + 1] ?? null })) as unknown as Row[],
    staff_licenses: [
      license(1, 'drivers_license', 400), license(1, 'auto_insurance', 25),
      license(3, 'cpr', 6),
      license(4, 'cpr', 300, null),
      license(6, 'cpr', 45), license(6, 'drivers_license', 700), license(6, 'auto_insurance', 90), license(6, 'registration', 180),
      license(7, 'cpr', -10), license(7, 'drivers_license', 500), license(7, 'auto_insurance', 12), license(7, 'registration', 220), license(7, 'professional', 365), license(8, 'CHHA certificate', 40),
    ],
    inquiries: [
      request(1, 'Jordan', { follow_up_on: ago(4), message: 'Best time to call: Morning', created_at: at(ago(5)), attribution: { referrer: 'https://www.google.com/' } }),
      request(2, 'Morgan', { follow_up_on: today, contact_attempts: 1, last_contact_at: `${ago(6)}T17:30:00.000Z`, message: 'Best time to call: Afternoon', status: 'contacted', owner_id: TEST_USER, created_at: at(ago(6)), answered_at: `${ago(6)}T17:30:00.000Z` }),
      request(3, 'Riley', { source_page: '/chat', cta: 'assistant', message: 'Asked for a call back.', status: 'closed', created_at: at(ago(9)), answered_at: `${ago(9)}T19:00:00.000Z` }),
      request(4, 'Quinn', { contact_attempts: 1, last_contact_at: `${ago(12)}T15:10:00.000Z`, status: 'qualified', owner_id: TEAM[1].user_id, created_at: at(ago(12)), answered_at: `${ago(12)}T15:10:00.000Z`, attribution: { utm_source: 'facebook', utm_medium: 'social' } }),
    ],
    applicants: people.map((name, i) => ({ id: applicant(i), name: `${name} Example`, email: `${name.toLowerCase()}@example.com`, phone: `732 555 03${String(i).padStart(2, '0')}`, source: ['CareerPlug', 'Indeed', 'Website'][i % 3] })),
    job_posts: [{ id: JOB, title: 'Direct Support Professional', location: 'Paterson, NJ', slug: 'example-dsp', status: 'draft', created_at: at(ago(20)) }],
    applications: [
      application(0, 'new', 1, today), application(1, 'new', 2, ago(1)), application(2, 'new', 40, null),
      application(3, 'screening', 5, addBusinessDays(today, 1), 1), application(4, 'screening', 9, ago(2), 4),
      application(5, 'ready', 8, today, 2), application(6, 'with_coordinator', 12, addBusinessDays(today, 2), 2),
      application(7, 'appointment_set', 14, addBusinessDays(today, 2), 3), application(8, 'archived', 30, null, 4),
    ],
    bookings: [
      request(5, 'Sage', { status: 'confirmed', requested_slot: `${addDays(today, 3)}T16:00:00.000Z`, notes: null, created_at: at(ago(2)), answered_at: `${ago(2)}T18:00:00.000Z` }),
    ],
    team_alerts: [
      alert(6, 'follow_up', 6, null, `${today}T13:05:00.000Z`),
      alert(5, 'course', 6, null, `${ago(1)}T12:20:00.000Z`),
      alert(1, 'license', 2, null, `${ago(1)}T12:10:00.000Z`),
      alert(2, 'unanswered', 1, null, `${ago(1)}T13:00:00.000Z`),
      alert(3, 'application', 3, null, `${ago(1)}T18:40:00.000Z`),
      alert(4, 'booking', 1, 'a1000000-0000-4000-8000-000000000005', at(ago(2)), true),
    ],
    cds_access: cds,
    cds_setup: [{ id: 'only', only_row: true, send_to: 'cdsta@rwjms.rutgers.edu' }],
    cds_emails: [],
    training_types: types,
    trainings: [
      training(7, 7, 'Staff handbook read and signed', 'MMD', 'complete', ago(280), null),
      training(8, 7, 'Crisis prevention refresher', 'Example provider', 'complete', ago(340), addDays(today, 25)),
      training(9, 6, 'Defensive driving', 'Example provider', 'assigned', null, null),
      training(1, 4, 'Failure to Report', CDS, 'complete', ago(5), null),
      training(2, 4, 'Prevention of Abuse, Neglect and Exploitation', CDS, 'in_progress', null, null),
      training(3, 6, 'CPR and First Aid', 'Example provider', 'complete', ago(700), addDays(today, 30)),
      training(4, 6, 'Failure to Report', CDS, 'assigned', null, null),
      training(5, 7, 'CPR and First Aid', 'Example provider', 'complete', ago(740), ago(10)),
      ...finished(3, 3, 'danielles_law', 'komninos', 'orientation'),
      ...finished(4, 8, 'danielles_law', 'komninos', 'incident_reporting', 'orientation'),
      ...finished(6, 200, 'danielles_law', 'komninos', 'incident_reporting', 'orientation', 'pane', 'hipaa'),
      ...finished(6, 358, 'fire', 'universal_precautions'),
      training(6, 7, 'Failure to Report', CDS, 'complete', ago(20), null),
    ],
    boards: [{ id: OPERATIONS_BOARD, key: 'operations', name: 'MMD Operations', description: 'Test copy of the operations board', visible_to: ['admin', 'ops', 'leadership'], position: 1, archived: false }],
    tasks: [{
      id: CDS_CARD, source_key: 'cds_check', title: card.title, notes: card.notes, stage: 'todo', status: 'open', work_type: 'task',
      priority: card.late > 0 ? 'high' : 'normal', position: 1000, labels: [], owner_id: TEST_USER, due_at: null, completed_at: null,
      created_by: null, created_at: at(ago(1)), updated_at: at(ago(1)),
    }],
    board_items: [{ board_id: OPERATIONS_BOARD, task_id: CDS_CARD, position: 1000, added_by: null }],
    profiles: TEAM.map((t) => ({ id: t.user_id, display_name: t.display_name, avatar_url: null, job_title: t.job_title })),
    exclusion_others: [{ id: 'a6000000-0000-4000-8000-000000000001', full_name: 'Marlowe Example', kind: 'board', active: true, created_at: at(ago(60)) }],
    exclusion_checks: employees.filter((p) => p.employment === 'active').flatMap((p, i) => ['nj_medicaid', 'oig', 'nj_treasury', 'nj_dca', 'nj_doh'].slice(0, i ? 3 : 5).map((source) => ({
      month: `${today.slice(0, 7)}-01`, source, employee_id: p.id, other_id: null, result: 'clear', checked_on: today, checked_by: TEST_USER,
    }))),
    documents: [
      ['procedure', 'How we answer a website request', '1. Open the request from the bell.\n2. Call first. If nobody answers, leave a message.\n3. Note what happened, so the next follow up date sets itself.', null, addDays(today, 20)],
      ['policy', 'Example policy', 'Made up text for the test copy.', null, ago(5)],
      ['state', 'DDD staff requirements guide', null, 'https://www.nj.gov/humanservices/ddd/assets/documents/providers/sca-staff-requirements-guide.pdf', null],
    ].map(([kind, title, body, link, review_on], i) => ({
      id: `a7000000-0000-4000-8000-00000000000${i}`, kind, title, body, link, file_path: null, file_name: null, review_on, archived_at: null, created_at: at(ago(30)), updated_at: at(ago(30 - i)), updated_by: TEST_USER,
    })),
    systems: SYSTEMS as Row[],
    system_notes: [{ id: 'a9000000-0000-4000-8000-000000000001', system_id: SYSTEMS[0].id, body: 'Example note. Check the week’s visits on Monday morning, before the timesheets are due.', author: TEAM[1].user_id, created_at: at(ago(2)), archived_at: null }],
    daily_reports: [{ id: 'a8000000-0000-4000-8000-000000000001', day: ago(1), author: TEAM[1].user_id, done: 'Called four applicants and booked one.', stuck: 'Two onboarding packs are waiting on a signature.', next: 'Finish the exclusion checks.', updated_at: at(ago(1)) }],
    team_roles: TEAM.map((t) => ({ id: t.user_id, user_id: t.user_id, role: t.role, areas_off: [], email_alerts: [] })),
    alert_email_setup: [{ id: '1', key_made_at: null, last_sent_at: null, last_error: null, last_error_at: null }],
    workflows: [{ id: WORKFLOW, name: 'Example new hire pack', summary: 'A short stand in for the real pack', kind: 'onboarding', active: true }],
    workflow_steps: [
      { id: 'd0000000-0000-4000-8000-000000000011', workflow_id: WORKFLOW, position: 1, title: 'Welcome', body: 'Example step.', owner_side: 'employee' },
      { id: 'd0000000-0000-4000-8000-000000000012', workflow_id: WORKFLOW, position: 2, title: 'CDS access check', body: 'Example step.', owner_side: 'office' },
    ],
  };
}
