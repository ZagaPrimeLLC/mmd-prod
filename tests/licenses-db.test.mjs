import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { after, before, test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { loadTs } from './load-ts.mjs';

/**
 * Runs the staff_licenses migration on a throwaway PostgreSQL: Docker like the
 * other database suites, or the empty database in TEST_DATABASE_URL.
 */
const url = process.env.TEST_DATABASE_URL;
const container = `mmd-licenses-${randomUUID().slice(0, 8)}`;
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
  sql(`insert into proj_mmd.employees (id, full_name) values ('${CPR}', 'Has CPR training');
       insert into proj_mmd.trainings (employee_id, name, expires_on) values ('${CPR}', 'CPR and First Aid', '2026-01-01'), ('${CPR}', 'cpr renewal', '2028-01-01'), ('${CPR}', 'Failure to Report', '2029-01-01');`);
  sql(file('migrations', '20261229210000_request_alerts'));
  sql(file('migrations', '20261229220000_staff_licenses'));
  sql(file('migrations', '20261229220000_staff_licenses'));
});
after(() => { if (started) run('docker', ['rm', '--force', container]); });

const { addDays } = loadTs('lib/crm/cds.ts');
const { licenseDue } = loadTs('lib/crm/licenses.ts');
const today = () => sql("select (now() at time zone 'America/New_York')::date");
const clear = () => sql('delete from proj_mmd.team_alerts; delete from proj_mmd.employees;');

test('CPR dates already recorded come across, latest first', () => {
  assert.equal(sql("select kind || ' ' || expires_on from proj_mmd.staff_licenses"), 'cpr 2028-01-01');
});

test('who can see and change licenses', () => {
  const add = `insert into proj_mmd.staff_licenses (employee_id, kind, expires_on) values ('${CPR}', 'professional', '2027-05-01')`;
  assert.equal(as('leadership', 'select count(*) from proj_mmd.staff_licenses'), '1');
  assert.equal(as('viewer', 'select count(*) from proj_mmd.staff_licenses'), '0');
  refused(() => as('leadership', add));
  refused(() => visitor('select * from proj_mmd.staff_licenses'));
  refused(() => as('ops', 'update proj_mmd.staff_licenses set reminded = 0'));
  refused(() => as('admin', 'select proj_mmd.run_license_check()'));
  as('ops', add);
  as('ops', `${add} on conflict (employee_id, kind) do update set employee_id = excluded.employee_id, kind = excluded.kind, expires_on = excluded.expires_on`);
  assert.equal(sql("select updated_by from proj_mmd.staff_licenses where kind = 'professional'"), U.ops);
  as('ops', "delete from proj_mmd.staff_licenses where kind = 'professional'");
  // Named by the office, and put right when it was on the wrong kind.
  as('ops', add.replace("'professional'", "'CHHA certificate'"));
  sql("update proj_mmd.staff_licenses set reminded = 30 where kind = 'CHHA certificate'");
  as('ops', "update proj_mmd.staff_licenses set kind = 'Boat license' where kind = 'CHHA certificate'");
  assert.equal(sql("select reminded is null from proj_mmd.staff_licenses where kind = 'Boat license'"), 't');
  as('ops', "delete from proj_mmd.staff_licenses where kind = 'Boat license'");
});

test('the database and the page agree on what is due', () => {
  clear();
  const day = '2026-12-29';
  const people = [];
  let n = 0;
  for (const employment of ['applicant', 'onboarding', 'active', 'inactive']) for (const start of [null, -5, 0, 5]) for (const ended of [null, 0, 3]) for (const drives of [null, true, false]) {
    const id = `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`;
    const kinds = ['cpr', 'drivers_license', 'auto_insurance', 'registration', 'professional', 'CHHA certificate'].filter((_, k) => (n * 7 + k * 3) % 4);
    people.push({ id, employment, start_date: start === null ? null : addDays(day, start), ended_on: ended === null ? null : addDays(day, ended), drives,
      rows: kinds.map((kind, k) => ({ employee_id: id, kind, expires_on: addDays(day, [-1, 0, 7, 8, 30, 31, 60, 61][(n + k) % 8]), checked_on: null })) });
  }
  const v = (x) => (x === null ? 'null' : `'${x}'`);
  sql(`insert into proj_mmd.employees (id, full_name, employment, start_date, ended_on, drives) values
         ${people.map((p) => `('${p.id}', 'x', '${p.employment}', ${v(p.start_date)}, ${v(p.ended_on)}, ${p.drives})`).join(',')};
       insert into proj_mmd.staff_licenses (employee_id, kind, expires_on) values
         ${people.flatMap((p) => p.rows).map((r) => `('${r.employee_id}', '${r.kind}', '${r.expires_on}')`).join(',')};`);
  const MARK = { missing: '', expired: 0, week: 7, month: 30, soon: 60 };
  const page = people.flatMap((p) => licenseDue(p, p.rows, day).map((d) => `${p.id}|${d.kind}|${MARK[d.state]}`)).sort().join('\n');
  const db = sql(`select employee_id || '|' || kind || '|' || coalesce(mark::text, '') from proj_mmd.license_due('${day}')`).split('\n').sort().join('\n');
  assert.ok(page.length > 1000);
  assert.equal(db, page);
});

test('each mark is told once, and a new date starts again', () => {
  clear();
  sql(`insert into proj_mmd.employees (id, full_name) values ('${CPR}', 'x');
       insert into proj_mmd.staff_licenses (employee_id, kind, expires_on) values ('${CPR}', 'cpr', '${addDays(today(), 45)}'), ('${CPR}', 'professional', '${addDays(today(), 200)}')`);
  const check = () => sql('select proj_mmd.run_license_check()');
  assert.equal(check(), '1');
  assert.equal(check(), '0');
  assert.equal(sql("select string_agg(role || ':' || n, ',' order by role) from proj_mmd.team_alerts a join proj_mmd.team_roles using (user_id)"), 'admin:1,ops:1');
  sql(`update proj_mmd.staff_licenses set expires_on = '${addDays(today(), -1)}' where kind = 'cpr'`);
  assert.equal(check(), '1');
  assert.equal(check(), '0');
  sql(`update proj_mmd.staff_licenses set expires_on = '${addDays(today(), 400)}' where kind = 'cpr'`);
  assert.equal(check(), '0');
});

test('the rollback closes the page and keeps the dates', () => {
  sql(file('rollback', '20261229220000_staff_licenses'));
  refused(() => as('ops', 'select * from proj_mmd.staff_licenses'));
  assert.equal(sql('select count(*) from proj_mmd.staff_licenses'), '2');
});
