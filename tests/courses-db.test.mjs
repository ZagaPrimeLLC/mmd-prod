import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { after, before, test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { loadTs } from './load-ts.mjs';

/**
 * Runs the state_courses migration on a throwaway PostgreSQL: Docker like the
 * other database suites, or the empty database in TEST_DATABASE_URL.
 */
const url = process.env.TEST_DATABASE_URL;
const container = `mmd-courses-${randomUUID().slice(0, 8)}`;
let started = false;
const run = (cmd, args, input) => execFileSync(cmd, args, { input, encoding: 'utf8', timeout: 30000, stdio: ['pipe', 'pipe', 'pipe'] }).trim();
const PSQL = ['-X', '-v', 'ON_ERROR_STOP=1', '-Atq'];
const sql = (text) => (url ? run('psql', [url, ...PSQL], text) : run('docker', ['exec', '-i', container, 'psql', '-U', 'postgres', ...PSQL], text));
const file = (kind, name) => readFileSync(new URL(`../supabase/${kind}/${name}.sql`, import.meta.url), 'utf8');
const U = { admin: '00000000-0000-4000-8000-0000000000a1', ops: '00000000-0000-4000-8000-0000000000a2', leadership: '00000000-0000-4000-8000-0000000000a3', viewer: '00000000-0000-4000-8000-0000000000a4' };
const as = (role, query) => sql(`begin; set local role authenticated; set local request.jwt.claim.sub = '${U[role]}'; set local test.team_role = '${role}'; ${query}; commit;`);
const visitor = (query) => sql(`begin; set local role anon; ${query}; commit;`);
const refused = (fn) => assert.throws(fn, /permission denied|row-level security/);
const CPR = '00000000-0000-4000-8000-0000000000c1';
const BASE = `
    do $$ begin create role anon nologin; exception when duplicate_object then null; end $$;
    do $$ begin create role authenticated nologin; exception when duplicate_object then null; end $$;
    create schema auth; create schema proj_mmd;
    grant usage on schema auth, proj_mmd to authenticated, anon;
    alter default privileges in schema proj_mmd grant all on tables to anon, authenticated; -- as Supabase does
    create table auth.users (id uuid primary key);
    insert into auth.users values ${Object.values(U).map((u) => `('${u}')`).join(',')};
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    create function proj_mmd.has_role(project text, roles text[]) returns boolean language sql stable as $$
      select coalesce(current_setting('test.team_role', true) = any(roles), false) $$;
    create table proj_mmd.team_roles (user_id uuid primary key, role text not null);
    insert into proj_mmd.team_roles values ${Object.entries(U).map(([r, u]) => `('${u}', '${r}')`).join(',')};
    create table proj_mmd.inquiries (id uuid primary key default gen_random_uuid(), name text, message text, status text not null default 'new', created_at timestamptz not null default now());
    create table proj_mmd.bookings (id uuid primary key default gen_random_uuid(), name text, status text not null default 'requested', created_at timestamptz not null default now());
    create table proj_mmd.applications (id uuid primary key default gen_random_uuid(), stage text);
    create table proj_mmd.employees (id uuid primary key default gen_random_uuid(), full_name text not null, job_title text, employment text not null default 'active', start_date date, ended_on date);
    create table proj_mmd.trainings (id uuid primary key default gen_random_uuid(), employee_id uuid references proj_mmd.employees(id) on delete cascade, name text, status text not null default 'assigned', completed_on date, expires_on date);
    create table proj_mmd.assignments (id uuid primary key default gen_random_uuid(), employee_id uuid references proj_mmd.employees(id) on delete cascade, status text not null default 'draft', due_on date);
    create function proj_mmd.add_business_days(p_from date, p_days integer) returns date language sql immutable set search_path = '' as $$
      select d::date from generate_series(p_from + 1, p_from + p_days * 2 + 7, interval '1 day') d
      where extract(isodow from d) < 6 order by d offset p_days - 1 limit 1 $$;
`;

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
  sql(BASE);
  sql(`insert into proj_mmd.employees (id, full_name) values ('${CPR}', 'Has CPR training');
       insert into proj_mmd.trainings (employee_id, name, completed_on) values ('${CPR}', 'CPR and First Aid', '2026-01-01'), ('${CPR}', 'HIPAA basics', '2026-02-01'), ('${CPR}', 'Prevention of Abuse, Neglect and Exploitation', null);`);
  sql(file('migrations', '20261229210000_request_alerts'));
  sql(file('migrations', '20261229220000_staff_licenses'));
  sql(file('migrations', '20261229230000_state_courses'));
  sql(file('migrations', '20261229230000_state_courses'));
});
after(() => { if (started) run('docker', ['rm', '--force', container]); });

const { addDays } = loadTs('lib/crm/cds.ts');
const { COURSES, courseDue, courseFromName } = loadTs('lib/crm/courses.ts');
const today = () => sql("select (now() at time zone 'America/New_York')::date");
const clear = () => sql('delete from proj_mmd.team_alerts; delete from proj_mmd.employees;');

test('records already on the training list are matched to a course', () => {
  assert.equal(sql("select string_agg(coalesce(course, 'none'), ',' order by name) from proj_mmd.trainings"), 'none,hipaa,pane');
  for (const name of ["Danielle's Law", 'Stephen Komninos Law', 'DDD Incident Reporting Overview', 'Universal Precautions', 'DDD Failure to Report', 'First aid']) {
    sql(`delete from proj_mmd.trainings; insert into proj_mmd.trainings (employee_id, name) values ('${CPR}', $q$${name}$q$)`);
    sql(file('migrations', '20261229230000_state_courses'));
    assert.equal(sql("select coalesce(course, '') from proj_mmd.trainings"), courseFromName(name) ?? '', name);
  }
});

test('nobody signed in can run the check or read what was told', () => {
  refused(() => as('admin', 'select proj_mmd.run_course_check()'));
  refused(() => as('admin', 'select * from proj_mmd.course_reminders'));
  refused(() => visitor("select * from proj_mmd.course_due('2027-01-01')"));
});

test('the database and the page agree on what is due', () => {
  clear();
  const v = (x) => (x === null ? 'null' : typeof x === 'boolean' ? String(x) : `'${x}'`);
  for (const day of ['2026-12-29', '2027-03-01', '2028-02-29']) {
    clear();
    const people = [];
    let n = 0;
    for (const employment of ['applicant', 'onboarding', 'active', 'inactive']) for (const start of [null, '2024-01-01', '2026-06-30', '2026-07-01', '2026-12-31', '2027-01-01', addDays(day, -179), addDays(day, -76), addDays(day, 1), addDays(day, 15)])
      for (const job_title of [null, 'Direct Support Professional', 'dsp', 'Adspecialist', 'Office Manager']) for (const state_courses of [null, true, false]) {
        const id = `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`;
        const rows = COURSES.filter((_, k) => (n + k * 5) % 7 === 0).flatMap((c, k) => [
          { employee_id: id, course: c.key, completed_on: addDays(day, [-400, -366, -365, -352, -351, -350, -10][(n + k) % 7]) },
          ...(n % 5 ? [] : [{ employee_id: id, course: c.key, completed_on: null }, { employee_id: id, course: c.key, completed_on: addDays(day, -360) }]),
        ]);
        people.push({ id, employment, start_date: start, ended_on: n % 11 ? null : addDays(day, n % 2), job_title, state_courses, rows });
      }
    sql(`insert into proj_mmd.employees (id, full_name, employment, start_date, ended_on, job_title, state_courses) values
           ${people.map((p) => `('${p.id}', 'x', '${p.employment}', ${v(p.start_date)}, ${v(p.ended_on)}, ${v(p.job_title)}, ${v(p.state_courses)})`).join(',')};
         insert into proj_mmd.trainings (employee_id, course, completed_on) values
           ${people.flatMap((p) => p.rows).map((r) => `('${r.employee_id}', '${r.course}', ${v(r.completed_on)})`).join(',')};`);
    const mark = (due) => (due < day ? 0 : due <= addDays(day, 3) ? 3 : 14);
    const page = people.flatMap((p) => courseDue(p, p.rows, day).map((d) => `${p.id}|${d.key}|${d.due_on}|${mark(d.due_on)}`)).sort().join('\n');
    const db = sql(`select employee_id || '|' || course || '|' || due_on || '|' || mark from proj_mmd.course_due('${day}')`).split('\n').sort().join('\n');
    assert.ok(page.length > 5000, day);
    assert.equal(db, page);
  }
});

test('each course is told once at each mark, and late packs once', () => {
  clear();
  const day = today();
  sql(`insert into proj_mmd.employees (id, full_name, employment, job_title, start_date) values ('${CPR}', 'x', 'onboarding', 'DSP', '${addDays(day, 10)}');
       insert into proj_mmd.trainings (employee_id, course, completed_on) values ('${CPR}', 'failure_to_report', '${day}');
       insert into proj_mmd.assignments (employee_id, status, due_on) values ('${CPR}', 'sent', '${addDays(day, -1)}'), ('${CPR}', 'complete', '${addDays(day, -1)}'), ('${CPR}', 'sent', '${day}')`);
  const check = () => sql('select proj_mmd.run_course_check()');
  const told = () => sql("select string_agg(kind || ':' || role || ':' || n, ',' order by kind, role) from proj_mmd.team_alerts join proj_mmd.team_roles using (user_id)");
  assert.equal(check(), '5');
  assert.equal(told(), 'course:admin:4,course:ops:4,pack:admin:1,pack:ops:1');
  assert.equal(check(), '0');
  sql(`update proj_mmd.employees set start_date = '${addDays(day, 3)}'`);
  assert.equal(check(), '4', 'a new date starts again');
  sql(`insert into proj_mmd.trainings (employee_id, course, completed_on) values ('${CPR}', 'komninos', '${day}'); update proj_mmd.course_reminders set mark = 14`);
  assert.equal(check(), '3', 'a finished course is left out');
  sql("update proj_mmd.assignments set due_on = due_on - 1 where status = 'sent' and late_told is not null");
  assert.equal(check(), '1');
});

test('the rollback closes the check and keeps finished courses', () => {
  sql(file('rollback', '20261229230000_state_courses'));
  assert.equal(sql("select count(*) from proj_mmd.team_alerts where kind in ('course', 'pack')"), '0');
  assert.equal(sql('select count(*) from proj_mmd.trainings where completed_on is not null'), '2');
  sql('select proj_mmd.run_license_check()');
});
