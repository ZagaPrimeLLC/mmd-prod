import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { after, before, test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { loadTs } from './load-ts.mjs';

/**
 * Runs the request_alerts migration on a throwaway PostgreSQL: Docker like the
 * other database suites, or the empty database in TEST_DATABASE_URL.
 */
const url = process.env.TEST_DATABASE_URL;
const container = `mmd-alerts-${randomUUID().slice(0, 8)}`;
let started = false;
const run = (cmd, args, input) => execFileSync(cmd, args, { input, encoding: 'utf8', timeout: 30000, stdio: ['pipe', 'pipe', 'pipe'] }).trim();
const PSQL = ['-X', '-v', 'ON_ERROR_STOP=1', '-Atq'];
const sql = (text) => (url ? run('psql', [url, ...PSQL], text) : run('docker', ['exec', '-i', container, 'psql', '-U', 'postgres', ...PSQL], text));
const file = (kind, name) => readFileSync(new URL(`../supabase/${kind}/${name}.sql`, import.meta.url), 'utf8');
const U = { admin: '00000000-0000-4000-8000-0000000000a1', ops: '00000000-0000-4000-8000-0000000000a2', leadership: '00000000-0000-4000-8000-0000000000a3', viewer: '00000000-0000-4000-8000-0000000000a4' };
const as = (role, query) => sql(`begin; set local role authenticated; set local request.jwt.claim.sub = '${U[role]}'; set local test.team_role = '${role}'; ${query}; commit;`);
const visitor = (query) => sql(`begin; set local role anon; ${query}; commit;`);
const refused = (fn) => assert.throws(fn, /permission denied|row-level security/);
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
    create table proj_mmd.employees (id uuid primary key default gen_random_uuid(), full_name text not null, employment text not null default 'active', start_date date, ended_on date);
    create table proj_mmd.trainings (id uuid primary key default gen_random_uuid(), employee_id uuid references proj_mmd.employees(id) on delete cascade, name text, expires_on date);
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
  // Twice, because a migration that cannot be run again is a trap.
  sql(file('migrations', '20261229210000_request_alerts'));
  sql(file('migrations', '20261229210000_request_alerts'));
});
after(() => { if (started) run('docker', ['rm', '--force', container]); });

const alerts = (role) => as(role, "select coalesce(string_agg(kind || ':' || n, ',' order by kind), '') from proj_mmd.team_alerts where read_at is null");
const clear = () => sql('delete from proj_mmd.team_alerts; delete from proj_mmd.inquiries; delete from proj_mmd.bookings;');
const { replyLate } = loadTs('lib/crm/alerts.ts');

test('a new request tells the team once each, and never a viewer', () => {
  clear();
  visitor("insert into proj_mmd.inquiries (name, message) values ('Example Person', 'private words')");
  visitor("insert into proj_mmd.bookings (name) values ('Example Person')");
  for (const role of ['admin', 'ops', 'leadership']) assert.equal(alerts(role), 'booking:1,request:1', role);
  assert.equal(alerts('viewer'), '');
  assert.equal(sql("select count(*) from proj_mmd.team_alerts a where a::text ilike '%example%' or a::text ilike '%private%'"), '0', 'no name and no message in an alert');
  assert.equal(sql("select count(*) from proj_mmd.team_alerts a join proj_mmd.inquiries i on i.id = a.about"), '3', 'opens the right record');
});

test('people read and mark only their own', () => {
  clear();
  visitor("insert into proj_mmd.inquiries (name) values ('x')");
  as('ops', 'update proj_mmd.team_alerts set read_at = now()');
  assert.equal(alerts('ops'), '');
  assert.equal(alerts('admin'), 'request:1');
  refused(() => as('ops', "insert into proj_mmd.team_alerts (user_id, kind) values (auth.uid(), 'request')"));
  refused(() => as('ops', 'update proj_mmd.team_alerts set n = 9'));
  refused(() => as('ops', "select proj_mmd.raise_alert('request', null, 1)"));
  refused(() => visitor('select * from proj_mmd.team_alerts'));
  refused(() => visitor('select proj_mmd.run_request_check()'));
});

test('job applications gather into one alert, and an import by staff raises none', () => {
  clear();
  for (let i = 0; i < 3; i++) visitor("insert into proj_mmd.applications (stage) values ('new')");
  assert.equal(alerts('ops'), 'application:3');
  assert.equal(alerts('leadership'), '');
  as('ops', "insert into proj_mmd.applications (stage) values ('new')");
  assert.equal(alerts('ops'), 'application:3');
  as('ops', 'update proj_mmd.team_alerts set read_at = now()');
  visitor("insert into proj_mmd.applications (stage) values ('new')");
  assert.equal(alerts('ops'), 'application:1', 'starts again once read');
  assert.equal(alerts('admin'), 'application:4');
});

test('a request is saved even when its alert fails', () => {
  clear();
  sql('alter table proj_mmd.team_alerts rename to team_alerts_away');
  try {
    visitor("insert into proj_mmd.inquiries (name) values ('kept')");
  } finally {
    sql('alter table proj_mmd.team_alerts_away rename to team_alerts');
  }
  assert.equal(sql("select count(*) from proj_mmd.inquiries where name = 'kept'"), '1');
});

test('the first answer is timed once', () => {
  clear();
  sql("insert into proj_mmd.inquiries (id, answered_at) values ('00000000-0000-4000-8000-000000000001', '2020-01-01')");
  const answered = () => sql("select answered_at from proj_mmd.inquiries");
  assert.equal(answered(), '', 'a visitor cannot set it');
  sql("update proj_mmd.inquiries set status = 'contacted'");
  const first = answered();
  assert.notEqual(first, '');
  sql("update proj_mmd.inquiries set status = 'closed', answered_at = '2020-01-01'");
  assert.equal(answered(), first);
  sql("update proj_mmd.inquiries set status = 'new'");
  assert.equal(answered(), '');
});

test('the morning check counts late requests, and replaces its unread alert', () => {
  clear();
  sql(`insert into proj_mmd.inquiries (created_at, status) values (now() - interval '6 days', 'new'), (now(), 'new'), (now() - interval '6 days', 'contacted'), (now() - interval '40 days', 'new');
       insert into proj_mmd.bookings (created_at) values (now() - interval '6 days'); delete from proj_mmd.team_alerts;`);
  assert.equal(sql('select proj_mmd.run_request_check()'), '2');
  sql('select proj_mmd.run_request_check()');
  assert.equal(alerts('admin'), 'unanswered:2');
});

test('the database and the page agree on what is late', () => {
  const now = Date.parse('2027-03-16T15:30:00Z'); // the week the clocks change
  for (let h = 0; h < 240; h += 5) {
    const at = new Date(now - h * 36e5).toISOString();
    assert.equal(sql(`select proj_mmd.reply_due('${at}') < '${new Date(now).toISOString()}'`), replyLate(at, new Date(now)) ? 't' : 'f', at);
  }
});

test('the rollback takes the alerts away and requests still save', () => {
  sql(file('rollback', '20261229210000_request_alerts'));
  visitor("insert into proj_mmd.inquiries (name) values ('after')");
  assert.equal(sql("select count(*) from proj_mmd.inquiries where name = 'after'"), '1');
});
