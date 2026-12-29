import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { after, before, test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { loadTs } from './load-ts.mjs';

/**
 * Runs the staff_and_cds_access migration on a throwaway PostgreSQL. Uses Docker
 * like the other database suites, or the empty database in TEST_DATABASE_URL.
 * The base tables here match the live ones as read on 2026-12-28, since their
 * original migration is not in this repository.
 */
const url = process.env.TEST_DATABASE_URL;
const container = `mmd-staff-${randomUUID().slice(0, 8)}`;
let started = false;
const run = (cmd, args, input) => execFileSync(cmd, args, { input, encoding: 'utf8', timeout: 30000, stdio: ['pipe', 'pipe', 'pipe'] }).trim();
const PSQL = ['-X', '-v', 'ON_ERROR_STOP=1', '-Atq'];
const sql = (text) => (url ? run('psql', [url, ...PSQL], text) : run('docker', ['exec', '-i', container, 'psql', '-U', 'postgres', ...PSQL], text));

const user = '00000000-0000-4000-8000-0000000000aa';
const asRole = (role, query) => sql(`begin; set local role authenticated;
  set local request.jwt.claim.sub = '${user}'; set local test.team_role = '${role}'; ${query}; commit;`);
const migration = readFileSync(new URL('../supabase/migrations/20261228170000_staff_and_cds_access.sql', import.meta.url), 'utf8');
const { cdsAlert, cdsStatus } = loadTs('lib/crm/cds.ts');

before(async () => {
  if (!url) {
    run('docker', ['run', '--detach', '--rm', '--pull=never', '--name', container, '--tmpfs', '/var/lib/postgresql/data', '--env', 'POSTGRES_PASSWORD=local-test-only', 'postgres:17-alpine']);
    started = true;
    let ready = false;
    for (let i = 0; i < 60 && !ready; i++) {
      try { run('docker', ['exec', container, 'pg_isready', '-U', 'postgres']); ready = true; } catch { await delay(250); }
    }
    assert.ok(ready);
  }
  sql(`
    create role anon nologin; create role authenticated nologin;
    create schema auth; create schema proj_mmd;
    grant usage on schema auth, proj_mmd to authenticated, anon;
    create table auth.users (id uuid primary key);
    insert into auth.users values ('${user}');
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    create function proj_mmd.has_role(project text, roles text[]) returns boolean language sql stable as $$
      select coalesce(current_setting('test.team_role', true) = any(roles), false) $$;
    create table proj_mmd.employees (id uuid primary key default gen_random_uuid(), full_name text not null, email text, phone text,
      job_title text not null default 'Direct Support Professional', employment text not null default 'active'
        check (employment in ('applicant', 'offer', 'onboarding', 'active', 'inactive')), start_date date, town text, notes text,
      created_by uuid, created_at timestamptz not null default now(), updated_at timestamptz not null default now());
    create table proj_mmd.trainings (id uuid primary key default gen_random_uuid(), employee_id uuid not null references proj_mmd.employees(id) on delete cascade,
      name text not null, provider text, status text not null default 'assigned' check (status in ('assigned', 'in_progress', 'complete', 'expired')),
      completed_on date, expires_on date);
    create table proj_mmd.assignments (id uuid primary key default gen_random_uuid(), employee_id uuid not null references proj_mmd.employees(id) on delete cascade);
    create table proj_mmd.boards (id uuid primary key default gen_random_uuid(), key text not null unique, archived boolean not null default false);
    create table proj_mmd.tasks (id uuid primary key default gen_random_uuid(), title text not null, notes text, owner_id uuid references auth.users(id),
      status text not null default 'open' check (status in ('open', 'doing', 'done', 'dropped')),
      priority text not null default 'normal' check (priority in ('low', 'normal', 'high', 'urgent')),
      stage text not null default 'backlog' check (stage in ('backlog', 'todo', 'in_progress', 'blocked', 'review', 'done')),
      work_type text not null default 'task' check (work_type in ('epic', 'story', 'task', 'bug', 'issue', 'todo', 'milestone')),
      position double precision not null default 1000, completed_at timestamptz, updated_at timestamptz not null default now());
    create table proj_mmd.team_roles (user_id uuid primary key references auth.users(id), role text not null);
    create table proj_mmd.profiles (id uuid primary key references auth.users(id), display_name text);
    create table proj_mmd.board_items (board_id uuid references proj_mmd.boards(id), task_id uuid references proj_mmd.tasks(id) on delete cascade,
      position double precision not null default 1000, primary key (board_id, task_id));
    alter table proj_mmd.employees enable row level security;
    alter table proj_mmd.trainings enable row level security;
    grant all on proj_mmd.employees, proj_mmd.trainings to authenticated;
    create policy r1 on proj_mmd.employees for select to authenticated using (true);
    create policy r2 on proj_mmd.trainings for select to authenticated using (true);
    create policy w1 on proj_mmd.employees to authenticated using (proj_mmd.has_role('mmd', array['admin', 'ops'])) with check (proj_mmd.has_role('mmd', array['admin', 'ops']));
    create policy w2 on proj_mmd.trainings to authenticated using (proj_mmd.has_role('mmd', array['admin', 'ops'])) with check (proj_mmd.has_role('mmd', array['admin', 'ops']));
    insert into proj_mmd.boards (key) values ('operations');
    insert into proj_mmd.employees (full_name, email) values ('Sample One', 'one@example.com'), ('Real Person', 'real@elsewhere.test');
    insert into proj_mmd.trainings (employee_id, name) select id, 'CPR' from proj_mmd.employees;
    insert into proj_mmd.assignments (employee_id) select id from proj_mmd.employees;
  `);
  sql(migration);
  sql(migration); // running it twice changes nothing
}, { timeout: 60000 });
after(() => { if (started) run('docker', ['rm', '--force', container]); });

test('only example.com records are labelled as examples, and only an administrator removes them', () => {
  assert.equal(sql('select full_name from proj_mmd.employees where is_example'), 'Sample One');
  assert.throws(() => asRole('ops', 'select proj_mmd.remove_example_staff()'), /Only an administrator/);
  assert.equal(asRole('admin', 'select proj_mmd.remove_example_staff()'), '1');
  assert.equal(sql(`select string_agg(full_name, ',') from proj_mmd.employees`), 'Real Person');
  assert.equal(sql('select count(*) from proj_mmd.trainings'), '1');
});

test('who can read and change CDS records', () => {
  const id = sql('select id from proj_mmd.employees limit 1');
  asRole('ops', `insert into proj_mmd.cds_access (employee_id, prior_login) values ('${id}', 'yes')`);
  assert.equal(sql('select updated_by from proj_mmd.cds_access'), user);
  assert.equal(asRole('leadership', 'select count(*) from proj_mmd.cds_access'), '1');
  assert.equal(asRole('viewer', 'select count(*) from proj_mmd.cds_access'), '0');
  asRole('leadership', `update proj_mmd.cds_access set prior_login = 'no'`);
  asRole('leadership', `update proj_mmd.employees set full_name = 'Changed'`);
  assert.equal(sql('select prior_login from proj_mmd.cds_access'), 'yes');
  assert.equal(sql('select full_name from proj_mmd.employees'), 'Real Person');
  asRole('ops', `update proj_mmd.employees set step = 'cds'`);
  assert.equal(sql('select step from proj_mmd.employees'), 'cds');
  assert.throws(() => asRole('leadership', `insert into proj_mmd.trainings (employee_id, name) values ('${id}', 'X')`));
  assert.throws(() => asRole('ops', 'delete from proj_mmd.cds_access'));
  assert.throws(() => asRole('ops', `update proj_mmd.cds_access set requested_on = '2026-12-10', granted_on = '2026-12-01'`));
  assert.throws(() => sql('set role anon; select * from proj_mmd.cds_access'));
});

test('the daily check and the page always agree on who is due', () => {
  const today = '2026-12-28';
  const people = [];
  const when = { base: ['2026-12-20', '2026-12-21', '2026-12-22', '2026-12-28', '2026-12-29'], req: [null, '2026-12-22', '2026-12-23', '2026-12-24', '2026-12-26'] };
  let n = 0;
  for (const employment of ['applicant', 'offer', 'onboarding', 'active', 'inactive'])
    for (const approved_on of when.base)
      for (const ended_on of [null, '2026-12-21', '2026-12-22', '2026-12-28', '2026-12-30'])
        for (const requested_on of when.req)
          for (const rest of [null, {}, { prior_login: 'no' }, { prior_login: 'yes' }, { granted_on: '2026-12-27' }, { removal_requested_on: today }]) {
            if (rest === null && requested_on) continue;
            const id = `10000000-0000-4000-8000-${String(++n).padStart(12, '0')}`;
            // Every third person has no approval date, so start and created dates are covered too.
            const e = { id, employment, ended_on, approved_on: n % 3 ? approved_on : null, start_date: n % 3 === 0 && n % 2 ? approved_on : null, created_at: `${approved_on}T03:30:00Z` };
            const a = rest && { prior_login: null, other_agency: null, granted_on: null, removal_requested_on: null, requested_on, ...rest };
            people.push({ e, a });
          }
  const q = (v) => (v === null ? 'null' : `'${v}'`);
  sql(`begin; delete from proj_mmd.cds_access; delete from proj_mmd.trainings; delete from proj_mmd.assignments; delete from proj_mmd.employees;
    insert into proj_mmd.employees (id, full_name, employment, ended_on, approved_on, start_date, created_at) values
    ${people.map(({ e }) => `(${[e.id, 'X', e.employment, e.ended_on, e.approved_on, e.start_date, e.created_at].map(q)})`)};
    insert into proj_mmd.cds_access (employee_id, prior_login, requested_on, granted_on, removal_requested_on) values
    ${people.filter((p) => p.a).map(({ e, a }) => `(${[e.id, a.prior_login, a.requested_on, a.granted_on, a.removal_requested_on].map(q)})`)}; commit;`);

  const statuses = new Map(sql(`select e.id, proj_mmd.cds_status(e, a, '${today}') from proj_mmd.employees e left join proj_mmd.cds_access a on a.employee_id = e.id`)
    .split('\n').map((l) => l.split('|')));
  const due = new Map(sql(`select * from proj_mmd.cds_due('${today}')`).split('\n').map((l) => [l.split('|')[0], l]));
  for (const { e, a } of people) {
    assert.equal(statuses.get(e.id), cdsStatus(e, a, today));
    const alert = cdsAlert(e, a, today);
    assert.equal(due.get(e.id), alert ? `${e.id}|${alert.kind}|${alert.dueOn}|${alert.late ? 't' : 'f'}` : undefined, JSON.stringify({ e, a }));
  }
  assert.ok(due.size > 100 && due.size < people.length);
});

test('the board card: one, counts only, reopened when finished early, closed when clear', () => {
  const card = () => sql(`select title, stage, status, priority from proj_mmd.tasks where source_key = 'cds_check'`);
  sql(`delete from proj_mmd.cds_access; delete from proj_mmd.employees;
    insert into proj_mmd.employees (full_name, approved_on) values ('Secret Name', current_date - 30)`);
  assert.throws(() => asRole('leadership', 'select proj_mmd.run_cds_check()'), /operations team/);
  sql('select proj_mmd.run_cds_check()'); // as the schedule runs it
  const owner = () => sql(`select owner_id from proj_mmd.tasks where source_key = 'cds_check'`);
  assert.equal(owner(), '', 'nobody by that name on the team yet');
  const other = '00000000-0000-4000-8000-0000000000bb';
  sql(`insert into auth.users values ('${other}'); insert into proj_mmd.team_roles values ('${user}', 'admin'), ('${other}', 'ops');
    insert into proj_mmd.profiles values ('${user}', 'Kelvin Sample'), ('${other}', 'Kelvina Sample')`);
  sql('select proj_mmd.run_cds_check()');
  assert.equal(owner(), user);
  sql(`update proj_mmd.tasks set owner_id = '${other}'`);
  sql('select proj_mmd.run_cds_check()');
  assert.equal(owner(), other, 'a card handed to someone else stays theirs');
  sql('delete from proj_mmd.board_items; delete from proj_mmd.tasks; select proj_mmd.run_cds_check()');
  assert.equal(owner(), user, 'a new card starts with Kelvin');
  assert.equal(card(), 'CDS follow ups due: 1 person|todo|open|high');
  assert.equal(sql('select count(*) from proj_mmd.board_items'), '1');
  assert.doesNotMatch(sql('select title, notes from proj_mmd.tasks'), /Secret/);
  sql(`update proj_mmd.tasks set stage = 'done', status = 'done', completed_at = now()`);
  asRole('ops', 'select proj_mmd.run_cds_check()');
  assert.equal(card(), 'CDS follow ups due: 1 person|todo|open|high');
  sql(`update proj_mmd.tasks set stage = 'in_progress'`);
  sql('select proj_mmd.run_cds_check()');
  assert.match(card(), /in_progress/);
  sql(`insert into proj_mmd.cds_access (employee_id, prior_login) select id, 'no' from proj_mmd.employees`);
  sql('select proj_mmd.run_cds_check()');
  assert.match(card(), /\|done\|done\|/);
});

test('going back keeps every record', () => {
  const before = sql('select (select count(*) from proj_mmd.employees), (select count(*) from proj_mmd.cds_access)');
  const undo = readFileSync(new URL('../supabase/rollback/20261228170000_staff_and_cds_access.sql', import.meta.url), 'utf8');
  sql(undo);
  assert.equal(sql('select (select count(*) from proj_mmd.employees), (select count(*) from proj_mmd.cds_access)'), before);
  assert.equal(sql(`select count(*) from proj_mmd.tasks where source_key = 'cds_check'`), '0');
  sql(migration); // and it can be released again
  sql('select proj_mmd.run_cds_check()');
});
