import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { after, before, test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { loadTs } from './load-ts.mjs';

/**
 * Runs the follow_ups migration on a throwaway PostgreSQL: Docker like the
 * other database suites, or the empty database in TEST_DATABASE_URL.
 */
const url = process.env.TEST_DATABASE_URL;
const container = `mmd-followups-${randomUUID().slice(0, 8)}`;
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
    create table proj_mmd.applications (id uuid primary key default gen_random_uuid(), stage text not null default 'new', created_at timestamptz not null default now());
    alter table proj_mmd.applications enable row level security;
    create policy app_read on proj_mmd.applications for select to authenticated using (true);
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
  sql(`insert into proj_mmd.applications (id, stage, created_at) values ('${APP}', 'screening', now() - interval '3 days'), (gen_random_uuid(), 'new', now() - interval '60 days'), (gen_random_uuid(), 'archived', now());
       insert into proj_mmd.inquiries (id, status, created_at) values ('${ASK}', 'contacted', now() - interval '3 days'), (gen_random_uuid(), 'closed', now());`);
  sql(file('migrations', '20261229210000_request_alerts'));
  sql(file('migrations', '20261229220000_staff_licenses'));
  sql(file('migrations', '20261229230000_state_courses'));
  sql(file('migrations', '20261230000000_follow_ups'));
  sql(file('migrations', '20261230000000_follow_ups'));
});
after(() => { if (started) run('docker', ['rm', '--force', container]); });

const { addBusinessDays, addDays } = loadTs('lib/crm/cds.ts');
const today = () => sql("select (now() at time zone 'America/New_York')::date");
const one = (table, id, cols) => sql(`select concat_ws('|', ${cols}) from proj_mmd.${table} where id = '${id}'`);

test('open and recent gets today, older ones wait without a date', () => {
  assert.equal(sql('select count(*) from proj_mmd.applications where follow_up_on is not null'), '1');
  assert.equal(one('applications', APP, 'follow_up_on'), today());
  assert.equal(one('inquiries', ASK, 'follow_up_on'), today());
});

test('who can move an applicant and note a contact', () => {
  const move = `update proj_mmd.applications set stage = 'ready' where id = '${APP}'`;
  as('leadership', move);
  as('viewer', move);
  assert.equal(one('applications', APP, 'stage'), 'screening', 'only operations can move someone');
  as('ops', move);
  assert.equal(one('applications', APP, 'stage'), 'ready');
  const note = `insert into proj_mmd.contact_log (application_id, how, outcome) values ('${APP}', 'call', 'reached')`;
  refused(() => as('leadership', note));
  refused(() => visitor('select * from proj_mmd.contact_log'));
  refused(() => as('ops', `insert into proj_mmd.contact_log (application_id, how, outcome, by_user) values ('${APP}', 'call', 'reached', '${U.admin}')`));
  refused(() => as('ops', 'delete from proj_mmd.contact_log'));
  refused(() => as('admin', 'select proj_mmd.run_follow_up_check()'));
  as('ops', note);
  assert.equal(sql('select by_user from proj_mmd.contact_log'), U.ops);
  assert.equal(one('applications', APP, 'contact_attempts, (last_contact_at is not null)'), '1|t');
  as('ops', `insert into proj_mmd.contact_log (inquiry_id, how, outcome) values ('${ASK}', 'text', 'left_message')`);
  assert.equal(one('inquiries', ASK, 'contact_attempts'), '1');
  assert.equal(as('viewer', 'select count(*) from proj_mmd.contact_log'), '0');
  assert.throws(() => sql(`insert into proj_mmd.contact_log (application_id, inquiry_id, how, outcome) values ('${APP}', '${ASK}', 'call', 'reached')`), /check constraint/);
});

test('someone new is due the next business day, and an old import is due today', () => {
  const id = (n) => `00000000-0000-4000-8000-0000000000d${n}`;
  sql(`insert into proj_mmd.inquiries (id) values ('${id(1)}'); insert into proj_mmd.applications (id, created_at) values ('${id(2)}', now() - interval '20 days');
       insert into proj_mmd.applications (id, stage) values ('${id(3)}', 'archived')`);
  assert.equal(one('inquiries', id(1), 'follow_up_on'), addBusinessDays(today(), 1));
  assert.equal(one('applications', id(2), 'follow_up_on'), today());
  assert.equal(one('applications', id(3), 'follow_up_on'), '');
});

test('the morning count replaces the last one and clears when nothing is due', () => {
  sql(`delete from proj_mmd.team_alerts; update proj_mmd.applications set follow_up_on = null; update proj_mmd.inquiries set follow_up_on = null`);
  const check = () => sql('select proj_mmd.run_follow_up_check()');
  const bell = () => sql("select string_agg(role || ':' || n, ',' order by role) from proj_mmd.team_alerts join proj_mmd.team_roles using (user_id) where kind = 'follow_up'");
  sql(`update proj_mmd.applications set follow_up_on = '${addDays(today(), -3)}' where id = '${APP}'; update proj_mmd.inquiries set follow_up_on = '${today()}' where id = '${ASK}'`);
  assert.equal(check(), '2');
  assert.equal(check(), '2');
  assert.equal(bell(), 'admin:2,ops:2');
  sql(`update proj_mmd.applications set follow_up_on = '${addDays(today(), 1)}' where id = '${APP}'`);
  check();
  assert.equal(bell(), 'admin:1,ops:1');
  sql(`update proj_mmd.inquiries set status = 'closed' where id = '${ASK}'`);
  assert.equal(check(), '0');
  assert.equal(bell(), '');
});

test('the rollback makes applicants view only again and keeps the log', () => {
  sql(file('rollback', '20261230000000_follow_ups'));
  as('ops', `update proj_mmd.applications set stage = 'new' where id = '${APP}'`);
  assert.equal(one('applications', APP, 'stage'), 'ready');
  assert.equal(sql('select count(*) from proj_mmd.contact_log'), '2');
  sql('insert into proj_mmd.inquiries default values');
});
