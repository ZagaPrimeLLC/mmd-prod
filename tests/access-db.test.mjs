import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { after, before, test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';

/**
 * Runs the access_and_log migration on a throwaway PostgreSQL: Docker like the
 * other database suites, or the empty database in TEST_DATABASE_URL.
 */
const url = process.env.TEST_DATABASE_URL;
const container = `mmd-access-${randomUUID().slice(0, 8)}`;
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
  sql(file('migrations', '20261230020000_access_and_log'));
});
after(() => { if (started) run('docker', ['rm', '--force', container]); });

const one = (table, id, cols) => sql(`select concat_ws('|', ${cols}) from proj_mmd.${table} where id = '${id}'`);

const off = (role, areas) => sql(`update proj_mmd.team_roles set areas_off = '{${areas}}' where user_id = '${U[role]}'`);
const sees = (role, table) => Number(as(role, `select count(*) from proj_mmd.${table}`)) > 0;
const TABLES = { requests: ['inquiries', 'contacts'], applicants: ['applicants', 'applications'], staff: ['employees', 'trainings'] };

test('switching an area off closes those tables for that person and nobody else', () => {
  sql(`insert into proj_mmd.contacts (full_name) values ('Pat'); insert into proj_mmd.trainings (employee_id, name) select id, 'CPR' from proj_mmd.employees`);
  for (const area of Object.keys(TABLES)) {
    off('ops', area);
    for (const [k, tables] of Object.entries(TABLES)) for (const t of tables) {
      assert.equal(sees('ops', t), k !== area, `${area} off, ${t}`);
      assert.equal(sees('leadership', t), true, t);
    }
    refused(() => (area === 'staff' ? as('ops', "insert into proj_mmd.employees (full_name) values ('New')") : as('ops', `insert into proj_mmd.${TABLES[area][0]} (name) values ('New')`)));
  }
  assert.equal(as('ops', 'select proj_mmd.my_areas_off()'), '{staff}');
  off('ops', '');
  assert.equal(sees('viewer', 'inquiries'), false, 'it never opens anything');
});

test('an administrator is never shut out, and only real areas are kept', () => {
  off('admin', 'staff,requests,applicants');
  for (const t of Object.values(TABLES).flat()) assert.equal(sees('admin', t), true, t);
  assert.throws(() => off('ops', 'everything'), /team_roles_areas_off/);
  refused(() => visitor('select proj_mmd.my_areas_off()'));
  off('admin', '');
});

test('the contact log and the bell follow the switches', () => {
  as('ops', `insert into proj_mmd.contact_log (application_id, how, outcome) values ('${APP}', 'call', 'reached'), (null, 'call', 'reached')`.replace(", (null, 'call', 'reached')", ''));
  as('ops', `insert into proj_mmd.contact_log (inquiry_id, how, outcome) values ('${ASK}', 'call', 'reached')`);
  off('ops', 'requests');
  assert.equal(as('ops', 'select count(application_id), count(inquiry_id) from proj_mmd.contact_log'), '1|0');
  sql('delete from proj_mmd.team_alerts');
  const bell = (kind) => sql(`select proj_mmd.raise_alert('${kind}', null, 1)`) + sql(`select string_agg(role, ',' order by role) from proj_mmd.team_alerts join proj_mmd.team_roles using (user_id) where kind = '${kind}'`);
  assert.deepEqual(['request', 'follow_up', 'application', 'license'].map(bell), ['admin,leadership', 'admin', 'admin,ops', 'admin,ops']);
  off('ops', '');
});

const log = () => sql("select concat_ws('|', actor_id, verb, entity_type, entity_id, meta) from proj_mmd.activity_log order by created_at desc limit 1");
test('every change by a person is logged by field, and never what was typed', () => {
  sql('delete from proj_mmd.activity_log');
  sql(`update proj_mmd.applications set stage = 'screening' where id = '${APP}'`);
  assert.equal(sql('select count(*) from proj_mmd.activity_log'), '0', 'nobody was signed in');
  as('ops', `update proj_mmd.applications set stage = 'ready' where id = '${APP}'`);
  assert.equal(log(), `${U.ops}|changed|application|${APP}|{"fields": ["stage"]}`);
  const id = sql('select id from proj_mmd.employees limit 1');
  as('ops', `update proj_mmd.employees set full_name = 'Secret Name', job_title = 'x' where id = '${id}'`);
  assert.equal(log(), `${U.ops}|changed|employee|${id}|{"fields": ["full_name", "job_title"]}`);
  as('ops', `update proj_mmd.employees set full_name = 'Secret Name' where id = '${id}'`);
  as('ops', `insert into proj_mmd.cds_access values ('${id}', 'yes')`);
  assert.equal(log(), `${U.ops}|added|cds_access|${id}|{}`);
  as('admin', `delete from proj_mmd.employees where id = '${id}'`);
  assert.equal(sql("select count(*) from proj_mmd.activity_log where verb = 'deleted' and entity_type = 'employee'"), '1');
  assert.equal(sql("select count(*) from proj_mmd.activity_log where meta::text like '%Secret%'"), '0');
});

test('the rollback opens everything again', () => {
  off('ops', 'staff');
  sql(file('rollback', '20261230020000_access_and_log'));
  assert.equal(sees('ops', 'employees'), true);
  as('ops', "update proj_mmd.employees set job_title = 'y'");
});
