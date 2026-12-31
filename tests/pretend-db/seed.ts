import { addDays, cdsAlert, type CdsAccess, type Employee } from '../../src/lib/crm/cds';
import type { Row } from './store';

/** TESTS ONLY. Made up people, with dates that move so there is always something due. */

export const TEST_USER = 'a0000000-0000-4000-8000-000000000001';
export const TEAM = [
  { user_id: TEST_USER, email: 'kelvin@example.com', role: 'admin', display_name: 'Kelvin (example)', job_title: 'Administrator' },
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

  const training = (n: number, who: number, name: string, provider: string, status: string, completed_on: string | null, expires_on: string | null): Row => ({
    id: `f0000000-0000-4000-8000-${String(n).padStart(12, '0')}`, employee_id: id(who), name, provider, status, completed_on, expires_on,
  });
  const CDS = 'College of Direct Support';
  const card = cdsCard(employees, new Map(cds.map((c) => [c.employee_id, c])), today);

  return {
    employees,
    cds_access: cds,
    cds_setup: [{ id: 'only', only_row: true, send_to: 'cdsta@rwjms.rutgers.edu' }],
    cds_emails: [],
    trainings: [
      training(1, 4, 'Failure to Report', CDS, 'complete', ago(5), null),
      training(2, 4, 'Prevention of Abuse, Neglect and Exploitation', CDS, 'in_progress', null, null),
      training(3, 6, 'CPR and First Aid', 'Example provider', 'complete', ago(700), addDays(today, 30)),
      training(4, 6, 'Failure to Report', CDS, 'assigned', null, null),
      training(5, 7, 'CPR and First Aid', 'Example provider', 'complete', ago(740), ago(10)),
      training(6, 7, 'Failure to Report', CDS, 'complete', ago(20), null),
    ],
    boards: [{ id: OPERATIONS_BOARD, key: 'operations', name: 'MMD Operations', description: 'Example operations board', visible_to: ['admin', 'ops', 'leadership'], position: 1, archived: false }],
    tasks: [{
      id: CDS_CARD, source_key: 'cds_check', title: card.title, notes: card.notes, stage: 'todo', status: 'open', work_type: 'task',
      priority: card.late > 0 ? 'high' : 'normal', position: 1000, labels: [], owner_id: TEST_USER, due_at: null, completed_at: null,
      created_by: null, created_at: at(ago(1)), updated_at: at(ago(1)),
    }],
    board_items: [{ board_id: OPERATIONS_BOARD, task_id: CDS_CARD, position: 1000, added_by: null }],
    profiles: TEAM.map((t) => ({ id: t.user_id, display_name: t.display_name, avatar_url: null, job_title: t.job_title })),
    team_roles: TEAM.map((t) => ({ id: t.user_id, user_id: t.user_id, role: t.role })),
    workflows: [{ id: WORKFLOW, name: 'Example new hire pack', summary: 'A short stand in for the real pack', kind: 'onboarding', active: true }],
    workflow_steps: [
      { id: 'd0000000-0000-4000-8000-000000000011', workflow_id: WORKFLOW, position: 1, title: 'Welcome', body: 'Example step.', owner_side: 'employee' },
      { id: 'd0000000-0000-4000-8000-000000000012', workflow_id: WORKFLOW, position: 2, title: 'CDS access check', body: 'Example step.', owner_side: 'office' },
    ],
  };
}
