import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { after, before, test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { loadTs } from './load-ts.mjs';

/**
 * Runs the exclusion_checks migration on a throwaway PostgreSQL: Docker like the
 * other database suites, or the empty database in TEST_DATABASE_URL.
 */
const url = process.env.TEST_DATABASE_URL;
const container = `mmd-exclusions-${randomUUID().slice(0, 8)}`;
let started = false;
const run = (cmd, args, input) => execFileSync(cmd, args, { input, encoding: 'utf8', timeout: 30000, stdio: ['pipe', 'pipe', 'pipe'] }).trim();
const PSQL = ['-X', '-v', 'ON_ERROR_STOP=1', '-Atq'];
const sql = (text) => (url ? run('psql', [url, ...PSQL], text) : run('docker', ['exec', '-i', container, 'psql', '-U', 'postgres', ...PSQL], text));
const file = (kind, name) => readFileSync(new URL(`../supabase/${kind}/${name}.sql`, import.meta.url), 'utf8');
const U = { admin: '00000000-0000-4000-8000-0000000000a1', ops: '00000000-0000-4000-8000-0000000000a2', leadership: '00000000-0000-4000-8000-0000000000a3', viewer: '00000000-0000-4000-8000-0000000000a4' };
const as = (role, query) => sql(`begin; set local role authenticated; set local request.jwt.claim.sub = '${U[role]}'; set local test.team_role = '${role}'; ${query}; commit;`);
const visitor = (query) => sql(`begin; set local role anon; ${query}; commit;`);
const refused = (fn) => assert.throws(fn, /permission denied|row-level security/);
const APP = '00000000-0000-4000-8000-0000000000c1';
const ASK = '00000000-0000-4000-8000-0000000000c2';
const OLD = '00000000-0000-4000-8000-0000000000c3';
const P = '00000000-0000-4000-8000-0000000000c4';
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
    create table proj_mmd.team_roles (user_id uuid primary key, role text not null, updated_at timestamptz);
    insert into proj_mmd.team_roles values ${Object.entries(U).map(([r, u]) => `('${u}', '${r}')`).join(',')};
    create table proj_mmd.inquiries (id uuid primary key default gen_random_uuid(), name text, message text, status text not null default 'new', created_at timestamptz not null default now());
    create table proj_mmd.bookings (id uuid primary key default gen_random_uuid(), name text, status text not null default 'requested', created_at timestamptz not null default now());
    create table proj_mmd.applicants (id uuid primary key default gen_random_uuid(), name text, email text);
    create table proj_mmd.applications (applicant_id uuid references proj_mmd.applicants(id), id uuid primary key default gen_random_uuid(), stage text not null default 'new', created_at timestamptz not null default now());
    alter table proj_mmd.applications enable row level security;
    create policy app_read on proj_mmd.applications for select to authenticated using (true);
    create table proj_mmd.employees (id uuid primary key default gen_random_uuid(), full_name text not null, email text, job_title text, employment text not null default 'active', start_date date, ended_on date);
    create table proj_mmd.trainings (id uuid primary key default gen_random_uuid(), employee_id uuid references proj_mmd.employees(id) on delete cascade, name text, status text not null default 'assigned', completed_on date, expires_on date);
    create table proj_mmd.assignments (id uuid primary key default gen_random_uuid(), employee_id uuid references proj_mmd.employees(id) on delete cascade, status text not null default 'draft', due_on date);
    create table proj_mmd.cds_access (employee_id uuid primary key references proj_mmd.employees(id) on delete cascade, prior_login text);
    create table proj_mmd.contacts (id uuid primary key default gen_random_uuid(), full_name text);
    create table proj_mmd.activity_log (id uuid primary key default gen_random_uuid(), actor_id uuid, verb text not null, entity_type text, entity_id uuid, meta jsonb not null default '{}', created_at timestamptz not null default now());
    do $$ declare t text; begin
      foreach t in array array['inquiries', 'bookings', 'contacts', 'applicants', 'employees', 'cds_access', 'trainings', 'assignments', 'activity_log'] loop
        execute format('alter table proj_mmd.%I enable row level security', t);
        execute format('create policy team on proj_mmd.%I to authenticated using (proj_mmd.has_role(''mmd'', array[''admin'', ''ops'', ''leadership''])) with check (proj_mmd.has_role(''mmd'', array[''admin'', ''ops'']))', t);
      end loop; end $$;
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
  sql(`insert into proj_mmd.applicants (id, name, email) values ('${P}', 'Pat', 'Pat@Example.com');
       insert into proj_mmd.applications (id, applicant_id, stage, created_at) values ('${OLD}', '${P}', 'archived', now() - interval '90 days'), ('${APP}', '${P}', 'ready', now());
       insert into proj_mmd.inquiries (id, status) values ('${ASK}', 'qualified');
       insert into proj_mmd.employees (full_name, email) values ('Pat', ' pat@example.com '), ('Pat twice', 'pat@example.com'), ('Pat three', 'pat@example.com'), ('No email', null);`);
  sql(file('migrations', '20261229210000_request_alerts'));
  sql(file('migrations', '20261229220000_staff_licenses'));
  sql(file('migrations', '20261229230000_state_courses'));
  sql(file('migrations', '20261230000000_follow_ups'));
  sql(file('migrations', '20261230010000_sources_and_hires'));
  sql(file('migrations', '20261230020000_access_and_log'));
  sql(file('migrations', '20261230030000_exclusion_checks'));
  sql(file('migrations', '20261230030000_exclusion_checks'));
});
after(() => { if (started) run('docker', ['rm', '--force', container]); });

const one = (table, id, cols) => sql(`select concat_ws('|', ${cols}) from proj_mmd.${table} where id = '${id}'`);

const { exclusionLeft, toCheck, SOURCES } = loadTs('lib/crm/exclusions.ts');
const E = '00000000-0000-4000-8000-0000000000e1';
const month = () => sql("select date_trunc('month', now() at time zone 'America/New_York')::date");
const add = (id, source = 'oig', result = 'clear', m = month()) => `insert into proj_mmd.exclusion_checks (month, source, employee_id, result) values ('${m}', '${source}', '${id}', '${result}')`;

test('the page and the daily count agree', () => {
  const pick = (list) => list[Math.floor(Math.random() * list.length)];
  for (const today of ['2027-01-08', '2027-01-20', '2027-03-31']) {
    sql('delete from proj_mmd.exclusion_checks; delete from proj_mmd.exclusion_others; delete from proj_mmd.employees');
    const m = `${today.slice(0, 7)}-01`;
    const staff = []; const others = []; const checks = [];
    for (let i = 0; i < 300; i++) {
      const id = randomUUID();
      const p = i % 6 ? { id, full_name: 'x', job_title: 'x', employment: pick(['onboarding', 'active', 'active', 'inactive', 'offer']), start_date: pick([null, '2026-05-01', today, '2027-01-15', '2027-04-07', '2027-04-08']), ended_on: pick([null, null, null, today, '2027-06-01']) } : { id, full_name: 'x', kind: 'board', active: pick([true, false]) };
      (i % 6 ? staff : others).push(p);
      for (const when of [m, '2026-11-01']) for (const s of SOURCES.slice(0, pick([0, 3, 5]))) checks.push({ month: when, source: s.key, employee_id: i % 6 ? id : null, other_id: i % 6 ? null : id, result: pick(['clear', 'match']) });
    }
    const q = (v) => (v === null ? 'null' : `'${v}'`);
    sql(`alter table proj_mmd.exclusion_checks disable trigger exclusion_check;
      insert into proj_mmd.employees (id, full_name, employment, start_date, ended_on) values ${staff.map((p) => `('${p.id}', 'x', '${p.employment}', ${q(p.start_date)}, ${q(p.ended_on)})`)};
      insert into proj_mmd.exclusion_others (id, full_name, kind, active) values ${others.map((p) => `('${p.id}', 'x', 'board', ${p.active})`)};
      insert into proj_mmd.exclusion_checks (month, source, employee_id, other_id, result) values ${checks.map((c) => `('${c.month}', '${c.source}', ${q(c.employee_id)}, ${q(c.other_id)}, '${c.result}')`)};
      alter table proj_mmd.exclusion_checks enable trigger exclusion_check;`);
    const page = exclusionLeft(toCheck(staff, others, today), checks, today).length;
    assert.ok(page > 0);
    assert.equal(sql(`select proj_mmd.exclusion_left('${today}')`), String(page), today);
  }
  sql('delete from proj_mmd.exclusion_checks; delete from proj_mmd.exclusion_others; delete from proj_mmd.employees');
});

test('the day and the person cannot be made up, and a check cannot be removed', () => {
  sql(`insert into proj_mmd.employees (id, full_name) values ('${E}', 'Pat')`);
  as('ops', `insert into proj_mmd.exclusion_checks (month, source, employee_id, result, checked_on, checked_by) values ('${month()}', 'oig', '${E}', 'match', '2020-01-01', '${U.admin}')`);
  assert.equal(sql("select checked_by, checked_on = (now() at time zone 'America/New_York')::date from proj_mmd.exclusion_checks"), `${U.ops}|t`);
  assert.throws(() => as('ops', add(E, 'nj_doh', 'clear', '2026-01-01')), /Only this month/);
  assert.throws(() => as('ops', add(E)), /exclusion_checks_once/);
  refused(() => as('ops', 'delete from proj_mmd.exclusion_checks'));
  refused(() => as('leadership', add(E, 'nj_dca')));
  refused(() => visitor('select * from proj_mmd.exclusion_checks'));
  assert.equal(as('viewer', 'select count(*) from proj_mmd.exclusion_checks'), '0');
  assert.throws(() => as('admin', `delete from proj_mmd.employees where id = '${E}'`), /foreign key/, 'the checks outlast the person');
});

test('a corrected result is logged', () => {
  sql('delete from proj_mmd.activity_log');
  as('admin', `${add(E)} on conflict (month, source, employee_id, other_id) do update set result = excluded.result`);
  assert.equal(sql("select concat_ws('|', actor_id, verb, entity_type, entity_id, meta) from proj_mmd.activity_log"), `${U.admin}|changed|exclusion_check|${E}|{"fields": ["result"]}`);
});

test('the bell counts who is left, and clears itself', () => {
  sql(`delete from proj_mmd.team_alerts; update proj_mmd.employees set employment = 'onboarding', start_date = now() where id = '${E}'`);
  assert.equal(sql('select proj_mmd.run_exclusion_check()'), '1');
  assert.equal(sql("select string_agg(role, ',' order by role) from proj_mmd.team_alerts join proj_mmd.team_roles using (user_id) where kind = 'exclusion'"), 'admin,ops');
  for (const s of SOURCES.filter((k) => k.key !== 'oig')) as('ops', add(E, s.key));
  assert.equal(sql('select proj_mmd.run_exclusion_check()'), '0');
  assert.equal(sql("select count(*) from proj_mmd.team_alerts where kind = 'exclusion'"), '0');
});

test('the rollback keeps the record and closes it', () => {
  sql(file('rollback', '20261230030000_exclusion_checks'));
  refused(() => as('admin', 'select * from proj_mmd.exclusion_checks'));
  assert.equal(sql('select count(*) from proj_mmd.exclusion_checks'), '5');
});
