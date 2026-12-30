import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { after, before, test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';

/**
 * Runs the documents_and_reports migration on a throwaway PostgreSQL: Docker like the
 * other database suites, or the empty database in TEST_DATABASE_URL.
 */
const url = process.env.TEST_DATABASE_URL;
const container = `mmd-documents-${randomUUID().slice(0, 8)}`;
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
    create schema auth; create schema proj_mmd; create schema storage;
    create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
    create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text, name text);
    alter table storage.objects enable row level security; grant usage on schema storage to authenticated, anon; grant all on storage.objects to authenticated, anon;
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
  sql(file('migrations', '20261230040000_documents_and_reports'));
  sql(file('migrations', '20261230040000_documents_and_reports'));
});
after(() => { if (started) run('docker', ['rm', '--force', container]); });

const one = (table, id, cols) => sql(`select concat_ws('|', ${cols}) from proj_mmd.${table} where id = '${id}'`);

const DOC = '00000000-0000-4000-8000-0000000000d1';
const today = () => sql("select (now() at time zone 'America/New_York')::date");

test('everyone on the team reads the library, and only the office changes it', () => {
  as('ops', `insert into proj_mmd.library_documents (id, title, kind, body) values ('${DOC}', 'Phones', 'procedure', 'One')`);
  assert.equal(as('viewer', 'select title from proj_mmd.library_documents'), 'Phones');
  as('viewer', "update proj_mmd.library_documents set title = 'x'");
  assert.equal(one('library_documents', DOC, 'title, updated_by'), `Phones|${U.ops}`);
  refused(() => as('leadership', "insert into proj_mmd.library_documents (title, kind, body) values ('x', 'policy', 'x')"));
  refused(() => as('admin', 'delete from proj_mmd.library_documents'));
  refused(() => visitor('select * from proj_mmd.library_documents'));
  assert.throws(() => as('ops', "insert into proj_mmd.library_documents (title, kind, link) values ('x', 'policy', 'javascript:alert(1)')"), /check constraint/);
  assert.throws(() => as('ops', "insert into proj_mmd.library_documents (title, kind) values ('x', 'policy')"), /check constraint/);
});

test('a change keeps the version before, and is logged', () => {
  as('admin', `update proj_mmd.library_documents set body = 'Two' where id = '${DOC}'`);
  as('admin', `update proj_mmd.library_documents set title = 'Phones and texts' where id = '${DOC}'`);
  assert.equal(sql('select body, saved_by from proj_mmd.document_versions'), `One|${U.ops}`);
  refused(() => as('ops', "update proj_mmd.document_versions set body = 'x'"));
  assert.equal(as('viewer', 'select count(*) from proj_mmd.document_versions'), '0');
  assert.equal(sql("select string_agg(verb || (meta->>'fields'), ',' order by created_at) from proj_mmd.activity_log where entity_type = 'document' and verb = 'changed'"), 'changed["body"],changed["title"]');
});

test('files are private and cannot be swapped', () => {
  const put = "insert into storage.objects (bucket_id, name) values ('mmd-documents', 'library/a.pdf')";
  assert.equal(sql("select public from storage.buckets where id = 'mmd-documents'"), 'f');
  refused(() => as('viewer', put));
  as('ops', put);
  assert.equal(as('viewer', 'select count(*) from storage.objects'), '1');
  assert.equal(visitor('select count(*) from storage.objects'), '0');
  as('ops', "update storage.objects set name = 'x'"); as('ops', 'delete from storage.objects');
  assert.equal(sql('select name from storage.objects'), 'library/a.pdf');
});

test('people write their own report, for today or yesterday', () => {
  const add = (day, author) => `insert into proj_mmd.daily_reports (day, done${author ? ', author' : ''}) values (${day}, 'x'${author ? `, '${author}'` : ''})`;
  as('ops', add(`'${today()}'`));
  assert.throws(() => as('ops', add(`'${today()}'`)), /duplicate key/);
  assert.throws(() => as('ops', add(`date '${today()}' - 2`)), /Only today/);
  refused(() => as('ops', add(`date '${today()}' - 1`, U.admin)));
  refused(() => as('leadership', add(`'${today()}'`)));
  as('admin', "update proj_mmd.daily_reports set done = 'changed by someone else'");
  assert.equal(as('leadership', 'select done from proj_mmd.daily_reports'), 'x');
  assert.equal(as('viewer', 'select count(*) from proj_mmd.daily_reports'), '0');
});

test('the rollback closes both and keeps what was saved', () => {
  sql(file('rollback', '20261230040000_documents_and_reports'));
  refused(() => as('admin', 'select * from proj_mmd.library_documents'));
  assert.equal(sql('select count(*) from proj_mmd.library_documents'), '1');
  assert.equal(as('ops', 'select count(*) from storage.objects'), '0');
});
