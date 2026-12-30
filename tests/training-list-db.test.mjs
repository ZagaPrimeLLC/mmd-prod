import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { after, before, test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';

/**
 * Runs the training_list migration on a throwaway PostgreSQL: Docker like the
 * other database suites, or the empty database in TEST_DATABASE_URL.
 */
const url = process.env.TEST_DATABASE_URL;
const container = `mmd-training-list-${randomUUID().slice(0, 8)}`;
let started = false;
const run = (cmd, args, input) => execFileSync(cmd, args, { input, encoding: 'utf8', timeout: 30000, stdio: ['pipe', 'pipe', 'pipe'] }).trim();
const PSQL = ['-X', '-v', 'ON_ERROR_STOP=1', '-Atq'];
const sql = (text) => (url ? run('psql', [url, ...PSQL], text) : run('docker', ['exec', '-i', container, 'psql', '-U', 'postgres', ...PSQL], text));
const file = (kind, name) => readFileSync(new URL(`../supabase/${kind}/${name}.sql`, import.meta.url), 'utf8');
const U = { admin: '00000000-0000-4000-8000-0000000000a1', ops: '00000000-0000-4000-8000-0000000000a2', leadership: '00000000-0000-4000-8000-0000000000a3', viewer: '00000000-0000-4000-8000-0000000000a4' };
const as = (role, query) => sql(`begin; set local role authenticated; set local request.jwt.claim.sub = '${U[role]}'; set local test.team_role = '${role}'; ${query}; commit;`);
const visitor = (query) => sql(`begin; set local role anon; ${query}; commit;`);
const refused = (fn) => assert.throws(fn, /permission denied|row-level security/);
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
  sql(`alter table auth.users add column email text;
       update auth.users u set email = tr.role || '@mmd.example' from proj_mmd.team_roles tr where tr.user_id = u.id;
       create table public.calls (url text, body jsonb);
       create schema net; create function net.http_post(url text, body jsonb default '{}', params jsonb default '{}', headers jsonb default '{}', timeout_milliseconds int default 2000)
         returns bigint language sql as $$ insert into public.calls values (url, body); select 1::bigint $$;`);
  sql(`insert into proj_mmd.employees (id, full_name) values ('${P}', 'x');
       insert into proj_mmd.trainings (employee_id, name) values ('${P}', 'Boat safety'), ('${P}', ' boat SAFETY '), ('${P}', 'HIPAA');`);
  for (const f of ['20261229210000_request_alerts', '20261229220000_staff_licenses', '20261229230000_state_courses', '20261230000000_follow_ups', '20261230010000_sources_and_hires',
    '20261230020000_access_and_log', '20261230060000_training_list', '20261230060000_training_list']) sql(file('migrations', f));
});
after(() => { if (started) run('docker', ['rm', '--force', container]); });

test('what was already recorded joins the list once, and state courses do not', () => {
  assert.equal(sql("select count(*) || ' ' || lower(min(name)) || ' ' || min(category) from proj_mmd.training_types"), '1 boat safety Everything else');
  assert.equal(sql("select count(*) from proj_mmd.trainings where type_id is not null"), '2');
  assert.equal(sql("select type_id is null from proj_mmd.trainings where name = 'HIPAA'"), 't');
});

test('who can read and change the list, and who can remove a record', () => {
  const add = "insert into proj_mmd.training_types (name, category) values ('Lifting', 'Health and safety')";
  assert.equal(as('viewer', 'select count(*) from proj_mmd.training_types'), '1');
  for (const role of ['leadership', 'viewer']) refused(() => as(role, add));
  refused(() => visitor('select * from proj_mmd.training_types'));
  as('ops', add);
  assert.throws(() => as('ops', add.replace('Lifting', 'LIFTING')), /duplicate key/);
  as('ops', "update proj_mmd.training_types set category = 'Job skills' where name = 'Lifting'");
  refused(() => as('admin', 'delete from proj_mmd.training_types'));
  as('viewer', "delete from proj_mmd.trainings where name = 'HIPAA'");
  assert.equal(sql("select count(*) from proj_mmd.trainings where name = 'HIPAA'"), '1');
  as('ops', "delete from proj_mmd.trainings where name = 'HIPAA'");
  assert.equal(sql("select count(*) from proj_mmd.trainings where name = 'HIPAA'"), '0');
  assert.equal(sql("select string_agg(verb || ' ' || entity_type, ',' order by created_at) from proj_mmd.activity_log"), 'added training_type,changed training_type,deleted training');
});

test('someone shut out of staff records sees no list', () => {
  sql(`update proj_mmd.team_roles set areas_off = '{staff}' where user_id = '${U.ops}'`);
  assert.equal(as('ops', 'select count(*) from proj_mmd.training_types'), '0');
  sql("update proj_mmd.team_roles set areas_off = '{}'");
});

test('the rollback closes the list and keeps it, and records cannot be removed again', () => {
  sql(file('rollback', '20261230060000_training_list'));
  refused(() => as('ops', 'select * from proj_mmd.training_types'));
  refused(() => as('ops', 'delete from proj_mmd.trainings'));
  assert.equal(sql('select count(*) from proj_mmd.training_types'), '2');
});
