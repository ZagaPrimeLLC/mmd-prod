import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { after, before, test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';

/**
 * Runs the sources_and_hires migration on a throwaway PostgreSQL: Docker like the
 * other database suites, or the empty database in TEST_DATABASE_URL.
 */
const url = process.env.TEST_DATABASE_URL;
const container = `mmd-sources-${randomUUID().slice(0, 8)}`;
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
    create table proj_mmd.team_roles (user_id uuid primary key, role text not null);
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
  sql(file('migrations', '20261230010000_sources_and_hires'));
});
after(() => { if (started) run('docker', ['rm', '--force', container]); });

const one = (table, id, cols) => sql(`select concat_ws('|', ${cols}) from proj_mmd.${table} where id = '${id}'`);

test('staff already on the list are linked, newest application first and never twice', () => {
  assert.equal(sql('select count(*), count(distinct application_id) from proj_mmd.employees where application_id is not null'), '2|2');
  assert.equal(one('applications', APP, 'stage'), 'completed');
});

test('someone added later is linked by email, or by the application named', () => {
  sql(`insert into proj_mmd.applicants (id, name, email) values ('${U.ops}', 'Lee', 'lee@example.com');
       insert into proj_mmd.applications (id, applicant_id, stage) values ('${U.admin}', '${U.ops}', 'appointment_set'), ('${U.viewer}', null, 'ready')`);
  sql(`insert into proj_mmd.employees (full_name, email) values ('Lee', 'LEE@example.com'); insert into proj_mmd.employees (full_name, application_id) values ('Sam', '${U.viewer}')`);
  assert.equal(one('applications', U.admin, 'stage, follow_up_on'), 'completed');
  assert.equal(one('applications', U.viewer, 'stage'), 'completed');
  assert.throws(() => sql(`insert into proj_mmd.employees (full_name, application_id) values ('Sam again', '${U.viewer}')`), /employees_application/);
  refused(() => as('ops', "select proj_mmd._application_for('lee@example.com')"));
});

test('a closed record remembers how far it got, and opening it again clears that', () => {
  sql(`update proj_mmd.inquiries set status = 'closed' where id = '${ASK}'`);
  assert.equal(one('inquiries', ASK, 'closed_from'), 'qualified');
  sql(`update proj_mmd.inquiries set status = 'closed', name = 'x' where id = '${ASK}'`);
  assert.equal(one('inquiries', ASK, 'closed_from'), 'qualified', 'saving it closed again changes nothing');
  sql(`update proj_mmd.inquiries set status = 'contacted' where id = '${ASK}'`);
  assert.equal(one('inquiries', ASK, 'closed_from'), '');
  sql(`update proj_mmd.applications set stage = 'archived' where id = '${APP}'`);
  assert.equal(one('applications', APP, 'closed_from'), 'completed');
});

test('the rollback leaves ordinary saves working', () => {
  sql(file('rollback', '20261230010000_sources_and_hires'));
  sql(`insert into proj_mmd.employees (full_name, email) values ('After', 'pat@example.com'); update proj_mmd.inquiries set status = 'closed' where id = '${ASK}'`);
  assert.equal(one('inquiries', ASK, 'closed_from'), '');
});
